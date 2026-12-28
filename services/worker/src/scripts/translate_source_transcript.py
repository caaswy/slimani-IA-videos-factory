#!/usr/bin/env python3
"""Translate one completed English/Arabic transcript in either supported direction with Google Translate."""
import os
import time
from datetime import datetime, timezone
import requests

# Avoid loading packaged Stanza/PyTorch tokenizers: Argos supports MiniSBD,
# which uses lightweight ONNX models and avoids incompatible legacy checkpoints.
os.environ.setdefault("ARGOS_CHUNK_TYPE", "MINISBD")


BASE = os.environ.get("SUPABASE_URL", "").rstrip("/")
KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
HEADERS = {
    "apikey": KEY,
    "Authorization": f"Bearer {KEY}",
    "Content-Type": "application/json",
    "Prefer": "return=representation",
}
TIMEOUT = 90
TRANSIENT_HTTP_STATUSES = {429, 500, 502, 503, 504}


def api(method, path, **kwargs):
    if not BASE or not KEY:
        raise RuntimeError("SUPABASE_CONFIGURATION_REQUIRED")
    response = requests.request(method, BASE + path, headers=HEADERS, timeout=TIMEOUT, **kwargs)
    response.raise_for_status()
    return response


def translate_google_chunk(source_code, target_code, chunk):
    """Use Google's public web translation endpoint; no API key or paid account required."""
    if (source_code, target_code) not in {("ar", "en"), ("en", "ar")}:
        raise RuntimeError("UNSUPPORTED_TRANSLATION_LANGUAGE")
    response = requests.get(
        "https://translate.googleapis.com/translate_a/single",
        params={
            "client": "gtx",
            "sl": source_code,
            "tl": target_code,
            "dt": "t",
            "q": chunk,
        },
        headers={"User-Agent": "Mozilla/5.0 SlimaniAIVideosFactory/1.0"},
        timeout=TIMEOUT,
    )
    response.raise_for_status()
    payload = response.json()
    if not isinstance(payload, list) or not payload or not isinstance(payload[0], list):
        raise RuntimeError("GOOGLE_TRANSLATION_RESPONSE_INVALID")
    translated = "".join(
        part[0] for part in payload[0]
        if isinstance(part, list) and part and isinstance(part[0], str)
    ).strip()
    if not translated:
        raise RuntimeError("GOOGLE_TRANSLATION_OUTPUT_EMPTY")
    return translated


def translate_chunk_with_retry(source_code, target_code, chunk):
    """Retry transient provider failures without silently falling back to low-quality output."""
    for attempt in range(4):
        try:
            return translate_google_chunk(source_code, target_code, chunk)
        except requests.exceptions.HTTPError as error:
            status = error.response.status_code if error.response is not None else None
            if status not in TRANSIENT_HTTP_STATUSES or attempt == 3:
                raise
            delay = min(3 * (2 ** attempt), 20)
            print(
                f"GOOGLE_TRANSLATION_RETRY status={status} "
                f"attempt={attempt + 1}/4 wait_seconds={delay}",
                flush=True,
            )
            time.sleep(delay)
        except (requests.exceptions.Timeout, requests.exceptions.ConnectionError):
            if attempt == 3:
                raise RuntimeError("GOOGLE_TRANSLATION_NETWORK_UNAVAILABLE")
            time.sleep(min(3 * (2 ** attempt), 20))


def translate_dialogue_segments(source_code, target_code, source_segments):
    """Translate dialogue independently while retaining speaker identity and timing."""
    if not isinstance(source_segments, list) or not source_segments or len(source_segments) > 2000:
        raise RuntimeError("TRANSLATION_SOURCE_SEGMENTS_INVALID")
    translated_segments = []
    previous_start = -1.0
    for segment in source_segments:
        if (not isinstance(segment, dict) or not isinstance(segment.get("text"), str)
                or not segment["text"].strip() or len(segment["text"]) > 20000
                or (segment.get("speakerId") is not None and
                    (not isinstance(segment.get("speakerId"), str) or not segment.get("speakerId").strip()))
                or not isinstance(segment.get("startSeconds"), (int, float))
                or not isinstance(segment.get("endSeconds"), (int, float))
                or segment["startSeconds"] < previous_start
                or segment["endSeconds"] <= segment["startSeconds"]):
            raise RuntimeError("TRANSLATION_SOURCE_SEGMENT_INVALID")
        previous_start = segment["startSeconds"]
        translated_text = translate_chunk_with_retry(source_code, target_code, segment["text"].strip())
        if not translated_text:
            raise RuntimeError("TRANSLATION_SEGMENT_EMPTY")
        translated_segments.append({**segment, "translatedText": translated_text})
    return translated_segments

def translate_chunk_with_retry(translator, chunk):
    """Retry transient Stanza resource-server errors during Argos' lazy initialization."""
    for attempt in range(5):
        try:
            return translator.translate(chunk).strip()
        except requests.exceptions.HTTPError as error:
            status = error.response.status_code if error.response is not None else None
            if status not in TRANSIENT_HTTP_STATUSES or attempt == 4:
                raise
            delay = min(5 * (2 ** attempt), 30)
            print(
                f"ARGOS_RESOURCE_DOWNLOAD_RETRY status={status} "
                f"attempt={attempt + 1}/5 wait_seconds={delay}",
                flush=True,
            )
            time.sleep(delay)


