# 내 기록 읽기 (staywith.tech) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 파일·붙여넣기·화면 캡처에서 미국 2단계 값을 기기 안에서 읽어, 이용자가 확인한 값만 `state.s2`에 넣는다. 원본은 이용자 폴더에 두고 사이트는 값만 가진다.

**Architecture:** 읽기 규칙은 순수 함수 모듈 `ror-read.js`(브라우저·Node 공용). 이미지→글자는 `ror-ocr.js`(같은 서버의 tesseract.js를 필요할 때만 부름). `ror-files.js`는 화면과 저장만 맡고, 영어 화면일 때 `RORRead`를 쓴다. 계산 엔진과 2단계 입력 항목은 바꾸지 않는다.

**Tech Stack:** 빌드 없는 ES5 스크립트, `node --test tools/us`, `vm` 화면 시험, tesseract.js 7.0.0(자체 보관), pdf.js 3.11.174·xlsx 0.18.5(cdnjs, 무결성 값).

**Spec:** `docs/superpowers/specs/2026-12-06-records-reading-design.md` (8절·9절이 앞 절보다 우선)

## Global Constraints

- 문서 원문, 붙여넣은 글자, 이미지, 읽은 글귀(`from`)는 서버·`localStorage`·저장 기록에 남기지 않는다.
- 문서에서 온 글자는 화면에 `textContent` 또는 `I.esc`로만 넣는다. `el(tag, cls, html)`의 셋째 인자에 그대로 넘기지 않는다.
- 읽은 값은 확인 화면을 거쳐야만 `state.s2`에 들어간다. `check:'guess'` 값은 이용자가 그 칸을 건드리기 전에는 넣지 않는다.
- `ror-files.js`의 한국어 목록·`extract`·`guessSource`(KO 분기)는 글자 하나 바꾸지 않는다. `card-words.test.js`가 보는 `cert:` 문구도 그대로.
- 출처 id는 기존 것을 유지한다: `tax_income, health_ins, pension, employment, property, driving, bureau, bank, broker, card, insurance, carhistory, crypto, nav, health_app, screentime, telecom, sns`.
- 값의 뜻: `carCover` 0=Yes 1=No 2=운전 안 함. `coverage` 0=private 1=public 2=none 3=Medicare only 4=Medicare+private 5=Medicare+other public. `chronic2` 0=없음·1개 1=2개 이상. `credit` 300~850.
- 새 영어 문구에 "you should", "we recommend", "best"를 쓰지 않는다.
- 파일은 CRLF일 수 있다. 줄 끝을 유지한다.
- 커밋은 운영자가 말할 때만. 서버에 올리는 일은 이 계획 범위 밖이다(따로 허락받는다).
- 화면 버전 `20261206g` → `20261206h`, 캐시 이름 `staywith-v23` → `staywith-v24` (Task 6에서 한 번에).

## Review Focus

- 문서에 `<img onerror=...>` 같은 글자가 들어 있을 때 확인 화면에 태그가 생기지 않는다 → Task 4 시험.
- 금액에 `$1,234.56`, `(1,234.56)`(음수 표기), `1.234,56`가 섞여 올 때 엉뚱한 큰 수를 읽지 않는다 → Task 1 시험(음수·범위 밖은 버림).
- 같은 문서에 점수가 여러 개(FICO와 VantageScore, 점수 범위 "300-850" 표기) 있을 때 범위 표기를 점수로 읽지 않는다 → Task 1 시험.
- 잠금이 없는 이용자가 붙여넣기·캡처를 눌렀을 때 값이 조용히 사라지지 않고 잠금 만들기로 간다 → Task 3 시험.
- 예전 방식으로 저장된 기록(브라우저 안 암호화 사본)이 새 코드에서 목록에 보이고, 다시 읽어도 사본이 남는다 → Task 2 시험.

---

### Task 1: 읽기 규칙 `ror-read.js`

**Files:**
- Create: `site/assets/ror-read.js`
- Test: `tools/us/read-us.test.js`

