# 카드 3: 공개 패키지 ID·파일 해시 대조

> 내려받은 날: 2026-12-08 (KST 16:47 무렵)
> 결과: **package ID 일치, `asset-manifest.json`에 적힌 17개 파일의 바이트 수와 SHA-256 모두 일치, fixture 9개의 정규화 JSON 해시 모두 일치**

## 내려받은 파일

기준 주소: `https://aleph-omega.vercel.app/assets/studio-task-assets/t04-real-information-board/` (ALEPH 과제 카드 3의 고정 자산. 로그인 없이 받음)

| 파일 | 바이트 | SHA-256 | 서버 Last-Modified |
|---|---|---|---|
| `t04-real-information-board-public-v1.zip` | 20,943 | `ca123fc72b1b15e83d4fe3c9aab5189496eda489c2a06efe55049c0aa57ac899` | 2026-12-07 07:11:21 GMT |
| `README.md` | 5,017 | `b9d0d4c076f8c1e1d9faf1a42d5bea42b0c47e5018e8f46af31f3798adc8d80c` | 2026-12-07 07:11:20 GMT |
| `public-contract.json` | 3,855 | `647d2ea2ce97005aebcbe9ccd62f380bc6efb10967729464bb1df67b3588edeb` | 2026-12-07 07:11:49 GMT |
| `asset-manifest.json` | 3,382 | `8adc0f6caea09e45c8fcdd42e239653e942227e306f688c780a18d441a6b7b41` | 2026-12-08 07:03:50 GMT |

- 따로 받은 `README.md`·`public-contract.json`·`asset-manifest.json`은 ZIP 안의 같은 이름 파일과 바이트 단위로 같다.
- `asset-manifest.json`의 서버 수정 시각이 ZIP보다 하루 늦다. 그래도 내용은 ZIP 안의 것과 같다.
- ZIP 자신은 목록에 없다 (manifest: "The archive cannot list or hash itself without a circular dependency."). 그래서 ZIP 해시는 위 표에 기록만 해 둔다.

## package ID

| 위치 | 값 |
|---|---|
| `asset-manifest.json` `package_id` | `aleph-t04-real-information-board-public-contract-v2` |
| `public-contract.json` `package_id` | `aleph-t04-real-information-board-public-contract-v2` (계약 2.0.0, fixture 계약 1.1.0) |

## ZIP 내용

- 항목 18개, 모두 `t04-real-information-board-public-v1/` 아래에 있다. 항목 순서는 UTF-8 바이트 오름차순으로, manifest의 `deterministic_zip_v1`과 맞다.
- 압축을 풀기 전에 경로를 검사했다. 절대 경로나 `..`가 든 항목은 없었다.
- `asset-manifest.json` `files`에 17개가 적혀 있다. ZIP에는 그 17개와 `asset-manifest.json` 자신이 있다. 목록에 있는데 빠진 파일도, 목록에 없는 파일도 없다.

## 파일별 대조 (`asset-manifest.json` `files`)

| 경로 | 바이트 (manifest = 실제) | SHA-256 | 일치 |
|---|---|---|---|
| `README.md` | 5017 | `b9d0d4c076f8c1e1d9faf1a42d5bea42b0c47e5018e8f46af31f3798adc8d80c` | ✅ |
| `adapter-reset.example.js` | 7702 | `94617445e79e165a9cdfb80926c458e70cb61a44c2e856be71b3d3594e6a696a` | ✅ |
| `criterion-registry.json` | 14360 | `f645270a7872f21870846cdb6df1af46c86d315cb16d61b41482ff08f75c1688` | ✅ |
| `fixture-manifest.json` | 1631 | `97e0e7999135f943912b3ac24d3d2855b2a22a778fde52b455a50dc2e0bc7e68` | ✅ |
| `fixture.schema.json` | 1869 | `022a0f279fc740a04f8c04989cb7fa242456313f826b848224009709b36f9109` | ✅ |
| `fixtures/auth-401.json` | 591 | `43137419d6cc220dabb2d2a99e63c369070f8686393d34fd3eea741d0b1ae5fd` | ✅ |
| `fixtures/normal-d1-a.json` | 939 | `14bcc9267f40b4bec2ecb87f2886abbe0536905ef6d398d21ab4041f3410f696` | ✅ |
| `fixtures/normal-d1-b.json` | 982 | `4a9a688a94acbf8decba59f6f01991121fd03a322364239606f39872bab866b1` | ✅ |
| `fixtures/normal-d2.json` | 945 | `8194b41d81838446d99611b34343b12b10afcf8a3e7a56d8a5e5ad6f7afc86f4` | ✅ |
| `fixtures/offline.json` | 539 | `61760d554088196e2979cfde2509482fc5dfe1f2c5772e92a824ce8dde12446d` | ✅ |
| `fixtures/rate-429.json` | 643 | `788652bf624f91d00b35843372bc5c6dcc810712a0bf29e16c0f337052c37a11` | ✅ |
| `fixtures/recover-d2.json` | 979 | `fecab12b34fac4d7c053083bad220748fceca88f91e2b5a024907a34e6620b04` | ✅ |
| `fixtures/schema-break.json` | 918 | `21bef6532b1f9a008fcf2f4d97b7330125eaeb5de8414fafde2bb991a1b935ee` | ✅ |
| `fixtures/timeout.json` | 548 | `4516eca5129dcce6c43d06d76c37889a9dd27c7d4f70371c63f9d9019db3aceb` | ✅ |
| `normalized-reading.schema.json` | 1448 | `fd073a784a38f9965620b51c2c100fb6b2bf0d9b4112c0b5c9d9f6c6703fdaa8` | ✅ |
| `public-contract.json` | 3855 | `647d2ea2ce97005aebcbe9ccd62f380bc6efb10967729464bb1df67b3588edeb` | ✅ |
| `reading-status.schema.json` | 908 | `b84ab1cc8430384ce31de6d675d34ac1458bfeaabd9cacd1017c5cac642a7c1e` | ✅ |

