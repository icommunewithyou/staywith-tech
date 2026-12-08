/* Run: node --test tools/us — the weekly goal and streak: pure logic, nothing mutated */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../../site/assets/ror-streak.js');

const EMPTY = { weeks: [], best: 0, badges: [], goal: null, past: [], kept: null };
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

/* ---------------- a done item deleted this week, a restore, and a goal no longer offered */
const undone = (x) => Object.assign({}, x, { done: false, doneAt: 0 });
const item = (id, at) => Object.assign(done(at), { id, kind: 'check' });

test('keepDone + settle: deleting a done item keeps the week filled', () => {
  const a = item('a', NOW);
  const s1 = S.settle(EMPTY, [a], NOW).s;
  assert.deepEqual(s1.weeks, [WK]);
  const s2 = S.settle(S.keepDone(s1, [a], NOW), [], NOW).s;
  assert.deepEqual(s2.weeks, [WK]);
  assert.deepEqual(s2.kept, { wk: WK, n: 1 });
});

test('keepDone + settle: after a delete, ticking and unticking another item leaves the week filled', () => {
  const a = item('a', NOW), b = item('b', NOW);
  let s = S.settle(EMPTY, [a, undone(b)], NOW).s;
  s = S.settle(S.keepDone(s, [a], NOW), [undone(b)], NOW).s;
  s = S.settle(s, [b], NOW).s;
  s = S.settle(s, [undone(b)], NOW).s;
  assert.deepEqual(s.weeks, [WK]);
});

test('keepDone: only items done this week count; nothing is mutated', () => {
  const s = mk({ weeks: [WK] }), frozen = JSON.stringify(s);
  const lastWeek = item('old', Date.UTC(2026, 11, 1, 3, 0));
  assert.equal(S.keepDone(s, [lastWeek, undone(item('u', NOW)), null], NOW).kept, null);
  assert.deepEqual(S.keepDone(S.keepDone(s, [item('a', NOW)], NOW), [item('b', NOW), item('c', NOW)], NOW).kept, { wk: WK, n: 3 });
  assert.equal(S.keepDone(s, undefined, NOW).kept, null);
  assert.equal(JSON.stringify(s), frozen);
  const stale = mk({ kept: { wk: '2026-11-30', n: 4 } });
  assert.deepEqual(S.keepDone(stale, [item('a', NOW)], NOW).kept, { wk: WK, n: 1 }, 'last week’s count does not carry over');
});

test('settle: unticking an item still on the list empties the week when nothing else fills it', () => {
  const a = item('a', NOW);
  const s = S.settle(EMPTY, [a], NOW).s;
  assert.deepEqual(S.settle(s, [undone(a)], NOW).s.weeks, []);
});

test('settle: the goal’s "Not yet" empties the week when nothing else fills it', () => {
  const s = S.settle(mk({ goal: { wk: WK, id: 'r-a', doneAt: NOW, skipped: [] } }), [], NOW).s;
  assert.deepEqual(s.weeks, [WK]);
  assert.deepEqual(S.settle(S.markGoal(s, false, NOW), [], NOW).s.weeks, []);
});

test('settle: a kept count from an earlier week fills nothing and is dropped', () => {
  const s = S.settle(mk({ weeks: [WK], kept: { wk: '2026-11-30', n: 2 } }), [], NOW).s;
  assert.deepEqual(s.weeks, []);
  assert.equal(s.kept, null);
});

test('settle with keep (a restore): this week stays even when the new list does not fill it, and later changes keep it', () => {
  const r = S.settle(mk({ weeks: ['2026-11-30', WK] }), [], NOW, undefined, { keep: true }).s;
  assert.deepEqual(r.weeks, ['2026-11-30', WK]);
  assert.deepEqual(r.kept, { wk: WK, n: 1 });
  const b = item('b', NOW);
  const later = S.settle(S.settle(r, [b], NOW).s, [undone(b)], NOW).s;
  assert.deepEqual(later.weeks, ['2026-11-30', WK]);
  assert.deepEqual(S.settle(EMPTY, [], NOW, undefined, { keep: true }).s.weeks, [], 'keep never adds a week');
  assert.deepEqual(S.settle(EMPTY, [item('a', NOW)], NOW, undefined, { keep: true }).s.weeks, [WK], 'keep still adds a filled week');
});

test('normalize: an old record without kept reads fine; a bad kept is dropped', () => {
  const old = S.normalize({ weeks: [WK], best: 1, badges: [], goal: null, past: [] });
  assert.deepEqual(old, mk({ weeks: [WK], best: 1 }));
  for (const bad of ['x', 3, { wk: 'x', n: 1 }, { wk: WK, n: 0 }, { wk: WK, n: -1 }, { wk: WK, n: '2' }, { wk: WK }, { n: 2 }]) {
    assert.equal(S.normalize({ kept: bad }).kept, null, JSON.stringify(bad));
  }
  assert.deepEqual(S.normalize({ kept: { wk: WK, n: 2.7, x: 1 } }).kept, { wk: WK, n: 2 });
});

test('merge: kept takes the larger count for the same week, else the later week', () => {
  const k = (wk, n) => mk({ kept: { wk, n } });
  assert.deepEqual(S.merge(k(WK, 1), k(WK, 3)).kept, { wk: WK, n: 3 });
  assert.deepEqual(S.merge(k(WK, 3), k(WK, 1)).kept, { wk: WK, n: 3 });
  assert.deepEqual(S.merge(k('2026-11-30', 5), k(WK, 1)).kept, { wk: WK, n: 1 });
  assert.deepEqual(S.merge(k(WK, 2), EMPTY).kept, { wk: WK, n: 2 });
  assert.deepEqual(S.merge(undefined, k(WK, 2)).kept, { wk: WK, n: 2 });
  assert.equal(S.merge(EMPTY, EMPTY).kept, null);
});

test('ensureGoal: an open goal whose id is no longer offered is picked again, skipped ids still skipped', () => {
  const s = mk({ goal: { wk: WK, id: 'r-gone', doneAt: 0, skipped: ['r-b'] } });
  const g = S.ensureGoal(s, ['M1'], REP, WK).goal;
  assert.deepEqual(g, { wk: WK, id: 'r-c', doneAt: 0, skipped: ['r-b'] });
  const none = mk({ goal: { wk: WK, id: 'r-gone', doneAt: 0, skipped: ['r-a', 'r-b', 'r-c'] } });
  assert.equal(S.ensureGoal(none, ['M1'], REP, WK).goal.id, 'r-gone', 'nothing left to pick: left as it is');
});

test('ensureGoal: a done goal whose id is no longer offered is kept, so the week stays filled', () => {
  const s = mk({ goal: { wk: WK, id: 'r-gone', doneAt: NOW, skipped: [] } });
  assert.equal(S.ensureGoal(s, ['M1'], REP, WK), s);
  assert.deepEqual(S.settle(s, [], NOW).s.weeks, [WK]);
});
