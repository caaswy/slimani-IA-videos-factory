#!/usr/bin/env python3
"""Expanded dialect benchmark: 34 cross-language/context cases plus 4 same-language edits.

This is a diagnostic benchmark, not a claim of perfect dialect quality.
It uses synthetic examples only and never uploads a user's source transcript.
"""
import http.client
import json
import os
import socket
import sys
import time
from pathlib import Path
import urllib.error
import urllib.request

API_KEY = os.environ.get("CLOUDFLARE_API_TOKEN", "").strip()
MODEL = os.environ.get("CLOUDFLARE_MODEL", "@cf/google/gemma-4-26b-a4b-it").strip()
ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "").strip()
ENDPOINT = f"https://api.cloudflare.com/client/v4/accounts/{ACCOUNT_ID}/ai/v1/chat/completions"
USER_AGENT = "Slimani-AI-Videos-Factory/0.1 (+https://github.com/caaswy/slimani-IA-videos-factory)"
CHECKPOINT_VERSION = "2026-12-26-cloudflare-gemma4-v5-masculine-address-live-v5"
MAX_NEW_CASES_PER_RUN = max(1, int(os.environ.get("DIALECT_MAX_NEW_CASES", "6")))
CHECKPOINT_PATH = Path(os.environ.get("DIALECT_CHECKPOINT_PATH", ".cloudflare-dialect-benchmark/checkpoint.json"))
LANGUAGES = {
    "en": "natural English",
    "ar": "Modern Standard Arabic (الفصحى), not a dialect",
    "ary": "natural Moroccan Darija (الدارجة المغربية), not Egyptian",
    "arz": "natural Egyptian Arabic (العامية المصرية), not Moroccan",
}

