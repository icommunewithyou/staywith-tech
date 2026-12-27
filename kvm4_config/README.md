# KVM4 설정 사본 (staywith.tech 전용)

2026-11-29 기준. rorlabs.ai(한국어)는 KVM2(187.52.118.77, Traefik)로 되돌렸고, KVM4는 staywith.tech(영어)만 운영한다.

**서버 위치 이전 (2026-11-29)**: KVM4를 말레이시아(구 IP 187.127.119.188)에서 **미국 보스턴(Boston 2), 새 IP 2.25.243.236**으로 옮겼다. Hostinger는 위치를 제자리에서 바꾸지 못해 재설치로 진행했고, 백업을 복원한 뒤 staywith.tech DNS `@` A를 새 IP로 바꿨다. 미국 서부(피닉스)는 KVM에서 선택할 수 없다(OpenVZ). 위치 변경은 마지막 변경일로부터 30일 뒤(2026-12-29 이후)에 다시 가능하다. 이전 직전 전체 백업: KVM2 `/root/kvm4_backup_20261129/`.

- 서버 경로: /root/ror_sites/ (docker-compose.yml, Caddyfile, nginx.conf, .env, site_en, api, data_en)
- 이 폴더의 docker-compose.yml, Caddyfile은 서버 현재 설정과 같다.
- Caddyfile.cutover는 11-27 이전 작업용 파일이라 더 이상 쓰지 않는다 (삭제해도 된다).
- setup.py는 이전 이력용이다.
- 자세한 내용은 저장소 `배포/kvm4/README.md` 참고 (보스턴 이전 내용은 PR #4 병합 후 반영).
- 서버 백업: /root/backup/ (KVM2 사이트 백업, 한국어 데이터 최종본, 배포 스크립트)

## 배포 기록 (2026-11-29, 스물두 번째) — 직업·나이·가구 조정 일부를 미국 통계로, 엔진 2.9.0
- 올린 파일: `api/engine.js`, `api/model.js`, `api/us/calib-data.js`, `site_en/index.html`(자산 버전 20261129n), `site_en/assets/` 의 ror-core·ror-risk `.js`
- 미국 점수에 새 단계 네 가지: 직업별 실업률(BLS, 돈), 직업별 일터 부상률(BLS, 사고), 나이대별 의료비 본인부담(CMS, 건강), 혼자 사는지 여부와 우울감(NCHS, 마음). 주거, 나이→사고, 직업→교통·마음, 가구→돈은 아직 직접 정한 값
- `ror_api_en` 재시작. 배포 전 임시 컨테이너에서 예전 엔진과 비교: 한국 계산 결과 동일. 실제 사이트 시험 입력 486점 → 507점
- 자세한 출처와 방식: `docs/US-data-sources-and-API-spec.md` N절
- 되돌리기: `/root/backup/staywith-pre-person-20261129.tgz` 를 `/root/ror_sites` 에서 풀고 `docker restart ror_api_en`

## 배포 기록 (2026-11-29, 스물한 번째) — 영문 사이트에는 미국 계산표만 보냄, 엔진 2.8.1
- 올린 파일: `api/engine.js`, `api/model.js`, `site_en/index.html`(자산 버전 20261129m), `site_en/assets/ror-core.js`
- 서버의 `api/server.js` 는 올리지 않고 114번째 줄만 서버에서 고침: `MODEL.payload()` → `MODEL.payload(MODEL.setFor(url.searchParams.get('set')))`
- 화면이 `/api/model?set=us` 로 요청할 때만 미국 표 하나를 보냄(약 84KB → 2.6KB). 요청하지 않는 예전 화면 파일과 한국어 쪽은 전체 표를 그대로 받음. 미국 표가 불완전하면 전체 표를 보냄
- `ror_api_en` 재시작. 배포 전 임시 컨테이너에서 예전 엔진과 비교: 한국·미국 계산 결과 동일. 실제 사이트 시험 입력 486점(변화 없음)
- 되돌리기: `/root/backup/staywith-pre-usonly-20261129.tgz` 를 `/root/ror_sites` 에서 풀고 `docker restart ror_api_en`

## 배포 기록 (2026-11-29, 스무 번째) — 이용약관의 "한국 통계" 문장 수정, 시행일 11월 29일
- 올린 파일: `site_en/terms.html` 하나. 원문은 `tools/legal/terms.html`, 시행일은 `tools/build-legal.js` 의 약관 항목(`effective`)에만 지정. 개인정보처리방침은 그대로(시행일 11월 28일)
- 내용: "some reference tables come from South Korean statistics" → "some adjustments are values we set ourselves rather than statistics"
- 확인: 공개 주소 해시 일치, 새 문장과 "Effective November 29, 2026" 표시, "South Korean" 없음
- 되돌리기: `/root/backup/staywith-pre-terms-20261129.tgz` 를 `/root/ror_sites` 에서 풀기

## 배포 기록 (2026-11-29, 열아홉 번째) — 첫 화면 안내: 수작업 값을 "한국 통계"가 아니라 "우리가 정한 값"으로
- 올린 파일: `site_en/index.html`(자산 버전 `20261129k`). 점수 계산 변화 없음, API 재시작 없음
- 내용: 성별·직업·가구·건강 상태·주거·소득·저축·나이(건강·사고) 조정은 통계가 아닌 수작업 값(점수엔진 설명서 v2.1.0 11.1절). 첫 화면 세 문장을 "Set by us, not yet from statistics" 취지로 수정. 첫 화면에 "South Korean" 표현 없음
- 확인: 공개 주소 해시 일치, 실제 사이트에 새 문장 세 곳 표시
- 남은 일: 이용약관의 "some reference tables come from South Korean statistics" 한 문장(법적 문서라 보류). 서버가 한국 계산표 7개를 영문 브라우저에도 보냄
- 되돌리기: `/root/backup/staywith-pre-handset-20261129.tgz` 를 `/root/ror_sites` 에서 풀기

## 배포 기록 (2026-11-29, 열여덟 번째) — 미국 투자 손실률을 미국 자료로, 엔진 2.8.0
- 올린 파일: `api/engine.js`, `api/model.js`(화면에 보내지 않을 항목 `meta.invest.sources` 추가), `api/us/calib-data.js`, `site_en/assets/` 의 ror-core·ror-risk `.js`, `site_en/index.html`(자산 버전 `20261129j`). `ror_api_en` 재시작
- 내용: 미국 점수의 투자 단계가 주식 2.8%(NYU Stern Damodaran, S&P 500 배당 포함 2005–2025), 코인 18.1%(Coinbase 비트코인, FRED CBBTCUSD 2017–2025), 선물·옵션 11.5%(가정: 주가 낙폭 × 10), 예금 0 을 사용. 미국 표가 없거나 깨지면 한국 표로 계산. 한국 점수는 그대로
- 확인: 일회용 컨테이너 시험(한국 같은 입력 402점으로 동일, 미국 시험 입력 423 → 444점), 서버·공개 주소 해시 일치, 실제 사이트 2단계에 예금 2만·투자 3만·옵션/코인 1만3천 달러 → 예상 손실 2,764달러, 돈 영역 출처에 NYU Stern·Coinbase 표시, 엔진 2.8.0
- 남은 일: 직업·가구·주거·나이(건강·사고) 조정표의 출처 확인. 서버가 한국 계산표 7개를 영문 브라우저에도 보냄
- 되돌리기: `/root/backup/staywith-pre-usinvest-20261129.tgz` 를 `/root/ror_sites` 에서 풀고 `docker restart ror_api_en`

## 배포 기록 (2026-11-29, 열일곱 번째) — 한국 사이트 링크 두 개 차단, 첫 화면 안내 문구 정리
- 올린 파일: `site_en/assets/ror-files.js`, `site_en/index.html`(자산 버전 `20261129i`). 점수 계산 변화 없음, API 재시작 없음
- 내용: 영문 "Import with my login" 화면이 한국 기관 링크표를 쓰지 않음("Insurance aggregator"·"Vehicle history" 가 한국 사이트로 열리던 문제). 첫 화면 "Where the numbers come from" 과 개인정보 약속 구역 문구를 현재 상태로 수정(FBI 범죄·나이별 미국 자료 추가, "Still South Korean" 은 투자 손실률과 직업·가구·주거·나이(건강·사고) 표)
- 확인: 공개 주소의 두 파일 해시 일치, 실제 사이트에 새 문구 표시·옛 문구 없음. 링크 화면은 계정이 필요해 직접 눌러 보지 않음
- 남은 일: 미국 점수의 투자 손실률이 한국 수치(코스피·업비트·금융감독원). 서버가 한국 계산표 7개를 영문 브라우저에도 보냄
- 되돌리기: `/root/backup/staywith-pre-krlinks-20261129.tgz` 를 `/root/ror_sites` 에서 풀기

## 배포 기록 (2026-11-29, 열여섯 번째) — 재난 영역 설명에 한 줄 추가
- 올린 파일: `site_en/assets/ror-risk.js`, `site_en/index.html`(자산 버전 `20261129h`). 점수 계산 변화 없음, API 재시작 없음
- 내용: "Natural-disaster losses" 설명 끝에 "Rare but costly events, such as a major earthquake or hurricane, are counted as a yearly average." 추가
- 배경: 킹(WA) 1.609배, 마이애미-데이드(FL) 0.688배는 FEMA NRI 2025년 12월판 그대로. 킹은 지진 건물 예상 손실 7.4억 달러, 마이애미는 허리케인 2.9억·내륙 홍수 2.7억 달러
- 확인: 공개 주소의 두 파일 해시 일치, 실제 사이트 재난 영역 상세 화면에 새 문장 표시
- 되돌리기: `/root/backup/staywith-pre-hazardnote-20261129.tgz` 를 `/root/ror_sites` 에서 풀기

## 배포 기록 (2026-11-29, 열다섯 번째) — "Places & alerts" 패널을 미국용으로, 한국 건물 확인 기능 제거
- 올린 파일: `site_en/assets/ror-places.js`, `site_en/assets/ror-onboard.js`, `site_en/index.html`(자산 버전 `20261129g`). 점수 계산 변화 없음, API 재시작 없음
- 서버에서 지운 파일: `site_en/assets/` 의 `building-data.js`, `ror-building.js`. 이 PC에서는 `_unused/kr-reference/` 에 보관
- 내용: 미국 화면은 집(8개 질문의 ZIP 카운티)·직장(ZIP 입력)·비교·현재 위치·알림·저장만 표시. 한국 시·도 선택, 지역 학습, 휴대폰↔PC 연결, 건물 확인은 미국 화면에서 숨김. 저장되는 것은 카운티 코드·주·이름
- 확인: 공개 주소의 세 파일 해시 일치, 건물 파일 두 주소는 404, 실제 사이트에서 ZIP 98101 → 집 "King, WA", 직장 33101 → "Miami-Dade, FL" 와 비교표 표시, 한글·선택 상자 없음, 불러오기 실패 없음
- 확인 못 한 것: "Check my location now" 버튼(브라우저 위치 권한 필요)
- 되돌리기: `/root/backup/staywith-pre-places-20261129.tgz` 를 `/root/ror_sites` 에서 풀기(지운 두 파일 포함)

## 배포 기록 (2026-11-29, 열네 번째) — 영문 사이트에서 한국 자료 파일 세 개 제거
- 올린 파일: `site_en/index.html`(세 파일을 불러오는 줄 삭제, 자산 버전 `20261129e`)
- 서버에서 지운 파일: `site_en/assets/` 의 `hotspot-data.js`, `npay-data.js`, `facts-data.js`. 이 PC에서는 `_unused/kr-reference/` 로 옮겨 보관(`npay-data.js` 는 한국 사이트 원본과 내용이 다름)
- 확인: 공개 주소의 index.html 해시 일치, 세 파일 주소는 404, 실제 사이트가 불러오기 실패 없이 뜨고 상세 화면 정상
- 참고: 예전 페이지를 보관 중인 브라우저는 잠시 세 파일을 요청해 404 를 받지만 화면 동작에는 영향 없음
- 되돌리기: `/root/backup/staywith-pre-krfiles-20261129.tgz` 를 `/root/ror_sites` 에서 풀기(지운 세 파일 포함)

## 배포 기록 (2026-11-29, 열세 번째) — 영문 사이트의 나머지 한국 참고 패널 제거
- 올린 파일: `site_en/assets/ror-risk.js`, `site_en/index.html`(자산 버전 `20261129d`). 점수 계산 변화 없음, API 재시작 없음
- 내용: 미국 점수 화면에서 건강(비급여 진료비)·돈(도산)·재난(풍수해 보험금)·법률(민사 사건) 한국 참고 패널과 그 출처 제거. 아홉 영역 모두 미국 기관 출처만 표시
- 확인: 공개 주소의 파일 해시 일치, 실제 사이트에서 아홉 영역 상세 화면에 "Korea"·원화·한글 없음
- 남은 일: 영문 페이지가 화면에 쓰지 않는 한국 자료 파일 세 개(`hotspot-data.js`, `npay-data.js`, `facts-data.js`)를 여전히 내려받음
- 되돌리기: `/root/backup/staywith-pre-krpanel2-20261129.tgz` 를 `/root/ror_sites` 에서 풀기

## 배포 기록 (2026-11-29, 열두 번째) — 영문 운전 영역의 한국 참고 항목 정리
- 올린 파일: `site_en/assets/ror-risk.js`, `site_en/index.html`(자산 버전 `20261129c`). 점수 계산 변화 없음, API 재시작 없음
- 내용: 미국 점수 화면의 운전 영역에서 한국 교통사고 비용 패널과 한국 기관 출처(국토교통부·기상청) 제거. 환율 안내 문구는 한국 기관이 출처에 있는 화면에만 표시
- 확인: 공개 주소의 파일 해시 일치, 실제 사이트 샘플 화면에서 운전·범죄 영역에 한국 항목 없음(질문에 답한 상태는 같은 파일로 미리보기에서 확인)
- 남은 일: 건강·돈·재난·법률 영역의 한국 참고 패널("South Korea" 표기)은 그대로
- 되돌리기: `/root/backup/staywith-pre-krpanel-20261129.tgz` 를 `/root/ror_sites` 에서 풀기

## 배포 기록 (2026-11-29, 열한 번째) — 미국 나이 조정을 미국 자료·생애주기 6단계로, 엔진 2.7.0
- 올린 파일: `api/engine.js`, `api/model.js`(화면에 보내지 않을 출처 문구 두 항목 추가), `api/us/calib-data.js`, `site_en/index.html`(자산 버전 `20261129b`), `site_en/assets/` 의 ror-core·ror-risk `.js`. `ror_api_en` 재시작
- 내용: 미국 점수의 사기(`usFraudAge`, FTC 2024 + Census 2024)·교통사고(`usRoadAge`, NHTSA 2023) 나이 조정. 단계 18–24 · 25–34 · 35–54 · 55–64 · 65–74 · 75+. 한국 나이 통계는 한국 점수에만 사용
- 확인: 일회용 컨테이너 시험(한국 같은 입력 513점으로 동일), 서버 파일 해시 일치, 실제 사이트에서 40세·ZIP 98101 → `usRoadAge −10.2`, `usFraudAge +0.1`, 엔진 2.7.0 표시
- 남은 일: 영문 사이트 운전 영역 상세 화면에 한국 참고 패널·한국 기관 출처·환율 문구가 그대로 나옴(점수와 무관)
- 되돌리기: `/root/backup/staywith-pre-age-20261129.tgz` 를 `/root/ror_sites` 에서 풀고 `docker restart ror_api_en`

## 배포 기록 (2026-11-29, 열 번째) — 영문 사이트의 한국어 연령대 표시 수정
- 올린 파일: `site_en/assets/ror-risk.js`(사기 항목 연령대를 영어로: "40대" → "age 40–49"), `site_en/index.html`(자산 버전 `20261129a` 로만 변경). 점수 계산 변화 없음, API 재시작 없음
- 확인: 공개 주소의 두 파일 해시 일치, 실제 사이트에서 "Phone scams · age 40–49" 표시, 화면에 한글 없음
- 남은 일: 미국 점수에 한국 연령 통계 두 가지(전화 사기 +1.1, 교통사고 −12.8, 40세 기준)가 쓰임. 출처에는 표시되지만 근거가 약한 가정
- 되돌리기: `/root/backup/staywith-pre-band-20261129.tgz` 를 `/root/ror_sites` 에서 풀기

## 배포 기록 (2026-11-29, 아홉 번째) — 카운티 재산범죄 조정(FBI 2024) 켜짐
- 올린 파일: `site_en/assets/us/regions.json` 하나 (sha256 `02d30bff…`, 296,598바이트). 엔진·화면 코드는 여덟 번째 배포 그대로, API 재시작 없음
- 내용: 카운티 2,201곳·47개 주의 재산범죄 비율(전국 10만 명당 1,837건 대비). 값이 없는 카운티는 주 값, 주 값도 없으면(FL·LA·MS·WV) 조정 없음
- 자료 규칙: 12개월 모두 보고한 기관만 합산, 기관이 카운티 인구의 80% 이상을 덮을 때만 채택. 보고 안 한 달이 0으로 나오는 문제로 기관 421곳 제외(연간 10만 명당 90건 미만 기준은 자체 판단값)
- 확인: 공개 주소의 파일 해시 일치, 실제 사이트에서 ZIP 98101(킹 카운티, 1.968배) → 범죄 영역 `usCrime −64.6`
- 참고: 브라우저가 regions.json 을 1시간 보관하므로 기존 방문자는 최대 1시간 뒤 반영
- 되돌리기: `/root/backup/staywith-pre-crime-20261129.tgz` 를 `/root/ror_sites` 에서 풀기

## 배포 기록 (2026-11-28, 여덟 번째) — 최신 실업률(BLS), 성인 인구(Census), 주별 물가 보정(BEA), 엔진 2.6.0
- 올린 파일: `site_en/index.html`, `privacy.html`, `terms.html`(버전 표기만), `site_en/assets/` 의 ror-onboard·ror-risk·ror-core `.js`, `site_en/assets/us/regions.json`, `api/engine.js`, `api/us/calib-data.js`
- `ror_api_en` 재시작. 한국 계산 결과는 동일(같은 입력 527점)
- API 키는 이 PC의 `.env` 에만 있고 서버에는 올리지 않음 (표는 이 PC에서 만들어 결과 파일만 올림)
- 범죄 조정(`usCrime`)은 엔진에 들어 있지만 자료가 없어 꺼져 있음. FBI 자료를 다 받은 뒤 `regions.json` 을 다시 올리면 켜짐
- 되돌리기: `/root/backup/staywith-pre-keys-20261128.tgz` 를 `/root/ror_sites` 에서 풀고 `docker restart ror_api_en`

### 23번째 배포 (2026-11-29) — 남은 수작업 값 다섯 가지를 미국 통계로 (엔진 2.10.0, 버전 o)
- 올린 파일 6개: `api/engine.js`, `api/us/calib-data.js`, `site_en/index.html`, `site_en/assets/ror-core.js`, `ror-risk.js`, `ror-onboard.js`. `docker restart ror_api_en`.
- 백업: `/root/backup/staywith-pre-round2-20261129.tgz` (600).
- 올리기 전: 서버 7개 파일이 22번째 배포본과 같음을 해시로 확인, `ror-onboard.js` 는 서버 사본과 한 줄(건강 보기)만 다름을 확인. 컨테이너 시험(node:20-alpine, 네트워크 없음): 한국 225건 동일, `/api/model?set=us` 200(3,742바이트, 한글 없음), `/api/model` 200, health 200.
- 올린 뒤: 해시 6개 일치, 로그 `engine 2.10.0`. 실제 사이트 확인: 버전 20261129o, 건강 보기 Excellent/Very good/Good/Fair/Poor, 새 단계 usOccRoad·usOccMind·usHouseJobs·usSelfHealth 와 출처(NIOSH 등) 영어 표시, 예시 총점 499.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-round2-20261129.tgz && docker restart ror_api_en`.
- 근거: `docs/US-data-sources-and-API-spec.md` O절.

### 24번째 배포 (2026-11-29) — 건강 질문 다시 묻기 (버전 p)
- 영어 건강 보기가 바뀌기 전에 답을 저장한 방문자에게 그 질문 하나만 다시 묻는다. 저장된 답의 `hs: 2` 가 새 보기로 답했다는 표시(`ror-onboard.js` 의 `HEALTH_SCALE`, `healthStale`, `askHealthAgain`).
- 올린 파일 2개: `site_en/index.html`(버전 표기), `site_en/assets/ror-onboard.js`. API 재시작 없음.
- 백업: `/root/backup/staywith-pre-reask-20261129.tgz` (600). 되돌리기: `cd /root/ror_sites && tar xzf` 그 파일.
- 올리기 전 서버 2개 파일이 23번째 배포본과 같음을 확인, 올린 뒤 해시 일치. 실제 사이트 확인: 옛 답(표시 없음)을 넣고 열면 "One question to answer again" 창이 뜨고, 답하면 점수가 다시 계산되며 다시 묻지 않음.
- 브라우저에서 눌러 보지 못한 것: 암호로 잠근 데이터의 잠금 해제 뒤 경로(코드 검토로만 확인).
- (추가 확인, 같은 날) 암호로 잠근 데이터 경로를 미리보기(배포한 것과 같은 파일)에서 직접 확인: 잠금 해제 → ID 만들기 창이 열려 있는 동안은 끼어들지 않음 → 그 창을 닫으면 다시 묻기 → 답하면 금고가 새로 암호화되어 저장(따로 복호화해 `health`·`hs: 2` 확인, 평문 사본 없음) → 다시 열고 잠금을 풀어도 다시 묻지 않음.

### 25번째 배포 (2026-11-29) — 나이·성별에 따른 사고 값을 CDC 통계로 (엔진 2.11.0, 버전 q)
- 올린 파일 5개: `api/engine.js`, `api/us/calib-data.js`, `site_en/index.html`, `site_en/assets/ror-core.js`, `ror-risk.js`. `docker restart ror_api_en`.
- 백업: `/root/backup/staywith-pre-accage-20261129.tgz` (600). 되돌리기: `cd /root/ror_sites && tar xzf` 그 파일 `&& docker restart ror_api_en`.
- 올리기 전: 서버 7개 파일이 24번째 배포본과 같음을 확인. 컨테이너 시험: 한국 225건 동일, `/api/model?set=us` 200(4,010바이트, 한글 없음), `/api/model` 200, health 200.
- 올린 뒤: 해시 5개 일치, 로그 `engine 2.11.0`. 실제 사이트: 버전 20261129q, 사고 영역에 `usAccAge` 단계("Injury costs · men, midlife (age 35–54)")와 출처 "Centers for Disease Control and Prevention (WISQARS)" 표시, 예시 총점 503.
- CDC WISQARS 자료 이용 약관은 사이트 소유자가 직접 동의. 전국 합계만 사용. 근거: `docs/US-data-sources-and-API-spec.md` P절.

### 26번째 배포 (2026-11-29) — 엔진 2.12.0: 고용 상태별 마음, 성별 사기 피해
- 내용: 자영업·학생·전업주부·구직 중·은퇴의 마음 점수를 CDC BRFSS 2024(고용 상태별 우울증 진단·잦은 정신적 고통)로, 성별 → 범죄를 BJS 2017 금융사기 피해율(`usFraudSex`)로 교체. 공무원 마음·주거·비근로자 돈·소득/저축 곡선은 수작업 유지(사이트 문구에 명시).
- 올린 파일 5개: `api/engine.js`, `api/us/calib-data.js`, `site_en/index.html`, `site_en/assets/ror-core.js`, `ror-risk.js`. `docker restart ror_api_en`.
- 백업: `/root/backup/staywith-pre-round4-20261129.tgz` (600). 되돌리기: `cd /root/ror_sites && tar xzf` 그 파일 `&& docker restart ror_api_en`.
- 올리기 전: 서버 9개 파일이 25번째 배포본과 같음을 확인. 컨테이너 시험: 한국 225건 동일, `/api/model?set=us` 200(4,078바이트, 한글 없음), `/api/model` 200, health 200.
- 올린 뒤: 해시 5개 일치, 로그 `engine 2.12.0`. 실제 사이트: 버전 20261129r, 40세 여성·구직 중 예시에서 마음에 "Work · mental health… · Unemployed / job hunting"(CDC 출처), 범죄에 "Financial fraud · women"(Bureau of Justice Statistics) 표시, 예시 총점 491, 콘솔 오류 없음.
- 근거: `docs/US-data-sources-and-API-spec.md` Q절. 로컬 시험 100개 통과.

### 27번째 배포 (2026-11-29) — 화면 문구를 실제 동작에 맞춤, "전부 삭제" 보완
- 내용: 서버로 가는 것 안내(상위 위험 영역 3개·그룹 표시 포함), 알림은 대기질만, 암호 복구 때 답이 한 번 전송됨, 수작업 값 안내, 피드의 9개 영역 이름을 실제대로 고침. "전부 삭제"는 점수·계정 삭제가 서버에서 확인된 뒤에만 브라우저 자료를 지우고, 알림 구독·연결한 장소 목록·브라우저 파일 보관함도 지움(실패 시 아무것도 지우지 않고 안내).
- 올린 파일 5개: `site_en/index.html`, `site_en/privacy.html`, `site_en/assets/ror-onboard.js`, `ror-places.js`, `ror-account.js`. API 재시작 없음. 개인정보처리방침 원문은 `tools/legal/privacy.html`에도 같은 내용 반영(시행일 11월 29일).
- 백업: `/root/backup/staywith-pre-wording-20261129.tgz` (600). 되돌리기: `cd /root/ror_sites && tar xzf` 그 파일.
- 올리기 전: 서버 5개 파일을 내려받아 로컬과 비교, 의도한 줄만 다름을 확인. 올린 뒤: 해시 5개 일치.
- 실제 사이트: 버전 20261129t, 문구 변경 확인, 시험 점수 1건을 만들고 "전부 삭제" → 서버 기록 8→7건, 브라우저 자료 삭제, 콘솔 오류 없음. 계정·알림 구독 삭제는 실제 계정을 만들지 않아 실제 서버에서는 확인하지 않음(요청 형식은 코드 검토로 확인).
- 남은 것: 2단계의 "서버에서 계산" 문구는 꺼진 경로라 그대로 둠.

### 2단계(Stage 2) 미국 통계화 배포 (2026-12-04) — 엔진 3.1.0, 버전 20261204a
- 내용: 2단계의 규칙 8개(만성질환·건강보험 종류·고용 형태·실업급여·사고 이력·자동차보험·근속·신용점수)를 미국 공개 통계로 교체, 근거 없는 규칙은 미국 점수에서 제외. 자료 찾는 곳 링크, "What changed your number" 설명(출처 기관·연도), 실제 입력 수로 계산하는 자료 완성도. 한국어 계산은 변화 없음(1,620건 + 무작위 20,000건 동일).
- 올린 파일 8개: `api/engine.js`, `api/model.js`, `api/us/calib-data.js`, `site_en/index.html`, `site_en/assets/` 의 ror-core·ror-onboard·ror-risk·ror-files `.js`. `docker restart ror_api_en`.
- 백업: `/root/backup/staywith-pre-stage2-20261204.tgz` (600). 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-stage2-20261204.tgz && docker restart ror_api_en`.
- 올리기 전: 서버 파일 14개가 저장소 마지막 커밋(엔진 3.0.0, 버전 20261203e)과 같음을 해시로 확인(두 파일은 줄바꿈 문자만 다름). 컨테이너 시험(node:20-alpine, 네트워크 없음): `/api/model?set=us` 200(4,990바이트, 한글·주소 없음), `/api/model` 200, health 200, 엔진 3.1.0.
- 올린 뒤: 해시 8개 일치, 컨테이너 로그 `engine 3.1.0`. 실제 사이트: 1단계 8문항 → 2단계 안내(링크 5개) → 12개 항목 입력 → 결과와 변화 목록 10줄 표시, filled 12/12, 콘솔 오류 없음. 시험 자료는 브라우저에서 지움.
- 확인하지 못한 것: 영어 자료함(vault) 화면(가입·잠금 필요). 이 변경은 아직 커밋되지 않음(브랜치 `feat/risk-index-income-rank` 위 작업 사본).

### 제안마당 "Pass it on" 배포 (2026-12-04) — 버전 20261204d
- 내용: 방문자가 한 가지를 남기고(구분: 위험 줄이기 / 사이트 / 기타), 운영자가 승인한 것만 첫 화면 `#ideas`에 보임. 이름·좋아요·순위 없음. 가입한 사람이 "write back to me"를 켜면 계정이 글에 연결되어 운영자가 관리 화면에서 메시지를 보낼 수 있고(알림을 켠 사람에게는 브라우저 알림), 제안자는 사이트에서 읽고 답함.
- 관리 화면: `https://staywith.tech/ideas-admin.html` (검색 제외). 키는 서버의 `PUSH_ADMIN_KEY`를 직접 입력. 틀린 키는 한 주소에서 시간당 10번까지.
- 올린 파일 9개: 새 파일 `api/suggest.js`, `site_en/ideas-admin.html`, `site_en/assets/ror-suggest.js` / 고친 파일 `api/server.js`(연결 줄과 `/api/suggest*` 주소, 멈출 때 저장, 계정 삭제·알림 끄기 때 연결 정리), `api/account.js`(`keyFor`, `idOf`, 가입 기록에 `uid`), `site_en/index.html`, `site_en/privacy.html`, `site_en/terms.html`(시행일 12월 4일), `site_en/assets/ror-site.css`. `docker restart ror_api_en`.
- 저장 위치: `/root/ror_sites/data_en/suggest.json` (첫 글이 들어올 때 생김).
- 백업: `/root/backup/staywith-pre-ideas-20261204.tgz` (600, 고친 파일 6개). 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-ideas-20261204.tgz && rm api/suggest.js site_en/ideas-admin.html site_en/assets/ror-suggest.js && docker restart ror_api_en`.
- 올리기 전: 서버의 고칠 파일 6개가 저장소 마지막 커밋과 같음을 확인. 컨테이너 시험(네트워크 없음, 임시 키): 남기기 200 → 공개 0건 → 키 없는 관리 403 → 승인 → 공개 1건, 잘못된 계정 403, 기존 `/api/model`·health 200.
- 올린 뒤: 해시 9개 일치, 엔진 3.1.0. 실제 사이트: 구역·콤보박스 3종·메뉴 "Ideas" 표시, `/api/suggest` 200, 키 없는 관리 요청 403, 관리 화면 200, 방침 문구 반영, 콘솔 오류 없음.
- 확인하지 못한 것: 실제 사이트에서 글 남기기·승인·메시지·브라우저 알림(관리자 키와 실제 계정이 필요해 운영자가 직접 시험).
- 알려진 것: 개인정보처리방침의 서버 위치가 아직 "Malaysia"(보스턴으로 고쳐야 함). `tools/legal/` 원문은 게시본과 어긋나 있음.

### 방침의 서버 위치 수정 배포 (2026-12-04)
- 내용: `site_en/privacy.html`(호스팅 업체 설명, 국외 이전 문단)과 `site_en/health-data.html`의 서버 위치를 "Malaysia"에서 "the United States (Boston, Massachusetts)"로 고침. 국외 이전 문단에 "서버 관리는 한국에서 한다"를 적음. 건강정보 방침 시행일 12월 4일. 재시작 없음(정적 파일).
- 백업: `/root/backup/staywith-pre-location-20261204.tgz` (600). 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-location-20261204.tgz`.
- 올리기 전: 서버의 두 파일이 저장소 마지막 커밋과 같음을 확인. 올린 뒤: 해시 2개 일치, 두 주소 200, "Malaysia" 0건.
- `tools/legal/privacy.html` 원문에도 같은 문구를 맞춤(게시되지 않음).

### 가입 먼저 받기·등록 박스·마케팅 동의 배포 (2026-12-04) — 버전 20261204e
- 내용: 시작 버튼(Get your index / Start with 8 questions / Get a sharper number)을 누르면 가입하지 않은 사람에게 가입창이 먼저 뜸(건너뛰기 없음). 가입창은 아이디·비밀문구·체크란 2개(약관·방침 동의 필수, 기업 마케팅 알림 선택, 둘 다 기본 체크; 필수 해제 시 팝업). 찾기 질문 5개는 두 번째 접속부터 받음. 첫 화면 숫자 아래 등록 박스(`#signup`), 가입 뒤에는 마케팅 알림 스위치.
- 서버: 가입 때 `terms: true`가 없으면 거절(400 `terms`), 찾기 봉인 없이 가입 가능, 같은 토큰의 재등록은 성공 처리, 마케팅 동의와 날짜 저장. 새 주소 `PUT /api/account/marketing`, `POST /api/account/status`.
- 올린 파일 9개: `api/account.js`, `api/server.js`, `site_en/index.html`, `site_en/ideas-admin.html`(캐시 태그), `site_en/terms.html`, `site_en/privacy.html`, `site_en/assets/ror-account.js`, `ror-onboard.js`, `ror-site.css`. `docker restart ror_api_en`.
- 백업: `/root/backup/staywith-pre-signup-20261204.tgz` (600). 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-signup-20261204.tgz && docker restart ror_api_en`.
- 올리기 전: 서버 9개 파일이 저장소 마지막 커밋과 같음을 확인. 컨테이너 시험(네트워크 없음): 약관 없는 가입 400, 가입 200, 같은 토큰 재등록 200, 다른 토큰 409, 상태·마케팅 변경 200, 틀린 토큰 403, 삭제 200, health·model·suggest 200.
- 올린 뒤: 해시 9개 일치, 엔진 3.1.0. 실제 사이트: 등록 박스 표시, 시작 버튼 → 가입창, 체크란 2개 기본 체크, 필수 해제 팝업, 약관 없는 가입 요청 400, 약관·방침 문구 반영.
- 확인하지 못한 것: 실제 사이트에서 가입 완료와 두 번째 접속의 질문 5개(계정을 만들어야 해서 운영자가 직접 시험).
- 알려진 것: 기업 마케팅 알림을 실제로 보내는 기능은 아직 없음(동의와 날짜만 저장). 예전 화면을 캐시로 쓰는 브라우저의 가입은 새 화면을 받을 때까지 서버 등록이 거절됨(기기에는 저장되고 다음 접속 때 다시 시도).

## 2026-12-04 기업 제안·기업 문의 배포

- 내용: 운영자가 기업 제안을 등록(`/biz-admin.html`)하면 마케팅에 동의한 회원 첫 화면의 상자(`#offers`)에 표시. 대상 조건(전체 지수, 영역 지수, 성별, 연령, 연소득, 주)은 회원 기기에서만 판단. 조건 없는 제안은 브라우저 알림도 가능. 기업 문의 양식(`/business.html`)과 운영자 목록.
- 새 경로: `GET /api/offers`(공개 목록), `POST /api/offers/hit`, `POST /api/inquiry`, 운영자 키 필요: `GET /api/offers/admin`, `POST /api/offers/create`, `POST /api/offers/remove`, `POST /api/inquiry/remove`.
- 새 자료 파일: `data_en/offers.json`, `data_en/inquiry.json`.
- 올린 파일 15개: `api/account.js`, `api/server.js`, `api/suggest.js`, 새 `api/offers.js`, `api/inquiry.js`, `api/store.js`; `site_en/index.html`, `ideas-admin.html`(캐시 태그 20261204f), `privacy.html`, `terms.html`, 새 `business.html`, `biz-admin.html`; `site_en/assets/ror-account.js`, `ror-site.css`, 새 `ror-offers.js`. `docker restart ror_api_en`.
- 백업: `/root/backup/pre_offers_20261204.tgz` (600, 바뀐 기존 파일 9개). 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/pre_offers_20261204.tgz && docker restart ror_api_en` (새 파일 6개는 남아도 쓰이지 않음).
- 올리기 전: 서버의 기존 파일 10개(push.js 포함)가 저장소 마지막 커밋과 같음을 확인. 컨테이너 시험(네트워크 없음) 17항목 통과: 공개 목록, 키 없는 운영자 요청 403, 제안 등록, 조건 있는 제안에 알림 요청 400, 집계, 문의, 삭제, 가입·동의 수, 아이디어 게시판, 종료 시 저장.
- 올린 뒤: 해시 15개 일치, 엔진 3.1.0. 실제 사이트: `/business.html` 표시, `/api/offers` 200 빈 목록, 키 없는 `/api/offers/admin` 403, 첫 화면에 상자(숨김)와 "For businesses" 링크, 방침 문구 반영.
- 확인하지 못한 것: 실제 사이트에서 제안 등록, 알림 발송, 문의 제출(운영자 키와 계정이 필요해 운영자가 직접 시험).
- 알려진 것: 조건 있는 제안은 알림 없이 사이트에만 표시. 조건 있는 제안의 노출·클릭 수는 20 미만이면 가려짐. 집계는 2~30분 늦게 도착. 문의는 500건까지 보관.

## 2026-12-04 기업 제안 운영자 화면 한국어 추가

- 내용: `/biz-admin.html`에 `한국어` / `English` 전환 단추. 문구는 새 파일 `assets/biz-admin-text.js`에 두 언어로 두고, 고른 언어는 브라우저(`ror-admin-lang`)에 기억. 처음에는 브라우저 언어가 한국어면 한국어.
- 올린 파일 2개: `site_en/biz-admin.html`, 새 `site_en/assets/biz-admin-text.js`. 재시작 없음.
- 백업: `/root/backup/pre_bizadmin_ko_20261204.tgz` (600). 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/pre_bizadmin_ko_20261204.tgz`.
- 올리기 전: 서버의 `biz-admin.html`이 저장소 마지막 커밋과 같음을 확인. 올린 뒤: 해시 2개 일치, 실제 사이트에서 두 언어 전환 확인.
- 확인하지 못한 것: 실제 사이트에서 키를 넣은 뒤의 목록 화면(운영자 키 필요, 미리보기에서는 확인).

## 2026-12-04 100명 연습에서 나온 결함 수정 (서버 견고화 + 화면 손질)

- 내용: `docs/sim/01-시뮬레이션-결함-명세.md`의 S1~S12, C1~C10, D1~D7. 저장 방식 변경(깨진 파일은 `.bad-시각`으로 옮김, 임시 파일 → 바꿔치기, 가입·탈퇴는 즉시 저장), 열쇠 파일이 읽히지 않으면 시작 거부, 잘못된 주소·큰 요청 처리, 한도 조정(전체 분당 600, 계산표 분당 90), 비밀구절 찾기 비동기 + 주소당 제한, 잠긴 회원은 잠금 풀기 먼저, 폰 첫 화면 겹침 해소, 누르는 곳 44px.
- 올린 파일 17개: `api/` 7개(store, server, account, push, places, model, suggest), `site_en/assets/` 5개(ror-onboard.js, ror-account.js, ror-places.js, ror-offers.js, ror-site.css), `site_en/` 5개(sw.js, index.html, biz-admin.html, business.html, ideas-admin.html). `docker restart ror_api_en` 1회. 버전 꼬리표 `20261204g`, 서비스 워커 캐시 `staywith-v7`.
- 백업: `/root/backup/pre-harden-20261204-183946.tgz` (600, api 전체 + data_en 전체 + 바뀐 화면 파일). 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/pre-harden-20261204-183946.tgz && docker restart ror_api_en`.
- 올리기 전: 서버의 기존 파일 17개가 저장소 마지막 커밋과 같음을 확인. 재시작 정책 `unless-stopped` 확인. 서버 자료 사본으로 컨테이너 시험(네트워크 없음, `tools/sim/stage-check.js`): 기존 점수 유지, 열쇠 파일 그대로, 가입 후 강제 종료해도 가입 유지, 큰 요청 413.
- 올린 뒤: 해시 17개 일치, 엔진 3.1.0, 재시작 횟수 0, 로그에 오류 없음. 실제 사이트: health·model·offers·push key 200, ID 확인 정상, 큰 요청 413, 폰 크기에서 가입 상자와 지수 원이 겹치지 않음(51px 간격), 가로 넘침 0, 콘솔 오류 없음.
- 확인하지 못한 것: 실제 사이트에서의 가입·잠금 풀기 흐름(계정을 만들어야 해서 운영자가 직접 시험, 미리보기에서는 확인), 실제 알림·메일 발송, 아이폰 홈 화면 알림.
- 알려진 것: 못 잡은 오류가 나면 서버가 저장 후 스스로 끝나고 Docker가 다시 띄움. 결정이 필요한 항목(R1~R11)과 운영 보완은 `docs/sim/`의 두 명세 참고. 정기 백업은 아직 없음.

## 2026-12-04 자료 정기 백업 (서버 안)

- 내용: 매일 08:17 UTC(한국 17:17)에 `/root/bin/backup-data.sh`가 `data_en`, `data_ko`, `Caddyfile`, `docker-compose.yml`을 묶어 `/root/backup/daily/`에 저장. 원본은 저장소의 `kvm4_config/backup-data.sh`.
- 보관: 매일 것 14개, 일요일 것(`data-weekly-…`) 8개. 권한 600. 만든 뒤 다시 읽어 보고, 열쇠 파일 두 개가 들어 있는지 확인한 것만 남김.
- 기록: `/root/backup/backup.log`에 한 줄씩. 성공은 `ok …`, 실패는 `FAILED: …`.
- 등록: root crontab 한 줄(`17 8 * * * /root/bin/backup-data.sh`). 그전에는 예약 작업이 없었음.
- 시험: 손으로 한 번 실행해 파일 생성 확인. 그 파일을 임시 폴더에 풀어 열쇠 파일 2개와 점수 파일이 원본과 같음을 확인하고, 풀어낸 자료로 네트워크 없는 컨테이너에서 서버를 띄워 기록 7건이 읽히는 것 확인.
- 되살리기: `cd /root/ror_sites && docker stop ror_api_en && tar xzf /root/backup/daily/<파일> data_en && docker start ror_api_en` (설정 파일까지 되돌리려면 `data_en` 대신 원하는 항목).
- 확인하지 못한 것: 예약 시각에 실제로 도는지는 다음 날 `tail /root/backup/backup.log`로 확인 필요.
- 남은 것: 이 백업은 자료와 같은 디스크에 있음. 디스크가 고장 나면 함께 사라지므로 서버 밖 사본이 아직 필요.

## 2026-12-04 서버 밖 사본 (rorlabs.ai 서버로 보내기)

- 매일 백업(`/root/bin/backup-data.sh`)이 끝나면 같은 파일을 **KVM2(187.52.118.77, rorlabs.ai 서버)** 로 보낸다. 받는 곳: `/root/backup/staywith/data-<날짜-시각>.tgz` (폴더 700, 파일 600, 최근 30개 보관).
- 보내는 열쇠: KVM4 `/root/.ssh/backup_push` (이 용도로 새로 만든 것, KVM4 밖으로 나간 적 없음). KVM2 `authorized_keys` 에는 `command="/root/bin/receive-backup.sh",restrict` 로 등록해서, 이 열쇠로는 **백업 파일 하나를 넘기는 것 말고는 아무것도 못 한다** (다른 명령을 시켜도 받는 스크립트만 실행됨: 시험함). 받는 스크립트 원본: `kvm4_config/receive-backup.sh`.
- KVM2 의 호스트 키는 이 PC 가 이미 알고 있던 것과 같은지 확인한 뒤 KVM4 `known_hosts` 에 넣었다.
- 고치기 전 파일: KVM2 `/root/.ssh/authorized_keys.bak-20261204`, KVM4 `/root/bin/backup-data.sh.bak-20261204`.
- 확인: 직접 실행 → 로그 `ok …` 다음 줄에 `off-server ok data-… 4249`, 두 서버 파일의 sha256 일치, KVM2 사본 안에 열쇠 파일 있음. 보내기가 실패하면 로그에 `FAILED: off-server copy …` 가 남고 KVM4 안의 사본은 그대로 있다.
- 되살리기(KVM2 사본에서): KVM2 에서 `scp /root/backup/staywith/<파일> root@2.25.243.236:/root/` 는 안 된다(KVM2 에는 KVM4 로 가는 열쇠가 없음). 관리 PC 로 내려받아 KVM4 에 올린 뒤 `tar -xzf <파일> -C /root/ror_sites`.
- 남은 한계: 두 서버 모두 같은 회사(Hostinger), 같은 관리 열쇠다. 계정 자체에 문제가 생기는 경우까지 대비하려면 다른 곳에 한 벌 더 필요.

## 2026-12-04 배포: 기업 연결 상자를 사이트 맨 아래로

- 올린 파일(`site_en`): `index.html`(`#offers` 상자를 첫 화면 아래 → 마지막 구역과 바닥글 사이로), `sw.js`(캐시 `staywith-v8`), `business.html`, `biz-admin.html`, `ideas-admin.html`(버전 표시 `20261204h` 만 바뀜). api 는 안 바뀌어 컨테이너 재시작 없음.
- 올리기 전: 서버의 5개 파일이 마지막 커밋과 같은 것 확인. 고치기 전 사본: `/root/backup/site-pre-offers-bottom-20261204.tgz`.
- 올린 뒤: 5개 파일 해시 일치, `/` · `/business.html` · `/biz-admin.html` · `/ideas-admin.html` · `/api/health` 모두 200, 실제 페이지에서 상자가 `#privacy` 다음 · `<footer>` 앞에 있음.
- 되돌리기: `tar -xzf /root/backup/site-pre-offers-bottom-20261204.tgz -C /root/ror_sites/site_en`.

## 2026-12-04 rorlabs.ai 정기 백업 + 서버 밖 사본 (staywith.tech 서버로 보내기)

- 그전에는 KVM2(rorlabs.ai 서버)에 정기 백업이 없었다(수동으로 떠 둔 파일만 있었음).
- 스크립트: KVM2 `/root/bin/backup-rorlabs.sh` (원본 `kvm4_config/backup-rorlabs.sh`). `/root/rorlabs_site` 의 `api_data`(회원 ID, 열쇠 파일 2개, 알림 구독, 점수), `.env`(API 키), `docker-compose.yml`, `nginx.conf` 를 묶는다. 보관: KVM2 `/root/backup/daily/` 에 하루 1개 14일 + 일요일 것 8주, 권한 600. 기록: KVM2 `/root/backup/backup.log`.
- 예약: KVM2 root crontab `27 8 * * *` (08:27 UTC = 한국시간 17:27).
- 서버 밖 사본: 끝나면 같은 파일을 **KVM4(2.25.243.236)** `/root/backup/rorlabs/` 로 보낸다(폴더 700, 파일 600, 최근 30개). 열쇠는 KVM2 `/root/.ssh/backup_push`(새로 만든 것), KVM4 `authorized_keys` 에 `command="/root/bin/receive-backup.sh /root/backup/rorlabs",restrict` 로 등록: 백업 파일 하나를 넘기는 것만 된다(다른 명령 시험 → 거절).
- 받는 스크립트 `receive-backup.sh` 는 이제 두 서버에 같은 것이 있고, 보관 폴더는 등록 줄에 적힌 값으로 정해진다(적지 않으면 `/root/backup/staywith`).
- 고치기 전 파일: KVM4 `/root/.ssh/authorized_keys.bak-20261204`.
- 확인: 직접 실행 → 기록에 `ok …` 와 `off-server ok … 3492`, 두 서버 파일 sha256 일치. staywith.tech → rorlabs.ai 방향도 그대로 작동.
- **범위 밖**: KVM2 의 다른 서비스(워드프레스와 그 DB, n8n, 옵시디언 동기화, 트레이딩 봇 등)는 이 백업에 들어 있지 않다.
- 주의: 이 사본에는 `.env`(API 키)가 들어 있다. 내용을 출력하거나 다른 곳에 올리지 말 것.
- 되살리기: 사본을 KVM2 로 가져와 `tar -xzf <파일> -C /root/rorlabs_site` 뒤 `docker restart rorlabs_ai_api`.

## 2026-12-04 워드프레스 · n8n 정기 백업 (KVM2) + 서버 밖 사본 (KVM4)

- 스크립트: KVM2 `/root/bin/backup-apps.sh` (원본 `kvm4_config/backup-apps.sh`). 예약: KVM2 root crontab `10 18 * * *` (18:10 UTC = 한국시간 다음 날 03:10). 기록은 같은 `/root/backup/backup.log` 에 `wordpress …`, `n8n …` 로 시작하는 줄.
- **워드프레스** (`/root/backup/wordpress/`, 한 개 약 950MB, 약 4분): DB 덤프(`wp_db` 컨테이너 안에서 `mysqldump --single-transaction`, 비밀번호는 컨테이너 안에서만 읽음) + 사이트 파일(업로드·플러그인·테마, 볼륨 `wordpress_site_wp_data`) + `docker-compose.yml`/`.env`. 보관: 하루 1개 7일 + 일요일 것 4주. KVM4 `/root/backup/wordpress/` 에 최근 7개.
- **n8n** (`/root/backup/n8n/`, 약 230KB): DB(SQLite 의 backup 기능으로 복사 후 무결성 검사) + `config`(암호화 키: 없으면 저장된 인증 정보를 못 읽는다) + `docker-compose.yml`/`.env`. 보관: 14일 + 8주. KVM4 `/root/backup/n8n/` 에 최근 30개.
- 전송: 용도별 열쇠 KVM2 `/root/.ssh/backup_push_wp`, `backup_push_n8n`. KVM4 `authorized_keys` 에 각각 `command="/root/bin/receive-backup.sh <폴더> <개수> <최대MB>",restrict` (워드프레스 4096MB, n8n 200MB). 다른 명령 시험 → 거절. 고치기 전 파일: KVM4 `/root/.ssh/authorized_keys.bak-20261204b`.
- `receive-backup.sh` 는 보관 폴더·개수·최대 크기를 등록 줄에서 받는다(보내는 쪽 말은 쓰지 않음).
- 확인(직접 실행): 두 서버 파일 sha256 일치. **되살리기 시험**: 워드프레스 덤프를 네트워크 없는 임시 MySQL 컨테이너에 넣어 실제 DB 와 비교 → 테이블 45, 글 10660, 사용자 1, 옵션 597 모두 일치. n8n DB 무결성 ok(워크플로 1, 인증 정보 1). 시험용 컨테이너와 파일은 지웠다.
- 디스크: KVM2 에 워드프레스 사본 최대 11개(약 10GB), KVM4 에 7개(약 7GB). 업로드가 늘면 같이 는다.
- 되살리기: (워드프레스) 사본을 풀어 `_data` 를 볼륨에 되돌리고 `zcat wordpress-db.sql.gz | docker exec -i wp_db sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" "$MYSQL_DATABASE"'`. (n8n) n8n 을 멈추고 `database.sqlite`, `config` 를 볼륨에 넣은 뒤(소유자 1000:1000) 다시 시작.
- 여전히 범위 밖: 옵시디언 동기화(CouchDB), 트레이딩 봇, hermes 에이전트.

## 배포 기록 (2026-12-06) — 기록 읽기(20261206h), PDF 도구 자체 보관, 엑셀 읽기 제거, 보안 정책(CSP) 머리글

- 커밋: `7614654`(기록 읽기와 읽기 도구 보강), `8726352`(CSP). api 는 안 바뀌어 컨테이너 재시작 없음.
- 올린 파일(`site_en`, 25개): 바뀐 9개(`index.html`, `business.html`, `biz-admin.html`, `feed-admin.html`, `ideas-admin.html`, `privacy.html`, `sw.js`, `assets/ror-files.js`, `assets/ror-onboard.js`)와 새 파일 16개(`assets/ror-read.js`, `assets/ror-ocr.js`, `assets/ocr/` 10개, `assets/pdf/` 4개). 약 17MB.
- 올리는 방법: `git -c core.autocrlf=false archive HEAD <파일들>` 을 서버 임시 폴더에 풀어 sha256 25개를 확인한 뒤 `site_en` 으로 복사. **주의**: 이 PC 의 git 은 `autocrlf=true` 라서 그 옵션 없이 `git archive` 를 쓰면 글자 파일 줄바꿈이 CRLF 로 바뀌어 올라간다(지문 검사에서 걸러서 다시 올림).
- `Caddyfile`: `staywith.tech {` 바로 아래에 `header Content-Security-Policy "…"` 한 줄을 넣음(값은 저장소 `kvm4_config/Caddyfile` 과 같음, `node tools/csp.js` 로 만든 것). 일회용 컨테이너에서 `caddy validate` → Valid. 파일은 **제자리 덮어쓰기**(`cat 새파일 > Caddyfile`: 파일 하나만 컨테이너에 연결돼 있어 바꿔치기하면 컨테이너가 옛 파일을 계속 봄) 후 `docker exec ror_caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`. 컨테이너 재시작 없음.
- 올리기 전: 서버의 9개 파일이 마지막 배포 커밋(`6490bce`)과 같은 것 확인. 고치기 전 사본: `/root/backup/staywith-pre-records-csp-20261206.tgz`(600, 9개 파일 + Caddyfile), `/root/ror_sites/Caddyfile.bak_20261206`.
- 올린 뒤: 서버 파일 해시 25개 일치, 공개 주소의 `index.html`·`pdf.worker.min.js` 해시 일치, `/`·`/privacy.html`·`/sw.js`·`/assets/pdf/*`·`/assets/ocr/worker.min.js`·`/api/health` 모두 200 이고 CSP 머리글 있음. 실제 사이트를 브라우저로 열어 8개 페이지에서 막힌 것 없음, 글자 PDF(pdf.js 6.5.438)·CSV 읽기와 엑셀 안내문 확인, 접속한 다른 회사 서버는 구글 폰트와 jsDelivr 뿐(cdnjs 없음).
- 알려진 것: `ror-core.js` 의 "개발자 도구 방해" 기능은 이 정책에 2초마다 막힌다(동작 영향 없음). `tools/build-core.js` 에서 그 옵션을 껐고, 계산 코드를 다음에 다시 만들 때 빠진다.
- 되돌리기(정책만): `cd /root/ror_sites && cat Caddyfile.bak_20261206 > Caddyfile && docker exec ror_caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`.
- 되돌리기(전부): `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-records-csp-20261206.tgz` 뒤 같은 `caddy reload` 명령(이 방법도 Caddyfile 을 제자리에서 덮어쓴다). 새로 생긴 `site_en/assets/pdf`, `ocr`, `ror-read.js`, `ror-ocr.js` 는 남아도 쓰이지 않는다.
- 앞으로: 페이지 안에 직접 적힌 스크립트를 고쳐서 올릴 때는 `node tools/csp.js --write` 로 새 정책을 만들고 서버 Caddyfile 의 그 줄도 같이 바꿔야 한다. 안 그러면 그 스크립트가 브라우저에서 막힌다.

## 배포 기록 (2026-12-06, 두 번째) — 견본 문서로 해 본 뒤 고친 것(20261206i)
- 내용: 폴더 연결이 실패하면 알림, 폴더 안내 문구 변경("Documents 안에 새 폴더"), 글자는 있는데 값이 없는 PDF 에 캡처 안내, 점수 없는 신용 보고서의 출처 알아보기. 커밋 `e253242`.
- 올린 파일 8개: `site_en/index.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `sw.js`(저장 이름 `staywith-v25`), `assets/ror-files.js`, `assets/ror-read.js`. API·Caddyfile 변경 없음(페이지 안 스크립트는 그대로라 CSP 값도 그대로), 컨테이너 재시작 없음.
- 방법: 앞 기록과 같음(`git -c core.autocrlf=false archive HEAD …` → 서버 임시 폴더 → sha256 확인 → 복사).
- 올리기 전: 서버의 8개 파일이 마지막 배포 커밋(`0f16ef0`)과 같은 것 확인. 고치기 전 사본: `/root/backup/staywith-pre-20261206i.tgz`(600).
- 올린 뒤: 공개 주소의 8개 파일 해시가 커밋과 일치, 모두 200, `/` 에 CSP 머리글 있음. 브라우저로 열어 `?v=20261206i` 로 불러오는 것과 콘솔 오류 없음 확인.
- 폴더 연결: 크롬에서 사이트 주인이 직접 눌러 연결되는 것을 확인함(12월 6일). 자동 클릭으로는 폴더 창이 바로 닫혀서 자동 도구로 본 것은 아님.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261206i.tgz`.

## 배포 기록 (2026-12-06, 세 번째) — 첫 화면 두 번째 버튼을 파란색으로(20261206l)
- 내용: "Add my own records to the number" 버튼과 옆 화살표를 사이트의 파란색으로 채움(밝은 화면은 `#3F39FC` 바탕에 흰 글자, 어두운 화면은 `#8C9BFF` 바탕에 어두운 글자). 커밋 `f632fd3`. 대비 시험 `tools/us/hero-cta.test.js`.
- 올린 파일 7개: `site_en/assets/ror-site.css`, `index.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `sw.js`(저장 이름 `staywith-v28`). API·Caddyfile 변경 없음, 컨테이너 재시작 없음.
- 올리기 전: 서버는 커밋 `032b426`(20261206j) 상태와 같았음(줄 끝만 다른 svg 4개와 manifest.json 제외). 고치기 전 사본: `/root/backup/staywith-pre-20261206l.tgz`(600).
- **올리지 않은 것**: 커밋 `1871371`(휴대폰에서 카드가 돌아가게 한 수정, 20261206k)의 `site_en/assets/ror-hero.js` 는 이 배포에 넣지 않았다. 서버의 `ror-hero.js` 는 20261206j 때 것 그대로다. 나중에 그 파일을 올릴 때는 화면 버전과 저장 이름을 한 번 더 올려야 한다(브라우저가 `?v=20261206l` 로 예전 파일을 이미 받아 두었기 때문).
- 올린 뒤: 공개 주소의 7개 파일 해시가 커밋과 일치, 모두 200, CSP 머리글이 저장소 값과 같음. 브라우저로 열어 버튼이 파란 바탕에 흰 글자인 것과 콘솔 오류 없음 확인.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261206l.tgz`.

## 배포 기록 (2026-12-06, 네 번째) — 휴대폰에서 첫 화면 카드가 돌아가게(20261206m)
- 내용: 휴대폰 폭에서도 첫 화면의 카드들이 움직이게 한 수정(커밋 `1871371` 의 `site_en/assets/ror-hero.js`)을 올림. 브라우저가 새 파일을 받도록 화면 버전을 20261206m, 저장 이름을 `staywith-v29` 로 올림(커밋 `04e5140`). 세 번째 기록의 "올리지 않은 것"은 이 배포로 끝남.
- 올린 파일 7개: `site_en/assets/ror-hero.js`, `index.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `sw.js`. API·Caddyfile 변경 없음, 컨테이너 재시작 없음.
- 올리기 전: 서버는 커밋 `f632fd3` 상태와 같았음(`ror-hero.js` 와 줄 끝만 다른 파일 제외). 고치기 전 사본: `/root/backup/staywith-pre-20261206m.tgz`(600).
- 올린 뒤: 공개 주소의 7개 파일과 `assets/ror-site.css` 해시가 커밋과 일치, 모두 200, CSP 머리글이 저장소 값과 같음, `/api/health` 200. 브라우저를 휴대폰 폭(375)으로 열어 `?v=20261206m` 로 불러오는 것, 카드 10개 중 9개가 2초 사이에 움직인 것, 콘솔 오류 없음 확인. 실제 휴대폰 기기로는 보지 않음.
- 참고: 세 번째 배포의 커밋 `f632fd3` 에는 버튼 색 말고도 입력 칸 높이를 44px 로 맞춘 CSS(`:root input…{height:44px}`, `.ac-id{min-height:44px}`)가 같이 들어가 그때 함께 올라갔다. 다른 작업이 고치던 내용이 같은 파일에 있었기 때문이며, 시험은 `tools/us/input-height.test.js`(커밋 `33659ca`).
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261206m.tgz`.

## 배포 기록 (2026-12-07) — 잠근 사본 맡겨 두기(20261207a)
- 내용: 기기가 휴대폰 하나뿐인 사람이 휴대폰을 바꿔도 답을 되찾게 하는 기능(커밋 `d77b786`). 직접 켠 사람만 해당. 브라우저가 백업 내용을 비밀구절 열쇠로 잠가 보내고, 서버는 `data_en/keep/` 에 계정마다 파일 하나로 두며 열 수 없음. 새 기기는 아이디와 비밀구절로 만든 확인값으로 사본을 받아 연 뒤에 계정에 더해짐. 켜려면 비밀구절 10자 이상. 화면 버전 20261207a, 저장 이름 `staywith-v31`.
- 올린 파일 15개: `api/account.js`, `api/keep.js`(새 파일), `api/server.js`, `site_en/assets/` 의 `ror-account.js`·`ror-keep.js`(새 파일)·`ror-link.js`·`ror-onboard.js`, `index.html`, `privacy.html`, `health-data.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `sw.js`. `ror_api_en` 재시작. Caddyfile 변경 없음.
- 올리기 전: 서버의 기존 파일 13개가 커밋 `96b0744` 와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261207a.tgz`(600).
- 올린 뒤: 공개 주소의 화면 파일 12개 해시가 커밋과 일치, `/api/health` 200, `/api/account/keep/open` 이 없는 아이디에 403, `/api/account/keep` 이 계정 없는 요청에 `auth` 로 답함. 실제 사이트에서 `?v=20261207a`, 가입 화면의 "Keep a locked copy" 칸, 콘솔 오류 없음 확인. 실제 사이트에서는 계정을 만들지 않았으므로 맡기기·되찾기는 이 PC의 미리보기에서만 확인함.
- 방침: 개인정보처리방침과 건강 정보 방침에 잠근 사본을 적음(12월 7일 추가). 변호사 검토 없음.
- 남은 문제: 한 아이디에 틀린 시도가 한 시간에 30번 쌓이면 주인도 기다려야 함. 접속 주소 한도는 `X-Forwarded-For` 첫 값에 의존(전부터 있던 문제).
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207a.tgz && rm api/keep.js site_en/assets/ror-keep.js && docker restart ror_api_en`. 이미 맡겨진 사본은 `data_en/keep/` 에 남으니 따로 판단.

## 배포 기록 (2026-12-07, 두 번째) — 계정 상자의 두 링크를 한 줄로(20261207b)
- 내용: 계정 상자의 "Use on another device" 와 "Keep a locked copy" 를 한 줄에 나란히 두고, 뒤쪽에 "(new device)" 를 붙임(커밋 `a0bd681`). 화면 버전 20261207b, 저장 이름 `staywith-v32`.
- 올린 파일 8개: `site_en/assets/ror-account.js`, `ror-site.css`, `index.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `sw.js`. API·Caddyfile 변경 없음, 컨테이너 재시작 없음.
- 올리기 전: 서버 파일 8개가 커밋 `5c824f9` 와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261207b.tgz`(600).
- 올린 뒤: 공개 주소의 8개 파일 해시가 커밋과 일치, `/api/health` 200, 실제 사이트에서 `?v=20261207b` 와 새 CSS 규칙, 콘솔 오류 없음 확인. 로그인한 계정 상자는 실제 사이트에서 보지 않음(계정을 만들지 않음). 한국어 사이트의 미리보기에서만 확인함.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207b.tgz`.

## 배포 기록 (2026-12-07, 세 번째) — 방문 집계(20261207c)
- 내용: 누구인지 없이 하루·한 달 방문자와 다시 온 비율을 세는 기능과 운영자 화면 `/visits-admin.html`(커밋 `2a8193c`). 버전 20261207c, 저장 이름 `staywith-v33`(커밋 `20fea8c`). 자세한 내용은 `docs/2026-12-07-visit-counts.md`.
- 올린 파일 12개:
  - API: `api/server.js`, `api/visits.js`
  - 페이지: `site_en/index.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `privacy.html`, `sw.js`, `visits-admin.html`
  - 스크립트: `assets/ror-visits.js`, `assets/visits-admin.js`
- API가 바뀌어서 `docker restart ror_api_en` 으로 다시 시작함. `VISITS_TZ` 는 설정하지 않아 기본값인 뉴욕 시간.
- 올리기 전: 서버 파일 8개(페이지 7개, `api/server.js`)가 커밋 `393983d` 와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261207c-20261207-204049.tgz`(600).
- 올린 뒤:
  - 서버의 12개 파일 해시가 커밋과 일치하고, `/api/health` 는 정상.
  - 실제 사이트에서 `ror-visits.js?v=20261207c`, `staywith-v33`, `POST /api/visits` 200을 확인함.
  - 개인정보 방침에 "Visit counts" 줄이 있고, 콘솔 오류는 없음.
  - `data_en/visits.json` 에는 합계만 있음. 확인하면서 2명이 세어짐.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207c-20261207-204049.tgz && rm site_en/visits-admin.html site_en/assets/ror-visits.js site_en/assets/visits-admin.js api/visits.js && docker restart ror_api_en`.

## 배포 기록 (2026-12-07, 네 번째) — 방문 횟수·온 날 수·추적 거부(20261207d)
- 내용: 페이지를 열 때마다 방문 1번, 이번 달 온 날 수, 추적 거부(GPC·DNT) 브라우저는 방문으로만 세기(커밋 `2991ff3`). 버전 20261207d, 저장 이름 `staywith-v34`. 자세한 내용은 `docs/2026-12-07-visit-counts.md`.
- 올린 파일 12개(지난번과 같은 목록): `api/server.js`, `api/visits.js`, `site_en/` 의 `index.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `privacy.html`, `sw.js`, `visits-admin.html`, `assets/ror-visits.js`, `assets/visits-admin.js`.
- API가 바뀌어서 `docker restart ror_api_en` 으로 다시 시작함.
- 올리기 전: 서버 파일 12개가 커밋 `20fea8c` 와 같았음. 고치기 전 사본(`data_en/visits.json` 포함): `/root/backup/staywith-pre-20261207d-20261207-205505.tgz`(600).
- 올린 뒤:
  - 서버의 12개 파일 해시가 커밋과 일치하고, `/api/health` 200, 운영자 키 없이 `/api/visits/admin` 403.
  - 실제 사이트에서 `ror-visits.js?v=20261207d`, `staywith-v34`, 개인정보 방침의 새 문장("Each time you open the site")을 확인함. 콘솔 오류 없음.
  - 이미 있던 합계가 새 형식으로 옮겨짐(방문자 2명 → 방문 2번, 온 날 2). 확인하면서 추적 거부 방문 1번(`Sec-GPC: 1`)과 방문 2번이 더해짐. 방문자 수는 그대로 2명.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207d-20261207-205505.tgz --exclude=data_en/visits.json && docker restart ror_api_en`. 예전 코드도 새 형식의 `visits.json` 을 읽을 수 있어 합계 파일은 되돌리지 않아도 됨.

## 배포 기록 (2026-12-07, 다섯 번째) — 방문자 구간 집계(20261207e)
- 내용: 방문자 구간 집계(지역·나이·점수·점수대·위험 유형, 조합·범위·기간 조회)와 검토 후 고친 것(커밋 `e909927`). 버전 20261207e, 저장 이름 `staywith-v35`. 자세한 내용은 `docs/2026-12-07-visit-counts.md`.
- 올린 파일 13개: 지난번 12개 + `api/visit-groups.js`(새 파일).
- API가 바뀌어서 `docker restart ror_api_en` 으로 다시 시작함.
- 올리기 전: 서버 파일 12개가 커밋 `2991ff3` 와 같았음. 고치기 전 사본(`data_en/visits.json` 포함): `/root/backup/staywith-pre-20261207e-20261207-212552.tgz`(600).
- 올린 뒤:
  - 서버 파일 해시가 커밋과 일치하고, `/api/health` 200, 운영자 키 없이 `/api/visits/admin/groups` 403, 잘못된 구간 400, `Sec-GPC: 1` 구간은 세지 않음.
  - 실제 사이트에서 `ror-visits.js?v=20261207e`, `staywith-v35`, 개인정보 방침의 "Visitor groups", 운영자 화면의 "By group"을 확인함. 서비스 워커·캐시를 지우고 다시 열어도 콘솔 오류 없음.
  - `visits.json` 의 이번 달 구간 조합은 0개(시험 자료 넣지 않음).
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207e-20261207-212552.tgz --exclude=data_en/visits.json && rm api/visit-groups.js && docker restart ror_api_en`. 예전 코드는 `visits.json` 의 `groups` 를 무시함.

## 배포 기록 (2026-12-07, 여섯 번째) — 주·카운티까지 세기(20261207f)
- 내용: 방문자 구간을 주와 카운티(FIPS)까지 세기(커밋 `5a7dc5e`). 버전 20261207f, 저장 이름 `staywith-v36`. 자세한 내용은 `docs/2026-12-07-visit-counts.md`.
- 올린 파일 14개: 지난번 13개 + `site_en/assets/ror-onboard.js`(주석만 바뀜). 서버의 `api/us/counties.json`(카운티 목록)은 이미 있어 그대로 씀.
- API가 바뀌어서 `docker restart ror_api_en` 으로 다시 시작함. 카운티 목록을 못 읽었다는 기록 없음.
- 올리기 전: 서버 파일이 커밋 `e909927` 과 같았음(다른 세션이 고치는 중인 `ror-account.js`, `ror-site.css` 도 같아서 이번에 올리지 않음). 고치기 전 사본(`data_en/visits.json` 포함): `/root/backup/staywith-pre-20261207f-20261207-214547.tgz`(600).
- 올린 뒤:
  - 서버 파일 해시가 커밋과 일치하고, `/api/health` 200, 운영자 키 없이 구간 조회 403, 카운티가 숫자로 온 구간 400, `Sec-GPC: 1` 구간은 세지 않음.
  - 실제 사이트에서 `ror-visits.js?v=20261207f`(카운티 번호를 보내는 코드), `staywith-v36`, 처리방침의 "your state and county", 운영자 화면의 "County" 칸을 확인함. 서비스 워커·캐시를 지우고 다시 열어도 콘솔 오류 없음. 시험 자료 넣지 않음.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207f-20261207-214547.tgz --exclude=data_en/visits.json && docker restart ror_api_en`.

## 배포 기록 (2026-12-07) — 계정 상자의 마케팅 표시를 빼고 "My privacy" 창으로(20261207g)
- 내용: 계정 상자에서 마케팅 체크박스를 빼고 세 번째 링크 "My privacy" 를 넣음. 이 링크는 예전 "Your data receipt" 창을 넓힌 창을 엶. 창은 "What you agreed to"(약관, 마케팅 알림, 건강 자료 동의), "Kept on our server"(지수 기록, 계정 항목, 잠근 사본), "Only on this device" 세 부분. 마케팅은 창 아래 버튼으로 켜고 끔. 계정 상태 응답에 기기 대수(`devices`)를 더함(커밋 `1143075`). 화면 버전 20261207g, 저장 이름 `staywith-v37`.
- 올린 파일 11개: `api/account.js`, `site_en/assets/ror-account.js`, `ror-onboard.js`, `ror-site.css`, `index.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `visits-admin.html`, `sw.js`. `ror_api_en` 컨테이너를 다시 시작함.
- 올리기 전: 서버 파일 11개가 커밋 `6d8b3a9` 와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261207g.tgz`(600).
- 올린 뒤: 서버와 공개 주소의 파일 해시가 커밋과 일치, `/api/health` 200, 실제 사이트에서 `?v=20261207g` 와 창 제목 "My privacy (data receipt)", 콘솔 오류 없음 확인. 로그인한 계정 상자와 동의 줄은 실제 사이트에서 보지 않음(계정을 만들지 않음). 이 PC 미리보기에서 시험 계정으로 확인함.
- 목록에 넣지 않은 서버 값: 계정 내부 번호(uid), 마지막 수정 시각(upd). 개인정보 처리방침의 문구는 바꾸지 않음.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207g.tgz && docker restart ror_api_en`.

## 배포 기록 (2026-12-07) — ZIP 질문의 긴 버튼 줄바꿈, "Find ZIP" 조회 창(20261207h)
- 내용: 휴대폰에서 "Outside the U.S., or prefer not to say? Pick an area type instead" 버튼이 상자 밖으로 나가던 것을 상자 안에서 줄바꿈되게 고침. ZIP 입력 칸 옆에 "Find ZIP" 버튼을 두고, 주 → 카운티 → 그 카운티의 ZIP 코드를 고르는 작은 창을 만듦. 고른 코드는 직접 입력한 것처럼 조회됨. 자료는 이미 기기에 내려받는 `zip-county.json`, `regions.json` 만 쓰고, 정확한 주소로 찾는 사람을 위해 USPS 조회 페이지 링크를 둠(커밋 `df76ea9`). 화면 버전 20261207h, 저장 이름 `staywith-v38`.
- 올린 파일 8개: `site_en/assets/ror-onboard.js`, `index.html`, `biz-admin.html`, `business.html`, `feed-admin.html`, `ideas-admin.html`, `visits-admin.html`, `sw.js`. API·Caddyfile 변경 없음, 컨테이너 재시작 없음.
- 올리기 전: 서버 파일 8개가 커밋 `e3ce33b` 와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261207h.tgz`(600).
- 올린 뒤: 서버와 공개 주소의 파일 해시가 커밋과 일치, `/api/health` 200, 실제 사이트에서 `?v=20261207h` 와 새 스타일 규칙(`.ob-b.wrap`, `.ob-zl-m`), 콘솔 오류 없음 확인. ZIP 질문 화면 자체는 가입해야 열려서 실제 사이트에서 보지 않음. 이 PC의 휴대폰 폭(375px) 미리보기에서 확인함.
- 목록에 안 나오는 곳: 이름이 없는 카운티 11곳, ZIP 이 없는 카운티 16곳. 도시 이름·주소로 찾는 기능은 없음(자료에 없음).
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207h.tgz`.

## 배포 기록 (2026-12-07, 아홉 번째) — 프록시 주소·구간 파일 나누기
- 내용: 주소별 한도에 프록시가 적은 주소(맨 뒤 값) 쓰기, 방문자 구간을 달마다 `data_en/visit-groups/YYYY-MM.json` 으로 따로 저장(커밋 `d51b3d6`). 페이지는 그대로라 버전 변화 없음.
- 올린 파일 3개: `api/server.js`, `api/visits.js`, `api/client-address.js`(새 파일). `docker restart ror_api_en` 으로 다시 시작함.
- 올리기 전: 서버의 `api/server.js`, `api/visits.js` 가 커밋 `4a03469`(바로 앞 커밋)와 같았음. `data_en/visits.json` 에 구간 자료 없음. 고치기 전 사본: `/root/backup/staywith-pre-visitfiles-20261207-224256.tgz`(600, `data_en/visits.json` 포함).
- 올린 뒤: 서버 해시가 커밋과 일치, `/api/health` 200, 사이트를 열 때 `POST /api/visits` 200(방문이 그대로 세어짐), 콘솔 오류 없음, 운영자 키 없이 구간 조회 403, 잘못된 구간 400, `Sec-GPC: 1` 구간은 세지 않음.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-visitfiles-20261207-224256.tgz --exclude=data_en/visits.json && rm api/client-address.js && docker restart ror_api_en`. 그 사이 생긴 `data_en/visit-groups/` 는 예전 코드가 읽지 못함.

## 배포 기록 (2026-12-07, 열 번째) — 카운티 1~4명 가리기·점수대 경계(20261207i)
- 내용: 카운티 표와 카운티를 고른 조회에서 1~4명을 "Under 5"로 가리고, 5명 미만이면 나이·점수 범위도 보내지 않음. 점수대는 반올림한 점수로 정함(커밋 `5809594`). 버전 `20261207i`, 캐시 `staywith-v39`.
- 올린 파일 10개: `api/visit-groups.js`, `api/visits.js`, `site_en/assets/visits-admin.js`, 페이지 7개(`biz-admin`, `business`, `feed-admin`, `ideas-admin`, `index`, `visits-admin`, `sw.js`). `docker restart ror_api_en` 으로 다시 시작함.
- 올리기 전: 서버 파일 10개가 커밋 `6ca1639`(바로 앞 커밋)와 같았음. `data_en/visit-groups/` 는 아직 없음. 고치기 전 사본: `/root/backup/staywith-pre-20261207i-20261207-140024.tgz`(600, `data_en/visits.json` 포함).
- 올린 뒤: 서버 해시가 커밋과 일치, `/api/health` 200, 운영자 키 없이 구간 조회 403, 잘못된 구간 400, `Sec-GPC: 1` 구간은 세지 않음, 캐시 `staywith-v39`, 운영자 화면 스크립트에 "Under 5" 문구. 서비스 워커·캐시를 지우고 다시 열어 `POST /api/visits` 200, 콘솔 오류 없음.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207i-20261207-140024.tgz --exclude=data_en/visits.json && docker restart ror_api_en`.

## 배포 기록 (2026-12-07, 열한 번째) — 작은 칸 옆도 가리기(20261207j)
- 내용: 가린 카운티 칸을 빼기로 되살릴 수 없게 옆의 가장 작은 칸도 함께 가리고, 가린 칸은 모두 "hidden"으로 표시(커밋 `4e7fc7d`). 버전 `20261207j`, 캐시 `staywith-v40`.
- 올린 파일 9개: `api/visit-groups.js`, `site_en/assets/visits-admin.js`, 페이지 7개(`biz-admin`, `business`, `feed-admin`, `ideas-admin`, `index`, `visits-admin`, `sw.js`). `docker restart ror_api_en` 으로 다시 시작함.
- 올리기 전: 서버 파일 9개가 커밋 `06d8337`(바로 앞 커밋)와 같았음. `data_en/visit-groups/` 는 아직 없음. 고치기 전 사본: `/root/backup/staywith-pre-20261207j-20261207-140908.tgz`(600, `data_en/visits.json` 포함).
- 올린 뒤: 서버 해시가 커밋과 일치, `/api/health` 200, 운영자 키 없이 구간 조회 403, 잘못된 구간 400, `Sec-GPC: 1` 구간은 세지 않음, 캐시 `staywith-v40`, 운영자 화면 스크립트의 "hidden". 서비스 워커·캐시를 지우고 다시 열어 `POST /api/visits` 200, 콘솔 오류 없음.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261207j-20261207-140908.tgz --exclude=data_en/visits.json && docker restart ror_api_en`.

## 배포 기록 (2026-12-07, 열두 번째) — 처리방침에 한국 주소의 시·도 적기
- 내용: 지수 기록의 그룹 표시와 그룹별 집계에 한국 주소로 답한 결과의 시·도가 들어간다는 것을 처리방침 두 줄과 날짜 안내에 적음(커밋 `5197fe8`). 페이지 버전·캐시는 그대로(서비스 워커가 페이지를 네트워크에서 먼저 받음).
- 올린 파일 1개: `site_en/privacy.html`. API는 바뀌지 않아 다시 시작하지 않음.
- 올리기 전: 서버 파일이 커밋 `01ad52d`(바로 앞 커밋)와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-privacy-province-20261207-141407.tgz`(600).
- 올린 뒤: 서버 해시가 커밋과 일치, `https://staywith.tech/privacy.html` 200, 새 문구가 보이고 콘솔 오류 없음.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-privacy-province-20261207-141407.tgz`.

## 배포 기록 (2026-12-08, 열세 번째) — 가족 묶음(20261208a)
- 내용: 가족 묶음·초대, 서로 켠 항목만 보이기, 가족 집(미국 카운티)의 대기질 경보 알림(커밋 `33848f0`). 버전 `20261208a`, 캐시 `staywith-v41`. 자세한 내용은 `docs/2026-12-08-family.md`.
- 올린 파일 15개: `api/family.js`(새 파일), `api/server.js`, `api/us-alerts.js`, `api/wrn.js`, `site_en/assets/` 의 `ror-account.js`·`ror-family.js`(새 파일)·`ror-onboard.js`, 페이지 8개(`biz-admin`, `business`, `feed-admin`, `ideas-admin`, `index`, `privacy`, `visits-admin`, `sw.js`). `docker restart ror_api_en` 으로 다시 시작함. `api/model.js` 는 올리지 않음.
- 올리기 전: 서버 파일 13개가 커밋 `3e6b21c`(바로 앞 배포)와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261208a-20261208-081812.tgz`(600, 바뀐 파일 13개와 `data_en/*.json` 포함).
- 올린 뒤: 서버 해시가 커밋과 일치, `/api/health` 200, 계정 없이 `/api/family/view`·`/api/family/join` 403, `ror-family.js?v=20261208a` 200, 처리방침에 December 8, 2026 안내, 캐시 `staywith-v41`. 서비스 워커·캐시를 지우고 다시 열어 `RORFamily` 가 실렸고 콘솔 오류 없음, API 로그 오류 없음. 실제 사이트에서는 계정을 만들지 않음. `data_en/family.json` 은 첫 가족이 생길 때 만들어짐.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208a-20261208-081812.tgz --exclude='data_en/*' && rm api/family.js site_en/assets/ror-family.js && docker restart ror_api_en`.

## 배포 기록 (2026-12-08, 열네 번째) — 이번 주 요약·주간 알림·위험한 곳 방문 기록(20261208c)
- 내용: 이번 주 요약, 월요일 주간 알림(동부 11시부터), 위험한 곳 방문 기록(FARS + 4개 도시 4,467곳), 최종 리뷰 수정(커밋 `7494678`까지). 버전 `20261208c`, 캐시 `staywith-v43`. 자세한 내용은 `docs/2026-12-08-weekly-summary.md`.
- 올린 파일 22개: `api/` 의 `push.js`·`server.js`·`us-alerts.js`·`week.js`(새 파일)·`wrn.js`, `site_en/assets/` 의 `hotspot-points.js`·`ror-sealed.js`·`ror-week.js`(새 파일)·`ror-account.js`·`ror-actions.js`·`ror-onboard.js`·`ror-places.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`). `docker restart ror_api_en` 으로 다시 시작함. `api/model.js` 는 올리지 않음.
- 올리기 전: 서버 파일 18개가 커밋 `33848f0`(바로 앞 배포)와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261208c-20261208-015417.tgz`(600, `data_en/*.json` 포함).
- 올린 뒤: 서버 해시 22개가 커밋과 일치, `/api/health` 200, 빈 `POST /api/push/week` 400(경로 있음), 캐시 `staywith-v43`. 서비스 워커·캐시를 지우고 다시 열어 `RORWeek`·`RORSealed` 가 실렸고, `#week` 로 요약이 열림. 콘솔 오류는 그 400 하나뿐.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208c-20261208-015417.tgz --exclude='data_en/*' && rm api/week.js site_en/assets/ror-week.js site_en/assets/ror-sealed.js site_en/assets/hotspot-points.js && docker restart ror_api_en`.

## 배포 기록 (2026-12-08, 열다섯 번째) — 도시 3곳 추가: 워싱턴 DC·덴버·시애틀(20261208d)
- 내용: 위험한 곳 점에 워싱턴 DC(72)·덴버(83)·시애틀(49) 중상·사망 사고 지점 추가(ArcGIS 공개자료, 커밋 `b5574f5`, `86931da`). 모두 4,671곳. 버전 `20261208d`, 캐시 `staywith-v44`.
- 올린 파일 12개: `site_en/assets/hotspot-points.js`·`ror-week.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`). API는 바뀌지 않아 다시 시작하지 않음.
- 올리기 전: 서버 파일 12개가 커밋 `7494678`(바로 앞 배포)와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261208d-20261208-021115.tgz`(600).
- 올린 뒤: 서버 해시 12개가 커밋과 일치, `/api/health` 200, 캐시 `staywith-v44`, 처리방침에 세 도시 출처와 Open Data DC 출처 표기, 시카고 문장 그대로, `#week` 요약 열림, 콘솔 오류 없음.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208d-20261208-021115.tgz`.

## 배포 기록 (2026-12-08, 열여섯 번째) — 내 기준 위험지수(My own risk index)(20261208e)
- 내용: 로그인 박스 아래에 손잡이 9개로 가중치를 직접 정하는 카드(커밋 `02aeb83`). 내 지수 = 영역 지수 × (내 가중치 ÷ 사이트 가중치)의 합, 가중치 합은 늘 100%. 가중치는 기기에만 저장(`ror-myw`). 버전 `20261208e`, 캐시 `staywith-v45`.
- 올린 파일 14개: `site_en/assets/ror-mine.js`(새 파일)·`ror-onboard.js`·`ror-site.css`·`ror-week.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`). API는 바뀌지 않아 다시 시작하지 않음.
- 올리기 전: 서버 파일 13개가 커밋 `674753e`(바로 앞 배포)와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261208e.tgz`(600).
- 올린 뒤: 서버 해시 14개가 커밋과 일치, 공개 주소의 `ror-mine.js`·`index.html`·`ror-site.css` 가 커밋과 일치, `/api/health` 200. 실제 사이트 화면은 열어 보지 않음(미리보기에서만 확인). 실제 휴대폰·Safari·Firefox 미확인.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208e.tgz && rm site_en/assets/ror-mine.js`.

## 배포 기록 (2026-12-08, 열일곱 번째) — 내 기준 위험지수: 손잡이 처음 값을 위 카드 비중과 같게(20261208f)
- 내용: 손잡이가 가중치 대신 "내 지수에서 차지하는 비중"을 보여 주어 위 카드의 "% of total"과 같은 값에서 시작(커밋 `1ce894e`). 정한 비중은 가중치로 바꿔 저장(`ror-myw` 형식은 그대로). 버전 `20261208f`, 캐시 `staywith-v46`.
- 올린 파일 12개: `site_en/assets/ror-mine.js`·`ror-week.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`). API는 바뀌지 않아 다시 시작하지 않음.
- 올리기 전: 서버 파일 12개가 커밋 `02aeb83`(바로 앞 배포)와 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261208f.tgz`(600).
- 올린 뒤: 서버 해시 12개가 커밋과 일치, 공개 주소의 `ror-mine.js`·`index.html`·`sw.js` 가 커밋과 일치, `/api/health` 200. 실제 사이트에서 버전 `20261208f`, 카드가 보이고 손잡이 처음 값(14 15 25 24 1 2 8 8 3%)이 위 카드 비중과 같음, 콘솔 오류 없음. 손잡이를 움직여 보는 것은 미리보기에서만 확인. 실제 휴대폰·Safari·Firefox 미확인.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208f.tgz`.

## 배포 기록 (2026-12-08, 열여덟 번째) — 피드 차단: 이 기기에서만 그 아이디의 글·답글 숨기기(20261208g)
- 내용: 남의 글·답글에 "Block" 버튼, "Blocked: N" 줄에서 풀기, 차단 목록은 이 브라우저에만(커밋 `6b90034`, 최종 리뷰 수정 `04b63b6`). 모두 지우기 목록에 피드 키 3개, 처리방침에 한 줄과 12월 8일 안내. 버전 `20261208g`, 캐시 `staywith-v47`.
- 올린 파일 14개: `site_en/assets/ror-feed.js`·`ror-onboard.js`·`ror-site.css`·`ror-week.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`). API는 바뀌지 않아 다시 시작하지 않음.
- 올리기 전: 서버 파일 14개가 커밋 `95b5ff0`(바로 앞 배포)과 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261208g-20261208-152003.tgz`(600, `site_en` 기준 경로).
- 올린 뒤: 서버 해시 14개가 커밋과 일치, `/api/health` 200, 첫 화면 `?v=` 23곳이 모두 `20261208g`, 캐시 `staywith-v47`. 서비스 워커·캐시를 지우고 다시 열어 `ror-feed.js?v=20261208g`가 실렸고 콘솔 오류 없음. 실제 피드에 글이 없어 차단 버튼은 미리보기(가짜 글)에서만 확인. 실제 휴대폰·Safari·Firefox 미확인.
- 되돌리기: `cd /root/ror_sites/site_en && tar xzf /root/backup/staywith-pre-20261208g-20261208-152003.tgz --no-same-owner`.

## 배포 기록 (2026-12-08, 열아홉 번째) — 이름이 없는 글·답글에는 Block 버튼 숨기기(20261208h)
- 내용: 이름이 빈 글·답글에는 "Block" 버튼을 만들지 않고, 빈 이름은 차단 목록에 넣지 않음(커밋 `6111be3`). 버전 `20261208h`, 캐시 `staywith-v48`.
- 올린 파일 12개: `site_en/assets/ror-feed.js`·`ror-week.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`). API는 바뀌지 않아 다시 시작하지 않음. `kvm4/nginx.conf`는 올리지 않음.
- 올리기 전: 서버 파일 12개가 커밋 `3845470`(바로 앞 배포)과 같았음. 고치기 전 사본: `/root/backup/staywith-pre-20261208h-20261208-211335.tgz`(600, `site_en` 기준 경로).
- 올린 뒤: 서버 해시 12개가 커밋과 일치, `/api/health` 200, 첫 화면 `?v=` 23곳이 모두 `20261208h`, 캐시 `staywith-v48`, 공개 주소의 `ror-feed.js`가 커밋과 일치. 서비스 워커·캐시를 지우고 다시 열어 `ror-feed.js?v=20261208h`가 실렸고 콘솔 오류 없음. 실제 피드에 글이 없어 버튼 숨김은 테스트로만 확인. 실제 휴대폰·Safari·Firefox 미확인.
- 되돌리기: `cd /root/ror_sites/site_en && tar xzf /root/backup/staywith-pre-20261208h-20261208-211335.tgz --no-same-owner`.

