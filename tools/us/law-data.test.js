/* Run: node --test tools/us — the real U.S. rule table (api/us/law-data.js): built from its source, whole, and right on
   examples worked by hand from the official figures. Update the examples when a new year's figures go in. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SRC = require('./law/changes.json');
const { check, table, reminders } = require('./build-law.js');
const T = require('../../api/us/law-data.js');
const { compute } = require('../../api/us/law-calc.js');
const plain = (x) => JSON.parse(JSON.stringify(x));
const MONTH = '2027-01';
const amounts = (who, asOf) => Object.fromEntries(compute(T, { age: 40, occ: 0, ...who }, asOf || MONTH).items.map((i) => [i.id, i.usd]));
const single = { filing: 0 };

test('the file is what the builder makes from the source, and the source passes its checks', () => { check(SRC); assert.deepEqual(plain(T), plain(table(SRC))); });
test('a wrong source is stopped', () => {
  const broken = (f) => { const s = plain(SRC); f(s); return () => check(s); };
  assert.throws(broken((s) => { s.series.ssBase.reverse(); }), /months go up/);
  assert.throws(broken((s) => { s.series.fedTax[0].v.br.s[1][1] = 12; }), /bracket/);   /* percent in place of a fraction */
  assert.throws(broken((s) => { s.series.partB[0].from = '2025-02'; }), /starts in/);
  assert.throws(broken((s) => { s.states.CA.pay[0].steps[0].v = 1.2; }), /below 5%/);
  assert.throws(broken((s) => { s.series.ssBase[0].url = ''; }), /page/);
});
test('a figure that is not confirmed never reaches the table', () => {
  const s = plain(SRC); s.series.ssBase.push({ from: '2028-01', v: 200000, status: 'pending', ref: 'not published', url: 'https://www.ssa.gov/' });
  check(s); assert.equal(table(s).series.ssBase.length, SRC.series.ssBase.length); assert.ok(reminders(s, '2026-12-24').some((x) => /ssBase 2028-01: not confirmed/.test(x)));
});
test('no address or legal reference of the source is sent to the browser', () => assert.doesNotMatch(JSON.stringify(T), /https?:|"ref"|"checked"|"status"/));

test('single, $67,920: only the federal tax changes', () => {
  /* 2026: 5,800 + 22% × (51,820 − 50,400) = 6,112.40 · 2027: 1,280 + 12% × (51,320 − 12,800) = 5,902.40 */
  assert.deepEqual(amounts({ monthly: 5660, st: 'TX', a: single }), { fedtax: -210 });
});
test('single, $200,000: more pay is taxed for Social Security', () => {
  /* 36,734 → 36,375 · 6.2% × (192,300 − 184,500) = 483.60 · California 1.3% → 1.4% of all pay */
  assert.deepEqual(amounts({ monthly: 200000 / 12, st: 'CA', a: single }), { fedtax: -359, ssbase: 484, statepay: 200 });
});
test('Maryland starts its paid leave premium in 2027', () => assert.equal(amounts({ monthly: 5660, st: 'MD', a: single }).statepay, 306));   /* 0.45% × 67,920 = 305.64 */
test('North Carolina 3.99% → 3.49%', () => assert.equal(amounts({ monthly: 5660, st: 'NC', a: single }).statetax, -276));   /* 0.5% × (67,920 − 12,750) = 275.85 */
test('Medicare Part B at 70: 12 × (209.40 − 202.90)', () => assert.equal(amounts({ age: 70, occ: 14, monthly: 2500, st: 'FL' }).partb, 78));
test('Marketplace, one person with $40,000', () => {
  /* over the poverty line 40,000 ÷ 15,650 = 2.5559 → 8.6099% · 40,000 ÷ 15,960 = 2.5063 → 8.6796% · the difference on 40,000 = 27.9 */
  assert.equal(amounts({ monthly: 40000 / 12, st: 'TX', a: { filing: 0, market: 1, taxSize: 1 } }).aca, 28);
});
test('December 2026 counts one month of the 2026 change and eleven of the 2027 one', () => {
  /* (6,112.40 − 6,391.40) ÷ 12 + 11 × (−210) ÷ 12 = −23.25 − 192.50 */
  assert.equal(amounts({ monthly: 5660, st: 'TX', a: single }, '2026-12').fedtax, -216);
});
test('every state gives whole amounts for every kind of work', () => {
  for (const st of Object.keys(T.states)) for (const occ of [0, 8, 9, 14]) for (const age of [30, 70]) for (const filing of [undefined, 0, 1, 2]) {
    const r = compute(T, { age, occ, monthly: 6000, st, a: { filing, spouseIncome: 30000, market: 1, taxSize: 2, gasMonth: 40 } }, MONTH);
    assert.ok(Number.isInteger(r.sum) && Math.abs(r.sum) < 3000, st + ' ' + r.sum); for (const i of r.items) { assert.ok(i.change && i.day, st + ' ' + i.id); assert.doesNotMatch(i.change, /undefined|NaN|null/); }
  }
});
test('state income tax, against the figures worked out from each state page', () => {
  const tax = (st, wages) => amounts({ monthly: wages / 12, st, a: single }).statetax;
  assert.equal(tax('MS', 67920), -124);     /* (67,920 − 8,300 − 10,000) × 0.25% */
  assert.equal(tax('MT', 67920), -65); assert.equal(tax('CO', 67920), -250);
  assert.equal(tax('ME', 67920), -79); assert.equal(tax('ME', 150000), -100, 'the deduction has shrunk at this income');
  assert.equal(tax('PA', 67920), undefined); assert.equal(tax('OH', 67920), undefined);
});
test('a state with a figure still to come is named, and one that is complete is not', () => {
  for (const st of ['GA', 'SC', 'NE']) assert.ok(T.gaps[st].includes('statetax'), st);
  for (const st of ['CO', 'NC', 'TX', 'PA']) assert.equal(T.gaps[st], undefined, st);
});
