# 내 기록 읽어서 2단계에 반영하기 설계 (staywith.tech)

날짜: 2026-12-06 · 상태: 운영자 승인 (2026-12-06) · 대상: staywith.tech (미국판). rorlabs.ai(한국판)는 미국판이 서버에 올라간 뒤 따로 설계한다.

## 1. 무엇을, 왜

2단계는 "내 실제 기록으로 다시 계산"인데 지금은 사실상 손으로 숫자를 적는 화면이다. 이용자가 기관에서 내려받은 문서나 기관 사이트 화면에 보이는 값을 사이트가 읽어 2단계 칸을 채우게 한다. 손으로 옮겨 적는 수고와 실수를 줄이는 것이 목적이다.

운영자가 정한 것:
- 원본 자료는 이용자 기기의 폴더에 둔다. 사이트는 값만 가져와 계산한다.
- 화면 내용은 세 가지로 받는다: PDF 등 파일, 복사해 붙여넣은 글자, 화면 캡처(글자 인식). 셋을 같이 만든다.
- 미국판부터 만든다.

## 2. 지금 상태 (코드에서 확인)

- `site/assets/ror-files.js`(362줄)에 "My file vault"가 있다. 파일을 넣으면 기기에서 읽고(`pdfText`, `sheetRows`), `extract()`가 정규식으로 값을 찾고, 확인 화면(`renderConfirm`)에서 고친 뒤 `applyValues()`가 `state.s2`에 넣는다.
- 저장: 파일을 보관함 열쇠로 암호화해 브라우저 전용 저장 공간(OPFS)에 사본으로 둔다. 폴더를 연결하면(데스크톱 크롬·엣지) 그 안 `ROR-vault` 하위 폴더에도 **암호화한 사본**을 쓴다. 연결한 폴더 맨 위의 새 파일은 돌아왔을 때 스캔해 가져온다. 값 목록(`manifest`)은 암호화해 `localStorage`의 `ror-files`에 둔다.
- 읽는 형식: PDF, XLSX/XLS/CSV, JSON/TXT/XML. **PNG/JPG는 고를 수는 있지만 읽지 못한다**("This file type can't be read automatically").
- 미국 기관 목록은 "Tax agency", "Credit bureau"처럼 일반 이름이고 바로가기 링크가 없다(링크 표 `URLS`는 한국 기관만).
- 미국 2단계 입력은 12개다: credit, annualIncome, workClass, tenure, deposits, invest, derivCoin, chronic2, coverage, carCover, accidents, uiCovered. 보관함이 채울 수 있는 칸(`CAT.fields`)은 숫자 7개뿐이고, 고르는 칸(chronic2, coverage, carCover, workClass, uiCovered)은 채우지 못한다.
- `extract()`의 규칙은 한국 문서 낱말 위주다. 미국용은 "credit score", "annual income", "balance" 같은 낱말 몇 개뿐이라 실제 미국 문서는 거의 읽지 못한다. 이 함수에 대한 시험은 없다.
- 값: carCover 0=Yes, 1=No, 2=운전 안 함. coverage 0=private, 1=public only, 2=none, 3=Medicare only, 4=Medicare+private, 5=Medicare+other public. chronic2 0=없음 또는 1개, 1=2개 이상. 만성질환 통계(AHRQ MEPS)는 "치료받는 만성질환 0~1개 / 2개 이상"으로 나눈다.
- PDF·엑셀 읽기 도구는 필요할 때 cdnjs에서 받는다. 개인정보 처리방침 7절에 "jsDelivr and cdnjs deliver ... file-reading libraries"라고 이미 적혀 있다.
- 시험은 `node --test tools/us`로 돌린다. 화면 버전 `20261206g`, 캐시 이름 `staywith-v23`.

## 3. 목표 / 하지 않는 것 / 되면 안 되는 것

목표
- 파일, 붙여넣기, 화면 캡처 어느 쪽으로 넣어도 같은 읽기 규칙을 거쳐 같은 확인 화면이 나온다.
- 읽은 값마다 "문서의 어느 글귀에서 읽었는지"를 보여 주고, 이용자가 확인하거나 고친 값만 계산에 쓴다.
- 원본은 이용자 폴더에 그대로 있고, 사이트가 따로 갖는 것은 값과 파일 이름뿐이다.
- 미국에서 실제로 받을 수 있는 문서 이름과 받는 곳을 안내한다.