## 배포 기록 (2026-12-08, 스무 번째) — 한국 주소를 받지도 싣지도 않기(20261208i)
- 내용: 커밋 `2a4ece3`.
  - 서버는 알림·장소 맞추기에 미국 카운티만 받고, 예전에 저장된 한국 장소는 시작할 때 지운다.
  - 점수 그룹 지역은 미국 주 이름이나 빈 값만 받는다.
  - 한국 도로 날씨·건물 확인 주소는 더는 응답하지 않는다.
  - 브라우저용 엔진에서 한국 시·군·구 목록을 뺐고, 사이트 JS에서 한국 시·도 선택기·목록과 한국 전용 참고 정보를 지웠다.
  - 처리방침에서 "한국 주소면 시·도" 문장 세 곳을 고쳤다.
  - 버전 `20261208i`, 캐시 `staywith-v49`.
- 올린 파일 22개: `api/`의 engine·places·push·server `.js`, `site_en/assets/`의 ror-core·ror-family·ror-feed·ror-onboard·ror-places·ror-risk·ror-visits·ror-week `.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`). `docker restart ror_api_en`.
- 올리기 전: 서버 파일 22개가 커밋 `b689e7a`(바로 앞 배포)와 같았다. 고치기 전 사본: `/root/backup/staywith-pre-20261208i-20261208-214520.tgz`(600, `/root/ror_sites` 기준 경로, `data_en/scores.json` 포함).
- 올린 뒤:
  - 서버 해시 22개가 커밋과 일치했고, 공개 주소의 ror-core·feed·risk·onboard·places `.js`도 커밋과 일치했다.
  - `/api/health` 200, 첫 화면 `?v=` 23곳이 모두 `20261208i`, 캐시 `staywith-v49`.
  - `/api/road-weather`, `/api/building/search`는 404이고, 시·도가 담긴 점수는 `cohort:region`으로 거부된다.
  - 저장된 점수 7건 가운데 한국 시·도가 있던 것은 0건이었다. 서버에 `push.json`·`places.json`은 없다.
  - 서비스 워커·캐시를 지우고 다시 열었을 때 장소 화면(미국용), 위험 상세 M1·M3·M7·M9, 피드 지역 51개가 정상이었고 콘솔 오류는 없었다.