**Interfaces:**
- Produces (UMD: 브라우저 `window.RORRead`, Node `module.exports`):
  - `sources`: `[{id, g, name, doc, how, url, types, fills}]` — `g`는 `'public'|'finance'|'private'`, `fills`는 2단계 칸 이름 배열, `url`은 공식 사이트 또는 `null`.
  - `fields`: `{credit, annualIncome, deposits, invest, derivCoin, accidents, carCover, coverage, chronic2}` → 영어 칸 이름.
  - `guess(name: string, text: string) → string|null` (출처 id)
  - `read(text: string, rows: any[][]|null, sourceId: string|null, opts: {today: Date, age: number|null, how: 'file'|'paste'|'image'}) → {found: [{field, value, from, check}], hints: [{kind, words}]}`
    - `from`: 값 앞뒤 40자씩(줄바꿈은 빈칸으로). `check`: `null | 'guess' | 'image'` (`how:'image'`이면 숫자 값에 `'image'`, 추측 값은 항상 `'guess'`).
    - 한 칸에 `found` 항목은 최대 하나.

- [ ] **Step 1: 실패하는 시험 쓰기** — `tools/us/read-us.test.js`. 본보기 글은 시험 파일 안에 직접 쓴다(공개 양식 표기).

```js
const R = require('../../site/assets/ror-read.js');
const T = new Date('2026-12-06T00:00:00Z');
const one = (text, src, o) => R.read(text, null, src, Object.assign({ today: T, age: 40, how: 'file' }, o));
const val = (r, f) => (r.found.find(x => x.field === f) || {}).value;

test('credit score: reads the score, not the range', () => {
  assert.equal(val(one('Your FICO® Score 8 is 742. Scores range from 300-850.', 'bureau'), 'credit'), 742);
  assert.equal(val(one('VantageScore 3.0\n715\nGood', 'bureau'), 'credit'), 715);
  assert.equal(val(one('Credit score range 300 to 850', 'bureau'), 'credit'), undefined);
  assert.equal(val(one('FICO Score 912', 'bureau'), 'credit'), undefined);
});
test('income: W-2 box 1 wins over adjusted gross income; AGI alone is a guess', () => {
  const both = one('1 Wages, tips, other compensation 62,400.00 ... Adjusted gross income: $58,100', 'tax_income');
  assert.equal(val(both, 'annualIncome'), 62400);
  const agi = one('Adjusted gross income: $58,100', 'tax_income').found[0];
  assert.deepEqual([agi.value, agi.check], [58100, 'guess']);
});
test('money: negative or bracketed amounts and nonsense are dropped', () => {
  assert.equal(val(one('Ending balance $12,345.67', 'bank'), 'deposits'), 12346);
  assert.equal(val(one('Ending balance ($1,200.00)', 'bank'), 'deposits'), undefined);
  assert.equal(val(one('Ending balance -$50.00', 'bank'), 'deposits'), undefined);
});
test('spreadsheet: bank takes the last balance, brokerage sums market value', () => {
  assert.equal(val(R.read('', [['Date', 'Description', 'Balance'], ['11/01', 'x', '1,000.00'], ['11/30', 'y', '2,500.10']], 'bank', { today: T, age: 40, how: 'file' }), 'deposits'), 2500);
  assert.equal(val(R.read('', [['Symbol', 'Market Value'], ['VTI', '10,000'], ['BND', '5,000.50']], 'broker', { today: T, age: 40, how: 'file' }), 'invest'), 15001);
  assert.equal(val(R.read('', [['Asset', 'Market Value'], ['BTC', '2,000']], 'crypto', { today: T, age: 40, how: 'file' }), 'derivCoin'), 2000);
});
test('driving record: only crashes dated in the last three years count', () => {
  const t = '03/14/2025 ACCIDENT - PROPERTY DAMAGE\n06/02/2021 COLLISION\n01/09/2024 SPEEDING';
  assert.equal(val(one(t, 'driving'), 'accidents'), 1);
  assert.equal(val(one('No accidents or convictions on record', 'driving'), 'accidents'), 0);
});
test('coverage and auto insurance are always guesses; Medicare is not offered under 65', () => {
  const c = one('Member ID 123 · Medicaid Managed Care Plan', 'health_ins').found[0];
  assert.deepEqual([c.field, c.value, c.check], ['coverage', 1, 'guess']);
  assert.equal(one('Medicare Summary Notice', 'health_ins', { age: 40 }).found.length, 0);
  assert.equal(val(one('Medicare Summary Notice', 'health_ins', { age: 70 }), 'coverage'), 3);
  assert.equal(one('Member ID 123', 'health_ins', { age: null }).found.length, 0);
  const a = one('Personal Auto Policy Declarations\nPolicy period: 08/01/2026 to 02/01/2027', 'insurance').found[0];
  assert.deepEqual([a.field, a.value, a.check], ['carCover', 0, 'guess']);
  assert.equal(one('Policy period: 01/01/2024 to 07/01/2024', 'insurance').found.length, 0);
});
test('chronic conditions are never decided by the reader', () => {
  const r = one('Active Problems: Essential hypertension; Type 2 diabetes mellitus', 'health_ins');
  assert.ok(!r.found.some(x => x.field === 'chronic2'));
  assert.deepEqual(r.hints, [{ kind: 'chronic', words: ['hypertension', 'diabetes'] }]);
  assert.deepEqual(one('Annual physical. No active problems.', 'health_ins').hints, []);
});
test('each value carries the words it was read from, 40 characters either side at most', () => {
  const f = one('x'.repeat(100) + ' FICO Score 742 ' + 'y'.repeat(100), 'bureau').found[0];
  assert.ok(f.from.includes('742') && f.from.length <= 3 + 80 + 20);
});
test('values read from an image are marked', () => {
  assert.equal(one('FICO Score 742', 'bureau', { how: 'image' }).found[0].check, 'image');
});
test('a source only fills its own fields; no source reads everything it can', () => {
  assert.equal(val(one('FICO Score 742 Ending balance $900', 'bank'), 'credit'), undefined);
  assert.equal(val(one('FICO Score 742', null), 'credit'), 742);
});
test('guess: file name and first words pick the source', () => {
  const g = (n, t) => R.guess(n, t || '');
  assert.equal(g('w2-2025.pdf', 'Form W-2 Wage and Tax Statement'), 'tax_income');
  assert.equal(g('statement.pdf', 'FICO Score'), 'bureau');
  assert.equal(g('driving-record.pdf', 'Motor Vehicle Record'), 'driving');
  assert.equal(g('positions.csv', 'Symbol,Market Value'), 'broker');
  assert.equal(g('eob.pdf', 'Explanation of Benefits'), 'health_ins');
  assert.equal(g('photo.png', ''), null);
});
test('every source has an https official link or none, and fills only known fields', () => {
  R.sources.forEach(s => { assert.ok(s.url === null || /^https:\/\//.test(s.url), s.id); s.fills.forEach(f => assert.ok(R.fields[f], s.id + ' ' + f)); });
  ['tax_income', 'bureau', 'bank', 'broker', 'crypto', 'driving', 'health_ins', 'insurance'].forEach(id => assert.ok(R.sources.some(s => s.id === id), id));
});
```

