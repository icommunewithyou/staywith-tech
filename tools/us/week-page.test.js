'use strict';
/* Weekly summary on this site: pure logic of site/assets/ror-week.js (English copy, U.S. crash hotspots), then source checks of the page */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const W = require(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-week.js'));

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 8, 17, 0, 0);
const M = (o) => Object.assign({ M1: 100, M2: 100, M3: 100, M4: 100, M5: 100, M6: 100, M7: 100, M8: 100, M9: 100 }, o);
const E = (d, v, o) => Object.assign({ d, v, m: M(), st: 1, ver: 'a', fp: 'aaaaaaaa' }, o || {});
const EN = W.WORDS.en;
const SWITCH_COPY = 'Your location is handled only on this device; only the hotspot name and time are kept here. Recorded only while the app is open.';
const CHICAGO = 'This site provides applications using data that has been modified for use from its original source, www.cityofchicago.org, the official website of the City of Chicago.  The City of Chicago makes no claims as to the content, accuracy, timeliness, or completeness of any of the data provided at this site.  The data provided at this site is subject to change at any time.  It is understood that the data provided at this site is being used at one’s own risk.';

test('fingerprint is 8 hex chars and follows the answers', () => {
  const a = W.fingerprint({ x: 1 }, { y: 2 });
  assert.match(a, /^[0-9a-f]{8}$/);
  assert.strictEqual(a, W.fingerprint({ x: 1 }, { y: 2 }));
  assert.notStrictEqual(a, W.fingerprint({ x: 1 }, { y: 3 }));
});

test('fingerprint ignores key order, deeply', () => {
  assert.strictEqual(W.fingerprint({ a: 1, b: { c: 2, d: 3 } }, { x: [1, { p: 1, q: 2 }] }), W.fingerprint({ b: { d: 3, c: 2 }, a: 1 }, { x: [1, { q: 2, p: 1 }] }));
});

test('dayEntry shapes a result', () => {
  const e = W.dayEntry({ idx: 97.04, mi: { M1: 5 }, stage: 0, version: '3.1.0' }, 'ff', '2026-12-08');
  assert.deepStrictEqual(e, { d: '2026-12-08', v: 97, m: { M1: 5 }, st: 1, ver: '3.1.0', fp: 'ff' });
});

test('addDay: one per day, last wins, stays sorted, drops 401-day-old', () => {
  let h = W.addDay([], E('2026-12-08', 1));
  h = W.addDay(h, E('2026-12-08', 2));
  assert.strictEqual(h.length, 1);
  assert.strictEqual(h[0].v, 2);
  h = W.addDay(h, E('2026-12-01', 3));
  assert.deepStrictEqual(h.map((x) => x.d), ['2026-12-01', '2026-12-08']);
  const old401 = new Date(Date.UTC(2026, 11, 8) - 401 * DAY).toISOString().slice(0, 10);
  const old400 = new Date(Date.UTC(2026, 11, 8) - 400 * DAY).toISOString().slice(0, 10);
  h = W.addDay(h, E(old401, 4));
  h = W.addDay(W.addDay(h, E(old400, 5)), E('2026-12-08', 6));
  assert.ok(h.some((x) => x.d === old400));
  assert.ok(!h.some((x) => x.d === old401));
});

test('addDay does not mutate its input', () => {
  const h = [E('2026-12-01', 1)];
  W.addDay(h, E('2026-12-02', 2));
  assert.strictEqual(h.length, 1);
});

test('baseline: newest entry 7..60 days before the latest, else null', () => {
  const h = [E('2026-09-01', 1), E('2026-10-20', 2), E('2026-11-30', 3), E('2026-12-05', 4), E('2026-12-08', 5)];
  assert.strictEqual(W.baseline(h).d, '2026-11-30');
  assert.strictEqual(W.baseline([E('2026-12-02', 1), E('2026-12-08', 2)]), null);
  assert.strictEqual(W.baseline([E('2026-09-01', 1), E('2026-12-08', 2)]), null);
  assert.strictEqual(W.baseline([E('2026-12-01', 1), E('2026-12-08', 2)]).d, '2026-12-01');
  assert.strictEqual(W.baseline([]), null);
});