- 남은 한국어 글자: ror-core의 지역 유형 판별식(`광역시|세종`)과 ror-risk 한국어 문구의 "광역시·세종·특례시" 유형 이름. 둘 다 특정 지역 주소는 아니다.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208i-20261208-214520.tgz --no-same-owner && docker restart ror_api_en`.

## 배포 기록 (2026-12-08, 스물한 번째) — 이번 주 목표와 연속 기록(20261208j)
- 내용: 커밋 `ed484e0`.
  - 이번 주 요약 마지막 카드에 이번 주 목표(미국 공공 출처의 반복할 일 13개 중 하나). Done / Something else / Not yet. 목표를 했거나 할 일을 끝낸 주가 채워지고 연속 주 수를 센다(뉴욕 시간 월~일). 할 일 창에 "N-week streak · Longest: N weeks".
  - 기록은 이 기기의 `ror-streak`에만 있고, 백업 파일과 잠근 사본 안에만 함께 들어간다. 모두 지우기에 포함.
  - 이번 주 요약 카드의 왼쪽 터치 영역이 첫 버튼과 출처 링크를 덮던 문제를 고쳤다.
  - 처리방침 2·3절과 잠근 사본 안내 문구에 이번 주 목표와 연속 기록을 적었다.
  - 버전 `20261208j`, 캐시 `staywith-v50`.
- 올린 파일 15개: `site_en/assets/`의 ror-actions·ror-keep·ror-onboard·ror-streak(새 파일)·ror-week `.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`). API는 바뀌지 않아 다시 시작하지 않았다.
- 올리기 전: 서버 파일 14개가 커밋 `2a4ece3`(바로 앞 배포)와 같았다. 고치기 전 사본: `/root/backup/staywith-pre-20261208j-20261208-233429.tgz`(600, `/root/ror_sites` 기준 경로).
- 올린 뒤:
  - 서버 해시 15개가 커밋과 일치했고, 공개 주소의 `ror-streak.js`도 커밋과 일치했다.
  - `/api/health` 200, 첫 화면 `?v=` 24곳이 모두 `20261208j`, 캐시 `staywith-v50`.
  - 서비스 워커·캐시를 지우고 다시 열었을 때 `ror-streak.js?v=20261208j`가 실렸고 콘솔 오류는 없었다. 목표 카드 버튼·할 일 창 줄은 미리보기에서 눌러 봤다. 실제 휴대폰은 미확인.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208j-20261208-233429.tgz --no-same-owner && rm site_en/assets/ror-streak.js`.

