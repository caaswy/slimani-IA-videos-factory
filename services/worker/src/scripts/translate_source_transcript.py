#!/usr/bin/env python3
"""Translate one explicitly selected queued English/Arabic transcript job."""
import os
import re
import time
from datetime import datetime, timezone

import requests

BASE = os.environ.get("SUPABASE_URL", "").rstrip("/")
KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "")
REQUEST_ID = os.environ.get("TRANSLATION_REQUEST_ID", "").strip()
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


def normalize_language_code(value):
    """Map UI/database language labels to the supported ISO-639-1 codes."""
    raw = str(value or "").strip().lower()
    if raw in {"العربية", "العربية الفصحى"}:
        return "ar"
    normalized = re.sub(r"[^a-z0-9]+", " ", raw).strip()
    aliases = {
        "en": "en",
        "eng": "en",
        "english": "en",
        "ar": "ar",
        "ara": "ar",
        "arabic": "ar",
        "modern standard arabic": "ar",
        "msa": "ar",
        "العربية": "ar",
        "العربية الفصحى": "ar",
    }
    code = aliases.get(normalized)
    if not code:
        raise RuntimeError("UNSUPPORTED_TRANSLATION_LANGUAGE")
    return code


# Curated London place-name glossary; names are protected from literal translation.
ARABIC_PLACE_NAMES = {
    "Guardian Travel": "غارديان ترافل",
    "Tower Bridge": "جسر البرج",
    "Tower of London": "برج لندن",
    "The Shard": "ذا شارد",
    "Borough Market": "سوق بورو",
    "Leadenhall Market": "سوق ليدنهول",
    "St Paul's Cathedral": "كاتدرائية سانت بول",
    "St. Paul's Cathedral": "كاتدرائية سانت بول",
    "Brick Lane": "بريك لين",
    "Trafalgar Square": "ميدان ترافالغار",
    "Big Ben": "بيغ بن",
    "Houses of Parliament": "مبنى البرلمان البريطاني",
    "Palace of Westminster": "قصر وستمنستر",
    "London Eye": "عين لندن",
    "Westminster Abbey": "دير وستمنستر",
    "Jubilee Gardens": "حدائق اليوبيل",
    "Piccadilly Circus": "سيرك بيكاديللي",
    "Buckingham Palace": "قصر باكنغهام",
    "Hyde Park": "هايد بارك",
    "Natural History Museum": "متحف التاريخ الطبيعي",
    "Portobello Road Market": "سوق طريق بورتوبيللو",
    "Finsbury Park": "فينسبري بارك",
    "Hampstead Heath": "هامستيد هيث",
    "Old Church Street": "شارع أولد تشيرش",
    "Central London": "وسط لندن",
    "London skyline": "أفق لندن",
    "Thames River Cruises": "رحلات نهر التايمز",
    "River Thames": "نهر التايمز",
}

def protect_place_names(text):
    """Replace known English place names with stable tokens before translation."""
    protected = {}
    output = text
    terms = sorted(ARABIC_PLACE_NAMES, key=len, reverse=True)
    for index, term in enumerate(terms):
        token = f"ZXQSLIMANI{index:03d}QXZ"
        pattern = re.compile(r"(?<![A-Za-z0-9])" + re.escape(term) + r"(?![A-Za-z0-9])", re.IGNORECASE)
        output, count = pattern.subn(token, output)
        if count:
            protected[token] = ARABIC_PLACE_NAMES[term]
    return output, protected

def restore_place_names(translated_text, protected):
    """Restore every protected name; fail closed if the translator drops a token."""
    output = translated_text
    for token, arabic_name in protected.items():
        if output.count(token) != 1:
            raise RuntimeError("TRANSLATION_PLACE_NAME_TOKEN_LOST")
        output = output.replace(token, arabic_name)
    return output

# Exact, evidence-based repairs for recurring London-name renderings observed in QA.
# Keep this list narrow: ambiguous phrases are deliberately not auto-corrected.
ARABIC_PLACE_NAME_OUTPUT_FIXES = {
    "صحيفة الجارديان السفر": "غارديان ترافل",
    "لندن جسر البرج": "جسر البرج",
    "سوق بارا": "سوق بورو",
    "سوق الرصاص والقاعة": "سوق ليدنهول",
    "ساحة تريفالجار": "ميدان ترافالغار",
    "حديقة العهد": "حدائق اليوبيل",
    "سيرك بيكارديلي": "سيرك بيكاديللي",
    "نهر تيمس كروبس": "رحلات نهر التايمز",
    "وسط مدينة لندن": "وسط لندن",
}

