'use strict';
/* Records with less work (2026-12-09): the rules behind the folder check, the "getting old" card and files shared from another app.
   Only the pure rules are tested here; nothing in them reads the page, storage or the network. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const A = require(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-auto.js'));
const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 9);

test('a file is known by its name and size', () => {
  assert.strictEqual(A.fileKey('a.pdf', 10), 'a.pdf|10');
});

test('new files are announced only when there is one that was not announced before', () => {
  assert.strictEqual(A.shouldAnnounce([], []), false);
  assert.strictEqual(A.shouldAnnounce(['a|1'], ['a|1']), false);
  assert.strictEqual(A.shouldAnnounce(['a|1'], ['a|1', 'b|2']), true);
  assert.strictEqual(A.shouldAnnounce([], ['a|1']), true);
  assert.strictEqual(A.shouldAnnounce(null, null), false);
});

test('the last time each value was confirmed comes from the newest record that holds it', () => {
  const records = [
    { at: NOW - 200 * DAY, values: { credit: 700, annualIncome: 50000 } },
    { at: NOW - 30 * DAY, values: { credit: 720 } },
    { at: 0, values: { deposits: 1 } },
    { at: NOW - 5 * DAY, values: { tenure: 3 } },
    { values: { invest: 1 } },
    null
  ];
  const before = JSON.stringify(records);
  const last = A.lastConfirmed(records);
  assert.deepStrictEqual(last, { credit: NOW - 30 * DAY, annualIncome: NOW - 200 * DAY });
  assert.strictEqual(JSON.stringify(records), before, 'the records are not changed');
  assert.deepStrictEqual(A.lastConfirmed(null), {});
});

test('a value is old only after its limit has passed', () => {
  assert.deepStrictEqual(A.staleItems({ credit: NOW - 90 * DAY }, NOW), [], 'exactly 90 days is not old yet');
  assert.deepStrictEqual(A.staleItems({ credit: NOW - 91 * DAY }, NOW), [{ field: 'credit', days: 91 }]);
  assert.deepStrictEqual(A.staleItems({ annualIncome: NOW - 200 * DAY }, NOW), [], 'income is good for a year');
  assert.deepStrictEqual(A.staleItems({ annualIncome: NOW - 366 * DAY }, NOW), [{ field: 'annualIncome', days: 366 }]);
});

test('a date in the future, no date and an unknown value are never reported', () => {
  assert.deepStrictEqual(A.staleItems({ credit: NOW + DAY }, NOW), []);
  assert.deepStrictEqual(A.staleItems({ credit: 0, deposits: NaN, invest: 'x' }, NOW), []);
  assert.deepStrictEqual(A.staleItems({ tenure: NOW - 900 * DAY }, NOW), []);
  assert.deepStrictEqual(A.staleItems(null, NOW), []);
});

test('at most three old values are listed, the oldest first', () => {
  const last = { credit: NOW - 100 * DAY, deposits: NOW - 300 * DAY, invest: NOW - 120 * DAY, derivCoin: NOW - 95 * DAY, annualIncome: NOW - 400 * DAY };
  const out = A.staleItems(last, NOW);
  assert.strictEqual(out.length, A.MAX_STALE);
  assert.deepStrictEqual(out.map(x => x.field), ['annualIncome', 'deposits', 'invest']);
});

test('of the files shared at once, five within the size limit are kept and the rest are counted', () => {
  const limitFor = ext => (ext === 'pdf' ? 100 : 10);
  const seven = [1, 2, 3, 4, 5, 6, 7].map(i => ({ name: 'f' + i + '.pdf', size: 5 }));
  const many = A.pickShared(seven, limitFor);
  assert.strictEqual(many.keep.length, A.MAX_SHARED);
  assert.strictEqual(many.dropped, 2);
  assert.strictEqual(seven.length, 7, 'the list handed in is not changed');
  const big = A.pickShared([{ name: 'a.txt', size: 11 }, { name: 'b.TXT', size: 10 }, { name: 'c.pdf', size: 100 }], limitFor);
  assert.deepStrictEqual(big.keep.map(f => f.name), ['b.TXT', 'c.pdf']);
  assert.strictEqual(big.dropped, 1);
  assert.deepStrictEqual(A.pickShared(null, limitFor), { keep: [], dropped: 0 });
});

test('the limits are the ones the design names', () => {
  assert.deepStrictEqual(A.STALE_DAYS, { credit: 90, deposits: 90, invest: 90, derivCoin: 90, annualIncome: 365, coverage: 365, carCover: 365, accidents: 365, chronic2: 365 });
  assert.strictEqual(A.MAX_SHARED, 5);
  assert.strictEqual(A.MAX_STALE, 3);
});

/* ---- the "getting old" card of the weekly summary (ror-week.js) ---- */
const W = require(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-week.js'));
const SCORED = { hasScore: true, ko: false, now: NOW, visitsOn: true, hist: [{ d: '2026-12-08', idx: 100 }], visits: [], alerts: [], list: [], goal: null };

test('the summary ends with one card that names the old values and how long ago they were confirmed', () => {
  const cards = W.buildCards(Object.assign({}, SCORED, { fresh: [{ field: 'credit', days: 120 }, { field: 'deposits', days: 95 }] }));
  const c = cards[cards.length - 1];
  assert.strictEqual(c.fresh, true);
  assert.strictEqual(c.k, 'My records');
  assert.strictEqual(c.t, 'Some of your records are getting old');
  assert.match(c.d, /Your credit score was confirmed 4 months ago/);
  assert.match(c.d, /Your bank balance was confirmed 3 months ago/);
  assert.strictEqual(cards.filter(x => x.fresh).length, 1);
});

test('under two months the age is said in days, and one month is not "1 months"', () => {
  const day = W.buildCards(Object.assign({}, SCORED, { fresh: [{ field: 'credit', days: 59 }] })).pop();
  assert.match(day.d, /confirmed 59 days ago/);
  const year = W.buildCards(Object.assign({}, SCORED, { fresh: [{ field: 'annualIncome', days: 400 }] })).pop();
  assert.match(year.d, /Your yearly income was confirmed 13 months ago/);
});

test('no old values, no card; the examples shown without a score stay as they were', () => {
  assert.ok(!W.buildCards(Object.assign({}, SCORED, { fresh: [] })).some(c => c.fresh));
  assert.ok(!W.buildCards(SCORED).some(c => c.fresh));
  assert.ok(!W.buildCards({ hasScore: false, ko: false, fresh: [{ field: 'credit', days: 120 }] }).some(c => c.fresh));
  assert.ok(!W.buildCards(Object.assign({}, SCORED, { fresh: [{ field: 'tenure', days: 500 }] })).some(c => c.fresh), 'a value with no name is not shown');
});

test('the card fits after the six others', () => {
  const full = W.buildCards(Object.assign({}, SCORED, {
    visits: [{ id: 1, n: 'A', at: NOW - DAY }],
    alerts: [{ at: NOW - DAY, k: 'Air Quality Alert', a: 'Kings, NY', fam: false, t: 'x' }, { at: NOW - DAY, k: 'Air Quality Alert', a: 'Cook, IL', fam: true, t: 'y' }],
    list: [{ title: 'z', added: NOW - DAY, done: false, doneAt: 0 }],
    goal: { repeat: { id: 'r', t: 'x', s: 'y' }, done: false, filled: false, count: 2 },
    fresh: [{ field: 'credit', days: 120 }]
  }));
  assert.strictEqual(full[full.length - 1].fresh, true);
  assert.ok(full.length >= 6);
});

test('the Korean words exist too, because both word sets share the card', () => {
  const c = W.buildCards(Object.assign({}, SCORED, { ko: true, fresh: [{ field: 'credit', days: 120 }] })).pop();
  assert.strictEqual(c.fresh, true);
  assert.match(c.d, /신용점수/);
});