## 배포 기록 (2026-12-10, 스물두 번째) — 기록이 덜 번거롭게 들어오게(20261210a)
- 내용: 커밋 `1bb1ce3`. 설계 `docs/superpowers/specs/2026-12-09-on-device-auto-records-design.md`.
  - 보관함을 열면 연결한 기록 폴더를 한 번 확인하고, 새 파일이 있으면 화면 아래 막대로 알린다. 누르기 전에는 아무것도 열지 않는다.
  - 안드로이드에서 사이트를 설치한 경우 다른 앱의 "공유"로 파일·글자를 넣을 수 있다. 서비스 워커가 받아 기기에 잠깐 두고, 페이지가 한 번 읽은 뒤 바로 지운다. 서버로 가지 않는다.
  - 이번 주 요약에 "확인한 지 오래된 기록" 카드(신용점수·잔액·투자 90일, 소득·보험·사고 이력 1년). 카드 한도 6 → 7.
  - 처리방침에 공유한 파일·글자에 관한 문장 하나를 더했다.
  - 버전 `20261210a`, 캐시 `staywith-v51`.
- 올린 파일 15개: `site_en/assets/`의 ror-auto(새 파일)·ror-files·ror-onboard·ror-week `.js`, 페이지 10개(`biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin` `.html`과 `manifest.json`), `sw.js`. `api/`는 바꾸지 않았고 컨테이너도 다시 켜지 않았다.
- 올리기 전: 서버 파일 14개 가운데 13개가 커밋 `7f140c4`과 같았다. `manifest.json`은 해시가 달랐으나 줄바꿈만 다르고 내용은 같았다. 고치기 전 사본: `/root/backup/staywith-pre-20261210a-20261210-062102.tgz`(600, `/root/ror_sites` 기준 경로).
- 올린 뒤:
  - 서버 해시 15개가 커밋과 일치했고, 공개 주소의 `ror-auto.js`·`ror-week.js`·`sw.js`·`manifest.json`도 커밋과 일치했다.
  - `/api/health` 200, 첫 화면 `?v=` 25곳이 모두 `20261210a`, 캐시 `staywith-v51`. 콘솔 오류 없음.
  - 미리보기에서 확인한 것: 공유한 파일이 네트워크로 나가지 않고 기기에 담겼다가 읽은 뒤 지워지고 주소가 정리됨, 창을 닫아도 "What you shared is ready to read" 막대로 남음.
  - 확인하지 못한 것: 실제 안드로이드 기기의 공유 메뉴, 폴더를 연결한 상태의 새 파일 막대, 오래된 기록 카드 화면(시험으로만 확인).
  - 서비스 워커 없이 `/share-in`에 POST하면 서버는 404를 돌려준다(본문을 저장하지 않는다).
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261210a-20261210-062102.tgz --no-same-owner && rm site_en/assets/ror-auto.js`.

## 배포 기록 (2026-12-10, 스물세 번째) — 앱의 운전 기록과 웹 안내(20261210b)

- 커밋 `76908a6`. 올린 파일 13개(모두 `site/` → `site_en/`):
  - 새 파일: `assets/ror-drive.js`(운전 판정: 급가속·급제동·급출발·시속 130km 초과 시간. 앱이 적은 시각·속도만 읽는다).
  - 바뀐 파일: `assets/ror-week.js`(운전 카드, 웹에서는 "운전 기록은 앱에서" 안내 카드, 사고 다발 지점 통과 횟수 연결), `assets/ror-onboard.js`(모두 지우기에 운전 기록 포함), `index.html`(스크립트 목록), `privacy.html`(운전 기록 문단), `sw.js`와 나머지 html 7개(버전만).
  - 버전 `20261210b`, 캐시 `staywith-v52`.
- 앱 쪽 코드는 별도 비공개 저장소 `staywith-app`에 있다(서버에는 올라가지 않는다).
- 올리기 전: 서버 파일 12개가 모두 직전 커밋 `d86f55f`와 같았다(`ror-drive.js`는 서버에 없었다). 고치기 전 사본: `/root/backup/staywith-pre-20261210b-20261209-232837.tgz`(600, `/root/ror_sites` 기준 경로, 파일 12개).
- 올린 뒤:
  - 서버 파일 13개의 해시가 커밋 `76908a6`와 같다.
  - `/api/health` 200, 첫 화면 `?v=` 26곳이 모두 `20261210b`, 캐시 `staywith-v52`, `ror-drive.js` 200.
  - 브라우저: `RORDrive`가 실리고, 웹에서는 `available()`이 false이며 운전 버튼이 나오지 않는다. 콘솔 오류 없음.
- 확인하지 못한 것: 실제 휴대폰의 앱에서 운전 버튼이 나오는지, 기록·자동 시작·사고 다발 지점 횟수가 동작하는지.
- 시험: `node --test tools/us` 1155개 통과.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261210b-20261209-232837.tgz --no-same-owner && rm site_en/assets/ror-drive.js`.

