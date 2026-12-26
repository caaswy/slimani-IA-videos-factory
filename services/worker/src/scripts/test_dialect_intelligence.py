#!/usr/bin/env python3
"""Benchmark the 12 required source/target language directions with Groq.

This is a diagnostic benchmark, not a claim of perfect dialect quality.
It uses short synthetic examples and never uploads a user's source transcript.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

API_KEY = os.environ.get("GROQ_API_KEY", "").strip()
MODEL = os.environ.get("GROQ_MODEL", "openai/gpt-oss-120b").strip()
ENDPOINT = "https://api.groq.com/openai/v1/chat/completions"
USER_AGENT = "Slimani-AI-Videos-Factory/0.1 (+https://github.com/caaswy/slimani-IA-videos-factory)"
LANGUAGES = {
    "en": "natural English",
    "ar": "Modern Standard Arabic (الفصحى), not a dialect",
    "ary": "natural Moroccan Darija (الدارجة المغربية), not Egyptian",
    "arz": "natural Egyptian Arabic (العامية المصرية), not Moroccan",
}

# Each example has a stable meaning anchor. Human review is still required.
EXAMPLES = [
    ("ary", "en", "البارح مشيت للسوق وشريت الخضرة ورجعت للدار مع العشية.", "Yesterday I went to the market, bought vegetables, and returned home in the evening."),
    ("ary", "arz", "البارح مشيت للسوق وشريت الخضرة ورجعت للدار مع العشية.", "Yesterday I went to the market, bought vegetables, and returned home in the evening."),
    ("ary", "ar", "البارح مشيت للسوق وشريت الخضرة ورجعت للدار مع العشية.", "Yesterday I went to the market, bought vegetables, and returned home in the evening."),
    ("arz", "en", "امبارح رحت السوق واشتريت خضار ورجعت البيت بالليل.", "Yesterday I went to the market, bought vegetables, and returned home at night."),
    ("arz", "ary", "امبارح رحت السوق واشتريت خضار ورجعت البيت بالليل.", "Yesterday I went to the market, bought vegetables, and returned home at night."),
    ("arz", "ar", "امبارح رحت السوق واشتريت خضار ورجعت البيت بالليل.", "Yesterday I went to the market, bought vegetables, and returned home at night."),
    ("ar", "en", "تُظهر التجربة أن التخطيط الجيد يقلل الأخطاء ويوفر الوقت.", "The experiment shows that good planning reduces mistakes and saves time."),
    ("ar", "ary", "تُظهر التجربة أن التخطيط الجيد يقلل الأخطاء ويوفر الوقت.", "The experiment shows that good planning reduces mistakes and saves time."),
    ("ar", "arz", "تُظهر التجربة أن التخطيط الجيد يقلل الأخطاء ويوفر الوقت.", "The experiment shows that good planning reduces mistakes and saves time."),
    ("en", "ar", "The team reviewed the evidence before making its decision.", "The team reviewed the evidence before making its decision."),
    ("en", "ary", "The team reviewed the evidence before making its decision.", "The team reviewed the evidence before making its decision."),
    ("en", "arz", "The team reviewed the evidence before making its decision.", "The team reviewed the evidence before making its decision."),
]

def ask(source_code, target_code, source_text):
    source_name = LANGUAGES[source_code]
    target_name = LANGUAGES[target_code]
    system = (
        "You are a careful multilingual transcript editor for a video production system. "
        "Preserve every factual detail, names, numbers, chronology, negation, and intent. "
        "Do not add facts, explanations, greetings, or commentary. "
        "Return only the transformed transcript in the requested target language. "
        "If source and target are the same, proofread lightly without changing the variety. "
        "Never turn Moroccan Darija into Egyptian Arabic or vice versa unless explicitly requested."
    )
    user = (
        f"Source language/variety: {source_name} (code {source_code}).\n"
        f"Target language/variety: {target_name} (code {target_code}).\n"
        "Translate and naturally adapt the wording for the target audience while preserving meaning.\n"
        "Important: English source text must be understood directly; do not translate it through Arabic.\n"
        f"SOURCE TRANSCRIPT:\n{source_text}"
    )
    payload = json.dumps({
        "model": MODEL,
        "temperature": 0.1,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    }).encode("utf-8")
    request = urllib.request.Request(
        ENDPOINT, data=payload,
        headers={
            "Authorization": f"Bearer {API_KEY}",
            "Content-Type": "application/json",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=90) as response:
                result = json.loads(response.read().decode("utf-8"))
            text = result["choices"][0]["message"]["content"].strip()
            if len(text) < 5:
                raise RuntimeError("EMPTY_MODEL_OUTPUT")
            return text
        except urllib.error.HTTPError as error:
            if error.code not in (429, 500, 502, 503, 504) or attempt == 3:
                detail = error.read().decode("utf-8", "replace")[:500]
                raise RuntimeError(f"GROQ_HTTP_{error.code}: {detail}") from error
            time.sleep(2 ** attempt)
    raise RuntimeError("GROQ_RETRY_EXHAUSTED")

def main():
    if not API_KEY:
        raise SystemExit("MISSING_GROQ_API_KEY: add GROQ_API_KEY as a GitHub Actions secret to run the free-tier benchmark.")
    failures = 0
    for index, (source, target, text, meaning_anchor) in enumerate(EXAMPLES, 1):
        try:
            output = ask(source, target, text)
            print(f"CASE {index:02d}/12 {source}->{target}")
            print(f"SOURCE: {text}")
            print(f"OUTPUT: {output}")
            print(f"MEANING CHECK: {meaning_anchor}")
            print("---")
        except Exception as error:
            failures += 1
            print(f"CASE {index:02d}/12 FAILED {source}->{target}: {error}", file=sys.stderr)
    print(f"DIALECT_BENCHMARK_SUMMARY cases={len(EXAMPLES)} failed={failures} model={MODEL}")
    if failures:
        raise SystemExit(1)

if __name__ == "__main__":
    main()