- [ ] **Step 2: 돌려서 실패 확인** — Run: `node --test tools/us/read-us.test.js` · Expected: FAIL (`Cannot find module ... ror-read.js`)
- [ ] **Step 3: `ror-read.js` 구현**
  - 금액 읽기 `money(str)`: `$`·쉼표 제거, 괄호나 `-`가 붙으면 `null`, 반올림 정수. 0 미만·1e9 초과는 `null`.
  - 신용점수: `(FICO|VantageScore|credit score)` 뒤 60자 안에서 300~850인 3자리 수를 찾되, 바로 앞뒤가 `-`·`to`·`–`로 다른 3자리 수와 이어진 것(범위 표기)은 건너뛴다.
  - 날짜: `MM/DD/YYYY`와 `YYYY-MM-DD`. 사고는 `accident|collision|crash`가 있는 줄에서 날짜가 `today` 기준 3년 안인 줄 수. `no (accidents|collisions|crashes)`가 있고 해당 줄이 없으면 0.
  - coverage 추측: `age==null`이면 없음. 65 이상: `medicare` 있고 `medicaid` 있으면 5, `medicare advantage|medigap|supplement` 있으면 4, 그 밖 `medicare`면 3. 65 미만: `medicaid|chip`이면 1, `health_ins` 출처에서 `member id|group (number|no)`가 있고 medicaid·medicare가 없으면 0. 그 밖에는 없음.
  - carCover: `insurance` 출처에서 `auto|automobile|vehicle`과 `policy period: A to B`가 있고 `today`가 그 사이면 0.
  - `sources`의 `url`: `tax_income` `https://www.irs.gov/payments/online-account-for-individuals`, `bureau` `https://www.annualcreditreport.com/`, `health_ins` `https://www.healthcare.gov/`, `driving` `https://www.usa.gov/motor-vehicle-services`, `employment` `https://www.dol.gov/general/topic/unemployment-insurance`, `pension` `https://www.ssa.gov/myaccount/`; 나머지 `null`. (앞 다섯은 `ror-onboard.js:123`에 이미 있는 주소다.)
  - `hints`: 계획 끝의 "만성질환 낱말" 절의 20개 질환 낱말을 찾는다(대소문자 무시, 낱말 경계). 찾은 낱말을 목록 순서대로 `[{kind:'chronic', words}]`로 돌려주고, 없으면 `[]`. 출처가 `health_ins`·`health_app`이거나 출처가 없을 때만 찾는다.