하지 않는 것 (이번 범위 밖)
- 기관 사이트에 대신 로그인하거나 계정을 연결해 자동으로 가져오기(Plaid 같은 연결 서비스 포함)
- 서버에서 문서 읽기. 문서·글자·이미지는 서버로 보내지 않는다.
- 계산 엔진과 2단계 입력 항목 바꾸기
- rorlabs.ai(한국판) 적용. 이 저장소의 `ror-files.js`에 남아 있는 한국어 목록과 규칙은 건드리지 않는다.
- 고용주 형태(workClass), 재직 기간(tenure), 실업보험(uiCovered)을 문서에서 읽기. 믿고 읽을 만한 문서가 없어 2단계 화면에서 직접 고르게 둔다. (W-2와 급여명세서에는 고용주가 내는 실업보험세가 나오지 않는다.)

되면 안 되는 것
- 읽은 값을 확인 없이 점수에 넣는 것
- 문서 원문, 붙여넣은 글자, 캡처 이미지, 읽은 글귀가 서버나 `localStorage`에 남는 것
- 읽지 못했는데 읽은 것처럼 보이는 것(빈칸은 빈칸으로 둔다)
- 병명이나 약 이름으로 건강 상태를 사이트가 판정하는 것. 사이트는 찾은 낱말을 보여 주고 이용자가 고른다.
- "이 보험에 드세요" 같은 개인별 조언으로 읽히는 문구

## 4. 방식 (검토한 것과 고른 것)

화면에서 본 값을 받는 방법:
- A. 파일(PDF 저장 포함)과 붙여넣기만. 추가 도구가 없고 글자가 정확하다. 휴대폰에서 PDF 저장이 번거롭다.
- B. A에 화면 캡처 글자 인식을 더한다. 휴대폰에서 가장 쉽다. 글자 인식 도구를 기기에 받아야 하고 숫자를 잘못 읽을 수 있다.
- C. 기관 계정 연결 서비스. 가장 편하지만 유료 계약과 서버 보관이 필요하고 "문서는 기기 밖으로 나가지 않는다"는 약속과 맞지 않는다.

운영자가 B를 골랐다. 잘못 읽는 위험은 확인 화면(5.4)으로 막는다.

원본을 두는 곳:
- 가. (지금) 브라우저 안에 암호화 사본. 이용자가 파일을 직접 볼 수 없다.
- 나. 이용자가 고른 폴더에 원본 그대로, 사이트는 값만. 운영자가 요청한 방식이다.

나를 고른다. 폴더 연결이 안 되는 브라우저(아이폰 사파리, 파이어폭스 등)에서는 사이트가 폴더를 볼 수 없으므로 "파일은 내 기기 어디든 두고, 값만 저장"으로 동작한다.

## 5. 설계

### 5.1 넣는 길 세 가지

보관함 화면에 버튼 세 개를 둔다.

| 버튼 | 받는 것 | 글자로 바꾸는 법 |
|---|---|---|
| Add a file | PDF, CSV, XLSX, TXT, JSON, XML | 지금 있는 `pdfText`, `sheetRows`, `decodeText` |
| Paste text | 기관 화면에서 복사한 글자 | 그대로 |
| Add a screenshot | PNG, JPG (파일 고르기, 또는 데스크톱에서 Ctrl+V로 붙여넣기) | 기기 안 글자 인식(5.5) |

셋 다 `{text, rows, how}`를 만들어 같은 읽기 규칙(5.3)과 같은 확인 화면(5.4)으로 간다. 글자가 없는 PDF(스캔본)는 "글자를 찾지 못했어요. 화면 캡처로 넣어 보세요"라고 안내한다(이번에는 PDF 쪽을 그림으로 바꿔 인식하지 않는다).

### 5.2 폴더와 저장