## 배포 기록 (2026-12-15, 스물네 번째) — 위험한 곳(Hazard spots)과 사진 가리기(20261215a)

- 커밋 `00d3f7f`. 올린 파일 18개.
  - `api/`(2개): `hazards.js`(새 파일), `server.js`(`/api/hazards*` 경로). 컨테이너 `ror_api_en`을 다시 켰다. 사진은 `data_en/hazards/`에, 글은 `data_en/hazards.json`에 쌓인다.
  - `site/` → `site_en/`(16개): 새 파일 `hazards.html`, `hazards-admin.html`, `assets/ror-hazards.js`, `assets/ror-redact.js`, `assets/hazards-admin.js`. 바뀐 파일 `index.html`(아래 링크), `privacy.html`·`terms.html`(12월 15일자 문단), `sw.js`·`assets/ror-week.js`와 나머지 html 6개(버전만).
  - 버전 `20261215a`, 캐시 `staywith-v53`.
- 기능: 계정이 있는 사람이 위험한 곳을 사진 1~10장·정확한 위치·종류·설명으로 올린다. 누구나 목록·카운티 순위·카운티 합계를 보고 카운티별 CSV를 받는다. "나도 봤어요"·"고쳐졌어요"(3명이면 고쳐짐)·신고. 신고돼도 숨기지 않고 운영자가 `hazards-admin.html`에서 본다(첫 신고 때 운영자 메일, 한 시간에 한 통).
- 한도: 사진 전체 4GB, 한 주소 하루 60장, 글 20,000개. 올리기 전 서버 빈 공간 185GB.
- 사진 가리기: 기기에서 올리기 전에 한다. 번지수는 사이트의 글자 인식으로, 얼굴은 브라우저에 기능이 있을 때만 자동. 미리보기 시험에서 번지수를 한 사진에서는 찾고 비슷한 다른 사진에서는 못 찾았다. 확실한 것은 손으로 가리기다.
- 올리기 전: 서버의 기존 파일 12개가 모두 직전 커밋 `9d5e6fc`와 같았다(새 파일 6개는 서버에 없었다). 고치기 전 사본: `/root/backup/staywith-pre-20261215a-20261215-132041.tgz`(600, `/root/ror_sites` 기준 경로, 파일 12개).
- 올린 뒤:
  - 서버 파일 18개의 해시가 커밋 `00d3f7f`와 같다. 컨테이너 running.
  - `/api/health` 200, 첫 화면 `?v=` 26곳이 모두 `20261215a`, 캐시 `staywith-v53`, 새 페이지 2개와 스크립트 3개 200.
  - `/api/hazards` 200(빈 목록), `/api/hazards/rank` 200, `/api/hazards/county/06037` 200, `__proto__` 404, 운영자 경로는 키 없이 403, 계정 없는 쓰기 403.
  - 브라우저: `hazards.html`이 뜨고 `RORHazards`·`RORRedact`가 실린다. 콘솔 오류 없음.
