# 운영자 키를 화면에서 설정하고 바꾸기 — 설계 (2026-12-17)

## 1. 왜

- 운영자 키는 지금 서버 설정 파일(`.env`)의 `PUSH_ADMIN_KEY` 값 하나다. 서버 프로그램이 시작할 때 읽는다.
- staywith.tech 서버에는 이 값이 비어 있어서 관리 화면 다섯 개(위험한 곳, 피드, 사업자, 아이디어, 방문 통계)가 모두 잠겨 있다.
- 운영자는 코딩을 처음 하는 사람이다. 서버 파일을 직접 고치지 않고 화면에서 키를 정하고 바꿀 수 있어야 한다.

## 2. 목표와 하지 않는 것

목표
- 키가 없을 때: 서버에서만 볼 수 있는 일회용 코드를 넣고 화면에서 키를 처음 정한다.
- 키가 있을 때: 지금 키를 넣고 화면에서 새 키로 바꾼다.
- 키는 서버에 그대로 적어 두지 않는다. 알아볼 수 없게 바꾼 값만 둔다.

하지 않는 것
- 운영자 여러 명, 계정, 권한 나누기. 키는 지금처럼 하나다.
- 이메일로 키 다시 정하기. (사용자가 "서버 일회용 코드"를 골랐다.)
- 한국 사이트(rorlabs.ai)의 화면. 화면은 staywith.tech 에만 만든다.

실패로 치는 것
- 키가 없는 동안 아무나 먼저 키를 정할 수 있는 것.
- 이미 `PUSH_ADMIN_KEY`가 설정된 서버(한국 사이트의 API가 같은 코드를 쓴다)에서 그 키가 안 듣게 되는 것.

## 3. 살펴본 방법

1. **서버 일회용 코드(고름)**: 키가 없으면 서버가 일회용 코드를 만들어 자료 폴더의 파일에만 둔다. 서버에 접속할 수 있는 사람만 읽는다. 다른 서비스에 기대지 않는다. 명령을 한 번 실행해야 한다.
2. 이메일 코드: 편하지만 운영자 메일 주소를 설정에 넣어야 하고, 그 메일 계정이 뚫리면 키도 뚫린다.
3. 먼저 온 사람이 정하기: 키가 없는 동안 누구나 가로챌 수 있어 버렸다.

## 4. 동작

### 서버 (`api/opkey.js`, 새 파일)

`init(dataDir, envKey, opts)` → `{ state(), check(key), setup(code, key), change(current, key) }`

- 자료: `<DATA_DIR>/operator-key.json` (권한 600) — `{ v: 1, salt, hash }`. `hash` = scrypt(키, salt) (N=2^15, r=8, p=1, 32바이트).
- 키를 정하는 순서: 파일이 있으면 파일의 키만 듣는다. 파일이 없고 `envKey`가 있으면 예전처럼 `envKey`가 듣는다. 둘 다 없으면 "키 없음".
- `check(key)`: 맞으면 true. 한 번 맞은 키는 프로세스 안에서 빠르게 비교한다(프로세스마다 새로 만든 비밀값으로 HMAC 한 값을 `timingSafeEqual`로 비교). 그 비교가 틀릴 때만 scrypt 를 돌린다.
- 일회용 코드: "키 없음"일 때만 있다. 시작할 때 `<DATA_DIR>/operator-setup-code.txt`(권한 600)가 없으면 무작위 20글자(헷갈리는 글자를 뺀 대문자와 숫자)를 만들어 적는다. 있으면 그 값을 쓴다. 키가 정해지면 파일을 지운다.
- `setup(code, key)`: "키 없음"이 아니면 `{ error: 'configured', code: 409 }`. 코드가 틀리면 `{ error: 'code', code: 403 }`. 키가 규칙에 안 맞으면 `{ error: 'key', code: 400 }`. 맞으면 키 파일을 쓰고 코드 파일을 지운다.
- `change(current, key)`: 지금 키가 틀리면 `{ error: 'forbidden', code: 403 }`. 새 키가 규칙에 안 맞으면 `{ error: 'key', code: 400 }`. 지금 키와 같으면 `{ error: 'same', code: 400 }`. 맞으면 키 파일을 쓴다(`envKey`로 들어온 경우에도 파일이 생기고, 그 뒤로는 파일의 키만 듣는다).
- 키 규칙: 12~128글자, 눈에 보이는 ASCII 글자만(공백 없음). 머리글 `X-Admin-Key`로 보내는 값이라 그렇다.
- 파일 쓰기는 임시 파일에 쓴 뒤 이름 바꾸기. 쓰기에 실패하면 `{ error: 'save', code: 500 }`이고 예전 키가 그대로 듣는다.

### 서버 경로 (`api/server.js`)

- `isAdmin(req)` 는 `opkey.check(머리글 값)` 으로 바꾼다. 운영자 경로 다섯 묶음은 그대로다.
- `GET /api/operator/state` → `{ configured: true|false }`. 누구나 볼 수 있다(지금도 틀린 키에 "admin key not configured"라고 답해서 새로 드러나는 것은 없다).
- `POST /api/operator/setup` `{ code, key }`, `POST /api/operator/change` `{ key }` + 머리글 `X-Admin-Key`(지금 키).
- 두 POST 는 기존의 틀린 키 제한을 같이 쓴다: 한 주소에서 1시간에 10번 틀리면 429. 틀린 코드, 틀린 지금 키가 각각 한 번으로 센다. 막힌 주소는 scrypt 를 돌리기 전에 거절한다.
- 같은 사이트에서 온 요청만 받는다(`MODEL.allowed(req)`, 다른 POST 경로와 같다).
- 서버 기록에는 키와 코드를 적지 않는다. "operator key set", "operator key changed" 한 줄만 적는다.