test('indexCard in English: reasons, unchanged, no baseline', () => {
  const base = E('2026-11-30', 97, { m: M({ M4: 100 }) });
  const up = (o) => E('2026-12-08', 100, Object.assign({ m: M({ M4: 130 }) }, o));
  let c = W.indexCard([base, up({ fp: 'bbbbbbbb', ver: 'b' })], false);
  assert.strictEqual(c.t, 'Index rose 3.0');
  assert.strictEqual(c.d, 'Nov 30 97.0 → 100.0 today · Biggest move: Money · You changed your answers');
  c = W.indexCard([base, up({ ver: 'b' })], false);
  assert.ok(c.d.endsWith('The calculation was updated'));
  c = W.indexCard([base, up()], false);
  assert.ok(!/calculation|answers/.test(c.d));
  c = W.indexCard([base, E('2026-12-08', 97)], false);
  assert.strictEqual(c.t, 'Index 97.0, unchanged');
  c = W.indexCard([E('2026-12-07', 97), E('2026-12-08', 98)], false);
  assert.strictEqual(c.t, 'Recording has started. We compare from next week');
  c = W.indexCard([base, E('2026-12-08', 95)], false);
  assert.strictEqual(c.t, 'Index fell 2.0');
  assert.strictEqual(EN.area.M3, 'Driving');
});

/* U.S. points: [id, name, lat, lon, crashes, deaths, "County, ST", kind, radius] */
test('near: 99 m in, 101 m out, nearest wins, the point’s own radius wins', () => {
  const lat = 40.7, lon = -74;
  const dLat = (m) => m / 111195;
  const P = (id, m, extra) => [id, 'p' + id, lat + dLat(m), lon, 3, 0, 'Kings, NY'].concat(extra || []);
  assert.strictEqual(W.near(lat, lon, [P(1, 99)], 100)[0], 1);
  assert.strictEqual(W.near(lat, lon, [P(1, 101)], 100), null);
  assert.strictEqual(W.near(lat, lon, [P(1, 80), P(2, 40)], 100)[0], 2);
  assert.strictEqual(W.near(lat, lon, [P(1, 140, ['fatal', 150])], 100)[0], 1);
  assert.strictEqual(W.near(lat, lon, [P(1, 120, ['inj', 100])], 150), null);
  assert.strictEqual(W.near(lat, lon, [], 100), null);
});

test('addVisit: 59 min skipped, 61 min added, 91-day-old dropped', () => {
  const pt = [7, 'US-19 & Sea Ranch Dr', 28.2, -82.7, 3, 4, 'Pasco, FL', 'fatal', 150];
  const t0 = NOW;
  const v = W.addVisit([], pt, t0);
  assert.deepStrictEqual(v, [{ id: 7, n: 'US-19 & Sea Ranch Dr', at: t0 }]);
  assert.strictEqual(W.addVisit(v, pt, t0 + 59 * 60000).length, 1);
  assert.strictEqual(W.addVisit(v, pt, t0 + 61 * 60000).length, 2);
  const other = [8, 'x', 0, 0, 1, 0, 'a'];
  assert.strictEqual(W.addVisit(v, other, t0 + 1000).length, 2);
  const old = [{ id: 1, n: 'o', at: t0 - 91 * DAY }, { id: 2, n: 'k', at: t0 - 89 * DAY }];
  assert.deepStrictEqual(W.addVisit(old, pt, t0).map((x) => x.id), [2, 7]);
});

const REP = { id: 'r-savings-check', area: 'M4', en: 'Check your savings balance', org: 'Consumer Financial Protection Bureau', url: 'https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/' };
const SCORED = {
  hasScore: true, ko: false, now: NOW, visitsOn: true, top: ['M4', 'M1'],
  hist: [E('2026-11-30', 97), E('2026-12-08', 100)],
  visits: [], alerts: [], list: [],
  goal: { repeat: REP, done: false, filled: false, count: 2 },
};
const K = (k) => EN.k[k];
const mk = (id, n, k) => Array.from({ length: k }, (_, i) => ({ id, n, at: NOW - i * 2 * 3600000 - 3600000 }));