- 확인하지 못한 것: 실제 사이트에서 글 올리기(계정을 만들어야 해서 하지 않았다. 미리보기에서는 올리기·가리기·삭제·뒤로 가기를 확인), 실제 휴대폰에서의 사진 고르기·끌어서 가리기, 얼굴 자동 가리기(시험한 브라우저에 기능이 없다), 운영자 메일 도착.
- 알고 남긴 것: 차단된 사람이 새 ID로 다시 올릴 수 있다. 사진 응답의 더 엄격한 보안 헤더는 사이트 공통 헤더로 바뀐다(사진은 이미지로만 보인다). "동의 많은 순"은 넘기는 사이 숫자가 바뀌면 글이 빠지거나 겹칠 수 있다.
- 시험: `node --test tools/us` 1205개 통과.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261215a-20261215-132041.tgz --no-same-owner && rm site_en/hazards.html site_en/hazards-admin.html site_en/assets/ror-hazards.js site_en/assets/ror-redact.js site_en/assets/hazards-admin.js api/hazards.js && docker restart ror_api_en`. 올라온 글과 사진(`data_en/hazards.json`, `data_en/hazards/`)은 그대로 남는다.

## 배포 기록 (2026-12-15, 스물다섯 번째) — 위험한 곳 사진의 얼굴 자동 가리기(20261215b)

- 커밋 `ec286fe`. 올린 파일 21개(모두 `site/` → `site_en/`). `api/`는 바꾸지 않았고 컨테이너도 다시 켜지 않았다.
  - 새 폴더 `assets/face/`(7개): `vision_bundle.esm.js`, `wasm/vision_wasm_internal.js`, `wasm/vision_wasm_internal.wasm`(14.8MB, 전송 시 약 4.4MB), `blaze_face_short_range.tflite`, `LICENSE`, `NOTICE`, `SOURCES.md`(출처와 해시). 구글 MediaPipe tasks-vision 1.4.0과 BlazeFace 모델을 그대로 옮긴 것(Apache-2.0).
  - 바뀐 파일: `assets/ror-redact.js`(얼굴 찾기: 사진 전체 + 절반 크기 9조각 + 4분의 1 크기 49조각, 겹친 결과 합치기), `privacy.html`(문장 하나), `sw.js`·`assets/ror-week.js`와 나머지 html 10개(버전만).
  - 버전 `20261215b`, 캐시 `staywith-v54`.
- 꾸러미 이름: 서버 nginx가 `.mjs`를 스크립트로 내보내지 않아 `vision_bundle.mjs`를 내용 그대로 `vision_bundle.esm.js`로 저장했다.
- 꾸러미 안에 구글 기록 주소(`odml.pa.googleapis.com`)로 보내려는 코드가 있고 실행 중에 실제로 시도한다. 사이트 CSP `connect-src`가 막는다. 이 값이 바뀌면 `tools/us/redact.test.js`가 실패한다. `connect-src`를 넓힐 때는 이 점을 먼저 볼 것.
- 올리기 전: 서버의 기존 파일 14개가 모두 직전 커밋 `42fb686`와 같았다(`assets/face/`는 서버에 없었다). 고치기 전 사본: `/root/backup/staywith-pre-20261215b-20261215-132940.tgz`(600, `/root/ror_sites` 기준 경로, 파일 14개).
- 올린 뒤:
  - 서버 파일 21개의 해시가 커밋 `ec286fe`와 같다.
  - `/api/health` 200, 첫 화면 `?v=` 26곳이 모두 `20261215b`, 캐시 `staywith-v54`. 얼굴 파일 4개 200(스크립트는 `application/javascript`, 엔진은 `application/wasm`).
  - 실제 사이트 브라우저: 그린 얼굴 3개(1600px 사진에서 폭 180·105·63px)를 모두 찾았다(파일을 처음 받는 것까지 4.1초). 구글 주소로 나간 요청 없음(콘솔에 CSP 차단 기록).
- 확인하지 못한 것: 진짜 사람 사진, 옆모습·가려진 얼굴·아주 먼 얼굴, 실제 휴대폰의 속도와 메모리, 실제 사이트에서 글 올리기. 번지수 자동 가리기는 여전히 놓칠 때가 있다.
- 시험: `node --test tools/us` 1209개 통과.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261215b-20261215-132940.tgz --no-same-owner && rm -r site_en/assets/face`.

