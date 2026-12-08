'use strict';
/* The weekly summary's server memory (api/week.js) on this site: New York time, English push copy */
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const week = require('../../api/week.js');

const DAY = 86400000;
const NY = 'America/New_York';
const dirs = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const at = (iso) => Date.parse(iso);
function setup(opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'week-'));
  dirs.push(dir);
  const clock = { t: at('2026-12-09T10:00:00-05:00') };
  const open = (o) => week.init(dir, Object.assign({ now: () => clock.t, tz: NY, versions: { engine: '3.1.0' } }, o || opts));
  return { dir, clock, open, w: open() };
}
const entry = (over) => Object.assign({ k: 'Air Quality Alert', a: 'Kings, NY', fam: false, t: 'Air Quality Alert · Kings, NY' }, over);

test('record keeps 14 days and 40 entries', () => {
  const { w, clock } = setup();
  const start = clock.t;
  clock.t = start - 20 * DAY; w.record('a', entry({ a: 'old' }));
  clock.t = start - 10 * DAY; w.record('a', entry({ a: 'mid' }));
  clock.t = start;
  w.record('a', entry({ a: 'new' }));
  assert.deepStrictEqual(w.recent('a', 30).map(e => e.a), ['new', 'mid']);
  for (let i = 0; i < 50; i++) { clock.t = start + i; w.record('b', entry({ a: 'p' + i })); }
  const all = w.recent('b', 30);
  assert.strictEqual(all.length, 40);
  assert.strictEqual(all[0].a, 'p49');
  assert.strictEqual(all[39].a, 'p10');
});

test('recent returns 7 days newest first, as copies', () => {
  const { w, clock } = setup();
  const start = clock.t;
  clock.t = start - 8 * DAY; w.record('a', entry({ a: 'eight' }));
  clock.t = start - 3 * DAY; w.record('a', entry({ a: 'three' }));
  clock.t = start - 1 * DAY; w.record('a', entry({ a: 'one', fam: true }));
  clock.t = start;
  const got = w.recent('a');
  assert.deepStrictEqual(got.map(e => e.a), ['one', 'three']);
  assert.deepStrictEqual(Object.keys(got[0]).sort(), ['a', 'at', 'fam', 'k', 't']);
  got[0].a = 'changed';
  assert.strictEqual(w.recent('a')[0].a, 'one');
});

test('unknown id gives []', () => {
  assert.deepStrictEqual(setup().w.recent('nobody'), []);
});

test('isoWeek follows the New York time zone', () => {
  const sundayNight = at('2026-12-06T23:30:00-05:00');   /* still Sunday in New York, already Monday in Seoul */
  assert.strictEqual(week.isoWeek(sundayNight, NY), '2026-W49');
  assert.strictEqual(week.isoWeek(sundayNight, 'Asia/Seoul'), '2026-W50');
  assert.strictEqual(week.isoWeek(at('2026-12-07T00:30:00-05:00'), NY), '2026-W50');
  assert.strictEqual(week.isoWeek(at('2027-01-01T12:00:00-05:00'), NY), '2026-W53');
  assert.strictEqual(setup().w.isoWeek(sundayNight, NY), '2026-W49');
});

test('due is true from 08:00 to 21:00 New York time and false outside', () => {
  const { w } = setup();
  assert.strictEqual(w.due(at('2026-12-06T23:00:00-05:00')), false);
  assert.strictEqual(w.due(at('2026-12-07T07:59:00-05:00')), false);
  assert.strictEqual(w.due(at('2026-12-07T08:00:00-05:00')), true);
  assert.strictEqual(w.due(at('2026-12-08T10:00:00-05:00')), true);
  assert.strictEqual(w.due(at('2026-12-07T21:30:00-05:00')), false);
});

