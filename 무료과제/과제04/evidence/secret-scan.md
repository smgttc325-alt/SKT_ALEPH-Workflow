# 카드 2: 비밀값 검사 (T04-C11)

> 검사일: 2026-12-08 (KST) · 대상 커밋: `2b2bd1170dc8b691a5202bef76d76b7fc1789586` (과제04 카드 1 첫 배포)
> 결과: **브라우저 코드·배포 파일·네트워크 요청·Git 기록 모두 비밀키 원문 0건**

## 호출 경로

- 데이터 소스는 Open-Meteo Forecast API이고, **비밀키가 필요 없다**. 브라우저가 공개 주소를 직접 부른다.
  `https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.978&current=temperature_2m&timezone=Asia%2FSeoul`
- 그래서 키를 만들거나 받은 적이 없다. `.env`, 키 파일, 토큰 파일도 만들지 않았다. 혹시 생기더라도 올라가지 않도록 `.gitignore`에 `.env`, `.env.*`, `.local/`을 넣었다.
- 요청에 `Authorization` 헤더나 키 파라미터를 붙이는 코드가 없다 (`js/live.js`의 `fetchTransport()`는 `signal`과 `cache`만 넘긴다).

## 검색어

네 곳 모두 같은 정규식(대소문자 무시)을 썼다.

```
api[_-]?key|apikey|secret|token|bearer|authorization|password|passwd|servicekey|
sk-[A-Za-z0-9]{8,}|AKIA[0-9A-Z]{12,}|AIza[0-9A-Za-z_-]{20,}|xox[bp]-|
ghp_[A-Za-z0-9]{20,}|github_pat_|-----BEGIN
```

이 파일은 검색어 목록 자체를 담고 있으므로 검사 대상에서 뺐다.

## 결과

| 검사 범위 | 방법 | 대상 | 결과 |
|---|---|---|---|
| 로컬 작업 폴더 (올리는 파일) | `grep -rniE` | `index.html`, `style.css`, `js/` 5개, `data/live-daily.json`, `tools/dev_server.py`, `.gitignore` | **0건** |
| 배포 파일 | 공개 주소에서 `curl`로 내려받아 `grep -ciE`, 커밋 파일과 `cmp`로 비교 | 커밋된 11개 파일 전부 (`README.md` 포함). 모두 HTTP 200이고 커밋과 바이트 단위로 같음 | **0건** |
| 브라우저 코드·네트워크 | 공개 화면을 연 뒤 `performance.getEntriesByType('resource')`로 실제로 불러온 주소를 모두 모아, 주소·응답 본문·응답 헤더를 검사 | 페이지, `style.css`, `js/` 5개, `data/live-daily.json`, Open-Meteo 호출 1건 | **0건** (주소 0, 본문 0, 헤더 0) |
| Git 기록 전체 | 저장소를 새로 clone해서 `git log -p --all \| grep -niE` | 저장소 전체 26커밋 (과제 01~04, 브랜치 `main` 하나) | **비밀값 0건**. 검색어에 걸린 5줄은 모두 과제 01~03 검사 기록표의 항목 이름이다 (예: "GitHub 토큰 (`ghp_…`) \| 0"). 실제 값이 아니다 |
| 커밋 작성자 | `git log --all --format='%ae \| %ce'` | 26커밋 | 모두 `smgttc325-alt@users.noreply.github.com` (실제 이메일 없음) |

공개 화면에서 로컬 전용 저장 영역(`#local-panel`)은 숨겨져 있었다. 저장 기능은 `localhost`이면서 로컬 서버의 `/__local`이 응답할 때만 나타난다.

## 한계

- 이미지·글꼴 같은 바이너리 파일은 `git log -p`가 내용을 보여 주지 않으므로 글자 검색 대상이 아니다. 과제 04에는 바이너리 파일이 없다.
- Open-Meteo 응답 헤더는 다른 출처라 브라우저가 일부만 보여 준다. 검사한 것은 페이지에서 읽을 수 있는 헤더다. 요청 쪽에는 이 앱이 헤더를 붙이지 않는다.
- 이후 커밋마다 같은 검사를 다시 하고, 제출 직전에 한 번 더 한다.
