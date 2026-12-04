/* Run: node --test tools/us — the U.S. Stage 2 steps of api/engine.js (a person's own records, each a published ratio) */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const USC = require('../../api/us/calib-data.js');
const KRC = require('../../api/calib-data.js');

const SOURCE = fs.readFileSync(require.resolve('../../api/engine.js'), 'utf8');
function engineWith(usCalib) {
  const self = { __rorCore: 1 };
  vm.runInNewContext(SOURCE, { self });
  return self.__rorFactory((name) => (name === 'RORUSCalib' ? usCalib : name === 'RORCalib' ? KRC : null));
}
/* made-up ratios: only the engine's arithmetic is under test */
const TABLE = () => ({
  chronic: { year: 2014, bands: [[18, 64, 0.8, 1.7], [65, 200, 0.7, 1.15]] },
  coverage: { year: 2014, under65: { private: 1.1, public: 0.4, none: 1.3 }, over65: { medicare: 0.98, medicarePrivate: 1.15, medicarePublic: 0.34 } },
  workClass: { year: 2024, rr: { private: 0.95, government: 0.5, self: 1.1 } },
  ui: { year: 2024, recipiency: 0.3, replacement: 0.4, covered: 0.9 },
  priorCrash: { year: 1998, rr: [0.93, 1.4, 1.96, 3.02] },
  carIns: { year: 2019, insurerShare: 0.537, insuredRate: 0.846 },
  tenure: { year: 2008, bands: [[0, 1, 1.5], [20, 99, 0.5]] },
  credit: { year: 2023, s: 0.25, bands: [[300, 619, 4], [620, 719, 1.5], [720, 850, 0.3]] },
  sources: {},
});
const withTable = (t) => engineWith({ ...USC, meta: { ...USC.meta, stage2: t } });
const E = withTable(TABLE());
const me = { age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, country: 'US', fx: 1, regionCat: 2 };
const r1 = (v) => Math.round(v * 10) / 10;
const pts = (rr, s) => r1(Math.max(-200, Math.min(200, -100 * Math.log2(1 - s + s * rr))));
const step = (r, mod, f) => (r.trace2[mod] || []).find((x) => x.f === f);
const JOBS = 0.5;                                              /* the share used for the county's unemployment */
const plain = (x) => JSON.parse(JSON.stringify(x));          /* the engine runs in its own context: compare values, not prototypes */
const steps = (r) => plain( Object.values(r.trace2).flat().map((x) => x.f).sort());

test('each U.S. step gives the points of its ratio', () => {
  const r = E.stage2(me, { credit: 600, workClass: 1, tenure: 0.5, coverage: 1, carCover: 1, accidents: 2, uiCovered: 0 });
  assert.equal(step(r, 'M4', 'usCredit').v, pts(4, 0.25));
  assert.equal(step(r, 'M4', 'usWorkClass').v, pts(0.5, JOBS));
  assert.equal(step(r, 'M4', 'usTenure').v, pts(1.5, JOBS));
  assert.equal(step(r, 'M4', 'usUI').v, pts(1 / (1 - 0.4 * 0.3), JOBS));
  assert.equal(step(r, 'M1', 'usCoverage').v, pts(0.4, 1));
  assert.equal(step(r, 'M3', 'usCarIns').v, pts(1 / (1 - 0.537), 1));
  assert.equal(step(r, 'M3', 'usPriorCrash').v, pts(1.96, 1));
  const good = E.stage2(me, { credit: 800, workClass: 0, tenure: 25, carCover: 0, accidents: 0, uiCovered: 1 });
  assert.equal(step(good, 'M4', 'usCredit').v, pts(0.3, 0.25));
  assert.equal(step(good, 'M4', 'usUI').v, pts((1 - 0.4 * 0.3 / 0.9) / (1 - 0.4 * 0.3), JOBS));
  assert.equal(step(good, 'M3', 'usCarIns').v, pts((1 - 0.537 / 0.846) / (1 - 0.537), 1));
  assert.equal(step(good, 'M3', 'usPriorCrash').v, pts(0.93, 1));      /* no crashes is better than average */
  assert.equal(step(good, 'M4', 'usTenure').v, pts(0.5, JOBS));
  assert.deepEqual([step(r, 'M4', 'usCredit').x.approx, step(r, 'M4', 'usCredit').x.assumed, step(r, 'M3', 'usCarIns').x.approx, step(r, 'M4', 'usTenure').x.approx], [true, true, true, true]);
  assert.equal(step(r, 'M4', 'usWorkClass').x.year, 2024);
  assert.equal(E.stage2(me, { tenure: 6 }).trace2.M4, undefined);       /* a tenure between the published bands has no figure */
});