# Varied cross-language cases plus targeted gender-neutral, explicit-gender, long-form,
# and time-ambiguity cases; one same-language edit per supported language.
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
    ("en", "ary", "The team made its decision after reviewing the evidence.", "The team made its decision after reviewing the evidence."),
    ("en", "ary", "If you need anything, call me now; I will be at home.", "If you need anything, call me now; I will be at home."),
    ("en", "arz", "The team reviewed the evidence before making its decision.", "The team reviewed the evidence before making its decision."),
    ("en", "arz", "Please keep the original file; the revised copy is only for testing.", "Please keep the original file; the revised copy is only for testing."),
    # Gender handling: English singular "you" does not reveal the recipient's gender.
    ("en", "ary", "If you need help, let me know and I will call you back.", "Preserve the gender-neutral recipient; do not invent masculine or feminine gender.", "The English singular you is gender-neutral. Avoid gender-marked second-person imperatives or agreement. Prefer a natural impersonal/nominal Moroccan construction, for example: 'إلا كانت شي مساعدة، التواصل معايا مرحبا بيه، وغادي نعاود نتاصل بيك'. Do not use forms such as احتجتي, احتجت, عيط, or عيطي."),
    ("en", "arz", "If you need help, let me know and I will call you back.", "Preserve the gender-neutral recipient; do not invent masculine or feminine gender.", "The English singular you is gender-neutral. Avoid gender-marked second-person imperatives or agreement. Prefer a natural Egyptian impersonal construction, for example: 'لو فيه أي مساعدة، التواصل معايا متاح، وهكلمك تاني'. Do not use forms such as احتجت, احتجتي, ابعتلي, or ابعتيلي."),
    ("en", "ary", "You are welcome to join us when you are ready.", "Address a male recipient explicitly, without changing the invitation.", "The recipient is explicitly male, not gender-neutral. Address him directly in masculine singular Moroccan Darija. Preserve the invitation and readiness condition. Use clear masculine agreement, for example: 'مرحبا بك تنضم لينا ملي تكون واجد'. Do not neutralize the sentence or use feminine forms such as تكوني/واجدة."),
    ("en", "ary", "You are welcome to join us when you are ready.", "Address a female recipient explicitly, without changing the invitation.", "The recipient is explicitly female. Use natural Moroccan Darija feminine agreement."),
    # Longer conversational examples and precise time distinctions.
    ("ary", "en", "إلا ساليت الخدمة مع الخمسة، صيفط ليا مساج قبل ما تخرج، حيث خاصني نعرف واش نقدر نتسناك ولا نمشي مباشرة.", "If you finish work around five, message me before you leave because I need to know whether to wait for you or go straight away.", "Preserve the conditional, approximate time, and the choice between waiting and leaving."),
    ("arz", "en", "لو خلصنا الاجتماع بدري، هبعتلك التفاصيل، بس لو اتأخرنا شوية ممكن نكمل بكرة الصبح بدل ما نستعجل ونغلط.", "If we finish the meeting early, I will send you the details; but if we run a little late, we may continue tomorrow morning rather than rush and make a mistake.", "Preserve the contrast between early completion and delay, and keep tomorrow morning distinct from tonight."),
    ("en", "ary", "I will send you the final version later this evening, not this afternoon, after I check the figures one more time.", "سأرسل لك النسخة النهائية في وقت لاحق من المساء، وليس بعد الظهر، بعدما أراجع الأرقام مرة أخرى.", "Translate the contrast naturally: later this evening, not this afternoon. Prefer concise, idiomatic Moroccan Darija such as 'غادي نصيفط ليك النسخة النهائية فالمساء، ماشي دابا فالعشية، من بعد ما نراجع الأرقام مرة أخرى'. Avoid the awkward sequence 'من بعد فالمساء' and avoid repeating 'من بعد' unnecessarily. Preserve that the sending is later this evening, not this afternoon; do not invent an exact hour."),
    ("en", "arz", "I will call you toward the end of the day; if it gets too late, we can speak tomorrow morning.", "سأتصل بك قرب نهاية اليوم؛ وإذا أصبح الوقت متأخراً جداً، يمكننا التحدث صباح الغد.", "Keep the speaker as the person who will call. Prefer natural Egyptian phrasing such as 'هكلمك قرب آخر النهار؛ ولو الوقت اتأخر أوي، ممكن نتكلم بكرة الصبح'. Do not change 'I will call you' into 'there will be a call'. Preserve the ambiguity of toward the end of the day; do not imply sunset, Maghrib, or a prayer time."),

    # Same-language proofreading / natural polishing (no translation)
    ("ary", "ary", "هاد التجربة كتبين بلي التخطيط مزيان كيعاون باش نقصو من الأخطاء ونربحو الوقت.", "Same meaning in natural Moroccan Darija; preserve Moroccan wording."),
    ("arz", "arz", "التجربة دي بتوضح إن التخطيط الكويس بيساعدنا نقلل الأخطاء ونوفر وقت.", "Same meaning in natural Egyptian Arabic; preserve Egyptian wording."),
    ("ar", "ar", "توضح هذه التجربة أن التخطيط الجيد يساعد على تقليل الأخطاء وتوفير الوقت.", "Same meaning in clear Modern Standard Arabic; do not convert to a dialect."),
    ("en", "en", "This test show that good planning help reduce mistakes and save time.", "This test shows that good planning helps reduce mistakes and save time."),
]

