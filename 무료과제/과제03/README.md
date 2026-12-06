# 한 장 공방

사진 한 장에 문장 하나를 얹어 문구 카드를 만들고 PNG로 내려받는 브라우저 도구. SKT ALEPH 무료 과제 03 결과물이다.

- 바로 쓰기: <https://smgttc325-alt.github.io/SKT_ALEPH-Workflow/%EB%AC%B4%EB%A3%8C%EA%B3%BC%EC%A0%9C/%EA%B3%BC%EC%A0%9C03/>
- 진행 상태: 카드 1(편집과 미리보기) 구현·검사 완료 (`evidence/card1-edit.md`).
- 설치와 로그인 없이 브라우저에서 바로 실행된다. 빌드 도구와 외부 라이브러리를 쓰지 않는다.
- 불러온 이미지는 서버로 보내지 않고 이 브라우저 안에서만 처리한다.

## 쓰는 법

1. 왼쪽 **이미지 불러오기**를 누르거나 파일을 화면에 끌어다 놓는다.
2. 오른쪽에서 문구를 쓰고 위치·크기·색상·정렬·굵기를 바꾼다. 미리보기를 끌어서 문구를 옮길 수도 있다.
3. **PNG로 내려받기**를 누른다. 지금은 1:1(1080×1080px)로 저장된다.

## 불러올 수 있는 파일

- PNG, JPEG만 불러온다. 20MB 이하, 가로·세로 12000px 이하, 전체 4000만 화소 이하.
- 확장자만 보지 않고 파일 앞부분의 형식 표시와 실제 디코딩까지 확인한다.
- GIF·WebP·BMP·SVG 같은 다른 형식, 빈 파일, 손상된 파일, 확장자와 내용이 다른 파일은 거부하고 이유를 보여 준다. 거부해도 지금까지 편집한 내용은 그대로 남는다.

## 파일 구성

| 경로 | 내용 |
|---|---|
| `index.html`, `style.css` | 화면 |
| `js/main.js` | 컨트롤과 편집 상태 연결, 끌기, 다운로드 |
| `js/state.js` | 편집 상태 기본값, 비율별 출력 크기, 값 범위 |
| `js/render.js` | 미리보기와 다운로드가 함께 쓰는 그리기 함수 |
| `js/loader.js` | 이미지 파일 검사와 디코딩 |
| `js/fonts.js` | 글꼴 로딩 확인 |
| `fonts/` | Pretendard 글꼴과 라이선스 |
| `samples/` | 검사용 이미지(코드로 생성)와 거부용 파일 |
| `tools/` | 로컬 서버(`dev_server.py`), 샘플 생성(`make_samples.ps1`) |
| `evidence/` | 카드별 검사 기록 |

로컬에서 확인: 이 폴더에서 `py tools/dev_server.py`를 실행하고 `http://localhost:5503`을 연다.

## 출처와 라이선스

- 글꼴: [Pretendard](https://github.com/orioncactus/pretendard) v1.3.9 (Regular, Bold), SIL Open Font License 1.1. 라이선스 전문은 `fonts/LICENSE-Pretendard.txt`.
- `samples/`의 이미지: `tools/make_samples.ps1`로 직접 그린 본인 제작 이미지. 사진이 아니어서 촬영 위치 같은 메타데이터가 없다.