test('chronic conditions replace the self-rated health step', () => {
  const s1 = E.stage1(me), r = E.stage2(me, { chronic2: 1 }), few = E.stage2({ ...me, age: 70 }, { chronic2: 0 });
  assert.equal(step(r, 'M1', 'usChronic').v, r1(pts(1.7, 1) - s1.healthM1));
  assert.ok(Math.abs(r.m.M1 - (s1.m.M1 - s1.healthM1 + pts(1.7, 1))) < 1);                    /* area points are whole numbers */
  assert.equal(step(few, 'M1', 'usChronic').v, r1(pts(0.7, 1) - E.stage1({ ...me, age: 70 }).healthM1));
});

test('fields the U.S. score no longer uses change nothing', () => {
  const old = { steps: 12000, screenHours: 9, visits: 20, monthlyRepay: 3000, loanBalance: 900000, pensionMonthly: 500, drivingScore: 20, propertyOwned: true,
    jobType: 4, chronic: 2, healthIns: true, carIns: true, employmentInsured: true };
  const a = E.stage2(me, old), b = E.stage2(me, {});
  assert.deepEqual(plain(a.m), plain(b.m)); assert.equal(a.idx, b.idx); assert.deepEqual(plain(a.trace2), {}); assert.equal(a.filled, 0);
});

test('blank gives no step, "No" gives the penalty', () => {
  assert.deepEqual(steps(E.stage2(me, {})), []);
  assert.deepEqual(steps(E.stage2(me, { carCover: '', uiCovered: '' })), []);
  const no = E.stage2(me, { carCover: 1, uiCovered: 0 });
  assert.ok(step(no, 'M3', 'usCarIns').v < 0); assert.ok(step(no, 'M4', 'usUI').v < 0);
});

test('people who do not drive or work get no driving or work steps', () => {
  assert.deepEqual(steps(E.stage2(me, { carCover: 2, accidents: 3 })), []);
  assert.deepEqual(steps(E.stage2(me, { workClass: 3, tenure: 0, uiCovered: 0 })), []);
  for (const occ of [11, 12, 13, 14]) assert.deepEqual(steps(E.stage2({ ...me, occ }, { tenure: 0, uiCovered: 0 })), [], 'occ ' + occ);
  assert.deepEqual(steps(E.stage2({ ...me, occ: 13 }, { workClass: 0, tenure: 0, uiCovered: 0 })), ['usTenure', 'usUI', 'usWorkClass']);   /* Stage 2 says they work now */
});

test('class of worker is skipped when stage 1 already says self-employed or public', () => {
  for (const occ of [8, 9]) assert.deepEqual(steps(E.stage2({ ...me, occ }, { workClass: 1, uiCovered: 0 })), ['usUI'], 'occ ' + occ);
});

test('coverage that does not fit the age gives no step', () => {
  assert.deepEqual(steps(E.stage2(me, { coverage: 3 })), []);
  assert.deepEqual(steps(E.stage2({ ...me, age: 70 }, { coverage: 0 })), []);
  assert.deepEqual(steps(E.stage2({ ...me, age: 70 }, { coverage: 2 })), []);            /* no figure for people over 65 without coverage */
  assert.equal(step(E.stage2(me, { coverage: 2 }), 'M1', 'usCoverage').v, pts(1.3, 1));
  assert.equal(step(E.stage2({ ...me, age: 70 }, { coverage: 5 }), 'M1', 'usCoverage').v, pts(0.34, 1));
});

test('out-of-range input is clamped or ignored, never NaN', () => {
  assert.equal(step(E.stage2(me, { credit: 0 }), 'M4', 'usCredit').x.score, 300);
  assert.equal(step(E.stage2(me, { credit: 9999 }), 'M4', 'usCredit').x.score, 850);
  assert.equal(step(E.stage2(me, { accidents: 50 }), 'M3', 'usPriorCrash').v, pts(3.02, 1));
  for (const bad of [{ accidents: -1 }, { accidents: 'two' }, { credit: 'abc' }, { coverage: 99 }, { chronic2: 7 }, { workClass: -2 }, { carCover: 9 }, { uiCovered: 5 }, { tenure: -3 }, { tenure: NaN }]) {
    const r = E.stage2(me, bad);
    assert.deepEqual(steps(r), [], JSON.stringify(bad));
    for (const v of [...Object.values(r.m), r.idx, r.idxLo, r.idxHi]) assert.ok(Number.isFinite(v), JSON.stringify(bad));
  }
  assert.equal(step(E.stage2(me, { tenure: 80 }), 'M4', 'usTenure').v, pts(0.5, JOBS));
});

