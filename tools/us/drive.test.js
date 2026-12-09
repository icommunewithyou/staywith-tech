'use strict';
/* Driving records (2026-12-10): the rules that turn one-a-second speed samples into counts. Pure functions only. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const D = require(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-drive.js'));

const KMH = 1 / 3.6;
const noon = () => 12;
/* samples one second apart from a list of km/h values */
const run = (kmh, t0 = 1000000, step = 1000) => kmh.map((k, i) => ({ t: t0 + i * step, v: k * KMH }));
const steady = (k, n) => Array.from({ length: n }, () => k);

test('the rule values are the ones the design names', () => {
  assert.deepStrictEqual(
    [D.RULES.ACCEL_KMH_S, D.RULES.BRAKE_KMH_S, D.RULES.START_KMH, D.RULES.SPEED_KMH, D.RULES.GAP_MS, D.RULES.REPEAT_MS, D.RULES.GLITCH_KMH_S, D.RULES.MAX_TRIPS],
    [11, 7.5, 5, 130, 3000, 3000, 40, 200]);
});

test('steady driving: distance and time, and nothing flagged', () => {
  const r = D.detect(run(steady(72, 601)), noon);   /* 72 km/h for 600 s = 12 km */
  assert.strictEqual(r.km, 12);
  assert.strictEqual(r.minutes, 10);
  assert.deepStrictEqual([r.hardAccel, r.hardBrake, r.hardStart, r.speedingMinutes, r.nightMinutes], [0, 0, 0, 0, 0]);
  assert.strictEqual(r.topKmh, 72);
  assert.strictEqual(r.at, 1000000);
});

test('one hard brake is counted once, even when it lasts several seconds', () => {
  const r = D.detect(run([60, 60, 50, 40, 30, 30, 30]), noon);
  assert.strictEqual(r.hardBrake, 1);
  assert.strictEqual(r.hardAccel, 0);
});

test('two hard brakes more than three seconds apart are two', () => {
  const r = D.detect(run([60, 50, 50, 50, 50, 50, 40, 40]), noon);
  assert.strictEqual(r.hardBrake, 2);
});

test('braking gently is not flagged: exactly 7.5 km/h a second is still gentle', () => {
  assert.strictEqual(D.detect(run([60, 52.5, 45, 37.5]), noon).hardBrake, 0);
});

test('a hard acceleration while moving, and a hard start from standing, are different things', () => {
  const moving = D.detect(run([30, 30, 42, 42]), noon);
  assert.deepStrictEqual([moving.hardAccel, moving.hardStart], [1, 0]);
  const standing = D.detect(run([0, 0, 12, 20]), noon);
  assert.deepStrictEqual([standing.hardAccel, standing.hardStart], [0, 1]);
});

test('a gap in the samples (a tunnel) is not read as a brake or an acceleration, and adds no distance', () => {
  const a = run([100, 100, 100]), b = run([20, 20, 20], a[2].t + 60000);
  const r = D.detect(a.concat(b), noon);
  assert.deepStrictEqual([r.hardBrake, r.hardAccel], [0, 0]);
  assert.ok(r.km <= 0.1);
});

test('an impossible jump is a glitch, not an event', () => {
  const r = D.detect(run([50, 50, 120, 50, 50]), noon);
  assert.deepStrictEqual([r.hardBrake, r.hardAccel], [0, 0]);
});

test('time above 130 km/h is counted in minutes', () => {
  const r = D.detect(run(steady(100, 10).concat(steady(140, 121))), noon);
  assert.strictEqual(r.speedingMinutes, 2);
  assert.strictEqual(r.topKmh, 140);
});

test('night minutes follow the hour of each second: a drive that starts before 22:00 counts only the part after', () => {
  const s = run(steady(50, 601));
  const hourOf = (t) => (t < s[300].t ? 21 : 22);
  assert.strictEqual(D.detect(s, hourOf).nightMinutes, 5);
  assert.strictEqual(D.detect(s, () => 3).nightMinutes, 10);
  assert.strictEqual(D.detect(s, () => 4).nightMinutes, 0);
});

test('nothing to read gives nothing: empty, one sample, or not a list', () => {
  assert.strictEqual(D.detect([], noon), null);
  assert.strictEqual(D.detect([{ t: 1, v: 3 }], noon), null);
  assert.strictEqual(D.detect(null, noon), null);
});

test('bad samples are left out and order does not matter', () => {
  const s = run(steady(36, 11));
  const messy = [s[5], { t: 'x', v: 1 }, { t: s[2].t, v: -4 }, { t: s[3].t, v: NaN }, null].concat(s.slice(0, 5), s.slice(6));
  const r = D.detect(messy, noon);
  assert.strictEqual(r.km, 0.1);
  assert.strictEqual(r.hardBrake + r.hardAccel + r.hardStart, 0);
});

test('saved drives: newest first, no drive twice, at most 200, and what was given is not changed', () => {
  const old = [{ id: 'a', at: 10 }, { id: 'b', at: 5 }];
  const out = D.addTrips(old, [{ id: 'c', at: 20 }, { id: 'a', at: 10 }, { id: 'd', at: 7 }]);
  assert.deepStrictEqual(out.map(t => t.id), ['c', 'a', 'd', 'b']);
  assert.deepStrictEqual(old.map(t => t.id), ['a', 'b']);
  const many = Array.from({ length: 250 }, (_, i) => ({ id: 'n' + i, at: i }));
  const kept = D.addTrips([], many);
  assert.strictEqual(kept.length, 200);
  assert.strictEqual(kept[0].id, 'n249');
  assert.deepStrictEqual(D.addTrips(null, null), []);
});

test('this week: the last seven days are added up; with no drive there is nothing', () => {
  const DAY = 86400000, now = 100 * DAY;
  const trips = [
    { id: 'a', at: now - DAY, km: 10.5, hardAccel: 1, hardBrake: 2, hardStart: 0, speedingMinutes: 3 },
    { id: 'b', at: now - 6 * DAY, km: 4.5, hardAccel: 0, hardBrake: 1, hardStart: 1, speedingMinutes: 0 },
    { id: 'c', at: now - 8 * DAY, km: 99, hardAccel: 9, hardBrake: 9, hardStart: 9, speedingMinutes: 9 }
  ];
  assert.deepStrictEqual(D.weekStats(trips, now), { drives: 2, km: 15, hardAccel: 1, hardBrake: 3, hardStart: 1, speedingMinutes: 3 });
  assert.strictEqual(D.weekStats([trips[2]], now), null);
  assert.strictEqual(D.weekStats(null, now), null);
});
