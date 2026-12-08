/* Run: node --test tools/us — the weekly goal and streak: pure logic, nothing mutated */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../site/assets/ror-streak.js');

const EMPTY = { weeks: [], best: 0, badges: [], goal: null, past: [] };
const NOW = Date.UTC(2026, 11, 8, 17, 0); /* Tue 2026-12-08 12:00 New York → week 2026-12-07 */
const WK = '2026-12-07';
const mk = (o) => Object.assign({}, EMPTY, o);

test('constants', () => {
  assert.equal(S.ZONE, 'America/New_York');
  assert.deepEqual(S.BADGES, [4, 12, 26, 52]);
  assert.ok(Array.isArray(S.REPEATS));
});

test('weekOf: Monday 00:00 in the zone starts a new week', () => {
  assert.equal(S.weekOf(Date.UTC(2026, 11, 14, 5, 0)), '2026-12-14');
  assert.equal(S.weekOf(Date.UTC(2026, 11, 14, 4, 59)), '2026-12-07');
  assert.equal(S.weekOf(Date.UTC(2027, 0, 1, 3, 0)), '2026-12-28');
  assert.equal(S.weekOf(Date.UTC(2026, 11, 14, 4, 59), 'Asia/Seoul'), '2026-12-14');
  assert.equal(S.weekOf(Date.UTC(2027, 2, 15, 12, 0)), '2027-03-15');
});

test('weekOf: the Monday after US daylight time ends starts at 00:00 EST (05:00 UTC)', () => {
  assert.equal(S.weekOf(Date.UTC(2026, 10, 2, 5, 0)), '2026-11-02');
  assert.equal(S.weekOf(Date.UTC(2026, 10, 2, 4, 59)), '2026-10-26');
  assert.equal(S.weekOf(Date.UTC(2026, 10, 2, 4, 0)), '2026-10-26'); /* Sunday 23:00 EST */
});

test('normalize: garbage becomes the empty record, fields drop one by one', () => {
  assert.deepEqual(S.normalize('x'), EMPTY);
  assert.deepEqual(S.normalize(null), EMPTY);
  assert.deepEqual(S.normalize(undefined), EMPTY);
  assert.deepEqual(S.normalize({ weeks: 'x', best: -3, badges: [4, 'a'], goal: { wk: 1 } }), mk({ badges: [4] }));
  const n = S.normalize({ weeks: ['2026-12-07', '2026-11-30', '2026-12-07', 'zz', 5], best: 3, past: [{ wk: '2026-11-30', id: 'r-a' }, { wk: 1 }],
    goal: { wk: WK, id: 'r-a', doneAt: 'x', skipped: ['r-b', 3] } });
  assert.deepEqual(n.weeks, ['2026-11-30', '2026-12-07']);
  assert.equal(n.best, 3);
  assert.deepEqual(n.past, [{ wk: '2026-11-30', id: 'r-a' }]);
  assert.deepEqual(n.goal, { wk: WK, id: 'r-a', doneAt: 0, skipped: ['r-b'] });
});

test('normalize: caps at 60 weeks and 8 past goals, keeping the newest', () => {
  const weeks = [], past = [];
  for (let i = 0; i < 70; i++) weeks.push(new Date(Date.UTC(2025, 0, 6 + 7 * i)).toISOString().slice(0, 10));
  for (let i = 0; i < 12; i++) past.push({ wk: weeks[i], id: 'r-' + i });
  const n = S.normalize({ weeks, past });
  assert.equal(n.weeks.length, 60);
  assert.equal(n.weeks[59], weeks[69]);
  assert.equal(n.past.length, 8);
  assert.equal(n.past[7].id, 'r-11');
});

test('count: consecutive Mondays ending at wk, or at the week before', () => {
  const s = mk({ weeks: ['2026-11-30', '2026-12-07'] });
  assert.equal(S.count(s, '2026-12-14'), 2);
  assert.equal(S.count(s, '2026-12-07'), 2);
  assert.equal(S.count(s, '2026-12-21'), 0);
  assert.equal(S.count(mk({ weeks: ['2026-11-23', '2026-12-07'] }), '2026-12-07'), 1);
});

const done = (at) => ({ id: 'x', kind: 'note', title: 't', note: '', area: '', added: 1, done: true, doneAt: at });

test('settle: undoing is symmetric and keeps earlier weeks', () => {
  const base = mk({ weeks: ['2026-11-30'], goal: { wk: WK, id: 'r-a', doneAt: NOW, skipped: [] } });
  const list = [done(NOW)];
  const a = S.settle(base, list, NOW).s;
  assert.deepEqual(a.weeks, ['2026-11-30', WK]);
  const b = S.settle(S.markGoal(a, false, NOW), list, NOW).s;
  assert.deepEqual(b.weeks, ['2026-11-30', WK]);
  const c = S.settle(b, [Object.assign(done(NOW), { done: false, doneAt: 0 })], NOW).s;
  assert.deepEqual(c.weeks, ['2026-11-30']);
});

test('settle: a week in the future is dropped', () => {
  const r = S.settle(mk({ weeks: ['2027-01-04'] }), [], NOW);
  assert.deepEqual(r.s.weeks, []);
});

