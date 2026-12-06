# Action Plan ("What you can do" + checkable list) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hand-set "Your most effective next step" line on staywith.tech with actions whose effect is the engine run again, and turn the existing list into one the visitor can tick off and come back to.

**Architecture:** One new browser module, `site/assets/ror-actions.js`, shaped like `ror-ask.js`: pure functions at the top (exported through `module.exports` for Node tests), then a page part that reads `window.RORLabs._`. `ror-onboard.js` loses its `acts` table, `actFor`, and its own list window; it calls into `window.RORActions`. The engine (`api/engine.js`, bundled in `ror-core.js`) is not changed.

**Tech Stack:** Plain ES5-style browser JavaScript, no dependencies. Tests are `node:test` files in `tools/us`, run with `node --test tools/us` (468 pass before this plan).

**Spec:** `docs/superpowers/specs/2026-12-06-action-plan-design.md`

## Global Constraints

- Every index or dollar change shown on screen is the difference of two engine runs. No hand-set effect figures anywhere.
- Number-moving actions are exactly two: `carIns` (carCover 1 → 0) and `healthCov` (coverage 2 → 0 or 1, under 65 only). Savings and speculative holdings are checks without numbers.
- Nothing new goes to the server. The list stays in `localStorage` key `ror-list`, outside the vault, and holds no index or input values.
- Wording: "In our model: index A → B". Never "You will save". Every number card carries the notice: "This is the difference the model sees between people who do and don't have this. It is not a promise about you, and it is not financial or medical advice."
- Every check item says: "This doesn't change your index. The model has no input for it."
- A check item ships only if its source page was opened during Task 3 and says what the item says. Unverified items are left out, even if an area ends with none.
- English and Korean strings are added together (the file carries both, as `ror-ask.js` does).
- No em dashes in page text. No `console.log`. Functions under 50 lines; `ror-actions.js` under 800 lines.
- Engine facts: `E.stage2(s1, s2)` needs an object for `s2` (use `{}`, never `null`). carCover: 0 yes, 1 no, 2 does not drive. coverage: 0 private, 1 public, 2 none, 3 to 5 Medicare.
- Any asset change bumps `?v=20261206d` → `20261206e` and `staywith-v20` → `staywith-v21` everywhere (`grep -rl` over `site` and `tools`, html and js).
- Do not commit, push or deploy. The owner approves each of those separately.

## Review Focus

- A visitor aged 65 or over: no `healthCov` card and no crash (their coverage codes are 3 to 5; there is no "none").
- A visitor who answers "I don't drive": no `carIns` card.
- A visitor with Stage 1 only who answers a card question: the answer is used for the preview and is not written to `state.s2`, `ror-s2` or the vault, and no Stage 2 result or sync happens.
- An old `ror-list` (arrays of `[title, text]`, some from the old `acts`, some from feed cards) and a version 2 backup file: both load without error; old dollar text from `acts` is dropped; feed items keep their text.
- A visitor who unticked "Save on this device": "I did this" changes the number for this visit and the sheet says the value is not kept.

---

### Task 1: Number-moving actions (pure)

**Files:**
- Create: `site/assets/ror-actions.js`
- Test: `tools/us/actions.test.js`

