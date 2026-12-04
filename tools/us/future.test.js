'use strict';
const test = require('node:test');
const assert = require('node:assert');
const F = require('../../site/assets/ror-future.js');

const AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
function mi(values) { const o = {}; AREAS.forEach((k, i) => { o[k] = values[i]; }); return o; }
function sum(m) { return AREAS.reduce((a, k) => a + m[k], 0); }
function near(a, b, eps) { assert.ok(Math.abs(a - b) <= (eps || 1e-9), a + ' is not ' + b); }

/* today's result: the engine rounds idx on its own, so it is not exactly the sum of the areas */
const NOW = { idx: 100.2, idxLo: 80.1, idxHi: 125.3, band: 32, el: 4000000, mi: mi([30, 10, 12, 20, 6, 5, 4, 8, 5]) };
const OLDER = { idx: 121, band: 32, el: 4840000, mi: mi([45, 12, 13, 20, 6, 7, 4, 9, 5]) };
function band(n, values) { return { n: n, mi: mi(values) }; }

test('today (0 years) is exactly today\'s index, range and cost', () => {
  const p = F.project(NOW, NOW, NOW, null, 0);
  assert.strictEqual(p.idx, NOW.idx);
  assert.strictEqual(p.lo, NOW.idxLo);
  assert.strictEqual(p.hi, NOW.idxHi);
  assert.strictEqual(p.el, NOW.el);
  assert.strictEqual(p.w, 0);
});

test('with nobody to compare with, each area moves the way the statistics move it', () => {
  const p = F.project(NOW, NOW, OLDER, null, 10);
  AREAS.forEach(k => near(p.mi[k], OLDER.mi[k]));
  near(p.idx, NOW.idx * sum(OLDER.mi) / sum(NOW.mi));
  near(p.el, NOW.el * p.idx / NOW.idx);
  assert.strictEqual(p.w, 0);
  assert.strictEqual(p.n, 0);
});

test('other people count for more as there are more of them, and never for more than half', () => {
  assert.strictEqual(F.weight(0), 0);
  assert.strictEqual(F.weight(undefined), 0);
  near(F.weight(50), 0.2);
  near(F.weight(200), 0.5);
  assert.strictEqual(F.weight(1000000), 0.5);
});

test('statistics and other people are mixed area by area on a ratio scale', () => {
  const peers = { from: band(200, [30, 10, 12, 20, 6, 5, 4, 8, 5]), to: band(200, [60, 10, 12, 20, 6, 5, 4, 8, 5]) };
  const p = F.project(NOW, NOW, OLDER, peers, 10);
  /* M1: statistics say x1.5, people say x2, half each: sqrt(1.5 * 2) */
  near(p.mi.M1, 30 * Math.sqrt(1.5 * 2));
  /* M2: statistics say x1.2, people say no change */
  near(p.mi.M2, 10 * Math.sqrt(1.2));
  assert.strictEqual(p.w, 0.5);
  assert.strictEqual(p.n, 200);
});

test('a wild figure from other people is held between half and double', () => {
  const peers = { from: band(200, [1, 10, 12, 20, 6, 5, 4, 8, 5]), to: band(200, [900, 10, 12, 20, 6, 5, 4, 8, 5]) };
  near(F.project(NOW, NOW, NOW, peers, 10).mi.M1, 30 * Math.sqrt(2));
  const low = { from: peers.to, to: peers.from };
  near(F.project(NOW, NOW, NOW, low, 10).mi.M1, 30 * Math.sqrt(0.5));
});

test('an area nobody can be compared on falls back to statistics alone', () => {
  const peers = { from: band(200, [0, 10, 12, 20, 6, 5, 4, 8, 5]), to: band(200, [60, 10, 12, 20, 6, 5, 4, 8, 5]) };
  const p = F.project(NOW, NOW, OLDER, peers, 10);
  near(p.mi.M1, OLDER.mi.M1);
  Object.keys(p.mi).forEach(k => assert.ok(isFinite(p.mi[k])));
});

test('the range widens the further out it looks: two points a year on top of today\'s', () => {
  const p = F.project(NOW, NOW, NOW, null, 10);
  const points = Math.sqrt(32 * 32 + 20 * 20);
  near(p.lo, p.idx * Math.pow(2, -points / 100));
  near(p.hi, p.idx * Math.pow(2, points / 100));
  const far = F.project(NOW, NOW, NOW, null, 20);
  assert.ok(far.hi / far.idx > p.hi / p.idx);
});

