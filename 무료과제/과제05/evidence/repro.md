# 새 폴더 재현 결과 (2026-12-23 16:17~16:18 KST)

대상: AI A가 남긴 인수인계 문서 `evidence/handoff-v1.md` (3,434자)
SHA-256: `959e0afe2e301a795341c58dd94c6495047de49360d0e660b544d3739dd4681e`

빈 폴더에서 문서 3번의 명령 네 줄을 글자 그대로 실행했다.

| 확인 | 결과 |
|---|---|
| `git log -1 --format=%H` 출력 | `11deacc8539058020acdd0b42da94f67c92d977a`. 문서의 버전 ID, 원격 main과 같음 (PASS) |
| `py tools/run_checks.py` | CHK-01~04 PASS, CHK-05~10 FAIL, 종료 코드 1. 문서 4번 표와 ID별로 같음 (PASS) |
| 처음 실패하는 검사 | CHK-05. 문서 5번과 같음 (PASS) |
| `checks/` 해시 | `5a68ed6c0287aef0b1c4e0f550f8361ab2d6e1ba5b103411c1462c0d61b66946`. 시작 때와 같음 |
| 항목 일곱 개 | 목표 / 현재 상태 / 실행 명령 / 통과 검사 / 남은 문제 / 다음 작업 / 변경 금지 범위 모두 있음 (PASS) |
| 길이 | 3,434자 (4,000자 이내) |

재현용 폴더의 실행 기록은 저장소에 올리지 않았다. 그 실행 줄은 아래와 같다.

```
{"time": "2026-12-23T16:18:13+09:00", "head": "11deacc8539058020acdd0b42da94f67c92d977a", "dirty": false, "pass": 4, "fail": 6, "failed_ids": ["CHK-05", "CHK-06", "CHK-07", "CHK-08", "CHK-09", "CHK-10"], "checks_sha256": "5a68ed6c0287aef0b1c4e0f550f8361ab2d6e1ba5b103411c1462c0d61b66946"}
```
