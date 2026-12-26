'use strict';
/* Gut Check, the rules: days, the order of a year, guesses, points, streaks, levels, seasons, sharing and the kept record. */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../../site/assets/ror-play-core.js');
const D = require('../../site/assets/play-data.js');

const DAY = '2027-03-10';
const pick = (r, p) => ({ t: 'c', a: 'births', b: 'marriages', p: p || 'a', r });
const day = (guesses, v, picks) => ({ n: { i: 'own-us', v: v === undefined ? 40 : v, g: guesses }, p: picks || [pick(1), pick(1), pick(0), pick(1)] });
const won = (tries) => day(Array.from({ length: tries - 1 }, (_, i) => 50 + i).concat([40]));
const LOST = day([90, 80, 70, 60, 50, 45]);
const record = (days) => Object.assign(C.emptyRecord(), { days });

test('a day is the calendar day where the player is, and the first one is number 1', () => {
  assert.equal(C.dayKey(new Date(2026, 11, 26, 23, 59)), '2026-12-26');
  assert.equal(C.dayKey(new Date(2026, 11, 27, 0, 0)), '2026-12-27');
  assert.equal(C.puzzleNo('2026-12-26'), 1);
  assert.equal(C.puzzleNo('2027-12-26'), 366);
  assert.equal(C.puzzleNo('2026-01-01'), 1);
  assert.equal(C.msToMidnight(new Date(2027, 0, 5, 23, 59, 0)), 60000);
});

test('everyone gets the same day, and it is one number and four fair picks', () => {
  const states = Object.fromEntries(D.states.map((s) => [s.k, s])), counts = Object.fromEntries(D.counts.map((c) => [c.id, c])), numbers = Object.fromEntries(D.numbers.map((n) => [n.id, n]));
  for (let k = '2026-12-26'; k < '2028-01-01'; k = C.shift(k, 1)) {
    const s = C.dailySet(D, k);
    assert.ok(numbers[s.n], k);
    assert.deepEqual(s.p.map((p) => p.t), ['s', 'c', 's', 'c'], k);
    for (const p of s.p) {
      if (p.t === 's') { assert.ok(C.fairStates(states[p.k], p.a, p.b), k); assert.notEqual(states[p.k].subj, numbers[s.n].subj, k); } else assert.ok(C.fairCounts(counts[p.a], counts[p.b]), k);
    }
    assert.notEqual(s.p[0].k, s.p[2].k, k);
  }
  const again = JSON.stringify(C.dailySet(D, DAY));
  C.dailySet(D, '2030-05-05');
  assert.equal(JSON.stringify(C.dailySet(D, DAY)), again);
});

test('a year asks no number twice, and keeps like subjects three weeks apart', () => {
  const numbers = Object.fromEntries(D.numbers.map((n) => [n.id, n]));
  for (const year of [2027, 2028]) {
    const seen = new Set(), last = {}, pairs = new Set();
    let d = 0;
    for (let k = year + '-01-01'; k.slice(0, 4) === String(year); k = C.shift(k, 1), d += 1) {
      const s = C.dailySet(D, k), subj = numbers[s.n].subj;
      assert.ok(!seen.has(s.n), k); seen.add(s.n);
      if (last[subj] !== undefined) assert.ok(d - last[subj] > 21, subj + ' on ' + k);
      last[subj] = d;
      s.p.filter((p) => p.t === 's').forEach((p) => { const id = p.k + [p.a, p.b].sort(); assert.ok(!pairs.has(id), k); pairs.add(id); });
    }
    assert.equal(d, year === 2028 ? 366 : 365);
  }
});

test('Hot Streak gives fair picks and never the pair just shown', () => {
  const rand = C.rng('hot'), states = Object.fromEntries(D.states.map((s) => [s.k, s])), counts = Object.fromEntries(D.counts.map((c) => [c.id, c]));
  let last = null;
  for (let i = 0; i < 2000; i += 1) {
    const p = C.nextPick(D, rand, last);
    assert.ok(p.t === 's' ? C.fairStates(states[p.k], p.a, p.b) : C.fairCounts(counts[p.a], counts[p.b]));
    assert.notDeepEqual(p, last);
    last = p;
  }
});

