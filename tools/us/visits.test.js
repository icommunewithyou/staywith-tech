'use strict';
/* Counting visits with nobody in them (2026-12-07): the browser remembers the last day it was counted, the month it was
   first seen and how many days it came this month; the server only adds to day and month totals. Every page opening also
   counts as one visit. A browser that asks not to be tracked keeps nothing and only adds one visit, never a person.
   No ID, cookie or address is kept. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const VISITS = require('../../api/visits.js');
const page = require('../../site/assets/ror-visits.js');
const SITE = path.join(__dirname, '..', '..', 'site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8').replace(/\r\n/g, '\n');

const at = (iso) => () => Date.parse(iso);
function fresh(nowFn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visits-'));
  return { dir, v: VISITS.init(dir, { now: nowFn, tz: 'America/New_York' }) };
}

/* ---- the browser side ---- */
test('a first visit is counted as new for the day and the month, as the first day of the month', () => {
  const r = page.decide(null, '2026-12-07');
  assert.deepStrictEqual(r.ping, { visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1 });
  assert.deepStrictEqual(r.save, { last: '2026-12-07', since: '2026-12', n: 1 });
});

test('another opening on the same day is one more visit, not another day', () => {
  const saved = { last: '2026-12-07', since: '2026-11', n: 3 };
  const r = page.decide(saved, '2026-12-07');
  assert.deepStrictEqual(r.ping, { visit: true, day: false, month: false, fresh: false, since: '2026-11' });
  assert.deepStrictEqual(r.save, saved);
});

test('a later day in the same month counts the day and how many days so far this month', () => {
  const r = page.decide({ last: '2026-12-01', since: '2026-11', n: 3 }, '2026-12-07');
  assert.deepStrictEqual(r.ping, { visit: true, day: true, month: false, fresh: false, since: '2026-11', nth: 4 });
  assert.deepStrictEqual(r.save, { last: '2026-12-07', since: '2026-11', n: 4 });
});

test('a value saved before days were counted is taken as one day so far', () => {
  assert.strictEqual(page.decide({ last: '2026-12-07', since: '2026-12' }, '2026-12-08').ping.nth, 2);
  assert.strictEqual(page.decide({ last: '2026-12-07', since: '2026-12', n: 'many' }, '2026-12-08').ping.nth, 2);
});

test('the first visit of a new month counts for the month and starts the days again', () => {
  const r = page.decide({ last: '2026-11-30', since: '2026-11', n: 12 }, '2026-12-01');
  assert.deepStrictEqual(r.ping, { visit: true, day: true, month: true, fresh: false, since: '2026-11', nth: 1 });
  assert.strictEqual(r.save.n, 1);
});

test('a damaged saved value is treated as a first visit', () => {
  for (const bad of ['x', { last: 5 }, { last: '2026-12-01', since: 'soon' }, []]) {
    assert.strictEqual(page.decide(bad, '2026-12-07').ping.fresh, true, JSON.stringify(bad));
  }
});

test('a browser that asks not to be tracked is noticed', () => {
  assert.strictEqual(page.optedOut({ globalPrivacyControl: true }), true);
  assert.strictEqual(page.optedOut({ doNotTrack: '1' }), true);
  assert.strictEqual(page.optedOut({ doNotTrack: 'unspecified' }), false);
  assert.strictEqual(page.optedOut({}), false);
});

test('the day is read in the site\'s own time zone', () => {
  /* 2026-12-06 16:30 UTC is already 12-07 in Seoul */
  assert.strictEqual(page.dayIn('Asia/Seoul', Date.parse('2026-12-06T16:30:00Z')), '2026-12-07');
  assert.strictEqual(VISITS.dayIn('Asia/Seoul', Date.parse('2026-12-06T16:30:00Z')), '2026-12-07');
});

test('the counter uses New York days, and the privacy policy lists it', () => {
  assert.match(read('assets/ror-visits.js'), /var ZONE = 'America\/New_York';/);
  assert.match(read('privacy.html'), /Visit counts<\/td>/);
});

test('the browser keeps only dates and a day count and sends nothing that names a person', () => {
  const src = read('assets/ror-visits.js');
  assert.match(src, /localStorage/);
  assert.ok(!/cookie|userAgent|screen\.|token|account|navigator\.language/i.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'no identifying reads');
});