def normalize_arabic_place_name_output(text):
    """Repair only exact, previously observed London-name translation errors."""
    output = text
    for incorrect, canonical in ARABIC_PLACE_NAME_OUTPUT_FIXES.items():
        output = output.replace(incorrect, canonical)
    return output


def translate_google_chunk(source_code, target_code, chunk):
    if (source_code, target_code) not in {("ar", "en"), ("en", "ar")}:
        raise RuntimeError("UNSUPPORTED_TRANSLATION_LANGUAGE")
    response = requests.get(
        "https://translate.googleapis.com/translate_a/single",
        params={"client": "gtx", "sl": source_code, "tl": target_code, "dt": "t", "q": chunk},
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
    for attempt in range(4):
        try:
            return translate_google_chunk(source_code, target_code, chunk)
        except requests.exceptions.HTTPError as error:
            status = error.response.status_code if error.response is not None else None
            if status not in TRANSIENT_HTTP_STATUSES or attempt == 3:
                raise
            delay = min(3 * (2 ** attempt), 20)
            print(f"GOOGLE_TRANSLATION_RETRY status={status} attempt={attempt + 1}/4 wait_seconds={delay}", flush=True)
            time.sleep(delay)
        except (requests.exceptions.Timeout, requests.exceptions.ConnectionError):
            if attempt == 3:
                raise RuntimeError("GOOGLE_TRANSLATION_NETWORK_UNAVAILABLE")
            time.sleep(min(3 * (2 ** attempt), 20))


def translate_dialogue_segments(source_code, target_code, source_segments):
    if not isinstance(source_segments, list) or not source_segments or len(source_segments) > 2000:
        raise RuntimeError("TRANSLATION_SOURCE_SEGMENTS_INVALID")
    translated_segments = []
    previous_start = -1.0
    for segment in source_segments:
        if (
            not isinstance(segment, dict)
            or not isinstance(segment.get("text"), str)
            or not segment["text"].strip()
            or len(segment["text"]) > 20000
            or (segment.get("speakerId") is not None and
                (not isinstance(segment.get("speakerId"), str) or not segment["speakerId"].strip()))
            or not isinstance(segment.get("startSeconds"), (int, float))
            or not isinstance(segment.get("endSeconds"), (int, float))
            or segment["startSeconds"] < previous_start
            or segment["endSeconds"] <= segment["startSeconds"]
        ):
            raise RuntimeError("TRANSLATION_SOURCE_SEGMENT_INVALID")
        previous_start = segment["startSeconds"]
        source_text = segment["text"].strip()
        if target_code == "ar":
            protected_text, protected_names = protect_place_names(source_text)
            translated_text = translate_chunk_with_retry(source_code, target_code, protected_text)
            translated_text = restore_place_names(translated_text, protected_names)
            translated_text = normalize_arabic_place_name_output(translated_text)
        else:
            translated_text = translate_chunk_with_retry(source_code, target_code, source_text)
        translated_segments.append({**segment, "translatedText": translated_text})
    return translated_segments


def main():
    if not re.fullmatch(r"[0-9a-fA-F-]{36}", REQUEST_ID):
        raise RuntimeError("EXACT_TRANSLATION_REQUEST_ID_REQUIRED")
    jobs = api(
        "GET",
        f"/rest/v1/video_translations?select=*&id=eq.{REQUEST_ID}&status=eq.queued&limit=1",
    ).json()
    if len(jobs) != 1:
        raise RuntimeError("SELECTED_TRANSLATION_JOB_NOT_QUEUED")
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
        source_language = normalize_language_code(job.get("source_language"))
        target_language = normalize_language_code(job.get("target_language"))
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
        print(f"TRANSLATION_COMPLETED id={job_id} segments={len(translated_segments)} source_chars={len(original)} translated_chars={len(translated)}", flush=True)
    except Exception as error:
        raw = str(error)
        code = raw if raw.isupper() and len(raw) <= 100 else "BIDIRECTIONAL_TRANSLATION_FAILED"
        api(
            "PATCH",
            f"/rest/v1/video_translations?id=eq.{job_id}&status=eq.processing",
            json={"status": "failed", "error_code": code, "completed_at": datetime.now(timezone.utc).isoformat()},
        )
        print(code, flush=True)
        raise


if __name__ == "__main__":
    main()
