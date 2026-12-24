/* Run: node --test tools/us — rule changes in the Legal area: how they enter the index, and that the answers about tax
   filing, a spouse's income, a Marketplace plan and gasoline change nothing that leaves the device. */
'use strict';
const PIN = require('./fixtures/law-pin.js'); PIN.install();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const E = require('../../api/engine.js');
const { FIELDS } = require('../../api/us/law-calc.js');
const { groupOf } = require('../../site/assets/ror-visits.js');
const { snapOf } = require('../../site/assets/ror-family.js');
const { profileOf } = require('../../site/assets/ror-offers.js');

const TOKEN = '3b6f5c8e-1d2a-4c3b-9e8f-7a6b5c4d3e2f';
const S1 = { country: 'US', fx: 1, age: 40, sex: 'm', occ: 0, house: 1, income: 9000, health: 1, housing: 0, us: { st: 'CO', fips: '08031' }, asOf: '2027-01', assets: { dep: 12000, stock: 6000, deriv: 0, coin: 0 } };
const ALL = { filing: 1, spouseIncome: 20000, market: 1, taxSize: 5, gasMonth: 400 };
const off = { change: null, enough: false };
const SNS = { use: { change: 1.2, enough: true, level: null }, night: { change: 1.2, enough: true, level: null }, harsh: { change: .6, enough: true }, burden: off, care: off, width: off };
const BEFORE = { nothing: {}, 'old answers': { credit: 700, annualIncome: 110000, tenure: 3, deposits: 500 }, SNS: { sns: SNS }, 'SNS and old answers': { credit: 700, annualIncome: 90000, sns: SNS } };
const state = (r) => ({ synced: { t: 1 }, s1: S1, r2: r });
const sent = (r) => JSON.parse(JSON.stringify({ score: E.serverPayload(TOKEN, S1, r), group: groupOf({ RORLabs: { _: { state: state(r) } } }), family: snapOf(state(r)), offers: profileOf(S1, r) }));

test('stage 1: the change is money added to the area, and the rest of the index does not move', () => {
  const r = E.stage1(S1), plain = E.stage1({ ...S1, asOf: undefined });
  /* 108,000 × 1% = 1,080 for the state program; 500 more deducted at 20% = −100 */
  assert.equal(r.law.sum, 980); assert.equal(r.law.used, 980); assert.equal(r.law.single, true); assert.equal(plain.law, undefined);
  for (const k of Object.keys(r.mi)) if (k !== 'M9') assert.equal(r.mi[k], plain.mi[k], k);
  assert.ok(Math.abs((r.el - plain.el) - 980) < 15, String(r.el - plain.el));   /* the score is kept in whole points */
});
test('less to pay adds nothing: the index is the one without the change', () => {
  const s = { ...S1, us: { st: 'TX' } }, r = E.stage1(s), plain = E.stage1({ ...s, asOf: undefined });
  assert.equal(r.law.sum, -100); assert.equal(r.law.used, 0); assert.equal(r.idx, plain.idx); assert.deepEqual([r.idxLo, r.idxHi], [plain.idxLo, plain.idxHi]);
});
test('stage 2 without a new answer is stage 1 again', () => { const a = E.stage1(S1), b = E.stage2(S1, {}); assert.deepEqual([b.idx, b.idxLo, b.idxHi, b.law], [a.idx, a.idxLo, a.idxHi, a.law]); assert.equal(b.trace2.M9, undefined); });
test('stage 2 puts its own amount in place of the first one', () => {
  const r = E.stage2(S1, { gasMonth: 100 }), one = E.stage1(S1);
  assert.equal(r.law.sum, 980 + 24); assert.ok(r.m.M9 < one.m.M9); assert.equal(r.trace2.M9.length, 1); assert.equal(r.trace2.M9[0].f, 'law2');
});
test('a very large amount stops at the end of the scale and says so', () => {
  /* new premiums of 40% of pay: far more than the area can hold */
  const steps = PIN.TABLE.states.CO.pay[0].steps, was = steps[1].v; steps[1].v = .4;
  try { const r = E.stage1(S1); assert.equal(r.law.over, true); assert.equal(r.m.M9, 0); assert.ok(r.idx > 0 && r.idxHi < 1e5 && r.idxLo > 0); } finally { steps[1].v = was; }
  assert.equal(E.stage1(S1).law.over, false);
});
test('the employer given in stage 2 decides which rules count', () => {
  const ids = (workClass) => E.stage2(S1, { workClass }).law.items.map((i) => i.id);
  assert.deepEqual(ids(0), ['fedtax', 'statepay']); assert.deepEqual(ids(1), ['fedtax'], 'government'); assert.deepEqual(ids(3), [], 'not working');
});
test('Korean scores have no U.S. rules', () => { const r = E.stage1({ country: 'KR', age: 40, income: 400, asOf: '2027-01' }); assert.equal(r.law, undefined); });

test('the example answers every new question', () => assert.deepEqual(Object.keys(ALL).sort(), FIELDS.slice().sort()));
for (const name of Object.keys(BEFORE)) {
  test('nothing that leaves the device changes with a new answer: ' + name, () => {
    const old = BEFORE[name], was = sent(E.stage2(S1, old));
    for (const a of FIELDS.map((f) => ({ [f]: ALL[f] })).concat([ALL, { filing: 0 }, { market: 0 }, { gasMonth: 0 }])) {
      const now = sent(E.stage2(S1, { ...old, ...a })); assert.deepEqual(now, was, JSON.stringify(a));
      for (const f of FIELDS) assert.ok(!JSON.stringify(now).includes(f), f);
    }
  });
}
test('the device itself shows the result with them', () => { const r = E.stage2(S1, ALL), plain = E.stage2(S1, {}); assert.notEqual(r.idx, plain.idx); assert.deepEqual(r.shared.out, { idx: plain.idx, idxLo: plain.idxLo, idxHi: plain.idxHi }); });
test('through the browser wrapper what is sent is the same, and no inner figure is shown', () => {
  const core = fs.readFileSync(path.join(__dirname, '../../web-src/ror-core.js'), 'utf8'), box = {};
  vm.runInNewContext(core.slice(core.indexOf('var SHOW={'), core.indexOf('function facade(')) + '\nthis.clean = clean;', box);
  for (const r of [E.stage1(S1), E.stage2(S1, ALL)]) { const c = box.clean(r); assert.doesNotMatch(JSON.stringify(c), /"(err|m9|lawV)"/); assert.deepEqual(JSON.parse(JSON.stringify(c.law)), JSON.parse(JSON.stringify(r.law))); }
  for (const name of Object.keys(BEFORE)) assert.deepEqual(sent(box.clean(E.stage2(S1, { ...BEFORE[name], ...ALL }))), sent(box.clean(E.stage2(S1, BEFORE[name]))), name);
});