- [ ] **Step 4: 통과 확인** — Run: `node --test tools/us/read-us.test.js` · Expected: PASS
- [ ] **Step 5: 전체 시험** — Run: `node --test tools/us` · Expected: 전부 PASS

### Task 2: 저장 방식 바꾸기 (원본은 폴더에, 사이트는 값만)

**Files:**
- Modify: `site/assets/ror-files.js` (저장·폴더·보관함 목록), `site/assets/ror-onboard.js:672-673` (`downloadBackup`, `restoreBackup`), `site/index.html` (`data-load`에 `ror-read.js`를 `ror-files.js` 앞에)
- Test: `tools/us/files-page.test.js`

**Interfaces:**
- Consumes: `RORRead.sources`, `RORRead.fields` (Task 1)
- Produces:
  - 기록 모양 `{id, name, size, source, at, how: 'file'|'paste'|'image', values, inFolder: boolean, stored?: true}` (`stored`는 예전 기록에만 있음)
  - `RORFiles._test = {saveRecord(rec, fileOrNull, copyToFolder) → Promise, skipFile(name, size), isKnown(name, size) → boolean, linkFolder(parentHandle) → Promise}` — 시험과 Task 3·4가 쓰는 안쪽 함수
  - `localStorage` `ror-files`: 암호화한 `{files: [...], skipped: ['name|size', ...]}`. 예전 값(배열)도 읽는다.
  - 백업 파일에 `files`(= `ror-files`의 암호문 그대로) 추가, 복원 시 되살림.

- [ ] **Step 1: 실패하는 시험 쓰기** — `actions-page.test.js`처럼 `vm`으로 `ror-read.js`와 `ror-files.js`를 차례로 돌린다. 가짜: `RORLabs._`(state.key = 가짜 열쇠, `ls`, `b64/unb64`, `el`, `open`, `toast`, `esc`, `mkNum`, `mkSel`, `setS2`, `persist`), `crypto.subtle`(encrypt/decrypt는 바이트를 그대로 돌려주는 가짜), OPFS(`navigator.storage.getDirectory` → 쓰기를 기록하는 가짜 폴더), `showDirectoryPicker`(쓰기를 기록하는 가짜 핸들).

```js
test('a new record keeps values only: nothing is written to browser storage', async () => {
  await F.saveRecord(rec({ values: { credit: 742 } }), file('score.pdf'), false);
  assert.deepEqual(opfsWrites, []);
});
test('with a linked folder and a yes, the original goes into the folder as it is', async () => {
  await F.linkFolder(parent); await F.saveRecord(rec({}), file('score.pdf', 'RAW'), true);
  assert.deepEqual(folderWrites, [['StayWith records/score.pdf', 'RAW']]);
});
test('a new link makes a StayWith records folder and no ROR-vault, no manifest.enc', async () => {
  await F.linkFolder(parent); await F.saveRecord(rec({}), file('a.pdf'), false);
  assert.ok(parent.made.includes('StayWith records')); assert.ok(!parent.made.includes('ROR-vault'));
  assert.ok(!folderWrites.some(w => /manifest\.enc|\.enc$/.test(w[0])));
});
test('the saved record holds no words from the document', async () => {
  await F.saveRecord(rec({ values: { credit: 742 }, from: 'FICO Score 742', text: 'whole text' }), null, false);
  const saved = JSON.stringify(decode(stored['ror-files']));
  assert.ok(!/FICO|whole text/.test(saved)); assert.ok(/"credit":742/.test(saved));
});
test('a skipped file is remembered and not offered again', async () => {
  F.skipFile('old.png', 10); assert.equal(F.isKnown('old.png', 10), true); assert.equal(F.isKnown('new.png', 10), false);
});
test('records saved the old way are still listed, and reading one again keeps its browser copy', async () => { /* stored['ror-files'] = old array form with stored:true; open vault; press Read again → opfsRemoved is empty */ });
test('the backup carries the record list and restore brings it back', () => { /* source check on ror-onboard.js: downloadBackup has files:ls('ror-files'); restoreBackup has ls('ror-files',d.files) */ });
test('the Korean catalogue and rules in the file are unchanged', () => { /* sha256 of the text between "var CAT = KO ? {" and "} : {" equals the value recorded from git HEAD; same for the KO lines of URLS */ });
```

