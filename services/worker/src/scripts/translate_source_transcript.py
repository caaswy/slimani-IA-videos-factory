#!/usr/bin/env python3
"""Translate one completed Arabic source transcript to English with the free Argos model."""
import os
import time
from datetime import datetime, timezone
import requests
import argostranslate.package
import argostranslate.translate

BASE = os.environ["SUPABASE_URL"].rstrip("/")
KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
HEADERS = {
    "apikey": KEY,
    "Authorization": f"Bearer {KEY}",
    "Content-Type": "application/json",
    "Prefer": "return=representation",
}
TIMEOUT = 90
TRANSIENT_HTTP_STATUSES = {429, 500, 502, 503, 504}


def api(method, path, **kwargs):
    response = requests.request(method, BASE + path, headers=HEADERS, timeout=TIMEOUT, **kwargs)
    response.raise_for_status()
    return response


def install_arabic_english_model():
    argostranslate.package.update_package_index()
    packages = argostranslate.package.get_available_packages()
    match = next((p for p in packages if p.from_code == "ar" and p.to_code == "en"), None)
    if match is None:
        raise RuntimeError("ARGOS_AR_EN_PACKAGE_NOT_FOUND")
    package_path = match.download()
    argostranslate.package.install_from_path(package_path)
    argostranslate.translate.load_installed_languages()
    source = argostranslate.translate.get_language_from_code("ar")
    target = argostranslate.translate.get_language_from_code("en")
    if source is None or target is None:
        raise RuntimeError("ARGOS_LANGUAGE_MODEL_NOT_INSTALLED")
    translator = source.get_translation(target)
    if translator is None:
        raise RuntimeError("ARGOS_AR_EN_TRANSLATOR_NOT_AVAILABLE")
    return translator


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
        if job.get("source_language") != "ar" or job.get("target_language") != "en":
            raise RuntimeError("UNSUPPORTED_TRANSLATION_LANGUAGE")
        original = job.get("original_text", "").strip()
        if len(original) < 20 or len(original) > 50000:
            raise RuntimeError("TRANSLATION_SOURCE_TEXT_INVALID")
        translator = install_arabic_english_model()
        translated = translate_in_chunks(translator, original)
        api(
            "PATCH",
            f"/rest/v1/video_translations?id=eq.{job_id}&status=eq.processing",
            json={
                "status": "completed",
                "translated_text": translated[:50000],
                "engine": "argos-translate",
                "error_code": None,
                "completed_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        print(f"TRANSLATION_COMPLETED id={job_id} source_chars={len(original)} translated_chars={len(translated)}")
    except Exception as error:
        raw = str(error)
        code = raw if raw.isupper() and len(raw) <= 100 else "ARABIC_TO_ENGLISH_TRANSLATION_FAILED"
        api(
            "PATCH",
            f"/rest/v1/video_translations?id=eq.{job_id}&status=eq.processing",
            json={"status": "failed", "error_code": code, "completed_at": datetime.now(timezone.utc).isoformat()},
        )
        print(code)
        raise


if __name__ == "__main__":
    main()