test('a missing table switches off only its own step', () => {
  const all = { credit: 600, workClass: 1, tenure: 0.5, chronic2: 1, coverage: 1, carCover: 1, accidents: 2, uiCovered: 0 };
  const t = TABLE(); delete t.priorCrash; t.credit = { year: 2023, bands: 'x' }; t.ui = { recipiency: 2, replacement: 0.4, covered: 0.9 }; t.chronic = { bands: [[18, 64, 0, -1]] };
  assert.deepEqual(steps(withTable(t).stage2(me, all)), ['usCarIns', 'usCoverage', 'usTenure', 'usWorkClass']);
  for (const broken of [undefined, null, 'x', [], {}]) assert.deepEqual(steps(withTable(broken).stage2(me, all)), []);
  assert.deepEqual(steps(engineWith(null).stage2(me, all)), []);
});

test('the range uses each step\'s own uncertainty and drops the replaced health step', () => {
  const r = E.stage2(me, { chronic2: 1, credit: 600, accidents: 2, carCover: 0 });
  let se2 = 0;
  for (const k of Object.keys(r.shares)) {
    const base = -100 * Math.log2(1 / (1 + USC.L[k].rel)); let v2 = base * base;
    for (const s of r.trace[k]) { if (s.f === 'base' || (k === 'M1' && (s.f === 'usSelfHealth' || s.f === 'health'))) continue; v2 += ((E.REL[s.f] || 0.5) * Math.abs(s.v)) ** 2; }
    for (const s of r.trace2[k] || []) v2 += ((E.REL[s.f] || 0.2) * Math.abs(s.v)) ** 2;
    se2 += r.shares[k] ** 2 * v2;
  }
  assert.equal(r.band, Math.max(10, Math.round(1.96 * Math.sqrt(se2))));
  assert.deepEqual([E.REL.usChronic, E.REL.usCoverage, E.REL.usWorkClass, E.REL.usUI, E.REL.usPriorCrash, E.REL.usCarIns, E.REL.usTenure, E.REL.usCredit], [0.35, 0.35, 0.35, 0.35, 0.35, 0.45, 0.45, 0.45]);
});

test('data completeness follows what was entered', () => {
  const dc = (s1, r) => E.serverPayload('t', s1, r).data_completeness;
  assert.equal(dc(me, E.stage1(me)), 0.45);
  assert.equal(dc(me, E.stage2(me, {})), 0.45);
  assert.equal(dc(me, E.stage2(me, { credit: 700, annualIncome: 60000, workClass: 3, deposits: 0, chronic2: 0, carCover: 2 })), 0.65);   /* six of twelve, also when a field gives no step */
  const full = { credit: 700, annualIncome: 60000, workClass: 0, tenure: 3, deposits: 1, invest: 1, derivCoin: 0, chronic2: 0, coverage: 0, carCover: 0, accidents: 0, uiCovered: 1 };
  assert.equal(dc(me, E.stage2(me, full)), 0.85);
  assert.deepEqual(plain(E.US_S2_FIELDS).sort(), Object.keys(full).sort());
  const kr = { age: 40, sex: 'm', occ: 0, house: 1, income: 350, health: 1, housing: 0 };
  assert.equal(dc(kr, E.stage2(kr, { credit: 700, annualIncome: 4000, tenure: 3, visits: 2, healthIns: true, carIns: false })), 0.55);   /* five of twenty: a "no" cannot be told from a blank */
  assert.equal(dc(me, { stage: 2, top: [], shares: {}, mi: {} }), 0.45);
});

test('the engine names the Stage 2 tables it can score, so the form asks only for those', () => {
  assert.deepEqual(plain(E.s2Tables()).sort(), ['carIns', 'chronic', 'coverage', 'credit', 'priorCrash', 'tenure', 'ui', 'workClass']);
  const t = TABLE(); delete t.priorCrash; t.credit = 'x';
  assert.deepEqual(plain(withTable(t).s2Tables()).sort(), ['carIns', 'chronic', 'coverage', 'tenure', 'ui', 'workClass']);
  assert.deepEqual(plain(engineWith(null).s2Tables()), []);
  assert.deepEqual(plain(engineWith(USC).s2Tables()).sort(), ['carIns', 'chronic', 'coverage', 'credit', 'priorCrash', 'tenure', 'ui', 'workClass']);   /* the real table is complete */
});
