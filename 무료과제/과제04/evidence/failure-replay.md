# 카드 3: 실패 다섯 가지와 회복 재생 (T04-C12~C19)

> 실행: 2026-12-08, 로컬 `http://localhost:5504` (Chromium 계열 내장 브라우저). 화면 ③ "합성 재생"의 버튼을 눌러 재생했다. 반복 실행에는 개발자 도구에서 같은 버튼의 `click()`을 썼다.
> 결과: **재생 순서 3개 모두 기대값과 일치.** 정상·일별 저장 3/3 PASS, 각 실패 15/15 PASS(실패 fixture 5종 모두 PASS), 오류 뒤 회복 4/4 PASS(다시 시도 포함)

## 재생 방식: 실제 조회와 같은 함수를 지난다

| 단계 | 실제 조회 (① 지금 값) | 합성 재생 (③) |
|---|---|---|
| 전송 | `live.fetchTransport()` + 브라우저 `fetch` | 같은 `live.fetchTransport()` + fixture `transport`를 흉내 내는 가짜 fetch (`replay.fakeFetchFor()`) |
| 제한시간 | `AbortController`, 1500ms | 같은 코드. fixture의 `deadline_ms` 1500ms. TIMEOUT은 가짜 fetch가 5000ms 동안 응답하지 않아 실제로 1.5초 뒤 중단된다 |
| 오프라인 | `navigator.onLine === false` 또는 연결 실패 | fixture `mode: offline`을 `isOnline() === false`로 넘김 |
| 분류 | `core.classifyOutcome()` | 같은 함수 |
| 정규화 검사 | Open-Meteo 응답 → 9개 필드 → `core.validateReading()` | fixture `payload`(이미 9개 필드) → 같은 `core.validateReading()` |
| 상태 반영 | `core.applyOutcome()` → `applySuccess()` / `applyError()` | 같은 함수 |
| 시계 | 실제 시각 | fixture `virtual_now` |
| 화면 문구 | `messages.describeFailure()` + `ui.failureBox()` | 같은 함수 |

- 재생 중에는 실제 네트워크를 부르지 않는다. 모든 재생을 마친 뒤 이 페이지가 다른 출처로 보낸 요청은 `performance.getEntriesByType('resource')` 기준으로 1건뿐이었다: 화면을 열 때 ① 영역이 부른 Open-Meteo 실제 조회.
- 합성 평가 상태는 이 탭의 메모리에만 있다. 모든 재생 뒤에도 ② 실제 일별 기록은 1건(2026-12-08) 그대로였다. 보는 사람의 마지막 정상값(`localStorage` `t04.lastGood`)도 Open-Meteo 값(`open-meteo.seoul-city-hall.temperature_2m`) 그대로였다.
- fixture는 [`assets/t04-public/fixtures/`](../assets/t04-public/fixtures/)를 받은 그대로 읽는다. 재생 순서는 `public-contract.json`의 `success_sequence`·`failure_baseline_sequence`·`failure_fixtures`·`recovery_sequence`를 따른다 ([해시 대조](package-hash.md)).

## 상태표 결과

열 이름은 fixture `expected`와 같다. 화면의 상태표는 칸마다 실제값과 "기대 …"를 함께 보여 주고, 행마다 PASS/FAIL을 붙인다. `delta`는 참조 adapter의 `last_delta`와 같이 직전 날짜 대비 변화의 크기(절댓값)다. 화면 문구에는 부호와 방향을 붙여 "+15 pt (증가)"로 쓴다.

### 정상·일별 저장: reset → D1-A → D1-B → D2

| fixture | 가상 시각 (KST) | freshness | error_code | row_count | stored_value | delta | record_date | 추가 확인 | 판정 |
|---|---|---|---|---|---|---|---|---|---|
| T04-NORMAL-D1-A | 2026-08-24 09:00 | fresh | none | 1 | 100 | null | 2026-08-24 | 2026-08-24 행 1건 | PASS |
| T04-NORMAL-D1-B | 2026-08-24 18:00 | fresh | none | 1 | 105 | null | 2026-08-24 | D1-A와 같은 record ID `aleph-demo-index-2026-08-24` | PASS |
| T04-NORMAL-D2 | 2026-08-25 09:00 | fresh | none | 2 | 120 | 15 | 2026-08-25 | 2026-08-25 행 1건, 08-24 행 보존 | PASS |

모든 칸이 기대값과 같았다. D1-B는 `source_time: null`인데, 화면은 이를 "출처 시각 없음 (응답에 시각이 없었습니다)"로 보여 주고 조회 시각으로 채우지 않는다.

### 각 실패: 실패마다 reset → D1-A → D1-B → 실패 fixture

D1-A·D1-B 10행은 위 표와 같이 모두 PASS였다. 실패 fixture 5행은 아래와 같다.

