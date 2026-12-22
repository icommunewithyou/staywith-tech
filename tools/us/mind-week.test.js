/* The phone's weekly usage report, read from a screenshot (site/assets/ror-mind-week.js), for U.S. phones in English:
   iPhone Screen Time and Android Digital Wellbeing. The texts are made up in the shape the reader gives back (lines
   split, spaces lost, letters read as digits); they are not real captures. Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../../site/assets/ror-mind-week.js');
const M = require('../../site/assets/ror-mind.js');

const TODAY = new Date(2026, 11, 22, 10).getTime();   /* a Tuesday */
const apps = (text, second) => W.read(text, TODAY, second).apps;
const both = (text, second) => { const r = W.read(text, TODAY, second); return [r.apps, r.doubt]; };

test('the apps are the U.S. services counted elsewhere, with no KakaoTalk or Naver blog', () => {
  assert.deepEqual(W.APPS.map((a) => a.id), ['instagram', 'threads', 'messenger', 'facebook', 'whatsapp', 'youtube', 'tiktok', 'snapchat', 'x',
    'discord', 'reddit', 'telegram', 'pinterest']);
  assert.ok(W.APPS.every((a) => a.name && !/[가-힣]|kakao|naver/i.test(a.name + a.id)));
});

test('iPhone week: the app name and its time on one line, the daily average and the change', () => {
  const r = W.read(['Screen Time', 'Last Week', 'Daily Average', '4h 32m', '↑ 12% from last week', 'Total Screen Time 31h 44m', 'MOST USED',
    'Instagram 5h 12m', 'YouTube 9h 3m', 'Safari 2h 10m', 'TikTok 48m', 'Messages 1h'].join('\n'), TODAY);
  assert.deepEqual(r.apps, { instagram: 312, youtube: 543, tiktok: 48 });
  assert.deepEqual(r.doubt, {});
  assert.equal(r.avg, 272); assert.equal(r.change, 12); assert.equal(r.per, 'week');
});

test('the name on one line and its time on the next; letters the reader spaced out', () => {
  assert.deepEqual(apps('I n s t a g r a m\n5 h 12 m\nY o u T u b e\n—\n1h\nSafari\nCamera\n20m'), { instagram: 312, youtube: 60 },
    'a time that belongs to another app is not taken');
});

test('Android Digital Wellbeing: "2 hr, 15 min", "2 hrs 5 mins", "45 min", "1 hr", "1 hour 5 minutes"', () => {
  assert.deepEqual(apps('Instagram\n2 hr, 15 min\nWhatsApp\n2 hrs 5 mins\nSnapchat\n45 min\nReddit\n1 hr\nDiscord\n1 hour 5 minutes'),
    { instagram: 135, whatsapp: 125, snapchat: 45, reddit: 60, discord: 65 });
  assert.deepEqual(apps('Facebook 3 hrs, 1 min\nTelegram 12 mins'), { facebook: 181, telegram: 12 });
});

test('Android "2 hr," and "15 min" split over two lines are put together and marked to check', () => {
  assert.deepEqual(both('Instagram\n2 hr,\n15 min\nYouTube\n1 hr\n20 min'), [{ instagram: 135, youtube: 80 }, { instagram: true, youtube: true }]);
  assert.deepEqual(both('YouTube 1h\n12m'), [{ youtube: 72 }, { youtube: true }]);
});

test('the daily average is read after or before the words', () => {
  assert.equal(W.read('Daily Average\n4h 32m', TODAY).avg, 272);
  assert.equal(W.read('Daily average 2 hrs 5 mins', TODAY).avg, 125);
  assert.equal(W.read('4 hrs 12 mins daily average', TODAY).avg, 252);
  assert.equal(W.read('Daily Average\nl h 32m', TODAY).avg, null, 'an unread hour gives no average');
});

test('look-alike apps and web addresses are not counted, and an app seen twice counts once', () => {
  assert.deepEqual(apps(['YouTube Music 4h', 'YouTube Kids 3h', 'YouTube Studio 2h', 'TikTok Lite 2h', 'Messenger Kids 1h',
    'instagram.com 30m', 'm.facebook.com 1h', 'www.reddit.com 20m', 'x.com 15m', 'twitter.com 10m', 'Facebook 1h', 'Facebook 1h'].join('\n')),
  { facebook: 60 });
  assert.deepEqual(apps('Facebook Messenger 40m\nThreads 41m'), { messenger: 40, threads: 41 }, 'Messenger is its own app');
});