test('a count is never set against one it is part of, or one too close or too far', () => {
  const c = (id, value, within) => ({ id, value, within: within || [] });
  assert.equal(C.fairCounts(c('a', 100), c('b', 120)), true);
  assert.equal(C.fairCounts(c('a', 100), c('b', 119)), false);
  assert.equal(C.fairCounts(c('a', 100), c('b', 3001)), false);
  assert.equal(C.fairCounts(c('a', 100, ['b']), c('b', 200)), false);
  assert.equal(C.fairCounts(c('b', 200), c('a', 100, ['b'])), false);
  assert.equal(C.fairCounts(c('a', 100), c('a', 100)), false);
});

test('a guess is a hit, hot within 3, warm within 10, else cold; the clues narrow what is open', () => {
  assert.deepEqual([40, 41, 43, 44, 50, 51, 29].map((g) => C.heat(g, 40)), ['hit', 'hot', 'hot', 'warm', 'warm', 'cold', 'cold']);
  assert.deepEqual(C.bounds([], 40), { lo: 0, hi: 100 });
  assert.deepEqual(C.bounds([50, 20, 60], 40), { lo: 21, hi: 49 });
  assert.deepEqual(C.bounds([50, 40], 40), { lo: 40, hi: 40 });
});

test('points: six for one try down to one for six, none for a miss, one a pick', () => {
  assert.equal(C.pointsOf(day([40], 40, [pick(1), pick(1), pick(1), pick(1)])), C.BEST_DAY);
  assert.equal(C.BEST_DAY, 10);
  assert.equal(C.pointsOf(won(6)), 1 + 3);
  assert.equal(C.pointsOf(LOST), 3);
  assert.equal(C.pointsOf(day([50], 40, [])), 0);
});

test('the day takes six guesses, then four picks, and no more', () => {
  let r = C.emptyRecord();
  assert.equal(C.withPick(r, DAY, pick(1)), r);
  for (const g of [90, 80, 70, 60, 50, 45, 40]) r = C.withGuess(r, DAY, 'own-us', 40, g);
  assert.deepEqual(r.days[DAY].n.g, [90, 80, 70, 60, 50, 45]);
  assert.equal(C.numberDone(r.days[DAY]), true);
  assert.equal(C.dayDone(r.days[DAY]), false);
  for (let i = 0; i < 6; i += 1) r = C.withPick(r, DAY, pick(1));
  assert.equal(r.days[DAY].p.length, 4);
  assert.equal(C.dayDone(r.days[DAY]), true);
  const hit = C.withGuess(C.withGuess(C.emptyRecord(), DAY, 'own-us', 40, 40), DAY, 'own-us', 40, 41);
  assert.deepEqual(hit.days[DAY].n.g, [40]);
});

test('the streak counts days in a row solved: a miss or a skipped day ends it, a day still open does not', () => {
  const k = (n) => C.shift(DAY, -n);
  assert.equal(C.stats(record({ [k(2)]: won(1), [k(1)]: won(2), [DAY]: won(3) }), DAY).streak, 3);
  assert.equal(C.stats(record({ [k(2)]: won(1), [k(1)]: won(2) }), DAY).streak, 2);
  assert.equal(C.stats(record({ [k(2)]: won(1), [k(1)]: won(2), [DAY]: day([50], 40, []) }), DAY).streak, 2);
  assert.equal(C.stats(record({ [k(3)]: won(1), [k(2)]: won(2) }), DAY).streak, 0);
  assert.equal(C.stats(record({ [k(1)]: won(1), [DAY]: LOST }), DAY).streak, 0);
  const s = C.stats(record({ [k(5)]: won(1), [k(4)]: won(1), [k(3)]: LOST, [DAY]: won(3) }), DAY);
  assert.deepEqual([s.played, s.solved, s.percent, s.streak, s.best, s.missed, s.avg], [4, 3, 75, 1, 2, 1, 3]);
  assert.deepEqual(s.spread, [2, 0, 1, 0, 0, 0]);
  assert.equal(C.stats(record({ [C.shift(DAY, 1)]: won(1) }), DAY).played, 0);
});