### 화면 (`site/operator-key.html`, `site/assets/operator-key.js`, 새 파일)

- 영어만. 검색 제외(`noindex`). 페이지 안 스크립트 없음(보안 정책 줄을 안 바꿔도 된다).
- 열면 `/api/operator/state`를 묻는다.
  - 키 없음: "Setup code" 칸, "New operator key" 칸, "Type it again" 칸, "Set key" 단추. 코드를 어디서 보는지 한 줄 안내.
  - 키 있음: "Current operator key", "New operator key", "Type it again", "Change key".
- 두 번 적은 새 키가 다르면 보내지 않고 말한다. 규칙(12글자 이상, 공백 없음)을 칸 아래 적는다.
- 성공하면 "The key is set. Use it on the operator pages." / "The key is changed. The old key no longer works." 와 관리 화면 다섯 개의 링크.
- 오류 문구: 틀린 코드, 틀린 지금 키, 규칙에 안 맞음, 너무 많이 틀림(1시간 뒤), 이미 정해짐, 저장 실패, 연결 실패.
- 칸은 `type="password"`, `autocomplete="off"`(코드) / `new-password`(새 키) / `current-password`(지금 키). 키는 페이지를 떠나면 남지 않는다.
- 관리 화면 다섯 개의 키 입력 줄 아래에 "Set or change the operator key" 링크를 넣는다(HTML 만 바뀐다).

## 5. 운영자가 하는 일

- 처음: 터미널에서 명령 한 줄로 코드를 본다 → `staywith.tech/operator-key.html`에서 코드와 새 키를 넣는다.
  코드 보는 명령: `ssh … 'cat /root/ror_sites/data_en/operator-setup-code.txt'`
- 바꾸기: 같은 화면에서 지금 키와 새 키를 넣는다.
- 잊었을 때: 서버에서 `operator-key.json`을 지우고 API 컨테이너를 다시 시작하면 새 코드가 생긴다(배포 기록에 명령을 적는다).

## 6. 배포할 때

- `api/`는 한국 사이트의 API 컨테이너도 같이 읽는다. 두 컨테이너를 다시 시작해야 새 코드가 돈다. 한국 쪽은 `PUSH_ADMIN_KEY`가 있으면 예전과 똑같이 듣는다(시험으로 고정).
- 보안 정책(Caddyfile) 변경 없음.

## 7. 시험으로 고정할 것

- 키 없음 → 코드 파일이 600 으로 생긴다, 틀린 코드는 거절, 맞는 코드로 키가 정해지고 코드 파일이 없어진다, 같은 코드를 다시 못 쓴다.
- 키 파일에 키 글자가 그대로 들어 있지 않다. 파일 권한 600.
- `envKey`만 있을 때 예전처럼 듣는다. `change` 뒤에는 새 키만 듣고 `envKey`는 안 듣는다.
- 다시 시작해도(같은 폴더로 `init` 다시) 파일의 키가 듣는다.
- 규칙에 안 맞는 키(짧음, 공백, ASCII 아님, 129글자) 거절. 문자열이 아닌 값 거절.
- 경로: 틀린 코드 10번 뒤 429, 그 뒤에는 맞는 코드도 429. 다른 사이트에서 온 요청 403. 키를 바꾼 뒤 예전 키로 `/api/feed/admin` 403, 새 키로 200.
- 화면: 상태에 따라 맞는 칸이 나온다, 두 번 적은 키가 다르면 보내지 않는다, 오류마다 문구가 있다, 한글이 없다, 페이지 안 스크립트가 없다.

## 8. 검토 뒤 바뀐 것 (2026-12-17)

- 틀린 시도 제한을 본문을 다 받은 뒤 한 번 더 묻는다. 한꺼번에 보낸 틀린 키 여러 개가 하나씩 보낸 것처럼 세어진다(보안 검토).
- 일회용 코드를 못 적은 서버는 `setup`에 `{ error: 'nocode', code: 503 }`로 답하고, 이것은 틀린 시도로 세지 않는다.
- 키 파일을 못 읽는 상태는 `state`가 `{ configured: true, locked: true }`로 답하고, 화면은 서버에서 고쳐야 한다고 말한다.
- 키 파일은 쓴 뒤 `fsync` 하고 권한을 다시 600 으로 맞춘다.
- 화면: 잘못된 칸으로 커서를 옮기고, 서버 답은 메시지 줄로 초점을 옮긴다. 단추는 `disabled` 대신 `aria-disabled`. 설정 도중 다른 곳에서 키가 정해지면 "바꾸기" 화면으로 바뀐다.
- 고치지 않고 남긴 것: 틀린 키 하나마다 scrypt 가 잠깐 서버를 붙잡는다(주소 하나당 1시간 10번으로 묶여 있다). 틀린 시도를 세는 IPv6 묶음이 주소 표기에 따라 달라질 수 있다(이전부터 있던 것). `aaaaaaaaaaaa` 같은 약한 키도 규칙은 통과한다.