**Interfaces:**
- Consumes: `run(s1, s2)` supplied by the caller; in tests `const E = require('../../api/engine.js'); const run = (s1, s2) => E.stage2(s1, s2 || {});`
- Produces (all on `module.exports` and later on `root.RORActions`):
  - `INPUT_ACTIONS`: `[{ id:'carIns', area:'M3', field:'carCover', from:1, to:[0] }, { id:'healthCov', area:'M1', field:'coverage', from:2, to:[0,1], maxAge:64 }]`
  - `preview(id, s1, s2, run)` → `{ id, area, from, to, delta, elDelta, pick } | null`. Base is `run(s1, {...s2, [field]: from})`; candidates are one run per value in `to`; `pick` is the `to` value with the **smaller** drop; `from`/`to` are the two index values, `delta = to - from` (negative), `elDelta` the same for `el`. Null when the action does not exist, age is over `maxAge`, any run throws, a figure is not finite, or no candidate lowers the index.
  - `inputActions(s1, s2, run)` → array, biggest drop first. For each action: if `s2` has `field === from` → the `preview` object plus `known:true`; if the field is blank or `s2` is null → `{ id, area, known:false }`; any other value (already done, or carCover 2) → omitted. A `known` action whose preview is null is omitted. Known actions come first, biggest drop first; unknown ones follow in catalog order.
  - `creditRef(s1, s2, run)` → `{ from, to, points:40 } | null`: only when `s2.credit` is a number; compares `s2` with `credit + 40`; null when the index does not drop.

- [ ] **Step 1: Write the failing tests** in `tools/us/actions.test.js`. One fixed person: `const s1 = { country:'US', age:40, sex:'M', occ:0, health:2, income:5200, house:1, housing:3, assets:{ dep:2000, stock:0, deriv:0, coin:0 } };` and `const s2 = { credit:680, annualIncome:62400, workClass:0, tenure:3, chronic2:0, coverage:2, carCover:1, accidents:0, uiCovered:0 };`

```js
test('carIns preview equals two direct engine runs', () => {
  const p = A.preview('carIns', s1, s2, run);
  assert.equal(p.from, run(s1, { ...s2, carCover: 1 }).idx);
  assert.equal(p.to, run(s1, { ...s2, carCover: 0 }).idx);
  assert.ok(p.delta < 0 && p.elDelta < 0 && p.pick === 0);
});
test('healthCov previews the smaller of the private and public drops', () => {
  const p = A.preview('healthCov', s1, s2, run), base = run(s1, s2).idx;
  const drops = [0, 1].map(c => run(s1, { ...s2, coverage: c }).idx - base);
  assert.equal(p.delta, Math.max(...drops));          // closest to zero
  assert.equal(p.pick, drops[0] > drops[1] ? 0 : 1);
});
test('no healthCov at 65 or over, no carIns for someone who does not drive', () => {
  assert.equal(A.preview('healthCov', { ...s1, age: 65 }, s2, run), null);
  assert.ok(!A.inputActions(s1, { ...s2, carCover: 2 }, run).some(a => a.id === 'carIns'));
});
test('inputActions: known and sorted, unknown without numbers, done omitted', () => {
  const both = A.inputActions(s1, s2, run);
  assert.deepEqual(both.map(a => a.known), [true, true]);
  assert.ok(both[0].delta <= both[1].delta);
  assert.deepEqual(A.inputActions(s1, null, run).map(a => [a.id, a.known, a.delta]), [['carIns', false, undefined], ['healthCov', false, undefined]]);
  assert.deepEqual(A.inputActions(s1, { ...s2, carCover: 0, coverage: 0 }, run), []);
});
test('a run that throws or returns no number gives no card', () => {
  assert.equal(A.preview('carIns', s1, s2, () => { throw new Error('x'); }), null);
  assert.equal(A.preview('carIns', s1, s2, () => ({ idx: NaN, el: 1 })), null);
  assert.deepEqual(A.inputActions(s1, s2, () => ({ idx: 100, el: 1 })), []);   // no drop
});
test('creditRef is two engine runs 40 points apart, or nothing', () => {
  const c = A.creditRef(s1, s2, run);
  if (c) { assert.equal(c.from, run(s1, s2).idx); assert.equal(c.to, run(s1, { ...s2, credit: 720 }).idx); assert.ok(c.to < c.from); }
  assert.equal(A.creditRef(s1, { ...s2, credit: '' }, run), null);
  assert.equal(A.creditRef(s1, s2, () => ({ idx: 100, el: 1 })), null);
});
```