test('DST: the Monday after clocks go back (Nov 1, 2026) is a new week from local midnight, due from local 08:00', () => {
  const { w, clock } = setup();
  /* 2026-11-01 02:00 EDT -> 01:00 EST: Sunday 23:30 EST is still last week, Monday 00:30 EST is this week */
  assert.strictEqual(week.isoWeek(at('2026-11-01T23:30:00-05:00'), NY), '2026-W44');
  assert.strictEqual(week.isoWeek(at('2026-11-02T00:30:00-05:00'), NY), '2026-W45');
  assert.strictEqual(w.due(at('2026-11-02T07:59:00-05:00')), false);
  assert.strictEqual(w.due(at('2026-11-02T08:00:00-05:00')), true);
  clock.t = at('2026-10-28T12:00:00-04:00'); w.record('a', entry({ a: 'wed-edt' }));     /* last week, before the change */
  clock.t = at('2026-11-01T23:30:00-05:00'); w.record('a', entry({ a: 'sun-est' }));     /* last week, after the change */
  clock.t = at('2026-11-02T00:30:00-05:00'); w.record('a', entry({ a: 'mon-est' }));     /* this week */
  clock.t = at('2026-11-02T08:30:00-05:00');
  assert.deepStrictEqual(w.plan([{ id: 'a', lang: 'en', topics: { week: true } }]), [{ id: 'a', lang: 'en', n: 2, f: 0, changed: false }]);
  /* and the spring change: Monday 2027-03-15 after 2027-03-14 02:00 EST -> 03:00 EDT */
  assert.strictEqual(w.due(at('2027-03-15T07:59:00-04:00')), false);
  assert.strictEqual(w.due(at('2027-03-15T08:00:00-04:00')), true);
});

test('plan skips subs without the week topic and weeks with nothing', () => {
  const { w, clock } = setup();
  clock.t = at('2026-12-02T10:00:00-05:00');                 /* last week: W49 */
  w.record('a', entry()); w.record('a', entry({ fam: true })); w.record('a', entry({ fam: true }));
  w.record('b', entry()); w.record('empty', entry());
  clock.t = at('2026-11-25T10:00:00-05:00'); w.record('quiet', entry());   /* two weeks back */
  clock.t = at('2026-12-09T10:00:00-05:00');
  const out = w.plan([
    { id: 'a', lang: 'en', topics: { week: true } },
    { id: 'b', lang: 'en', topics: { week: false } },
    { id: 'c', lang: 'en', topics: {} },
    { id: 'quiet', lang: 'en', topics: { week: true } },
    { id: 'none', lang: 'en', topics: { week: true } },
  ]);
  assert.deepStrictEqual(out, [{ id: 'a', lang: 'en', n: 1, f: 2, changed: false }]);
});

test('plan ignores this week and counts only last ISO week', () => {
  const { w, clock } = setup();
  clock.t = at('2026-12-08T09:00:00-05:00'); w.record('a', entry());     /* this week */
  clock.t = at('2026-12-09T10:00:00-05:00');
  assert.deepStrictEqual(w.plan([{ id: 'a', lang: 'en', topics: { week: true } }]), []);
});

test('plan includes changed when the version changed last week', () => {
  const { clock, open } = setup();
  clock.t = at('2026-12-01T10:00:00-05:00'); open().flush();   /* first run: saved, no change */
  clock.t = at('2026-12-02T10:00:00-05:00');
  const w2 = open({ tz: NY, now: () => clock.t, versions: { engine: '3.2.0' } });
  clock.t = at('2026-12-09T10:00:00-05:00');
  assert.deepStrictEqual(w2.plan([{ id: 'x', lang: 'en', topics: { week: true } }]), [{ id: 'x', lang: 'en', n: 0, f: 0, changed: true }]);
  clock.t = at('2026-12-16T10:00:00-05:00');                               /* the change is now two weeks old */
  assert.deepStrictEqual(w2.plan([{ id: 'x', lang: 'en', topics: { week: true } }]), []);
});

test('markSent stops a second plan the same week, also after a reload', () => {
  const { w, clock, open } = setup();
  clock.t = at('2026-12-02T10:00:00-05:00'); w.record('a', entry());
  clock.t = at('2026-12-09T10:00:00-05:00');
  const subs = [{ id: 'a', lang: 'en', topics: { week: true } }];
  assert.strictEqual(w.plan(subs).length, 1);
  w.markSent('a');
  assert.deepStrictEqual(w.plan(subs), []);
  w.flush();
  const again = open();
  assert.deepStrictEqual(again.plan(subs), []);
  assert.strictEqual(again.recent('a', 30).length, 1);
  clock.t = at('2026-12-16T10:00:00-05:00');                               /* next week the list is last week's */
  assert.deepStrictEqual(again.plan(subs), []);
});

