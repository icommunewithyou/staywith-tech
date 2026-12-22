/* Mind & relationships, reminders (ror-mind-remind.js): which exports are due, and the calendar file.
   Pure logic; no page needed. Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../../site/assets/ror-mind-remind.js');

const DAY = 86400000;
const TODAY = new Date(2026, 11, 21, 12, 0, 0).getTime();   /* local noon */
const ago = (n) => TODAY - n * DAY;
const all = { sources: { whatsapp: true, instagram: true, facebook: true, snapchat: true, x: true, youtube: true, tiktok: true, blog: true, screentime: true } };
const only = (...s) => ({ sources: s.reduce((o, k) => { o[k] = true; return o; }, {}) });
const srcs = (l) => l.map((x) => x.src);

test('a 30-day source is quiet on day 30 and due on day 31', () => {
  assert.deepEqual(R.due({ whatsapp: ago(30) }, only('whatsapp'), TODAY), []);
  assert.deepEqual(R.due({ whatsapp: ago(31) }, only('whatsapp'), TODAY), [{ src: 'whatsapp', days: 31 }]);
});

test('cadences: youtube 60 days, screentime 7 days, the rest 30', () => {
  assert.deepEqual(R.due({ youtube: ago(60) }, only('youtube'), TODAY), []);
  assert.deepEqual(R.due({ youtube: ago(61) }, only('youtube'), TODAY), [{ src: 'youtube', days: 61 }]);
  assert.deepEqual(R.due({ screentime: ago(7) }, only('screentime'), TODAY), []);
  assert.deepEqual(R.due({ screentime: ago(8) }, only('screentime'), TODAY), [{ src: 'screentime', days: 8 }]);
  ['instagram', 'facebook', 'snapchat', 'x', 'tiktok', 'blog'].forEach((s) => {
    assert.deepEqual(R.due({ [s]: ago(30) }, only(s), TODAY), [], s);
    assert.deepEqual(srcs(R.due({ [s]: ago(31) }, only(s), TODAY)), [s], s);
  });
});

test('a source switched on but never imported is due at once, with days null', () => {
  assert.deepEqual(R.due({}, only('whatsapp'), TODAY), [{ src: 'whatsapp', days: null }]);
  assert.deepEqual(R.due(null, only('whatsapp'), TODAY), [{ src: 'whatsapp', days: null }]);
  assert.deepEqual(R.due({ whatsapp: 'x' }, only('whatsapp'), TODAY), [{ src: 'whatsapp', days: null }]);
});

test('sources that are off, or switched off with false, never show', () => {
  assert.deepEqual(R.due({}, { sources: { whatsapp: false } }, TODAY), []);
  assert.deepEqual(R.due({}, null, TODAY), []);
  assert.deepEqual(R.due({}, {}, TODAY), []);
  assert.deepEqual(srcs(R.due({}, only('blog', 'x', 'whatsapp'), TODAY)), ['whatsapp', 'x', 'blog'], 'listed in the page order');
});

test('an import dated in the future (clock moved) counts as today', () => {
  assert.deepEqual(R.due({ whatsapp: TODAY + 5 * DAY }, only('whatsapp'), TODAY), []);
});

test('youtube renewal shows from day 351 after the Takeout schedule was set up', () => {
  const c = only('youtube'), last = { youtube: ago(1) };
  assert.deepEqual(R.due(last, c, TODAY, { takeout: ago(350) }), []);
  assert.deepEqual(R.due(last, c, TODAY, { takeout: ago(351) }), [{ src: 'youtube', renew: true, days: 351 }]);
  assert.deepEqual(R.due(last, c, TODAY, { takeout: ago(400) }), [{ src: 'youtube', renew: true, days: 400 }]);
});

test('youtube renewal comes after its import reminder, and is absent when youtube is off or no schedule was recorded', () => {
  const l = R.due({ youtube: ago(90) }, only('youtube'), TODAY, { takeout: ago(360) });
  assert.deepEqual(l, [{ src: 'youtube', days: 90 }, { src: 'youtube', renew: true, days: 360 }]);
  assert.deepEqual(R.due({}, only('whatsapp'), TODAY, { takeout: ago(360) }), [{ src: 'whatsapp', days: null }]);
  assert.deepEqual(R.due({ youtube: ago(1) }, only('youtube'), TODAY, {}), []);
  assert.deepEqual(R.due({ youtube: ago(1) }, only('youtube'), TODAY, { takeout: 'nope' }), []);
});

test('the web skips screentime when the app collects it', () => {
  assert.deepEqual(R.due({}, only('screentime'), TODAY, { native: true }), []);
  assert.deepEqual(R.due({}, only('screentime'), TODAY, { native: false }), [{ src: 'screentime', days: null }]);
});

test('today may be a Date', () => {
  assert.deepEqual(R.due({ whatsapp: ago(31) }, only('whatsapp'), new Date(TODAY)), [{ src: 'whatsapp', days: 31 }]);
});

/* ---------------------------------------------------------------- the calendar file */
const events = (s) => s.split('\r\n').join('\n').split('BEGIN:VEVENT\n').slice(1);

