"""한 장 공방: 로컬 확인용 정적 서버.

사용법 (과제03 폴더에서):
    py tools/dev_server.py
그다음 브라우저에서 http://localhost:5503 을 연다.

파이썬 기본 서버(python -m http.server)를 그대로 쓰지 않는 이유:
- 윈도우에서는 .js 파일을 text/plain 으로 보내는 경우가 있어 모듈 스크립트가 차단된다.
- 브라우저가 예전 파일을 캐시해서 수정한 내용이 안 보일 수 있다.

증빙 저장: 대조 검사 패널(?check)이 만든 파일을 PUT /__save/evidence/... 로 보내면
evidence/ 폴더 안에만 저장한다. 이 서버는 127.0.0.1에서만 열린다.
"""

import http.server
import os
import re
import sys
import urllib.parse

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5503
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVIDENCE = os.path.join(ROOT, "evidence")
SAVE_PREFIX = "/__save/"
MAX_SAVE_BYTES = 20 * 1024 * 1024
SAFE_PATH = re.compile(r"evidence/[A-Za-z0-9._/-]+")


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
        ".woff2": "font/woff2",
        ".webp": "image/webp",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_PUT(self):
        if not self.path.startswith(SAVE_PREFIX):
            self.send_error(404)
            return
        rel = urllib.parse.unquote(self.path[len(SAVE_PREFIX):])
        target = os.path.normpath(os.path.join(ROOT, rel))
        inside = target.startswith(EVIDENCE + os.sep)
        if not SAFE_PATH.fullmatch(rel) or ".." in rel or not inside:
            self.send_error(403, "evidence/ 안의 파일만 저장할 수 있습니다")
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_SAVE_BYTES:
            self.send_error(413)
            return
        data = self.rfile.read(length)
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "wb") as f:
            f.write(data)
        self.send_response(201)
        self.end_headers()


if __name__ == "__main__":
    with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), Handler) as server:
        print(f"http://localhost:{PORT} (끝내려면 Ctrl+C)")
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