test('nothing breaks when an area is zero or missing', () => {
  const now = { idx: 50, idxLo: 40, idxHi: 62, band: 30, el: 100, mi: mi([0, 10, 12, 20, 6, 5, 4, 8, 5]) };
  const then = { idx: 60, band: 30, el: 120, mi: { M2: 12 } };
  const p = F.project(now, now, then, null, 5);
  assert.strictEqual(p.mi.M1, 0);
  near(p.mi.M2, 12);
  near(p.mi.M3, 12);
  assert.ok(isFinite(p.idx) && isFinite(p.lo) && isFinite(p.hi) && isFinite(p.el));
  const empty = F.project({ idx: 0, idxLo: 0, idxHi: 0, band: 30, el: 0, mi: {} }, { mi: {} }, { mi: {} }, null, 5);
  assert.strictEqual(empty.idx, 0);
  assert.strictEqual(empty.el, 0);
});

test('driving 20% less lowers transport only, and the total, range and cost by the same share', () => {
  const p = F.project(NOW, NOW, OLDER, null, 10), q = F.withLever(p);
  near(q.mi.M3, p.mi.M3 * Math.pow(2, -0.24));
  AREAS.filter(k => k !== 'M3').forEach(k => assert.strictEqual(q.mi[k], p.mi[k]));
  const share = q.idx / p.idx;
  assert.ok(share < 1);
  near(share, (sum(p.mi) - p.mi.M3 + q.mi.M3) / sum(p.mi));
  near(q.lo, p.lo * share); near(q.hi, p.hi * share); near(q.el, p.el * share);
  assert.notStrictEqual(q, p, 'the first result is left as it was');
  near(p.mi.M3, OLDER.mi.M3);
});

test('figures for an age come from the two age groups around it', () => {
  const bands = { '30-39': band(60, [10, 1, 1, 1, 1, 1, 1, 1, 1]), '40-49': band(300, [20, 1, 1, 1, 1, 1, 1, 1, 1]) };
  near(F.peerAt(bands, 35).mi.M1, 10);
  near(F.peerAt(bands, 40).mi.M1, 15);
  assert.strictEqual(F.peerAt(bands, 40).n, 60, 'only as sure as the smaller group');
  near(F.peerAt(bands, 45).mi.M1, 20);
  assert.strictEqual(F.peerAt(bands, 45).n, 300);
});

test('an age whose group is missing has no figures, rather than borrowed ones', () => {
  const bands = { '30-39': band(60, [10, 1, 1, 1, 1, 1, 1, 1, 1]), '50-59': band(300, [20, 1, 1, 1, 1, 1, 1, 1, 1]) };
  assert.strictEqual(F.peerAt(bands, 47), null, 'between 45 and 55 needs both 40-49 and 50-59');
  assert.strictEqual(F.peerAt(bands, 42), null);
  assert.strictEqual(F.peerAt({}, 40), null);
  assert.strictEqual(F.peerAt(null, 40), null);
});

test('the youngest and oldest groups hold their value past their middle', () => {
  const bands = { '10-19': band(50, [5, 1, 1, 1, 1, 1, 1, 1, 1]), '70+': band(80, [40, 1, 1, 1, 1, 1, 1, 1, 1]) };
  near(F.peerAt(bands, 12).mi.M1, 5);
  near(F.peerAt(bands, 95).mi.M1, 40);
  assert.strictEqual(F.peerAt(bands, 95).n, 80);
});

test('the areas that moved most are named, and small moves are not', () => {
  const p = F.project(NOW, NOW, OLDER, null, 10);
  const m = F.movers(NOW, p);
  assert.deepStrictEqual(m.map(x => x.k), ['M1', 'M6']);
  assert.ok(m[0].ratio > 1);
  assert.deepStrictEqual(F.movers(NOW, F.project(NOW, NOW, NOW, null, 10)), []);
});

test('today is today for any figures, not only round ones', () => {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 2000; i++) {
    const now = { idx: Math.round(rnd() * 4000) / 10, idxLo: 1, idxHi: 2, band: 30, el: Math.round(rnd() * 1e8), mi: mi(AREAS.map(() => Math.round(rnd() * 900) / 10)) };
    const p = F.project(now, now, now, null, 0);
    assert.strictEqual(p.idx, now.idx);
    assert.strictEqual(p.el, now.el);
  }
});

