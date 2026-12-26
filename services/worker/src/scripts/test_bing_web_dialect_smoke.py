#!/usr/bin/env python3
"""One-request Bing Translator web smoke test. Synthetic text only; no retry."""
import http.cookiejar
import json
import re
import urllib.error
import urllib.parse
import urllib.request

USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36"
BASE = "https://www.bing.com/translator"
SOURCE, TARGET = "ary", "arz"
SAMPLE = "هاد غير اختبار قصير باش نتأكدو واش الترجمة خدامة."

def safe_http_error(exc, host, pair):
    raw = exc.read().decode("utf-8", "replace")
    body = re.sub(r"<[^>]*>", " ", raw)
    body = re.sub(r"(?i)(token|key|ig|iid|cookie|authorization)(\\s*[=:]\\s*)[^&\\s,;]+", r"\\1\\2[REDACTED]", body)
    body = re.sub(r"\\s+", " ", body).strip()[:240]
    names = ("Content-Type", "Server", "Date", "Retry-After", "X-Request-Id", "Request-Id", "X-MSEdge-Ref")
    headers = ";".join(f"{n}={exc.headers.get(n)}" for n in names if exc.headers and exc.headers.get(n)) or "none"
    return (f"BING_SMOKE_HTTP_ERROR status={exc.code}; reason={exc.reason}; host={host}; "
            f"path=/ttranslatev3; pair={pair}; headers={headers}; body_excerpt={body or '[empty]'}")

def main():
    jar = http.cookiejar.CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(jar))
    page = urllib.request.Request(BASE, headers={"User-Agent": USER_AGENT})
    try:
        with opener.open(page, timeout=35) as response:
            html = response.read().decode("utf-8", "replace")
            page_host = urllib.parse.urlparse(response.geturl()).hostname or "www.bing.com"
    except urllib.error.HTTPError as exc:
        raise SystemExit(safe_http_error(exc, "www.bing.com", "session-bootstrap"))
    except Exception as exc:
        raise SystemExit(f"BING_SMOKE_SESSION_ERROR type={type(exc).__name__}; message={str(exc)[:180]}")
    def capture(pattern, label):
        match = re.search(pattern, html)
        if not match:
            raise SystemExit(f"BING_SMOKE_SESSION_FIELD_MISSING field={label}")
        return match.group(1)
    try:
        ig = capture(r'IG:"([^"]+)"', "IG")
        iid = capture(r'data-iid="([^"]+)"', "IID")
        helper = capture(r'params_AbusePreventionHelper\\s*=\\s*(\\[[^\\]]+\\])', "token")
        values = json.loads(helper)
        if len(values) < 2 or not values[1]:
            raise ValueError("token fields absent")
    except (ValueError, TypeError, json.JSONDecodeError) as exc:
        raise SystemExit(f"BING_SMOKE_SESSION_PARSE_ERROR type={type(exc).__name__}; message={str(exc)[:120]}")
    subdomain = page_host.split(".")[0] if page_host.endswith(".bing.com") else "www"
    url = (f"https://{subdomain}.bing.com/ttranslatev3?isVertical=1&IG={urllib.parse.quote(ig)}"
           f"&IID={urllib.parse.quote(iid)}")
    form = urllib.parse.urlencode({"fromLang": SOURCE, "to": TARGET, "text": SAMPLE,
                                   "token": values[1], "key": str(values[0])}).encode()
    req = urllib.request.Request(url, data=form, headers={
        "User-Agent": USER_AGENT, "Referer": f"https://{page_host}/translator",
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Accept": "application/json, text/plain, */*"
    }, method="POST")
    try:
        with opener.open(req, timeout=45) as response:
            payload = json.loads(response.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as exc:
        raise SystemExit(safe_http_error(exc, subdomain + ".bing.com", SOURCE + "->" + TARGET))
    except Exception as exc:
        raise SystemExit(f"BING_SMOKE_REQUEST_ERROR type={type(exc).__name__}; message={str(exc)[:180]}")
    raw = json.dumps(payload, ensure_ascii=False)
    if "captcha" in raw.lower() or "showcaptcha" in raw.lower():
        raise SystemExit("BING_SMOKE_CAPTCHA_REQUIRED; stopped without retry")
    try:
        output = payload[0]["translations"][0]["text"].strip()
    except (TypeError, KeyError, IndexError, AttributeError):
        raise SystemExit("BING_SMOKE_UNEXPECTED_RESPONSE " + raw[:220])
    if not output:
        raise SystemExit("BING_SMOKE_EMPTY_TRANSLATION")
    print(f"BING_SMOKE_SUCCESS pair={SOURCE}->{TARGET}")
    print("SOURCE: " + SAMPLE)
    print("OUTPUT: " + output)
    print("BING_SMOKE_SUMMARY requests=1 successful=1 retries=0")

if __name__ == "__main__":
    main()