test('a browser that asks not to be tracked keeps nothing and sends only "one visit"', () => {
  const src = read('assets/ror-visits.js').replace(/\/\*[\s\S]*?\*\//g, '');
  const body = src.slice(src.indexOf('function run(w)'));
  const branch = body.slice(body.indexOf('if (optedOut('), body.indexOf('var saved'));
  assert.match(branch, /send\(w, \{ visit: true, optout: true \}\)/);
  assert.ok(!/localStorage/.test(branch), 'storage is not touched for such a browser');
});

test('both main pages load the counter, the operator pages do not', () => {
  for (const f of ['index.html']) assert.match(read(f), /<script src="\/assets\/ror-visits\.js\?v=\w+" defer><\/script>/, f);
  for (const f of ['biz-admin.html', 'feed-admin.html', 'ideas-admin.html', 'visits-admin.html']) assert.ok(!/ror-visits\.js/.test(read(f)), f);
});

/* ---- the server side ---- */
test('day and month totals add up, and new people are counted by the month they arrived', () => {
  let t = Date.parse('2026-11-20T15:00:00Z');
  const { v } = fresh(() => t);
  v.note({ visit: true, day: true, month: true, fresh: true, since: '2026-11', nth: 1 }, '1.1.1.1');
  v.note({ visit: true, day: true, month: true, fresh: true, since: '2026-11', nth: 1 }, '1.1.1.2');
  t = Date.parse('2026-12-02T15:00:00Z');
  v.note({ visit: true, day: true, month: true, fresh: false, since: '2026-11', nth: 1 }, '1.1.1.1');
  v.note({ visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1, app: true }, '1.1.1.3');
  t = Date.parse('2026-12-03T15:00:00Z');
  v.note({ visit: true, day: true, month: false, fresh: false, since: '2026-11', nth: 2 }, '1.1.1.1');
  const r = v.report();
  const nov = r.months.find(m => m.month === '2026-11'), dec = r.months.find(m => m.month === '2026-12');
  assert.strictEqual(nov.active, 2);
  assert.strictEqual(nov.fresh, 2);
  assert.strictEqual(nov.cohort, 2);
  assert.strictEqual(nov.returnedNextMonth, 1);
  assert.strictEqual(nov.retention, 0.5);
  assert.strictEqual(nov.complete, true);
  assert.strictEqual(dec.active, 2);
  assert.strictEqual(dec.app, 1);
  assert.strictEqual(dec.returnedNextMonth, null, 'January has not come yet');
  assert.strictEqual(dec.complete, false);
  /* December so far: 2 + 1 visits over the 1st to the 3rd; November, the first month counted, starts on the 20th */
  assert.strictEqual(dec.avgDaily, 1);
  assert.strictEqual(dec.stickiness, 0.5);
  assert.strictEqual(nov.avgDaily, 0.18);
  assert.deepStrictEqual(r.days.map(d => [d.day, d.active]), [['2026-12-03', 1], ['2026-12-02', 2], ['2026-11-20', 2]]);
});

test('every opening is a visit; days per person and how many came on how many days', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  const day = (nth) => ({ visit: true, day: true, month: nth === 1, fresh: false, since: '2026-11', nth });
  const again = { visit: true, day: false, month: false, fresh: false, since: '2026-11' };
  /* one person on 5 days, opening 3 times on each; another on 1 day, opening once; a third on 2 days */
  for (let n = 1; n <= 5; n++) { v.note(day(n), '1.1.1.1'); v.note(again, '1.1.1.1'); v.note(again, '1.1.1.1'); }
  v.note(day(1), '1.1.1.2');
  v.note(day(1), '1.1.1.3'); v.note(day(2), '1.1.1.3');
  const m = v.report().months[0];
  assert.strictEqual(m.active, 3);
  assert.strictEqual(m.visitDays, 8);
  assert.strictEqual(m.visits, 18);
  assert.strictEqual(m.daysPerVisitor, 2.67);
  assert.strictEqual(m.visitsPerVisitor, 6);
  assert.deepStrictEqual(m.daysSpread.map(b => [b.from, b.to, b.n]), [[1, 1, 1], [2, 3, 1], [4, 7, 1], [8, 14, 0], [15, 31, 0]]);
  assert.strictEqual(v.report().days[0].visits, 18);
});

test('a visit from a browser that asks not to be tracked is counted as a visit, never as a person', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  assert.deepStrictEqual(v.note({ visit: true, optout: true }, '1.1.1.1'), { ok: true, counted: true, optout: true });
  /* the signal in the request itself is enough, even if the page sent the usual message */
  assert.strictEqual(v.note({ visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1 }, '1.1.1.2', { optout: true }).optout, true);
  const r = v.report(), m = r.months[0];
  assert.strictEqual(m.optout, 2);
  assert.strictEqual(m.active, 0);
  assert.strictEqual(m.visits, 0);
  assert.strictEqual(r.days[0].optout, 2);
});