| fixture | 가상 시각 (KST) | freshness | error_code | row_count | stored_value | delta | 추가 확인 | 판정 |
|---|---|---|---|---|---|---|---|---|
| T04-TIMEOUT | 2026-08-24 19:00 | stale | timeout | 1 | 105 | null | 마지막 정상값과 기존 행 보존 | PASS |
| T04-AUTH-401 | 2026-08-24 19:01 | stale | auth | 1 | 105 | null | 마지막 정상값과 기존 행 보존 | PASS |
| T04-RATE-429 | 2026-08-24 19:02 | stale | rate_limit | 1 | 105 | null | 마지막 정상값과 기존 행 보존, Retry-After 관측값 60초 | PASS |
| T04-OFFLINE | 2026-08-24 19:03 | stale | offline | 1 | 105 | null | 마지막 정상값과 기존 행 보존 | PASS |
| T04-SCHEMA-BREAK | 2026-08-24 19:04 | stale | schema_error | 1 | 105 | null | 마지막 정상값과 기존 행 보존 | PASS |

"마지막 정상값과 기존 행 보존"은 실패 직전과 직후의 `current_reading`과 `daily_readings`가 JSON으로 완전히 같다는 뜻이다.

### 오류 뒤 회복: reset → D1-A → D1-B → TIMEOUT → (다시 시도) → RECOVER-D2

| 단계 | freshness | error_code | row_count | stored_value | delta | record_date | 판정 |
|---|---|---|---|---|---|---|---|
| T04-TIMEOUT 직후 | stale | timeout | 1 | 105 | null | 2026-08-24 | PASS |
| "다시 시도" 누름 → T04-RECOVER-D2 | fresh | none | 2 | 120 | 15 | 2026-08-25 | PASS |

- "오류 뒤 회복" 버튼은 TIMEOUT까지 재생하고 멈춘다. 이때 화면에는 `105 pt`, "오래된 값 (stale) · timeout", 실패 상자, **다시 시도** 버튼이 보인다.
- 다시 시도를 누르면 RECOVER-D2 응답을 재생한다. 그 뒤 합성 일별 행은 `aleph-demo-index-2026-08-24`(105 pt)와 `aleph-demo-index-2026-08-25`(120 pt) 2건이다. 2026-08-25 행은 정확히 1건이고, 변화는 "직전 기록(08/24) 대비 +15 pt (증가)"다.

## 실패 유형별 화면 (C12~C16, C17·C18·C19)

각 실패는 reset → D1-A → D1-B → 실패 fixture 순서로 재생했다. 다섯 경우 모두 값 `105 pt`가 남아 있었다 (C17). 값 옆 배지는 각각 다른 오류 코드였다 (C12~C16). 실패 상자 끝에는 "위 값은 오래된 값입니다 · 마지막 정상 조회 2026-08-24 18:00:00 KST"가 붙었다 (C18). **다시 시도** 버튼도 항상 보였다 (C19).

| fixture | 배지 | 제목 | 설명 | 할 일 | 실패 코드 줄 / 세부 |
|---|---|---|---|---|---|
| T04-TIMEOUT | 오래된 값 (stale) · timeout | 응답 지연 | 출처가 1.5초 안에 응답하지 않았습니다. | 잠시 뒤 다시 시도해 주세요. | 실패 코드 timeout · 시도 2026-08-24 19:00:00 KST / 세부 `deadline_1500ms` |
| T04-AUTH-401 | 오래된 값 (stale) · auth | 출처 접근 거부 (401/403) | 데이터 출처가 요청을 거절했습니다. 사용자의 로그인 문제가 아닙니다. | 다시 시도해도 안 될 수 있습니다. 운영자가 출처 권한·이용 조건을 확인해야 합니다. | 실패 코드 auth · HTTP 401 · 시도 2026-08-24 19:01:00 KST |
| T04-RATE-429 | 오래된 값 (stale) · rate_limit | 호출 한도 초과 (429) | 요청이 많아 출처가 잠시 막았습니다. | 60초 뒤 다시 시도해 주세요. | 실패 코드 rate_limit · HTTP 429 · Retry-After 60초 · 시도 2026-08-24 19:02:00 KST |
| T04-OFFLINE | 오래된 값 (stale) · offline | 오프라인 | 이 기기가 인터넷에 연결되어 있지 않습니다. | 연결을 확인한 뒤 다시 시도해 주세요. | 실패 코드 offline · 시도 2026-08-24 19:03:00 KST / 세부 `navigator_offline` |
| T04-SCHEMA-BREAK | 오래된 값 (stale) · schema_error | 응답 형식 변경 | 응답 형식이 예상과 달라 값을 저장하지 않았습니다. | 다시 시도해도 같을 가능성이 큽니다. 운영자가 정규화 코드를 고쳐야 합니다. | 실패 코드 schema_error · HTTP 200 · 시도 2026-08-24 19:04:00 KST / 세부 `normalized_value 가 유한한 숫자가 아닙니다` |