- [ ] **Step 2: Run** `node --test tools/us/actions.test.js`. Expected: FAIL, cannot find module `ror-actions.js`.
- [ ] **Step 3: Implement** the functions above in `site/assets/ror-actions.js` inside `(function (root) { 'use strict'; ... })(typeof window !== 'undefined' ? window : globalThis);`, with `if (typeof module !== 'undefined' && module.exports) { module.exports = {...}; return; }` placed before any page code, as `ror-ask.js:278` does. Copy inputs with `Object.assign({}, s2, patch)`; never mutate arguments.
- [ ] **Step 4: Run** `node --test tools/us/actions.test.js`. Expected: PASS, 6 tests. If the `healthCov` test fails because both coverage kinds do not lower the index for this person, that is a finding about the engine tables: stop and report it, do not change the test person to hide it.

### Task 2: The list (pure)

**Files:**
- Modify: `site/assets/ror-actions.js`
- Test: `tools/us/actions-list.test.js`

**Interfaces:**
- Produces:
  - Item: `{ id, kind:'input'|'check'|'note', title, note, area, added, done, doneAt }`. `id` is the catalog id, or `''` for notes. Key of an item: `id || title`.
  - `normalize(raw, legacyTitles)` → new array of items. `raw` may be anything from storage. An array entry `[title, text]` becomes `{ kind:'check', note:'' }` when `title` is in `legacyTitles`, else `{ kind:'note', note:text }`; `added:0, done:false, doneAt:0`. Objects with a string `title` pass through with missing fields defaulted. Everything else is dropped. Not an array → `[]`.
  - `add(list, item)` → `{ list, added }` (new array; `added:false` when the key already exists).
  - `setDone(list, key, done, now)` → new array; sets `done` and `doneAt` (`now` when done, `0` when not).
  - `remove(list, key)` → new array. `openCount(list)` → number of items not done.
  - `LEGACY_TITLES`: the nine English and nine Korean titles from the `acts` tables at `ror-onboard.js:68` and `:159`, copied verbatim before those tables are deleted in Task 4.

- [ ] **Step 1: Write the failing tests**

```js
const LEG = ['Cut driving time by 20%'];
test('old pairs: acts titles become checks without their dollar text, feed pairs keep theirs', () => {
  const out = A.normalize([['Cut driving time by 20%', '$900 ~ $1,400 less a year'], ['A post title', '38% of adults']], LEG);
  assert.deepEqual(out.map(x => [x.kind, x.title, x.note, x.done]), [['check', 'Cut driving time by 20%', '', false], ['note', 'A post title', '38% of adults', false]]);
});
test('garbage in storage does not break the list', () => {
  assert.deepEqual(A.normalize(null, LEG), []);
  assert.deepEqual(A.normalize([null, 3, [], ['only title'], { title: 5 }], LEG).map(x => x.title), ['only title']);
});
test('objects pass through with defaults', () => {
  assert.deepEqual(A.normalize([{ id: 'carIns', kind: 'input', title: 'Get auto insurance' }], LEG)[0],
    { id: 'carIns', kind: 'input', title: 'Get auto insurance', note: '', area: '', added: 0, done: false, doneAt: 0 });
});
test('add refuses a duplicate key and never mutates', () => {
  const a = [{ id: 'carIns', kind: 'input', title: 'Get auto insurance', note: '', area: 'M3', added: 1, done: false, doneAt: 0 }];
  const again = A.add(a, { id: 'carIns', kind: 'input', title: 'Other words' });
  assert.equal(again.added, false); assert.equal(again.list.length, 1);
  const more = A.add(a, { id: '', kind: 'note', title: 'A post title', note: 'x' });
  assert.equal(more.added, true); assert.equal(more.list.length, 2); assert.equal(a.length, 1);
});
test('setDone, remove and openCount', () => {
  let l = A.normalize([{ id: 'a', title: 'A' }, { id: '', title: 'B' }], LEG);
  const d = A.setDone(l, 'a', true, 1765000000000);
  assert.deepEqual([d[0].done, d[0].doneAt, l[0].done], [true, 1765000000000, false]);
  assert.equal(A.openCount(d), 1);
  assert.equal(A.setDone(d, 'a', false, 5)[0].doneAt, 0);
  assert.deepEqual(A.remove(d, 'B').map(x => x.title), ['A']);
});
test('LEGACY_TITLES holds the 18 old action titles', () => {
  assert.equal(A.LEGACY_TITLES.length, 18);
  assert.ok(A.LEGACY_TITLES.includes('Build a 3-month emergency fund') && A.LEGACY_TITLES.includes('비상자금 3개월치 만들기'));
});
```

