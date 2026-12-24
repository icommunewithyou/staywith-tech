/* Run: node --test tools/us — the U.S. region steps of api/engine.js */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../api/engine.js');

const USC = require('../../api/us/calib-data.js');
const KRC = require('../../api/calib-data.js');

const NAT = [22, 17, 10, 30, 5, 11, 75];
const r1 = (v) => Math.round(v * 10) / 10;
const base = { age: 40, sex: 'm', occ: 0, house: 1, income: 4500, health: 1, housing: 0, country: 'US', fx: 1 };
const us = (extra) => ({ fips: '06037', name: 'Los Angeles', st: 'CA', nh: NAT, ...extra });
const step = (r, mod, f) => r.trace[mod].find(s => s.f === f);

test('a county at the U.S. average changes nothing', () => {
  const avg = E.stage1({ ...base, us: us({ d: 1, dl: 'county', u: 3.6, j: 1, jl: 'county', h: NAT, hl: 'county' }) });
  /* M6 differs only by the location-type guess used without a county, M9 only by the state's fines (us-legal.test.js) */
  assert.deepEqual({ ...avg.m, M6: 0, M9: 0 }, { ...E.stage1(base).m, M6: 0, M9: 0 });
  assert.deepEqual(avg.trace.M9.map(x => x.f).filter(f => f !== 'usFines'), E.stage1(base).trace.M9.map(x => x.f));
});

test('more disaster loss lowers the Disaster score, less raises it', () => {
  const hi = E.stage1({ ...base, us: us({ d: 2, dl: 'county' }) }), lo = E.stage1({ ...base, us: us({ d: 0.5, dl: 'county' }) });
  const s = USC.meta.hazardShare;                        /* natural hazards' share of the U.S. disaster loss */
  assert.equal(step(hi, 'M7', 'usHazard').v, r1(-100 * Math.log2(1 - s + s * 2)));
  assert.ok(step(lo, 'M7', 'usHazard').v > 0);
  assert.deepEqual(step(hi, 'M7', 'usHazard').x.level, 'county');
});

test('extreme ratios are clipped', () => {
  const a = E.stage1({ ...base, us: us({ d: 9.7, dl: 'county', j: 30, jl: 'county', u: 90 }) }), b = E.stage1({ ...base, us: us({ d: 4, dl: 'county', j: 2, jl: 'county', u: 7.2 }) });
  assert.equal(step(a, 'M7', 'usHazard').v, step(b, 'M7', 'usHazard').v);
  assert.equal(step(a, 'M4', 'usJobs').v, step(b, 'M4', 'usJobs').v);
});

test('unemployment moves Money, chronic illness moves Health, depression moves Mind', () => {
  const r = E.stage1({ ...base, us: us({ u: 5.4, j: 1.5, jl: 'state', h: [33, 25.5, 12, 36, 6, 11, 75], hl: 'county' }) });
  assert.equal(step(r, 'M4', 'usJobs').v, -32.2);       /* 0.5 + 0.5 × 1.5 = 1.25 */
  assert.equal(step(r, 'M4', 'usJobs').x.level, 'state');
  assert.equal(step(r, 'M1', 'usHealth').v, -13.8);     /* mean(1.2, 1.2, 1.2) = 1.2 → 1.1 */
  assert.equal(step(r, 'M8', 'usMind').v, -23.3);       /* mean(1.5, 1.5) = 1.5 → clipped to 1.35 → 0.5 + 0.5 × 1.35 = 1.175 */
});

test('the location-type guess is used only when there is no county', () => {
  const typed = E.stage1({ ...base, regionCat: 4 }), zip = E.stage1({ ...base, regionCat: 4, us: us({ d: 1.2, dl: 'county' }) });
  assert.ok(step(typed, 'M7', 'regionType'));
  assert.equal(step(zip, 'M7', 'regionType'), undefined);
  assert.equal(zip.region, 'us');
});

test('malformed county data is ignored, never trusted', () => {
  const plain = E.stage1({ ...base, regionCat: 2 });
  for (const bad of [null, 'x', 7, [], { d: 'NaN', j: -1, h: 'no', nh: null }, { d: Infinity, h: [1, 2], nh: NAT }, { h: NAT, nh: [0, 0, 0, 0, 0, 0, 0] }]) {
    assert.deepEqual(E.stage1({ ...base, regionCat: 2, us: bad }).m, plain.m, JSON.stringify(bad));
  }
});

test('Korean scoring ignores U.S. county data', () => {
  const kr = { ...base, country: 'KR', fx: 10000, income: 363, sido: '서울특별시', sgg: '종로구' };
  assert.deepEqual(E.stage1({ ...kr, us: us({ d: 3, dl: 'county' }) }).m, E.stage1(kr).m);
});