test('buildCards: omits empty cards, keeps order', () => {
  assert.deepStrictEqual(W.buildCards(SCORED).map((c) => c.k), [K('index'), K('goal')]);
  const full = W.buildCards(Object.assign({}, SCORED, {
    visits: [{ id: 1, n: 'A', at: NOW - DAY }],
    alerts: [{ at: NOW - DAY, k: 'Air Quality Alert', a: 'Kings, NY', fam: false, t: 'x' }, { at: NOW - DAY, k: 'Air Quality Alert', a: 'Cook, IL', fam: true, t: 'y' }],
    list: [{ title: 'z', added: NOW - DAY, done: false, doneAt: 0 }],
  }));
  assert.strictEqual(full.length, 6);
  assert.deepStrictEqual(full.map((c) => c.k), ['index', 'risky', 'local', 'family', 'mine', 'goal'].map(K));
  assert.deepStrictEqual(full.map((c) => c.k), ['Index', 'Risky places', 'Local alerts', 'Family', 'My to-do', 'This week’s goal']);
});

test('buildCards: own and family alerts split by fam, only last 7 days', () => {
  const cards = W.buildCards(Object.assign({}, SCORED, { alerts: [
    { at: NOW - DAY, k: 'Air Quality Alert', a: 'Kings, NY', fam: false, t: 'x' },
    { at: NOW - 2 * DAY, k: 'Air Quality Alert', a: 'Queens, NY', fam: false, t: 'x' },
    { at: NOW - 3 * DAY, k: 'Air Quality Alert', a: 'Cook, IL', fam: true, t: 'y' },
    { at: NOW - 9 * DAY, k: 'Air Quality Alert', a: 'Travis, TX', fam: true, t: 'y' },
  ] }));
  const local = cards.find((c) => c.k === K('local'));
  const fam = cards.find((c) => c.k === K('family'));
  assert.strictEqual(local.t, '2 local alerts in the last 7 days');
  assert.ok(local.d.includes('Kings, NY') && local.d.includes('Queens, NY') && !local.d.includes('Cook'));
  assert.ok(local.d.indexOf('Kings') < local.d.indexOf('Queens'));
  assert.ok(local.d.includes(' · Air Quality Alert · Kings, NY'));
  assert.strictEqual(fam.t, '1 family alert in the last 7 days');
  assert.ok(fam.d.includes('Cook, IL') && !fam.d.includes('Travis'));
  assert.strictEqual(local.v, '2');
  assert.strictEqual(fam.v, '1');
});

test('visit card: the brief’s text, and the place line name · times · crashes (spec §4.2)', () => {
  const pts = [[9, 'US-19 & Sea Ranch Dr', 28.2, -82.7, 3, 4, 'Pasco, FL', 'fatal', 150]];
  const c = W.buildCards(Object.assign({}, SCORED, { visits: mk(9, 'US-19 & Sea Ranch Dr', 3), points: pts })).find((x) => x.k === K('risky'));
  assert.strictEqual(c.t, 'Near a crash hotspot 3 times this week');
  assert.strictEqual(c.d, 'US-19 & Sea Ranch Dr · 3 times · 3 fatal crashes 2020–2024');
  assert.strictEqual(c.v, '3');
  const two = W.buildCards(Object.assign({}, SCORED, { visits: mk(9, 'US-19 & Sea Ranch Dr', 2), points: pts })).find((x) => x.k === K('risky'));
  assert.strictEqual(two.d, 'US-19 & Sea Ranch Dr · 2 times · 3 fatal crashes 2020–2024');
});

test('visit card: one visit reads "1 time", in the title and in the place line', () => {
  const pts = [[9, 'US-19 & Sea Ranch Dr', 28.2, -82.7, 3, 4, 'Pasco, FL', 'fatal', 150]];
  const c = W.buildCards(Object.assign({}, SCORED, { visits: mk(9, 'US-19 & Sea Ranch Dr', 1), points: pts })).find((x) => x.k === K('risky'));
  assert.strictEqual(c.t, 'Near a crash hotspot 1 time this week');
  assert.strictEqual(c.d, 'US-19 & Sea Ranch Dr · 1 time · 3 fatal crashes 2020–2024');
  assert.ok(!/\b1 times\b/.test(c.t + c.d));
});