- 폴더 연결(되는 브라우저에서만): 이용자가 위치를 고르면(예: Documents) 그 안에 `StayWith records` 폴더를 만들고 연결한다. 이용자는 내려받은 문서를 이 폴더에 저장한다. 사이트는 이 폴더 맨 위의 파일만 읽는다.
- 새로 넣는 기록은 **브라우저 안에 사본을 만들지 않는다.** 폴더에 암호화 사본도 쓰지 않는다. 폴더가 연결돼 있고 이용자가 폴더 밖의 파일을 넣었으면 "이 파일을 StayWith records 폴더에 복사할까요?"를 묻고, 예라고 하면 원본 그대로 복사한다.
- 사이트가 갖는 것: 기록 한 건마다 `{id, name, size, source, at, how, values, inFolder}`. 지금처럼 보관함 열쇠로 암호화해 `ror-files`에 둔다. 글자 원문과 읽은 글귀는 넣지 않는다.
- "Read again"은 폴더에 원본이 있을 때만 보인다. 없으면 "파일을 다시 넣어 주세요".
- 예전 방식으로 브라우저 안에 저장된 암호화 사본은 그대로 읽고 지울 수 있게 둔다. 새로 만들지만 않는다. 폴더 안 예전 `ROR-vault` 하위 폴더는 건드리지 않는다.
- 삭제: 기록을 지우면 사이트의 값이 지워진다. 폴더의 원본은 이용자 것이므로 사이트가 지우지 않고, 그렇다고 화면에 적는다.

### 5.3 읽기 규칙 (새 파일 `site/assets/ror-read.js`)

화면·저장과 떨어진 순수 함수 묶음으로 만든다. 브라우저와 Node 시험 양쪽에서 쓴다.

```
RORRead.sources            미국 출처 목록 [{id, group, name, doc, how, url, types, fills}]
RORRead.guess(name, text)  → 출처 id 또는 null
RORRead.read(text, rows, sourceId, today) → { found: [{field, value, from, check}], hints: [{kind, words}] }
```

- `from`: 값을 읽은 글귀(앞뒤 40자 안팎). 확인 화면에만 쓰고 저장하지 않는다.
- `check`: 이용자가 꼭 봐야 하는 까닭이 있으면 그 낱말(`'image'`, `'guess'`).
- 값이 범위를 벗어나면(신용점수 300~850 밖, 음수 금액 등) 버린다.

출처와 채우는 칸:

| 출처 (받는 곳) | 문서 | 채우는 칸 | 읽는 방법 |
|---|---|---|---|
| 은행·카드 앱, 신용평가사 사이트 | 신용점수 화면 | credit | "FICO Score", "VantageScore", "credit score" 근처의 300~850 숫자 |
| IRS online account | Wage & Income transcript, Tax Return transcript | annualIncome | "Wages, tips, other compensation", "Adjusted gross income" 금액 |
| 고용주 | W-2 | annualIncome | 1번 칸 "Wages, tips, other compensation" |
| 은행 | 명세서(PDF), 거래내역(CSV) | deposits | "Ending balance", "Available balance", CSV의 Balance 열 마지막 값 |
| 증권사 | 잔고 화면, 보유내역(CSV) | invest | "Total account value", "Market value" 합계 |
| 가상자산 거래소 | 보유내역 | derivCoin | "Total balance", Market value 합계 |
| 건강보험사 포털, HealthCare.gov, Medicare.gov | 가입 확인, 보험증, 청구 내역 | coverage (확인 필요) | "Medicare", "Medicaid", 보험사 이름이 있는지로 후보를 고른다. 항상 `check:'guess'` |
| 병원 환자 포털 | 건강 요약, 진단 목록 | chronic2 (이용자가 고름) | 값을 정하지 않는다. 문서에서 찾은 병명 낱말을 `hints`로 보여 준다 |
| 주 DMV | 운전 기록 | accidents | 오늘부터 3년 안 날짜가 붙은 "accident", "collision", "crash" 줄 수 |
| 자동차보험사 | 보험 증권(declarations page) | carCover=0 | "Policy period"가 오늘을 포함하면. `check:'guess'` |

- 만성질환: `hints`에 쓸 병명 낱말 목록은 통계가 쓰는 정의에서 가져와야 한다. AHRQ MEPS가 "만성질환"으로 세는 질환 목록을 계획 단계에서 원문으로 확인해 넣고, 확인하지 못하면 낱말 찾기 없이 "문서를 보고 직접 고르세요"로만 둔다. 추측한 병명 목록은 쓰지 않는다.
- 문서 낱말은 공개된 양식의 표기(IRS 양식 칸 이름 등)를 근거로 한다. **실제 이용자 문서로 시험하지는 못한다.** 기관마다 표기가 달라 못 읽는 문서가 있을 것이고, 그때는 빈칸으로 두고 이용자가 적는다.
- `ror-files.js`의 미국 쪽 `extract`·`guessSource`·출처 목록은 `ror-read.js`로 옮긴다. 한국어 쪽은 그대로 둔다.

