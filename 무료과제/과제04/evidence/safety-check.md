# 제출 전 공개 안전성 점검 (T04-C11·C25, C01·C02·C29~C35)

> 검사일: 2026-12-09 (KST) · 대상 커밋: `b73f34234bf6985e6c78327bcd471f78820a4e89` (2일차 실제 기록까지 포함한 커밋)
> 결과: **비밀값 0건 · 개인정보 0건 · 결과물 URL과 소스 URL 모두 로그인 없이 열림**

카드 2의 [비밀값 검사](secret-scan.md)를 제출 직전 상태로 다시 하고, 개인정보와 공개 접근 조건을 함께 확인했다. 저장소를 새로 clone해서 검사했다.

## 1. 비밀값 (T04-C11)

검색어는 [secret-scan.md](secret-scan.md)와 같다 (`api[_-]?key`, `secret`, `token`, `bearer`, `authorization`, `password`, `servicekey`, `sk-…`, `AKIA…`, `AIza…`, `xoxb-`, `ghp_…`, `github_pat_`, `-----BEGIN` 등, 대소문자 무시).

| 검사 범위 | 방법 | 결과 |
|---|---|---|
| Git 기록 전체 | 새 clone, `git log -p --all`. 36커밋(과제 01~04), 브랜치 `main` 하나 | **비밀값 0건**. 검색어에 걸린 12줄은 모두 값이 아닌 낱말이다. 공개 패키지 계약서의 필드 이름 2줄(`"secret_plaintext_in_browser_deployment_network_git_or_submission": "forbidden"`, `"password_required": false`), `secret-scan.md`의 검색어와 설명 5줄, 과제 01~03 검사표의 항목 이름 5줄이다. `키 이름 = 16자 이상 값` 꼴의 대입문은 0건이다 |
| 배포 파일 | 공개 주소에서 과제04 파일 43개를 모두 내려받아 커밋과 바이트 단위로 비교하고 검색 | 43개 모두 HTTP 200이고 커밋과 같다. 검색어가 나온 파일은 `assets/t04-public/public-contract.json`(위 필드 이름)과 `evidence/secret-scan.md`(검색어 목록) 두 개뿐이다 |
| 브라우저 (공개 화면) | 공개 화면을 연 뒤 실제로 불러온 자원 21개를 `performance.getEntriesByType('resource')`로 모아 주소와 응답 본문을 검색 | 출처는 `smgttc325-alt.github.io`와 `api.open-meteo.com` 두 곳뿐이다. 검색어는 `public-contract.json`의 필드 이름에서만 나왔다. 화면 글자 0건, 쿠키 없음, `localStorage`는 `t04.lastGood` 하나 |
| 로컬 작업 폴더 | `.env*`, `*.pem`, `*.key`, `*secret*`, `*token*`, `id_rsa*` 파일 찾기 | 키 파일 없음. 이름에 걸린 것은 `evidence/secret-scan.md` 하나다. `.gitignore`에 `.env`, `.env.*`, `.local/`이 있다 |
| 커밋 작성자 | `git log --all --format='%an <%ae> \| %cn <%ce>'` | 36커밋 모두 `smgttc325-alt <smgttc325-alt@users.noreply.github.com>` |

## 2. 개인정보 (T04-C25)

검색어: 학생 실명(한글·로마자), 이 PC의 계정 이름, 실제 이메일 주소와 도메인, 수강 지점 이름, 그리고 이메일·휴대전화·주민등록번호 형식, 로컬 경로(`C:\Users\…`). 검색어 자체가 개인정보라서 이 검색어 목록과 검사 스크립트는 저장소에 올리지 않는다.