test('the calendar file is RFC 5545 with CRLF line ends only', () => {
  const s = R.ics(all, TODAY);
  assert.ok(s.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(s.endsWith('END:VCALENDAR\r\n'));
  assert.ok(/VERSION:2\.0\r\n/.test(s) && /PRODID:[^\r\n]+\r\n/.test(s));
  assert.ok(!/[^\r]\n/.test(s) && !/\r[^\n]/.test(s), 'every line ends in CRLF');
});

test('one event per consented source with its own RRULE interval', () => {
  const s = R.ics(all, TODAY), ev = events(s);
  assert.equal(ev.length, 9);
  const want = { whatsapp: 30, instagram: 30, facebook: 30, snapchat: 30, x: 30, tiktok: 30, blog: 30, youtube: 60, screentime: 7 };
  Object.keys(want).forEach((k) => {
    const e = ev.filter((x) => x.includes('UID:ror-mind-' + k + '@staywith.tech'));
    assert.equal(e.length, 1, k);
    assert.ok(e[0].includes('RRULE:FREQ=DAILY;INTERVAL=' + want[k] + '\n'), k);
  });
  assert.equal((s.match(/BEGIN:VEVENT/g) || []).length, (s.match(/END:VEVENT/g) || []).length);
  assert.deepEqual(events(R.ics(only('whatsapp', 'youtube'), TODAY)).length, 2);
});

test('events start at 09:00 floating local time, cadence days from today', () => {
  const ev = events(R.ics(only('whatsapp', 'screentime'), TODAY));
  assert.ok(ev[0].includes('DTSTART:20270120T090000\n'), 'Dec 21 + 30 days');
  assert.ok(ev[1].includes('DTSTART:20261228T090000\n'), 'Dec 21 + 7 days');
  assert.ok(!/DTSTART[^\n]*Z/.test(ev[0]), 'floating, no Z and no TZID');
  assert.ok(ev[0].includes('DTEND:20270120T091500\n'));
});

test('summary is plain English, description points to the site, uid is stable between runs', () => {
  const a = R.ics(only('whatsapp'), TODAY), b = R.ics(only('whatsapp'), TODAY + 3 * DAY);
  const uid = (s) => s.match(/UID:[^\r]+/)[0];
  assert.equal(uid(a), uid(b));
  assert.ok(a.includes('SUMMARY:Export your WhatsApp chats'));
  assert.ok(a.replace(/\r\n /g, '').includes('DESCRIPTION:Put the exported file in your rorlabs/sns folder. https://staywith.tech/'));
  assert.ok(R.ics(only('youtube'), TODAY).includes('SUMMARY:Download your YouTube data'));
  assert.ok(R.ics(only('snapchat'), TODAY).includes('SUMMARY:Download your Snapchat data'));
  assert.ok(R.ics(only('x'), TODAY).includes('SUMMARY:Download your X archive'));
  const st = R.ics(only('screentime'), TODAY).replace(/\r\n /g, '');
  assert.ok(st.includes('SUMMARY:Screenshot your weekly screen time'));
  assert.ok(st.includes('iPhone: Settings > Screen Time > See All App & Website Activity > Week.'), 'says where on an iPhone');
  assert.ok(st.includes('Android: Settings > Digital Wellbeing & parental controls.'), 'says where on Android');
  assert.ok(/DESCRIPTION:Take a screenshot of your phone's weekly screen time and add it on staywith\.tech\.[^\r]*https:\/\/staywith\.tech\//.test(st), st);
  assert.ok(!st.includes('rorlabs/sns folder'), 'a screenshot is added on the site, not exported to the folder');
  assert.ok(a.includes('PRODID:-//staywith.tech//SNS reminders//EN'));
  assert.ok(!/[\u3131-\uD7A3]/.test(R.ics(all, TODAY)), 'no Korean left');
});

test('no line is longer than 75 octets and folded lines continue with a space', () => {
  const s = R.ics(all, TODAY);
  s.split('\r\n').forEach((l) => assert.ok(Buffer.byteLength(l, 'utf8') <= 75, l));
  assert.ok(s.split('\r\n').some((l) => l.startsWith(' ')), 'something was long enough to fold');
  const un = s.replace(/\r\n /g, '');
  assert.ok(/DESCRIPTION:[^\r\n]*https:\/\/staywith\.tech\//.test(un), 'unfolds back to one line');
  assert.ok(!/\ufffd/.test(un), 'folding never cuts a character in half');
});

test('commas and semicolons in text are escaped', () => {
  assert.ok(R.escapeText('a,b;c\\d\ne') === 'a\\,b\\;c\\\\d\\ne');
});

test('screentime is left out of the calendar when the app collects it; nothing consented gives an empty calendar', () => {
  assert.equal(events(R.ics(all, TODAY, { native: true })).length, 8);
  const none = R.ics({ sources: {} }, TODAY);
  assert.ok(none.startsWith('BEGIN:VCALENDAR') && !none.includes('VEVENT'));
});

test('fold keeps short lines and splits at 75 octets', () => {
  assert.equal(R.fold('abc'), 'abc');
  const l = 'X:' + 'a'.repeat(200), f = R.fold(l).split('\r\n');
  assert.equal(f[0].length, 75);
  assert.ok(f.slice(1).every((x) => x[0] === ' ' && x.length <= 75));
  assert.equal(f.join('').replace(/ /g, ''), l.replace(/ /g, ''));
});

test('no markup, network or eval in the file', () => {
  const s = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../site/assets/ror-mind-remind.js'), 'utf8');
  ['innerHTML', 'insertAdjacentHTML', 'eval(', 'fetch(', 'XMLHttpRequest'].forEach((w) => assert.ok(!s.includes(w), w));
});
