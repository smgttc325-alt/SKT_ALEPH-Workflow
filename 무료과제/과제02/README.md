# 리듬 양성소

떨어지는 노트를 판정선에서 치는 브라우저 리듬 게임. SKT ALEPH 무료 과제 02 결과물이다.

- 플레이: <https://smgttc325-alt.github.io/SKT_ALEPH-Workflow/%EB%AC%B4%EB%A3%8C%EA%B3%BC%EC%A0%9C/%EA%B3%BC%EC%A0%9C02/>
- 진행 상태: 카드 1(한 판의 흐름) 구현. 곡은 임시 클릭음 메트로놈이다.
- 설치와 로그인 없이 브라우저에서 바로 실행된다. 빌드 도구와 외부 라이브러리를 쓰지 않는다.

## 규칙

- 노트가 노란 판정선에 닿는 순간 그 줄의 키를 누른다.
- 판정: Perfect ±40ms · Great ±80ms · Good ±120ms. 놓치면 Miss.
- Miss는 콤보를 0으로 만들고 HP를 깎는다 (Easy −8% · Normal −10% · Hard −12%).
- 콤보가 기준(Easy 30 · Normal 50 · Hard 70) 이상이면 Perfect·Great마다 HP +1%.
- 성공: 곡이 끝날 때까지 HP가 남으면 CLEAR. 실패: HP 0%면 GAME OVER.
- 노트가 없을 때 누른 키는 감점되지 않는다.

## 조작

| 키 | 동작 |
|---|---|
| `D F J K` | Easy 레인 키 (4키) |
| `S D F J K L` | Normal 레인 키 (6키) |
| `A S D F J K L ;` | Hard 레인 키 (8키) |
| `←` `→` | 난이도 선택 (준비 화면) |
| `Enter` | 시작 / 결과 화면에서 다시 하기 |
| `Esc` | 일시정지 / 계속하기 |
| `R` | 일시정지·결과 화면에서 준비 화면으로 |

## 로컬에서 실행

모듈 스크립트를 쓰기 때문에 `index.html`을 더블클릭해서는 실행되지 않는다. 이 폴더에서 아래 명령을 실행한 뒤 `http://localhost:5502`를 연다.

```
python tools/dev_server.py
```

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html`, `style.css` | 화면 틀과 스타일 |
| `js/config.js` | 난이도·판정·HP·곡 설정값 (`CONFIG` 한 곳) |
| `js/state.js` | 상태 머신, 현재 판(`run`)과 보존값(`persist`) |
| `js/chart.js` | 고정 시드 채보 생성 |
| `js/judge.js` | 판정, 점수, 콤보, HP 계산 |
| `js/audio.js` | 소리 재생과 게임 시계 |
| `js/input.js` | 키 입력 등록 (한 번만) |
| `js/render.js` | 플레이 화면 그리기 |
| `js/main.js` | 상태 전환, 게임 루프, 화면 갱신 |
| `tools/dev_server.py` | 로컬 확인용 서버 |
| `evidence/` | 과제 증빙 |

## 초기화하는 값과 보존하는 값

- 새 판마다 초기화 (`run`): 난이도, 채보와 노트 처리 여부, 곡 시각, 점수, 콤보, 최대 콤보, HP, 판정별 개수, 키 입력 횟수, 최근 판정
- 보존 (`persist`): 마지막으로 고른 난이도. 지금은 페이지를 여는 동안만 유지되고, 저장은 카드 4에서 붙인다.
