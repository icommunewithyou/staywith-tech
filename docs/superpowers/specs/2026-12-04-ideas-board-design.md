# 제안마당 (Pass it on) 설계 — 2026-12-04

승인: 사용자가 대화에서 설계안과 "관리 화면" 승인 방식을 선택함.

## 왜
방문자가 자기 위험을 실제로 줄여 준 방법을 남기고, 다른 방문자가 그것을 읽어 쓸 수 있게 한다.
포인트나 대가는 없다. 그 사실을 문장으로 말하지 않고, 화면의 생김새와 문구로 전한다.

## 목표
- 가입 없이 한 가지 방법을 남길 수 있다(영역 1개 + 10~280자). 가입한 사람은 원하면 답장을 받을 수 있다.
- 운영자가 승인한 글만 다른 사람에게 보인다.
- 글쓴이가 답장을 요청하지 않는 한, 글쓴이를 알 수 있는 정보는 저장하지 않는다.

## 하지 않는 것
- 이름·별명, 좋아요, 순위, 조회수, 배지, 댓글, 인기순 정렬. (보상받을 대상이 화면에 없도록)
- "보상 없음", "포인트 없음" 같은 직접 표현.
- 한국어 사이트 화면. (서버 코드는 공용이지만 화면은 영어 사이트에만)

## 실패로 보는 경우
- 승인 전 글이 공개 응답에 섞여 나온다.
- 글에 든 링크·연락처가 그대로 게시된다.
- IP나 글쓴이 식별값이 파일에 남는다.

## 검토한 방법
1. 승인 후 공개 게시판 — 선택. 취지(서로 돕기)와 안전을 함께 만족.
2. 운영자만 보는 제안함 — "마당"이 아니어서 제외.
3. 승인 없는 공개 게시판 — 광고·악성 글, 법적 부담으로 제외.
승인 방식: 관리 화면(사용자 선택). 이메일 링크 방식은 채택하지 않음.

## 동작
- 영역: M1 Health, M2 Accidents, M3 Driving, M4 Money, M5 Home, M6 Crime, M7 Disaster, M8 Mind, M9 Legal.
- 글: 앞뒤 공백 제거, 연속 공백은 한 칸으로. 10~280자. 다음이 있으면 거절: 링크(`http`, `www.`, 도메인 모양), 이메일 주소, 7자리 이상 숫자열(전화번호), 제어 문자, `<` `>`.
- 한 주소에서 24시간에 3건(메모리에서만 셈, 파일에 쓰지 않음). 대기 글은 200건까지, 넘으면 받지 않음.
- 저장(`DATA_DIR/suggest.json`): id(무작위), area, text, day(YYYY-MM-DD), status(pending/approved). 거절·삭제는 지움.
- 공개 응답: 승인된 글 최신 50건의 area, text, month(YYYY-MM)만. id와 날짜(일)는 내보내지 않음.

## 구분값 (2026-12-04 추가, 사용자 요청)
- 글마다 구분값 `kind`: `risk`(위험을 줄인 방법, 영역 필수), `site`(사이트의 형식·동작), `other`(그 밖). 입력 칸 안의 콤보박스로 고른다.
- `site`와 `other`는 영역을 받지 않는다(빈 값으로 저장). 구분값 없이 온 요청과 예전 저장분은 `risk`로 본다.
- 공개 목록의 머리줄: `risk`는 영역 이름, `site`는 "About the site", `other`는 "Other".

## 제안자에게 연락 (2026-12-04 추가, 사용자 요청)
- 사용자 결정: 익명 ID가 아니라 가입할 때 만든 아이디(계정)를 제안에 연결한다. 나중에 이용자 간 대화·기업 알림에도 같은 아이디를 쓸 계획.
- 가입한 방문자에게만 "Let ROR Labs write back to me here, as <ID>" 표시가 보인다(기본 꺼짐). 켜고 보내면 서버가 계정 토큰을 확인한 뒤 계정 조회 키(HMAC)를 글에 저장한다. 평문 아이디는 저장하지 않는다. 방문자가 보낸 값을 그대로 연결에 쓰지 않는다.
- 운영자: 관리 화면에서 보낸 사람 아이디를 보고 메시지(500자 이내)를 쓴다. 상대가 알림을 켜 두었으면 브라우저 알림이 간다. 대화는 글마다 20개까지.
- 제안자: 가입한 브라우저로 사이트에 오면 제안마당에 대화가 보이고 답할 수 있다(하루 10번). 우리가 먼저 쓴 대화만 보인다.
- 계정 삭제(전부 삭제) 시 연결·알림 주소·메시지를 지우고 글 본문만 남긴다. 공개 목록에는 아이디가 절대 나가지 않는다.
- 주소: `POST /api/suggest/inbox`, `POST /api/suggest/answer`(계정 필요), `POST /api/suggest/message`(관리자 키).

## API
- `POST /api/suggest` `{area, text}` → 200 `{ok:true}` / 400 `{error:'area'|'text'|'length'|'contact'}` / 429 `{error:'rate'|'full'}`. 사이트 출처 요청만 받음.
- `GET /api/suggest` → `{items:[{area,text,month}]}`.
- `GET /api/suggest/admin` (X-Admin-Key) → `{pending:[{id,area,text,day}], approved:[…]}`.
- `POST /api/suggest/decide` (X-Admin-Key) `{id, action:'approve'|'reject'|'remove'}` → `{ok:true}` / 404.
- 관리자 키가 틀린 요청은 한 주소에서 1시간에 10번까지, 넘으면 429.

## 화면 (영어)
- 첫 화면 `#ideas` 구역, 하단 메뉴에 "Ideas".
- 제목 "Pass it on". 안내 "What's one thing that made you or your household safer? Leave it here for the next person."
- 입력 아래 "Please leave out names, addresses and medical details. We read each one before it appears."
- 보낸 뒤 "Thank you. If it helps someone else, that's the whole point."
- 목록: "Driving · Nov 2026" + 본문. 글이 없으면 "Nothing here yet. Yours could be the first."
- 관리 화면 `/ideas-admin.html`: 검색 제외, 키는 입력칸에만(저장하지 않음), 대기·게시 목록과 Approve / Reject / Remove.
- 모든 글은 `textContent`로 넣는다.

## 약관·개인정보처리방침
- 개인정보처리방침 3절 표에 한 줄, 6절에 한 줄. 약관 5절(금지)에 한 줄, 6절에 게시·편집·삭제 권한 한 문단.
- 원문(`tools/legal`)과 게시본(`site`) 양쪽에 같은 문장을 넣는다(연락처 주소는 저장소에 없으므로 다시 빌드하지 않는다).

## 만드는 사람에게 맡기는 것
- 화면 세부 모양(기존 구역의 스타일을 따름), 파일 내부 구조.
