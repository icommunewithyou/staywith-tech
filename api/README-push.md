# 푸시 알림 운영 메모

서버가 이용자에게 먼저 말을 걸 수 있는 유일한 통로는 **웹 푸시**입니다(전화번호·이메일을 받지 않으므로 알림톡·메일은 불가).
이용자가 사이트의 「📍 내 장소·알림」에서 "위험 알림 켜기"를 누르면 브라우저가 구독을 만들고, 서버는 아래만 저장합니다.

- 푸시 주소(endpoint)와 브라우저가 만든 키 2개
- 등록한 장소의 **동네 이름만**(시·도 / 시·군·구). 좌표·주소·이름 없음
- 동의한 주제: `risk`(내 장소 위험 변화, 기본) / `news`(참여·혜택 소식, 선택)
- 점수 토큰(있으면), 언어

파일: `/root/staywith_site/api_data/push.json`, VAPID 키: `/root/staywith_site/api_data/vapid.json` (지우면 모든 구독이 무효가 되니 백업).

## 엔드포인트

| 메서드 | 경로 | 누가 | 내용 |
|---|---|---|---|
| GET | `/api/push/key` | 브라우저 | VAPID 공개키 |
| POST | `/api/push/subscribe` | 브라우저 | 구독 저장·갱신 `{sub, token, places:[{role,sido,sgg}], topics:{risk,news}, lang}` |
| POST | `/api/push/unsubscribe` | 브라우저 | `{endpoint}` 삭제 |
| POST | `/api/push/test` | 브라우저 | 본인 구독으로 테스트 알림 1건 |
| POST | `/api/push/broadcast` | 운영자 | 주제·지역으로 골라 발송 (아래) |
| GET | `/api/push/stats` | 운영자 | 구독 수, 주제별 수, 시·도별 장소 수 |

운영자 호출은 헤더 `X-Admin-Key`가 VPS의 `/root/staywith_site/.env` 안 `PUSH_ADMIN_KEY`와 같아야 합니다.

## 발송 예시 (VPS에서)

강원도에 장소를 둔 이용자에게 위험 알림:

```bash
source /root/staywith_site/.env
curl -s https://staywith.tech/api/push/broadcast -H "Content-Type: application/json" -H "X-Admin-Key: $PUSH_ADMIN_KEY" \
  -d '{"topic":"risk","sido":"강원특별자치도","title":"강원 지역 호우 특보","body":"집이나 직장으로 등록한 강원 지역에 오늘 밤 호우 특보가 있어요. 재해·환경 위험이 올라갑니다.","url":"/ko/#today"}'
```

`sgg`를 추가하면 시·군·구까지 좁힙니다. `sido`를 빼면 해당 주제를 켠 전원에게 갑니다.

참여·혜택 소식(동의한 사람에게만):

```bash
curl -s https://staywith.tech/api/push/broadcast -H "Content-Type: application/json" -H "X-Admin-Key: $PUSH_ADMIN_KEY" \
  -d '{"topic":"news","title":"내 점수로 보험료 비교 참여","body":"제휴사 이벤트에 참여하면 …","url":"/ko/#feed"}'
```

응답: `{"matched":n,"sent":n,"failed":n,"removed":n}`. `removed`는 브라우저에서 이미 해지된 구독을 지운 수.

## 한계와 다음 단계

- 앱을 닫아 둔 폰의 **실시간 위치는 웹에서 알 수 없습니다.** 그래서 알림은 이용자가 등록한 장소(집·직장) 기준으로 서버가 보내고, 실제 위치 비교는 앱을 열었을 때 기기에서 합니다.
- 아이폰은 홈 화면에 추가한 뒤에만 푸시가 됩니다(iOS 16.4+). 안드로이드 크롬은 사이트 상태에서도 됩니다.
- 지역 위험 변화의 자동 감지(기상특보·재난문자 API 연동)는 아직 없습니다. 지금은 위 `broadcast`를 운영자가 호출하거나, 나중에 크론 스크립트가 같은 엔드포인트를 부르면 됩니다.
- 지역 위험은 현재 5단계 유형(서울 / 수도권 / 광역시·특례시 / 도의 시 / 군)으로만 다릅니다. 시·군·구별 통계표를 엔진에 넣으면 같은 화면이 그대로 더 정밀해집니다.

## 기상특보 자동 알림 (api/wrn.js)

- 10분마다 기상청 `WthrWrnInfoService/getPwnStatus`로 발효 중인 특보를 읽어 **경보만** 골라요(주의보·풍랑 등 바다 구역 제외).
- 경보 구역이 이용자가 등록한 집·직장(시·도/시·군·구)과 겹치고, `risk` 주제를 켠 사람에게만 보내요.
- 같은 경보는 한 사람에게 한 번만, **한 사람당 하루(KST) 최대 2건**. 기록은 `api_data/wrn-state.json`(구독 id → 날짜·건수·보낸 경보 키).
- 키: VPS `.env`의 `DATA_GO_KR_KEY`(공공데이터포털 일반 인증키) → compose env. 없으면 꺼져 있어요.
- 특보구역 → 시·군·구 매핑은 `wrn.js`의 `ZONES`(서울 4권역, 강원 산지·동해안, 경북 동해안, 제주, 서해5도 등). 표에 없는 권역 이름은 그 시·도 전체로 보고 알림에 "일부"를 붙여요.

운영자 확인(헤더 `X-Admin-Key`):

```bash
curl -s -H "X-Admin-Key: $PUSH_ADMIN_KEY" http://localhost:3000/api/push/wrn          # 마지막 조회·발효 중 경보·보낸 수
curl -s -H "X-Admin-Key: $PUSH_ADMIN_KEY" -H 'Content-Type: application/json' \
  -d '{"text":"o 호우경보 : 서울, 경기도(가평, 양평)"}' http://localhost:3000/api/push/wrn-dry   # 발송 없이 누가 받을지만
```
