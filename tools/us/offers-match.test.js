'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { matches, profileOf } = require('../../site/assets/ror-offers.js');

const ME = { idx: 97, areas: { M1: 13.5, M3: 24.5, M7: 7.8 }, sex: 'f', age: 41, income: 54000, state: 'MA' };

test('an offer with no filter is for everyone who agreed', () => {
  assert.strictEqual(matches({}, ME), true);
  assert.strictEqual(matches(null, ME), true);
  assert.strictEqual(matches({}, profileOf(null, null)), true);
});

test('each part of a filter is checked against what is on the device, ends included', () => {
  assert.strictEqual(matches({ idx: [97, 120] }, ME), true);
  assert.strictEqual(matches({ idx: [98, 120] }, ME), false);
  assert.strictEqual(matches({ area: 'M3', areaIdx: [20, 24.5] }, ME), true);
  assert.strictEqual(matches({ area: 'M3', areaIdx: [25, 40] }, ME), false);
  assert.strictEqual(matches({ sex: 'f' }, ME), true);
  assert.strictEqual(matches({ sex: 'm' }, ME), false);
  assert.strictEqual(matches({ age: [30, 41] }, ME), true);
  assert.strictEqual(matches({ age: [42, 60] }, ME), false);
  assert.strictEqual(matches({ income: [50000, 60000] }, ME), true);
  assert.strictEqual(matches({ income: [0, 30000] }, ME), false);
  assert.strictEqual(matches({ states: ['NH', 'MA'] }, ME), true);
  assert.strictEqual(matches({ states: ['CA'] }, ME), false);
});

test('every part must hold', () => {
  assert.strictEqual(matches({ sex: 'f', age: [30, 49], states: ['MA'] }, ME), true);
  assert.strictEqual(matches({ sex: 'f', age: [30, 49], states: ['CA'] }, ME), false);
});

test('a filtered offer is not shown when the device does not have the value it asks about', () => {
  const locked = profileOf(null, null);
  for (const filter of [{ idx: [0, 1000] }, { area: 'M1', areaIdx: [0, 1000] }, { sex: 'f' }, { age: [18, 120] }, { income: [0, 10000000] }, { states: ['MA'] }]) {
    assert.strictEqual(matches(filter, locked), false, JSON.stringify(filter));
  }
  assert.strictEqual(matches({ area: 'M9', areaIdx: [0, 1000] }, ME), false, 'no index for that area');
});

test('a filter key this version does not know hides the offer rather than ignoring the condition', () => {
  assert.strictEqual(matches({ sex: 'f', shoeSize: [5, 9] }, ME), false);
});

test('the profile is read from the saved answers and the result: yearly income from the monthly answer, state from the home county', () => {
  const p = profileOf({ age: 41, sex: 'f', income: 4500, us: { fips: '25025', st: 'MA' } }, { idx: 97, mi: { M1: 13.5 } });
  assert.deepStrictEqual(p, { idx: 97, areas: { M1: 13.5 }, sex: 'f', age: 41, income: 54000, state: 'MA' });
  assert.deepStrictEqual(profileOf({ age: 41 }, null), { idx: null, areas: {}, sex: null, age: 41, income: null, state: null });
});

test('offer conditions on the overall index read the total without the SNS steps, so SNS never moves an offer in or out', () => {
  const E = require('../../api/engine.js');
  const US = { age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, country: 'US', fx: 1, regionCat: 2 };
  const worse = { change: 1.2, enough: true }, none = { change: null, enough: false };
  const sns = { use: worse, night: worse, harsh: worse, burden: none, care: none, width: none };
  const plain = E.stage2(US, { credit: 700 }), r = E.stage2(US, { credit: 700, sns: sns });
  assert.ok(r.idx > plain.idx + 1, 'SNS moved the total on the device');
  const cut = Math.round((plain.idx + r.idx) / 2 * 10) / 10;
  const below = { idx: [0, cut] }, above = { idx: [cut + 0.1, 1000] };
  const without = profileOf({}, plain), withSns = profileOf({}, r);
  assert.deepStrictEqual([matches(below, without), matches(above, without)], [true, false]);
  assert.deepStrictEqual([matches(below, withSns), matches(above, withSns)], [true, false]);
  assert.strictEqual(withSns.idx, plain.idx);
  assert.deepStrictEqual(withSns.areas, plain.mi, 'areas without SNS too');
});
