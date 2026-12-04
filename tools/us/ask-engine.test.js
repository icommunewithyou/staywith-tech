'use strict';
/* Ask against the real engine (api/engine.js), not a stand-in: the what-ifs must change answers the engine reads. */
const test = require('node:test');
const assert = require('node:assert');
const E = require('../../api/engine.js');
const A = require('../../site/assets/ror-ask.js');

const run = (s1, s2) => (s2 ? E.stage2(s1, s2) : E.stage1(s1));
const US = { age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, country: 'US', fx: 1, regionCat: 2,
  assets: { dep: 3000, stock: 4000, deriv: 500, coin: 500 } };
const KR = { age: 40, sex: 'm', occ: 0, house: 1, income: 400, health: 1, housing: 1, deposit: 2, hours: 3, country: 'KR',
  assets: { dep: 1000, stock: 2000, deriv: 300, coin: 300 } };
const ids = (list) => list.map(w => w.id);
function sound(list, base) {
  for (const w of list) {
    assert.ok(w.saving >= base.el * 0.001, w.id + ' saves more than rounding');
    assert.ok(w.idx < w.from, w.id + ' lowers the index');
    assert.strictEqual(w.from, base.idx);
  }
}

test('U.S. first stage: moving risky money into savings lowers the real engine\'s cost', () => {
  const list = A.whatIfs(US, null, run);
  sound(list, run(US, null));
  assert.ok(ids(list).includes('risky'), ids(list).join());
  assert.ok(!ids(list).some(id => id === 'deposit' || id === 'hours'), 'no Korean-only what-ifs');
});

test('U.S. second stage: going from no auto insurance to insured is offered, because the engine reads that answer', () => {
  const s2 = { carCover: 1, accidents: 0 };
  const before = run(US, s2), list = A.whatIfs(US, s2, run);
  assert.ok((before.trace2.M3 || []).some(s => s.f === 'usCarIns'), 'the engine scored the answer');
  sound(list, before);
  assert.ok(ids(list).includes('usCarIns'), ids(list).join());
  assert.ok(!ids(A.whatIfs(US, { carCover: 0 }, run)).includes('usCarIns'));
  assert.ok(!ids(A.whatIfs(US, { carCover: 2 }, run)).includes('usCarIns'), 'does not drive');
});

test('U.S. second stage: a health-cover what-if is shown only if the engine says it lowers the cost', () => {
  const s2 = { coverage: 2 };
  sound(A.whatIfs(US, s2, run), run(US, s2));
});

test('U.S. second stage with linked balances: the first-stage asset answers no longer count, and nothing tiny is offered', () => {
  const s2 = { deposits: 9000, invest: 0, derivCoin: 0 };
  const list = A.whatIfs(US, s2, run);
  sound(list, run(US, s2));
  assert.ok(!ids(list).includes('risky') && !ids(list).includes('stock'), ids(list).join());
});

test('Korean answers through the same engine: every what-if offered is a real saving', () => {
  const list = A.whatIfs(KR, null, run);
  sound(list, run(KR, null));
  assert.ok(ids(list).includes('risky'), ids(list).join());
  const s2 = { healthIns: false, carIns: false };
  const two = A.whatIfs(KR, s2, run);
  sound(two, run(KR, s2));
  assert.ok(ids(two).includes('healthIns') && ids(two).includes('carIns'), ids(two).join());
});

test('the reasons Ask gives name real steps of the engine', () => {
  const r = run(US, { carCover: 1, accidents: 2 });
  const up = A.drivers(r, 'M3', 'up', 5).map(s => s.f);
  assert.ok(up.includes('usCarIns') && up.includes('usPriorCrash'), up.join());
});