test('U.S. users are scored on the U.S. baseline, Korean users on the Korean one', () => {
  const usr = E.stage1({ ...base, regionCat: 2 }), kr = E.stage1({ ...base, country: 'KR', fx: 10000, income: 363, sido: '서울특별시', sgg: '종로구' });
  assert.equal(usr.cal, 'US');
  assert.equal(kr.cal, 'KR');
  assert.deepEqual(E.weights('US'), USC.W);
  assert.deepEqual(E.weights('KR'), KRC.W);
  assert.deepEqual(E.weights(), KRC.W);
});

test('the same area scores give a different total and different shares under each baseline', () => {
  const m = { M1: 450, M2: 500, M3: 500, M4: 500, M5: 500, M6: 500, M7: 500, M8: 500, M9: 500 };
  const us = E.shares(m, 'US'), kr = E.shares(m, 'KR');
  assert.ok(Math.abs(Object.values(us).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.ok(kr.M1 > us.M1);                              /* health is 40% of the Korean loss, 27% of the U.S. one */
  assert.ok(us.M3 > kr.M3);
});

test('an all-500 profile is exactly 500 under the U.S. baseline', () => {
  const flat = { M1: 500, M2: 500, M3: 500, M4: 500, M5: 500, M6: 500, M7: 500, M8: 500, M9: 500 };
  const sumW = Object.values(USC.W).reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(E.burden(flat, 'US') - USC.meta.F * sumW) < 1e-12);
});

test('the neutral income for a U.S. user is the U.S. mean wage', () => {
  const at = (income) => E.stage1({ ...base, regionCat: 2, income }).trace.M4.find(s => s.f === 'income');
  assert.equal(at(Math.round(USC.meta.Yref / 12)), undefined);        /* at the mean: no adjustment */
  assert.ok(at(9000).v > 0);
  assert.ok(at(2500).v < 0);
});

test('a U.S. credit score is read from the published score bands, a Korean one on its own scale', () => {
  const credit = (score, country) => { const s1 = country === 'KR' ? { ...base, country: 'KR', fx: 10000, income: 363 } : { ...base, regionCat: 2 };
    const step = (E.stage2(s1, { credit: score }).trace2.M4 || []).find(s => s.f === (country === 'KR' ? 'credit' : 'usCredit')); return step ? step.v : 0; };
  const C = USC.meta.stage2.credit, band = (score) => r1(-100 * Math.log2(1 - C.s + C.s * C.bands.find(b => score >= b[0] && score <= b[1])[2]));
  assert.equal(credit(770), band(770));
  assert.ok(credit(770) > 0 && credit(660) < 0 && credit(500) < credit(660));   /* past-due balances fall as the score rises */
  assert.equal(credit(2000), credit(850));                /* out of range: clamped, not trusted */
  assert.equal(credit(-5), credit(300));
  assert.equal(credit('abc'), 0);
  assert.equal(credit(800, 'KR'), 20);                    /* Korean scale unchanged: (800 − 700) ÷ 5 */
  assert.equal(credit(500, 'KR'), -40);
});

test('with the fine-particle share calibrated, the AQI step on Health is replaced by a PM2.5 step on Disaster', () => {
  const S = USC.meta.airShare;
  assert.ok(S > 0 && S < 1, 'airShare ' + S);
  const hi = E.stage1({ ...base, us: us({ a: 1.5, am: 72, ab: 100, ap: 1.8, apl: 'county', apm: 10.9, apd: 2.5 }) }), lo = E.stage1({ ...base, us: us({ ap: 0.4, apl: 'state', apm: 5.6 }) }), none = E.stage1({ ...base, us: us({ d: 1, dl: 'county' }) });
  assert.equal(step(hi, 'M1', 'usAir'), undefined);   /* the AQI step no longer moves Health */
  assert.equal(step(hi, 'M7', 'usAirPm').v, r1(-100 * Math.log2(1 - S + S * 1.8)));
  assert.ok(step(lo, 'M7', 'usAirPm').v > 0);
  assert.deepEqual([step(hi, 'M7', 'usAirPm').x.pm, step(hi, 'M7', 'usAirPm').x.dpm, step(hi, 'M7', 'usAirPm').x.level], [10.9, 2.5, 'county']);
  assert.equal(step(lo, 'M7', 'usAirPm').x.level, 'state');
  assert.equal(step(none, 'M7', 'usAirPm'), undefined);   /* no figure, no step */
  assert.ok(hi.m.M7 < none.m.M7 && lo.m.M7 > none.m.M7);
});

test('the PM2.5 step is clipped and ignores bad input', () => {
  const far = E.stage1({ ...base, us: us({ ap: 40 }) }), edge = E.stage1({ ...base, us: us({ ap: 4 }) });
  assert.equal(step(far, 'M7', 'usAirPm').v, step(edge, 'M7', 'usAirPm').v);
  for (const bad of ['1.5', -1, 0, NaN, null, {}]) assert.equal(step(E.stage1({ ...base, us: us({ ap: bad }) }), 'M7', 'usAirPm'), undefined);
  const x = step(E.stage1({ ...base, us: us({ ap: 1.2, apm: 'x', apd: -3 }) }), 'M7', 'usAirPm').x;
  assert.deepEqual([x.pm, x.dpm], [null, null]);
});

test('absurd fine-particle figures from the caller are not echoed back', () => {
  const x = step(E.stage1({ ...base, us: us({ ap: 1e308, apm: 99999, apd: 5000 }) }), 'M7', 'usAirPm').x;
  assert.deepEqual([x.pm, x.dpm], [null, null]);
});

test('the hazard step now speaks for the natural-hazard share of a Disaster area that includes the air', () => {
  assert.ok(USC.meta.hazardShare + USC.meta.airShare < 1);
  const x = step(E.stage1({ ...base, us: us({ d: 2, dl: 'county' }) }), 'M7', 'usHazard').x;
  assert.equal(x.s, USC.meta.hazardShare);
});

test('income is divided by the state price level before it is compared with the U.S. average wage', () => {
  const ref = Math.round(USC.meta.Yref / 12), income = ref * 2;        /* twice the average wage: +25 points before any price adjustment */
  const plain = E.stage1({ ...base, income, us: us({}) }), dear = E.stage1({ ...base, income, us: us({ p: 1.1072 }) }), cheap = E.stage1({ ...base, income: ref, us: us({ p: 0.87 }) });
  assert.equal(step(plain, 'M4', 'income').v, 25);
  assert.equal(step(dear, 'M4', 'income').v, r1(25 * Math.log2(2 / 1.1072)));
  assert.ok(step(cheap, 'M4', 'income').v > 0);                       /* an average wage goes further where prices are low */
  assert.deepEqual(step(dear, 'M4', 'income').x, { income, ref, p: 1.107, st: 'CA' });
  assert.deepEqual(step(plain, 'M4', 'income').x, { income, ref });
});

test('the price level is limited to the range the states span and bad values are ignored', () => {
  const income = Math.round(USC.meta.Yref / 12) * 1.5, v = (p) => step(E.stage1({ ...base, income, us: us({ p }) }), 'M4', 'income').v;
  const plain = step(E.stage1({ ...base, income, us: us({}) }), 'M4', 'income').v;
  assert.equal(v(9), v(1.25));
  assert.equal(v(0.01), v(0.8));
  assert.ok(v(1.25) < plain && v(0.8) > plain);
  for (const bad of ['1.2', -1, 0, NaN, null]) assert.equal(v(bad), plain);
  assert.equal(step(E.stage1({ age: 40, sex: 'm', occ: 0, house: 1, income: 700, health: 1, housing: 0, us: { p: 1.2, st: 'CA' } }), 'M4', 'income').x.p, undefined);   /* Korean scores never use it */
});

test('more property crime than the U.S. rate lowers the Crime score by its share of the crime loss', () => {
  const s = USC.meta.crimeShare, hi = E.stage1({ ...base, us: us({ c: 2, cl: 'county' }) }), lo = E.stage1({ ...base, us: us({ c: 0.5, cl: 'state' }) });
  assert.ok(s > 0.4 && s < 0.8, String(s));
  assert.equal(step(hi, 'M6', 'usCrime').v, r1(-100 * Math.log2(1 - s + s * 2)));
  assert.ok(step(lo, 'M6', 'usCrime').v > 0);
  assert.equal(step(lo, 'M6', 'usCrime').x.level, 'state');
  assert.equal(step(E.stage1({ ...base, us: us({ c: 99, cl: 'county' }) }), 'M6', 'usCrime').v, step(E.stage1({ ...base, us: us({ c: 3, cl: 'county' }) }), 'M6', 'usCrime').v);
  assert.equal(step(E.stage1({ ...base, us: us({ c: 'x' }) }), 'M6', 'usCrime'), undefined);
});

test('U.S. scores use U.S. age figures for fraud and road injuries, never the Korean ones', () => {
  const A = USC.meta.age, r = E.stage1({ ...base, age: 40 }), stageOf = (age) => A.stages.findIndex(([from, to]) => age >= from && (to == null || age <= to));
  const road = step(r, 'M3', 'usRoadAge'), fraud = step(r, 'M6', 'usFraudAge'), i = stageOf(40);
  assert.equal(road.v, r1(-100 * Math.log2(1 - A.road.s + A.road.s * A.road.rr[i])));
  const f = 1 - USC.meta.crimeShare;
  assert.equal(fraud.v, r1(-100 * Math.log2(1 - f + f * A.fraud.rr[i])));
  assert.deepEqual([road.x.from, road.x.to, fraud.x.from, fraud.x.to], [35, 54, 35, 54]);
  assert.equal(step(r, 'M3', 'roadAge'), undefined);
  assert.equal(step(r, 'M6', 'fraud'), undefined);
  assert.equal(step(E.stage1({ ...base, age: 18 }), 'M3', 'usRoadAge').x.from, 18);
  assert.deepEqual([step(E.stage1({ ...base, age: 99 }), 'M3', 'usRoadAge').x.from, step(E.stage1({ ...base, age: 99 }), 'M3', 'usRoadAge').x.to], [75, null]);
});

test('Korean scores keep the Korean age figures', () => {
  const kr = E.stage1({ ...base, country: 'KR', fx: 10000, income: 363, sido: '서울특별시', sgg: '종로구' });
  assert.ok(step(kr, 'M3', 'roadAge'));
  assert.ok(step(kr, 'M6', 'fraud'));
  assert.equal(step(kr, 'M3', 'usRoadAge'), undefined);
  assert.equal(step(kr, 'M6', 'usFraudAge'), undefined);
});

test('U.S. scores use U.S. investment loss rates, Korean scores the Korean ones', () => {
  const assets = { dep: 1000, stock: 3000, deriv: 500, coin: 800 }, UI = USC.meta.invest, KI = KRC.invest;
  const usStep = step(E.stage1({ ...base, assets }), 'M4', 'invest');
  const rates = (s) => Object.fromEntries(s.x.items.map((i) => [i.k, i.rate]));
  assert.deepEqual(rates(usStep), { dep: 0, stock: UI.stock.rate, deriv: UI.deriv.rate, coin: UI.coin.rate });
  assert.equal(usStep.x.loss, Math.round(3000 * UI.stock.rate + 500 * UI.deriv.rate + 800 * UI.coin.rate));
  assert.notEqual(UI.stock.rate, KI.stock.rate);
  const krStep = step(E.stage1({ ...base, country: 'KR', fx: 10000, income: 363, assets }), 'M4', 'invest');
  assert.deepEqual(rates(krStep), { dep: 0, stock: KI.stock.rate, deriv: KI.deriv.rate, coin: KI.coin.rate });
});

test('without a complete U.S. investment table, U.S. scores fall back to the Korean rates and say so', () => {
  const assets = { stock: 3000, coin: 800 }, kept = USC.meta.invest, KI = KRC.invest;
  try {
    for (const broken of [undefined, { ...kept, coin: undefined }, { ...kept, stock: { rate: null } }, { ...kept, deriv: { rate: 1.5 } }]) {
      USC.meta.invest = broken;
      const s = step(E.stage1({ ...base, assets }), 'M4', 'invest');
      assert.deepEqual(s.x.items.map((i) => i.rate), [KI.stock.rate, KI.coin.rate]);
      assert.equal(s.x.us, undefined);
    }
  } finally { USC.meta.invest = kept; }
  assert.equal(step(E.stage1({ ...base, assets }), 'M4', 'invest').x.us, true);
  assert.equal(step(E.stage1({ ...base, country: 'KR', fx: 10000, income: 363, assets }), 'M4', 'invest').x.us, undefined);
});

test('stage 2 recalculates linked U.S. balances with the U.S. rates', () => {
  const UI = USC.meta.invest, r = E.stage2({ ...base }, { deposits: 20000, invest: 30000, derivCoin: 13000 });
  const s = r.trace2.M4.find((x) => x.f === 'invest2');
  assert.equal(s.x.us, true);
  assert.equal(s.x.loss, Math.round(30000 * UI.stock.rate + 6500 * UI.deriv.rate + 6500 * UI.coin.rate));
});

/* ---- the person: kind of work, age and living alone, from U.S. statistics (meta.person) ---- */
const P = USC.meta.person;
const pts = (factor) => r1(-100 * Math.log2(factor));

test('unemployment by kind of work replaces the hand-set Money value for people who work', () => {
  for (let occ = 0; occ <= 10; occ++) {
    const r = E.stage1({ ...base, occ }), s = step(r, 'M4', 'usOccJobs');
    assert.equal(s.v, pts(0.5 + 0.5 * P.occ.jobs.rr[occ]), 'occ ' + occ);
    assert.equal(step(r, 'M4', 'occ'), undefined);
    assert.equal(s.x.year, 2024);
  }
  assert.ok(step(E.stage1({ ...base, occ: 7 }), 'M4', 'usOccJobs').v < 0);   /* driving: above the U.S. rate */
  assert.ok(step(E.stage1({ ...base, occ: 9 }), 'M4', 'usOccJobs').v > 0);   /* government: below it */
});

test('people who are not working keep the hand-set Money value: there is no unemployment rate for them', () => {
  for (const occ of [11, 12, 13, 14]) {
    const r = E.stage1({ ...base, occ });
    assert.equal(step(r, 'M4', 'usOccJobs'), undefined);
    assert.equal(step(r, 'M4', 'occ').v, E.TABLES.OCC[occ][2]);
  }
});

test('work-injury rates replace the hand-set Accidents value; people not working have no work injuries', () => {
  const s = USC.meta.workShare;
  for (let occ = 0; occ <= 14; occ++) {
    const r = E.stage1({ ...base, occ }), x = step(r, 'M2', 'usOccInj');
    assert.equal(x.v, pts(1 - s + s * P.occ.injury.rr[occ]), 'occ ' + occ);
    assert.equal(x.x.work, occ <= 10);
    assert.equal(step(r, 'M2', 'occ'), undefined);
  }
  assert.ok(step(E.stage1({ ...base, occ: 7 }), 'M2', 'usOccInj').v < step(E.stage1({ ...base, occ: 0 }), 'M2', 'usOccInj').v);
});

test('out-of-pocket medical spending by age replaces the hand-set Health value', () => {
  const at = (age) => step(E.stage1({ ...base, age }), 'M1', 'usMedAge');
  assert.equal(at(30).v, pts(P.medAge.m[0]));                      /* base is a man: the figure for men of that age */
  assert.deepEqual([at(18).x.from, at(44).x.from, at(45).x.from, at(64).x.to, at(65).x.from, at(84).x.to, at(85).x.from, at(99).x.to], [19, 19, 45, 64, 65, 84, 85, null]);
  assert.ok(at(30).v > at(50).v && at(50).v > at(70).v && at(70).v > at(90).v);
  assert.ok(at(90).v >= -200);                                    /* no single step moves an area more than 200 */
  assert.equal(E.stage1({ ...base, age: 30 }).trace.M1.find(s => s.f === 'age'), undefined);
  assert.equal(E.stage1({ ...base, age: 30 }).trace.M2.find(s => s.f === 'age'), undefined);   /* accidents by age come from statistics too (usAccAge) */
});

test('living alone or with others replaces the hand-set Mind value of the household answer', () => {
  const alone = step(E.stage1({ ...base, house: 0 }), 'M8', 'usAlone'), others = [1, 2, 3, 4, 5, 6, 7].map(house => step(E.stage1({ ...base, house }), 'M8', 'usAlone'));
  assert.equal(alone.v, pts(0.5 + 0.5 * P.alone.rr[0]));
  assert.ok(alone.v < 0 && alone.x.alone === true);
  for (const o of others) { assert.equal(o.v, pts(0.5 + 0.5 * P.alone.rr[1])); assert.equal(o.x.alone, false); }
  assert.equal(E.stage1({ ...base, house: 0 }).trace.M8.find(s => s.f === 'house'), undefined);
});

test('Korean scores get none of the U.S. personal steps', () => {
  const kr = E.stage1({ age: 30, sex: 'm', occ: 7, house: 0, income: 350, health: 1, housing: 0 });
  for (const [mod, f] of [['M4', 'usOccJobs'], ['M2', 'usOccInj'], ['M1', 'usMedAge'], ['M8', 'usAlone'], ['M3', 'usOccRoad'], ['M8', 'usOccMind'], ['M4', 'usHouseJobs'], ['M1', 'usSelfHealth'], ['M2', 'usAccAge'], ['M6', 'usFraudSex']]) assert.equal(step(kr, mod, f), undefined, f);
});

test('stage 2: the Korean job type replaces exactly what stage 1 applied for the kind of work; the U.S. score does not read it', () => {
  for (const occ of [1, 7, 13]) {
    const kr = { age: 40, sex: 'm', occ, house: 1, income: 350, health: 1, housing: 0 }, a = E.stage1(kr), b = E.stage2(kr, { jobType: 0 });
    const applied = (a.trace.M4.find(s => s.f === 'occ') || { v: 0 }).v;
    assert.equal(b.trace2.M4.find(s => s.f === 'jobType').v, r1(10 - applied), 'occ ' + occ);
    assert.deepEqual(E.stage2({ ...base, occ }, { jobType: 0 }).trace2, {}, 'occ ' + occ);
  }
});

test('a missing or broken person table brings the hand-set values back, and nothing throws', () => {
  const saved = USC.meta.person;
  const breaks = [undefined, null, 'x', [], { occ: null, medAge: { bands: [null] }, alone: 5 }, { occ: { jobs: { rr: 'x' }, injury: { rr: [NaN] } }, medAge: { bands: [[19, 44, '0.5']] }, alone: { rr: [0, 0] } },
    { occ: { jobs: { rr: [-1] }, injury: { rr: [null] } }, medAge: { bands: [] }, alone: { rr: ['1'] } }];
  try {
    for (const broken of breaks) {
      USC.meta.person = broken;
      const r = E.stage1({ ...base, age: 30, occ: 0, house: 0 });
      for (const [mod, f] of [['M4', 'usOccJobs'], ['M2', 'usOccInj'], ['M1', 'usMedAge'], ['M8', 'usAlone']]) assert.equal(step(r, mod, f), undefined, f + ' ' + JSON.stringify(broken));
      assert.ok(step(r, 'M1', 'age'), 'age ' + JSON.stringify(broken)); assert.ok(step(r, 'M8', 'house'), 'house ' + JSON.stringify(broken));
      for (const [mod, f] of [['M3', 'usOccRoad'], ['M8', 'usOccMind'], ['M4', 'usHouseJobs'], ['M1', 'usSelfHealth'], ['M2', 'usAccAge']]) assert.equal(step(r, mod, f), undefined, f);
      assert.equal(step(r, 'M2', 'sex').v, E.TABLES.SEX.m.M2);
      assert.equal(step(r, 'M1', 'health').v, E.TABLES.HEALTH[1]); assert.equal(step(r, 'M1', 'sex').v, E.TABLES.SEX.m.M1);
      assert.ok(Number.isFinite(r.idx));
    }
  } finally { USC.meta.person = saved; }
});

test('answers outside the lists fall back the way the hand-set tables do', () => {
  for (const house of [99, -1, 8, true, 'abc']) {
    const r = E.stage1({ ...base, house });
    assert.equal(step(r, 'M8', 'usAlone'), undefined, String(house));
    assert.equal(step(r, 'M8', 'house').v, E.TABLES.HOUSE[0][0]);
  }
  for (const occ of [99, -1, 'abc']) { const r = E.stage1({ ...base, occ }); assert.ok(Number.isFinite(r.idx)); assert.equal(step(r, 'M2', 'occ'), undefined); }
  for (const age of [undefined, '', 18, 200]) assert.ok(Number.isFinite(E.stage1({ ...base, age }).idx));
});

test('Korean results carry no trace of the U.S. change', () => {
  const kr = { age: 30, sex: 'm', occ: 7, house: 0, income: 350, health: 1, housing: 0 };
  assert.ok(!('occM4' in JSON.parse(JSON.stringify(E.stage1(kr)))));
  assert.equal(E.stage2(kr, { jobType: 0 }).trace2.M4.find(s => s.f === 'jobType').v, 10 - E.TABLES.OCC[7][2]);
});

/* ---- second round: work driving, mental health by kind of work, spouse, sex, self-rated health ---- */
test('work roadway injuries replace the hand-set Transport value of the kind of work', () => {
  const s = P.occ.road.s; assert.ok(s > 0.02 && s < 0.1, String(s));
  for (let occ = 0; occ <= 14; occ++) {
    const r = E.stage1({ ...base, occ }), x = step(r, 'M3', 'usOccRoad');
    if (P.occ.road.rr[occ] === 1 / 1) continue;
    assert.equal(x.v, pts(1 - s + s * P.occ.road.rr[occ]), 'occ ' + occ);
    assert.equal(step(r, 'M3', 'occ'), undefined);
  }
  assert.ok(step(E.stage1({ ...base, occ: 7 }), 'M3', 'usOccRoad').v < -20);   /* driving for a living */
  assert.ok(step(E.stage1({ ...base, occ: 14 }), 'M3', 'usOccRoad').v > 0);    /* retired: no work driving */
});

test('mental health by kind of work replaces the hand-set Mind value where workers were surveyed, and only there', () => {
  for (let occ = 0; occ <= 14; occ++) {
    const r = E.stage1({ ...base, occ }), x = step(r, 'M8', 'usOccMind'), rr = P.occ.mind.rr[occ];
    if (rr == null) { assert.equal(x, undefined, 'occ ' + occ); if (E.TABLES.OCC[occ][3]) assert.equal(step(r, 'M8', 'occ').v, E.TABLES.OCC[occ][3]); continue; }
    assert.equal(x.v, pts(0.5 + 0.5 * rr), 'occ ' + occ);
    assert.equal(step(r, 'M8', 'occ'), undefined);
  }
  /* government workers alone have no figure: the self-employed and people not working come from the employment-status survey */
  assert.deepEqual(P.occ.mind.rr.map(v => v == null), [false, false, false, false, false, false, false, false, false, true, false, false, false, false, false]);
});

test('unemployment with or without a spouse replaces the hand-set Money value of the household', () => {
  const withSpouse = [false, true, true, true, false, true, true, true];
  for (let house = 0; house <= 7; house++) {
    const r = E.stage1({ ...base, house }), x = step(r, 'M4', 'usHouseJobs');
    assert.equal(x.v, pts(0.5 + 0.5 * P.spouse.rr[withSpouse[house] ? 0 : 1]), 'house ' + house);
    assert.equal(x.x.spouse, withSpouse[house]);
    assert.equal(step(r, 'M4', 'house'), undefined);
  }
  assert.ok(P.spouse.rr[0] < 1 && P.spouse.rr[1] > 1);
});

test('medical spending follows age and sex together, and the hand-set Health value of sex is dropped with it', () => {
  const m = E.stage1({ ...base, age: 30, sex: 'm' }), f = E.stage1({ ...base, age: 30, sex: 'f' }), none = E.stage1({ ...base, age: 30, sex: undefined });
  assert.equal(step(m, 'M1', 'usMedAge').v, pts(P.medAge.m[0])); assert.equal(step(f, 'M1', 'usMedAge').v, pts(P.medAge.f[0]));
  assert.equal(step(m, 'M1', 'usMedAge').x.sex, 'm');
  assert.equal(step(m, 'M1', 'sex'), undefined); assert.equal(step(f, 'M1', 'sex'), undefined);
  assert.equal(step(m, 'M2', 'sex'), undefined);                              /* accidents by sex come with usAccAge */
  assert.equal(step(f, 'M6', 'sex'), undefined);                              /* crime by sex comes from fraud statistics (usFraudSex) */
  assert.equal(step(none, 'M1', 'usMedAge').v, pts(P.medAge.bands[0][2])); assert.equal(step(none, 'M1', 'usMedAge').x.sex, undefined);
  assert.ok(step(f, 'M1', 'usMedAge').v < step(m, 'M1', 'usMedAge').v);       /* women aged 19–44 pay more out of pocket */
});

test('out-of-pocket spending by self-rated health replaces the hand-set Health value, at half weight', () => {
  const at = (health) => step(E.stage1({ ...base, health }), 'M1', 'usSelfHealth');
  for (let h = 0; h <= 4; h++) { assert.equal(at(h).v, pts(0.5 + 0.5 * P.health.rr[h]), 'health ' + h); assert.equal(step(E.stage1({ ...base, health: h }), 'M1', 'health'), undefined); }
  assert.ok(at(0).v > at(2).v && at(2).v > at(4).v);
  for (const health of [9, -1, 'x', undefined, '']) { const r = E.stage1({ ...base, health }); assert.equal(step(r, 'M1', 'usSelfHealth'), undefined, String(health)); assert.ok(Number.isFinite(r.idx)); }
});

test('stage 2: a chronic-condition record replaces exactly what stage 1 applied for self-rated health', () => {
  for (const health of [0, 3]) {
    const s1 = { ...base, health }, a = E.stage1(s1), b = E.stage2(s1, { chronic2: 1 }), rr = USC.meta.stage2.chronic.bands[0][3];
    assert.equal(b.trace2.M1.find(s => s.f === 'usChronic').v, r1(r1(-100 * Math.log2(rr)) - step(a, 'M1', 'usSelfHealth').v));
  }
  const kr = { age: 30, sex: 'm', occ: 0, house: 1, income: 350, health: 3, housing: 0 };
  assert.equal(E.stage2(kr, { chronic: 1 }).trace2.M1.find(s => s.f === 'chronic').v, -20 - E.TABLES.HEALTH[3]);
  assert.ok(!('healthM1' in JSON.parse(JSON.stringify(E.stage1(kr)))));
});

test('answers outside the lists never reach the second-round steps either', () => {
  for (const house of [99, -1, 8, true, 'abc']) assert.equal(step(E.stage1({ ...base, house }), 'M4', 'usHouseJobs'), undefined, String(house));
  for (const occ of [99, -1, 'abc']) { const r = E.stage1({ ...base, occ }); assert.ok(Number.isFinite(r.idx)); }
});

/* ---- third round: accidents by age and sex (CDC WISQARS) ---- */
test('injury costs by life stage and sex replace the hand-set Accidents values of age and sex', () => {
  const A = P.accAge, s = 1 - USC.meta.workShare, froms = A.bands.map(b => b[0]);
  assert.deepEqual(froms, [18, 25, 35, 55, 65, 75]);
  for (const [i, age] of [[0, 20], [1, 30], [2, 40], [3, 60], [4, 70], [5, 88]]) {
    for (const sex of ['m', 'f']) {
      const r = E.stage1({ ...base, age, sex }), x = step(r, 'M2', 'usAccAge');
      assert.equal(x.v, r1(Math.max(-200, Math.min(200, pts(1 - s + s * A[sex][i])))), age + sex);
      assert.equal(x.x.sex, sex); assert.equal(x.x.from, froms[i]);
      assert.equal(step(r, 'M2', 'age'), undefined); assert.equal(step(r, 'M2', 'sex'), undefined);
    }
    const none = E.stage1({ ...base, age, sex: undefined }), y = step(none, 'M2', 'usAccAge');
    assert.equal(y.v, r1(pts(1 - s + s * A.bands[i][2]))); assert.equal(y.x.sex, undefined);
  }
  const at = (age, sex) => step(E.stage1({ ...base, age, sex }), 'M2', 'usAccAge').v;
  assert.ok(at(30, 'f') > at(30, 'm') && at(30, 'm') > 0);      /* younger adults cost less than average, women less than men */
  assert.ok(at(80, 'f') < at(80, 'm') && at(80, 'm') < -100);   /* falls in later life */
  assert.ok(at(99, 'f') >= -200);
});

test('accidents: a broken or missing table keeps the hand-set values, and odd ages never break the score', () => {
  const saved = USC.meta.person;
  try {
    for (const acc of [undefined, null, {}, { bands: [] }, { bands: 'x' }, { bands: [[18, 24, 'a']], m: ['1'], f: ['1'] }, { bands: [[18, 24, 0]] }, { bands: [null] }]) {
      USC.meta.person = { ...saved, accAge: acc };
      const r = E.stage1({ ...base, age: 30, sex: 'm' });
      assert.equal(step(r, 'M2', 'usAccAge'), undefined, JSON.stringify(acc));
      assert.ok(step(r, 'M2', 'age')); assert.equal(step(r, 'M2', 'sex').v, E.TABLES.SEX.m.M2);
    }
    USC.meta.person = { ...saved, accAge: { ...saved.accAge, m: [1, 2] } };       /* sex table of the wrong length: the figure for everyone, and the hand-set sex value stays */
    const r = E.stage1({ ...base, age: 30, sex: 'm' });
    assert.equal(step(r, 'M2', 'usAccAge').x.sex, undefined); assert.equal(step(r, 'M2', 'sex').v, E.TABLES.SEX.m.M2);
  } finally { USC.meta.person = saved; }
  for (const age of [undefined, '', 'x', -5, 0, 17, 150]) assert.ok(Number.isFinite(E.stage1({ ...base, age }).idx), String(age));
});

/* ---- fourth round: mental health of people not working and the self-employed (CDC BRFSS), fraud by sex (BJS) ---- */
test('mental health by employment status fills the answers the workers table has no figure for', () => {
  const rr = P.occ.mind.rr, at = (occ) => step(E.stage1({ ...base, occ }), 'M8', 'usOccMind');
  for (const occ of [8, 11, 12, 13, 14]) { assert.equal(at(occ).v, pts(0.5 + 0.5 * rr[occ]), 'occ ' + occ); assert.equal(step(E.stage1({ ...base, occ }), 'M8', 'occ'), undefined); }
  assert.ok(at(13).v < at(11).v && at(11).v < at(12).v && at(12).v < 0);   /* looking for work < student < homemaker < workers' average */
  assert.ok(at(14).v > 0 && at(8).v > 0);                                    /* retired and self-employed report less */
  assert.equal(at(9), undefined);                                            /* government: still no figure */
});

test('financial fraud by sex replaces the hand-set Crime value of sex', () => {
  const s = 1 - USC.meta.crimeShare;
  for (const sex of ['m', 'f']) {
    const r = E.stage1({ ...base, sex }), x = step(r, 'M6', 'usFraudSex');
    assert.equal(x.v, pts(1 - s + s * P.fraudSex[sex]), sex); assert.equal(x.x.sex, sex);
    assert.equal(step(r, 'M6', 'sex'), undefined);
  }
  assert.ok(step(E.stage1({ ...base, sex: 'f' }), 'M6', 'usFraudSex').v < 0 && step(E.stage1({ ...base, sex: 'm' }), 'M6', 'usFraudSex').v > 0);
  for (const sex of [undefined, '', 'x', 1]) { const r = E.stage1({ ...base, sex }); assert.equal(step(r, 'M6', 'usFraudSex'), undefined, String(sex)); assert.ok(Number.isFinite(r.idx)); }
  const saved = USC.meta.person;
  try {
    for (const fraudSex of [undefined, null, {}, { m: 0, f: 0 }, { m: 'a', f: 'b' }]) {
      USC.meta.person = { ...saved, fraudSex };
      const r = E.stage1({ ...base, sex: 'f' });
      assert.equal(step(r, 'M6', 'usFraudSex'), undefined, JSON.stringify(fraudSex)); assert.equal(step(r, 'M6', 'sex').v, E.TABLES.SEX.f.M6);
    }
  } finally { USC.meta.person = saved; }
});