test('levels go up with points, and the last has nothing after it', () => {
  assert.deepEqual([0, 29, 30, 100, 300, 800, 1800, 3600, 99999].map((p) => C.levelOf(p).name), ['Rookie', 'Rookie', 'Prospect', 'Starter', 'All-Star', 'MVP', 'Champion', 'Hall of Famer', 'Hall of Famer']);
  assert.deepEqual([C.levelOf(20).next, C.levelOf(20).left], ['Prospect', 10]);
  assert.equal(C.levelOf(3600).next, null);
  assert.ok(C.LEVELS[C.LEVELS.length - 1][1] / C.BEST_DAY > 355);
});

test('a season is one calendar year, newest first', () => {
  const s = C.seasons(record({ '2026-12-30': won(4), '2026-12-31': won(2), '2027-01-01': won(1) }), DAY);
  assert.deepEqual(s.map((y) => [y.year, y.played, y.avg]), [[2027, 1, 1], [2026, 2, 3]]);
});

test('what is shared shows the shape of the day and none of its numbers', () => {
  const text = C.shareText(day([50, 20, 38, 40], 40, [pick(1), pick(0), pick(1), pick(1)]), 12, 5);
  assert.equal(text, 'Gut Check No. 12  4/6  🔥5\n🟧⬇️\n🟦⬆️\n🟥⬆️\n🟩\nPicks ✅❌✅✅\nhttps://staywith.tech/play.html');
  assert.match(C.shareText(LOST, 3, 0), /^Gut Check No\. 3 {2}X\/6\n/);
  assert.doesNotMatch(C.shareText(day([77, 66], 66), 3, 1), /77|66|🔥|%/);
});

test('the record comes back as it was kept, and anything else in it is dropped', () => {
  let r = C.withPick(C.withGuess(C.emptyRecord(), DAY, 'own-us', 40, 40), DAY, pick(1));
  r = C.withRun(r, DAY, { t: 's', k: 'own', a: 'NY', b: 'WV', p: 'b', r: 1 }, 1);
  assert.deepEqual(C.read(JSON.stringify(r)), r);
  for (const bad of ['', 'x', 'null', '[]', '{"v":2}', '{"v":1,"days":7,"runs":"x","best":-1}']) assert.deepEqual(C.read(bad), C.emptyRecord());
  const day1 = (n, p) => C.read(JSON.stringify({ v: 1, days: { [DAY]: { n, p } } })).days[DAY];
  assert.equal(day1({ i: '<b>', v: 40, g: [1] }, []), undefined);
  assert.equal(day1({ i: 'own-us', v: 400, g: [1] }, []), undefined);
  assert.equal(day1({ i: 'own-us', v: 40, g: ['1'] }, []), undefined);
  assert.equal(day1({ i: 'own-us', v: 40, g: [] }, []), undefined);
  assert.equal(day1({ i: 'own-us', v: 40, g: [40] }, [{ t: 'c', a: 'births', b: 'x y', p: 'a', r: 1 }]), undefined);
  assert.deepEqual(Object.keys(C.read(JSON.stringify({ v: 1, days: { '2027-02-31': won(1), __proto__x: won(1), [DAY]: won(1) } })).days), [DAY]);
});

test('a record of a later version is told apart from a broken one', () => {
  assert.equal(C.isNewer('{"v":2}'), true);
  for (const s of ['{"v":1}', 'x', null, '{"v":"2"}']) assert.equal(C.isNewer(s), false);
});

test('the record has a limit, and the oldest days go first', () => {
  const days = {};
  for (let i = 0; i < C.KEEP_DAYS + 5; i += 1) days[C.shift(DAY, -i)] = won(1);
  const kept = Object.keys(C.read(JSON.stringify(record(days))).days).sort();
  assert.equal(kept.length, C.KEEP_DAYS);
  assert.equal(kept[kept.length - 1], DAY);
  let r = C.emptyRecord();
  for (let i = 0; i < C.RUNS_A_DAY + 5; i += 1) r = C.withRun(r, DAY, pick(1), i + 1);
  assert.equal(r.runs[DAY].length, C.RUNS_A_DAY);
  assert.equal(r.best, C.RUNS_A_DAY + 5);
  assert.ok(JSON.stringify(record(days)).length < 1.5e6);
});