## 배포 기록 (2026-12-15, 스물여섯 번째) — 위험한 곳 사진의 번지수(글자) 자동 가리기(20261215c)

- 커밋 `9a48181`. 올린 파일 19개(모두 `site/` → `site_en/`). `api/`는 바꾸지 않았고 컨테이너도 다시 켜지 않았다.
  - 새 폴더 `assets/text/`(5개): `ort.wasm.min.esm.js`, `ort-wasm-simd-threaded.esm.js`, `ort-wasm-simd-threaded.wasm`(14.8MB, 전송 시 약 4.0MB), `text-det.onnx`(4.7MB, 압축 안 됨), `SOURCES.md`(출처와 해시). onnxruntime-web 1.31.1(MIT)과 PP-OCRv4 글자 위치 찾기 모델(Apache-2.0)을 그대로 옮긴 것. 스크립트 두 개는 서버가 `.mjs`를 몰라 이름만 `.esm.js`로 바꿨다.
  - 바뀐 파일: `assets/ror-redact.js`, `sw.js`·`assets/ror-week.js`와 html 11개(버전만). 버전 `20261215c`, 캐시 `staywith-v55`.
- 동작: 모델이 사진에서 글자 줄을 찾고, 줄마다 잘라 기존 글자 인식(`assets/ocr/`)으로 읽는다. 자신 있게(70 이상) 일반 단어로 읽힌 줄만 남기고 나머지는 가린다. 읽지 못한 줄(30줄 초과, 읽기 실패)도 가린다. 글자를 하나도 못 찾으면 예전 방식(사진 전체 읽기)으로 한 번 더 본다. 그래서 간판·안내문도 자주 가려진다(눌러서 지울 수 있음).
- 올리기 전: 서버의 기존 파일 14개가 모두 직전 커밋 `f23032d`와 같았다(`assets/text/`는 서버에 없었다). 고치기 전 사본: `/root/backup/staywith-pre-20261215c-20261215-134254.tgz`(600, `/root/ror_sites` 기준 경로, 파일 14개).
- 올린 뒤:
  - 서버 파일 19개의 해시가 커밋 `9a48181`와 같다.
  - `/api/health` 200, 첫 화면 `?v=` 26곳이 모두 `20261215c`, 캐시 `staywith-v55`. 새 파일 4개 200(스크립트 `application/javascript`, 엔진 `application/wasm`).
  - 실제 사이트 브라우저: 그린 문 위 번지수 "4521"은 가리고 "STOP" 표지판은 남겼다(파일을 처음 받는 것까지 4.3초). 사이트 밖으로 나간 요청은 원래 쓰던 글꼴 스타일뿐.
- 미리보기에서 잰 것(배포 전): 위키미디어 공용 실제 사진 4장(금속 1301, 돌에 새긴 166/164, 거리 전경 184¾, 번지수 팻말 7개)의 번지수가 모두 가려졌다. 장당 0.8~2.7초.
- 알려진 한계: 얼굴 찾기가 얼굴 아닌 둥근 물체를 크게 가릴 때가 있다(4장 중 2장), 창문 안 작은 얼굴은 놓쳤다. 글자를 아예 못 찾으면 번지수도 못 가린다. 확인하지 못한 것: 실제 휴대폰의 속도와 메모리, 밤 사진, 실제 자동차 번호판, 실제 사이트에서 진짜 사진으로 올리기.
- 시험: `node --test tools/us` 1215개 통과.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261215c-20261215-134254.tgz --no-same-owner && rm -r site_en/assets/text`.

## 배포 기록 (2026-12-15, 스물일곱 번째) — 얼굴 아닌 것을 가리던 문제 수정(20261215d)

- 커밋 `af61372`. 올린 파일 14개(모두 `site/` → `site_en/`): `assets/ror-redact.js`(얼굴 판정 규칙), `sw.js`·`assets/ror-week.js`와 html 11개(버전만). 버전 `20261215d`, 캐시 `staywith-v56`. `api/`와 컨테이너는 그대로.
- 규칙: 확신 0.75 이상이거나, 겹친 조각 두 곳이 같은 자리를 가리키고 최고 0.5 이상이거나, 세 곳 이상이 가리키고 최고 0.4 이상일 때만 얼굴로 가린다. 사진 4장과 그림 1장으로 정한 숫자다.
- 올리기 전: 서버의 14개 파일이 모두 직전 커밋 `ee2f342`과 같았다. 고치기 전 사본: `/root/backup/staywith-pre-20261215d-20261215-134813.tgz`(600, `/root/ror_sites` 기준 경로, 파일 14개).
- 올린 뒤: 서버 14개 파일 해시가 커밋 `af61372`과 같다. `/api/health` 200, 첫 화면 `?v=` 26곳 모두 `20261215d`, 캐시 `staywith-v56`. 실제 사이트 브라우저: 그린 얼굴 3개는 모두 가리고, 큰 고리 그림에는 가림이 없었다.
- 미리보기에서 잰 것(배포 전): 잘못 가리던 실제 사진 2장(금속 장식, 돌 조각)에서 얼굴 가림이 사라졌다. 인터폰에 작은 가림 하나는 남는다.
- 확인하지 못한 것: 진짜 사람 얼굴 사진. 한 번만 약하게 잡히는 진짜 얼굴은 이제 놓칠 수 있다. 실제 휴대폰.
- 시험: `node --test tools/us` 1216개 통과.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261215d-20261215-134813.tgz --no-same-owner`.

