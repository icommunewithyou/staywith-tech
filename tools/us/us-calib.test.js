/* Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { calibration, FIGURES, BASIS } = require('./us-calib.js');

const fig = (value) => ({ value, year: 2024, source: 's', checked: 'page' });
const SIMPLE = {
  BASIS: { adults: fig(1000), meanWage: fig(50000), avgCreditScore: fig(700), residentialShare: fig(0.5) },
  FIGURES: { healthOutOfPocket: fig(2e6), workersCompBenefits: fig(1e5), injuryCostWork: fig(1), injuryCostHome: fig(2), injuryCostPublic: fig(1), crashMedical: fig(3e5), crashProductivity: fig(3e5), crashProperty: fig(4e5),
    unemployed: fig(40), fireHome: fig(1e4), fireVehicle: fig(2e4), propertyCrime: fig(6e4), fraudReported: fig(4e4), mentalTreatment: fig(5e5),
    civilCases: fig(20), judgmentShare: fig(0.25), meanJudgment: fig(10000) },
};

test('each area is the national loss per adult as a share of the mean wage', () => {
  const c = calibration(8e4, SIMPLE);
  assert.equal(c.L.M1.perAdult, 2000);
  assert.equal(c.L.M1.f, 0.04);
  assert.equal(c.L.M2.usd, 400000);            /* 100,000 ÷ work share 0.25 */
  assert.equal(c.L.M4.usd, 2000000);           /* 40 unemployed × 50,000 */
  assert.equal(c.L.M5.usd, 10000);
  assert.equal(c.L.M6.usd, 100000);
  assert.equal(c.L.M3.usd, 1000000);           /* medical + lost work + damaged vehicles; no congestion, EMS or insurance administration */
  assert.equal(c.L.M7.usd, 60000);             /* 80,000 hazard × 0.5 residential + 20,000 vehicle fires */
  assert.equal(c.L.M9.usd, 50000);             /* 20 civil cases × 25% with a judgment × 10,000 */
  assert.equal(c.meta.hazardShare, 0.667);
  assert.equal(c.meta.workShare, 0.25);
});

test('the loss rate F is the sum of the areas and the weights add up to 1', () => {
  const c = calibration(8e4, SIMPLE), sum = Object.values(c.L).reduce((s, l) => s + l.f, 0);
  assert.ok(Math.abs(c.meta.F - sum) < 1e-6);
  assert.ok(Math.abs(Object.values(c.W).reduce((s, w) => s + w, 0) - 1) < 0.005);
  assert.equal(c.W.M1, Math.round(c.L.M1.f / sum * 1000) / 1000);
});

test('a missing hazard total is refused', () => {
  assert.throws(() => calibration(0, SIMPLE), /hazardLoss/);
  assert.throws(() => calibration(undefined, SIMPLE), /hazardLoss/);
});

test('every real figure carries a source and how it was checked', () => {
  for (const [k, f] of Object.entries({ ...FIGURES, ...BASIS })) {
    assert.ok(f.value > 0, k);
    assert.ok(f.source.length > 20, k);
    assert.ok(['page', 'api', 'search', 'assumption'].includes(f.checked), k);
  }
});