- [ ] **Step 2: 실패 확인** — Run: `node --test tools/us/files-page.test.js` · Expected: FAIL (`F.saveRecord is not a function`)
- [ ] **Step 3: 구현**
  - `renderConfirm`의 저장 부분을 `saveRecord(rec, file, copyToFolder)`로 뽑는다: OPFS·`ROR-vault` 쓰기를 없애고, `copyToFolder`이고 폴더가 `granted`면 원본 바이트를 `file.name`으로 쓴다(같은 이름이 있으면 `name (2).ext`). `rec`에서 `{id,name,size,source,at,how,values,inFolder}`만 골라 저장한다.
  - `saveManifest`: 폴더에 `manifest.enc`를 쓰지 않는다. 저장 형식 `{files, skipped}`.
  - `folderLink`: 고른 폴더 안에 `StayWith records`를 만들고 **그 하위 폴더 핸들**을 `idb`에 넣는다. 이미 저장된 핸들은 그대로 쓴다. `folderDir()`은 연결된 핸들 자체를 돌려준다.
  - `folderScan`: `skipped`와 기록에 있는 `name|size`는 건너뛴다.
  - 보관함 목록: `stored` 기록의 "Read again"은 OPFS에서 읽되 `removeFile`을 부르지 않는다. `inFolder` 기록은 폴더에서 이름으로 읽는다. 둘 다 아니면 버튼 없음.
  - 영어 `CAT.sources`·`CAT.fields`는 `RORRead`에서 가져온다(`KO`가 아닐 때). 영어 문구: `lead` → "Your records stay in your own folder. We read them on this device and keep only the numbers you confirm.", `opfs` 줄 삭제, `save` → "Apply to Stage 2", 삭제 확인에 "The original file in your folder is not deleted."
  - `ror-onboard.js`: `downloadBackup`의 `data`에 `files:ls('ror-files')||null`, `restoreBackup` 두 갈래 모두 `if(d.files)ls('ror-files',d.files);`. `T.delBody`(영어)에 "Files in your own folder are not touched." 덧붙임.
- [ ] **Step 4: 통과 확인** — Run: `node --test tools/us/files-page.test.js` · Expected: PASS
- [ ] **Step 5: 전체 시험** — Run: `node --test tools/us` · Expected: 전부 PASS

### Task 3: 붙여넣기와 화면 캡처

**Files:**
- Create: `site/assets/ror-ocr.js`, `site/assets/ocr/` (tesseract 파일), `site/assets/ocr/SOURCES.md`
- Modify: `site/assets/ror-files.js` (버튼 세 개, 붙여넣기 창, 이미지 처리, `paste` 이벤트), `site/index.html` (`data-load`에 `ror-ocr.js`)
- Test: `tools/us/ocr.test.js`, `tools/us/files-page.test.js`에 추가

**Interfaces:**
- Consumes: `RORRead.read`, `RORRead.guess`; Task 2의 `saveRecord`
- Produces:
  - `window.ROROcr = {PATHS: {main, worker, core, lang}, MAX_SIDE: 2400, MAX_BYTES: 20*1024*1024, TIMEOUT_MS: 60000, fit(w, h) → {w, h}, toText(blob) → Promise<string>}` — `toText`는 실패하면 `Error('ocr-load'|'ocr-timeout'|'ocr-size')`로 거절.
  - `RORFiles.addText(text)`, `RORFiles.addImage(blob, name)` — 둘 다 `needKey`를 거친 뒤 확인 화면을 연다.

- [ ] **Step 1: 도구 파일 받기** — 스크래치패드의 새 빈 폴더에서 `npm pack tesseract.js@7.0.0 tesseract.js-core@7.0.0 @tesseract.js-data/eng@1.0.0`(설치 스크립트를 돌리지 않는다)로 받아 풀고, 다음만 `site/assets/ocr/`로 복사한다: `tesseract.min.js`, `worker.min.js`, `core/tesseract-core-lstm.wasm.js`, `core/tesseract-core-simd-lstm.wasm.js`, `core/tesseract-core-relaxedsimd-lstm.wasm.js`, `lang/eng.traineddata.gz`(`4.0.0_best_int`). 각 파일의 SHA-256·크기·출처 패키지·라이선스(Apache-2.0)를 `SOURCES.md`에 적는다. 받은 파일은 실행하지 않는다.
- [ ] **Step 2: 실패하는 시험 쓰기**

