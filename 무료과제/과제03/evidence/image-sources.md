# 이미지 출처 (T03-C27)

- 정리일: 2026-12-07
- 범위: 저장소에 올라가 공개되는 이미지 전부 (`samples/`, `evidence/`)
- 위치 정보 메타데이터 검사 결과는 `safety-check.md`에 있다 (GPS 0건).

## 완성 이미지 3개 (`evidence/final/`)

세 장 모두 이 도구의 **PNG로 내려받기** 버튼으로 실제로 받은 파일이다. 바탕 이미지는 아래 `samples/`의 본인 제작 이미지이고, 글자는 Pretendard 글꼴로 그렸다.

| 파일 | 비율 · 크기 | 바탕 | 문구 | 본인 제작 | 원본 출처 URL | 사용 허가 근거 |
|---|---|---|---|---|---|---|
| `final/hanjang-1x1-20261207-100019.png` | 1:1 · 1080×1080 | `samples/transparent-circles.png` (투명 PNG) + 배경색 #f4f1de | 오늘의 할 일: 천천히 해내기 | 예 | 없음 (본인 제작) | 저작자 본인. 글꼴은 SIL OFL 1.1 |
| `final/hanjang-4x5-20261207-100045.png` | 4:5 · 1080×1350 | `samples/landscape-sunset.jpg` (JPEG) | 노을이 지는 동안 / 잠깐 쉬어 가기 | 예 | 없음 (본인 제작) | 저작자 본인. 글꼴은 SIL OFL 1.1 |
| `final/hanjang-9x16-20261207-100101.png` | 9:16 · 1080×1920 | `samples/portrait-night.png` (PNG) | 밤하늘처럼 / 조용히 빛나는 하루 | 예 | 없음 (본인 제작) | 저작자 본인. 글꼴은 SIL OFL 1.1 |

- 문구 세 개는 AI가 제안한 후보 중 학생이 그대로 골랐다. 낱말은 바꾸지 않았고, 4:5와 9:16은 읽기 좋게 줄만 나눴다.
- 글꼴: [Pretendard](https://github.com/orioncactus/pretendard) v1.3.9, SIL Open Font License 1.1 (`fonts/LICENSE-Pretendard.txt`). OFL은 글꼴로 만든 이미지나 문서의 사용을 제한하지 않는다.

## 샘플 이미지 (`samples/`)

모두 `tools/make_samples.ps1`로 코드를 실행해 그린 그림이다. 사진이 아니어서 촬영 위치, 기기 같은 메타데이터가 처음부터 없다.

| 파일 | 내용 | 본인 제작 | 원본 출처 URL | 사용 허가 근거 |
|---|---|---|---|---|
| `samples/transparent-circles.png` | 1200×1200, 반투명 원 3개, 나머지는 투명 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `samples/landscape-sunset.jpg` | 1600×1000 가로형, 노을과 언덕 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `samples/portrait-night.png` | 1000×1600 세로형, 밤하늘과 달 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `samples/crop-grid.png` | 1600×1000, 칸 번호 격자 (카드 2 잘림 확인용) | 예 | 없음 (본인 제작) | 저작자 본인 |

### 거부 확인용 파일 (`samples/reject/`)

| 파일 | 내용 | 본인 제작 | 원본 출처 URL | 사용 허가 근거 |
|---|---|---|---|---|
| `circles.gif`, `circles.bmp` | 위 원 그림을 GIF·BMP로 다시 저장 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `circle.svg` | 원 하나를 그리는 SVG 코드 한 줄 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `png-named.jpg` | `portrait-night.png`를 확장자만 `.jpg`로 복사 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `truncated.png` | `portrait-night.png`의 앞 60%만 남김 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `broken.jpg` | JPEG 시작 표식 뒤에 임의 바이트 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `not-an-image.png` | 영어 한 문장이 든 텍스트 파일 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `empty.png` | 0바이트 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `pixel.webp` | 1×1 무손실 WebP (26바이트) | **아니오** | <https://developers.google.com/speed/webp/faq> ("How can I detect browser support for WebP?"의 `check_webp_feature` 코드 샘플 속 `lossless` 값) | 그 페이지의 코드 샘플은 Apache License 2.0 (페이지 아래 표기, 2026-12-07 확인) |

## 검사 화면 캡처 (`evidence/` 아래 PNG)

| 파일 | 내용 | 본인 제작 | 원본 출처 URL | 사용 허가 근거 |
|---|---|---|---|---|
| `card1/*.png`, `card2/*-screen.png`, `card3/*/E09-screen.png`, `card3/after/overflow-warning-screen.png`, `card4/*.png`, `card5/*.png`, `json/*.png` | 이 도구 화면을 검사 중에 캡처. 화면 속 이미지는 위 `samples/` 그림뿐이다 | 예 | 없음 (본인 제작) | 저작자 본인 |
| `card2/*-download.png`, `card2/*-compare.png`, `card3/before/E*.png`, `card3/after/E*.png` | 이 도구의 검사 패널(`?check`)이 만든 다운로드 파일과 대조 그림 | 예 | 없음 (본인 제작) | 저작자 본인 |

- 화면 캡처에는 도구 화면과 직접 만든 템플릿 이름(가을 바다, 스토리 공지 등)만 보이고, 실명·연락처·얼굴 사진은 없다 (`safety-check.md`).