| 검사 범위 | 결과 |
|---|---|
| Git 기록 전체 (텍스트) | 실명·계정 이름·실제 이메일·지점 이름 **0건**. noreply가 아닌 이메일 주소 **0건** |
| Git 기록 전체 (형식 검색의 오탐) | 휴대전화 형식에 걸린 3줄은 모두 오탐이다. 2줄은 1일차 Open-Meteo 원본 응답의 `generationtime_ms` 소수 자릿수(`0.0196695327…`)이고, 1줄은 이전 과제 검사표의 예시 `010-0000-0000`이다. 로컬 경로 형식에 걸린 2줄은 이전 과제 검사 문서가 검색 방법을 설명하려고 적은 `C:\Users\…` 글자다 |
| 저장소의 이미지·글꼴 78개 (과제 02·03) | 파일 바이트에서 실명·계정 이름·실제 이메일·지점 이름 **0건**. 과제04에는 이미지·캡처 파일이 없다 |
| 배포 파일 43개 | 실명·계정 이름·실제 이메일·지점 이름 0건, 로컬 경로 0건. 이메일 형식은 커밋 작성자 noreply 주소 1건(`evidence/secret-scan.md`의 설명)뿐이다 |
| 공개 화면 | 화면 글자와 불러온 자원 21개에서 0건 |
| 위치 | 조회 좌표는 공공 장소인 서울시청(위도 37.5665, 경도 126.9780)이다. Open-Meteo가 돌려준 격자점은 37.55, 127.0이다. 집·학교·회사 위치는 쓰지 않았다 |
| 원본 응답 (`evidence/raw/`) | 두 파일 모두 `latitude`, `longitude`, `generationtime_ms`, `utc_offset_seconds`, `timezone`, `timezone_abbreviation`, `elevation`, `current_units`, `current`만 있다. 개인 정보 필드는 없다 |
| ALEPH에 입력한 값 | 두 기록 모두 공개 원천 URL·관측 시각·값·단위 네 가지뿐이다 |

## 3. 로그인 없이 열리는지 (C01·C02·C29~C33), HTTPS (C34), 소스 URL 형식 (C35)

| 확인 | 결과 |
|---|---|
| 결과물 URL `https://smgttc325-alt.github.io/SKT_ALEPH-Workflow/무료과제/과제04/` | 쿠키 없는 `curl`로 HTTP 200, 리디렉션 없음. `http://`로 열면 `https://`로 301 이동 |
| 공개 화면에 로그인·계정 요소가 있는지 | `<form>` 0개, 비밀번호 입력란 0개, 쿠키 없음. 외부 스크립트·스타일·CDN 없음(바깥 링크는 `open-meteo.com`과 CC BY 4.0 라이선스 두 개) |
| 저장소 공개 여부 | GitHub API `visibility: "public"`, `private: false` |
| 커밋 주소 | `https://github.com/smgttc325-alt/SKT_ALEPH-Workflow/commit/b73f34234bf6985e6c78327bcd471f78820a4e89`가 쿠키 없이 HTTP 200으로 열리고, 로그인 양식이 없다. 제출할 소스 URL은 같은 꼴(`/commit/` + 40자리 소문자 해시)로, 제출 직전의 마지막 커밋을 쓴다 |

## 4. 올리지 않은 파일

작업용 지침과 계획, 판단 기록 초안, 과제 원문 사본, 제출문 초안, 편집기 설정 폴더는 저장소에 없다. 모든 커밋의 파일 목록(`git log --all --name-only`)에도 한 번도 들어간 적이 없다.

## 한계

- 검색어로 찾는 방식이라 검색어에 없는 형태의 개인정보는 놓칠 수 있다. 그래서 원본 응답의 필드 목록과 공개 화면 글자는 직접 읽어서 확인했다.
- Open-Meteo 응답 헤더는 다른 출처라 브라우저가 일부만 보여 준다. 요청 쪽에는 이 앱이 헤더를 붙이지 않는다.
- 이 문서와 `secret-scan.md`는 검색 방법을 설명하려고 검색어 낱말과 noreply 주소를 적었다. 다시 검사할 때 이 두 문서에서 걸리는 것은 결과에서 뺀다.
- 이 문서를 올리는 커밋 뒤에도 같은 검사를 마지막 커밋에 다시 하고, 그 커밋을 소스 URL로 제출한다.