### 5.4 확인 화면

- 출처 고르기(자동으로 짐작한 것을 미리 선택).
- 채울 수 있는 칸마다: 칸 이름, 값(고칠 수 있음), "Read from: …글귀…". 못 읽은 칸은 빈칸.
- 숫자 칸은 숫자 입력, 고르는 칸(coverage, chronic2, carCover)은 2단계 화면과 같은 선택지.
- 화면 캡처로 읽은 값에는 "Read from an image. Check each digit."를 붙인다.
- `check:'guess'` 값에는 "Our best guess from the document. Please confirm."을 붙이고, 이용자가 그 칸을 건드리기 전에는 저장 대상에서 뺀다.
- chronic2에는 찾은 병명 낱말을 나열하고 "None or one / Two or more"를 이용자가 고른다. 미리 고르지 않는다.
- "Apply to Stage 2"를 누르면 확인한 값만 `state.s2`에 들어간다. 이미 값이 있는 칸은 "지금 720 → 새 값 742"처럼 바뀌는 것을 보여 준다.

### 5.5 화면 캡처 글자 인식

- 도구: tesseract.js 7.0.0 (브라우저 안에서 도는 공개 글자 인식 도구). 브라우저에 내장된 글자 인식(TextDetector)은 실험 기능이라 일반 방문자에게는 쓸 수 없다.
- 받는 것과 크기(jsDelivr 파일 목록 기준): 본체 약 0.06MB, 작업 스크립트 약 0.11MB, 인식 엔진 약 3.9MB, 영어 자료 약 3.0MB. 합쳐 약 7MB. 이용자가 화면 캡처를 처음 넣을 때만 받고, 그 전에 "Reading images needs a one-time download of about 7 MB"라고 알리고 계속할지 묻는다.
- 받는 곳(우리 판단): jsDelivr에서 버전을 고정해 받는다(`tesseract.js@7.0.0`, `tesseract.js-core@7.0.0`, `@tesseract.js-data/eng@1.0.0`의 `4.0.0_best_int`). 주소는 기본값에 맡기지 않고 `workerPath`, `corePath`(폴더), `langPath`(폴더)로 직접 준다. jsDelivr는 이미 글꼴·아이콘에 쓰고 있고 처리방침 7절에 적혀 있다. 이미지는 jsDelivr로 가지 않는다(도구 파일만 내려온다). 대안은 우리 서버에 파일을 두는 것인데, 저장소가 7MB 넘게 커지고 내려받기 허락이 필요해 이번에는 하지 않는다.
- 부르는 순서: `Tesseract.createWorker('eng', 1, {workerPath, corePath, langPath})` → `worker.recognize(blob)` → `data.text` → `worker.terminate()`. 여러 장이면 worker 하나로 차례로 읽고 끝에 한 번 닫는다.
- 큰 이미지: 도구가 크기를 줄여 주지 않고 메모리를 돌려주지 않는다고 알려져 있다. 넣기 전에 긴 변이 2,400px을 넘으면 canvas로 줄인다(2,400은 우리가 정한 값이고, 미리보기에서 본보기 캡처로 읽히는지 확인한다). 20MB를 넘는 이미지는 받지 않는다.
- 실패 처리: 도구를 받지 못했거나(오프라인), 읽는 데 60초를 넘겼거나, 글자를 못 찾으면 "Couldn’t read this image. Paste the text or enter the numbers yourself."를 보여 주고 확인 화면을 빈칸으로 연다.
- 아이폰 사파리·안드로이드 크롬에서 이 도구가 잘 도는지에 대한 공식 문서는 찾지 못했다. 서버에 올리기 전 실제 휴대폰에서 확인하는 일은 운영자에게 부탁한다.
- 폴더 연결: MDN 자료로는 데스크톱 크롬 86 이상(엣지 포함), 안드로이드 크롬 132 이상에서 되고 사파리·파이어폭스는 안 된다. 다시 방문하면 권한을 다시 물어야 할 수 있다(크롬 122부터 "방문할 때마다 허용"을 고를 수 있음). 지금 코드가 이미 `queryPermission`/`requestPermission`으로 처리한다.

### 5.6 안내 (어디서 받나요)