- [ ] **Step 2: Run** `node --test tools/us/actions-list.test.js`. Expected: FAIL, `A.normalize is not a function`.
- [ ] **Step 3: Implement** the list functions. All return new arrays and new item objects.
- [ ] **Step 4: Run** the same command. Expected: PASS, 6 tests.

### Task 3: Check items with verified sources

**Files:**
- Modify: `site/assets/ror-actions.js` (`CHECKS`)
- Create: `docs/action-check-sources.md` (what was opened, when, and the sentence each item rests on)
- Test: `tools/us/actions-checks.test.js`

**Interfaces:**
- Produces: `CHECKS`: `[{ id, area, en, ko, org, url }]`; `checksFor(area)` → the items of one area.

Candidates to verify (wording may be tightened to match the page; none of these is confirmed yet):

| area | candidate | where to look |
|---|---|---|
| M1 Health | Use the preventive visits your plan covers at no cost | healthcare.gov preventive care |
| M2 Accidents | Check your home for fall hazards | cdc.gov falls (STEADI) |
| M3 Driving | Buckle up on every trip | nhtsa.gov seat belts |
| M4 Money | Start an emergency fund | consumerfinance.gov emergency fund |
| M4 Money | Understand the risk before trading options or crypto | investor.gov |
| M4 Money | Check your free credit reports | consumer.ftc.gov free credit reports |
| M5 Home | Test your smoke alarms every month | usfa.fema.gov smoke alarms |
| M6 Crime | Turn on multifactor sign-in | cisa.gov MFA |
| M7 Disaster | Build an emergency kit | ready.gov kit |
| M8 Mind | Save the 988 Lifeline number | 988lifeline.org or samhsa.gov |
| M9 Legal | Find free legal aid near you | usa.gov legal aid or lsc.gov |

- [ ] **Step 1: Verify each candidate.** Open the page (web-fetch agent or WebFetch). Keep the item only if the page is an official U.S. government (or, for 988, the official Lifeline) page, loads, and states the recommendation. Write one row per candidate in `docs/action-check-sources.md`: id, final wording, URL as opened, date, a quote under 15 words that supports it, or "dropped: reason". Do not include a page's text beyond that quote.
- [ ] **Step 2: Write the failing test**

```js
test('every check has an area, both languages, a named source and an https link', () => {
  assert.ok(A.CHECKS.length >= 1);
  for (const c of A.CHECKS) {
    assert.match(c.area, /^M[1-9]$/); assert.ok(c.id && c.en && c.ko && c.org);
    assert.match(c.url, /^https:\/\/[a-z0-9.-]+\.(gov|org)\//);
    assert.ok(!/[—]/.test(c.en + c.ko), c.id);
  }
  assert.equal(new Set(A.CHECKS.map(c => c.id)).size, A.CHECKS.length);
});
test('each check is recorded in the sources file as kept', () => {
  const doc = fs.readFileSync(path.join(__dirname, '../../docs/action-check-sources.md'), 'utf8');
  for (const c of A.CHECKS) assert.ok(doc.includes(c.id) && doc.includes(c.url), c.id);
});
test('checksFor filters by area', () => { for (const c of A.CHECKS) assert.ok(A.checksFor(c.area).includes(c)); assert.deepEqual(A.checksFor('M0'), []); });
```

