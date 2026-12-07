"""카드 5 JSON 가져오기 검사용 파일을 만든다 (파이썬 표준 라이브러리만 사용).

출발점은 도구의 "JSON 내보내기"로 실제로 받은 evidence/json/valid.json이다.
그 파일에서 한 군데씩만 망가뜨려, 무엇 때문에 거부되어야 하는지 분명하게 한다.

    py tools/make_json_cases.py
"""

import copy
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JSON_DIR = ROOT / "evidence" / "json"
EXTRA_DIR = JSON_DIR / "extra"


def dump(data):
    return json.dumps(data, ensure_ascii=False, indent=2) + "\n"


def main():
    valid_text = (JSON_DIR / "valid.json").read_text(encoding="utf-8")
    valid = json.loads(valid_text)
    second = valid["templates"][1]

    cases = {}

    # 필수 세 파일 ------------------------------------------------------------
    # 구문 오류: 2번째 템플릿의 "ratio" 줄 끝 쉼표 하나를 지운다.
    needle = f'"ratio": "{second["ratio"]}",'
    assert valid_text.count(needle) >= 1, needle
    at = valid_text.index(needle, valid_text.index(second["id"]))
    cases[JSON_DIR / "syntax-error.json"] = valid_text[:at] + needle[:-1] + valid_text[at + len(needle):]

    # 필수 항목 빠짐: 2번째 템플릿에서 ratio를 지운다.
    missing = copy.deepcopy(valid)
    del missing["templates"][1]["ratio"]
    cases[JSON_DIR / "missing-field.json"] = dump(missing)

    # 추가 검사 ---------------------------------------------------------------
    wrong_app = copy.deepcopy(valid)
    wrong_app["app"] = "other-tool"
    cases[EXTRA_DIR / "wrong-app.json"] = dump(wrong_app)

    out_of_range = copy.deepcopy(valid)
    out_of_range["templates"][2]["text"]["size"] = 999
    cases[EXTRA_DIR / "out-of-range.json"] = dump(out_of_range)

    duplicate_id = copy.deepcopy(valid)
    duplicate_id["templates"][2]["id"] = duplicate_id["templates"][0]["id"]
    cases[EXTRA_DIR / "duplicate-id.json"] = dump(duplicate_id)

    not_array = copy.deepcopy(valid)
    not_array["templates"] = {"0": valid["templates"][0]}
    cases[EXTRA_DIR / "templates-not-array.json"] = dump(not_array)

    cases[EXTRA_DIR / "empty.json"] = ""
    cases[EXTRA_DIR / "valid-as-txt.txt"] = valid_text

    EXTRA_DIR.mkdir(parents=True, exist_ok=True)
    for path, text in cases.items():
        path.write_bytes(text.encode("utf-8"))  # 줄바꿈을 LF 그대로 쓴다 (Python 3.8 호환)
        print(f"{path.relative_to(ROOT).as_posix():45} {len(text.encode('utf-8')):6} bytes")


if __name__ == "__main__":
    main()