test('X is only a line that is the app label: never a capital X inside a word, nor a lowercase x', () => {
  assert.deepEqual(apps('X 1h 5m'), { x: 65 });
  assert.deepEqual(apps('X (Twitter) 50m'), { x: 50 });
  assert.deepEqual(apps('Twitter 30m'), { x: 30 });
  assert.deepEqual(apps('© X\n2h 10m'), { x: 130 }, 'an icon read as a mark before the label');
  assert.deepEqual(apps('Netflix 2h\nMAX 1h\nXbox 1h\nXfinity 20m\nBOX 5m\nx 2h\n2x faster 1h\nPhotos 3h'), {});
  assert.deepEqual(both('TikTok\nX\n2h 10m'), [{ x: 130 }, { x: true }], 'a lone X line is an app: the time under it is its own, to be checked');
  assert.deepEqual(apps('TikTok\nX 2h 10m'), { x: 130 }, 'TikTok does not take the next app\'s time');
});

test('a time the reader may have got wrong is marked or left blank, never shown as certain', () => {
  assert.deepEqual(both('YouTube l h 5m'), [{}, {}], 'hours read as a letter: left blank');
  assert.deepEqual(both('YouTube lh 5m'), [{}, {}]);
  assert.deepEqual(both('Instagram 2h 1 5m'), [{ instagram: 135 }, { instagram: true }], 'minutes that came apart');
  assert.deepEqual(both('Instagram l5h 12m'), [{ instagram: 312 }, { instagram: true }], 'a digit read as l before the hours');
  assert.deepEqual(both('Instagram 5h 12m 3'), [{ instagram: 312 }, { instagram: true }], 'a stray digit after the minutes');
  assert.deepEqual(both('Instagram 5h 1'), [{ instagram: 300 }, { instagram: true }], 'minutes left over after the hours');
  assert.deepEqual(both('Pinterest 3 45m'), [{ pinterest: 45 }, { pinterest: true }], 'stray digits beside bare minutes');
  assert.deepEqual(both('Telegram 2h 75m'), [{ telegram: 195 }, { telegram: true }], 'no hour has 75 minutes');
  assert.deepEqual(both('Discord 700h'), [{ discord: 42000 }, { discord: true }], 'more than a week has');
  assert.deepEqual(both('Snapchat 4h 12rn'), [{ snapchat: 252 }, {}], '"m" read as "rn"');
});

test('a second reading, when there is one, settles a doubtful time or marks a disagreement', () => {
  assert.deepEqual(both('Instagram 5h 12m', 'Instagram 5h 17m'), [{ instagram: 317 }, { instagram: true }], 'the second is trusted for times, and marked');
  assert.deepEqual(both('Instagram 5h 12m', 'Instagram 5h 72m'), [{ instagram: 312 }, {}], '72 minutes cannot be');
  assert.deepEqual(both('Instagram 5h 1 2m', 'Instagram 5h 12m'), [{ instagram: 312 }, {}]);
  assert.deepEqual(both('Instagram 5h 12m', 'one\ntwo'), [{ instagram: 312 }, {}], 'readings that do not line up: the first alone');
});

test('times that add up to less than the daily average may be a day\'s: the screen asks, a week is the default', () => {
  assert.equal(W.read('Daily Average 5h\nInstagram 40m', TODAY).per, 'week');
  assert.equal(W.read('Instagram daily average 40m', TODAY).per, 'day', 'said on the line itself');
  assert.equal(W.read('Instagram daily average 40m', TODAY).apps.instagram, 40);
});

test('the direction of the change is given only when it was read', () => {
  assert.equal(W.read('12% from last week', TODAY).change, null);
  assert.equal(W.read('↓ 8% from last week', TODAY).change, -8);
  assert.equal(W.read('Down 8% from last week', TODAY).change, -8);
  assert.equal(W.read('15% less than last week', TODAY).change, -15);
  assert.equal(W.read('↑ 12% from last week', TODAY).change, 12);
});

test('the date range on the picture is read in the U.S. forms, when it is a week that has begun', () => {
  ['Dec 14 – 20', 'Dec 14 – Dec 20, 2026', 'December 14–20', 'Dec. 14 - Dec. 20', 'Sun, Dec 14 – Sat, Dec 20', 'Dec 14, 2026 – Dec 20, 2026', '12/14 – 12/20']
    .forEach((s) => assert.deepEqual(W.read(s, TODAY).range, { from: '2026-12-14', to: '2026-12-20' }, s));
  assert.deepEqual(W.read('Nov 30 – Dec 6', TODAY).range, { from: '2026-11-30', to: '2026-12-06' });
  assert.equal(W.read('Dec 1 – Dec 20', TODAY).range, null, 'longer than a week');
  assert.equal(W.read('Feb 30 – Mar 2', TODAY).range, null, 'no such day');
  assert.equal(W.read('Instagram 2h 10m', TODAY).range, null);
  const jan = new Date(2027, 0, 4, 9).getTime();
  assert.deepEqual(W.read('Dec 27 – Jan 2', jan).range, { from: '2026-12-27', to: '2027-01-02' });
});