test('the real calibration is in a sane range', () => {
  const c = calibration(105e9);
  assert.ok(c.meta.F > 0.05 && c.meta.F < 0.2, String(c.meta.F));
  assert.deepEqual(Object.keys(c.W), ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9']);
});

const { ageTables, AGE } = require('./us-calib.js');

test('age tables regroup the published age bands into life stages', () => {
  const simple = {
    stages: [{ from: 18, to: 34 }, { from: 35, to: null }],
    population: { bands: [{ from: 15, to: 19, n: 100 }, { from: 20, to: 24, n: 100 }, { from: 25, to: 29, n: 100 }, { from: 30, to: 34, n: 200 }, { from: 35, to: 39, n: 100 }, { from: 40, to: null, n: 400 }] },
    /* per person: 20-29 → 1, 30-39 → 2, 40+ → 4; all adults 20+: 2,400 ÷ 900 */
    fraud: { bands: [{ from: 0, to: 19, usd: 999 }, { from: 20, to: 29, usd: 200 }, { from: 30, to: 39, usd: 600 }, { from: 40, to: null, usd: 1600 }] },
    road: { unit: { k: 100, a: 10, b: 1, c: 1 }, injuryCost: 60, totalCost: 100,
      bands: [{ from: 5, to: 14, k: 9, a: 0, b: 0, c: 0, pop: 100 }, { from: 15, to: 20, k: 1, a: 0, b: 0, c: 0, pop: 100 }, { from: 21, to: 34, k: 2, a: 10, b: 0, c: 0, pop: 100 }, { from: 35, to: null, k: 1, a: 0, b: 0, c: 0, pop: 200 }],
      all: { k: 4, a: 10, b: 0, c: 0, pop: 500 } },
  };
  const t = ageTables(simple);
  assert.deepEqual(t.stages, [[18, 34], [35, null]]);
  /* 18-34 holds the 5-year groups 20-24, 25-29 (rate 1) and 30-34 (rate 2): (200 × 1 + 200 × 2) ÷ 400 = 1.5; reference 2,400 ÷ 900 */
  assert.deepEqual(t.fraud.rr, [0.563, 1.35]);                     /* 35+: (100 × 2 + 400 × 4) ÷ 500 = 3.6 */
  /* road: cost per person 18-34 = (3 × 100 + 10 × 10) ÷ 200 = 2; 35+ = 100 ÷ 200 = 0.5; everyone = 500 ÷ 500 = 1 */
  assert.deepEqual(t.road.rr, [2, 0.5]);
  assert.equal(t.road.s, 0.6);
});

test('the real age tables cover adult life in six stages around the national average', () => {
  const t = ageTables();
  assert.deepEqual(t.stages, [[18, 24], [25, 34], [35, 54], [55, 64], [65, 74], [75, null]]);
  for (const part of [t.fraud, t.road]) {
    assert.equal(part.rr.length, 6);
    for (const rr of part.rr) assert.ok(rr > 0.3 && rr < 2.5, String(rr));
    assert.ok(part.year >= 2023 && part.sources.length > 0);
  }
  assert.ok(t.road.s > 0.4 && t.road.s < 0.7, String(t.road.s));
  assert.ok(t.road.rr[0] > t.road.rr[5]);                           /* young adults are hurt on the road more often than people over 75 */
  for (const k of ['population', 'fraud', 'road']) { assert.ok(AGE[k].source.length > 20, k); assert.ok(['page', 'api'].includes(AGE[k].checked), k); }
});

const { investTable, INVEST } = require('./us-calib.js');

test('investment loss rates are the declines of the down years spread over every year', () => {
  const simple = { leverage: 10,
    stock: { returns: [[2001, 0.10], [2002, -0.20], [2003, 0.05], [2004, -0.04]] },
    coin: { yearEnd: [[2000, 100], [2001, 50], [2002, 200], [2003, 150]] } };
  const t = investTable(simple);
  assert.deepEqual(t.dep, { rate: 0 });
  /* stocks: (0.20 + 0.04) ÷ 4 years */
  assert.deepEqual(t.stock, { rate: 0.06, years: '2001–2004', downYears: 2, n: 4, worst: -0.2 });
  /* coin: 100 → 50 is −50%, 200 → 150 is −25%: (0.50 + 0.25) ÷ 3 years */
  assert.deepEqual(t.coin, { rate: 0.25, years: '2001–2003', downYears: 2, n: 3, worst: -0.5 });
  /* futures and options at 10× the stock decline, never more than everything: (1 + 0.4) ÷ 4 */
  assert.deepEqual(t.deriv, { rate: 0.35, leverage: 10 });
});

test('the real U.S. investment table comes from U.S. market figures', () => {
  const t = investTable();
  assert.equal(t.stock.n, 21);
  assert.equal(t.stock.downYears, 3);                              /* 2008, 2018, 2022 */
  assert.ok(Math.abs(t.stock.worst + 0.3655) < 0.001, String(t.stock.worst));   /* 2008: −36.55% */
  assert.ok(t.stock.rate > 0.02 && t.stock.rate < 0.04, String(t.stock.rate));
  assert.equal(t.coin.n, 8);
  assert.ok(t.coin.rate > 0.15 && t.coin.rate < 0.22, String(t.coin.rate));
  assert.ok(t.deriv.rate > t.stock.rate && t.deriv.rate < 0.2, String(t.deriv.rate));
  assert.equal(t.dep.rate, 0);
  assert.ok(t.sources.length >= 2 && t.sources.every((s) => !/[가-힣]/.test(s)));
  for (const k of ['stock', 'coin']) { assert.ok(INVEST[k].source.length > 20, k); assert.ok(['page', 'api'].includes(INVEST[k].checked), k); }
  assert.equal(INVEST.derivChecked, 'assumption');
});

/* ---- the person: kind of work, age, living alone ---- */
const { personTables, PERSON } = require('./us-calib.js');

test('personTables: ratios follow the published figures', () => {
  const adults = BASIS.adults.value, t = personTables(adults), e = PERSON.employed.value / adults;
  assert.equal(t.occ.jobs.rr.length, 15); assert.equal(t.occ.injury.rr.length, 15);
  assert.equal(t.occ.jobs.rr[0], 0.875);                              /* office: 3.5% ÷ 4.0% */
  assert.equal(t.occ.jobs.rr[7], 1.45);                               /* transportation: 5.8% ÷ 4.0% */
  assert.equal(t.occ.jobs.rr[9], 0.525);                              /* government: 2.1% ÷ 4.0% */
  assert.deepEqual(t.occ.jobs.rr.slice(11), [null, null, null, null]);
  assert.deepEqual(t.occ.injury.rr.slice(11), [0, 0, 0, 0]);
  assert.ok(Math.abs(t.occ.injury.rr[0] - 40.4 / 140.8 / e) < 0.001);
  assert.ok(Math.abs(t.occ.injury.rr[8] - 1 / e) < 0.001);            /* self-employed: the all-occupations rate */
  /* a mixed answer lies between its groups */
  const tech = t.occ.jobs.rr[2]; assert.ok(tech > 1.8 / 4 && tech < 2.8 / 4, String(tech));
  assert.deepEqual(t.medAge.bands.map(b => [b[0], b[1]]), [[19, 44], [45, 64], [65, 84], [85, null]]);
  assert.ok(t.medAge.bands[0][2] < 1 && t.medAge.bands[3][2] > t.medAge.bands[2][2] && t.medAge.bands[2][2] > 1);
  assert.deepEqual(t.alone.rr, [1.432, 0.918]);
  assert.equal(t.sources.length, 16);
  /* fourth round */
  { const R = PERSON.mindStatus.rows, w = (i) => (R.wages[i] * R.wages[2] + R.self[i] * R.self[2]) / (R.wages[2] + R.self[2]);
    assert.equal(t.occ.mind.rr[11], Math.round((R.student[0] / w(0) + R.student[1] / w(1)) / 2 * 1000) / 1000);
    assert.deepEqual([t.occ.mind.rr[8], t.occ.mind.rr[12], t.occ.mind.rr[13], t.occ.mind.rr[14]], [0.824, 1.085, 1.786, 0.721]); assert.equal(t.occ.mind.rr[9], null); }
  assert.deepEqual([t.fraudSex.m, t.fraudSex.f], [0.928, 1.069]);
  /* third round: accidents */
  assert.deepEqual(t.accAge.bands.map(b => b[2]), [0.497, 0.566, 0.658, 0.916, 1.236, 3.184]);
  assert.deepEqual(t.accAge.m, [0.566, 0.696, 0.816, 1.08, 1.265, 2.923]);
  assert.deepEqual(t.accAge.f, [0.424, 0.432, 0.499, 0.758, 1.211, 3.379]);
  { const C = PERSON.accidents, cost = [...C.m, ...C.f].slice(4, 18).concat(C.f.slice(4)).length; assert.equal(cost, 28);
    const c2024 = C.m[4] / C.popM[4], all = (C.m.slice(4).reduce((a, b) => a + b, 0) + C.f.slice(4).reduce((a, b) => a + b, 0)) / (C.popM.slice(4).reduce((a, b) => a + b, 0) + C.popF.slice(4).reduce((a, b) => a + b, 0));
    assert.equal(t.accAge.m[0], Math.round(c2024 / all * 1000) / 1000); }   /* 18–24 uses the 20–24 group */
  assert.throws(() => personTables(BASIS.adults.value, { ...PERSON, accidents: { ...PERSON.accidents, m: [1, 2] } }), /five-year groups/);
  /* second round */
  assert.equal(t.occ.road.rr[7], Math.round(16 / 3.6 / e * 1000) / 1000);   /* transportation: 16 ÷ 3.6 roadway cases, against the average adult */
  assert.deepEqual(t.occ.road.rr.slice(11), [0, 0, 0, 0]);
  assert.equal(t.occ.road.s, Math.round(1942 / 40901 * 1000) / 1000);
  assert.equal(t.occ.mind.rr[0], Math.round((18.5 / 14.2 + 11.1 / 9.6) / 2 * 1000) / 1000);
  assert.equal(t.occ.mind.rr[9], null);
  assert.deepEqual(t.health.rr, [0.651, 0.992, 1.159, 1.416, 2.149]);
  assert.equal(t.medAge.m.length, 4); assert.ok(t.medAge.f[0] > t.medAge.m[0]);
  assert.ok(Math.abs(t.spouse.rr[0] - 0.548) < 0.002 && Math.abs(t.spouse.rr[1] - 1.471) < 0.002);
  assert.equal(t.spouse.withSpouse.length, 8);
});

test('personTables: the age ratios average to 1 over the people they cover, and living alone over all adults', () => {
  const t = personTables(BASIS.adults.value), people = PERSON.medical.bands.map(b => b.all / b.perPerson), total = people.reduce((s, n) => s + n, 0);
  const mean = t.medAge.bands.reduce((s, b, i) => s + b[2] * people[i], 0) / total;
  assert.ok(Math.abs(mean - 1) < 0.002, String(mean));
  assert.ok(Math.abs(0.16 * t.alone.rr[0] + 0.84 * t.alone.rr[1] - 1) < 0.002);
});

test('personTables: refuses missing figures', () => {
  assert.throws(() => personTables(BASIS.adults.value, { ...PERSON, occupations: [{ groups: [99] }] }), /occupation group 99/);
  assert.throws(() => personTables(100, PERSON), /employed share/);
  assert.throws(() => personTables(BASIS.adults.value, { ...PERSON, occupations: [{ cls: 'nobody' }] }), /unemployment rate/);
});

test('calibration: the person tables are part of the published table', () => {
  const c = calibration(1e11);
  assert.deepEqual(c.meta.person, personTables(BASIS.adults.value));
});

test('personTables: figures by sex add up to the figures for everyone, and married and unmarried to all the unemployed', () => {
  const M = PERSON.medical;
  M.bands.forEach((b, i) => { assert.equal(M.m[i][0] + M.f[i][0], b.oop); assert.ok(Math.abs(M.m[i][1] + M.f[i][1] - b.all) <= 1); });
  const S = PERSON.spouse, n = [...S.married, ...S.others].reduce((s, x) => s + x[0], 0);
  assert.ok(Math.abs(n - 6761) <= 2, String(n));                     /* BLS: 6,761 thousand unemployed in 2024 */
  assert.throws(() => personTables(BASIS.adults.value, PERSON, 100), /work share of road deaths/);
});

test('a missing or broken survey table is reported by name, or left out, instead of crashing', () => {
  const adults = BASIS.adults.value;
  assert.throws(() => personTables(adults, { ...PERSON, fraudSex: undefined }), /fraud by sex needs/);
  assert.throws(() => personTables(adults, { ...PERSON, fraudSex: { victims: { m: 1 }, adults: { m: 1, f: 1 } } }), /fraud by sex needs/);
  assert.throws(() => personTables(adults, { ...PERSON, mindStatus: { ...PERSON.mindStatus, rows: { ...PERSON.mindStatus.rows, student: [25, 0, 4.9] } } }), /no mental-health figures for student/);
  /* without the employment-status survey the answers it covered simply have no figure, and the engine keeps its own value */
  for (const mindStatus of [undefined, { ...PERSON.mindStatus, occupations: undefined }]) {
    const rr = personTables(adults, { ...PERSON, mindStatus }).occ.mind.rr;
    assert.deepEqual([8, 11, 12, 13, 14].map(i => rr[i]), [null, null, null, null, null]);
    assert.ok(rr[0] > 0);
  }
});

const { stage2Tables, STAGE2 } = require('./us-calib.js');

/* a small made-up table: only the arithmetic is under test */
const S2 = () => ({
  chronic: { year: 2014, checked: 'page', source: 'x', bands: [{ from: 18, to: 64, few: { mean: 600, share: 70 }, many: { mean: 1300, share: 30 } }, { from: 65, to: 200, all: 1000, few: { mean: 800 }, many: { mean: 1500 } }] },
  coverage: { year: 2014, checked: 'page', source: 'x', under65: { all: 500, private: { mean: 600 }, public: { mean: 250 }, none: { mean: 700 } },
    over65: { medicare: { mean: 1200, share: 40 }, medicarePrivate: { mean: 1400, share: 50 }, medicarePublic: { mean: 400, share: 10 } } },
  workClass: { year: 2024, checked: 'page', source: 'x', all: 4, private: 3.8, government: 2, self: 4.4 },
  ui: { year: 2024, checked: 'page', source: 'x', recipiency: 0.3, replacement: 0.4, coveredJobs: 150, employed: 160 },
  priorCrash: { year: 1998, checked: 'page', source: 'x', groups: [{ drivers: 800, rate: 10 }, { drivers: 150, rate: 15 }, { drivers: 40, rate: 20 }, { drivers: 10, rate: 30 }] },
  carIns: { year: 2019, checked: 'page', source: 'x', insurerShare: 0.5, uninsured: 0.2 },
  tenure: { year: 2008, checked: 'page', source: 'x', all: 10, bands: [[0, 1, 15], [20, 99, 5]] },
  credit: { year: 2023, checked: 'page', source: 'x', all: 4, bands: [[300, 619, 16], [620, 719, 6], [720, 850, 1]], share: { value: 0.25, checked: 'assumption', source: 'ours' } },
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 6e-5, a + ' is not ' + b);

test('stage2 tables: each ratio is the group value over the share-weighted average', () => {
  const t = stage2Tables(S2());
  near(t.chronic.bands[0][2], 600 / 810); near(t.chronic.bands[0][3], 1300 / 810);
  near(t.chronic.bands[1][2], 0.8); near(t.chronic.bands[1][3], 1.5);            /* a printed average is used as it is */
  assert.deepEqual(t.chronic.bands.map((b) => [b[0], b[1]]), [[18, 64], [65, 200]]);
  near(t.coverage.under65.private, 1.2); near(t.coverage.under65.public, 0.5); near(t.coverage.under65.none, 1.4);
  near(t.coverage.over65.medicare, 1200 / 1220); near(t.coverage.over65.medicarePublic, 400 / 1220);
  near(t.workClass.rr.private, 0.95); near(t.workClass.rr.government, 0.5); near(t.workClass.rr.self, 1.1);
  assert.deepEqual([t.ui.recipiency, t.ui.replacement], [0.3, 0.4]); near(t.ui.covered, 150 / 160);
  const avg = (800 * 10 + 150 * 15 + 40 * 20 + 10 * 30) / 1000;
  t.priorCrash.rr.forEach((r, i) => near(r, [10, 15, 20, 30][i] / avg));
  assert.deepEqual([t.carIns.insurerShare, t.carIns.insuredRate], [0.5, 0.8]);
  assert.deepEqual(t.tenure.bands, [[0, 1, 1.5], [20, 99, 0.5]]);
  assert.deepEqual(t.credit.bands, [[300, 619, 4], [620, 719, 1.5], [720, 850, 0.25]]); assert.equal(t.credit.s, 0.25);
  assert.equal(t.chronic.year, 2014); assert.equal(t.sources.chronic, 'x');
});

test('stage2 tables: a table with a missing or non-positive figure is left out, the others stay', () => {
  const a = S2(); delete a.priorCrash.groups[2].drivers; a.workClass.all = 0; delete a.credit.share; a.carIns.insurerShare = 1; delete a.tenure;
  const t = stage2Tables(a);
  for (const k of ['priorCrash', 'workClass', 'credit', 'carIns', 'tenure']) { assert.equal(t[k], undefined, k); assert.equal(t.sources[k], undefined, k); }
  assert.ok(t.chronic && t.coverage && t.ui);
  const b = S2(); delete b.coverage.over65.medicare.share; delete b.chronic.bands[0].few.share;
  const u = stage2Tables(b);
  assert.equal(u.coverage.over65, undefined); assert.ok(u.coverage.under65);       /* one age band can stand without the other */
  assert.deepEqual(u.chronic.bands.map((x) => x[0]), [65]);
  assert.deepEqual(stage2Tables({}), { sources: {} });
});

test('stage2 tables: every figure used carries a source and a checked level', () => {
  for (const [k, v] of Object.entries(STAGE2)) {
    if (k === 'sns') { assert.equal(v.checked, 'assumption'); assert.equal(v.source, undefined); continue; }   /* the person's own record, no statistic (2026-12-21) */
    assert.ok(typeof v.source === 'string' && v.source.length > 20, k + ' source'); assert.ok(v.year, k + ' year');
    assert.ok(['page', 'api'].includes(v.checked), k + ' checked');
  }
  if (STAGE2.credit) assert.equal(STAGE2.credit.share.checked, 'assumption');
  const real = stage2Tables(STAGE2);
  for (const k of Object.keys(STAGE2)) assert.ok(real[k], k + ' is complete');
  assert.equal(calibration(1e9).meta.stage2.sources.chronic, real.sources.chronic);
});
