| 대조 파일 (메모리에서 만듦) | 기대 EXIF | 기대 GPS | 결과 EXIF | 결과 GPS | 구조 | 판정 |
|---|---|---|---|---|---|---|
| JPEG + EXIF GPS | 있음 | 2 | 있음 | 2 | 정상 | PASS |
| JPEG + EXIF(GPS 없음) | 있음 | 0 | 있음 | 0 | 정상 | PASS |
| JPEG + XMP GPS | 없음 | 1 | 없음 | 1 | 정상 | PASS |
| PNG + eXIf GPS | 있음 | 2 | 있음 | 2 | 정상 | PASS |
| PNG + iTXt XMP GPS | 없음 | 1 | 없음 | 1 | 정상 | PASS |
| PNG(원본 그대로) | 없음 | 0 | 없음 | 0 | 정상 | PASS |

자체 검사 6건 중 6건 PASS
