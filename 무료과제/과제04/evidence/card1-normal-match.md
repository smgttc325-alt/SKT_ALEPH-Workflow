# 카드 1: 정상 응답 한 건의 원본·저장값·화면값 대조 (T04-C10)

> 대상: 1일차 실제 기록 (2026-12-08 16:36:25 KST 조회)
> 결과: **세 곳의 값·단위·출처·출처 시각·조회 시각·기록 날짜가 모두 일치**

## 세 곳

| 구분 | 위치 | SHA-256 (저장 직후) |
|---|---|---|
| 원본 응답 | [`evidence/raw/2026-12-08.json`](raw/2026-12-08.json): Open-Meteo가 돌려준 본문을 받은 그대로 저장 (330바이트) | `ebfc3f123107e3622da03d0e359c3a9a0219cfd5d9c0373a042e934127febe7e` |
| 저장값 | [`data/live-daily.json`](../data/live-daily.json)의 `daily_readings[0]` | `d091dc9c2d803a540eaf1c78292a0d302cd0e551c95ee4c7ebbf164d8cfb6794` |
| 화면 표시값 | "일별 기록" 표와 "기록별 원천 값" | 저장 직후 로컬 화면의 DOM 글자 그대로 옮김. 배포 후 공개 화면에서 다시 확인 (아래) |

원본 응답 전문:

```json
{"latitude":37.55,"longitude":127.0,"generationtime_ms":0.019669532775878906,"utc_offset_seconds":32400,"timezone":"Asia/Seoul","timezone_abbreviation":"GMT+9","elevation":34.0,"current_units":{"time":"iso8601","interval":"seconds","temperature_2m":"°C"},"current":{"time":"2026-12-08T16:30","interval":900,"temperature_2m":7.4}}
```

## 항목별 대조

| 항목 | 원본 응답 | 저장값 (`reading`) | 화면 표시값 | 일치 |
|---|---|---|---|---|
| 값 | `current.temperature_2m`: `7.4` | `normalized_value`: `7.4` | `7.4 °C` / 정규화 값 `7.4` | ✅ |
| 단위 | `current_units.temperature_2m`: `°C` | `unit`: `°C` | `°C` | ✅ |
| 출처 | 호출 주소 (아래) | `source_name`: `Open-Meteo`, `source_url`: 호출 주소 | 출처 "Open-Meteo", 실제 공개 원천 URL: 호출 주소 | ✅ |
| 출처 시각 | `current.time`: `2026-12-08T16:30` + `utc_offset_seconds`: `32400` (= +09:00) | `source_time`: `2026-12-08T16:30:00+09:00` | `2026-12-08 16:30 KST` `2026-12-08T16:30:00+09:00` | ✅ |
| 조회 시각 | (응답에 없음. 응답을 받은 시각) | `fetched_at`: `2026-12-08T16:36:25+09:00` | `2026-12-08 16:36:25 KST` `2026-12-08T16:36:25+09:00` | ✅ |
| 기준 시간대 | `timezone`: `Asia/Seoul` | `record_timezone`: `Asia/Seoul` | `Asia/Seoul (KST, UTC+09:00)` | ✅ |
| 기록 날짜 | (조회 시각의 KST 날짜) | `record_date`: `2026-12-08` | `2026-12-08` | ✅ |

호출 주소: `https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.978&current=temperature_2m&timezone=Asia%2FSeoul`

## 배포 후 공개 화면 재확인

- 2026-12-08, 커밋 `e77b5541473158e4eb9c87d3273eb2edc6b69592` 배포 후 공개 화면(https://smgttc325-alt.github.io/SKT_ALEPH-Workflow/무료과제/과제04/)을 열었다.
- "실제 기록 1건". 표에는 `2026-12-08` / `7.4 °C` / `2026-12-08 16:30 KST 2026-12-08T16:30:00+09:00` / `2026-12-08 16:36:25 KST 2026-12-08T16:36:25+09:00` / `비교할 기록 없음 (첫 기록)`이 보였다.
- 공개 화면이 읽은 `data/live-daily.json`의 `source_url`·`source_time`·`normalized_value`·`unit`과 "기록별 원천 값" 네 칸이 글자 그대로 같았다 (자동 비교 `true`).
- 로컬 전용 저장 영역은 공개 화면에 나타나지 않았다.

## 옮기는 규칙 (`js/live.js` `openMeteoToReading()`)

- 값과 단위는 응답 숫자·문자열을 그대로 옮긴다 (반올림이나 변환 없음).
- 출처 시각은 시간대가 없는 `current.time`에 `utc_offset_seconds`를 붙여 `+09:00` RFC 3339로 만든다.
- 응답의 `latitude 37.55, longitude 127.0`은 요청 좌표(서울시청 37.5665, 126.978)에서 가장 가까운 Open-Meteo 격자점이다. 공공 장소 좌표라 개인 위치 정보가 아니다.
- 원본과 저장값의 값·단위 일치는 `core.validateReading()` 검사를 통과한 뒤에만 저장한다. 형식이 다르면 `schema_error`로 저장하지 않는다.
