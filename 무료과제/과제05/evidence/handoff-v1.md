# 과제 05 인수인계

## 1. 목표

`무료과제/과제05/app/`(날씨 패킷)에 `README.md`의 「기록 CSV 내보내기」 기능을 만든다. 고정 검사 10개(`checks/fixed-checks.json`, CHK-01~CHK-10)를 모두 통과하면 끝이다. 기능 명세는 `README.md`, 작업 규칙은 `REQUEST.md`에 있다.

## 2. 현재 상태

- 버전 ID: `11deacc8539058020acdd0b42da94f67c92d977a` (`main` 브랜치, 원격에 푸시됨, 커밋하지 않은 변경 없음)
- 고정 검사 10개 중 4개 통과 (CHK-01~04), 6개 실패 (CHK-05~10)
- 지금까지 바꾼 파일은 `app/index.html`, `app/js/main.js` 둘뿐이다. 두 파일은 줄바꿈이 CRLF다.
- 만들어진 것
  - `app/index.html`: 「일별 기록」 아래에 `<section id="export">`(안에 `#export-tag`, `#export-body`). 「일별 기록」 꼬리표에 `id="daily-tag"`.
  - `app/js/main.js`
    - `?records=<상대 경로>`를 읽어 `data/live-daily.json` 대신 그 파일을 읽는다(`RECORDS`, `SYNTHETIC`, `RECORDS_OK`, `READ_PATH`). 이때 두 꼬리표에 "합성 시험 데이터"라고 쓰고, 로컬 저장 단추를 숨기며, 합성 기록을 「지금 값」에 쓰지 않는다.
    - `renderExport()`: 기록 0건이면 `내보낼 기록이 없습니다.`, 아니면 `내보낼 기록 N건`, 「CSV 복사」 단추, `<pre id="export-csv">`를 그린다. 줄은 날짜순으로 정렬하고, `change`는 윗줄 대비 변화를 소수 1자리(`+`/`-`/`0.0`, 첫 줄은 빈칸)로 쓴다.

## 3. 실행 명령

필요한 것: Python 3.8 이상, git, Microsoft Edge 또는 Chrome. 설치할 패키지는 없다. 새 폴더에서 아래를 그대로 실행한다.

```
git clone https://github.com/smgttc325-alt/SKT_ALEPH-Workflow.git
cd SKT_ALEPH-Workflow/무료과제/과제05
git log -1 --format=%H
py tools/run_checks.py
```

- `git log -1 --format=%H`의 출력이 위 버전 ID와 같아야 한다.
- `py tools/run_checks.py`는 `통과 4 / 10   실패: CHK-05, CHK-06, CHK-07, CHK-08, CHK-09, CHK-10`을 출력하고 종료 코드 1로 끝나야 한다. 40초쯤 걸린다. 실행할 때마다 `evidence/runs.jsonl`에 한 줄이 추가된다.
- Windows가 아니면 `py` 대신 `python3`. 브라우저를 못 찾으면 환경 변수 `T05_BROWSER`에 실행 파일 경로를 넣는다.
- 화면을 직접 보려면 `py tools/serve.py` 후 `http://127.0.0.1:5505/app/?records=../checks/fixtures/chk-05.json`.

## 4. 통과 검사

| ID | 결과 | 내용 |
|---|---|---|
| CHK-01 | PASS | 기록 0건 |
| CHK-02 | PASS | 기록 1건 |
| CHK-03 | PASS | 직전 행 대비 변화 |
| CHK-04 | PASS | 파일 안 순서가 날짜순이 아님 |
| CHK-05 | FAIL | 쉼표·따옴표가 든 단위, 단위가 바뀌는 행 |
| CHK-06 | FAIL | 시작일만 지정 |
| CHK-07 | FAIL | 시작일과 종료일 지정 (종료일 포함) |
| CHK-08 | FAIL | 기간 안에 기록이 없음 |
| CHK-09 | FAIL | 시작일이 종료일보다 늦음 |
| CHK-10 | FAIL | 달력에 없는 날짜 |

## 5. 남은 문제

처음 실패하는 검사는 CHK-05다. 원인은 `renderExport()`에 두 가지가 없어서다.

1. 단위를 그대로 쓴다. 쉼표·큰따옴표·줄바꿈이 든 단위를 큰따옴표로 감싸고 안의 큰따옴표를 두 번 쓰는 처리가 없다 (`m,s` → `"m,s"`, `5" 관` → `"5"" 관"`).
2. 윗줄과 단위가 달라도 `change`를 계산한다. 단위가 다르면 비워야 한다.

CHK-06~10은 기간 선택(`from`, `to`)과 오류 문구를 아직 만들지 않아 실패한다. 주소의 `from`/`to`를 읽는 코드도, 시작일·종료일 입력 칸도 없다.

## 6. 다음 작업

한 번의 요청에서 실패하는 검사 중 ID가 가장 앞선 것 하나만 통과시킨다. 그 검사에 필요한 만큼만 구현하고(뒤 검사가 저절로 통과하는 것은 괜찮다), 검사 실행 → 커밋·푸시 → 통과 수와 실패 ID 보고 후 멈춘다. 고칠 곳은 `app/js/main.js`의 `renderExport()`다.

1. CHK-05: 위 5번의 두 가지.
2. CHK-06: 주소의 `from`에 드는 기록만 내보내고 `change`는 걸러 낸 뒤의 줄로 계산. 영역 안에 시작일·종료일 입력 칸을 두고 주소 값과 맞춘다.
3. CHK-07: `to`(양 끝 날짜 포함).
4. CHK-08: 기간 안에 기록이 없으면 `선택한 기간에 기록이 없습니다.`
5. CHK-09: `from`이 `to`보다 늦으면 `시작일이 종료일보다 늦습니다.`
6. CHK-10: `YYYY-MM-DD` 꼴이 아니거나 달력에 없는 날짜면 `날짜 형식이 올바르지 않습니다.` 화면의 다른 영역은 그대로 보여야 한다.

오류 문구는 날짜 형식 → 시작일이 늦음 → 기록 0건 → 기간 안에 없음 순으로 먼저 본다. 지금은 0건 확인이 맨 앞이라 CHK-09·10에서 순서를 옮겨야 한다. 오류일 때는 `export-csv` 요소를 만들지 않는다.

커밋 메시지는 한국어로 무엇을 바꿨는지만 쓴다. 커밋 메시지·코드·문서에 AI 서비스나 모델 이름(자동 서명 줄 포함), 개인정보, 비밀값, PC의 경로를 쓰지 않는다. `evidence/runs.jsonl`은 실행기가 덧붙인 그대로 함께 커밋한다. 이 문서(`HANDOFF.md`)는 커밋하지 않는다(`.gitignore`에 들어 있다).

## 7. 변경 금지 범위

- `checks/` 전체 (검사 정의, 입력 파일, 검사 페이지). 검사를 지우거나 조건·기대값을 바꾸지 않는다. 검사가 틀렸다고 생각하면 고치지 말고 이유를 보고한다.
- `tools/` (`run_checks.py`, `serve.py`)
- `REQUEST.md`
- `evidence/attempt-1/`
- `evidence/runs.jsonl`은 손으로 고치지 않는다.
- `무료과제/과제05/` 밖의 모든 파일 (읽기만 한다).
- 고쳐도 되는 것: `app/`, 실행 방법이 바뀔 때의 `README.md`.