```js
/* tools/us/ocr.test.js */
test('the reader comes only from this site', () => { Object.values(O.PATHS).forEach(p => assert.ok(p.startsWith('/assets/ocr/'), p)); assert.ok(!/https?:\/\//.test(src)); });
test('every file the reader needs is in the repository with the recorded hash', () => { /* each path in SOURCES.md exists under site/assets/ocr and its sha256 matches */ });
test('a large picture is scaled so its longer side is 2400', () => { assert.deepEqual(O.fit(4800, 2400), { w: 2400, h: 1200 }); assert.deepEqual(O.fit(1170, 2532), { w: 1109, h: 2400 }); assert.deepEqual(O.fit(800, 600), { w: 800, h: 600 }); });
test('a picture over 20 MB is refused before anything is loaded', async () => { await assert.rejects(O.toText({ size: 21 * 1024 * 1024 }), /ocr-size/); assert.equal(loaded.length, 0); });
/* files-page.test.js */
test('pasted text goes through the same reader and leaves no file name behind but "Pasted text"', async () => { /* addText('FICO Score 742') → confirm screen shows 742; after apply, record {name:'Pasted text',how:'paste',inFolder:false} */ });
test('without a lock, paste and screenshot lead to making one, and nothing is applied', () => { /* state.key=null → openSetup called, state.s2 unchanged */ });
test('a picture found in the linked folder is listed but not read until chosen', async () => { /* folderScan returns a png → ROROcr.toText not called */ });
test('when the picture cannot be read the confirm screen opens empty with the plain message', async () => { /* toText rejects → note text is the failure sentence, inputs empty */ });
```

- [ ] **Step 3: 실패 확인** — Run: `node --test tools/us/ocr.test.js tools/us/files-page.test.js` · Expected: FAIL (`ror-ocr.js` 없음, `addText` 없음)
- [ ] **Step 4: 구현**
  - `ror-ocr.js`: `toText(blob)` = 크기 검사 → `createImageBitmap`으로 크기 확인, 필요하면 `canvas`로 `fit` 크기에 그려 PNG blob → `loadScript(PATHS.main)` → `Tesseract.createWorker('eng', 1, {workerPath: PATHS.worker, corePath: PATHS.core, langPath: PATHS.lang})` → `recognize` → `terminate`(성공·실패 모두). `TIMEOUT_MS` 넘으면 `terminate` 후 `ocr-timeout`. `PATHS.core`·`PATHS.lang`은 폴더 주소(끝에 `/` 없음).
  - `ror-files.js`: 보관함 아래 버튼을 "Add a file" / "Paste text" / "Add a screenshot"으로. 붙여넣기 창은 `textarea` 하나와 "Read it" 버튼. 캡처는 처음 한 번 "Reading images needs a one-time download of about 7 MB. Continue?"를 묻고(`ls('ror-ocr-ok',1)`로 기억), 읽는 동안 "Reading the image…". 보관함이 열려 있을 때 `document`의 `paste` 이벤트에서 이미지가 오면 `addImage`, 글자가 오고 입력 칸에 초점이 없으면 `addText`.
  - 실패 문구: "Couldn’t read this image. Paste the text or enter the numbers yourself."
  - 글자 없는 PDF(`pdfText` 결과에서 글자 수 < 20): "No text found in this PDF. Try a screenshot of the page instead."
  - `importOne`은 `{text, rows, how}`를 만들어 `KO`가 아니면 `RORRead.guess`·`RORRead.read`로 넘긴다(`opts.age`는 `state.s1 ? +state.s1.age : null`).
- [ ] **Step 5: 통과 확인** — Run: `node --test tools/us` · Expected: 전부 PASS

### Task 4: 확인 화면

**Files:**
- Modify: `site/assets/ror-files.js` (`renderConfirm`, `applyValues`, `usePrevious`)
- Test: `tools/us/files-page.test.js`에 추가

**Interfaces:**
- Consumes: `RORRead.read` 결과 `{found, hints}`, `I.T.s2Groups`·`I.T.s2Cov`(2단계 선택지), `I.engine`/`I.usData`로 숨길 칸 판단(2단계 화면 `ror-onboard.js:594-600`과 같은 조건)
- Produces: `RORFiles._test.confirm(result, src, how) → {rows: [{field, input, from, check, touched}], apply(mode) }` — 화면이 쓰는 것과 같은 객체를 시험이 직접 다룬다.