- RATE-429에서는 다시 시도 버튼 옆에 "Retry-After 끝: 2026-08-24 19:03:00 KST (가상 시계) · 다음 시도 시각이 그 뒤라 시도할 수 있음"이 붙는다. 기다릴 시간은 합성 시계로 판단한다. 다음 응답(RECOVER-D2)의 가상 시각이 2026-08-25 09:00 KST라 버튼이 켜져 있다. 실제 조회(①)에서는 실제 시계로 남은 초를 세고, 그동안 버튼을 끈다.
- 상태 필드는 화면에 `freshness`와 `error_code` 두 칸으로 따로 보인다. `fresh`는 `none`과만, `stale`은 다섯 코드 중 하나와만 짝을 이룬다 (`reading-status.schema.json`).

## 판정이 형식적이지 않은지 확인 (반대 사례)

reset 직후 D1-A·D1-B 없이 T04-TIMEOUT만 재생했다. 상태는 `stale / timeout`이었다. 하지만 `row_count` 0(기대 1), `stored_value` null(기대 105)이라 **FAIL**로 표시되었다. 판정 칸에는 "공개 순서와 다름: 기대값은 reset → NORMAL-D1-A → NORMAL-D1-B 뒤 기준"이라는 설명이 붙었다. 상태표의 PASS는 기대값과 실제로 대조한 결과다.

## 통과 기준과의 연결

| 기준 | 확인한 것 |
|---|---|
| T04-C12 응답 지연 | TIMEOUT → `stale / timeout`, "응답 지연" |
| T04-C13 401/403 | AUTH-401 → `stale / auth`, "출처 접근 거부 (401/403)" |
| T04-C14 호출 제한 | RATE-429 → `stale / rate_limit`, Retry-After 60초 보존·표시 |
| T04-C15 오프라인 | OFFLINE → `stale / offline`, "오프라인" |
| T04-C16 응답 형식 변경 | SCHEMA-BREAK → `stale / schema_error`, "응답 형식 변경" |
| T04-C17 마지막 정상값 유지 | 다섯 실패 모두 저장값 105, 행 1건. 실패 전후 `current_reading`·`daily_readings` 동일 |
| T04-C18 stale 표시 | 배지 "오래된 값 (stale) · 코드", 값 주황색, "위 값은 오래된 값입니다 · 마지막 정상 조회 …" |
| T04-C19 재시도와 회복 | 실패 상태마다 다시 시도 버튼. TIMEOUT 뒤 다시 시도 → RECOVER-D2: `fresh / none`, 행 2, 2026-08-25 행 1건 추가, 120 |

C20·C21(같은 날짜는 한 행, 다음 날짜는 새 행)도 D1-B·D2에서 보인다. 다만 이 두 기준은 카드 4에서 합성 시계로 따로 검사한다 (`daily-key.md`).

## 배포 후 공개 화면 재확인

- 2026-12-08, 커밋 `22b15c597f5c5bd0208ca96f8b7cdf7567b74442` 배포 뒤 공개 주소(https://smgttc325-alt.github.io/SKT_ALEPH-Workflow/무료과제/과제04/)에서 확인했다.
- 배포 파일: 커밋된 38개 파일을 공개 주소에서 내려받아 커밋과 바이트 단위로 비교했다. 모두 HTTP 200이었고 차이는 0건이었다. 공개 주소에서 받은 `assets/t04-public/`도 `tools/verify_package.py`로 대조해 17개 파일과 fixture 9개가 모두 일치했다.
- 공개 화면에서 재생 순서 3개를 다시 돌렸다. 정상·일별 저장은 3/3 PASS, 각 실패는 15/15 PASS(TIMEOUT·AUTH-401·RATE-429·OFFLINE·SCHEMA-BREAK 모두 PASS), 오류 뒤 회복은 TIMEOUT 직후 `105 pt · 오래된 값 (stale) · timeout · 다시 시도` → 다시 시도 → `120 pt · 최신 (fresh)`, 합성 행 2건, 4/4 PASS였다.
- 재생 전후 모두 ② 실제 일별 기록은 1건, ① 지금 값은 `7.4 °C · 최신 (fresh)`이었다. 로컬 전용 저장 영역은 숨겨져 있었다. 다른 출처로 보낸 요청은 Open-Meteo 실제 조회 1건뿐이었다.

## 한계

- 위 결과는 로컬 화면과 공개 화면에서 각각 재생한 결과다.
- 합성 재생은 fixture가 정해 둔 응답만 흉내 낸다. 실제 Open-Meteo가 401·429를 돌려준 적은 없고, 이 기록은 그런 실제 응답의 증거가 아니다. ① 지금 값 영역은 같은 `classifyOutcome()`·`describeFailure()`·`failureBox()`를 쓴다.