test('markSent for an id with no records still remembers the week', () => {
  const { w, clock, open } = setup();
  w.flush();                                                               /* the first versions are on disk */
  clock.t = at('2026-12-02T10:00:00-05:00');
  const vChanged = open({ tz: NY, now: () => clock.t, versions: { engine: '9' } });
  clock.t = at('2026-12-09T10:00:00-05:00');
  const subs = [{ id: 'z', lang: 'en', topics: { week: true } }];
  assert.strictEqual(vChanged.plan(subs).length, 1);
  vChanged.markSent('z'); vChanged.flush();
  assert.deepStrictEqual(open({ tz: NY, now: () => clock.t, versions: { engine: '9' } }).plan(subs), []);
});

test('prune drops ids not in the set and drop removes one', () => {
  const { w, open } = setup();
  for (const id of ['a', 'b', 'c']) w.record(id, entry());
  w.prune(new Set(['a', 'b']));
  assert.strictEqual(w.recent('c').length, 0);
  assert.strictEqual(w.recent('a').length, 1);
  w.drop('a');
  assert.strictEqual(w.recent('a').length, 0);
  w.flush();
  const again = open();
  assert.strictEqual(again.recent('a').length, 0);
  assert.strictEqual(again.recent('b').length, 1);
});

test('a version change on start is remembered', () => {
  const { dir, clock } = setup({ versions: { engine: '3.1.0' } });
  const first = week.init(dir, { now: () => clock.t, tz: NY, versions: { engine: '3.1.0' } });
  assert.ok(!first.changedAt);
  first.flush();
  clock.t += 1000;
  const second = week.init(dir, { now: () => clock.t, tz: NY, versions: { engine: '3.2.0' } });
  assert.strictEqual(second.changedAt, clock.t);
  second.flush();
  clock.t += 1000;
  const third = week.init(dir, { now: () => clock.t, tz: NY, versions: { engine: '3.2.0' } });
  assert.strictEqual(third.changedAt, clock.t - 1000);
});

test('message gives the exact English copy: "Last week", /#week, tag and topic week', () => {
  assert.deepStrictEqual(week.message({ n: 2, f: 1, changed: true }, 'en'),
    { t: 'Last week', b: '2 alerts near you · 1 family alert · The calculation was updated', u: '/#week', tag: 'week', topic: 'week' });
  assert.strictEqual(week.message({ n: 0, f: 0, changed: true }, 'en').b, 'The calculation was updated');
  assert.strictEqual(week.message({ n: 0, f: 3, changed: false }, 'en').b, '3 family alerts');
  assert.strictEqual(week.message({ n: 0, f: 0, changed: true }, 'fr').u, '/#week');
});

test('message uses the singular for one alert in English', () => {
  assert.strictEqual(week.message({ n: 1, f: 1, changed: false }, 'en').b, '1 alert near you · 1 family alert');
  assert.strictEqual(week.message({ n: 2, f: 3, changed: false }, 'en').b, '2 alerts near you · 3 family alerts');
});

/* ---- final fix wave ---- */
const WK = (iso) => at(iso + '-05:00');
const WSUBS = [{ id: 'a', lang: 'en', topics: { week: true } }, { id: 'b', lang: 'en', topics: { week: true } }];
function planned() {
  const s = setup();
  s.clock.t = WK('2026-12-02T10:00:00'); s.w.record('a', entry()); s.w.record('b', entry());
  s.clock.t = WK('2026-12-07T12:00:00');
  return s;
}

test('due is true only on Monday and Tuesday', () => {
  const { w } = setup();
  assert.strictEqual(w.due(WK('2026-12-07T10:00:00')), true);
  assert.strictEqual(w.due(WK('2026-12-08T10:00:00')), true);
  for (const d of ['06', '09', '10', '11', '12']) assert.strictEqual(w.due(WK('2026-12-' + d + 'T10:00:00')), false, d);
});

