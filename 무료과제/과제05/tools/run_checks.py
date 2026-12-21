# -*- coding: utf-8 -*-
"""과제 05 고정 검사 10개 실행기.

사용: 이 저장소의 무료과제/과제05/ 폴더에서
    py tools/run_checks.py          검사 10개를 모두 실행하고 evidence/runs.jsonl 에 한 줄을 덧붙인다
    py tools/run_checks.py --list   검사 목록(ID, 입력, 기대)만 출력한다. 실행하지 않는다

필요한 것: Python 3.8 이상, git, Microsoft Edge 또는 Chrome. 설치할 패키지는 없다.
하는 일: 127.0.0.1 에 임시 서버를 띄우고 브라우저를 화면 없이 열어 checks/run.html 을 실행한 뒤,
그 페이지가 보내 준 결과를 받아 출력한다. 검사는 항상 10개 전체를 돌린다.
종료 코드: 0 = 10개 모두 PASS, 1 = FAIL 있음, 2 = 검사 파일 이상, 3 = 실행 자체가 실패.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
from datetime import datetime, timedelta, timezone
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
CHECKS_DIR = BASE / "checks"
RUNS_FILE = BASE / "evidence" / "runs.jsonl"
KST = timezone(timedelta(hours=9))
WAIT_SECONDS = 120
EXPECTED_COUNT = 10

BROWSER_CANDIDATES = [
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]
BROWSER_NAMES = ["msedge", "microsoft-edge", "google-chrome", "chrome", "chromium", "chromium-browser"]


def out(text=""):
    print(text, flush=True)


def checks_sha256():
    """checks/ 폴더 전체의 해시. 줄바꿈 차이(CRLF/LF)는 같은 것으로 본다."""
    digest = hashlib.sha256()
    for path in sorted(p for p in CHECKS_DIR.rglob("*") if p.is_file()):
        rel = path.relative_to(CHECKS_DIR).as_posix()
        data = path.read_bytes().replace(b"\r\n", b"\n")
        digest.update(rel.encode("utf-8") + b"\0" + str(len(data)).encode("ascii") + b"\0" + data)
    return digest.hexdigest()


def load_checks():
    try:
        file = json.loads((CHECKS_DIR / "fixed-checks.json").read_text(encoding="utf-8"))
        checks = file["checks"]
        ids = [c["id"] for c in checks]
    except Exception as error:  # 파일이 없거나 형식이 틀림
        out("검사 파일을 읽지 못했습니다: %s" % error)
        sys.exit(2)
    if len(checks) != EXPECTED_COUNT or len(set(ids)) != EXPECTED_COUNT:
        out("검사가 정확히 %d개가 아니거나 ID가 겹칩니다 (지금 %d개)." % (EXPECTED_COUNT, len(checks)))
        sys.exit(2)
    return checks


def describe_expect(expect):
    parts = []
    if expect.get("export_contains"):
        parts.append("영역에 보임: " + " / ".join(expect["export_contains"]))
    if expect.get("csv_lines"):
        parts.append("CSV 줄: " + " ⏎ ".join(expect["csv_lines"]))
    if expect.get("csv_absent"):
        parts.append("CSV 글 없음")
    if expect.get("page_contains"):
        parts.append("화면 전체에 보임: " + " / ".join(expect["page_contains"]))
    return " · ".join(parts)


def describe_input(check):
    query = check["input"].get("query")
    return "%s (%s%s)" % (check["input"]["description"], check["input"]["file"], (", 주소에 " + query) if query else "")


def print_list(checks):
    out("고정 검사 %d개 (checks/ 해시 %s)" % (len(checks), checks_sha256()))
    out("입력: app/index.html?records=../checks/<파일>[&기간] 으로 여는 기록 파일과 기간. 기대: 내보내기 영역(id=export)에 보이는 글자와 CSV 글(id=export-csv)의 줄(⏎ 는 줄바꿈, 순서까지 정확히 일치).")
    for c in checks:
        out("%s | 입력: %s | 기대: %s" % (c["id"], describe_input(c), describe_expect(c["expect"])))


class Handler(SimpleHTTPRequestHandler):
    extensions_map = dict(SimpleHTTPRequestHandler.extensions_map)
    extensions_map.update({
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
    })
    box = None  # {"event": threading.Event, "payload": ...}

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.split("?")[0].startswith("/__"):
            self.send_error(404)
            return
        super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/__result":
            self.send_error(404)
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            payload = json.loads(self.rfile.read(length).decode("utf-8"))
        except Exception:
            self.send_error(400)
            return
        self.box["payload"] = payload
        self.send_response(204)
        self.end_headers()
        self.box["event"].set()


def find_browser():
    override = os.environ.get("T05_BROWSER")
    if override and Path(override).is_file():
        return override
    for candidate in BROWSER_CANDIDATES:
        if Path(candidate).is_file():
            return candidate
    for name in BROWSER_NAMES:
        found = shutil.which(name)
        if found:
            return found
    return None


def git(*args):
    try:
        done = subprocess.run(["git"] + list(args), cwd=str(BASE), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, timeout=30)
        if done.returncode != 0:
            return None
        return done.stdout.decode("utf-8", "replace").strip()
    except Exception:
        return None


def run_in_browser():
    browser = find_browser()
    if not browser:
        out("Edge 나 Chrome 을 찾지 못했습니다. 환경 변수 T05_BROWSER 에 브라우저 실행 파일 경로를 넣어 다시 실행하세요.")
        sys.exit(3)
    box = {"event": threading.Event(), "payload": None}
    handler = partial(Handler, directory=str(BASE))
    Handler.box = box
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = server.server_address[1]
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    profile = tempfile.mkdtemp(prefix="t05-checks-")
    url = "http://127.0.0.1:%d/checks/run.html" % port
    args = [
        browser, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
        "--disable-extensions", "--window-size=1200,900", "--user-data-dir=" + profile, url,
    ]
    process = None
    try:
        process = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        box["event"].wait(WAIT_SECONDS)
    finally:
        if process is not None:
            process.terminate()
            try:
                process.wait(10)
            except Exception:
                process.kill()
        server.shutdown()
        server.server_close()
        shutil.rmtree(profile, ignore_errors=True)
    return box["payload"]


def main():
    try:
        sys.stdout.reconfigure(errors="backslashreplace")
    except Exception:
        pass
    checks = load_checks()
    if "--list" in sys.argv[1:]:
        print_list(checks)
        return 0
    digest = checks_sha256()
    payload = run_in_browser()
    if not payload or not payload.get("ok"):
        reason = (payload or {}).get("error") or ("%d초 안에 결과가 오지 않았습니다" % WAIT_SECONDS)
        out("검사를 실행하지 못했습니다: %s" % reason)
        out("이 실행은 회차로 기록하지 않습니다.")
        return 3
    results = {r.get("id"): r for r in payload.get("results", [])}
    ids = [c["id"] for c in checks]
    if sorted(results) != sorted(ids):
        out("결과의 검사 ID가 고정 검사 10개와 다릅니다. 이 실행은 회차로 기록하지 않습니다.")
        return 3

    passed = 0
    failed_ids = []
    for c in checks:
        r = results[c["id"]]
        ok = bool(r.get("pass"))
        passed += 1 if ok else 0
        if not ok:
            failed_ids.append(c["id"])
        out("%s  %s  %s" % (c["id"], "PASS" if ok else "FAIL", c["title"]))
        if not ok:
            out("    입력: %s" % describe_input(c))
            out("    기대: %s" % describe_expect(c["expect"]))
            out("    화면: %s" % r.get("observed"))
            if r.get("missing"):
                out("    안 보인 글자: %s" % " / ".join(r["missing"]))
            if r.get("csv_ok") is False:
                out("    CSV 글이 기대와 다름")
            if r.get("page_missing"):
                out("    화면 전체에서 안 보인 글자: %s" % " / ".join(r["page_missing"]))
    out("")
    out("통과 %d / %d   실패: %s" % (passed, len(checks), ", ".join(failed_ids) if failed_ids else "없음"))
    out("checks/ 해시: %s" % digest)

    status = git("status", "--porcelain", "--", ".")
    dirty = None
    if status is not None:
        dirty = any(not line[3:].replace("\\", "/").strip('"').endswith("evidence/runs.jsonl") for line in status.splitlines() if line.strip())
    record = {
        "time": datetime.now(KST).replace(microsecond=0).isoformat(),
        "head": git("rev-parse", "HEAD"),
        "dirty": dirty,
        "pass": passed,
        "fail": len(checks) - passed,
        "failed_ids": failed_ids,
        "checks_sha256": digest,
    }
    RUNS_FILE.parent.mkdir(parents=True, exist_ok=True)
    with open(str(RUNS_FILE), "a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
    out("회차 기록: evidence/runs.jsonl 에 한 줄 추가")
    return 0 if passed == len(checks) else 1


if __name__ == "__main__":
    sys.exit(main())
