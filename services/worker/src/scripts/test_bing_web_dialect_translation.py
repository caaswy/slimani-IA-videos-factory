#!/usr/bin/env python3
"""Low-volume diagnostic benchmark for Bing Translator's unofficial web endpoint.

Uses synthetic examples only. No API key is required. This endpoint is not an
official Microsoft API; stop on CAPTCHA, HTTP 401, or HTTP 429.
"""
import http.cookiejar
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

BRANCH_VERSION = "2026-12-26-bing-web-ary-arz-v2-adversarial"
CHECKPOINT = Path(os.environ.get("BING_CHECKPOINT_PATH", ".bing-dialect-benchmark/checkpoint.json"))
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
BASE = "https://www.bing.com/translator"
LANGS = {"ary": "Moroccan Arabic", "arz": "Egyptian Arabic", "ar": "Modern Standard Arabic", "en": "English"}

class BingAuthError(RuntimeError):
    """The short-lived Bing web session was rejected; allow one fresh-session retry."""


# First 12: coverage of every required direction. Next 12: adversarial meaning,
# negation, time, gender, and register checks in those same directions.
CASES = [
    ("ary", "arz", "البارح مشيت للسوق وشريت الخضرة ورجعت للدار مع العشية."),
    ("ary", "ar", "ما تبدل حتى حاجة فالتقرير حتى نتأكدو من الأرقام."),
    ("ary", "en", "إلى وصلتي قبل السبعة عيط ليا، حيث من بعد غادي نكون خارج."),
    ("arz", "ary", "امبارح رحت السوق واشتريت خضار ورجعت البيت بالليل."),
    ("arz", "ar", "لو خلصت الشغل بدري، ابعتلي رسالة قبل ما تتحرك."),
    ("arz", "en", "ما تغيرش أي حاجة في التقرير لحد ما نتأكد من الأرقام."),
    ("ar", "ary", "تُظهر التجربة أن التخطيط الجيد يقلل الأخطاء ويوفر الوقت."),
    ("ar", "arz", "لن يبدأ الاجتماع قبل وصول النسخة النهائية من التقرير."),
    ("ar", "en", "يرجى الاحتفاظ بالملف الأصلي؛ فالنسخة المعدلة مخصصة للاختبار فقط."),
    ("en", "ary", "The team reviewed the evidence before making its decision."),
    ("en", "arz", "Please keep the original file; the revised copy is only for testing."),
    ("en", "ar", "Good planning reduces mistakes and saves time."),
    # Adversarial meaning/register checks: avoid polarity reversals and dialect leakage.
    ("ary", "arz", "هاد الدوا ما خاصكش تاخدو قبل ما تاكل، وخاصك تستاشر الطبيب."),
    ("ary", "ar", "إلا ما وصلش الطرد اليوم، ما توقع حتى ورقة وما تخلص حتى ريال."),
    ("ary", "en", "ماشي ضروري تمشي دابا؛ تسنى حتى نعيط ليك ونأكد ليك الوقت."),
    ("arz", "ary", "ما تفتحش الباب حتى تتأكد شكون كاين برا، وماتقولش ليه فين ساكن."),
    ("arz", "ar", "هي قالت إنها مش هتقدر تيجي بكرة، لكنه أكد إنه هيكون موجود."),
    ("arz", "en", "لو التقرير ما خلصش قبل الضهر، ابعتلي رسالة وما تبعتش النسخة القديمة."),
    ("ar", "ary", "يساعد التخطيط الجيد على توفير الوقت، ولا يؤدي إلى إضاعته."),
    ("ar", "arz", "لم توافق المديرة على نشر الملف، وطلبت عدم مشاركة النسخة الأولية."),
    ("ar", "en", "إذا لم تتلقَّ رسالة التأكيد، فلا تعتبر الحجز مكتملاً."),
    ("en", "ary", "She did not cancel the appointment; she moved it from Monday to Thursday."),
    ("en", "arz", "He must not send the draft until she approves the final version."),
    ("en", "ar", "The medicine should be taken after food, not before it."),
]

def build_opener():
    jar = http.cookiejar.CookieJar()
    return urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))

def fetch_session(opener):
    req = urllib.request.Request(BASE, headers={"User-Agent": USER_AGENT})
    with opener.open(req, timeout=40) as response:
        html = response.read().decode("utf-8", "replace")
        final_url = response.geturl()
    def capture(pattern, label):
        match = re.search(pattern, html)
        if not match:
            raise RuntimeError("BING_SESSION_FIELD_MISSING_" + label)
        return match.group(1)
    ig = capture(r'IG:"([^"]+)"', "IG")
    iid = capture(r'data-iid="([^"]+)"', "IID")
    helper = capture(r'params_AbusePreventionHelper\s*=\s*(\[[^\]]+\])', "TOKEN")
    values = json.loads(helper)
    if len(values) < 3 or not values[1]:
        raise RuntimeError("BING_SESSION_TOKEN_INVALID")
    host = urllib.parse.urlparse(final_url).hostname or "www.bing.com"
    subdomain = host.split(".")[0] if host.endswith(".bing.com") else "www"
    return {"ig": ig, "iid": iid, "key": values[0], "token": values[1],
            "host": host, "subdomain": subdomain}

