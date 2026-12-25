/* ROR Labs: "What you can do": actions and the list the visitor ticks off.
   Every index or dollar change shown here is the engine run twice, once with one answer changed. Nothing is hand-set.
   Two actions move the number (auto insurance, health coverage under 65), because those are the two the engine has a
   published figure and a changeable answer for. Everything else is a check that says it does not change the index.
   The list is kept in this browser only and holds no index or answer values. */
(function (root) {
  'use strict';
  /* field: the Stage 2 answer the action changes; from: the answer that makes it apply; to: the answers that count as done */
  var INPUT_ACTIONS = [
    { id: 'carIns', area: 'M3', field: 'carCover', from: 1, to: [0] },
    { id: 'healthCov', area: 'M1', field: 'coverage', from: 2, to: [0, 1], maxAge: 64 }
  ];
  var CREDIT_STEP = 40, DEFAULT_AGE = 40;

  function finite(v) { return typeof v === 'number' && isFinite(v); }
  function blank(v) { return v === '' || v == null; }
  function patched(s2, field, value) { var p = {}; p[field] = value; return Object.assign({}, s2 || {}, p); }
  function actionById(id) { for (var i = 0; i < INPUT_ACTIONS.length; i++) if (INPUT_ACTIONS[i].id === id) return INPUT_ACTIONS[i]; return null; }
  function tooOld(a, s1) { return a.maxAge != null && (+(s1 && s1.age) || DEFAULT_AGE) > a.maxAge; }
  function safeRun(run, s1, s2) { try { var r = run(s1, s2); return r && finite(r.idx) && finite(r.el) ? r : null; } catch (e) { return null; } }

  /* the change from "does not have it" to "has it". With several ways to have it, the one that moves the index least. */
  function preview(id, s1, s2, run) {
    var a = actionById(id); if (!a || !s1 || typeof run !== 'function' || tooOld(a, s1)) return null;
    var base = safeRun(run, s1, patched(s2, a.field, a.from)); if (!base) return null;
    var best = null;
    a.to.forEach(function (value) {
      var alt = safeRun(run, s1, patched(s2, a.field, value));
      if (!alt || !(alt.idx < base.idx)) return;
      if (!best || alt.idx > best.to) best = { id: a.id, area: a.area, from: base.idx, to: alt.idx, delta: alt.idx - base.idx, elDelta: alt.el - base.el, pick: value };
    });
    return best;
  }

  /* known actions first, biggest drop first; then the ones whose answer we do not have, in catalog order */
  function inputActions(s1, s2, run) {
    var known = [], unknown = [];
    if (!s1) return known;
    INPUT_ACTIONS.forEach(function (a) {
      if (tooOld(a, s1)) return;
      var v = s2 ? s2[a.field] : null;
      if (blank(v)) { unknown.push({ id: a.id, area: a.area, known: false }); return; }
      if (typeof v === 'boolean' || +v !== a.from) return;
      var p = preview(a.id, s1, s2, run); if (p) known.push(Object.assign({ known: true }, p));
    });
    known.sort(function (x, y) { return x.delta - y.delta; });
    return known.concat(unknown);
  }

  /* a credit score is an outcome, not something to tick off: shown for reference only */
  function creditRef(s1, s2, run) {
    if (!s1 || !s2 || blank(s2.credit) || !finite(+s2.credit) || typeof run !== 'function') return null;
    var base = safeRun(run, s1, Object.assign({}, s2)), alt = safeRun(run, s1, patched(s2, 'credit', +s2.credit + CREDIT_STEP));
    return base && alt && alt.idx < base.idx ? { from: base.idx, to: alt.idx, points: CREDIT_STEP } : null;
  }

  /* ---------------- the list. An item holds a title and whether it is done: never an index or an answer. */
  /* titles of the old one-per-area suggestions, kept only to recognise them in lists saved before this file existed */
  var LEGACY_TITLES = ['운전 시간 20% 줄이기', '비상자금 3개월치 만들기', '올해 건강검진 예약', '낙상·작업 안전 점검', '주 1회 관계에 시간 쓰기', '계정 2단계 인증·문단속',
    '화재경보기·누수 점검', '재해 대비 키트·보험 확인', '계약서·약관 다시 읽기', 'Cut driving time by 20%', 'Build a 3-month emergency fund', 'Schedule your annual physical',
    'Check for fall and job-site hazards', 'Spend an hour a week with friends or family', 'Turn on two-factor sign-in and lock your doors',
    'Test smoke alarms and check for leaks', 'Build an emergency kit and review your coverage', 'Review your contracts and policies'];
  var KINDS = ['input', 'check', 'note'];
  function str(v) { return typeof v === 'string' ? v : ''; }
  function keyOf(item) { return item.id || item.title; }
  function toItem(o) {
    return { id: str(o.id), kind: KINDS.indexOf(o.kind) > -1 ? o.kind : 'note', title: o.title, note: str(o.note), area: str(o.area),
      added: finite(o.added) ? o.added : 0, done: o.done === true, doneAt: o.done === true && finite(o.doneAt) ? o.doneAt : 0 };
  }
  /* whatever storage or a backup file holds → items. An old [title, text] pair from the hand-set suggestions loses its text. */
  function normalize(raw, legacyTitles) {
    var legacy = legacyTitles || LEGACY_TITLES, out = [];
    if (!Array.isArray(raw)) return out;
    raw.forEach(function (x) {
      if (Array.isArray(x)) {
        if (!str(x[0])) return;
        var old = legacy.indexOf(x[0]) > -1;
        out.push(toItem({ title: x[0], kind: old ? 'check' : 'note', note: old ? '' : x[1] }));
      } else if (x && typeof x === 'object' && str(x.title)) out.push(toItem(x));
    });
    return out;
  }
  function has(list, key) { return list.some(function (x) { return keyOf(x) === key; }); }
  function add(list, item) {
    if (!item || !str(item.title) || has(list, keyOf(item))) return { list: list.slice(), added: false };
    return { list: list.concat([toItem(item)]), added: true };
  }
  function setDone(list, key, done, now) {
    return list.map(function (x) { return keyOf(x) === key ? Object.assign({}, x, { done: !!done, doneAt: done ? now : 0 }) : x; });
  }
  function remove(list, key) { return list.filter(function (x) { return keyOf(x) !== key; }); }
  function openCount(list) { return list.filter(function (x) { return !x.done; }).length; }

  /* ---------------- checks: things a public agency recommends that the model has no answer for, so the index does not move.
     Only items whose page was opened and says this are here; docs/action-check-sources.md records each one. */
  var CHECKS = [
    { id: 'prevCare', area: 'M1', en: 'Use the preventive care your plan covers at no cost', ko: '건강보험이 무료로 보장하는 예방 진료 받기', org: 'HealthCare.gov', url: 'https://www.healthcare.gov/coverage/preventive-care-benefits/' },
    { id: 'fallCheck', area: 'M2', en: 'Clear things you could trip over at home', ko: '집 안에서 발에 걸릴 만한 것 치우기', org: 'CDC', url: 'https://www.cdc.gov/falls/prevention/index.html' },
    { id: 'emergFund', area: 'M4', en: 'Start an emergency fund', ko: '비상금 모으기 시작하기', org: 'Consumer Financial Protection Bureau', url: 'https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/' },
    { id: 'creditReport', area: 'M4', en: 'Check your free credit reports', ko: '무료 신용 보고서 확인하기', org: 'Federal Trade Commission', url: 'https://consumer.ftc.gov/articles/free-credit-reports' },
    { id: 'smokeAlarm', area: 'M5', en: 'Test your smoke alarms every month', ko: '화재 경보기를 매달 시험하기', org: 'U.S. Fire Administration', url: 'https://www.usfa.fema.gov/prevention/home-fires/prepare-for-fire/smoke-alarms/' },
    { id: 'mfa', area: 'M6', en: 'Turn on multifactor sign-in for your accounts', ko: '계정에 다단계 인증 켜기', org: 'CISA', url: 'https://www.cisa.gov/secure-our-world/turn-mfa' },
    { id: 'kit', area: 'M7', en: 'Build an emergency supply kit', ko: '비상 물품 꾸러미 준비하기', org: 'Ready.gov', url: 'https://www.ready.gov/kit' },
    { id: 'lifeline988', area: 'M8', en: 'Save 988, the Suicide & Crisis Lifeline', ko: '988 자살·위기 상담 전화 저장해 두기', org: '988 Lifeline', url: 'https://988lifeline.org/' },
    { id: 'legalAid', area: 'M9', en: 'Know where to find free or low-cost legal aid', ko: '무료·저비용 법률 지원을 찾는 곳 알아 두기', org: 'USA.gov', url: 'https://www.usa.gov/legal-aid' }
  ];
  function checksFor(area) { return CHECKS.filter(function (c) { return c.area === area; }); }

  var API = { INPUT_ACTIONS: INPUT_ACTIONS, CHECKS: CHECKS, checksFor: checksFor, preview: preview, inputActions: inputActions, creditRef: creditRef,
    LEGACY_TITLES: LEGACY_TITLES, normalize: normalize, add: add, setDone: setDone, remove: remove, openCount: openCount, keyOf: keyOf };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  /* ================= page part ================= */
  var doc = root.document, R = root.RORLabs;
  if (!doc || !R || !R._ || !R.engine) return;
  var I = R._, state = I.state, T = I.T || {}, el = I.el, E = R.engine;
  var KO = /^ko/i.test((doc.documentElement && doc.documentElement.lang) || '');
  var WORDS = {
    en: {
      head: 'What would change your number', areaHead: 'What you can do', todo: 'To do', done: 'Done',
      model: function (a, b) { return 'In our model: index ' + a + ' → ' + b; },
      money: function (m) { return ' (about ' + m + ' lower expected loss per year)'; },
      notice: 'This is the difference the model sees between people who do and don’t have this. It is not a promise about you, and it is not financial or medical advice.',
      noChange: 'This doesn’t change your index. The model has no input for it.',
      add: 'Add to my list', addS2: 'Add this in Stage 2', nothing: 'Nothing to change here.',
      none: 'Nothing you entered would change the number. See the checklists in each area.', need1: 'Answer the 8 questions first',
      left: function (n) { return n === 1 ? '1 thing left on your list' : n + ' things left on your list'; },
      did: 'I did this', undo: 'Not anymore', notYet: 'Not yet', yes: 'Yes', source: 'Source: ',
      credit: function (a, b) { return 'If your score were 40 points higher: index ' + a + ' → ' + b; },
      creditNote: 'A score is a result, not a task, so it can’t be added to the list.',
      temp: 'Your entries aren’t saved on this device, so this change lasts until you close the page.',
      moved: function (a, b) { return 'Index ' + a + ' → ' + b; },
      title: { carIns: 'Get auto insurance', healthCov: 'Get health coverage' },
      ask: { carIns: 'Do you have auto insurance?', healthCov: 'Do you have health coverage?' },
      opts: { carIns: [['yes', 'Yes'], ['no', 'No'], ['na', 'I don’t drive']], healthCov: [['yes', 'Yes'], ['no', 'No']] },
      now: { carIns: 'Do you have auto insurance now?', healthCov: 'Which coverage do you have now?' }
    },
    ko: {
      head: '내 숫자를 바꿀 수 있는 것', areaHead: '할 수 있는 일', todo: '남은 일', done: '한 일',
      model: function (a, b) { return '모델에서는 지수 ' + a + ' → ' + b; },
      money: function (m) { return ' (예상 손실이 한 해 약 ' + m + ' 낮아요)'; },
      notice: '이것이 있는 사람과 없는 사람 사이에서 모델이 보는 차이예요. 나에게 생길 결과를 약속하는 것이 아니고, 금융·의료 조언도 아니에요.',
      noChange: '이건 지수를 바꾸지 않아요. 모델에 이 입력이 없기 때문이에요.',
      add: '할 일에 담기', addS2: '2단계에서 넣기', nothing: '여기서는 바꿀 것이 없어요.',
      none: '입력한 값 중에는 숫자를 바꿀 것이 없어요. 영역마다 있는 확인 목록을 보세요.', need1: '먼저 질문 8개에 답해 주세요',
      left: function (n) { return '할 일 ' + n + '개가 남아 있어요'; },
      did: '했어요', undo: '아직이에요', notYet: '아직이에요', yes: '네', source: '출처: ',
      credit: function (a, b) { return '신용점수가 40점 높다면: 지수 ' + a + ' → ' + b; },
      creditNote: '점수는 할 일이 아니라 결과라서 목록에 담을 수 없어요.',
      temp: '입력한 값을 이 기기에 저장하지 않아서, 이 변화는 페이지를 닫으면 사라져요.',
      moved: function (a, b) { return '지수 ' + a + ' → ' + b; },
      title: { carIns: '자동차 보험 들기', healthCov: '건강보험 들기' },
      ask: { carIns: '자동차 보험이 있나요?', healthCov: '건강보험이 있나요?' },
      opts: { carIns: [['yes', '있어요'], ['no', '없어요'], ['na', '운전 안 해요']], healthCov: [['yes', '있어요'], ['no', '없어요']] },
      now: { carIns: '지금 자동차 보험이 있나요?', healthCov: '지금 어떤 건강보험이 있나요?' }
    }
  };
  var W = KO ? WORDS.ko : WORDS.en, RESULT_CARDS = 3, YOUNG_COVERAGE = [0, 1];
  var esc = I.esc || function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); };

  function run(s1, s2) { return E.stage2(s1, s2 || {}); }
  function answers() { return state.r2 ? state.s2 : null; }
  function btn(cls, words, act, fn) { var b = el('button', cls, esc(words)); b.type = 'button'; b.setAttribute('data-act', act); b.onclick = fn; return b; }
  function clear(node) { node.textContent = ''; }
  function modelLine(p) {
    var line = W.model(Math.round(p.from), Math.round(p.to));
    return T.curr && p.elDelta < 0 ? line + W.money(T.curr(-p.elDelta)) : line;
  }

  /* ---- the list in storage */
  /* the streak counts a tick in this week; it keeps its own record (ror-streak.js).
     opts goes to it as is: { removed } for deleted items, { keep } for a restore, { quiet } for the page load */
  function setList(list, opts) {
    state.list = list; I.ls('ror-list', list); badge();
    if (root.RORStreak && typeof root.RORStreak.onListChange === 'function') root.RORStreak.onListChange(list, opts);
  }
  /* a list from a backup file, the locked copy or a linked device: the streak keeps this week (a restore costs no streak) */
  function adopt() { setList(normalize(state.list), { keep: true }); }
  /* deleting an item done this week does not empty the week it filled */
  function drop(key) {
    var gone = state.list.filter(function (x) { return keyOf(x) === key; });
    setList(remove(state.list, key), { removed: gone });
  }
  function addItem(item) {
    var res = add(state.list, Object.assign({ added: Date.now() }, item));
    if (res.added) setList(res.list);
    I.toast(res.added ? T.addDone + ' · ' + openCount(res.list) : T.addDup);
  }
  function addNote(title, note) { addItem({ id: '', kind: 'note', title: title, note: note || '' }); }
  function addInput(id, area) { addItem({ id: id, kind: 'input', title: W.title[id], area: area }); }
  function addCheck(c) { addItem({ id: c.id, kind: 'check', title: KO ? c.ko : c.en, area: c.area }); }

  var badgeEl = null, badgeCount = null;
  function badge() {
    if (!badgeEl) {
      var nav = doc.querySelector('.nav .wrap'); if (!nav) return;
      badgeEl = el('button', 'ob-listbtn', '<i class="ph ph-check-circle" aria-hidden="true"></i><span class="lbl"> ' + esc(T.listBtn || '') + '</span> ');
      badgeEl.type = 'button'; badgeEl.setAttribute('aria-label', T.listBtn || '');
      badgeEl.style.cssText = 'border:1px solid var(--line);background:var(--surface);color:var(--ink);border-radius:var(--radius-btn,10px);padding:8px 12px;font:inherit;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap';
      badgeCount = el('b', '', '0'); badgeEl.appendChild(badgeCount); badgeEl.onclick = openList;
      nav.insertBefore(badgeEl, nav.querySelector('.theme,.lang') || null);
    }
    badgeCount.textContent = String(openCount(state.list)); badgeEl.hidden = !state.list.length;
  }

  /* ---- cards */
  function noticeEl() { return el('div', 'ob-note', esc(W.notice)); }
  function knownCard(a) {
    var c = el('div', 'ra-card');
    c.appendChild(el('b', '', esc(W.title[a.id]))); c.appendChild(el('div', 'ra-model', esc(modelLine(a))));
    c.appendChild(btn('ob-b gh sm', W.add, 'add:' + a.id, function () { addInput(a.id, a.area); }));
    return c;
  }
  /* we do not have this answer: ask, show the model's difference, and store nothing */
  function askCard(a, noticed) {
    var c = el('div', 'ra-card'), out = el('div', 'ra-out');
    c.appendChild(el('b', '', esc(W.ask[a.id])));
    var row = el('div', 'ra-opts');
    W.opts[a.id].forEach(function (o) { row.appendChild(btn('ob-b gh sm', o[1], 'ans:' + a.id + ':' + o[0], function () { answered(a, o[0], out, noticed); })); });
    c.appendChild(row); c.appendChild(out);
    return c;
  }
  function answered(a, choice, out, noticed) {
    clear(out);
    var p = choice === 'no' ? preview(a.id, state.s1, answers() || {}, run) : null;
    if (!p) { out.appendChild(el('div', 'ob-note', esc(W.nothing))); return; }
    out.appendChild(el('div', 'ra-model', esc(W.title[a.id] + ' · ' + modelLine(p)))); if (!noticed) out.appendChild(noticeEl());
    out.appendChild(btn('ob-b nv sm', W.addS2, 's2:' + a.id, function () { if (R.openStage2) R.openStage2(); }));
    out.appendChild(btn('ob-b gh sm', W.add, 'add:' + a.id, function () { addInput(a.id, a.area); }));
  }
  /* the notice is said once per block: under the cards when one of them shows a number, otherwise with the answer */
  function cards(acts) {
    var noticed = acts.some(function (a) { return a.known; });
    var out = acts.map(function (a) { return a.known ? knownCard(a) : askCard(a, noticed); });
    return noticed ? out.concat([noticeEl()]) : out;
  }
  function leftLine() {
    var n = openCount(state.list);
    return n ? btn('ra-left', W.left(n), 'list', openList) : null;
  }

  function resultBlock() {
    var box = el('div', 'full ra-block'); box.appendChild(el('div', 'k', esc(W.head)));
    if (!state.s1) { box.appendChild(el('div', 'ob-note', esc(W.need1))); return box; }
    var acts = inputActions(state.s1, answers(), run).slice(0, RESULT_CARDS);
    if (!acts.length) box.appendChild(el('div', 'ob-note', esc(W.none)));
    cards(acts).forEach(function (c) { box.appendChild(c); });
    var left = leftLine(); if (left) box.appendChild(left);
    return box;
  }

  function checkRow(c) {
    var row = el('div', 'ra-card');
    row.appendChild(el('b', '', esc(KO ? c.ko : c.en)));
    var src = el('div', 'ra-src', esc(W.source)), a = el('a', '', esc(c.org)); a.href = c.url; a.target = '_blank'; a.rel = 'noopener'; src.appendChild(a); row.appendChild(src);
    row.appendChild(el('div', 'ob-note', esc(W.noChange)));
    row.appendChild(btn('ob-b gh sm', W.add, 'chk:' + c.id, function () { addCheck(c); }));
    return row;
  }
  function creditRow() {
    var ref = state.s1 && answers() ? creditRef(state.s1, answers(), run) : null; if (!ref) return null;
    var row = el('div', 'ra-card');
    row.appendChild(el('div', 'ra-model', esc(W.credit(Math.round(ref.from), Math.round(ref.to))))); row.appendChild(el('div', 'ob-note', esc(W.creditNote)));
    return row;
  }
  function areaBlock(k) {
    var rows = [];
    if (state.s1) rows = cards(inputActions(state.s1, answers(), run).filter(function (a) { return a.area === k; }));
    var credit = k === 'M4' ? creditRow() : null; if (credit) rows.push(credit);
    checksFor(k).forEach(function (c) { rows.push(checkRow(c)); });
    if (!rows.length) return null;
    var box = el('div', 'ra-block'); box.appendChild(el('div', 'rk-h', esc(W.areaHead)));
    rows.forEach(function (r) { box.appendChild(r); });
    return box;
  }

  /* ---- the list window */
  function itemRow(x) {
    var key = keyOf(x), li = el('li', x.done ? 'ra-done' : '');
    var words = el('div', 'ra-words', '<b>' + esc(x.title) + '</b>');
    if (x.note) words.appendChild(el('span', '', esc(x.note)));
    if (x.done && x.doneAt) words.appendChild(el('span', '', esc(new Date(x.doneAt).toLocaleDateString(KO ? 'ko-KR' : 'en-US'))));
    if (x.done && x.kind === 'check') words.appendChild(el('span', '', esc(W.noChange)));
    li.appendChild(words);
    li.appendChild(x.done ? btn('ob-b gh sm', W.undo, 'undo:' + key, function () { reopen(x); }) : btn('ob-b pri sm', W.did, 'done:' + key, function () { complete(x); }));
    li.appendChild(btn('ra-x', '×', 'rm:' + key, function () { drop(key); openList(); }));
    return li;
  }
  function group(body, title, items) {
    if (!items.length) return;
    body.appendChild(el('div', 'rk-h', esc(title)));
    var ul = el('ul', 'ob-li ra-li'); items.forEach(function (x) { ul.appendChild(itemRow(x)); }); body.appendChild(ul);
  }
  function openList() {
    I.open(function (m) {
      var body = el('div', 'ob-body'); body.appendChild(el('div', 'ob-eb', esc(T.listTitle || '')));
      if (root.RORStreak && typeof root.RORStreak.line === 'function') body.appendChild(el('div', 'ra-streak', esc(root.RORStreak.line(KO))));
      if (!state.list.length) body.appendChild(el('div', 'ob-note', esc(T.listEmpty || '')));
      group(body, W.todo, state.list.filter(function (x) { return !x.done; }));
      group(body, W.done, state.list.filter(function (x) { return x.done; }));
      body.appendChild(el('div', 'ob-note', esc(T.listNote || ''))); m.appendChild(body);
    });
  }
  function reopen(x) {
    setList(setDone(state.list, keyOf(x), false, 0));
    if (x.kind === 'input' && R.openStage2) { R.openStage2(); return; }   /* the visitor edits the answer there; no old value is kept to restore */
    openList();
  }
  function complete(x) {
    if (x.kind !== 'input') { setList(setDone(state.list, keyOf(x), true, Date.now())); openList(); return; }
    if (!state.r2 || !state.s2 || !actionById(x.id)) { if (R.openStage2) R.openStage2(); return; }
    openSheet(x);
  }
  /* "I did this" for an action that changes an answer: confirm the new answer, then the engine runs again */
  function sheetChoices(a) {
    if (a.id !== 'healthCov') return [[a.to[0], W.yes]];
    var labels = (T.s2Cov && T.s2Cov.young) || [];
    return YOUNG_COVERAGE.map(function (code) { var hit = labels.filter(function (o) { return o[0] === code; })[0]; return [code, hit ? hit[1] : String(code)]; });
  }
  function openSheet(x) {
    var a = actionById(x.id);
    I.open(function (m) {
      var body = el('div', 'ob-body'); body.appendChild(el('div', 'ob-eb', esc(x.title))); body.appendChild(el('h3', 'ob-q', esc(W.now[a.id])));
      var row = el('div', 'ra-opts');
      sheetChoices(a).forEach(function (c) { row.appendChild(btn('ob-b pri', c[1], 'set:' + a.id + ':' + c[0], function () { finish(x, a, c[0], m); })); });
      row.appendChild(btn('ob-b gh', W.notYet, 'set:' + a.id + ':later', openList));
      body.appendChild(row);
      if (!I.keptS2()) body.appendChild(el('div', 'ob-note warn', esc(W.temp)));
      m.appendChild(body);
    });
  }
  function finish(x, a, value, m) {
    var before = state.r2.idx;
    /* saving may first ask for a passphrase or a sign-up. Nothing changes until that has gone through:
       the first save only passes that gate, the second one stores the new answer. */
    I.persist(function () {
      I.setS2(patched(state.s2, a.field, value));
      I.persist(function () {
        setList(setDone(state.list, keyOf(x), true, Date.now()));
        var after = safeRun(run, state.s1, state.s2);
        I.computeStage2(m);
        if (after) I.toast(W.moved(Math.round(before), Math.round(after.idx)));
      });
    });
  }

  var css = el('style', '');
  css.textContent = '.ra-block{text-align:left}.ra-card{background:var(--surface-2,#F6F6F6);border-radius:14px;padding:12px;margin-top:8px;display:grid;gap:6px;justify-items:start}' +
    '.ra-card b{font-size:15px}.ra-model{font-weight:800;color:var(--good,#1C8E5A)}.ra-opts{display:flex;gap:8px;flex-wrap:wrap}.ra-out{display:grid;gap:6px;justify-items:start;width:100%}' +
    '.ra-src{font-size:12px;color:var(--muted,#5C5C66)}.ra-src a{color:inherit;text-decoration:underline}.ra-card .ob-note{margin-top:0;width:100%;box-sizing:border-box;background:var(--surface,#fff)}' +
    '.ra-left{margin-top:10px;border:0;background:none;padding:0;font:inherit;font-size:13px;font-weight:700;color:var(--ink);text-decoration:underline;cursor:pointer}' +
    '.ra-li li{align-items:flex-start}.ra-words{display:grid;gap:2px;flex:1;min-width:0}.ra-li li .ra-words span{font-size:12px;color:var(--muted,#5C5C66);font-weight:500;white-space:normal}.ra-done b{text-decoration:line-through;opacity:.7}' +
    '.ra-streak{font-size:13px;font-weight:700;margin:4px 0 6px}' +
    '.ra-x{border:0;background:none;font-size:18px;line-height:1;cursor:pointer;color:var(--muted,#5C5C66);padding:4px 6px}';
  if (doc.head && doc.head.appendChild) doc.head.appendChild(css);

  root.RORActions = { resultBlock: resultBlock, areaBlock: areaBlock, addNote: addNote, addItem: addItem, CHECKS: CHECKS, adopt: adopt, openList: openList, badge: badge };
  setList(normalize(state.list), { quiet: true });
})(typeof window !== 'undefined' ? window : globalThis);
