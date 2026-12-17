# -*- coding: utf-8 -*-
"""화면 확인용 서버. 무료과제/과제05/ 폴더를 127.0.0.1:5505 에서 보여 준다.

사용: py tools/serve.py [포트]
  앱:        http://127.0.0.1:5505/app/
  검사 페이지: http://127.0.0.1:5505/checks/run.html
이 PC 안에서만 열리고, 파일을 쓰는 기능은 없다. Ctrl+C 로 끈다.
"""
import sys
from functools import partial
from http.server import ThreadingHTTPServer

from run_checks import BASE, Handler


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 5505
    server = ThreadingHTTPServer(("127.0.0.1", port), partial(Handler, directory=str(BASE)))
    print("http://127.0.0.1:%d/app/ (끄려면 Ctrl+C)" % port, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