- [ ] **Step 3: Run** `node --test tools/us/actions-checks.test.js`. Expected: FAIL, `A.CHECKS` undefined.
- [ ] **Step 4: Implement** `CHECKS` with the kept items only, and `checksFor`.
- [ ] **Step 5: Run** the same command. Expected: PASS, 3 tests.

### Task 4: Page part: list window, badge, result block; remove the hand-set line

**Files:**
- Modify: `site/assets/ror-actions.js` (page part, after the `module.exports` return)
- Modify: `site/assets/ror-onboard.js`: delete `acts` (lines 68, 159), `actSave`/`actPer` (69, 160), `actFor` (547-552); replace lines 579-581 (the `resAct` block) and `addToList`/`openList`/`updateListBadge` (768-776); `downloadBackup` (687) `v:2` → `v:3`; `restoreBackup` (688) and the start-up badge call (893)
- Test: `tools/us/actions-page.test.js` (string tests plus a `vm` stand-in, as `tools/us/ask-page.test.js:58-78` does)

**Interfaces:**
- Consumes: Tasks 1 to 3; `window.RORLabs._` (`state`, `T`, `el`, `open`, `close`, `toast`, `ls`, `cur`, `esc`, `setS2`, `persist`, `computeStage2`, `keptS2`), `window.RORLabs.engine`, `window.RORLabs.openStage2`.
- Produces on `root.RORActions`: `resultBlock(r)` → DOM node for the result screen; `areaBlock(k)` → DOM node for Task 5; `addNote(title, note)`; `adopt()` (normalize `state.list`, save, refresh badge); `openList()`; `badge()`.
- In `ror-onboard.js`: `function addToList(t, n) { if (window.RORActions) window.RORActions.addNote(t, n); }`; the result screen appends `window.RORActions ? window.RORActions.resultBlock(r) : null` where the `resAct` block was; `restoreBackup` calls `window.RORActions && window.RORActions.adopt()` after it assigns `state.list`.

