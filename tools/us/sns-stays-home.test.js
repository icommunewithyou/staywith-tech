/* Run: node --test tools/us — the SNS part of the mind area (M8) stays on the device (spec §6, 2026-12-21).
   The SNS steps come from a person's own messages. They count toward the overall index on the device, but what leaves
   it is M8 worked out without them (r.shared). staywith.tech sends the health area (M1) as before:
   - the score kept on the server (POST /api/scores) has the M8 index and the factors of the result without SNS,
     and the overall index the device worked out;
   - the monthly visitor groups use the area indices without SNS;
   - family members see the top risks without SNS. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const E = require('../../api/engine.js');
const { groupOf } = require('../../site/assets/ror-visits.js');
const { snapOf } = require('../../site/assets/ror-family.js');

const S1 = { country: 'US', age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, fx: 1, regionCat: 2,
  us: { st: 'OH', fips: '39049' } };
const off = { change: null, enough: false };
const SNS = { use: { change: 1.2, enough: true, level: null }, night: { change: 1.2, enough: true, level: null }, harsh: { change: 0.6, enough: true },
  burden: off, care: off, width: off };
const TOKEN = '3b6f5c8e-1d2a-4c3b-9e8f-7a6b5c4d3e2f';
const withSns = () => E.stage2(S1, { credit: 700, sns: SNS });
const without = () => E.stage2(S1, { credit: 700 });
const snsPoints = (r) => Math.round(r.trace2.M8.filter(s => /^sns/.test(s.f)).reduce((a, s) => a + s.v, 0) * 10) / 10;

test('the score a page sends has M8 without SNS and the overall index with it', () => {
  const r = withSns(), plain = without();
  assert.equal(snsPoints(r), -30);
  const p = E.serverPayload(TOKEN, S1, r), q = E.serverPayload(TOKEN, S1, plain);
  assert.equal(p.index_modules.M8, plain.mi.M8);
  assert.notEqual(p.index_modules.M8, r.mi.M8, 'the device itself shows M8 with SNS');
  assert.deepEqual(p.index_modules, q.index_modules);
  assert.deepEqual(p.factors, q.factors);
  assert.equal(p.index_total, r.idx, 'the overall index is the one the device worked out');
  assert.notEqual(p.index_total, plain.idx);
  assert.equal(p.index_modules.M1, plain.mi.M1, 'staywith.tech sends the health area as before');
});

test('without SNS steps the score sent is unchanged', () => {
  const plain = without();
  assert.equal(plain.shared, undefined);
  const p = E.serverPayload(TOKEN, S1, plain);
  assert.equal(p.index_modules.M8, plain.mi.M8);
  assert.equal(p.index_total, plain.idx);
});

test('the visitor group uses the area indices without SNS', () => {
  const r = withSns(), plain = without();
  const w = { RORLabs: { _: { state: { synced: { t: 1 }, s1: S1, r2: r } } } };
  const g = groupOf(w);
  assert.equal(g.mi.M8, plain.mi.M8);
  assert.deepEqual(g.mi, plain.mi);
  assert.equal(g.idx, r.idx);
  assert.equal(g.district, '39049');
});

test('family members see the top risks without SNS', () => {
  const mi = { M1: 90, M2: 40, M3: 30, M4: 20, M5: 15, M6: 10, M7: 8, M8: 99, M9: 4 };
  const shared = { mi: Object.assign({}, mi, { M8: 6 }), top: ['M1', 'M2', 'M3'], shares: {} };
  const r = { idx: 61.6, top: ['M8', 'M1', 'M2'], mi: mi, shared: shared };
  assert.deepEqual(snapOf({ synced: { t: 1 }, r2: r }), { score: 62, top: ['M1', 'M2', 'M3'] });
  assert.deepEqual(snapOf({ synced: { t: 1 }, r2: { idx: 61.6, top: ['M8', 'M2'], shared: { top: ['M2', 'M3'] } } }), { score: 62, top: ['M2', 'M3'] });
  const real = withSns(), plain = without();
  const top = snapOf({ synced: { t: 1 }, r2: real }).top;
  assert.deepEqual(top, plain.top);
});

test('the visitor group from a synthetic result prefers the shared indices', () => {
  const w = { RORLabs: { _: { state: { synced: { t: 1 }, s1: S1, r2: { idx: 70, mi: { M1: 9, M2: 5, M8: 50 }, shared: { mi: { M1: 9, M2: 5, M8: 7 }, top: ['M8'], shares: {} } } } } } };
  assert.deepEqual(groupOf(w).mi, { M1: 9, M2: 5, M8: 7 });
  assert.equal(groupOf(w).idx, 70);
});

/* ---- the browser wrapper (web-src/ror-core.js): the page holds clean(result), not the engine's own object ----
   The wrapper is a browser-only IIFE (fetch, localStorage, document), so its filter (SHOW, KEEP, step, trace, clean) is
   cut out of the source and run on its own here: the same text the build inlines. */
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const CORE = fs.readFileSync(path.join(__dirname, '../../web-src/ror-core.js'), 'utf8');
function wrapperClean() {
  const from = CORE.indexOf('var SHOW={'), to = CORE.indexOf('function facade(');
  assert.ok(from > -1 && to > from, 'the filter is where it was');
  const box = {}; vm.runInNewContext(CORE.slice(from, to) + '\nthis.clean = clean; this.KEEP = KEEP; this.SHOW = SHOW;', box);
  return box;
}

