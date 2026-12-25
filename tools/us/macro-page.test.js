/* Run: node --test tools/us — the money window: what a weaker dollar and dearer loans cost, and the one Stage 2 question
   about variable-rate debt. Real page, real browser core. */
'use strict';
const PIN = require('./fixtures/law-pin.js'); PIN.install();
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('./real-page.js');

const ME = { country: 'US', fx: 1, age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, us: { st: 'CO', fips: '08031' }, assets: {} };
const settle = () => new Promise((r) => setTimeout(r, 20)), TITLE = 'If the dollar weakens or loan rates rise';
const visit = async (s1, s2, more = {}) => {
  const p = await P.open({ ...more, page: 'index.html', at: '2026-12-25T18:00:00Z', scripts: ['ror-law.js', 'ror-onboard.js', 'ror-risk.js'] }), S = p.win.RORLabs._;
  S.state.s1 = s1 || null; S.state.s2 = s2 || null; S.hydrate(); if (s1) S.state.r1 = p.win.ROREngine ? p.win.ROREngine.stage1(s1) : S.state.r1; if (s1 && s2) S.state.r2 = S.recompute();
  await settle(); return p;
};
const words = (p, k = 'M4') => { p.win.RORLabs.openRisk(k); return p.doc.querySelector('.ob-m').textContent.replace(/\s+/g, ' '); };

test('the money window shows both parts, for a usual year and for the worst one', async () => {
  const p = await visit(ME, {}), t = words(p), x = p.win.RORLabs._.state.r2.macro; assert.ok(t.includes(TITLE), t);
  for (const v of [x.dollar.loss, x.dollar.worst, x.loan.loss, x.loan.worst]) assert.ok(t.includes(p.win.RORLabs._.T.curr(v)), String(v));
  for (const w of ['since 2000', 'March 2009', 'April 2022', 'our estimate', 'Federal Reserve Board', 'Federal Reserve Bank of Boston', 'U.S. Bureau of Labor Statistics']) assert.ok(t.includes(w), w);
});
test('the own answer is shown as the own answer, and none as no debt', async () => {
  const own = words(await visit(ME, { floatLoan: 50000 })); assert.ok(own.includes('the balance you entered') && !own.includes('our estimate'), own);
  assert.ok(words(await visit(ME, { floatLoan: 0 })).includes('you have no variable-rate debt'));
});
test('it is in no other window', async () => { const p = await visit(ME, {}); for (const k of ['M1', 'M5', 'M9']) assert.ok(!words(p, k).includes(TITLE), k); });
test('before any answer it is the sample person’s, and says so', async () => { const t = words(await visit()); assert.ok(t.includes(TITLE)); assert.ok(t.includes('These are the sample person’s amounts')); });
test('an older saved model has no such figures: the window opens without the section and the form does not ask', async () => {
  const old = JSON.parse(JSON.stringify(P.MODEL._bundle('us'))); delete old.RORUSCalib.meta.macro;
  const p = await visit(ME, { floatLoan: 50000 }, { payload: P.seal(old) }), S = p.win.RORLabs._;
  assert.equal(S.state.r2.macro, undefined); assert.ok(!words(p).includes(TITLE)); assert.ok(!form(p).includes('Variable-rate debt'));
});
const list = (p) => { const S = p.win.RORLabs._; p.win.RORLabs.openStage2(); return p.doc.querySelector('.ob-src').textContent; };
test('the list of records names the debt only when the form can ask for it', async () => {
  const old = JSON.parse(JSON.stringify(P.MODEL._bundle('us'))); delete old.RORUSCalib.meta.macro;
  assert.ok(list(await visit(ME)).includes('Variable-rate debt')); const t = list(await visit(ME, null, { payload: P.seal(old) })); assert.ok(!t.includes('Variable-rate debt') && t.includes('Credit score'), t);
});
const form = (p) => { const S = p.win.RORLabs._; S.open((m) => { m.appendChild(S.el('div', 'ob-body')); S.renderForm(m); }); return p.doc.querySelector('.ob-m').textContent; };
test('Stage 2 asks for variable-rate debt, says what to add up, and takes zero as an answer', async () => {
  const p = await visit(ME), t = form(p); for (const w of ['Variable-rate debt ($)', 'credit card balances you carry', 'home equity line', 'adjustable-rate mortgage']) assert.ok(t.includes(w), w);
  assert.ok(p.doc.querySelectorAll('input').some((i) => i.getAttribute('placeholder') === '0 if none' || i.placeholder === '0 if none'));
});
test('the list of what changed names the step and where it comes from', async () => {
  const p = await visit(ME, { floatLoan: 80000 }), S = p.win.RORLabs._; S.open((m) => { m.appendChild(S.el('div', 'ob-body')); S.computeStage2(m); }); await settle(); await settle();
  const t = p.doc.querySelector('.ob-chg').textContent; assert.ok(/dollar and loan rates/i.test(t), t); assert.ok(t.includes('Federal Reserve'));
});
test('the browser core passes the amounts on, and the shares of nothing', async () => {
  const r = (await visit(ME, { floatLoan: 80000 })).win.RORLabs._.state.r2; assert.deepEqual(Object.keys(r.macro).sort(), ['dollar', 'loan', 'loss', 'since', 'to']);
  assert.deepEqual(JSON.parse(JSON.stringify(r.trace2.M4.find((s) => s.f === 'macro2').x)), { loss: r.macro.loss });
});