test('settle: an earlier goal moves into past; inputs are not mutated', () => {
  const s = mk({ goal: { wk: '2026-11-30', id: 'r-a', doneAt: 0, skipped: [] } });
  const frozen = JSON.stringify(s);
  const r = S.settle(s, [], NOW);
  assert.equal(JSON.stringify(s), frozen);
  assert.equal(r.s.goal, null);
  assert.deepEqual(r.s.past, [{ wk: '2026-11-30', id: 'r-a' }]);
});

test('settle: badges are reported once, even after a gap', () => {
  const s = mk({ weeks: ['2026-11-16', '2026-11-23', '2026-11-30'] });
  const list = [done(NOW)];
  const r1 = S.settle(s, list, NOW);
  assert.deepEqual(r1.newBadges, [4]);
  assert.equal(r1.s.best, 4);
  assert.deepEqual(r1.s.badges, [4]);
  assert.deepEqual(S.settle(r1.s, list, NOW).newBadges, []);
  const later = Date.UTC(2027, 2, 2, 3, 0); /* Mon 2027-03-01 22:00 New York → week 2027-03-01 */
  const gap = mk({ weeks: ['2027-02-08', '2027-02-15', '2027-02-22'], best: 4, badges: [4] });
  assert.deepEqual(S.settle(gap, [done(later)], later).newBadges, []);
});

const REP = [{ id: 'r-a', area: 'M3' }, { id: 'r-b', area: 'M1' }, { id: 'r-c', area: 'M1' }];

test('pickGoal: top areas first, recent past skipped, then the oldest', () => {
  assert.equal(S.pickGoal(EMPTY, ['M1'], REP, WK), 'r-b');
  assert.equal(S.pickGoal(mk({ past: [{ wk: '2026-11-30', id: 'r-b' }] }), ['M1'], REP, WK), 'r-c');
  const all = mk({ past: [{ wk: '2026-11-09', id: 'r-c' }, { wk: '2026-11-16', id: 'r-a' }, { wk: '2026-11-23', id: 'r-b' }] });
  assert.equal(S.pickGoal(all, ['M1'], REP, WK), 'r-c');
  assert.equal(S.pickGoal(EMPTY, ['M1'], [], WK), null);
});

test('pickGoal: ids skipped this week are never offered, even as the oldest', () => {
  const s = mk({ goal: { wk: WK, id: 'r-b', doneAt: 0, skipped: ['r-b', 'r-c', 'r-a'] } });
  assert.equal(S.pickGoal(s, ['M1'], REP, WK), null);
  const old = mk({ goal: { wk: '2026-11-30', id: 'r-b', doneAt: 0, skipped: ['r-c'] } });
  assert.equal(S.pickGoal(old, ['M1'], REP, WK), 'r-b');
});

test('ensureGoal / swapGoal / markGoal', () => {
  const s0 = S.ensureGoal(EMPTY, ['M1'], REP, WK);
  assert.deepEqual(s0.goal, { wk: WK, id: 'r-b', doneAt: 0, skipped: [] });
  assert.equal(S.ensureGoal(s0, ['M1'], REP, WK), s0);
  const s1 = S.swapGoal(s0, ['M1'], REP, WK);
  assert.equal(s1.goal.id, 'r-c');
  assert.deepEqual(s1.goal.skipped, ['r-b']);
  const s2 = S.swapGoal(s1, ['M1'], REP, WK);
  assert.equal(s2.goal.id, 'r-a');
  const s3 = S.swapGoal(s2, ['M1'], REP, WK);
  assert.equal(s3, s2);
  assert.equal(s0.goal.id, 'r-b');
  const m = S.markGoal(s0, true, NOW);
  assert.equal(m.goal.doneAt, NOW);
  assert.equal(S.markGoal(m, false, NOW).goal.doneAt, 0);
  assert.equal(S.markGoal(EMPTY, true, NOW).goal, null);
});

test('merge: union, tolerant of undefined, same-week prefers the done goal', () => {
  const a = mk({ weeks: ['2026-11-23', WK], best: 2, badges: [4], past: [{ wk: '2026-11-16', id: 'r-a' }] });
  const b = mk({ weeks: ['2026-11-30'], best: 5, badges: [12], past: [{ wk: '2026-11-16', id: 'r-z' }, { wk: '2026-11-09', id: 'r-b' }] });
  const m = S.merge(a, b);
  assert.deepEqual(m.weeks, ['2026-11-23', '2026-11-30', WK]);
  assert.equal(m.best, 5);
  assert.deepEqual(m.badges, [4, 12]);
  assert.deepEqual(m.past.map((p) => p.wk), ['2026-11-09', '2026-11-16']);
  assert.deepEqual(S.merge(a, S.normalize(undefined)), S.normalize(a));
  assert.deepEqual(S.merge(undefined, a), S.normalize(a));
  const g1 = { wk: WK, id: 'r-a', doneAt: 0, skipped: [] }, g2 = { wk: WK, id: 'r-b', doneAt: 5, skipped: [] };
  assert.equal(S.merge(mk({ goal: g1 }), mk({ goal: g2 })).goal.id, 'r-b');
  assert.equal(S.merge(mk({ goal: g2 }), mk({ goal: g1 })).goal.id, 'r-b');
  const g3 = { wk: '2026-12-14', id: 'r-c', doneAt: 0, skipped: [] };
  assert.equal(S.merge(mk({ goal: g2 }), mk({ goal: g3 })).goal.id, 'r-c');
});