test('a record is never changed in place', () => {
  const r = record({ [DAY]: day([50], 40, []) }), was = JSON.stringify(r);
  C.withGuess(r, DAY, 'own-us', 40, 45); C.withRun(r, DAY, pick(1), 1);
  assert.equal(JSON.stringify(r), was);
});

test('later days stay when the clock goes back, and today is never the one let go', () => {
  const next = C.shift(DAY, 1), r = C.withRun(record({ [next]: won(1) }), next, pick(1), 1), days = {};
  const back = C.withRun(C.withGuess(r, DAY, 'own-us', 40, 50), DAY, pick(0), 0);
  assert.deepEqual(back.days[next], won(1));
  assert.equal(back.runs[next].length, 1);
  assert.equal(back.runs[DAY].length, 1);
  for (let i = 1; i <= C.KEEP_DAYS; i += 1) days[C.shift(DAY, i)] = won(1);
  const full = C.withGuess(record(days), DAY, 'own-us', 40, 50);
  assert.equal(Object.keys(full.days).length, C.KEEP_DAYS);
  assert.deepEqual(full.days[DAY].n.g, [50]);
});

test('two copies that went on apart are put together, the fuller day kept', () => {
  const a = C.withRun(record({ [DAY]: day([50, 45], 40, []), '2027-03-01': won(2) }), DAY, pick(1), 3), b = record({ [DAY]: day([50], 40, []), '2027-03-02': won(1) });
  for (const m of [C.merge(a, b), C.merge(b, a)]) {
    assert.deepEqual(Object.keys(m.days).sort(), ['2027-03-01', '2027-03-02', DAY]);
    assert.deepEqual(m.days[DAY].n.g, [50, 45]);
    assert.equal(m.best, 3);
    assert.equal(m.runs[DAY].length, 1);
  }
});

test('periods: one month, six, a year, or two dates in either order up to today', () => {
  assert.deepEqual(C.span('1m', '2027-03-31'), { from: '2027-03-01', to: '2027-03-31' });
  assert.deepEqual(C.span('6m', '2027-03-10'), { from: '2026-09-11', to: '2027-03-10' });
  assert.deepEqual(C.span('1y', '2028-02-29'), { from: '2027-03-01', to: '2028-02-29' });
  assert.deepEqual(C.spanBetween('2027-03-05', '2027-01-02', DAY), { from: '2027-01-02', to: '2027-03-05' });
  assert.deepEqual(C.spanBetween('2027-03-05', '2029-01-01', DAY), { from: '2027-03-05', to: DAY });
  for (const [a, b] of [['', DAY], ['2027-02-30', DAY], ['2028-01-01', '2028-02-01']]) assert.equal(C.spanBetween(a, b, DAY), null);
  const r = C.withRun(record({ [DAY]: won(2), '2027-01-01': LOST }), DAY, pick(0), 0);
  const all = C.history(r, '2027-01-01', DAY), t = C.tally(all);
  assert.deepEqual(all.map((d) => d.key), [DAY, '2027-01-01']);
  assert.deepEqual([t.numbers, t.solved, t.avg, t.picks, t.right, t.points], [2, 1, 4.5, 9, 6, 11]);
});

test('six guesses are enough for someone who uses the clues, and not for a coin toss', () => {
  let solvedBy = 0, total = 0;
  for (let v = 5; v <= 95; v += 1) {
    const g = [];
    while (g.length < C.TRIES && g[g.length - 1] !== v) {
      const open = Array.from({ length: 101 }, (_, x) => x).filter((x) => g.every((y) => Math.sign(x - y) === Math.sign(v - y) && C.heat(y, x) === C.heat(y, v)));
      g.push(open[Math.floor(open.length / 2)]);
    }
    if (g[g.length - 1] === v) solvedBy += 1;
    total += g.length;
  }
  assert.equal(solvedBy, 91);
  assert.ok(total / 91 > 3 && total / 91 < 4.5);
});