## fixture 정규화 해시 (`fixture-manifest.json`)

`fixture-manifest.json`은 fixture마다 `canonical_sha256`을 따로 적어 두었다 (`aleph-json-canonical-v1`). 키를 정렬하고 공백 없는 구분자(`,` `:`)로 UTF-8 직렬화한 JSON의 SHA-256을 계산하니 9개가 모두 같았다. `fixture_id`도 모두 맞았다.

| fixture | canonical_sha256 | 일치 |
|---|---|---|
| T04-AUTH-401 | `sha256-fb883bd9622bde83e2d740666f844917628e1333f781af128bd58ca0e0b3baf7` | ✅ |
| T04-NORMAL-D1-A | `sha256-8eea6747114d94c8e62e80be35679e924bb12f89c87cd13f35d34df094bc7bb4` | ✅ |
| T04-NORMAL-D1-B | `sha256-1b2c45b5e0a29121e7fdc84c2c26b9d2a55777b795f42a6daebaa8994eb5bad1` | ✅ |
| T04-NORMAL-D2 | `sha256-6663a1ffdf8b7bfaeed38f0946ae22dc1764f3b0a49a848bc96288b178b9daec` | ✅ |
| T04-OFFLINE | `sha256-433d2f64e470a5b8f319719e2c9cb79042bf85c06aa1d2abc08b71f83ace3971` | ✅ |
| T04-RATE-429 | `sha256-eb752f360e3efe9957f2bd3190d0f01170943d0efd6841b6490f80f3ef175e2d` | ✅ |
| T04-RECOVER-D2 | `sha256-8687be412b9fd88ada51a5c352c987e6498dcfa753a60cc76095b7ae09eec8e8` | ✅ |
| T04-SCHEMA-BREAK | `sha256-63f4e87128a74b0b4a5832cc3624bd2bec66a78852cebf0fccc38a087cd618d7` | ✅ |
| T04-TIMEOUT | `sha256-fa4f741983b2ffe99ea8e4c6931e914cc2e89004e9a4a4a00f937fa6aba98e8e` | ✅ |

## 앱에 둔 위치

- ZIP의 `t04-real-information-board-public-v1/` 안 18개 파일을 고치지 않고 [`assets/t04-public/`](../assets/t04-public/)에 그대로 두었다. 압축을 푼 폴더와 `diff -rq`로 비교해 같음을 확인했다.
- 합성 재생(`js/replay.js`)은 이 폴더의 `public-contract.json`과 `fixtures/*.json`을 그대로 읽는다. 재생 순서(`success_sequence`, `failure_fixtures`, `recovery_sequence`)도 이 계약 파일에서 가져온다.
- ZIP 파일 자체는 저장소에 올리지 않았다. 위 표의 해시만 남긴다.

## 다시 확인하는 방법

```powershell
py tools/verify_package.py
```

`assets/t04-public/`의 17개 파일을 `asset-manifest.json`과, fixture 9개를 `fixture-manifest.json`과 대조한다. 모두 맞으면 종료 코드 0이다 (2026-12-08 실행 결과: 0).
