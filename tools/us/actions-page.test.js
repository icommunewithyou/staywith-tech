/* Run: node --test tools/us — the page part of ror-actions.js against a small stand-in for the page, and the files around it */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const E = require('../../api/engine.js');
const A = require('../../site/assets/ror-actions.js');

const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);   /* the page module runs in its own realm, so its arrays are compared by value */
const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const actions = read('assets/ror-actions.js'), onboard = read('assets/ror-onboard.js'), risk = read('assets/ror-risk.js'), page = read('index.html');
const s1 = { country: 'US', age: 40, sex: 'M', occ: 0, health: 2, income: 5200, house: 1, housing: 3, assets: { dep: 2000, stock: 0, deriv: 0, coin: 0 } };
const s2 = { credit: 680, annualIncome: 62400, workClass: 0, tenure: 3, chronic2: 0, coverage: 0, carCover: 0, accidents: 0, uiCovered: 0 };

function node(tag, cls, html) {
  return { tag, className: cls || '', innerHTML: html == null ? '' : String(html), children: [], attrs: {}, style: {}, hidden: false, isConnected: true,
    appendChild(c) { if (c) this.children.push(c); return c; }, insertBefore(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; }, querySelector() { return null; },
    set textContent(v) { this.innerHTML = String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'); this.children = []; }, get textContent() { return text(this); } };
}
const html = (n) => !n ? '' : '<' + n.tag + (n.href ? ' href="' + n.href + '"' : '') + (n.rel ? ' rel="' + n.rel + '"' : '') + '>' + n.innerHTML + n.children.map(html).join('') + '</' + n.tag + '>';
const text = (n) => html(n).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const find = (n, act) => !n ? null : n.attrs && n.attrs['data-act'] === act ? n : n.children.map(c => find(c, act)).find(Boolean) || null;

function setup(o) {
  const stored = {}, nav = node('div'), opened = [];
  const state = { s1: o.s1 || null, s2: o.s2 || null, r1: o.s1 ? E.stage1(o.s1) : null, r2: o.r2 ? E.stage2(o.s1, o.s2) : null, list: o.list || [] };
  const api = { state, stored, opened, computed: 0, stage2Opened: 0, toasts: [] };
  const I = { state, T: { addDone: 'Added to my list', addDup: 'Already on your list', listTitle: 'My list', listEmpty: 'Nothing here yet.', listNote: 'This list is saved only in this browser.', listBtn: 'List',
      curr: v => '$' + Math.round(v).toLocaleString('en-US'), s2Cov: { young: [[0, 'Private insurance'], [1, 'Medicaid or other public only'], [2, 'None']] } },
    el: node, esc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), toast: m => api.toasts.push(m), close() {},
    open(build) { const m = node('div', 'ob-m'); opened.push(m); build(m); return m; },
    ls(k, v) { if (v === undefined) return stored[k]; if (v === null) delete stored[k]; else stored[k] = JSON.parse(JSON.stringify(v)); },
    cur: () => state.r2 || state.r1, setS2(v) { state.s2 = v; }, keptS2: () => (o.kept === false ? null : state.s2),
    persist(cb) { if (o.saveStops) return; cb(); }, computeStage2() { api.computed++; state.r2 = E.stage2(state.s1, state.s2); } };
  const doc = { documentElement: { lang: 'en' }, addEventListener() {}, querySelector: (q) => (q === '.nav .wrap' ? nav : null) };
  const win = { document: doc, RORLabs: { _: I, engine: E, openStage2() { api.stage2Opened++; } }, Object, JSON, Math, Date, Array, isFinite };
  win.window = win; vm.runInNewContext(actions, win);
  api.R = win.RORActions; api.nav = nav; api.html = html;
  api.last = () => opened[opened.length - 1];
  api.badge = () => nav.children[0];
  api.badgeCount = () => +text(api.badge().children.find ? api.badge() : api.badge()).replace(/\D+/g, '');
  api.block = () => api.R.resultBlock(I.cur());
  api.click = (root, act) => { const b = find(root, act); assert.ok(b, 'button ' + act); b.onclick(); };
  return api;
}

test('the hand-set effect table and its money line are gone', () => {
  assert.ok(!/acts:\{M3:/.test(onboard) && !onboard.includes('function actFor') && !onboard.includes('actSave'));
  assert.ok(!/\[18,31\]/.test(onboard) && !onboard.includes(' less a year') && !onboard.includes('resAct'));
});
test('onboard hands the list to the actions module', () => {
  assert.ok(onboard.includes('window.RORActions.addNote(') && onboard.includes('window.RORActions.resultBlock('));
  assert.ok(/data=\{v:3,/.test(onboard) && onboard.includes('window.RORActions.adopt()'));
  assert.ok(!onboard.includes('function openList') && !onboard.includes('function updateListBadge'));
});
test('the notice and the no-change sentence are on the page module in both languages', () => {
  for (const s of ['It is not a promise about you, and it is not financial or medical advice.', 'This doesn\u2019t change your index. The model has no input for it.', 'In our model: index ', '모델에서는 지수 ', '이건 지수를 바꾸지 않아요.']) assert.ok(actions.includes(s), s);
  assert.ok(!/You will save|Save \$/.test(actions) && !actions.includes('\u2014') && !actions.includes('console.log'));
});
test('an old list is adopted and saved in the new shape, and the badge counts open items', () => {
  const p = setup({ list: [['Cut driving time by 20%', '$900 less a year'], ['A post', 'x']], s1 });
  eq(p.state.list.map(x => [x.kind, x.note]), [['check', ''], ['note', 'x']]);
  eq(p.stored['ror-list'].map(x => x.title), ['Cut driving time by 20%', 'A post']);
  assert.match(text(p.badge()), /2$/);
});
test('Stage 1 only: a card asks, "No" shows the model line from two engine runs, and nothing is stored as an answer', () => {
  const p = setup({ s1 }), b = p.block();
  assert.match(text(b), /Do you have auto insurance\?/);
  p.click(b, 'ans:carIns:no');
  const pv = A.preview('carIns', s1, {}, (a, c) => E.stage2(a, c || {}));
  assert.ok(text(b).includes('In our model: index ' + Math.round(pv.from) + ' → ' + Math.round(pv.to)), text(b));
  assert.equal(p.state.s2, null); assert.equal(p.stored['ror-s2'], undefined); assert.equal(p.state.r2, null); assert.equal(p.computed, 0);
  p.click(b, 'ans:healthCov:yes'); assert.match(text(b), /Nothing to change here\./);
  p.click(b, 's2:carIns'); assert.equal(p.stage2Opened, 1);
});
test('Stage 2 with no auto insurance: a known card with the notice, and adding it puts an input item on the list', () => {
  const p = setup({ s1, s2: { ...s2, carCover: 1 }, r2: true }), b = p.block();
  assert.match(text(b), /Get auto insurance.*In our model: index \d+ → \d+.*not financial or medical advice/);
  p.click(b, 'add:carIns');
  eq(p.state.list.map(x => [x.id, x.kind, x.area, x.done]), [['carIns', 'input', 'M3', false]]);
  p.click(b, 'add:carIns'); assert.equal(p.state.list.length, 1); assert.ok(p.toasts.includes('Already on your list'));
});
test('nothing to change, and no answers at all', () => {
  assert.match(text(setup({ s1, s2, r2: true }).block()), /Nothing you entered would change the number\./);
  assert.match(text(setup({}).R.resultBlock(null)), /Answer the 8 questions first/);
});
test('65 or over: no health coverage card', () => {
  assert.ok(!/health coverage/i.test(text(setup({ s1: { ...s1, age: 70 } }).block())));
});
test('area block: checks carry a source link and the no-change sentence; nothing for an unknown area', () => {
  const p = setup({ s1, s2, r2: true });
  const c = A.CHECKS[0], h = html(p.R.areaBlock(c.area));
  assert.ok(h.includes(c.url) && h.includes('rel="noopener"') && h.includes('The model has no input for it.') && h.includes(c.en));
  assert.equal(p.R.areaBlock('M0'), null);
  p.click(p.R.areaBlock(c.area), 'chk:' + c.id);
  eq(p.state.list.map(x => [x.id, x.kind]), [[c.id, 'check']]);
});
test('the credit line is in the Money area only, with no button', () => {
  const p = setup({ s1, s2, r2: true }), ref = A.creditRef(s1, s2, (a, c) => E.stage2(a, c || {}));
  const m4 = p.R.areaBlock('M4');
  assert.ok(ref, 'a credit reference exists for these answers'); assert.match(text(m4), /If your score were 40 points higher: index \d+ → \d+/);
  assert.ok(!/40 points/.test(text(p.R.areaBlock('M5'))));
});
test('list window: a check toggles done and back; done items are not counted', () => {
  const p = setup({ s1, list: [{ id: 'kit', kind: 'check', title: 'Build an emergency supply kit', area: 'M7' }] });
  p.R.openList(); p.click(p.last(), 'done:kit');
  assert.equal(p.state.list[0].done, true); assert.ok(p.state.list[0].doneAt > 0); assert.equal(p.stored['ror-list'][0].done, true);
  assert.match(text(p.last()), /Done.*Build an emergency supply kit.*doesn\u2019t change your index/);
  assert.equal(p.badge().hidden, false); assert.match(text(p.badge()), /0$/);
  p.click(p.last(), 'undo:kit'); assert.equal(p.state.list[0].done, false);
  p.click(p.last(), 'rm:kit'); eq(p.state.list, []); assert.equal(p.badge().hidden, true);
});
test('completing carIns writes carCover 0, recomputes, marks the item done and stores no value in it', () => {
  const p = setup({ s1, s2: { ...s2, carCover: 1 }, r2: true }), before = p.state.r2.idx;
  p.click(p.block(), 'add:carIns'); p.R.openList(); p.click(p.last(), 'done:carIns');
  assert.match(text(p.last()), /Do you have auto insurance now\?/);
  p.click(p.last(), 'set:carIns:0');
  assert.equal(p.state.s2.carCover, 0); assert.equal(p.computed, 1); assert.ok(p.state.r2.idx < before);
  const item = p.state.list.find(x => x.id === 'carIns');
  assert.equal(item.done, true); eq(Object.keys(item).sort(), ['added', 'area', 'done', 'doneAt', 'id', 'kind', 'note', 'title']);
  assert.ok(p.toasts.some(t => t.includes('Index ' + Math.round(before) + ' → ' + Math.round(p.state.r2.idx))));
});
test('if saving stops (the sign-up window is closed), the item stays open and nothing is announced', () => {
  const p = setup({ s1, s2: { ...s2, carCover: 1 }, r2: true, saveStops: true });
  p.click(p.block(), 'add:carIns'); p.R.openList(); p.click(p.last(), 'done:carIns'); p.click(p.last(), 'set:carIns:0');
  assert.equal(p.state.list[0].done, false); assert.equal(p.computed, 0); assert.equal(p.state.s2.carCover, 1, 'the answer is not changed either'); assert.ok(!p.toasts.some(t => t.includes('Index ')));
});
test('health coverage sheet offers the two kinds; entries not kept on the device are called out', () => {
  const p = setup({ s1, s2: { ...s2, coverage: 2 }, r2: true, kept: false });
  p.click(p.block(), 'add:healthCov'); p.R.openList(); p.click(p.last(), 'done:healthCov');
  assert.match(text(p.last()), /Which coverage do you have now\?.*Private insurance.*Medicaid or other public only.*lasts until you close the page/);
  p.click(p.last(), 'set:healthCov:1'); assert.equal(p.state.s2.coverage, 1);
});
test('an input item without a Stage 2 result sends the visitor to Stage 2 and stays open', () => {
  const p = setup({ s1 }), b = p.block();
  p.click(b, 'ans:carIns:no'); p.click(b, 'add:carIns'); p.R.openList(); p.click(p.last(), 'done:carIns');
  assert.equal(p.stage2Opened, 1); assert.equal(p.state.list[0].done, false);
});
test('feed notes are added by title and shown with their text', () => {
  const p = setup({ s1 }); p.R.addNote('A post', '38% of adults'); p.R.addNote('A post', 'again');
  eq(p.state.list.map(x => [x.kind, x.title, x.note]), [['note', 'A post', '38% of adults']]);
  p.R.openList(); assert.match(text(p.last()), /A post.*38% of adults/);
});
test('a title or note from a backup file is shown as text, never as markup', () => {
  const p = setup({ s1, list: [{ id: '', kind: 'note', title: '<img src=x onerror=1>', note: '<b>n</b>', area: '', added: 1, done: false, doneAt: 0 }] });
  p.R.openList(); const out = p.html(p.last());
  assert.ok(!out.includes('<img') && !out.includes('<b>n</b>') && out.includes('&lt;img'));
});
test('risk window asks the actions module for its block', () => { assert.ok(risk.includes('window.RORActions.areaBlock(k)')); });
test('the page loads the actions module after the answers and before the risk windows', () => {
  assert.match(page, /ror-onboard\.js\?v=(\w+)\|.*\/assets\/ror-actions\.js\?v=\1\|.*\/assets\/ror-risk\.js\?v=\1/);
});
