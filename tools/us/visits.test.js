'use strict';
/* Counting visits with nobody in them (2026-12-07): the browser remembers the last day it was counted and the month it
   was first seen; the server only adds to day and month totals. No ID, cookie or address is kept. */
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
test('a first visit is counted as new for the day and the month', () => {
  const r = page.decide(null, '2026-12-07');
  assert.deepStrictEqual(r.ping, { day: true, month: true, fresh: true, since: '2026-12' });
  assert.deepStrictEqual(r.save, { last: '2026-12-07', since: '2026-12' });
});

test('a second visit on the same day sends nothing', () => {
  assert.strictEqual(page.decide({ last: '2026-12-07', since: '2026-11' }, '2026-12-07').ping, null);
});

test('a later day in the same month counts for the day only, and keeps the first month', () => {
  const r = page.decide({ last: '2026-12-01', since: '2026-11' }, '2026-12-07');
  assert.deepStrictEqual(r.ping, { day: true, month: false, fresh: false, since: '2026-11' });
  assert.deepStrictEqual(r.save, { last: '2026-12-07', since: '2026-11' });
});

test('the first visit of a new month counts for the month too', () => {
  const r = page.decide({ last: '2026-11-30', since: '2026-11' }, '2026-12-01');
  assert.deepStrictEqual(r.ping, { day: true, month: true, fresh: false, since: '2026-11' });
});

test('a damaged saved value is treated as a first visit', () => {
  for (const bad of ['x', { last: 5 }, { last: '2026-12-01', since: 'soon' }, []]) {
    assert.strictEqual(page.decide(bad, '2026-12-07').ping.fresh, true, JSON.stringify(bad));
  }
});

test('the day is read in the site\'s own time zone', () => {
  /* 2026-12-06 16:30 UTC is already 12-07 in Seoul */
  assert.strictEqual(page.dayIn('Asia/Seoul', Date.parse('2026-12-06T16:30:00Z')), '2026-12-07');
  assert.strictEqual(VISITS.dayIn('Asia/Seoul', Date.parse('2026-12-06T16:30:00Z')), '2026-12-07');
});

test('the browser keeps only two dates and sends nothing that names a person', () => {
  const src = read('assets/ror-visits.js');
  assert.match(src, /localStorage/);
  assert.ok(!/cookie|userAgent|screen\.|token|account|navigator\.language/i.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'no identifying reads');
});

test('a browser that asks not to be tracked is not counted', () => {
  assert.match(read('assets/ror-visits.js'), /globalPrivacyControl === true \|\| nav\.doNotTrack === '1'\) return;/);
});

test('a flood of new addresses does not lift the cap of an address already full', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  const ping = { day: true, month: true, fresh: true, since: '2026-12' };
  for (let i = 0; i < VISITS.PER_ADDRESS_PER_DAY; i++) v.note(ping, '203.0.113.9');
  for (let i = 0; i < 6000; i++) v.note(ping, '10.' + (i >> 8) + '.' + (i & 255) + '.1');
  assert.strictEqual(v.note(ping, '203.0.113.9').counted, false);
});

test('the counter uses New York days, and the privacy policy lists it', () => {
  assert.match(read('assets/ror-visits.js'), /var ZONE = 'America\/New_York';/);
  assert.match(read('privacy.html'), /Visit counts<\/td>/);
});

test('both main pages load the counter, the operator pages do not', () => {
  for (const f of ['index.html']) assert.match(read(f), /<script src="\/assets\/ror-visits\.js\?v=\w+" defer><\/script>/, f);
  for (const f of ['biz-admin.html', 'feed-admin.html', 'ideas-admin.html', 'visits-admin.html']) assert.ok(!/ror-visits\.js/.test(read(f)), f);
});

/* ---- the server side ---- */
test('day and month totals add up, and new people are counted by the month they arrived', () => {
  let t = Date.parse('2026-11-20T15:00:00Z');
  const { v } = fresh(() => t);
  v.note({ day: true, month: true, fresh: true, since: '2026-11' }, '1.1.1.1');
  v.note({ day: true, month: true, fresh: true, since: '2026-11' }, '1.1.1.2');
  t = Date.parse('2026-12-02T15:00:00Z');
  v.note({ day: true, month: true, fresh: false, since: '2026-11' }, '1.1.1.1');
  v.note({ day: true, month: true, fresh: true, since: '2026-12', app: true }, '1.1.1.3');
  t = Date.parse('2026-12-03T15:00:00Z');
  v.note({ day: true, month: false, fresh: false, since: '2026-11' }, '1.1.1.1');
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

test('a ping that is not a visit is refused, a strange first month is counted as unknown', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  assert.strictEqual(v.note(null, '1.1.1.1').error, 'body');
  assert.strictEqual(v.note({ day: 'yes' }, '1.1.1.1').error, 'body');
  v.note({ day: true, month: true, since: '2099-01' }, '1.1.1.1');
  v.note({ day: true, month: true, since: '<b>' }, '1.1.1.2');
  assert.deepStrictEqual(v.report().months[0].since, { unknown: 2 });
});

test('one address cannot fill the totals', () => {
  const { v } = fresh(at('2026-12-07T15:00:00Z'));
  let counted = 0;
  for (let i = 0; i < VISITS.PER_ADDRESS_PER_DAY + 20; i++) if (v.note({ day: true, month: true, fresh: true, since: '2026-12' }, '203.0.113.9').counted) counted++;
  assert.strictEqual(counted, VISITS.PER_ADDRESS_PER_DAY);
  assert.strictEqual(v.report().months[0].active, VISITS.PER_ADDRESS_PER_DAY);
});

test('what is saved holds totals only, and old days are let go', () => {
  let t = Date.parse('2025-10-01T15:00:00Z');
  const { dir, v } = fresh(() => t);
  v.note({ day: true, month: true, fresh: true, since: '2025-10' }, '198.51.100.7');
  t = Date.parse('2026-12-07T15:00:00Z');
  v.note({ day: true, month: true, fresh: true, since: '2026-12' }, '198.51.100.7');
  v.flush();
  const text = fs.readFileSync(path.join(dir, 'visits.json'), 'utf8');
  assert.ok(!text.includes('198.51.100'), 'no address on disk');
  const saved = JSON.parse(text);
  assert.deepStrictEqual(Object.keys(saved.days), ['2026-12-07'], 'a day older than the keeping time is gone');
  assert.ok(saved.months['2025-10'], 'month totals stay');
  const again = VISITS.init(dir, { now: () => t, tz: 'America/New_York' });
  assert.strictEqual(again.report().months.length, 2, 'totals survive a restart');
});