## 배포 기록 (2026-12-17, 스물여덟 번째) — 첫 화면에서 위험한 곳으로 가는 입구, 위험한 곳 페이지 영어 고정(20261217a)

- 커밋 `bd70ea0`. 올린 파일 15개(모두 `site/` → `site_en/`): `index.html`(카드 묶음 마지막 줄에 "Hazard spots" 카드, 맨 위 줄에 경고 삼각형 바로가기), `assets/ror-site.css`(마지막 줄 3칸, 바로가기 모양), `assets/ror-hazards.js`(브라우저 언어와 상관없이 영어), `sw.js`·`assets/ror-week.js`와 나머지 html(버전만). 버전 `20261217a`, 캐시 `staywith-v57`. `api/`와 컨테이너는 그대로.
- 올리기 전: 서버의 15개 파일이 모두 직전 커밋과 같았다. 고치기 전 사본: `/root/backup/staywith-pre-20261217a-20261217-114326.tgz`(600, `/root/ror_sites` 기준 경로, 파일 15개).
- 올린 뒤: 서버 15개 파일 해시가 커밋 `bd70ea0`과 같다. `/api/health` 200, 첫 화면 `?v=` 26곳 모두 `20261217a`, 캐시 `staywith-v57`. 실제 사이트 브라우저(한국어 설정): 첫 화면에 바로가기와 카드가 있고 둘 다 `/hazards.html`로 간다. 위험한 곳 페이지는 영어로 나온다.
- 본 것: 배포 직후 같은 브라우저에서 `/hazards.html`을 열면 저장돼 있던 예전 화면(한글)이 한 번 나왔고, 새로 불러오자 영어가 나왔다. 이미 들어와 본 사람은 브라우저가 예전 화면을 버릴 때까지 한글을 볼 수 있다.
- 그대로 둔 것: 운영자 화면(`hazards-admin.html`)은 한국어 브라우저에서 한글로 나온다.
- 시험: `node --test tools/us` 1219개 통과.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261217a-20261217-114326.tgz --no-same-owner`.

## 배포 기록 (2026-12-17, 스물아홉 번째) — 위험한 곳 운영자 화면 영어 고정(20261217b)

- 커밋 `e7ab595`. 올린 파일 14개(모두 `site/` → `site_en/`): `assets/hazards-admin.js`(브라우저 언어와 상관없이 영어), `hazards-admin.html`·`sw.js`·`assets/ror-week.js`와 나머지 html(버전만). 버전 `20261217b`, 캐시 `staywith-v58`. `api/`와 컨테이너는 그대로.
- 올리기 전: 서버의 14개 파일이 모두 직전 커밋과 같았다. 고치기 전 사본: `/root/backup/staywith-pre-20261217b-20261217-115322.tgz`(600, `/root/ror_sites` 기준 경로, 파일 14개).
- 올린 뒤: 서버 14개 파일 해시가 커밋 `e7ab595`와 같다. `/api/health` 200, 첫 화면 `?v=` 26곳 모두 `20261217b`, 캐시 `staywith-v58`. 실제 사이트 브라우저(한국어 설정): `/hazards-admin.html`이 영어로 나오고 한글이 없다.
- 그대로 둔 것: `feed-admin.html`, `biz-admin.html`은 한국어 브라우저에서 한글로 나온다.
- 시험: `node --test tools/us` 1220개 통과.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261217b-20261217-115322.tgz --no-same-owner`.

## 배포 기록 (2026-12-17, 서른 번째) — 피드·사업자 운영자 화면 영어 고정, 보안 정책 줄 교체(20261217c)

- 커밋 `cf62517`. 올린 파일 14개(모두 `site/` → `site_en/`): `feed-admin.html`·`biz-admin.html`(브라우저 언어 확인과 "한국어 / English" 단추 제거, 항상 영어), `assets/biz-admin-text.js`(언어 고르는 함수 제거), `sw.js`·`assets/ror-week.js`와 나머지 html(버전만). 버전 `20261217c`, 캐시 `staywith-v59`. `api/`는 그대로, 컨테이너 재시작 없음.
- `Caddyfile`: 두 화면의 페이지 안 스크립트가 바뀌어 `header Content-Security-Policy` 한 줄을 저장소 `kvm4_config/Caddyfile`의 새 값으로 교체. 교체 전 서버의 그 줄은 직전 커밋의 값과 같았다. 새 파일은 그 한 줄만 다르고, 컨테이너 안에서 `caddy validate` → Valid. 제자리 덮어쓰기 후 `docker exec ror_caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`.
- 올리기 전: 서버의 14개 파일이 모두 직전 커밋과 같았다. 고치기 전 사본: `/root/backup/staywith-pre-20261217c-20261217-120058.tgz`(600, `/root/ror_sites` 기준 경로, 14개 파일 + `Caddyfile`), `/root/ror_sites/Caddyfile.bak_20261217`(600).
- **사고 두 가지(모두 고침)**:
  1. 정책을 바꾼 뒤 파일을 옮기는 명령이 서버에 없는 `cpio`를 써서 멈췄다. 다시 옮길 때까지 약 30초 동안 두 운영자 화면의 스크립트가 새 정책에 막혀 있었다.
  2. 다시 옮길 때 임시 폴더(700)를 통째로 `tar`로 풀어서 `site_en` 폴더 권한이 700으로 바뀌었고, 그동안 사이트 전체가 열리지 않았다(약 1~2분, 12:01:5x UTC부터). `chmod 755 site_en`으로 되돌렸다. 그 사이 웹 서버 기록의 거부(403)는 2건으로, 둘 다 이 배포의 확인 요청이었다.
- 앞으로: 임시 폴더에서 `site_en`으로 옮길 때는 폴더 자체(`.`)를 담지 말고 파일 이름을 하나씩 적어 옮긴다(평소처럼 `git archive … | tar xf - -C site_en`로 바로 푸는 방식은 이 문제가 없다). 옮긴 뒤 `stat -c %a site_en`이 755인지 본다.
- 올린 뒤: 서버 14개 파일 해시가 커밋 `cf62517`과 같고 정책 줄도 커밋의 값과 같다. `site_en` 755. `/`, `/hazards.html`, `/feed-admin.html`, `/assets/ror-week.js`, `/api/health` 200. 첫 화면 `?v=` 26곳 모두 `20261217c`, 캐시 `staywith-v59`. 실제 페이지 4개의 페이지 안 스크립트 5개가 모두 실제 정책 머리글에 들어 있다. 실제 사이트 브라우저(한국어 설정): 두 운영자 화면이 영어로 나오고 단추가 없으며 막힌 것이 없다. 첫 화면도 정상.
- 시험: `node --test tools/us` 1220개 통과.
- 되돌리기(전부): `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261217c-20261217-120058.tgz --no-same-owner && docker exec ror_caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`.

## 배포 기록 (2026-12-17, 서른한 번째) — 운영자 키를 화면에서 설정·변경(20261217d)

- 커밋 `c3d8662`. 설계: `docs/superpowers/specs/2026-12-17-operator-key-design.md`.
- 올린 파일 18개: `api/opkey.js`(새 파일), `api/server.js`, `site_en/operator-key.html`·`assets/operator-key.js`(새 파일), `assets/ror-site.css`, 운영자 화면 다섯 개(키 화면 링크 한 줄), `sw.js`·`assets/ror-week.js`와 나머지 html(버전만). 버전 `20261217d`, 캐시 `staywith-v60`. 보안 정책(Caddyfile) 변경 없음.
- 올리는 방법: `git -c core.autocrlf=false archive HEAD:site … | tar xf - -C site_en`, `archive HEAD:api … | tar xf - -C api`(바로 풀기). 올린 뒤 `site_en` 755, `api` 755 확인.
- 올리기 전: 서버의 바뀔 파일 15개가 모두 직전 커밋과 같았고 새 파일 3개는 없었다. 고치기 전 사본: `/root/backup/staywith-pre-20261217d-20261217-122131.tgz`(600, `/root/ror_sites` 기준 경로, 15개).
- 다시 시작: `docker restart ror_api_en` 하나(4초쯤). 이 서버에는 한국 사이트의 API 컨테이너(`ror_api_ko`)가 없어서 한국 쪽은 건드리지 않았다. `rorlabs.ai/api/health`는 전후 모두 200.
- 올린 뒤: 서버 18개 파일 해시가 커밋과 같다. `/api/health` 200, `/api/operator/state` → `{"configured":false}`, 키 없이 `/api/feed/admin` 403, 다른 사이트에서 온 `POST /api/operator/setup` 403. `data_en/operator-setup-code.txt`가 600·root 로 생겼다(내용은 보지 않음). 첫 화면 `?v=` 26곳 모두 `20261217d`, 캐시 `staywith-v60`. 실제 사이트 브라우저: `/operator-key.html`이 "No key is set yet"와 코드 칸을 보여 주고 막힌 것이 없다. 운영자 화면에 키 화면 링크가 있다.
- 확인하지 못한 것: 실제 사이트에서 코드를 넣어 키를 정하는 것(운영자가 직접 한다).
- 운영자가 하는 일
  - 코드 보기: `ssh … root@<서버> "cat /root/ror_sites/data_en/operator-setup-code.txt"` → `https://staywith.tech/operator-key.html`에서 코드와 새 키 입력. 코드는 한 번 쓰면 파일이 지워진다.
  - 키 바꾸기: 같은 화면에서 지금 키와 새 키 입력.
  - 키를 잊었을 때: `rm /root/ror_sites/data_en/operator-key.json && docker restart ror_api_en` → 새 코드가 생긴다.
- 시험: `node --test tools/us` 1255개 통과. 코드 검토·보안 검토에서 CRITICAL·HIGH 없음.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261217d-20261217-122131.tgz --no-same-owner && rm -f api/opkey.js site_en/operator-key.html site_en/assets/operator-key.js && docker restart ror_api_en`. (키를 이미 정했다면 `data_en/operator-key.json`은 남아도 예전 코드가 읽지 않는다.)

## 배포 기록 (2026-12-26) — 가상 이용자 1,200명 시험에서 나온 결함 수정(20261226g)

- 커밋 `ef68b77`. 올린 파일: `api/hazards.js`·`push.js`·`server.js`, `site_en` 21개(새 파일 `404.html`), `nginx.conf`, 그리고 `Caddyfile`의 정책 줄 바로 아래에 `header { … defer }` 묶음 하나.
- `Caddyfile`: HSTS(1년), `nosniff`, `Referrer-Policy`, `Permissions-Policy`를 더했다. 서버의 `Caddyfile`은 첫 줄 설명이 저장소와 달라서 통째로 바꾸지 않고 묶음만 넣었다. 바꾸기 전에 `caddy validate`로 확인했다.
- `nginx.conf`: 없는 주소는 `404.html`, html은 `Cache-Control: no-cache`.
- 올리기 전: 서버 파일의 내용이 직전 커밋(`cdc8c41`)과 같았다. `api/hazards.js`·`api/push.js`·`assets/ror-feed.js`·`assets/ror-hazards.js` 네 개는 줄바꿈만 윈도우 방식(CRLF)이었고, 이번에 저장소와 같은 LF가 됐다.
- 다시 시작: `docker restart ror_api_en`(몇 초). nginx와 Caddy는 멈추지 않고 설정만 다시 읽었다.
- `/api/health`는 이제 저장된 지수의 개수(`records`)를 알려 주지 않는다.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261226g-20261226-135205.tgz --no-same-owner && rm -f site_en/404.html && docker restart ror_api_en && docker exec ror_web_en nginx -s reload && docker exec ror_caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile`. (tar가 파일을 새로 만들어 컨테이너가 옛 파일을 계속 보면 `docker restart ror_web_en ror_caddy`.)
- 시험: `node --test tools/us` 1823개 통과. 서버 연습 1,200명 79/79, 게임 연습 1,200명 이상 없음.

## 배포 기록 (2026-12-26) — 가입 제한 변경(20261226h)

- 커밋 `fa80e5d`, 캐시 `staywith-v86`. 바꾼 파일 18개, 새 파일 `api/signups.js`. `docker restart ror_api_en` 하나.
- 가입 제한: 브라우저마다 하루 3개, 주소마다 10분에 10개, 하루 30개(표시가 없는 요청은 하루 5개). 메모리에만 있어서 다시 시작하면 0부터 센다. 개인정보처리방침 3번에 한 줄을 더했다.
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261226h-20261226-142301.tgz --no-same-owner && docker restart ror_api_en`. (`api/signups.js`는 남아도 쓰이지 않는다.)
- 시험: `node --test tools/us` 1828개. 전체를 한꺼번에 돌릴 때 `link-page.test.js` 하나가 기다리는 시간이 짧아 실패해서 60ms를 200ms로 늘렸고, 그 파일은 다시 돌려 통과했다.

## 배포 기록 (2026-12-27) — 마음 돌보기 카드를 별도 화면으로(20261227a)

- 커밋 `101c26e`, 캐시 `staywith-v87`. 바꾼 파일 18개는 모두 `site_en`이고 새 파일은 없다. `api`는 그대로라 다시 시작하지 않았다.
- "Take a calm minute" 카드를 "Risk details" 창에서 빼고, 9개 영역 모두 제목 옆 버튼으로 여는 별도 화면으로 만들었다(rorlabs.ai 20261227c와 같은 구조). "← Back"과 휴대폰의 뒤로 가기는 보던 자리로 돌아간다.
- 올리기 전: 서버 파일이 직전 커밋(`cba5f70`)과 같은지 해시로 확인했다.
- 시험: `node --test tools/us` 1834개 통과. 올린 뒤 실제 사이트에서 폭 1280·375·320으로 9개 영역의 버튼, 그림, 뒤로 가기, 닫기를 확인했다(화면 크기만 흉내 낸 것이고 실제 휴대폰은 아님).
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261227a-20261227-045654.tgz --no-same-owner`.

## 배포 기록 (2026-12-27) — 그림을 화면 가득 크게 보기(20261227b)

- 커밋 `9428d35`, 캐시 `staywith-v88`. 바꾼 파일 17개는 모두 `site_en`이고 새 파일은 없다. `api`는 그대로라 다시 시작하지 않았다.
- "Take a calm minute"의 그림을 누르면 화면 가득 크게 보인다(rorlabs.ai 20261227d와 같은 코드). "Close", 한 번 더 누르기, Esc, 휴대폰의 뒤로 가기는 큰 그림만 닫는다.
- 올리기 전: 서버 파일이 직전 커밋(`101c26e`)과 같은지 해시로 확인했다.
- 시험: `node --test tools/us` 1837개 통과. 올린 뒤 실제 사이트에서 1280·375·320 폭과 가로로 눕힌 812×375에서 9개 영역을 확인했다(화면 크기만 흉내 낸 것이고 실제 휴대폰은 아님).
- 되돌리기: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261227b-20261227-051606.tgz --no-same-owner`.