출처마다 문서 이름, 받는 순서 한 줄, 공식 사이트 링크(새 탭)를 보여 준다. 링크는 정부·공공 사이트와 이용자 자신의 은행·보험사 포털 안내만 쓴다. 특정 민간 회사 이름을 권하지 않는다.

### 5.7 문구와 약속

- 보관함 첫 줄: "Your records stay in your own folder. We read them on this device and keep only the numbers you confirm."
- 개인정보 처리방침과 자료 영수증 문구가 새 동작(사본을 만들지 않음, 글자 인식 도구를 받는 곳)과 맞는지 확인하고 다르면 고친다.

## 6. 시험

- `tools/us/read-us.test.js`: 출처별로 직접 만든 본보기 글(공개 양식 표기를 따름)에서 값과 글귀를 읽는지, 범위 밖 값을 버리는지, 3년 넘은 사고를 세지 않는지, coverage가 항상 확인 필요로 나오는지, chronic2 값을 정하지 않는지.
- `tools/us/files-page.test.js`: 새 기록이 브라우저 안에 사본을 쓰지 않는지, 저장하는 기록에 글귀·원문이 없는지, 확인 필요 값이 건드리기 전에는 빠지는지, 한국어 목록이 바뀌지 않았는지.
- 미리보기 화면에서: 본보기 PDF·붙여넣기·캡처 한 장씩 넣어 확인 화면과 2단계 반영을 본다. 글자 인식은 실제 브라우저에서만 확인할 수 있다.

## 7. 남는 위험

- 실제 문서 표기가 달라 읽지 못하는 경우가 많을 수 있다. 서버에 올린 뒤 "못 읽었어요" 비율을 알 방법이 없다(문서를 보지 않으므로). 이용자 제보에 기대야 한다.
- 글자 인식이 숫자를 틀리게 읽을 수 있다. 확인 화면이 유일한 방어선이다.
- 폴더 연결은 일부 브라우저에서만 된다. 나머지에서는 "원본은 폴더에"가 안내 문구일 뿐 사이트가 확인하지 못한다.

## 8. 점검 뒤 정한 것 (앞 절과 다르면 이 절이 우선)

처음 보는 개발자의 눈으로 점검받고 정한 것이다. "우리 판단"은 운영자가 바꿀 수 있다.

코드와 맞춘 것
- `extract`와 `guessSource`는 한국·미국이 한 함수에 섞여 있다. 미국 규칙을 새로 `ror-read.js`에 쓰고, `ror-files.js`는 영어 화면일 때 `RORRead`를 부른다. 한국어 화면일 때의 `extract`·`guessSource`·목록은 그대로 둔다. 저장 방식(5.2)과 확인 화면은 한 벌이라 두 언어에 똑같이 적용된다. staywith.tech는 영어 화면만 내보낸다.
- 출처 id는 지금 것(`tax_income`, `bureau`, `bank`, `broker`, `crypto`, `driving` 등)을 그대로 쓰고 새 것만 더한다. 저장된 기록의 출처 표시가 깨지지 않게 한다.
- 폴더 안 `ROR-vault/manifest.enc`도 더는 쓰지 않는다(지금은 저장할 때마다 쓴다).
- 이미 폴더를 연결한 이용자는 그 폴더를 그대로 쓴다(맨 위 파일을 읽음). 새로 연결할 때만 `StayWith records` 하위 폴더를 만들어 그 폴더를 연결한다.
- 예전 기록의 "Read again"은 브라우저 안 사본을 지우지 않는다(지금은 다시 읽은 뒤 지운다).
- 잠금: 파일·붙여넣기·캡처 모두 지금처럼 "내 정보 잠금"이 있어야 저장된다(`needKey`).
- 2단계 화면이 숨기는 칸(통계 표가 없는 칸)은 확인 화면에서도 숨긴다.
- `tools/us/card-words.test.js`가 확인하는 `cert:` 문구는 그대로 둔다.
- 보관함 문구(`lead`, `opfs`, `save`, 저장 위치 줄)를 새 동작에 맞게 고친다. "모두 지우기"에도 "폴더의 원본은 지우지 않아요"를 적는다.
- 백업 파일에 값 목록(`ror-files`, 암호화된 그대로)을 넣고 복원할 때 되살린다. 지금은 빠져 있어 복원하면 기록 목록이 사라진다.