test('visit card: place line by kind, most visited first, at most 3 places, counts every visit', () => {
  const pts = [[1, 'A Rd & 1st St', 0, 0, 5, 5, 'Kings, NY', 'fatal', 150], [2, 'W Madison St & N Pulaski Rd', 0, 0, 4, 1, 'Chicago, IL', 'ksi', 100],
    [3, 'Atlantic Ave & Pennsylvania Ave', 0, 0, 24, 0, 'New York, NY', 'inj', 100], [4, 'D St', 0, 0, 3, 3, 'Travis, TX', 'fatal', 150]];
  const visits = [].concat(mk(1, 'A Rd & 1st St', 1), mk(2, 'W Madison St & N Pulaski Rd', 3), mk(3, 'Atlantic Ave & Pennsylvania Ave', 2), mk(4, 'D St', 1),
    [{ id: 1, n: 'A Rd & 1st St', at: NOW - 20 * DAY }]);
  const c = W.buildCards(Object.assign({}, SCORED, { visits, points: pts })).find((x) => x.k === K('risky'));
  assert.strictEqual(c.t, 'Near a crash hotspot 7 times this week');
  assert.strictEqual(c.v, '7');
  const lines = c.d.split(' / ');
  assert.deepStrictEqual(lines, [
    'W Madison St & N Pulaski Rd · 3 times · 4 serious or fatal crashes 2023–2025',
    'Atlantic Ave & Pennsylvania Ave · 2 times · 24 injury crashes 2023–2025',
    'A Rd & 1st St · 1 time · 5 fatal crashes 2020–2024',
  ]);
  const bare = W.buildCards(Object.assign({}, SCORED, { visits: mk(1, 'A Rd & 1st St', 2) })).find((x) => x.k === K('risky'));
  assert.strictEqual(bare.d, 'A Rd & 1st St · 2 times', 'without the points file: name and visits');
});

test('buildCards: my list counts added and done in the last 7 days', () => {
  const list = [{ title: 'a', added: NOW - DAY, done: true, doneAt: NOW - DAY }, { title: 'b', added: NOW - 20 * DAY, done: true, doneAt: NOW - 2 * DAY },
    { title: 'c', added: NOW - 30 * DAY, done: false, doneAt: 0 }];
  const c = W.buildCards(Object.assign({}, SCORED, { list })).find((x) => x.k === K('mine'));
  assert.strictEqual(c.t, 'Added 1, done 2 this week');
});

test('buildCards: the goal card shows the streak, the goal and its source; no goal, no card', () => {
  const c = W.buildCards(SCORED).find((x) => x.goal);
  assert.strictEqual(c.k, 'This week’s goal');
  assert.strictEqual(c.v, '2-week streak');
  assert.strictEqual(c.t, REP.en);
  assert.strictEqual(c.d, REP.org);
  assert.deepStrictEqual(c.goal, { id: REP.id, done: false });
  const done = W.buildCards(Object.assign({}, SCORED, { goal: { repeat: REP, done: true, filled: true, count: 3 } })).find((x) => x.goal);
  assert.deepStrictEqual(done.goal, { id: REP.id, done: true });
  assert.strictEqual(done.v, '3-week streak');
  const ko = W.buildCards(Object.assign({}, SCORED, { ko: true })).find((x) => x.goal);
  assert.strictEqual(ko.t, REP.en, 'the repeatable actions here are English only');
  assert.ok(!W.buildCards(Object.assign({}, SCORED, { goal: null })).some((x) => x.goal || x.k === K('goal')));
  assert.ok(!W.buildCards(Object.assign({}, SCORED, { goal: undefined })).some((x) => x.goal));
  assert.ok(!W.buildCards(SCORED).some((x) => x.add), 'the one-off check offer is gone from the summary');
  assert.ok(W.buildCards(Object.assign({}, SCORED, {
    visits: [{ id: 1, n: 'A', at: NOW - DAY }], visitsOn: true,
    alerts: [{ at: NOW - DAY, k: 'a', a: 'b', fam: false }, { at: NOW - DAY, k: 'a', a: 'b', fam: true }],
    list: [{ title: 'z', added: NOW - DAY, done: false, doneAt: 0 }],
  })).length <= 6);
});

