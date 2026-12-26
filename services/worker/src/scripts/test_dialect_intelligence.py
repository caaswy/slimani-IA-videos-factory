#!/usr/bin/env python3
"""Expanded dialect benchmark: 24 cross-language cases plus 4 same-language edits.

This is a diagnostic benchmark, not a claim of perfect dialect quality.
It uses synthetic examples only and never uploads a user's source transcript.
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

# Two varied examples for each of the 12 cross-language directions, plus
# one same-language proofreading case for each supported language.
# Meaning anchors are for human review; they are not an automated quality score.
EXAMPLES = [
    # Moroccan Darija -> other languages
    ("ary", "en", "البارح مشيت للسوق وشريت الخضرة ورجعت للدار مع العشية.", "Yesterday I went to the market, bought vegetables, and returned home in the late afternoon/evening."),
    ("ary", "en", "إلى وصلتي قبل السبعة عيط ليا، حيث من بعد غادي نكون خارج.", "If you arrive before seven, call me because I will be out afterward."),
    ("ary", "arz", "البارح مشيت للسوق وشريت الخضرة ورجعت للدار مع العشية.", "Yesterday I went to the market, bought vegetables, and returned home in the evening."),
    ("ary", "arz", "ما تبدل حتى حاجة فالتقرير حتى نتأكدو من الأرقام.", "Do not change anything in the report until we verify the numbers."),
    ("ary", "ar", "البارح مشيت للسوق وشريت الخضرة ورجعت للدار مع العشية.", "Yesterday I went to the market, bought vegetables, and returned home in the evening."),
    ("ary", "ar", "ما تبدل حتى حاجة فالتقرير حتى نتأكدو من الأرقام.", "Do not change anything in the report until we verify the numbers."),
    # Egyptian Arabic -> other languages
    ("arz", "en", "امبارح رحت السوق واشتريت خضار ورجعت البيت بالليل.", "Yesterday I went to the market, bought vegetables, and returned home at night."),
    ("arz", "en", "لو خلصت الشغل بدري، ابعتلي رسالة قبل ما تتحرك.", "If you finish work early, send me a message before you leave."),
    ("arz", "ary", "امبارح رحت السوق واشتريت خضار ورجعت البيت بالليل.", "Yesterday I went to the market, bought vegetables, and returned home at night."),
    ("arz", "ary", "ما تغير حتى حاجة فالتقرير حتى نتأكدو من الأرقام.", "Do not change anything in the report until we verify the numbers."),
    ("arz", "ar", "امبارح رحت السوق واشتريت خضار ورجعت البيت بالليل.", "Yesterday I went to the market, bought vegetables, and returned home at night."),
    ("arz", "ar", "لو خلصت الشغل بدري، ابعتلي رسالة قبل ما تتحرك.", "If you finish work early, send me a message before you leave."),
    # Modern Standard Arabic -> other languages
    ("ar", "en", "تُظهر التجربة أن التخطيط الجيد يقلل الأخطاء ويوفر الوقت.", "The experiment shows that good planning reduces errors and saves time."),
    ("ar", "en", "لن يبدأ الاجتماع قبل وصول النسخة النهائية من التقرير.", "The meeting will not start before the final version of the report arrives."),
    ("ar", "ary", "تُظهر التجربة أن التخطيط الجيد يقلل الأخطاء ويوفر الوقت.", "The experiment shows that good planning reduces errors and saves time."),
    ("ar", "ary", "لن يبدأ الاجتماع قبل وصول النسخة النهائية من التقرير.", "The meeting will not start before the final version of the report arrives."),
    ("ar", "arz", "تُظهر التجربة أن التخطيط الجيد يقلل الأخطاء ويوفر الوقت.", "The experiment shows that good planning reduces errors and saves time."),
    ("ar", "arz", "لن يبدأ الاجتماع قبل وصول النسخة النهائية من التقرير.", "The meeting will not start before the final version of the report arrives."),
    # English -> other languages
    ("en", "ar", "The team reviewed the evidence before making its decision.", "The team reviewed the evidence before making its decision."),
    ("en", "ar", "Please keep the original file; the revised copy is only for testing.", "Please keep the original file; the revised copy is only for testing."),
    ("en", "ary", "The team reviewed the evidence before making its decision.", "The team reviewed the evidence before making its decision."),
    ("en", "ary", "Please keep the original file; the revised copy is only for testing.", "Please keep the original file; the revised copy is only for testing."),
    ("en", "arz", "The team reviewed the evidence before making its decision.", "The team reviewed the evidence before making its decision."),
    ("en", "arz", "Please keep the original file; the revised copy is only for testing.", "Please keep the original file; the revised copy is only for testing."),
    # Same-language proofreading / natural polishing (no translation)
    ("ary", "ary", "هاد التجربة كتبين بلي التخطيط مزيان كيعاون باش نقصو من الأخطاء ونربحو الوقت.", "Same meaning in natural Moroccan Darija; preserve Moroccan wording."),
    ("arz", "arz", "التجربة دي بتوضح إن التخطيط الكويس بيساعدنا نقلل الأخطاء ونوفر وقت.", "Same meaning in natural Egyptian Arabic; preserve Egyptian wording."),
    ("ar", "ar", "توضح هذه التجربة أن التخطيط الجيد يساعد على تقليل الأخطاء وتوفير الوقت.", "Same meaning in clear Modern Standard Arabic; do not convert to a dialect."),
    ("en", "en", "This test show that good planning help reduce mistakes and save time.", "This test shows that good planning helps reduce mistakes and save time."),
]

def ask(source_code, target_code, source_text):
    source_name = LANGUAGES[source_code]
    target_name = LANGUAGES[target_code]
    same_language = source_code == target_code
    system = (
        "You are a careful multilingual transcript editor for a video production system. "
        "Preserve every factual detail, names, numbers, chronology, negation, and intent. "
        "Preserve time-of-day distinctions precisely and conservatively. In particular, Arabic "
        "'بالليل' and 'في الليل' mean 'at night' and must not become 'in the evening' or 'in the afternoon'; "
        "'في المساء' means 'in the evening'; 'في العصر' means 'in the afternoon'. Moroccan "
        "'مع العشية' can refer to late afternoon or toward evening depending on context: translate it "
        "as 'toward evening' or another wording that retains the ambiguity, and never reduce it to "
        "plain 'in the afternoon' without clear context. In Egyptian Arabic, prefer 'آخر النهار' or "
        "'ناحية آخر النهار' when that preserves the source ambiguity; do not turn it into 'وقت المغرب' "
        "or imply sunset/prayer time unless the source explicitly says that. Do not infer a more precise "
        "time than the source. "
        "Do not add facts, explanations, greetings, or commentary. "
        "Return only the transformed transcript in the requested target language. "
        "If source and target are the same, proofread and naturally polish lightly without translating "
        "or changing the language variety. "
        "Never turn Moroccan Darija into Egyptian Arabic or vice versa unless explicitly requested. "
        "Use natural target-language spelling and spacing; avoid awkward split words and unnecessary "
        "English code-switching when a natural target-language term exists. In Moroccan Darija, prefer "
        "the natural Arabic word 'الملف' for a generic computer file when no specific reason requires "
        "the English loanword; do not output 'الفايل' merely by copying English wording. "
        "For Egyptian Arabic, use natural connected spelling and spacing; avoid inserting spaces "
        "inside prefixes or clitics (for example, write 'للاختبار' rather than 'للـاختبار' or "
        "'لل اختبار') and avoid unnatural hybrid spellings."
    )
    task = (
        "Proofread and lightly polish in the same language/variety. Do not translate."
        if same_language else
        "Translate and naturally adapt the wording for the target audience while preserving meaning."
    )
    user = (
        f"Source language/variety: {source_name} (code {source_code}).\n"
        f"Target language/variety: {target_name} (code {target_code}).\n"
        f"{task}\n"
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
            output = result["choices"][0]["message"]["content"].strip()
            if len(output) < 5:
                raise RuntimeError("EMPTY_MODEL_OUTPUT")
            return output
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
    total = len(EXAMPLES)
    for index, (source, target, source_text, meaning_anchor) in enumerate(EXAMPLES, 1):
        try:
            output = ask(source, target, source_text)
            mode = "same-language-edit" if source == target else "translation"
            print(f"CASE {index:02d}/{total} {source}->{target} mode={mode}")
            print(f"SOURCE: {source_text}")
            print(f"OUTPUT: {output}")
            print(f"REVIEW ANCHOR: {meaning_anchor}")
            print("---")
        except Exception as error:
            failures += 1
            print(f"CASE {index:02d}/{total} FAILED {source}->{target}: {error}", file=sys.stderr)
    print(f"DIALECT_BENCHMARK_SUMMARY cases={total} failed={failures} model={MODEL}")
    if failures:
        raise SystemExit(1)

if __name__ == "__main__":
    main()