Behaviour:
- On load: `adopt()`; listen for `ror:score` to refresh.
- `resultBlock(r)`: heading "What would change your number" / "내 숫자를 바꿀 수 있는 것". Up to 3 `inputActions` for `state.s1` and (`state.r2` ? `state.s2` : `null`). A `known` action shows `In our model: index {from} → {to}` (rounded as the result screen rounds), the notice, and "Add to my list". An unknown one shows its question ("Do you have auto insurance?" Yes / No / I don't drive; "Do you have health coverage?" Yes / No) and, on "No", the preview from `preview(id, s1, {}, run)` with a button "Add this in Stage 2" that calls `RORLabs.openStage2()`; on any other answer, "Nothing to change here." The answer is kept in a local variable only. With no cards: "Nothing you entered would change the number. See the checklists in each area." No `state.s1`: "Answer the 8 questions first".
- `openList()`: two groups, "To do" and "Done" with the date. Each open item: "I did this" and ×. Each done item: "Not anymore" and ×. `kind:'check'` and `'note'` toggle directly; a done check repeats "This doesn't change your index." `kind:'input'` opens the completion sheet (Task 5). Below: the existing `listNote`.
- `badge()`: the nav button from the old `updateListBadge`, counting `openCount(state.list)`; hidden at 0 only when the whole list is empty.
- Under the result index (and in `resultBlock` when the list has open items): "{n} things left on your list" / "할 일 {n}개가 남아 있어요", a button that opens the list. The same line is shown under the index on the first screen (next to where `applyToPage` writes the index), hidden when nothing is open.

- [ ] **Step 1: Write the failing tests**

```js
test('the hand-set effect table and its money line are gone', () => {
  assert.ok(!/acts:\{M3:/.test(onboard) && !onboard.includes('function actFor') && !onboard.includes('actSave'));
  assert.ok(!/\[18,31\]/.test(onboard) && !onboard.includes(' less a year'));
});
test('onboard hands the list to the actions module', () => {
  assert.ok(onboard.includes('window.RORActions.addNote(') && onboard.includes('window.RORActions.resultBlock('));
  assert.ok(/data=\{v:3,/.test(onboard) && onboard.includes('window.RORActions.adopt()'));
  assert.ok(!onboard.includes('function openList') && !onboard.includes('function updateListBadge'));
});
test('the notice and the no-change sentence are on the page module in both languages', () => {
  for (const s of ['It is not a promise about you, and it is not financial or medical advice.', 'This doesn’t change your index. The model has no input for it.', 'In our model: index ', '모델에서는 지수 ', '이건 지수를 바꾸지 않아요.']) assert.ok(actions.includes(s), s);
  assert.ok(!/You will save|Save \$/.test(actions));
});
test('stand-in page: old list is adopted, badge counts open items, a Stage 1 answer is not stored', () => {
  const page = setup({ list: [['Cut driving time by 20%', '$900 less a year'], ['A post', 'x']], s1, s2: null });
  assert.deepEqual(page.state.list.map(x => x.kind), ['check', 'note']);
  assert.equal(page.badgeCount(), 2);
  page.answer('carIns', 'no');                       // clicks "No" on the unknown card
  assert.equal(page.state.s2, null); assert.equal(page.stored['ror-s2'], undefined);
  assert.match(page.text(), /In our model: index \d+ → \d+/);
});
```

`setup` builds the same kind of stand-in `ask-page.test.js` uses (a tiny `document`, `RORLabs._` with a recording `ls`, the real engine as `RORLabs.engine`) and runs the module with `vm.runInNewContext`.

- [ ] **Step 2: Run** `node --test tools/us/actions-page.test.js`. Expected: FAIL on all four.
- [ ] **Step 3: Implement** the page part and the `ror-onboard.js` edits. Keep `resAct` only if still used; otherwise delete it from both language tables.
- [ ] **Step 4: Run** `node --test tools/us`. Expected: all pass (468 + the new tests). Other test files read `ror-onboard.js` as text (`wording`, `card-words`, `receipt-words`, `stage2-words`, `ask-page`, `future-page`, `link-page`, `coming-soon`); a failure there that only pins a deleted string is updated to the new string, and each such edit is named in the report.

### Task 5: Area window section and the completion sheet

**Files:**
- Modify: `site/assets/ror-actions.js` (`areaBlock`, completion sheet)
- Modify: `site/assets/ror-risk.js` `build(k,m)` (around line 344): append `window.RORActions ? window.RORActions.areaBlock(k) : null` before the window's footer
- Test: `tools/us/actions-page.test.js` (extend)

**Interfaces:**
- Consumes: Task 4's page part.
- Produces: `areaBlock(k)`: heading "What you can do" / "할 수 있는 일"; the area's input action card (same card as the result block), the credit reference line in M4 only (`If your score were 40 points higher: index {from} → {to}`, no button), then `checksFor(k)` each with its source name as a link (`target="_blank" rel="noopener"`), the no-change sentence, and "Add to my list". An area with nothing shows no block.
- Completion sheet for an `input` item (opened from the list):
  - Requires `state.r2` and unlocked data; otherwise it sends the visitor to Stage 2 (`RORLabs.openStage2()`), which already handles unlocking.
  - `carIns`: "Do you have auto insurance now?" Yes / Not yet. `healthCov`: "Which coverage do you have now?" with the two under-65 options from `T.s2Cov.young` (codes 0 and 1) / Not yet.
  - On a new value: remember `before = state.r2.idx`; `_.setS2(Object.assign({}, state.s2, patch))`; `_.persist(cb)`; then `_.computeStage2(modal)`; after it renders, show `Index {before} → {after}` at the top of the result and mark the item done with `Date.now()`. Nothing about the value is written to the list item.
  - If `_.keptS2()` is null (entries not kept on this device), the sheet adds: "Your entries aren't saved on this device, so this change lasts until you close the page."
  - "Not anymore" on a done `input` item: mark it open again and open the Stage 2 form (`RORLabs.openStage2()`) so the visitor edits the value; no old value is restored.

- [ ] **Step 1: Add failing tests**

```js
test('area block: checks carry a source link and the no-change sentence; nothing for an empty area', () => {
  const page = setup({ s1, s2, r2: true });
  const c = A.CHECKS[0], html = page.html(page.R.areaBlock(c.area));
  assert.ok(html.includes(c.url) && html.includes('rel="noopener"') && html.includes('The model has no input for it.'));
  assert.equal(page.R.areaBlock('M0'), null);
});
test('completing carIns writes carCover 0, recomputes, marks the item done and stores no value in it', () => {
  const page = setup({ s1, s2: { ...s2, carCover: 1 }, r2: true });
  page.addInput('carIns'); page.complete('carIns', 0);
  assert.equal(page.state.s2.carCover, 0); assert.equal(page.computed, 1);
  const item = page.state.list.find(x => x.id === 'carIns');
  assert.equal(item.done, true); assert.deepEqual(Object.keys(item).sort(), ['added', 'area', 'done', 'doneAt', 'id', 'kind', 'note', 'title']);
});
test('entries not kept on the device: the sheet says the change is for this visit', () => {
  const page = setup({ s1, s2: { ...s2, carCover: 1 }, r2: true, kept: false });
  page.addInput('carIns'); assert.match(page.sheetText('carIns'), /lasts until you close the page/);
});
test('risk window asks the actions module for its block', () => { assert.ok(risk.includes('window.RORActions.areaBlock(k)')); });
```

- [ ] **Step 2: Run** `node --test tools/us/actions-page.test.js`. Expected: the four new tests FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `node --test tools/us`. Expected: all pass.

### Task 6: Load chain, version, manual, browser check

**Files:**
- Modify: `site/index.html:412` (`data-load`: add `/assets/ror-actions.js?v=…` after `ror-onboard.js` and before `ror-risk.js`), `site/sw.js` (asset list, if it lists modules), version strings across `site` and `tools`
- Modify: `docs/staywith-site-manual.html` (result screen row, list row, section 9: the hand-set "Save $X ~ $Y" line was replaced; mark "서버에 올리기 전")
- Test: `tools/us/actions-page.test.js` (extend)

- [ ] **Step 1: Add the failing test**

```js
test('the page loads the actions module after the answers and before the risk windows', () => {
  assert.match(page, /ror-onboard\.js\?v=(\w+)\|.*\/assets\/ror-actions\.js\?v=\1\|.*\/assets\/ror-risk\.js\?v=\1/);
});
```

- [ ] **Step 2: Run** it. Expected: FAIL.
- [ ] **Step 3: Edit** `index.html`, `sw.js`; bump `20261206d` → `20261206e` and `staywith-v20` → `staywith-v21` with the `grep -rl … | xargs sed -i` routine; update the manual.
- [ ] **Step 4: Run** `node --test tools/us`. Expected: all pass, 0 fail.
- [ ] **Step 5: Browser check** with the preview server `staywith-full` (port 8793), at desktop width and at 375 px: (a) fresh visitor, 8 questions → result shows the new block with two question cards, answer "No" → a model line appears, `localStorage` has no `ror-s2`; (b) do Stage 2 with no auto insurance → known card → Add to my list → badge 1 → list → "I did this" → Yes → index before/after shown, item under Done; (c) an area window shows "What you can do" with a source link; (d) put an old-shape `ror-list` in `localStorage`, reload → list opens without error; (e) no console errors, no horizontal overflow. This also proves the bundled engine in `ror-core.js` behaves like the Node engine for these calls. Report anything not checked.

---

## Known and out of scope

- `ror-ask.js` has its own `WHAT_IFS` (the "what could I change" answer), which may include changes that rest on the hand-set asset curve. It is not touched here; report what it contains so the owner can decide.
- rorlabs.ai, reminders, reading a credit score from a screenshot, and splitting Stage 2 into per-area steps are separate work.