def translate(opener, session, source, target, text):
    url = (f"https://{session['subdomain']}.bing.com/ttranslatev3"
           f"?isVertical=1&IG={urllib.parse.quote(session['ig'])}"
           f"&IID={urllib.parse.quote(session['iid'])}")
    fields = {"fromLang": source, "to": target, "text": text,
              "token": session["token"], "key": str(session["key"])}
    data = urllib.parse.urlencode(fields).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={
        "User-Agent": USER_AGENT,
        "Referer": f"https://{session['host']}/translator",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Accept": "application/json, text/plain, */*",
    }, method="POST")
    try:
        with opener.open(req, timeout=60) as response:
            payload = json.loads(response.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as exc:
        # Keep diagnostics useful without ever printing cookies, query tokens,
        # request form values, or authorization material.
        raw = exc.read().decode("utf-8", "replace")
        safe_body = re.sub(r"<[^>]*>", " ", raw)
        safe_body = re.sub(r"(?i)(token|key|ig|iid|cookie|authorization)(\\s*[=:]\\s*)[^&\\s,;]+", r"\\1\\2[REDACTED]", safe_body)
        safe_body = re.sub(r"\\s+", " ", safe_body).strip()[:240]
        header_names = ("Content-Type", "Server", "Date", "Retry-After",
                        "X-Request-Id", "Request-Id", "X-MSEdge-Ref")
        safe_headers = ";".join(
            f"{name}={exc.headers.get(name)}" for name in header_names
            if exc.headers and exc.headers.get(name)
        ) or "none"
        diagnostic = (
            f"status={exc.code}; reason={exc.reason}; host={urllib.parse.urlparse(url).hostname}; "
            f"path=/ttranslatev3; pair={source}->{target}; headers={safe_headers}; "
            f"body_excerpt={safe_body or '[empty]'}"
        )
        if exc.code == 401:
            raise BingAuthError("BING_HTTP_401_SESSION_REJECTED; " + diagnostic) from exc
        if exc.code == 429:
            raise RuntimeError("BING_HTTP_429_RATE_LIMIT; stop and retry manually later; " + diagnostic) from exc
        raise RuntimeError(f"BING_HTTP_{exc.code}; {diagnostic}") from exc
    raw = json.dumps(payload, ensure_ascii=False)
    if "ShowCaptcha" in raw or "captcha" in raw.lower():
        raise RuntimeError("BING_CAPTCHA_REQUIRED; benchmark stopped to avoid further requests")
    try:
        result = payload[0]["translations"][0]["text"].strip()
    except (TypeError, KeyError, IndexError, AttributeError):
        raise RuntimeError("BING_UNEXPECTED_RESPONSE: " + raw[:300])
    if not result:
        raise RuntimeError("BING_EMPTY_TRANSLATION")
    return result

def load_checkpoint():
    CHECKPOINT.parent.mkdir(parents=True, exist_ok=True)
    data = {"version": BRANCH_VERSION, "results": {}}
    if CHECKPOINT.exists():
        try:
            saved = json.loads(CHECKPOINT.read_text(encoding="utf-8"))
            if saved.get("version") == BRANCH_VERSION:
                data["results"].update(saved.get("results", {}))
        except (OSError, ValueError, TypeError):
            print("CHECKPOINT_WARNING invalid checkpoint; starting fresh", file=sys.stderr)
    return data

def save_checkpoint(data):
    CHECKPOINT.parent.mkdir(parents=True, exist_ok=True)
    tmp = CHECKPOINT.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(CHECKPOINT)

def main():
    opener = build_opener()
    checkpoint = load_checkpoint()
    save_checkpoint(checkpoint)
    try:
        session = fetch_session(opener)
    except Exception as exc:
        raise SystemExit(f"BING_SESSION_ERROR: {exc}")
    completed = 0
    for index, (source, target, source_text) in enumerate(CASES, 1):
        key = str(index)
        identity = {"source": source, "target": target, "source_text": source_text}
        cached = checkpoint["results"].get(key, {})
        if all(cached.get(k) == v for k, v in identity.items()) and cached.get("output"):
            output, status = cached["output"], "CACHED"
        else:
            try:
                output = translate(opener, session, source, target, source_text)
            except BingAuthError:
                # Bing web tokens are short-lived and may be rejected even immediately
                # after page bootstrap. Refresh cookies + tokens once, then stop if
                # the fresh session is also rejected. Never retry HTTP 429.
                try:
                    print("BING_SESSION_REFRESH: HTTP 401; fetching one fresh session", file=sys.stderr)
                    opener = build_opener()
                    session = fetch_session(opener)
                    output = translate(opener, session, source, target, source_text)
                except Exception as exc:
                    print(f"CASE {index:02d}/{len(CASES):02d} FAILED {source}->{target}: {exc}", file=sys.stderr)
                    save_checkpoint(checkpoint)
                    print(f"BING_BENCHMARK_SUMMARY completed={completed} total={len(CASES)} paused=true")
                    raise SystemExit(1)
            except Exception as exc:
                print(f"CASE {index:02d}/{len(CASES):02d} FAILED {source}->{target}: {exc}", file=sys.stderr)
                save_checkpoint(checkpoint)
                print(f"BING_BENCHMARK_SUMMARY completed={completed} total={len(CASES)} paused=true")
                raise SystemExit(1)
            checkpoint["results"][key] = {**identity, "output": output}
            save_checkpoint(checkpoint)
            status = "NEW"
            time.sleep(1.5)  # deliberately low request rate
        completed += 1
        print(f"CASE {index:02d}/{len(CASES):02d} {source}->{target} ({LANGS[source]} -> {LANGS[target]}) {status}")
        print("SOURCE: " + source_text)
        print("OUTPUT: " + output)
        print("---")
    print(f"BING_BENCHMARK_SUMMARY completed={completed} total={len(CASES)} paused=false")
    print(f"CHECKPOINT_SAVED path={CHECKPOINT}")

if __name__ == "__main__":
    main()