test('the weeks to choose from start on Sunday: last week first, then earlier ones and this week so far; the range read comes first', () => {
  const w = W.weeks(TODAY, null);
  assert.deepEqual(w[0], { from: '2026-12-13', to: '2026-12-19', kind: 'last' });
  assert.equal(new Date(2026, 11, 13).getDay(), 0, 'a Sunday');
  assert.deepEqual(w.map((x) => x.from), ['2026-12-13', '2026-12-06', '2026-11-29', '2026-11-22', '2026-12-20']);
  assert.deepEqual(w[4], { from: '2026-12-20', to: '2026-12-22', kind: 'now' });
  assert.deepEqual(W.weeks(TODAY, { from: '2026-12-14', to: '2026-12-20' })[0], { from: '2026-12-14', to: '2026-12-20', kind: 'read' });
  assert.equal(W.weeks(TODAY, { from: '2026-12-13', to: '2026-12-19' }).length, 5, 'not listed twice');
  assert.equal(W.weeks(TODAY, { from: '2026-12-20', to: '2026-12-26' })[0].to, '2026-12-22', 'never a day that has not come');
  assert.equal(W.weeks(new Date(2026, 11, 20, 9).getTime(), null)[4].from, '2026-12-20', 'on a Sunday this week starts today');
});

test('a text with nothing of use gives no apps', () => {
  const r = W.read('See you in 5h, I\'ll text you at 10m past', TODAY);
  assert.deepEqual([r.apps, r.avg, r.change, r.range], [{}, null, null, null]);
  assert.deepEqual(W.read('', TODAY).apps, {});
  assert.deepEqual(W.read(null, TODAY).apps, {});
});

test('rows: a week\'s minutes spread over its days, night left unknown', () => {
  const rows = W.rows({ from: '2026-12-13', to: '2026-12-19' }, 'week', { instagram: 350, youtube: 70 }, 5);
  assert.equal(rows.length, 14);
  assert.deepEqual(rows[0], { src: 'screentime', dev: 'week:instagram', day: '2026-12-13', min: 50, night: 0, at: 5 });
  assert.equal(rows[6].day, '2026-12-19');
  assert.equal(W.rows({ from: '2026-12-20', to: '2026-12-22' }, 'day', { instagram: 40 })[0].min, 40);
  assert.equal(W.rows({ from: '2026-12-20', to: '2026-12-22' }, 'week', { instagram: 90 })[0].min, 30, 'this week: over the days so far');
  assert.equal(W.rows({ from: '2026-12-13', to: '2026-12-19' }, 'week', { instagram: 0 })[0].min, 0, 'a typed 0 counts');
});

test('rows refuses nothing at all, more than a day a day, and what is not a number', () => {
  const wk = { from: '2026-12-13', to: '2026-12-19' };
  assert.equal(W.rows(wk, 'week', {}), null);
  assert.equal(W.rows(wk, 'day', { instagram: 1500 }), null);
  assert.equal(W.rows(wk, 'day', { instagram: 800, youtube: 800 }), null);
  assert.equal(W.rows(wk, 'week', { discord: 42000 }), null, 'the doubtful 700 hours is never kept');
  assert.equal(W.rows(wk, 'week', { instagram: NaN }), null);
  assert.equal(W.rows(wk, 'week', { instagram: -5 }), null);
});

test('a week already kept: the same numbers fit, other numbers go to the week before, a new app joins', () => {
  const list = W.weeks(TODAY, null), kept = W.rows(list[0], 'week', { instagram: 420 }, 1);
  assert.deepEqual(W.saved(kept, list[0]), { instagram: 60 });
  assert.equal(W.likely(list, 'week', { instagram: 420 }, kept), 0);
  assert.equal(W.likely(list, 'week', { instagram: 840 }, kept), 1);
  assert.equal(W.likely(list, 'week', { tiktok: 60 }, kept), 0);
  assert.equal(W.differs(list[0], 'day', { instagram: 60 }, kept), false);
  assert.equal(W.differs(list[0], 'day', { instagram: 61 }, kept), true, 'a kept week is never replaced unasked');
  const half = W.rows({ from: list[0].from, to: '2026-12-15' }, 'week', { instagram: 100 }, 1);
  assert.equal(W.likely(list, 'week', { instagram: 420 }, half), 0, 'a week saved half-way is filled, not passed over');
});