test('the page keeps r.shared through the browser wrapper, so what it sends has M8 without SNS', () => {
  const W = wrapperClean();
  assert.ok(W.KEEP.includes('shared'));
  const r = W.clean(withSns()), plain = without();
  assert.deepEqual(r.shared, { mi: plain.mi, top: plain.top, shares: plain.shares, idx: plain.idx, idxLo: plain.idxLo, idxHi: plain.idxHi });
  const p = E.serverPayload(TOKEN, S1, r);
  assert.equal(p.index_modules.M8, plain.mi.M8);
  assert.deepEqual(p.factors, E.serverPayload(TOKEN, S1, plain).factors);
  assert.equal(p.index_total, r.idx);
  const st = { synced: { t: 1 }, s1: S1, r2: r };
  assert.equal(groupOf({ RORLabs: { _: { state: st } } }).mi.M8, plain.mi.M8);
  assert.deepEqual(snapOf(st).top, plain.top);
  assert.equal(W.clean(without()).shared, undefined);
});

test('the wrapper shows each SNS step its change and that it is the person\'s own record', () => {
  const W = wrapperClean();
  const plainObj = (v) => JSON.parse(JSON.stringify(v));   /* objects built inside the vm have that realm's prototypes */
  const steps = plainObj(W.clean(withSns()).trace2.M8).filter(s => /^sns/.test(s.f));
  assert.deepEqual(steps.map(s => s.f), ['snsUse', 'snsNight', 'snsHarsh']);
  steps.forEach(s => assert.deepEqual(s.x, { change: s.f === 'snsHarsh' ? 0.6 : 1.2, own: true }));   /* no level in SNS: no `over` */
  for (const f of ['snsUse', 'snsNight', 'snsHarsh', 'snsBurden', 'snsCare', 'snsWidth']) assert.deepEqual(plainObj(W.SHOW[f]), f === 'snsUse' || f === 'snsNight' ? ['change', 'own', 'over'] : ['change', 'own'], f);
  /* the words name the shipped level */
  const risk = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../site/assets/ror-risk.js'), 'utf8'), h = require('../../api/us/calib-data.js').meta.stage2.sns.level.useMin / 60;
  assert.ok(risk.includes('over ' + h + ' hours a day') && risk.includes('the ' + h + '-hours-a-day line'));
});