test('firstHour moves the start of the send window and defaults to 8', () => {
  const { open } = setup();
  const late = open({ tz: NY, now: () => 0, versions: { engine: '3.1.0' }, firstHour: 11 });
  assert.strictEqual(late.due(WK('2026-12-07T10:59:00')), false);
  assert.strictEqual(late.due(WK('2026-12-07T11:00:00')), true);
  assert.strictEqual(late.due(WK('2026-12-07T20:59:00')), true);
  assert.strictEqual(late.due(WK('2026-12-07T21:00:00')), false);
  assert.strictEqual(open({ tz: NY, now: () => 0, versions: { engine: '3.1.0' } }).due(WK('2026-12-07T08:00:00')), true);
});

test('a subscription is skipped after 3 tries in the ISO week and tried again the next week', () => {
  const { w, clock } = planned();
  for (let i = 0; i < 2; i++) { w.markTry('a'); assert.strictEqual(w.plan(WSUBS).length, 2); }
  w.markTry('a');
  assert.deepStrictEqual(w.plan(WSUBS).map(x => x.id), ['b']);
  clock.t = WK('2026-12-14T12:00:00');                      /* a new ISO week: last week is the one with no record, nothing to send */
  assert.deepStrictEqual(w.plan(WSUBS), []);
  clock.t = WK('2026-12-09T12:00:00'); w.record('a', entry()); w.record('b', entry());
  clock.t = WK('2026-12-14T12:00:00');
  assert.deepStrictEqual(w.plan(WSUBS).map(x => x.id), ['a', 'b']);   /* the count restarted with the new week */
});

test('the try count survives a reload', () => {
  const { w, open } = planned();
  w.markTry('a'); w.markTry('a'); w.markTry('a'); w.flush();
  assert.deepStrictEqual(open().plan(WSUBS).map(x => x.id), ['b']);
});

test('run sends once, counts a timeout as sent, and retries a failure at most 3 times', async () => {
  const { w } = planned();
  const seen = [];
  const results = { a: 'timeout', b: 'failed' };
  const deliver = async (id, msg) => { seen.push(id); assert.strictEqual(msg.topic, 'week'); return results[id]; };
  assert.deepStrictEqual(await w.run(WSUBS, deliver), { sent: 1, failed: 1 });
  assert.deepStrictEqual(await w.run(WSUBS, deliver), { sent: 0, failed: 1 });
  assert.deepStrictEqual(await w.run(WSUBS, deliver), { sent: 0, failed: 1 });
  assert.deepStrictEqual(await w.run(WSUBS, deliver), { sent: 0, failed: 0 });
  assert.deepStrictEqual(seen, ['a', 'b', 'b', 'b']);
});

test('a delivery that throws does not stop the rest of the run', async () => {
  const { w } = planned();
  const seen = [];
  const out = await w.run(WSUBS, async (id) => { seen.push(id); if (id === 'a') throw new Error('boom'); return 'sent'; });
  assert.deepStrictEqual(out, { sent: 1, failed: 1 });
  assert.deepStrictEqual(seen, ['a', 'b']);
});

test('a second run while one is going returns at once, and the flag is cleared afterwards', async () => {
  const { w } = planned();
  let release; const gate = new Promise(r => { release = r; });
  let calls = 0;
  const first = w.run(WSUBS, async () => { calls++; await gate; return 'sent'; });
  assert.strictEqual(await w.run(WSUBS, async () => { calls++; return 'sent'; }), null);
  release();
  assert.deepStrictEqual(await first, { sent: 2, failed: 0 });
  assert.strictEqual(calls, 2);
  assert.deepStrictEqual(await w.run(WSUBS, async () => 'sent'), { sent: 0, failed: 0 });
});

test('a model-only version change does not set changedAt, and an old file with a model field is not a change', () => {
  const { dir, clock } = setup();
  fs.writeFileSync(path.join(dir, 'week.json'), JSON.stringify({ subs: {}, ver: { engine: '3.1.0', model: 'old-hash' } }));
  const w = week.init(dir, { now: () => clock.t, tz: NY, versions: { engine: '3.1.0' } });
  assert.strictEqual(w.changedAt, null);
  const w2 = week.init(dir, { now: () => clock.t, tz: NY, versions: { engine: '3.2.0' } });
  assert.strictEqual(w2.changedAt, clock.t);
});