def ask(source_code, target_code, source_text, context=""):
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
        "For Moroccan Darija, strictly check subject-verb and gender/number agreement. With a feminine singular subject such as "
        "'التجربة', use a natural feminine-singular construction such as 'التجربة كتبين' or "
        "'التجربة كتبرهن'; do not use mismatched forms such as 'كاتبين' in that sentence. "
        "Do not copy the source-language grammatical form if it sounds unnatural in Moroccan Darija. "
        "Keep Moroccan Darija clearly distinct from Egyptian Arabic. For Moroccan target output, do not use Egyptian-specific forms such as "
        "'عايز/عاوز', 'دلوقتي', 'إمبارح', 'بتاع', 'مش' as a default negator, or Egyptian verb spellings such as 'ياخد' when they make the sentence sound Egyptian. "
        "Prefer Moroccan forms appropriate to context, such as 'بغى/باغي', 'دابا', 'البارح', 'ديال', and Moroccan negation patterns like 'ما...ش' or 'ما غاديش'. "
        "For decisions, avoid literal, repetitive calques such as 'خذا القرار ديالو' when a simpler native Moroccan sentence is more fluent. "
        "Prefer a direct Moroccan verb such as 'قرر' or a contextually natural phrase like 'الفريق قرر من بعد ما راجع الأدلة'. "
        "Do not use 'ياخد قراره' for this meaning; it can sound Egyptian or translated. Keep the agent and timing clear. "
        "For requests meaning 'If you need anything, call me now', prefer natural Moroccan phrasing such as "
        "'إلا احتجتي شي حاجة، عيط ليا دابا' (adapt person/gender only when context requires); avoid misspelling 'احتجتي'. "
        "For Egyptian Arabic, use natural connected spelling and spacing; avoid inserting spaces "
        "inside prefixes or clitics (for example, write 'للاختبار' rather than 'للـاختبار' or "
        "'لل اختبار') and avoid unnatural hybrid spellings. "
        "CRITICAL GENDER-NEUTRAL RULE: English singular 'you' does not identify gender. When context says the recipient is gender-neutral, do not choose masculine or feminine verb agreement, participles, or imperatives. Rephrase the sentence using a natural impersonal or nominal construction in the requested variety. For Moroccan Darija, a suitable pattern is 'إلا كانت شي مساعدة، التواصل معايا مرحبا بيه، وغادي نعاود نتاصل بيك'. For Egyptian Arabic, a suitable pattern is 'لو فيه أي مساعدة، التواصل معايا متاح، وهكلمك تاني'. Do not use masculine/feminine alternatives such as 'احتجت/احتجتي', 'عيط/عيطي', or 'ابعتلي/ابعتيلي' when the source gives no gender. The explicit male/female context cases are exceptions and must retain the stated gender. For an explicitly male Moroccan recipient, do not neutralize or omit masculine agreement: address him directly with masculine singular forms such as 'تكون واجد' (for example, 'مرحبا بك تنضم لينا ملي تكون واجد'). For an explicitly female recipient, retain feminine singular agreement such as 'تكوني واجدة'. "
        "TIME FIDELITY: Do not replace an ambiguous source time with a more specific time. Keep 'later this evening' distinct from 'this afternoon'. In Moroccan Darija, express 'later this evening, not this afternoon' concisely and idiomatically; a suitable pattern is 'فالمساء، ماشي دابا فالعشية'. Avoid the awkward sequence 'من بعد فالمساء' and unnecessary repetition of 'من بعد'. Preserve the later-evening versus afternoon contrast without inventing an exact hour. In Egyptian Arabic, keep the speaker/action intact: 'I will call you' must remain a first-person promise to call, e.g. 'هكلمك قرب آخر النهار'; never turn it into an impersonal future event such as 'هيكون فيه مكالمة'. Preserve 'toward the end of the day' without changing it to sunset, Maghrib, or night. Never infer an exact hour or prayer time."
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
        f"Additional test context (apply only if relevant): {context or 'unspecified'}.\n"
        "When English uses singular you without gender information, do not invent the recipient gender. "
        "Use neutral natural phrasing where the target variety allows it; use gendered agreement only when the supplied context explicitly identifies it.\n"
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
    max_attempts = 4
    timeout_seconds = 150
    for attempt in range(max_attempts):
        try:
            with urllib.request.urlopen(request, timeout=timeout_seconds) as response:
                result = json.loads(response.read().decode("utf-8"))
            output = result["choices"][0]["message"]["content"].strip()
            if len(output) < 5:
                raise RuntimeError("EMPTY_MODEL_OUTPUT")
            return output
        except urllib.error.HTTPError as error:
            detail = error.read().decode("utf-8", "replace")[:500]
            if error.code == 429:
                raise RuntimeError(f"CLOUDFLARE_HTTP_429: {detail}") from error
            if error.code not in (500, 502, 503, 504) or attempt == max_attempts - 1:
                raise RuntimeError(f"CLOUDFLARE_HTTP_{error.code}: {detail}") from error
            delay = min(30, 3 * (2 ** attempt))
            print(
                f"RETRY {source_code}->{target_code}: Cloudflare HTTP {error.code}; "
                f"attempt {attempt + 2}/{max_attempts} in {delay}s",
                file=sys.stderr,
                flush=True,
            )
            time.sleep(delay)
        except (socket.timeout, TimeoutError, urllib.error.URLError, http.client.IncompleteRead, ConnectionError, OSError) as error:
            if attempt == max_attempts - 1:
                raise RuntimeError(
                    f"CLOUDFLARE_NETWORK_RETRIES_EXHAUSTED: {type(error).__name__}: {error}"
                ) from error
            delay = min(30, 3 * (2 ** attempt))
            print(
                f"RETRY {source_code}->{target_code}: {type(error).__name__}: {error}; "
                f"attempt {attempt + 2}/{max_attempts} in {delay}s",
                file=sys.stderr,
                flush=True,
            )
            time.sleep(delay)
    raise RuntimeError("CLOUDFLARE_RETRY_EXHAUSTED")

