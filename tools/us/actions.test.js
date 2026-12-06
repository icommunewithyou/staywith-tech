/* Run: node --test tools/us — number-moving actions: every figure is the engine run twice */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../../api/engine.js');
const A = require('../../site/assets/ror-actions.js');

const run = (s1, s2) => E.stage2(s1, s2 || {});
const s1 = { country: 'US', age: 40, sex: 'M', occ: 0, health: 2, income: 5200, house: 1, housing: 3, assets: { dep: 2000, stock: 0, deriv: 0, coin: 0 } };
const s2 = { credit: 680, annualIncome: 62400, workClass: 0, tenure: 3, chronic2: 0, coverage: 2, carCover: 1, accidents: 0, uiCovered: 0 };

test('carIns preview equals two direct engine runs', () => {
  const p = A.preview('carIns', s1, s2, run);
  assert.equal(p.from, run(s1, { ...s2, carCover: 1 }).idx);
  assert.equal(p.to, run(s1, { ...s2, carCover: 0 }).idx);
  assert.ok(p.delta < 0 && p.elDelta < 0 && p.pick === 0);
});
test('healthCov previews the smaller of the private and public drops', () => {
  const p = A.preview('healthCov', s1, s2, run), base = run(s1, s2).idx;
  const drops = [0, 1].map(c => run(s1, { ...s2, coverage: c }).idx - base);
  assert.equal(p.delta, Math.max(...drops));
  assert.equal(p.pick, drops[0] > drops[1] ? 0 : 1);
});
test('no healthCov at 65 or over, no carIns for someone who does not drive', () => {
  assert.equal(A.preview('healthCov', { ...s1, age: 65 }, s2, run), null);
  assert.ok(!A.inputActions(s1, { ...s2, carCover: 2 }, run).some(a => a.id === 'carIns'));
  assert.ok(!A.inputActions({ ...s1, age: 70 }, null, run).some(a => a.id === 'healthCov'), 'no question card either');
});
test('inputActions: known and sorted, unknown without numbers, done omitted', () => {
  const both = A.inputActions(s1, s2, run);
  assert.deepEqual(both.map(a => a.known), [true, true]);
  assert.ok(both[0].delta <= both[1].delta);
  assert.deepEqual(A.inputActions(s1, null, run).map(a => [a.id, a.known, a.delta]), [['carIns', false, undefined], ['healthCov', false, undefined]]);
  assert.deepEqual(A.inputActions(s1, { ...s2, carCover: 0, coverage: 0 }, run), []);
});
test('a run that throws or returns no number gives no card', () => {
  assert.equal(A.preview('carIns', s1, s2, () => { throw new Error('x'); }), null);
  assert.equal(A.preview('carIns', s1, s2, () => ({ idx: NaN, el: 1 })), null);
  assert.deepEqual(A.inputActions(s1, s2, () => ({ idx: 100, el: 1 })), []);
  assert.equal(A.preview('nope', s1, s2, run), null);
});
test('creditRef is two engine runs 40 points apart, or nothing', () => {
  const c = A.creditRef(s1, s2, run);
  if (c) { assert.equal(c.from, run(s1, s2).idx); assert.equal(c.to, run(s1, { ...s2, credit: 720 }).idx); assert.ok(c.to < c.from); }
  assert.equal(A.creditRef(s1, { ...s2, credit: '' }, run), null);
  assert.equal(A.creditRef(s1, null, run), null);
  assert.equal(A.creditRef(s1, s2, () => ({ idx: 100, el: 1 })), null);
});
test('arguments are never changed', () => {
  const before = JSON.stringify(s2); A.inputActions(s1, s2, run); A.preview('healthCov', s1, s2, run); A.creditRef(s1, s2, run);
  assert.equal(JSON.stringify(s2), before);
});