def translate_in_chunks(translator, text):
    # Keep chunks modest for the local neural model; preserve paragraph boundaries.
    paragraphs = [p.strip() for p in text.splitlines() if p.strip()]
    if not paragraphs:
        paragraphs = [text.strip()]
    chunks = []
    current = ""
    for paragraph in paragraphs:
        while len(paragraph) > 3000:
            if current:
                chunks.append(current)
                current = ""
            chunks.append(paragraph[:3000])
            paragraph = paragraph[3000:]
        candidate = f"{current}\n{paragraph}".strip() if current else paragraph
        if len(candidate) > 3000 and current:
            chunks.append(current)
            current = paragraph
        else:
            current = candidate
    if current:
        chunks.append(current)
    translated = [translate_chunk_with_retry(translator, chunk) for chunk in chunks]
    result = "\n\n".join(part for part in translated if part)
    if len(result) < 20:
        raise RuntimeError("TRANSLATION_OUTPUT_TOO_SHORT")
    return result


def translate_dialogue_segments(translator, source_segments):
    """Translate dialogue independently while retaining speaker identity and timing."""
    if not isinstance(source_segments, list) or not source_segments or len(source_segments) > 2000:
        raise RuntimeError("TRANSLATION_SOURCE_SEGMENTS_INVALID")
    translated_segments = []
    previous_start = -1.0
    for segment in source_segments:
        if (not isinstance(segment, dict) or not isinstance(segment.get("text"), str)
                or not segment["text"].strip() or len(segment["text"]) > 20000
                # Analysis deliberately stores null when diarization cannot assign
                # a speaker. Translation must preserve that unknown value rather
                # than inventing an identity; speaker-aware dubbing can still
                # require a human-confirmed speaker before voice assignment.
                or (segment.get("speakerId") is not None and
                    (not isinstance(segment.get("speakerId"), str) or not segment["speakerId"].strip()))
                or not isinstance(segment.get("startSeconds"), (int, float))
                or not isinstance(segment.get("endSeconds"), (int, float))
                or segment["startSeconds"] < previous_start
                or segment["endSeconds"] <= segment["startSeconds"]):
            raise RuntimeError("TRANSLATION_SOURCE_SEGMENT_INVALID")
        previous_start = segment["startSeconds"]
        translated_text = translate_chunk_with_retry(translator, segment["text"].strip())
        if not translated_text:
            raise RuntimeError("TRANSLATION_SEGMENT_EMPTY")
        translated_segments.append({**segment, "translatedText": translated_text})
    return translated_segments


def main():
    jobs = api(
        "GET",
        "/rest/v1/video_translations?select=*&status=eq.queued&order=created_at.asc&limit=1",
    ).json()
    if not jobs:
        print("TRANSLATION_QUEUE_EMPTY")
        return
    job = jobs[0]
    job_id = job["id"]
    claimed = api(
        "PATCH",
        f"/rest/v1/video_translations?id=eq.{job_id}&status=eq.queued",
        json={"status": "processing", "started_at": datetime.now(timezone.utc).isoformat()},
    ).json()
    if len(claimed) != 1:
        raise RuntimeError("TRANSLATION_JOB_CLAIM_FAILED")
    try:
        source_language = str(job.get("source_language", "")).lower()
        target_language = str(job.get("target_language", "")).lower()
        if (source_language, target_language) not in {("ar", "en"), ("en", "ar")}:
            raise RuntimeError("UNSUPPORTED_TRANSLATION_LANGUAGE")
        original = job.get("original_text", "").strip()
        if len(original) < 20 or len(original) > 50000:
            raise RuntimeError("TRANSLATION_SOURCE_TEXT_INVALID")
        analysis_rows = api(
            "GET",
            f"/rest/v1/video_analyses?select=id,dialogue_segments&id=eq.{job['analysis_id']}&limit=1",
        ).json()
        if len(analysis_rows) != 1 or not isinstance(analysis_rows[0].get("dialogue_segments"), list):
            raise RuntimeError("TRANSLATION_SOURCE_SEGMENTS_NOT_FOUND")
        source_segments = analysis_rows[0]["dialogue_segments"]
        translated_segments = translate_dialogue_segments(source_language, target_language, source_segments)
        translated = "\n".join(item["translatedText"] for item in translated_segments)
        if len(translated) > 50000:
            raise RuntimeError("TRANSLATION_OUTPUT_TOO_LARGE")
        api(
            "PATCH",
            f"/rest/v1/video_translations?id=eq.{job_id}&status=eq.processing",
            json={
                "status": "completed",
                "translated_text": translated,
                "translated_segments": translated_segments,
                "engine": f"google-translate-segmented-{source_language}-{target_language}",
                "error_code": None,
                "completed_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        print(f"TRANSLATION_COMPLETED id={job_id} segments={len(translated_segments)} source_chars={len(original)} translated_chars={len(translated)}")
    except Exception as error:
        raw = str(error)
        code = raw if raw.isupper() and len(raw) <= 100 else "BIDIRECTIONAL_TRANSLATION_FAILED"
        api(
            "PATCH",
            f"/rest/v1/video_translations?id=eq.{job_id}&status=eq.processing",
            json={"status": "failed", "error_code": code, "completed_at": datetime.now(timezone.utc).isoformat()},
        )
        print(code)
        raise


if __name__ == "__main__":
    main()