우리 판단
- 붙여넣은 글자는 어디에도 남기지 않는다. 기록에는 `name:'Pasted text'`, `how:'paste'`만 남고 "Read again"은 없다. 붙여넣은 캡처 이미지는 파일로 넣은 이미지와 똑같이 다룬다(폴더가 연결돼 있으면 폴더에 복사할지 묻는다).
- 같은 칸에 값이 이미 있을 때: 잔액 칸(deposits, invest, derivCoin)과 annualIncome은 확인 화면에서 "Replace / Add to it"을 고르게 한다(계좌가 여럿이거나 W-2가 여럿인 경우). 나머지 칸은 바꾸기만 한다. "Use previous records"의 "칸마다 가장 새 값" 규칙은 없애고, 기록마다 확인해서 넣은 현재 값(`state.s2`)을 그대로 쓴다.
- annualIncome: 한 문서에 급여("Wages, tips, other compensation")와 조정총소득("Adjusted gross income")이 다 있으면 급여를 쓴다. 급여가 없을 때만 조정총소득을 쓰고 `check:'guess'`를 붙인다.
- coverage: 선택지가 나이에 따라 달라서 1단계를 마친 뒤에만 채운다. 그 전에는 "Answer Stage 1 first"로 둔다. 65세 미만에게는 Medicare 후보를 내지 않는다.
- 연결한 폴더의 자동 확인: 이미지 파일은 목록에만 올리고, 이용자가 고르기 전에는 글자 인식을 돌리지 않는다. "건너뛰기"한 파일은 이름과 크기를 기억해 다시 묻지 않는다.
- 만성질환 병명 낱말: 계획을 쓸 때 AHRQ MEPS 원문에서 목록을 확인한다. 확인되면 그 목록만 넣고 출처를 적는다. 확인되지 않으면 낱말 찾기를 빼고 시험은 "hints가 비어 있다"를 확인한다. 계획 문서에 둘 중 어느 쪽인지 적는다.

보안
- 문서·붙여넣기·글자 인식에서 온 글자(읽은 글귀, 병명 낱말, 파일 이름)는 화면에 넣을 때 반드시 `textContent`나 `I.esc`를 거친다. `el()`은 `innerHTML`을 쓰므로 그대로 넘기지 않는다. 시험: `<img onerror>`가 든 본보기 글을 읽혀도 태그가 만들어지지 않는다.
- 지금 cdnjs에서 받는 PDF·엑셀 읽기 스크립트에 무결성 값(`integrity`, `crossorigin`)을 붙인다.
- 글자 인식 도구를 어디서 받을지는 운영자가 정한다(9절).

시험을 분명히 한 것
- `files-page.test.js`는 다른 화면 시험처럼 `vm`으로 `ror-files.js`를 돌리고 OPFS·폴더·암호화·`RORLabs._`를 가짜로 준다.
- "읽은 글귀"는 값 앞뒤 40자씩으로 고정한다. 남지 않는다는 것은 "저장하는 기록과 `localStorage`에 없다"로 잰다.
- `guess()` 시험: 출처마다 본보기 파일 이름·첫머리로 맞는 id가 나오는지.
- 손으로 확인할 것과 합격 기준: (1) 본보기 캡처 3장(신용점수 화면, 은행 잔액, W-2)에서 값이 맞게 읽힌다. (2) 4,000px 넘는 이미지를 넣어도 화면이 멈추지 않고 결과나 실패 문구가 나온다. (3) 인터넷을 끊고 캡처를 넣으면 실패 문구가 나온다. (4) 실제 휴대폰 확인은 운영자 몫.
- 조언처럼 읽히지 않게: 새 문구에 "you should", "we recommend", "best"가 없다는 낱말 시험을 둔다(`wording.test.js`와 같은 방식).

## 9. 운영자가 정한 것 (2026-12-06)

글자 인식 도구는 **우리 서버에 둔다** (`site/assets/ocr/`). 공식 배포처(npm의 `tesseract.js@7.0.0`, `tesseract.js-core@7.0.0`, `@tesseract.js-data/eng@1.0.0`)에서 받아 저장소에 넣고, 받은 파일의 SHA-256을 `site/assets/ocr/SOURCES.md`에 적는다. 5.5의 "jsDelivr에서 받는다"는 이 결정으로 바뀐다. 문서를 읽는 동안 브라우저가 부르는 외부 서버는 PDF·엑셀 읽기 도구를 주는 cdnjs뿐이고, 거기에는 무결성 값을 붙인다.