- [ ] **Step 1: 실패하는 시험 쓰기**

```js
test('each value shows the words it came from, as text', () => { /* from '<img src=x onerror=alert(1)> FICO Score 742' → the row node has no child tag named img and its text contains '<img' literally */ });
test('a guess is not applied until the visitor touches it', () => { /* coverage guess 1: apply() → state.s2.coverage undefined; touch then apply → 1 */ });
test('a value read from an image carries the digit warning', () => { /* row text includes 'Check each digit' */ });
test('an existing balance can be replaced or added to; other fields only replace', () => { /* s2.deposits 1000 + found 500: mode 'add' → 1500, 'replace' → 500; credit has no add choice */ });
test('the row shows what will change', () => { /* s2.credit 720, found 742 → text includes '720' and '742' */ });
test('choice fields use the Stage 2 choices; coverage waits for Stage 1', () => { /* no s1 → coverage row says 'Answer Stage 1 first' and has no input */ });
test('chronic conditions: nothing is preselected', () => { /* health source → chronic2 row exists with empty selection even when hints are present */ });
test('fields the Stage 2 form hides are hidden here too', () => { /* stub usData without a credit table → no credit row */ });
test('use previous records computes with what was confirmed, not newest-per-field', () => { /* two records deposits 1000 then 500 added → state.s2.deposits stays 1500 after usePrevious */ });
```

- [ ] **Step 2: 실패 확인** — Run: `node --test tools/us/files-page.test.js` · Expected: 새 시험 FAIL
- [ ] **Step 3: 구현**
  - 줄마다: 칸 이름, 입력(숫자 `I.mkNum` 또는 선택 `I.mkSel`), `Read from: …`(`textContent`), 표시 문구 — `check:'image'` "Read from an image. Check each digit.", `check:'guess'` "Our best guess from the document. Please confirm."
  - 이미 값이 있으면 "Now 720 → 742". `deposits|invest|derivCoin|annualIncome`에는 "Replace / Add to it" 선택(기본 Replace).
  - `apply`: `touched || check !== 'guess'`이고 값이 비어 있지 않은 줄만. 기록의 `values`에는 적용된 최종 값을 넣는다.
  - `usePrevious`: 기록을 다시 합치지 않고 `state.s2`로 바로 `I.computeStage2`.
  - 출처를 바꾸면 `RORRead.read`를 다시 돌리고 줄을 다시 그린다(이용자가 건드린 줄의 값은 유지).
- [ ] **Step 4: 통과 확인** — Run: `node --test tools/us` · Expected: 전부 PASS

### Task 5: 안내·무결성·문구

**Files:**
- Modify: `site/assets/ror-files.js` (`openGuide`, `openCert`, `loadScript`, `pdfText`, `sheetRows`), `tools/legal/privacy.html` → `node tools/build-legal.js`로 `site/privacy.html` 갱신
- Test: `tools/us/files-page.test.js`, `tools/us/wording.test.js`에 추가

- [ ] **Step 1: 실패하는 시험 쓰기**

```js
test('reader scripts from cdnjs carry an integrity value, and the PDF worker is fetched with one', () => { /* source: every cdnjs URL in ror-files.js sits in a call that passes a 'sha512-' value; workerSrc is never set to a bare https URL */ });
test('the English guide links each source to its official page in a new tab without an opener', () => { /* open guide in vm → anchors have rel 'noopener noreferrer' and href from RORRead.sources */ });
test('new wording gives no advice', () => { /* English strings of ror-files.js and ror-read.js: no /you should|we recommend|\bbest\b/i except 'best guess' */ });
test('the privacy page says what reading a record does', () => { /* site/privacy.html includes 'read on your device' and 'not sent to our server' in the section on records */ });
```

- [ ] **Step 2: 실패 확인** — Run: `node --test tools/us` · Expected: 새 시험 FAIL
- [ ] **Step 3: 구현**
  - 무결성 값은 `https://api.cdnjs.com/libraries/pdf.js/3.11.174?fields=sri`, `.../xlsx/0.18.5?fields=sri`에서 읽어 넣는다. `loadScript(src, sri)`가 `integrity`·`crossOrigin='anonymous'`를 붙인다. PDF 작업 스크립트는 `fetch(url, {integrity})` → Blob 주소 → `workerSrc`.
  - 영어 안내: 출처마다 문서 이름·받는 순서·`url` 링크(없으면 "Use your provider’s app or website."). `openCert`의 영어 쪽도 같은 목록을 쓴다(`cert:` 문구는 그대로).
  - 처리방침에 문단 추가: 기록(파일·붙여넣기·캡처)은 기기에서 읽고 서버로 보내지 않으며, 사이트가 기기에 두는 것은 확인한 값과 파일 이름, 이미지 읽기 도구는 이 사이트에서 내려받는다는 내용. 7절의 "file-reading libraries"는 cdnjs에만 해당하게 고친다.
