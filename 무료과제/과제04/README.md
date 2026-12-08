# 날씨 패킷

서울시청 좌표의 현재 기온(Open-Meteo)을 날마다 조회·저장하고, 서로 다른 날짜의 기록으로 직전 기록 대비 변화를 보여 주는 공개 대시보드입니다. 데이터 출처가 늦거나 실패하면 마지막 정상값을 지우지 않고, 오래된 값(stale) 표시와 실패 유형을 함께 보여 줍니다.

- 공개 화면: https://smgttc325-alt.github.io/SKT_ALEPH-Workflow/무료과제/과제04/
- 데이터: [Open-Meteo](https://open-meteo.com/) Forecast API, 비밀키 없음, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). 기상 모델의 15분 간격 현재값이며 관측소 실측값이 아닙니다.
- 시각 기준: Asia/Seoul (KST, UTC+09:00). 기록 날짜는 조회 시각의 KST 날짜입니다.

## 화면 구성

1. **지금 값 (실제 데이터)**: 화면을 열 때 한 번 조회합니다. 값·단위·출처·출처 시각·조회 시각·기준 시간대를 보여 주고, 실패하면 마지막 정상값에 stale 표시와 실패 이유·다시 시도 버튼을 붙입니다. 이 조회 결과는 일별 기록에 쓰지 않습니다.
2. **일별 기록 (실제 데이터 · 보존)**: `data/live-daily.json`. 서로 다른 KST 날짜에 실제로 조회해 저장한 기록과 직전 기록 대비 변화입니다. 공개 화면에서는 읽기만 합니다.
3. **합성 재생 (합성 시험 데이터)**: ALEPH 공개 합성 fixture로 정상 저장, 실패 다섯 가지(응답 지연·401·429·오프라인·응답 형식 변경), 오류 뒤 회복을 재생합니다. 실제 조회와 같은 판단 함수를 거치고, 상태표에 fixture 기대값과 PASS/FAIL을 함께 보여 줍니다. 이 상태는 브라우저 메모리에만 있고 실제 일별 기록과 섞이지 않습니다.

## 실패 처리

- 상태는 `freshness`(fresh/stale)와 `error_code`(none/timeout/auth/rate_limit/offline/schema_error) 두 필드로 나눠 보여 줍니다.
- 실패하면 일별 기록과 마지막 정상값을 바꾸지 않습니다. 상태와 실패 정보(시각, HTTP 상태, Retry-After)만 바뀝니다.
- 과제 계약에 없는 HTTP 오류(500, 404 등)는 `schema_error`로 저장합니다. 화면에는 "출처 서버 오류 (HTTP 500)"처럼 실제 상태 코드를 밝혀 따로 보여 줍니다.

## 파일

| 경로 | 내용 |
|---|---|
| `js/core.js` | 정규화 검사, KST 날짜 키, 실패 분류, 일별 기록 갱신, 변화 계산 (실제 조회와 합성 재생이 함께 씀) |
| `js/live.js` | Open-Meteo 호출 (제한시간 1.5초)과 응답 정규화 |
| `js/store.js` | 일별 기록 파일 읽기·검사, 로컬 저장 |
| `js/messages.js` | 실패 유형별 화면 문구 |
| `js/ui.js` | 화면 조각 (값·배지·실패 상자·변화 문구, 실제 영역과 합성 재생이 같이 씀) |
| `js/replay.js` | 합성 재생 adapter: fixture 응답을 흉내 내는 가짜 fetch, 기대값 대조 |
| `js/replay-panel.js` | 합성 재생 영역 화면 |
| `js/main.js` | 화면 |
| `data/live-daily.json` | 실제 일별 기록 |
| `evidence/` | 검사 기록과 원본 응답 |
| `assets/t04-public/` | ALEPH T04 공개 합성 테스트 패키지 (받은 그대로, 고치지 않음) |
| `tools/dev_server.py` | 로컬 확인용 서버 (`py tools/dev_server.py 5504`, 저장 기능은 로컬에서만) |
| `tools/verify_package.py` | 공개 패키지 해시 대조 (`py tools/verify_package.py`) |
| `tools/daily-key-test.html` | 날짜 키 검사: 합성 시계로 같은 KST 날짜 3회·다음 날짜 1회·자정 경계 (브라우저에서 열면 실행) |