test('a correction made later wins on every device, even when it is smaller', () => {
  const Sync = require('../../site/assets/ror-mind-sync.js');
  const wk = { from: '2026-12-13', to: '2026-12-19' };
  const a = W.rows(wk, 'day', { instagram: 600 }, 100), b = W.rows(wk, 'day', { instagram: 60 }, 200);
  [[a, b], [b, a]].forEach(([mine, theirs]) => {
    const out = Sync.merge({ rows: [], useRows: mine, salt: 's' }, [{ dev: 'Dev1bbbbbbbbbbbb', at: 1, salt: 's', rows: [], useRows: theirs }]);
    assert.ok(out.useRows.length === 7 && out.useRows.every((r) => r.min === 60 && r.at === 200));
  });
});

/* ---------------------------------------------------------------- in the measures */
const day = (back) => { const d = new Date(TODAY); return M.dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime()); };
const weekRows = (n, min) => Array.from({ length: n }, (_, i) => ({ src: 'screentime', dev: 'week:instagram', day: day(i), min, night: 0, at: 1 }));
const appRows = (n, min, night) => Array.from({ length: n }, (_, i) => ({ src: 'screentime', dev: 'phone-1', day: day(i), min, night }));

test('three weeks of screenshots give use with its level; late-night use stays unknown, never 0', () => {
  const m = M.measures([], weekRows(21, 240), TODAY);
  assert.deepEqual([m.use.now, m.use.enough, m.use.from], [240, true, 'screentime']);
  assert.equal(m.night.enough, false);
  assert.equal(m.night.why, 'A weekly screen time screenshot doesn\'t show late-night use');
  assert.equal(m.night.now, null);
  const e = M.forEngine(m);
  assert.equal(e.use.level, 240); assert.equal(e.night.level, null);
  assert.equal(M.measures([], weekRows(14, 240), TODAY).use.enough, false, 'two weeks are not enough');
});

test('a day an app recorded is not counted again from the screenshot, in either order', () => {
  const rows = weekRows(21, 100).concat(appRows(21, 60, 6));
  [rows, rows.slice().reverse()].forEach((r) => {
    const m = M.measures([], r, TODAY);
    assert.equal(m.use.now, 60); assert.equal(m.night.now, 0.1);
  });
});

test('screenshot days do not water down the night share of the days an app recorded', () => {
  const m = M.measures([], appRows(20, 60, 6).concat(weekRows(27, 100).slice(20)), TODAY);
  assert.equal(m.night.now, 0.1);
});

test('a lone "X" may be a close button: the time under it is marked to check; X with its time on the line is not', () => {
  assert.deepEqual(both('X\n4h 12m'), [{ x: 252 }, { x: true }]);
  assert.deepEqual(both('X 1h 2m'), [{ x: 62 }, {}]);
});

test('a screenshot of one day (Today / Yesterday) with no week dates says so', () => {
  assert.equal(W.read('Today\nInstagram 45m', TODAY).day, true);
  assert.equal(W.read('Yesterday, Dec 21\nInstagram 45m', TODAY).day, true);
  assert.equal(W.read('Today\nDec 14 - 20\nInstagram 45m', TODAY).day, undefined, 'week dates win');
  assert.equal(W.read('Last Week\nInstagram 5h', TODAY).day, undefined);
});

test('week dates split over two lines are still the week, and not taken for one day', () => {
  assert.deepEqual(W.read('Dec 14 -\nDec 20\nInstagram 5h', TODAY).range, { from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(W.read('Nov 30 –\nDec 6\nTikTok 2h', TODAY).range, { from: '2026-11-30', to: '2026-12-06' });
  assert.equal(W.read('Today\nDec 14 -\nDec 20\nInstagram 5h', TODAY).day, undefined);
});

test('a day screen that shows only its date ("Monday, December 21") is one day too', () => {
  for (const head of ['Monday, December 21', 'Sat, Dec 19', 'Dec 21, 2026']) assert.equal(W.read(head + '\nInstagram 45m', TODAY).day, true, head);
  assert.equal(W.read('Instagram 45m', TODAY).day, undefined, 'no date at all says nothing');
});