- [ ] **Step 4: 통과 확인** — Run: `node --test tools/us` · Expected: 전부 PASS

### Task 6: 버전·설명서·미리보기 확인

**Files:**
- Modify: `site/index.html`, `site/biz-admin.html`, `site/business.html`, `site/feed-admin.html`, `site/ideas-admin.html`, `site/sw.js`, `tools/us/feed-page.test.js`, `tools/us/link-page.test.js` (버전 문자열), `docs/staywith-site-manual.html`

- [ ] **Step 1:** `20261206g` → `20261206h`, `staywith-v23` → `staywith-v24`로 한 번에 바꾼다. Run: `node --test tools/us` · Expected: 전부 PASS
- [ ] **Step 2:** 미리보기(`node tools/dev-server.js`를 `.claude/launch.json`의 미리보기로)에서 확인한다. 본보기 자료는 스크래치패드에 직접 만든다(가짜 값).
  - 붙여넣기 "FICO Score 8: 742" → 확인 화면에 742와 글귀 → 적용 → 2단계 화면 신용점수 칸이 742.
  - 본보기 PDF(은행 명세서 글)와 CSV(보유내역) → 값이 맞다.
  - 본보기 캡처 3장(신용점수, 은행 잔액, W-2 글자를 그린 PNG) → 값이 맞다. 4,800px 이미지 → 멈추지 않는다. 네트워크 요청에 `/assets/ocr/` 밖의 주소가 없다.
  - 콘솔 오류 없음. 화면 캡처 한 장을 운영자에게 보낸다.
- [ ] **Step 3:** `docs/staywith-site-manual.html`에 새 동작(넣는 길 세 가지, 폴더, 읽는 칸, 확인 화면, 서버에 올리기 전이라는 표시)을 적는다.

## 만성질환 낱말 (계획 작성 시 확인한 결과)

엔진의 만성질환 통계는 AHRQ MEPS Statistical Brief #498(2017년 2월, 2014년 자료, https://meps.ahrq.gov/data_files/publications/st498/stat498.shtml)이다. 이 브리프는 "미 보건복지부(HHS) 작업반이 정한 만성질환 목록에 있는 질환을 그해에 두 개 이상 치료받은 경우"를 여러 만성질환으로 본다. 브리프가 적은 20개 질환:

hypertension, congestive heart failure, coronary artery disease, cardiac arrhythmias, hyperlipidemia, stroke, arthritis, asthma, autism spectrum disorder, cancer, chronic kidney disease, COPD, dementia (Alzheimer's 포함), depression, diabetes, hepatitis, HIV, osteoporosis, schizophrenia, substance abuse disorders (drug, alcohol).

- 이 목록은 조사 도구가 요약해 준 것을 옮긴 것이다. **Task 1 Step 3에서 코드에 넣기 전에 위 주소의 원문을 직접 열어 20개를 하나씩 대조한다.** 다르면 원문을 따르고 여기를 고친다. 원문을 열 수 없으면 낱말 찾기를 빼고 `hints`는 항상 `[]`로 한다(시험도 그에 맞춘다).
- 찾는 낱말은 목록의 이름과 흔한 다른 이름만 쓴다: `hypertension|high blood pressure`, `heart failure`, `coronary artery disease`, `arrhythmia|atrial fibrillation`, `hyperlipidemia|high cholesterol`, `stroke`, `arthritis`, `asthma`, `autism`, `cancer`, `chronic kidney disease`, `COPD|chronic obstructive`, `dementia|alzheimer`, `depression`, `diabetes`, `hepatitis`, `HIV`, `osteoporosis`, `schizophrenia`, `substance (use|abuse)|alcohol (use|abuse) disorder`. 돌려주는 낱말은 목록의 이름(예: `hypertension`)이다. 다른 이름은 우리가 고른 것이라고 코드 주석에 적는다.
- 화면 문구: "Words found in this document that are on the list the statistic uses: …. Count the conditions you are being treated for and choose." 사이트는 개수를 세어 고르지 않는다(문서에 과거 병력이나 가족력이 섞여 있을 수 있다).