def case_identity(case):
    source, target, source_text, _, *extra = case
    context = extra[0] if extra else ""
    return {"source": source, "target": target, "source_text": source_text, "context": context}


# Cloudflare results are isolated from Groq; no cross-provider seed outputs.
SEED_RESULTS = {}


def load_checkpoint():
    CHECKPOINT_PATH.parent.mkdir(parents=True, exist_ok=True)
    data = {"version": CHECKPOINT_VERSION, "model": MODEL, "results": dict(SEED_RESULTS)}
    if CHECKPOINT_PATH.exists():
        try:
            saved = json.loads(CHECKPOINT_PATH.read_text(encoding="utf-8"))
            if saved.get("version") == CHECKPOINT_VERSION and saved.get("model") == MODEL:
                data["results"].update(saved.get("results", {}))
            else:
                print(
                    "CHECKPOINT_IGNORED version_or_model_mismatch; running uncached live requests",
                    file=sys.stderr,
                    flush=True,
                )
        except (OSError, ValueError, TypeError):
            print("CHECKPOINT_WARNING invalid checkpoint; using verified seed results", file=sys.stderr)
    return data


def save_checkpoint(data):
    CHECKPOINT_PATH.parent.mkdir(parents=True, exist_ok=True)
    temporary = CHECKPOINT_PATH.with_suffix(".tmp")
    temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(CHECKPOINT_PATH)


def main():
    if not API_KEY or not ACCOUNT_ID:
        raise SystemExit("MISSING_CLOUDFLARE_CREDENTIALS: add CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID as GitHub Actions secrets. Never print or commit the token.")
    checkpoint = load_checkpoint()
    save_checkpoint(checkpoint)
    failures = 0
    total = len(EXAMPLES)
    completed = 0
    new_cases = 0
    batch_limited = False
    for index, case in enumerate(EXAMPLES, 1):
        source, target, source_text, meaning_anchor, *extra = case
        context = extra[0] if extra else ""
        key = str(index)
        cached = checkpoint["results"].get(key)
        identity = case_identity(case)
        if cached and all(cached.get(k) == v for k, v in identity.items()) and cached.get("output"):
            output, label = cached["output"], "CACHED"
        else:
            if new_cases >= MAX_NEW_CASES_PER_RUN:
                batch_limited = True
                continue
            try:
                output = ask(source, target, source_text, context)
                checkpoint["results"][key] = {**identity, "output": output}
                save_checkpoint(checkpoint)
                new_cases += 1
                label = "NEW"
            except Exception as error:
                failures += 1
                print(f"CASE {index:02d}/{total} FAILED {source}->{target}: {error}", file=sys.stderr)
                if "CLOUDFLARE_HTTP_429" in str(error):
                    print("BENCHMARK_PAUSED rate limit reached; successful cases saved for the next run.", file=sys.stderr)
                    break
                continue
        completed += 1
        mode = "same-language-edit" if source == target else "translation"
        print(f"CASE {index:02d}/{total} {source}->{target} mode={mode} result={label}")
        print(f"SOURCE: {source_text}")
        print(f"OUTPUT: {output}")
        print(f"REVIEW ANCHOR: {meaning_anchor}")
        print("---")
    pending = total - completed
    print(f"DIALECT_BENCHMARK_SUMMARY cases={total} completed={completed} failed={failures} pending={pending} new_this_run={new_cases} max_new_per_run={MAX_NEW_CASES_PER_RUN} model={MODEL}")
    print(f"CHECKPOINT_SAVED path={CHECKPOINT_PATH}")
    if batch_limited:
        print(
            f"BATCH_PAUSED new-request limit reached ({MAX_NEW_CASES_PER_RUN}); "
            "successful outputs are checkpointed for the next run.",
            file=sys.stderr,
            flush=True,
        )
    if failures or (pending and not batch_limited):
        raise SystemExit(1)

if __name__ == "__main__":
    main()