test('figures the server should never have sent are not used: a group under 50, or one that is not numbers', () => {
  assert.strictEqual(F.MIN_GROUP, 50);
  assert.strictEqual(F.peerAt({ '30-39': band(49, [10, 1, 1, 1, 1, 1, 1, 1, 1]) }, 35), null);
  assert.strictEqual(F.peerAt({ '30-39': { n: '60', mi: mi([10, 1, 1, 1, 1, 1, 1, 1, 1]) } }, 35), null);
  assert.strictEqual(F.peerAt({ '30-39': { n: 60, mi: 'x' } }, 35), null);
  assert.strictEqual(F.peerAt({ '30-39': { n: Infinity, mi: {} } }, 35), null);
  assert.strictEqual(F.peerAt(JSON.parse('{"__proto__":{"n":60},"30-39":null}'), 35), null);
});

test('absurd figures from other people cannot push the result out of bounds', () => {
  const wild = { n: 1e6, mi: { M1: 1e308, M2: -5, M3: 'a lot', M4: Infinity, M5: null, M6: 1e-300, M7: 4, M8: 8, M9: 5 } };
  const p = F.project(NOW, NOW, NOW, { from: band(1e6, [30, 10, 12, 20, 6, 5, 4, 8, 5]), to: wild }, 10);
  AREAS.forEach(k => { assert.ok(isFinite(p.mi[k])); assert.ok(p.mi[k] <= NOW.mi[k] * Math.SQRT2 + 1e-9 && p.mi[k] >= NOW.mi[k] * Math.SQRT1_2 - 1e-9, k); });
  assert.ok(isFinite(p.idx) && isFinite(p.lo) && isFinite(p.hi) && isFinite(p.el));
});

/* ---- the engine's age tables are steps; the projection reads them through a ten-year window */
function steps(edge, low, high) { return (age) => ({ mi: mi([age < edge ? low : high, 10, 12, 20, 6, 5, 4, 8, 5]) }); }

test('a step in the age tables becomes a slope: no single year carries the whole jump', () => {
  const at = steps(45, 10, 20);
  near(F.smoothed(at, 34).mi.M1, 10);
  near(F.smoothed(at, 40).mi.M1, (10 * 10 + 20) / 11);
  near(F.smoothed(at, 45).mi.M1, (5 * 10 + 6 * 20) / 11);
  near(F.smoothed(at, 50).mi.M1, 20);
  let before = F.smoothed(at, 30).mi.M1;
  for (let age = 31; age <= 60; age++) {
    const v = F.smoothed(at, age).mi.M1;
    assert.ok(v >= before && v - before <= 10 / 11 + 1e-9, 'age ' + age);
    before = v;
  }
});

test('where the tables do not move with age, the window changes nothing', () => {
  const s = F.smoothed(steps(45, 10, 10), 44);
  AREAS.forEach((k, i) => near(s.mi[k], [10, 10, 12, 20, 6, 5, 4, 8, 5][i]));
});

test('the window looks five years either side and no further, and skips ages the engine cannot do', () => {
  const asked = [];
  const s = F.smoothed((age) => { asked.push(age); return age < 18 ? null : { mi: mi([age, 1, 1, 1, 1, 1, 1, 1, 1]) }; }, 20);
  assert.deepStrictEqual(asked, [15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25]);
  near(s.mi.M1, (18 + 19 + 20 + 21 + 22 + 23 + 24 + 25) / 8);
  assert.strictEqual(F.smoothed(() => null, 40), null);
  assert.strictEqual(F.smoothed(() => { throw new Error('x'); }, 40), null);
});

test('with the window, ten years on moves by the slope, not by which side of an edge the age falls', () => {
  const at = steps(45, 10, 20);
  const from44 = F.project(NOW, F.smoothed(at, 44), F.smoothed(at, 45), null, 1).mi.M1 / NOW.mi.M1;
  assert.ok(from44 < 1.1, 'one year across the edge is a small move, was a doubling: ' + from44);
  const from40 = F.project(NOW, F.smoothed(at, 40), F.smoothed(at, 50), null, 10).mi.M1 / NOW.mi.M1;
  near(from40, 20 / ((10 * 10 + 20) / 11));
});