test('goalCard: null without a goal or its repeat, otherwise the card', () => {
  assert.strictEqual(W.goalCard(null, false, EN), null);
  assert.strictEqual(W.goalCard({ repeat: null, done: false, count: 1 }, false, EN), null);
  assert.deepStrictEqual(W.goalCard({ repeat: REP, done: false, filled: false, count: 0 }, false, EN),
    { k: 'This week’s goal', v: '0-week streak', t: REP.en, d: REP.org, goal: { id: REP.id, done: false } });
});

test('the try card and its words are gone', () => {
  assert.ok(!/tryCard|tryOne|tryTitle|tryBody|o\.checks|addItem/.test(fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-week.js'), 'utf8')));
});

test('example goal card: flagged, with a sample streak of 3 weeks, in English', () => {
  const ex = W.buildCards({ hasScore: false, ko: false, now: NOW }).find((x) => x.k === K('goal'));
  assert.strictEqual(ex.ex, true);
  assert.strictEqual(ex.v, '3-week streak');
  assert.strictEqual(ex.t, 'Press the test button on every smoke alarm');
  assert.strictEqual(ex.d, 'U.S. Fire Administration');
  assert.ok(!W.buildCards({ hasScore: false, ko: false, now: NOW }).some((x) => x.goal), 'an example has no goal to tick');
});

test('buildCards: offer card when visits are off, with the switch copy', () => {
  const cards = W.buildCards(Object.assign({}, SCORED, { visitsOn: false }));
  assert.strictEqual(cards[1].offer, 'visits');
  assert.strictEqual(cards[1].d, SWITCH_COPY);
  assert.strictEqual(cards[0].offer, undefined);
  assert.ok(!W.buildCards(SCORED).some((c) => c.offer));
});

test('filterOffer drops the offer card when closed or when the site has no points file', () => {
  const cards = W.buildCards(Object.assign({}, SCORED, { visitsOn: false }));
  assert.ok(W.filterOffer(cards, { pointsOk: true, closed: false }).some((c) => c.offer));
  assert.ok(!W.filterOffer(cards, { pointsOk: true, closed: true }).some((c) => c.offer));
  assert.ok(!W.filterOffer(cards, { pointsOk: false, closed: false }).some((c) => c.offer));
  assert.strictEqual(W.filterOffer(cards, { pointsOk: true, closed: true }).length, cards.length - 1);
});

test('buildCards: examples only without a score, all marked, the notice first', () => {
  const ex = W.buildCards({ hasScore: false, ko: false, now: NOW });
  assert.strictEqual(ex.length, 6);
  assert.ok(ex[0].d.startsWith('This is an example. Answer the questions to make it yours.'));
  assert.deepStrictEqual(ex.map((c) => c.k), ['index', 'risky', 'local', 'family', 'mine', 'goal'].map(K));
  assert.ok(ex.every((c) => c.ex === true));
  assert.ok(W.buildCards(SCORED).every((c) => !c.ex));
  assert.ok(!W.buildCards(SCORED).some((c) => /This is an example/.test(c.d)));
  const text = ex.map((c) => c.t + ' ' + c.d).join(' | ');
  assert.ok(text.includes('Air Quality Alert') && text.includes('fatal crashes 2020–2024'));
  assert.ok(!/[가-힣]/.test(text), 'English examples');
});

test('English uses the singular for 1', () => {
  const alerts = [{ at: NOW - DAY, k: 'Air Quality Alert', a: 'X', fam: false, t: '' }, { at: NOW - DAY, k: 'Air Quality Alert', a: 'Y', fam: true, t: '' }];
  const pts = [[1, 'P', 0, 0, 1, 1, 'Kings, NY', 'fatal', 150]];
  const cards = W.buildCards(Object.assign({}, SCORED, { alerts, points: pts, visits: [{ id: 1, n: 'P', at: NOW - DAY }] }));
  const all = cards.map((c) => c.t + ' ' + c.d).join(' | ');
  assert.ok(all.includes('1 local alert in') && all.includes('1 family alert in'));
  assert.ok(all.includes('Near a crash hotspot 1 time this week'));
  assert.ok(all.includes('P · 1 time · 1 fatal crash 2020–2024'));
  const ex = W.buildCards({ hasScore: false, ko: false, now: NOW }).map((c) => c.t + ' ' + c.d).join(' | ');
  assert.ok(!/\b1 (times|alerts|crashes)/.test(ex));
});

test('WORDS: en has every key ko has', () => {
  const keys = (o, p) => Object.keys(o).flatMap((k) => (o[k] && typeof o[k] === 'object' ? keys(o[k], p + k + '.') : [p + k]));
  assert.deepStrictEqual(keys(W.WORDS.en, '').sort(), keys(W.WORDS.ko, '').sort());
});

/* ---- the page part: source checks ---- */
const SITE = path.join(__dirname, '..', '..', 'site');
const src = (f) => fs.readFileSync(path.join(SITE, f), 'utf8').replace(/\r\n/g, '\n');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
function tile(page, cls) {
  const i = page.indexOf('class="tile ' + cls);
  assert.ok(i >= 0, cls);
  return page.slice(i, page.indexOf('<div class="tile', i + 10));
}

test('RORWeek in node is the pure part only', () => {
  assert.strictEqual(typeof W.fingerprint, 'function');
  assert.strictEqual(W.open, undefined, 'node has no page: the page part stays off');
});

test('the page loads ror-sealed.js before ror-onboard.js and ror-week.js right after ror-actions.js', () => {
  const page = src('index.html');
  assert.match(page, /data-load="\/assets\/ror-sealed\.js\?v=[^|"]+\|\/assets\/ror-onboard\.js/);
  assert.match(page, /\/assets\/ror-actions\.js\?v=[^|"]+\|\/assets\/ror-week\.js\?v=[^|"]+\|/);
});

test('the story tile is live and describes the example summary it opens', () => {
  const t = tile(src('index.html'), 't-story');
  assert.ok(!/tag soon|coming soon/i.test(t));
  assert.match(t, /class="tag live">/);
  assert.ok(!/\$43|Five quick cards/.test(t));
  assert.match(t, /Six cards/);
  assert.ok(t.toLowerCase().includes(EN.ex.indexTitle.toLowerCase()), 'the tile names the first example card');
});

test('ror-places keeps week in the topics and has the Monday checkbox, off by default; setTopic is guarded', () => {
  const p = src('assets/ror-places.js');
  assert.match(p, /\{risk:true,news:false,week:false\}/);
  assert.match(p, /alWeek:'Weekly summary \(Monday morning\)'/);
  assert.match(p, /week:!!\(pushRec\.topics&&pushRec\.topics\.week\)/);
  assert.match(p, /RORPlaces=\{[^}]*setTopic:/);
  assert.match(p, /function setTopic\(name,on\)\{if\(state\.locked\|\|!pushOn\(\)\)/);
});

test('the server keeps the week topic, off unless asked', () => {
  const push = fs.readFileSync(path.join(__dirname, '..', '..', 'api', 'push.js'), 'utf8');
  assert.match(push, /week: b\.topics \? !!b\.topics\.week : false/);
});

test('ror-onboard records from the result paths, opens the summary, hooks the sealed store, and #week beats the signup prompt', () => {
  const o = src('assets/ror-onboard.js');
  assert.ok((o.match(/RORWeek\.record\(\)/g) || []).length >= 3);
  assert.match(o, /function openStories\(start,cards,opts\)/);
  assert.match(o, /\.t-story \.foot[\s\S]{0,120}RORWeek\.open/);
  assert.match(o, /\.hero \.story[\s\S]{0,160}RORWeek\.open\(\)/);
  assert.match(o, /state\.needsMigration&&!\/\(\^\|\[#&\]\)week/);
  assert.match(o, /window\.RORSealed\?window\.RORSealed\.create\(/);
});

test('the page part: records through sealed.update, asks the server for alerts only, marks examples, unlocks first', () => {
  const w = src('assets/ror-week.js');
  assert.match(w, /sealed\.update\('hist'/);
  assert.match(w, /'\/push\/week'/);
  assert.match(w, /ex-mark/);
  assert.match(w, /#week|location\.hash/);
  assert.ok(!/localStorage|navigator\.sendBeacon/.test(w));
  assert.match(w, /function openSummary\(\)\{\s*if\(state\.locked&&win\.RORLabs\.openUnlock\)\{win\.RORLabs\.openUnlock\(openSummary\)/);
  assert.match(w, /tileBody/);
  assert.match(w, /if\(c\.goal&&win\.RORStreak\)\{var G=goalBody\(bd\);/);
});

test('a stage-2 result the visitor chose not to keep is not written to the history', () => {
  const w = src('assets/ror-week.js');
  assert.match(w, /state\.s2Temp\?state\.r1/);
  assert.match(w, /fingerprint\(state\.s1,state\.s2Temp\?null:state\.s2\)/);
});

test('ror-actions exports addItem and CHECKS', () => {
  assert.match(src('assets/ror-actions.js'), /root\.RORActions = \{[^}]*addItem: addItem, CHECKS: CHECKS/);
});

test('the visit watcher: watchPosition while visible, clearWatch on hidden, 100 m accuracy, queued update', () => {
  const w = src('assets/ror-week.js');
  for (const re of [/watchPosition/, /clearWatch/, /visibilitychange/, /visibilityState/, /VISIT_MAX_ACCURACY=100/, /sealed\.update\('visits'/,
    /pure\.visitsOn=visitsOn/, /pure\.visitsOff=visitsOff/, /pure\.isVisitsOn=/, /pure\.visitsAvailable=/]) assert.match(w, re);
  assert.ok(!/sealed\.set\('visits'/.test(w));
});

test('hotspot-points.js is loaded on demand, never in the page’s load list', () => {
  assert.ok(!/hotspot-points/.test(src('index.html')));
  const w = src('assets/ror-week.js');
  assert.match(w, /POINTS_URL='\/assets\/hotspot-points\.js\?v=20261208j'/);
  assert.match(w, /createElement\('script'\)/);
});

test('the switch: exact copy, a link to the data sources, on and off through RORWeek, shown only when available', () => {
  const p = src('assets/ror-places.js');
  assert.ok(p.includes("visNote:'" + SWITCH_COPY.replace(/'/g, "\\'") + "'") || p.includes('visNote:"' + SWITCH_COPY + '"'));
  assert.ok(p.includes('/privacy.html#data-sources'));
  assert.match(p, /RORWeek\.visitsOn\(\)/);
  assert.match(p, /RORWeek\.visitsOff\(\)/);
  assert.match(p, /RW\.visitsAvailable\(\)/);
});

test('the switch is off by default and the offer can be closed for good', () => {
  const w = src('assets/ror-week.js');
  assert.match(w, /VISIT_KEY='ror-visits-on'/);
  assert.match(w, /ls\(VISIT_KEY\)===true/);
  assert.match(w, /OFFER_KEY='ror-visits-offer-closed'/);
  assert.match(w, /ls\(OFFER_KEY,true\)/);
  assert.match(w, /no:'No thanks'/);
});

test('delete-all clears the switch and the offer key; lock stops watching, unlock restarts', () => {
  const o = src('assets/ror-onboard.js');
  const i = o.indexOf("['ror-vault','ror-s1'");
  const list = o.slice(i, o.indexOf(']', i));
  assert.ok(list.includes("'ror-visits-on'") && list.includes("'ror-visits-offer-closed'"));
  const lock = o.slice(o.indexOf('function vaultLock()'), o.indexOf('\n', o.indexOf('function vaultLock()')));
  assert.match(lock, /RORWeek\.watchStop/);
  assert.ok(!/visitsOff/.test(lock), 'locking keeps the switch');
  const open = o.slice(o.indexOf('function vaultOpen('), o.indexOf('\n', o.indexOf('function vaultOpen(')));
  assert.match(open, /RORWeek\.watchStart/);
});

test('visits and history never go into a request, the backup, the vault blob or the pairing payload', () => {
  const o = src('assets/ror-onboard.js'), p = src('assets/ror-places.js'), w = src('assets/ror-week.js');
  for (const name of ['function backupData', 'function vaultWrite']) {
    const j = o.indexOf(name);
    assert.ok(j >= 0, name);
    const end = name === 'function vaultWrite' ? o.indexOf('function vaultCreate', j) : o.indexOf('\n', j);
    assert.ok(!/visits|ror-hist|sealed\.get/.test(o.slice(j, end)), name);
  }
  assert.ok(!p.split('\n').some((l) => /\bapi\(/.test(l) && /visit|hist/i.test(l)));
  const calls = w.match(/I\.api\([^)]*\)/g) || [];
  assert.deepStrictEqual(calls, ["I.api('/push/week',{endpoint:p.endpoint})"]);
});

test('privacy page: sent-alert record row, on-device history and visit log, dated notice', () => {
  const pr = src('privacy.html');
  assert.match(pr, /<tr><td>Sent-alert record<\/td>/);
  assert.ok(pr.includes('kept for 14 days'));
  assert.ok(pr.includes('the alert title as it was sent (for a family alert the title includes the family member’s name'), 'the stored title, with the member name in family titles');
  assert.ok(pr.includes('Your index history and, if you turn it on, your log of crash hotspots you passed'));
  assert.match(pr, /class="eff">[^<]*weekly summary[^<]*December 8, 2026|class="eff">[^<]*December 8, 2026[^<]*weekly summary/);
});

test('privacy page: the data sources note names FARS and the seven city datasets and carries the Chicago sentence verbatim', () => {
  const pr = src('privacy.html');
  const i = pr.indexOf('id="data-sources"');
  assert.ok(i >= 0);
  const note = pr.slice(i, pr.indexOf('</div>', i));
  for (const s of ['Fatality Analysis Reporting System (FARS)', 'Chicago', 'San Francisco', 'Austin', 'New York City', 'Washington, DC', 'Denver', 'Seattle']) assert.ok(note.includes(s), s);
  assert.ok(note.includes(CHICAGO), 'Chicago sentence, with its double spaces and curly apostrophe');
});

test('every ?v= in site/ is 20261208j and the cache is staywith-v50', () => {
  const vs = new Set();
  for (const f of walk(SITE).filter((x) => /\.(html|js)$/.test(x))) {
    for (const m of fs.readFileSync(f, 'utf8').matchAll(/\?v=([0-9a-z]{9,})/g)) vs.add(m[1]);
  }
  assert.deepStrictEqual([...vs], ['20261208j']);
  assert.ok(src('sw.js').includes("'staywith-v50'"));
});

/* the whole function bodies, not the first line: nothing about visits or the index history can leave the device through these */
function fnBody(text, name) {
  const i = text.indexOf('function ' + name + '(');
  assert.ok(i >= 0, name + ' exists');
  const open = text.indexOf('{', text.indexOf(')', i));
  let depth = 0, quote = null;
  for (let j = open; j < text.length; j++) {
    const c = text[j];
    if (quote) { if (c === String.fromCharCode(92)) j++; else if (c === quote) quote = null; continue; }
    if (c === '"' || c === "'") { quote = c; continue; }
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return text.slice(i, j + 1);
  }
  throw new Error(name + ' is not closed');
}
test('whole-body privacy check: hist and visits are absent from vaultWrite, backupData, placeList and syncSub', () => {
  const o = src('assets/ror-onboard.js'), p = src('assets/ror-places.js');
  const LEAK = /visits|\bhist\b|ror-hist|ror-visits|sealed\.(get|set|update)/;
  for (const [text, name] of [[o, 'vaultWrite'], [o, 'backupData'], [p, 'placeList'], [p, 'syncSub']]) {
    const body = fnBody(text, name);
    assert.ok(body.length > 60, name + ' body was read');
    assert.ok(!LEAK.test(body), name + ' must not carry visits or history');
  }
  assert.match(fnBody(p, 'syncSub'), /api\('\/push\/subscribe',\{sub:/);
  assert.match(fnBody(o, 'vaultWrite'), /s1:state\.s1|\{s1:/);
});

test('example risky card: the title count is the sum of the visits in its lines', () => {
  for (const ko of [true, false]) {
    const c = W.buildCards({ hasScore: false, ko, now: NOW }).find((x) => x.k === W.WORDS[ko ? 'ko' : 'en'].k.risky);
    const lines = c.d.split(' / ').map((l) => +l.split(' · ')[1].match(/\d+/)[0]);
    const total = lines.reduce((a, b) => a + b, 0);
    assert.strictEqual(+c.t.match(/\d+/)[0], total, c.t);
    assert.strictEqual(c.v, String(total));
  }
});
