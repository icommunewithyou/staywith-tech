/* Run: node --test tools/us — a weaker dollar and dearer loans: what they cost over the next year
   (tools/us/us-macro.js → api/us/calib-data.js meta.macro → the money area). */
'use strict';
const PIN = require('./fixtures/law-pin.js'); PIN.install();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const B = require('./us-macro.js');
const { movingMortgage } = require('./scf-debt.js');
const USC = require('../../api/us/calib-data.js');
const MODEL = require('../../api/model.js');
const E = require('../../api/engine.js');

const ME = { country: 'US', fx: 1, age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, us: { st: 'CO', fips: '08031' }, assets: {} };
const months = (v) => v.map((x, i) => [String(200001 + i), x]);
const near = (a, b, d) => assert.ok(Math.abs(a - b) <= d, a + ' is not within ' + d + ' of ' + b);
const m4 = (r) => r.mi.M4 / 100 * r.T * r.A;
const RAW = JSON.parse(fs.readFileSync(B.RAW, 'utf8')), T = B.macro(RAW);

test('a 10% weaker dollar adds 0.16% to prices by month 3 and 0.3% by month 12', () => {
  near(B.passed(3) * 10, 0.16, 1e-9); near(B.passed(12) * 10, 0.3, 1e-9); assert.equal(B.passed(0), 0); assert.equal(B.passed(30), B.passed(12));
  assert.ok(B.passed(7) > B.passed(3) && B.passed(7) < B.passed(12));
});
test('only a falling dollar makes goods dearer', () => {
  assert.ok(B.priceLosses(months([100, ...Array(12).fill(90)]))[0][1] > 0); assert.ok(B.priceLosses(months([100, ...Array(12).fill(110)]))[0][1] < 0);
});
test('a steady dollar and a steady loan rate cost nothing, a fall is no gain', () => {
  assert.equal(B.expected(B.priceLosses(months(Array(14).fill(100)))).rate, 0); assert.equal(B.expected(B.rateLosses(months([5, ...Array(13).fill(4)]))).rate, 0);
});
test('a loan rate one point up for the year costs one percent of the debt', () => near(B.rateLosses(months([4, ...Array(12).fill(5)]))[0][1], 0.01, 1e-12));
test('the two dollar series are never read across their join', () => {
  const flat = (v) => RAW.dollar.map((x) => [x[0], v]), jump = { ...RAW, dollarGoods: RAW.dollarGoods.map((x) => [x[0], 200]), dollar: flat(100) };
  assert.equal(B.macro(jump).dollar.rate, 0); assert.equal(B.macro(jump).dollar.worst, 0);
});
test('every month since 2000 is a starting point, for the dollar as for loan rates', () => assert.equal(T.dollar.n, T.loan.n));
test('a mortgage counts only when its rate can change within a year', () => {
  const m = (x) => movingMortgage({ adjustable: 1, changed: 5, first: 0, times: 1, per: 5, owed: 100, ...x });
  assert.equal(m({ adjustable: 5, changed: 1 }), 0, 'fixed'); assert.equal(m({ changed: 1 }), 100, 'changes already'); assert.equal(m({ changed: 1, per: -1 }), 0, 'will not change again');
  assert.equal(m({ first: 2026 }), 100, 'first change next year'); assert.equal(m({ first: 2029 }), 0, 'still in its fixed years'); assert.equal(m({ first: 0 }), 0, 'not known');
});
test('the engine file holds what the statistics give, and putting it in changes nothing else', () => {
  assert.deepEqual(USC.meta.macro, T); assert.deepEqual(B.withMacro(USC), USC);
  const bare = { ...USC, meta: { ...USC.meta } }; delete bare.meta.macro; const copy = JSON.stringify(bare);
  assert.deepEqual(B.withMacro(bare), USC); assert.equal(JSON.stringify(bare), copy);
});
test('a full rebuild of the calibration keeps it', () => assert.match(fs.readFileSync(path.join(__dirname, 'build-us-data.js'), 'utf8'), /withMacro\(/));
test('nobody is taken to spend more than their income', () => { for (const [, v] of T.spend) assert.ok(v > 0 && v <= 1); });
test('the sources stay on the server, the figures go to the device', () => {
  for (const set of ['us', 'all']) { const x = MODEL._bundle(set).RORUSCalib.meta.macro; assert.equal(x.sources, undefined); assert.equal(x.loan.rate, T.loan.rate); }
});

test('the usual person: one step in the money area, in dollars, and no other area moves', () => {
  const r = E.stage1(ME), x = r.macro, step = r.trace.M4.filter((s) => s.f === 'macro');
  assert.equal(step.length, 1); assert.ok(step[0].v < 0); assert.equal(x.loss, x.dollar.loss + x.loan.loss); assert.equal(x.loan.own, false);
  near(x.dollar.loss, x.dollar.spend * T.dollar.rate, .51); near(x.loan.loss, x.loan.debt * T.loan.rate, .51); assert.ok(x.dollar.loss > 0 && x.loan.loss > 0);
  for (const k in r.trace) if (k !== 'M4') assert.ok(!r.trace[k].some((s) => s.f === 'macro'), k);
});
test('renters owe less at variable rates than owners', () => assert.ok(E.stage1({ ...ME, housing: 3 }).macro.loan.debt < E.stage1(ME).macro.loan.debt));
test('people with less income spend more of it, so the dollar weighs more on them', () => {
  const share = (income) => { const r = E.stage1({ ...ME, income }); return r.macro.dollar.spend / r.A; }; assert.ok(share(2500) > share(5000)); assert.ok(share(5000) > share(15000));
});
test('the debt given in Stage 2 takes the place of the guess, dollar for dollar', () => {
  const a = E.stage2(ME, { floatLoan: 0 }), b = E.stage2(ME, { floatLoan: 300000 });
  assert.equal(a.macro.loan.loss, 0); assert.equal(b.macro.loan.own, true); assert.equal(b.macro.loan.debt, 300000); assert.equal(b.macro.loan.worst, Math.round(300000 * T.loan.worst));
  near((m4(b) - m4(a)) / (b.macro.loss - a.macro.loss), 1, .03);
});
test('no answer changes nothing, and the guess given back is the same result', () => {
  const one = E.stage1(ME), two = E.stage2(ME, {}); assert.equal(two.idx, one.idx); assert.deepEqual(two.macro, one.macro); assert.equal(two.trace2.M4, undefined);
  near(E.stage2(ME, { floatLoan: one.macro.loan.debt }).idx, one.idx, .05);
});
test('nonsense is not an amount', () => { for (const v of ['', null, -5, 'abc', NaN, Infinity, true]) assert.equal(E.stage2(ME, { floatLoan: v }).idx, E.stage1(ME).idx, String(v)); });
test('with linked investments the loan still counts in full', () => {
  const who = { ...ME, assets: { dep: 8000, coin: 30000 } };
  for (const more of [{ derivCoin: 30000 }, { derivCoin: 0 }, { invest: 20000 }, { derivCoin: 30000, annualIncome: 90000 }]) {
    const a = E.stage2(who, { deposits: 8000, ...more, floatLoan: 0 }), b = E.stage2(who, { deposits: 8000, ...more, floatLoan: 500000 });
    near((m4(b) - m4(a)) / (b.macro.loss - a.macro.loss), 1, .03);
  }
});
test('another income in Stage 2: the new share of both parts, nothing of the old', () => {
  const a = E.stage2(ME, { annualIncome: 120000, floatLoan: 0 }), b = E.stage2(ME, { annualIncome: 120000, floatLoan: 500000 });
  near((m4(b) - m4(a)) / (b.macro.loss - a.macro.loss), 1, .03); assert.equal(a.macro.dollar.loss, E.stage1({ ...ME, income: 10000 }).macro.dollar.loss);
});
test('the debt never leaves the device: what is sent is as if it had not been given', () => {
  const s2 = { credit: 700 }, given = E.stage2(ME, { ...s2, floatLoan: 200000 }), without = E.stage2(ME, s2);
  assert.deepEqual(E.serverPayload('t', ME, given), E.serverPayload('t', ME, without)); assert.ok(given.idx > without.idx); assert.ok(!E.US_S2_FIELDS.includes('floatLoan'));
});
test('Korean scores have none of it', () => { const r = E.stage1({ country: 'KR', age: 40, income: 400, house: 1 }); assert.equal(r.macro, undefined); });

/* very large investments: the area stops at 0 points, and linked balances have to take out all of what was counted */
const RICH = (coin) => ({ ...ME, income: 2000, assets: { dep: 0, coin } });
test('linked balances take a very large investment out again in full', () => {
  const linked = { deposits: 12000, invest: 20000, derivCoin: 5000 }, want = E.stage2(RICH(0), linked).m.M4;
  assert.equal(E.stage1(RICH(5000000)).m.M4, 0, 'the first stage is at the limit');
  for (const coin of [1000, 100000, 1000000, 5000000]) assert.equal(E.stage2(RICH(coin), linked).m.M4, want, String(coin));
});
test('and stay at the limit when the linked ones are as large', () => assert.equal(E.stage2(RICH(5000000), { deposits: 0, derivCoin: 10000000 }).m.M4, 0));
