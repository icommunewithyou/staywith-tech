/* Run: node --test tools/us — the U.S. rule-change calculation (api/us/law-calc.js) on a small made-up table, so every expected
   amount can be worked out by hand. The real table is checked in law-data.test.js. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const X = require('../../api/us/law-calc.js');

const tax = (std, top) => ({ std: { s: std, j: std * 2, h: std * 1.5 }, br: { s: [[0, .1], [top, .2]], j: [[0, .1], [top * 2, .2]], h: [[0, .1], [top * 1.5, .2]] },
  add65: { s: 2000, j: 1600, h: 2000 }, senior: null });
const T = {
  read: '2026-12-24',
  series: {
    ssBase: [{ from: '2025-01', v: 170000 }, { from: '2026-01', v: 180000 }, { from: '2027-01', v: 190000 }],
    fedTax: [{ from: '2025-01', v: tax(10000, 40000) }, { from: '2026-01', v: tax(11000, 40000) }, { from: '2027-01', v: tax(12000, 40000) }],
    partB: [{ from: '2025-01', v: { s: [[0, 180]], j: [[0, 180]] } }, { from: '2026-01', v: { s: [[0, 200], [109000, 280]], j: [[0, 200], [218000, 280]] } },
      { from: '2027-01', v: { s: [[0, 215], [111000, 300]], j: [[0, 215], [222000, 300]] } }],
    aca: [{ from: '2025-01', v: { pct: [[1, 4, 5, 5], [4, null, 8, 8]], fpl: { base: 10000, add: 5000 } } }, { from: '2026-01', v: { pct: [[1, 4, 6, 10]], fpl: { base: 10000, add: 5000 } } },
      { from: '2027-01', v: { pct: [[1, 4, 7, 10]], fpl: { base: 10000, add: 5000 } } }],
  },
  states: {
    AA: { pay: [{ k: 'di', name: 'Disability insurance', self: false, steps: [{ from: '2025-01', v: .01 }, { from: '2026-01', v: .012 }, { from: '2027-01', v: .015 }] },
      { k: 'fl', name: 'Family leave', self: true, steps: [{ from: '2027-01', v: .005, cap: 50000 }] }],
    gas: [{ from: '2025-01', v: .3 }, { from: '2026-07', v: .32 }, { from: '2027-07', v: .4, status: 'pending' }],
    tax: [{ from: '2025-01', v: { std: { s: 0, j: 0 }, br: { s: [[0, .05]], j: [[0, .05]] }, rate: '5%' } }, { from: '2027-01', v: { std: { s: 0, j: 0 }, br: { s: [[0, .04]], j: [[0, .04]] }, rate: '4%' } }] },
    BB: {},
  },
  items: ['fedtax', 'ssbase', 'partb', 'statepay', 'statetax', 'gas', 'aca'].map((id) => ({ id, name: id })),
};
const who = (o) => ({ age: 40, occ: 0, monthly: 5000, st: 'AA', a: {}, ...o });
const run = (o, asOf) => X.compute(T, who(o), asOf || '2027-01');
const usd = (r, id) => (r.items.find((i) => i.id === id) || { usd: 0 }).usd;

test('federal tax: the larger deduction lowers the tax on the same pay', () => {
  /* 60,000 − 11,000 = 49,000 → 4,000 + 1,800; −12,000 → 48,000 → 4,000 + 1,600 */
  const r = run({}), i = r.items.find((x) => x.id === 'fedtax');
  assert.equal(i.usd, -200); assert.equal(i.day, '2027-01'); assert.match(i.change, /\$11,000 → \$12,000/);
});
test('a window that starts in December has one month of the year before', () => assert.equal(usd(run({}, '2026-12'), 'fedtax'), -200));
test('only the months after a change count', () => {
  /* July 2026 is the last change of the tax on gasoline: from Jan to Jun 2027 it is 2 cents more than a year before */
  assert.equal(usd(run({ a: { gasMonth: 50 } }), 'gas'), 6);
  assert.equal(usd(run({ a: { gasMonth: 50 } }, '2026-07'), 'gas'), 12);
  assert.equal(usd(run({ a: { gasMonth: 50 } }, '2027-07'), 'gas'), 0, 'a step that is not confirmed is not counted');
});
test('married filing jointly: the joint tax, shared by income', () => {
  /* 60,000 + 60,000 − 22,000 = 98,000 → 8,000 + 3,600; −24,000 → 96,000 → 8,000 + 3,200; half of −400 */
  assert.equal(usd(run({ a: { filing: 1, spouseIncome: 60000 } }), 'fedtax'), -200);
  const r = run({ a: { filing: 1 } });
  assert.ok(r.missing.includes('fedtax') && r.missing.includes('statetax')); assert.equal(usd(r, 'fedtax'), 0);
  /* no pay of the other one: all of it is this person's. 60,000 − 22,000 = 38,000 → 3,800; 36,000 → 3,600 */
  assert.equal(usd(run({ a: { filing: 1, spouseIncome: 0 } }), 'fedtax'), -200);
});
test('without a filing answer it is the single schedule, and the result says so', () => {
  assert.equal(run({}).single, true); assert.equal(run({ a: { filing: 0 } }).single, false); 
  /* head of household: 60,000 − 16,500 = 43,500 → 4,350; −18,000 → 42,000 → 4,200 */
  assert.equal(usd(run({ a: { filing: 2 } }), 'fedtax'), -150);
});
test('Social Security: the wage base matters above it only; both halves when self-employed', () => {
  assert.equal(usd(run({}), 'ssbase'), 0);
  assert.equal(usd(run({ monthly: 20000 }), 'ssbase'), 620);
  assert.equal(usd(run({ monthly: 20000, occ: 8 }), 'ssbase'), 1240);
  assert.equal(usd(run({ monthly: 185000 / 12 }), 'ssbase'), 310);
});
test('Part B from 65, by income', () => {
  assert.equal(usd(run({}), 'partb'), 0);
  assert.equal(usd(run({ age: 70, occ: 14, monthly: 2000 }), 'partb'), 180);
  assert.equal(usd(run({ age: 70, occ: 14, monthly: 10000 }), 'partb'), 240);
  assert.equal(usd(run({ age: 70, occ: 14, monthly: 110000 / 12 }), 'partb'), -780, 'the new limit lets this one out');
  assert.equal(usd(run({ age: 70, occ: 14, monthly: 2000, a: { coverage: 2 } }), 'partb'), 0, 'no coverage');
});
test('state programs: rate, cap, start, and who pays', () => {
  const i = run({}).items.find((x) => x.id === 'statepay');
  assert.equal(i.usd, 180 + 250); assert.match(i.change, /Disability insurance 1.2% → 1.5%/); assert.match(i.change, /Family leave 0.5% \(new\)/);
  assert.equal(usd(run({ occ: 8 }), 'statepay'), 250, 'self-employed: only where the law says so');
  assert.equal(usd(run({ occ: 9 }), 'statepay'), 0);
});
test('state income tax: only from the state table', () => {
  const i = run({}).items.find((x) => x.id === 'statetax');
  assert.equal(i.usd, -600); assert.match(i.change, /5% → 4%/); assert.equal(usd(run({ st: 'BB' }), 'statetax'), 0);
});
test('no ZIP: state items wait for it; a state without changes does not', () => {
  assert.deepEqual(run({ st: null }).missing.filter((x) => /^state/.test(x)), ['statepay', 'statetax']);
  assert.ok(!run({ st: 'BB' }).missing.some((x) => /^state/.test(x)));
});
test('gasoline: not asked of who does not drive, or where the tax did not change', () => {
  assert.ok(run({}).missing.includes('gas')); assert.ok(!run({ a: { carCover: 2 } }).missing.includes('gas')); assert.ok(!run({ st: 'BB' }).missing.includes('gas'));
});
test('Marketplace: the share of income for the benchmark plan, between two percentages', () => {
  /* one person, 25,000 = 250% of 10,000: halfway in 1–4 → 6..10 = 8%, 7..10 = 8.5% */
  assert.equal(usd(run({ monthly: 25000 / 12, a: { market: 1, taxSize: 1 } }), 'aca'), 125);
  assert.equal(usd(run({ a: { market: 0 } }), 'aca'), 0); assert.ok(run({}).missing.includes('aca'));
  assert.ok(run({ a: { market: 1 } }).missing.includes('aca'));
  assert.equal(usd(run({ monthly: 5000, a: { market: 1, taxSize: 1 } }), 'aca'), 0, 'over the limit in both years: no credit, no share');
  assert.ok(!run({ age: 70 }).missing.includes('aca'));
});
test('people without pay have no item on pay', () => {
  for (const occ of [11, 12, 13, 14]) for (const id of ['fedtax', 'ssbase', 'statepay', 'statetax']) { const r = run({ occ, monthly: 20000 }); assert.equal(usd(r, id), 0); assert.ok(!r.missing.includes(id)); }
});
test('unusable answers are missing ones, and nothing passed in is changed', () => {
  const p = who({ a: { filing: 7, spouseIncome: -5, market: 'x', taxSize: 0, gasMonth: 1e9 } }), copy = JSON.stringify([T, p]);
  const r = X.compute(T, p, '2027-01'); assert.equal(JSON.stringify([T, p]), copy);
  assert.ok(r.missing.includes('gas') && r.missing.includes('aca')); assert.equal(r.single, true);
  assert.equal(X.compute(T, who({ monthly: null }), '2027-01').missing.includes('fedtax'), true);
  assert.equal(X.compute(T, who({}), 'soon').asOf, '2027-01'); assert.equal(X.compute(T, who({}), '2025-06').asOf, '2027-01');
});
test('the sum is the sum of the lines', () => { const r = run({ a: { gasMonth: 50 } }); assert.equal(r.sum, r.items.reduce((s, i) => s + i.usd, 0)); });