test('a ping that is not a visit is refused, strange values are not believed', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  assert.strictEqual(v.note(null, '1.1.1.1').error, 'body');
  assert.strictEqual(v.note({ visit: 'yes' }, '1.1.1.1').error, 'body');
  v.note({ visit: true, day: true, month: true, since: '2099-01', nth: 1 }, '1.1.1.1');
  v.note({ visit: true, day: true, month: true, since: '<b>', nth: 99 }, '1.1.1.2');
  v.note({ visit: true, day: true, month: true, since: '2026-12', nth: '__proto__' }, '1.1.1.3');
  const m = v.report().months[0];
  assert.deepStrictEqual(m.since, { unknown: 2, '2026-12': 1 });
  assert.deepStrictEqual(Object.keys(m.nth), ['1']);
});

test('a page from before visits were counted still counts as a day', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  v.note({ day: true, month: true, fresh: true, since: '2026-12' }, '1.1.1.1');
  const m = v.report().months[0];
  assert.strictEqual(m.active, 1);
  assert.strictEqual(m.visits, 1);
  assert.strictEqual(m.nth['1'], 1);
});

test('totals saved before days and visits were counted are carried over', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visits-'));
  fs.writeFileSync(path.join(dir, 'visits.json'), JSON.stringify({
    days: { '2026-12-07': { active: 2, fresh: 2, app: 0 } },
    months: { '2026-12': { active: 2, fresh: 2, app: 0, since: { '2026-12': 2 } } } }));
  const m = VISITS.init(dir, { now: at('2026-12-07T15:00:00Z'), tz: 'America/New_York' }).report().months[0];
  assert.strictEqual(m.visitDays, 2);
  assert.strictEqual(m.visits, 2);
  assert.strictEqual(m.optout, 0);
  assert.deepStrictEqual(m.daysSpread[0], { from: 1, to: 1, n: 2 });
});

test('one address cannot fill the totals', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  let counted = 0;
  for (let i = 0; i < VISITS.PER_ADDRESS_PER_DAY + 20; i++) if (v.note({ visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1 }, '203.0.113.9').counted) counted++;
  assert.strictEqual(counted, VISITS.PER_ADDRESS_PER_DAY);
  assert.strictEqual(v.report().months[0].active, VISITS.PER_ADDRESS_PER_DAY);
  let visits = 0;
  for (let i = 0; i < VISITS.VISITS_PER_ADDRESS_PER_DAY + 20; i++) if (v.note({ visit: true, optout: true }, '203.0.113.10').counted) visits++;
  assert.strictEqual(visits, VISITS.VISITS_PER_ADDRESS_PER_DAY);
});

test('a flood of new addresses does not lift the cap of an address already full', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  const ping = { visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1 };
  for (let i = 0; i < VISITS.PER_ADDRESS_PER_DAY; i++) v.note(ping, '203.0.113.9');
  for (let i = 0; i < 6000; i++) v.note(ping, '10.' + (i >> 8) + '.' + (i & 255) + '.1');
  assert.strictEqual(v.note(ping, '203.0.113.9').counted, false);
});

test('what is saved holds totals only, and old days are let go', () => {
  let t = Date.parse('2025-10-01T15:00:00Z');
  const { dir, v } = fresh(() => t);
  v.note({ visit: true, day: true, month: true, fresh: true, since: '2025-10', nth: 1 }, '198.51.100.7');
  t = Date.parse('2026-12-07T15:00:00Z');
  v.note({ visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1 }, '198.51.100.7');
  v.flush();
  const text = fs.readFileSync(path.join(dir, 'visits.json'), 'utf8');
  assert.ok(!text.includes('198.51.100'), 'no address on disk');
  const saved = JSON.parse(text);
  assert.deepStrictEqual(Object.keys(saved.days), ['2026-12-07'], 'a day older than the keeping time is gone');
  assert.ok(saved.months['2025-10'], 'month totals stay');
  const again = VISITS.init(dir, { now: () => t, tz: 'America/New_York' });
  assert.strictEqual(again.report().months.length, 2, 'totals survive a restart');
});

test('the privacy policy says the group label and the group counts hold no Korean province', () => {
  const page = read('privacy.html');
  const row = (name) => (page.match(new RegExp('<tr><td>' + name + '</td>.*?</tr>')) || [''])[0];
  assert.match(row('Characteristics in broad bands'), /A group label: country, state, 10-year age band and job group, and your county only if you also tick the separate box/, 'the group label kept with the index record');
  assert.match(row('Inferences'), /\(country, age band, score/, 'the group counts of saved scores');
  assert.ok(!/province/.test(row('Characteristics in broad bands') + row('Inferences')));
});
