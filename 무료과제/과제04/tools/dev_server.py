"""날씨 패킷: 로컬 확인용 정적 서버.

사용법 (과제04 폴더에서):
    py tools/dev_server.py 5504
그다음 브라우저에서 http://localhost:5504 를 연다.

파이썬 기본 서버(python -m http.server)를 그대로 쓰지 않는 이유:
- 윈도우에서는 .js 파일을 text/plain 으로 보내는 경우가 있어 모듈 스크립트가 차단된다.
- 브라우저가 예전 파일을 캐시해서 수정한 내용이 안 보일 수 있다.

로컬 전용 저장 (공개 사이트에는 없는 기능):
- GET /__local                  → 저장 기능이 있는지 화면이 확인할 때 쓴다.
- PUT /__save/data/live-daily.json → 실제 일별 기록. 이 파일 하나만 data/ 에 쓸 수 있다.
- PUT /__save/evidence/...       → 증빙 (원본 응답 등).
- PUT /__save/.local/...         → 저장 경로 시험용. 업로드하지 않는 폴더.
JSON 파일은 내용이 JSON으로 읽히는지 확인한 뒤, 임시 파일에 쓰고 한 번에 바꿔 넣는다.
이 서버는 127.0.0.1 에서만 열린다.
"""

import http.server
import json
import os
import re
import sys
import urllib.parse

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5504
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAVE_PREFIX = "/__save/"
MAX_SAVE_BYTES = 5 * 1024 * 1024
ALLOWED = [
    re.compile(r"data/live-daily\.json"),
    re.compile(r"evidence/[A-Za-z0-9._/-]+"),
    re.compile(r"\.local/[A-Za-z0-9._/-]+"),
]


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".md": "text/plain; charset=utf-8",
        ".svg": "image/svg+xml",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.split("?")[0] == "/__local":
            body = b'{"save": true}'
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_PUT(self):
        if not self.path.startswith(SAVE_PREFIX):
            self.send_error(404)
            return
        rel = urllib.parse.unquote(self.path[len(SAVE_PREFIX):].split("?")[0])
        target = os.path.normpath(os.path.join(ROOT, rel))
        if ".." in rel or not target.startswith(ROOT + os.sep) or not any(p.fullmatch(rel) for p in ALLOWED):
            self.send_error(403, "data/live-daily.json, evidence/, .local/ 만 저장할 수 있습니다")
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_SAVE_BYTES:
            self.send_error(413)
            return
        data = self.rfile.read(length)
        if rel.endswith(".json"):
            try:
                json.loads(data.decode("utf-8"))
            except (UnicodeDecodeError, ValueError):
                self.send_error(400, "JSON으로 읽히지 않아 저장하지 않았습니다")
                return
        os.makedirs(os.path.dirname(target), exist_ok=True)
        tmp = target + ".tmp"
        with open(tmp, "wb") as f:
            f.write(data)
        os.replace(tmp, target)
        self.send_response(201)
        self.send_header("Content-Length", "0")
        self.end_headers()


if __name__ == "__main__":
    with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler) as server:
        print(f"http://localhost:{PORT} (끝내려면 Ctrl+C)")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