test('65 and over: the extra deduction and the senior deduction, smaller as income rises', () => {
  const S = JSON.parse(JSON.stringify(T)); S.series.fedTax[2].v.senior = { v: 6000, rate: .06, from: { s: 50000, j: 100000, h: 50000 } };
  /* 60,000 − 11,000 − 2,000 = 47,000 → 5,400. 2027: − 12,000 − 2,000 − (6,000 − 6% × 10,000) = 40,600 → 4,120 */
  assert.equal(usd(X.compute(S, who({ age: 65 }), '2027-01'), 'fedtax'), -1280);
  assert.equal(usd(X.compute(S, who({ age: 64 }), '2027-01'), 'fedtax'), -200);
});
test('self-employed: half of the self-employment tax is deducted first', () => {
  assert.equal(usd(run({ occ: 8, monthly: 4500 }), 'fedtax'), -100);   /* 54,000 − 11,000 − 3,815 = 39,185, below 40,000 in both years */
  assert.equal(usd(run({ occ: 0, monthly: 4500 }), 'fedtax'), -200);   /* 43,000 and 42,000, above it in both */
});
test('state tax: a joint return has its own schedule', () => {
  const S = JSON.parse(JSON.stringify(T)); S.states.AA.tax[1].v.br.j = [[0, .02]];
  /* 60,000 + 60,000: 5% → 2% = −3,600, half of it. The single schedule would give 1% = −600 */
  assert.equal(usd(X.compute(S, who({ a: { filing: 1, spouseIncome: 60000 } }), '2027-01'), 'statetax'), -1800);
});
test('Medicare with Medicaid has no premium of its own', () => { const o = { age: 70, occ: 14, monthly: 2000 }; assert.equal(usd(run(o), 'partb'), 180); assert.equal(usd(run({ ...o, a: { coverage: 5 } }), 'partb'), 0); });
test('two programs that changed in different months are both named', () => {
  const S = JSON.parse(JSON.stringify(T)); S.states.AA.pay[0].steps[2].from = '2026-07';
  assert.match(X.compute(S, who({}), '2027-01').items.find((i) => i.id === 'statepay').change, /Disability insurance 1\.2% → 1\.5% · Family leave 0\.5% \(new\)/);
});
test('the employer answered in the second stage', () => {
  const ids = (o) => run(o).items.map((i) => i.id), pay = (o) => usd(run({ monthly: 20000, ...o }), 'ssbase');
  assert.deepEqual(ids({ a: { workClass: 3 } }), []); assert.ok(!ids({ a: { workClass: 1 } }).includes('statepay'));
  assert.equal(pay({ a: { workClass: 2 } }), 1240); assert.equal(pay({ occ: 8, a: { workClass: 0 } }), 1240, 'self-employed in the first stage stays so'); assert.equal(pay({ occ: 14, a: { workClass: 0 } }), 620);
});
test('gas is not asked about where its tax stays the same', () => {
  const S = JSON.parse(JSON.stringify(T)); S.states.AA.gas = [{ from: '2025-01', v: .3 }, { from: '2025-07', v: .32 }];
  assert.ok(X.compute(T, who({}), '2027-01').missing.includes('gas')); assert.ok(!X.compute(S, who({}), '2027-01').missing.includes('gas'));
  assert.ok(X.compute(S, who({}), '2026-05').missing.includes('gas'), 'the step of July 2025 is still inside the 24 months');
});
