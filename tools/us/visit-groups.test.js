'use strict';
/* Visitors by group (2026-12-07): a browser whose score is kept on the server says once a month which groups it falls
   in (country, 시·도, age in years, the index as a whole number, its score band, the biggest risk type, and the band of
   each of the 9 risk types). The server keeps only how many fell in each combination; ages and scores can be asked
   for exactly or as a range, and periods as a month, a year or any months. The saved scores are grouped the same way. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const E = require('../../api/engine.js');
const GROUPS = require('../../api/visit-groups.js');
const VISITS = require('../../api/visits.js');
const page = require('../../site/assets/ror-visits.js');

const MODS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
/* rorlabs.ai has one set of weights; staywith.tech has one per country */
const weightsOf = (country) => (typeof E.weights === 'function' ? E.weights(country) : E.W);
const W = weightsOf('KR');
/* the known places, as the servers pass them: Korea's 시·도 and 시·군·구 from the engine; U.S. states and counties
   (api/us/counties.json: FIPS → [county, state]) */
const KOREA = GROUPS.koreaPlaces(E);
const US = GROUPS.usPlaces({ '36047': ['Kings', 'NY'], '36061': ['New York', 'NY'], '48201': ['Harris', 'TX'] });
const PLACES = { KR: KOREA, US };
const G = GROUPS.make({ gradeOf: E.gradeOf, weightsOf, regions: { KR: KOREA.regions, US: US.regions }, districts: { KR: KOREA.districts, US: US.districts } });
const at = (iso) => () => Date.parse(iso);
/* a visitor's result whose total and every type sit at the given index */
function raw(idx, over) {
  const mi = {}; for (const k of MODS) mi[k] = Math.round(W[k] * idx * 10) / 10;
  return Object.assign({ country: 'KR', region: '서울특별시', age: 47, idx, mi }, over || {});
}
function fresh(scores, nowFn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visit-groups-'));
  return { dir, v: VISITS.init(dir, { now: nowFn || at('2026-12-07T15:00:00Z'), tz: 'America/New_York', gradeOf: E.gradeOf, weightsOf, places: PLACES, scores: scores || (() => []) }) };
}
const q = (s) => new URLSearchParams(s);

test('a result is put in groups; the nine type indices are not kept', () => {
  const g = G.group(raw(120.4, { mi: Object.assign(raw(120).mi, { M4: 60 }) }));
  assert.strictEqual(g.c, 'KR');
  assert.strictEqual(g.r, '서울특별시');
  assert.strictEqual(g.age, 47);
  assert.strictEqual(g.a, '45-54');
  assert.strictEqual(g.s, 120, 'the index as a whole number');
  assert.strictEqual(g.g, E.gradeOf(120));
  assert.strictEqual(g.t, 'M4', 'the type that costs most');
  assert.strictEqual(g.M4, E.gradeOf(60 / W.M4));
  assert.ok(!('idx' in g) && !('mi' in g));
});

test('the score band is read from the rounded score, so a score and its band always agree', () => {
  const edge = G.group(raw(49.6));
  assert.strictEqual(edge.s, 50);
  assert.strictEqual(edge.g, E.gradeOf(50), 'score 50 is in the band that starts at 50');
  assert.notStrictEqual(edge.g, E.gradeOf(49.6));
  assert.strictEqual(G.group(raw(49.4)).g, E.gradeOf(49));
  const rows = [{ g: edge, n: 1 }];
  assert.strictEqual(G.count(rows, { g: E.gradeOf(50) }, { s: [50, 74] }).n, 1, 'a score range and its band pick the same people');
});

test('ages are banded the same way as the engine', () => {
  for (let age = 10; age <= 110; age++) assert.strictEqual(GROUPS.bandOfAge(age), E.ageBand(age), String(age));
  assert.deepStrictEqual([15, 24, 25, 34, 35, 44, 45, 54, 55, 64, 65, 74, 75, 84, 85, 110].map(GROUPS.bandOfAge),
    ['15-24', '15-24', '25-34', '25-34', '35-44', '35-44', '45-54', '45-54', '55-64', '55-64', '65-74', '65-74', '75-84', '75-84', '85+', '85+']);
});

test('groups stored under the bands of before 2026-12-26 are still read', () => {
  const old = G.keyOf(Object.assign({}, G.group(raw(80, { age: 47 })), { a: '40-49' }));
  assert.strictEqual(G.fromKey(old).a, '45-54', 'from the years of age kept beside it');
  assert.strictEqual(G.group(raw(80, { age: undefined, age_band: '40-49' })).a, '40-49', 'a saved score has no years of age, so its band stays');
});

test('strange values are not believed', () => {
  for (const bad of [null, 'x', raw(-5), raw(Infinity), raw(80, { age: 9 }), raw(80, { age: 47.5 }), raw(80, { age: '47' }),
    raw(80, { age: undefined, age_band: '41' }), raw(80, { country: 'korea' }), raw(80, { country: ['KR'] }), raw(80, { region: 5 }), raw(80, { mi: { M1: 5 } }),
    raw(80, { mi: Object.assign(raw(80).mi, { M3: -1 }) })]) assert.strictEqual(G.group(bad), null, JSON.stringify(bad));
  for (const odd of ['', 'New York', 'Evil Region', '서울특별시 ', '<script>', 'a|b', 'x'.repeat(41)]) {
    assert.strictEqual(G.group(raw(80, { region: odd })).r, '?', 'only a known 시·도 is kept as a region: ' + JSON.stringify(odd));
  }
  assert.strictEqual(GROUPS.make({ gradeOf: E.gradeOf, weightsOf }).group(raw(80)).r, '?', 'no list, no regions');
  assert.strictEqual(G.group(raw(80, { country: 'US', region: '서울특별시' })).r, '?', "a region counts only in its own country");
});

test('a U.S. visitor is counted by state and county; a county that is not in its state is not believed', () => {
  const us = (over) => raw(80, Object.assign({ country: 'US', region: 'NY', district: '36047' }, over));
  const g = G.group(us());
  assert.strictEqual(g.r, 'NY');
  assert.strictEqual(g.d, '36047', 'the county code, never a ZIP code');
  assert.strictEqual(G.group(us({ district: '48201' })).d, '?', 'Harris County is in Texas, not New York');
  assert.strictEqual(G.group(us({ region: 'ZZ' })).d, '?', 'no state, no county');
  for (const odd of ['10001', '3604', 'constructor', '__proto__', '', undefined]) assert.strictEqual(G.group(us({ district: odd })).d, '?', String(odd));
  assert.strictEqual(G.group(us({ district: 36047 })), null, 'a county is a code in words, not a number');
  assert.strictEqual(G.group(raw(80)).d, '?', 'a Korean visitor who gave no 시·군·구');
  const rows = [{ g, n: 2 }, { g: G.group(us({ district: '36061' })), n: 1 }, { g: G.group(us({ region: 'TX', district: '48201' })), n: 4 }];
  const all = G.count(rows, {});
  assert.deepStrictEqual(all.by.r, { NY: 3, TX: 4 });
  assert.deepStrictEqual(all.by.d, { '36047': 2, '36061': 1, '48201': 4 });
  assert.deepStrictEqual(all.labels.d, { '36047': { name: 'Kings, NY', r: 'NY' }, '36061': { name: 'New York, NY', r: 'NY' }, '48201': { name: 'Harris, TX', r: 'TX' } }, 'county names for the page');
  assert.strictEqual(G.count(rows, { r: 'NY', d: '36061' }).n, 1);
});

test('a Korean visitor is counted by 시·도 and 시·군·구; a 중구 is told apart by its 시·도', () => {
  const kr = (over) => raw(80, Object.assign({ region: '서울특별시', district: '서울특별시 중구' }, over));
  assert.strictEqual(G.group(kr()).d, '서울특별시 중구');
  assert.strictEqual(G.group(kr({ region: '부산광역시', district: '부산광역시 중구' })).d, '부산광역시 중구');
  assert.strictEqual(G.group(kr({ district: '부산광역시 중구' })).d, '?', 'a 시·군·구 of another 시·도 is not believed');
  assert.strictEqual(G.group(kr({ district: '중구' })).d, '?', 'the bare name is not enough');
  assert.strictEqual(G.group(kr({ region: '경기도', district: '경기도 수원시' })).d, '경기도 수원시');
  const rows = [{ g: G.group(kr()), n: 2 }, { g: G.group(kr({ region: '부산광역시', district: '부산광역시 중구' })), n: 1 }];
  assert.deepStrictEqual(G.count(rows, {}).by.d, { '서울특별시 중구': 2, '부산광역시 중구': 1 });
  assert.deepStrictEqual(G.count(rows, {}).labels.d['부산광역시 중구'], { name: '부산광역시 중구', r: '부산광역시' });
  assert.strictEqual(Object.keys(KOREA.districts).length, 229, "every 시·군·구 the engine knows");
  assert.strictEqual(KOREA.regions.length, 17);
  assert.deepStrictEqual(GROUPS.usPlaces({ '36047': ['Kings', 'NY'], bad: ['x', 'NY'], '99999': ['x', 'zz'] }), { regions: ['NY'], districts: { '36047': ['Kings', 'NY'] } }, 'only well-formed counties');
});

test('a count kept before counties were counted still reads, as an unknown county', () => {
  const g = G.group(raw(120));
  const old = G.keyOf(g).split('|').slice(0, -1).join('|');
  assert.deepStrictEqual(G.fromKey(old), Object.assign({}, g, { d: '?' }));
  assert.deepStrictEqual(G.fromKey(G.keyOf(g)), g);
});

test('groups can be counted alone, combined, and by exact or ranged age and score', () => {
  const rows = [
    { g: G.group(raw(40, { age: 24 })), n: 2 },
    { g: G.group(raw(120, { age: 32 })), n: 3 },
    { g: G.group(raw(130, { region: '부산광역시', age: 45 })), n: 5 },
  ];
  const all = G.count(rows, {});
  assert.strictEqual(all.total, 10);
  assert.deepStrictEqual(all.by.r, { '서울특별시': 5, '부산광역시': 5 });
  assert.deepStrictEqual(all.stats.age, { min: 24, median: 32, max: 45, known: 10 }, 'the lower middle when it falls between two');
  assert.deepStrictEqual(all.stats.s, { min: 40, median: 120, max: 130, known: 10 });
  assert.strictEqual(G.count(rows, { r: '서울특별시', g: E.gradeOf(120) }).n, 3);
  assert.strictEqual(G.count(rows, {}, { age: [24, 32] }).n, 5, 'ages 24 to 32');
  assert.strictEqual(G.count(rows, {}, { age: [32, 32] }).n, 3, 'exactly 32');
  assert.strictEqual(G.count(rows, { r: '서울특별시' }, { s: [100, 200] }).n, 3, 'Seoul, scores 100 to 200');
  assert.strictEqual(G.count(rows, { M1: E.gradeOf(40) }).n, 2, 'a type band can be a condition too');
  assert.deepStrictEqual(all.values.r, ['부산광역시', '서울특별시'], 'every value in the source, for the filter lists');
  assert.throws(() => G.count(rows, { zz: 'a' }), /filter/);
  assert.throws(() => G.count(rows, {}, { age: [40, 30] }), /range/);
  assert.throws(() => G.count(rows, {}, { height: [1, 2] }), /range/);
});

test('a visitor says its groups once a month; the totals keep combinations, never the type indices', () => {
  const { dir, v } = fresh();
  assert.deepStrictEqual(v.note({ group: raw(120) }, '1.1.1.1'), { ok: true, counted: true });
  v.note({ group: raw(120) }, '1.1.1.2');
  v.note({ group: raw(40, { age: 24 }) }, '1.1.1.3');
  const r = v.groups({ source: 'visitors', from: '2026-12', to: '2026-12' });
  assert.strictEqual(r.n, 3);
  assert.deepStrictEqual(r.by.a, { '45-54': 2, '15-24': 1 });
  assert.deepStrictEqual(r.months, ['2026-12']);
  assert.strictEqual(v.groups(v.query(q('source=visitors&month=2026-12&ageFrom=20&ageTo=30'))).n, 1);
  assert.strictEqual(v.groups(v.query(q('source=visitors&scoreFrom=120'))).n, 2, 'one end alone asks for that score exactly');
  assert.deepStrictEqual(v.report().months, [], 'saying a group is not another visit');
  v.flush();
  const text = fs.readFileSync(path.join(dir, 'visit-groups', '2026-12.json'), 'utf8');
  assert.ok(!/"idx"|"mi"|"M1":/.test(text), 'no index object on disk');
  assert.strictEqual(JSON.parse(text).kinds, 2);
});

test("each month's groups are kept in a file of their own, so a busy month never rewrites the others", () => {
  let t = Date.parse('2026-11-10T15:00:00Z');
  const { dir, v } = fresh(null, () => t);
  v.note({ group: raw(120) }, '1.1.1.1');
  v.flush();
  const nov = path.join(dir, 'visit-groups', '2026-11.json');
  const before = fs.statSync(nov).mtimeMs, text = fs.readFileSync(nov, 'utf8');
  t = Date.parse('2026-12-07T15:00:00Z');
  fs.utimesSync(nov, new Date(0), new Date(0));
  v.note({ group: raw(40, { age: 24 }) }, '1.1.1.2');
  v.note({ visit: true }, '1.1.1.2');
  v.flush();
  assert.strictEqual(fs.statSync(nov).mtimeMs, 0, 'November is not written in December');
  assert.strictEqual(fs.readFileSync(nov, 'utf8'), text);
  assert.ok(before > 0);
  assert.ok(!/groups/.test(fs.readFileSync(path.join(dir, 'visits.json'), 'utf8')), 'the visit totals hold no groups');
  /* a server started again reads the months from their files */
  const again = VISITS.init(dir, { now: () => t, tz: 'America/New_York', gradeOf: E.gradeOf, weightsOf, places: PLACES });
  assert.strictEqual(again.groups(again.query(q('source=visitors&year=2026'))).n, 2);
  assert.deepStrictEqual(again.groups({ source: 'visitors' }).months, ['2026-11', '2026-12']);
});

test('groups kept in the visit totals before they had files of their own are moved out, once', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visit-groups-'));
  const key = G.keyOf(G.group(raw(120)));
  fs.writeFileSync(path.join(dir, 'visits.json'), JSON.stringify({ days: {}, months: { '2026-12': { active: 1, fresh: 1, app: 0, since: {}, visits: 1, optout: 0, visitDays: 1, nth: {}, groups: { [key]: 3 }, groupKinds: 1, groupsOver: 2 } } }));
  const open = () => VISITS.init(dir, { now: at('2026-12-07T15:00:00Z'), tz: 'America/New_York', gradeOf: E.gradeOf, weightsOf, places: PLACES });
  const v = open();
  const r = v.groups({ source: 'visitors' });
  assert.deepStrictEqual([r.n, r.notCounted], [3, 2]);
  v.flush();
  const main = JSON.parse(fs.readFileSync(path.join(dir, 'visits.json'), 'utf8'));
  assert.ok(!('groups' in main.months['2026-12']) && !('groupKinds' in main.months['2026-12']), 'moved out of the totals');
  assert.strictEqual(main.months['2026-12'].visits, 1, 'the visit totals stay');
  assert.strictEqual(open().groups({ source: 'visitors' }).n, 3, 'opened again: not moved twice');
});

test('in a 시·군·구 or county, 1 to 4 people are shown only as "under 5", never with their ages and scores', () => {
  const { v } = fresh();
  const kr = (district, age, idx) => raw(idx || 80, { region: '서울특별시', district: '서울특별시 ' + district, age });
  let ip = 0;
  const say = (g) => v.note({ group: g }, '10.0.0.' + (++ip));
  for (let i = 0; i < 6; i++) say(kr('중구', 26 + i));
  say(kr('종로구', 71, 300));
  const all = v.groups({ source: 'visitors' });
  assert.strictEqual(all.minCell, 5);
  assert.strictEqual(all.n, 7, 'a 시·도 or the whole is shown as it is');
  assert.strictEqual(all.by.d['서울특별시 종로구'], null, 'one person in 종로구: under 5');
  assert.strictEqual(all.by.d['서울특별시 중구'], null, '중구 is hidden too, or 7 less 6 would give 종로구');
  assert.strictEqual(all.by.r['서울특별시'], 7);
  const one = v.groups(v.query(q('source=visitors&d=' + encodeURIComponent('서울특별시 종로구'))));
  assert.strictEqual(one.n, null, 'how many: under 5');
  assert.strictEqual(one.small, true);
  assert.strictEqual(one.stats.age, null, "no lowest or highest age: it would be that person's age");
  assert.strictEqual(one.stats.s, null);
  assert.ok(Object.values(one.by).every(b => Object.values(b).every(x => x === null)), 'every spread: under 5');
  const six = v.groups(v.query(q('source=visitors&d=' + encodeURIComponent('서울특별시 중구'))));
  assert.strictEqual(six.n, 6);
  assert.ok(six.stats.age, 'six people: their ages may be summed up');
  assert.strictEqual(six.by.a['25-34'], 6);
  assert.ok(Object.values(six.by).every(b => Object.values(b).every(x => x === null || x >= 5)), 'a spread inside it: under 5 when small');
  const narrow = v.groups(v.query(q('source=visitors&ageFrom=31&d=' + encodeURIComponent('서울특별시 중구'))));
  assert.strictEqual(narrow.n, null, 'one age in 중구: under 5 too');
  assert.strictEqual(v.groups(v.query(q('source=visitors&d=%3F'))).small, undefined, 'the unknown district is no small area');
});

test('a hidden count cannot be worked out by taking the others from the total', () => {
  const { v } = fresh();
  const kr = (district, age) => raw(80, { region: '서울특별시', district: district && '서울특별시 ' + district, age });
  let ip = 0;
  const say = (g) => v.note({ group: g }, '10.0.0.' + (++ip));
  for (let i = 0; i < 6; i++) say(kr('중구', 26 + i));
  say(kr('중구', 47));
  say(kr('종로구', 71));
  for (let i = 0; i < 8; i++) say(kr('강남구', 52));
  say(kr(undefined, 40)); say(kr(undefined, 41));
  say(raw(80, { region: '부산광역시', district: '부산광역시 중구', age: 33 }));
  for (let i = 0; i < 9; i++) say(raw(80, { region: '부산광역시', district: '부산광역시 해운대구', age: 33 }));
  /* every table: what is hidden, and whether the hidden ones could still be told apart */
  const safe = (cells, total, label) => {
    const hid = Object.keys(cells).filter(k => cells[k] === null);
    if (!hid.length) return;
    const left = total - Object.keys(cells).reduce((s, k) => s + (cells[k] || 0), 0);
    assert.ok(hid.length >= 2, label + ': one hidden cell alone would be the total less the rest');
    assert.ok(left >= 5 && left > hid.length, label + ': the hidden ones together (' + left + ') give nobody away');
  };
  const all = v.groups({ source: 'visitors' });
  assert.strictEqual(all.by.r['서울특별시'], 18, 'a 시·도 is shown as it is');
  assert.strictEqual(all.by.d['서울특별시 종로구'], null);
  assert.strictEqual(all.by.d['서울특별시 중구'], null, 'the smallest one beside it is hidden with it');
  assert.strictEqual(all.by.d['서울특별시 강남구'], 8, 'the rest stay');
  assert.strictEqual(all.by.d['?'], 2, 'no 시·군·구 is no small area');
  assert.strictEqual(all.by.d['부산광역시 중구'], null);
  assert.strictEqual(all.by.d['부산광역시 해운대구'], null, 'each 시·도 hides its own: 부산 10 less 해운대구 9 would give 중구');
  const seoul = v.groups(v.query(q('source=visitors&r=' + encodeURIComponent('서울특별시'))));
  assert.strictEqual(seoul.n, 18);
  safe(seoul.by.d, seoul.n, '시·군·구 in 서울, the unknown one counted in');
  assert.strictEqual(seoul.by.d['서울특별시 강남구'], 8);
  const jung = v.groups(v.query(q('source=visitors&d=' + encodeURIComponent('서울특별시 중구'))));
  assert.strictEqual(jung.n, 7);
  assert.strictEqual(jung.by.a['45-54'], null, 'one person in their 40s');
  assert.strictEqual(jung.by.a['25-34'], null, 'hidden too, or 7 less 6 would give the one in their 40s');
  for (const k of Object.keys(jung.by)) safe(jung.by[k], jung.n, '중구 by ' + k);
  for (const k of Object.keys(seoul.by)) if (k !== 'd') assert.ok(Object.values(seoul.by[k]).every(x => x !== null), 'a 시·도 hides nothing else');
  const page = fs.readFileSync(path.join(__dirname, '../../site/assets/visits-admin.js'), 'utf8');
  assert.ok(!/under: '5명 미만'/.test(page) && !/under: 'under 5'/.test(page), 'a cell hidden beside a small one may hold 5 or more: one word for both');
});

test('a period is a month, a year, or any months added together', () => {
  let t = Date.parse('2026-11-10T15:00:00Z');
  const { v } = fresh(null, () => t);
  v.note({ group: raw(120) }, '1.1.1.1');
  t = Date.parse('2026-12-07T15:00:00Z');
  v.note({ group: raw(120) }, '1.1.1.1');
  v.note({ group: raw(40, { age: 24 }) }, '1.1.1.2');
  assert.strictEqual(v.groups(v.query(q('source=visitors'))).n, 2, 'the latest month by default');
  assert.strictEqual(v.groups(v.query(q('source=visitors&month=2026-11'))).n, 1);
  assert.strictEqual(v.groups(v.query(q('source=visitors&year=2026'))).n, 3, 'someone in two months counts twice');
  const r = v.groups(v.query(q('source=visitors&from=2026-11&to=2026-12')));
  assert.deepStrictEqual([r.from, r.to, r.n], ['2026-11', '2026-12', 3]);
  assert.strictEqual(v.groups(v.query(q('source=visitors&year=2025'))).n, 0);
  assert.throws(() => v.groups(v.query(q('source=visitors&from=2026-12&to=2026-11'))), /period/);
  assert.throws(() => v.groups(v.query(q('source=visitors&from=soon'))), /month/);
  assert.throws(() => v.query(q('year=20x6')), /year/);
});

test('a group ping that is wrong or from a browser that asks not to be tracked is not counted', () => {
  const { v } = fresh();
  assert.strictEqual(v.note({ group: { idx: 'x' } }, '1.1.1.1').error, 'group');
  assert.strictEqual(v.note({ group: raw(80) }, '1.1.1.1', { optout: true }).counted, false);
  assert.strictEqual(v.groups({ source: 'visitors' }).n, 0);
  const noEngine = VISITS.init(fs.mkdtempSync(path.join(os.tmpdir(), 'visit-groups-')), { now: at('2026-12-07T15:00:00Z') });
  assert.strictEqual(noEngine.note({ group: raw(80) }, '1.1.1.1').error, 'group');
});

test('one address cannot fill the groups', () => {
  const { v } = fresh();
  let counted = 0;
  for (let i = 0; i < VISITS.PER_ADDRESS_PER_DAY + 10; i++) if (v.note({ group: raw(80) }, '203.0.113.9').counted) counted++;
  assert.strictEqual(counted, VISITS.PER_ADDRESS_PER_DAY);
});

test('the saved scores are grouped the same way, by the month they were saved, without exact ages', () => {
  const rec = (idx, ck, at2) => ({ index_total: idx, index_modules: raw(idx).mi, ck, updated_at: at2 });
  const { v } = fresh(() => [rec(120, 'KR|40-49|서울특별시|office', '2026-12-03T01:00:00Z'), rec(40, 'KR|20-29|부산광역시|it', '2026-11-20T01:00:00Z'), { index_total: 'bad', ck: 'x' }]);
  const r = v.groups({ source: 'scores' });
  assert.strictEqual(r.n, 2, 'every saved score when no period is given');
  assert.deepStrictEqual(r.by.r, { '서울특별시': 1, '부산광역시': 1 });
  assert.strictEqual(r.stats.age, null, 'saved scores hold the age band only');
  assert.strictEqual(v.groups(v.query(q('source=scores&month=2026-11'))).n, 1);
  assert.strictEqual(v.groups(v.query(q('source=scores&scoreFrom=100&scoreTo=200'))).n, 1);
  assert.strictEqual(v.groups(v.query(q('source=scores&a=20-29'))).n, 1);
  assert.throws(() => v.groups(v.query(q('source=scores&ageFrom=30'))), /age/);
  assert.throws(() => v.groups({ source: 'elsewhere' }), /source/);
});

/* ---- the browser side ---- */
test('a group said while the visit was on its way is not forgotten, so it is never sent twice in a month', () => {
  const save = { last: '2026-12-07', since: '2026-11', n: 2 };
  assert.deepStrictEqual(page.keepSaid({ last: '2026-12-01', since: '2026-11', n: 1, gm: '2026-12' }, save), Object.assign({}, save, { gm: '2026-12' }));
  assert.strictEqual(page.keepSaid({ last: '2026-11-30', gm: '2026-11' }, save), save, "last month's mark is let go");
  assert.strictEqual(page.keepSaid(null, save), save);
  assert.ok(!('gm' in save), 'what was to be saved is not changed');
});

test('the day count keeps the month the groups were said, and lets it go in a new month', () => {
  assert.strictEqual(page.decide({ last: '2026-12-01', since: '2026-11', n: 3, gm: '2026-12' }, '2026-12-07').save.gm, '2026-12');
  assert.strictEqual(page.decide({ last: '2026-12-07', since: '2026-11', n: 3, gm: '2026-12' }, '2026-12-07').save.gm, '2026-12');
  assert.ok(!('gm' in page.decide({ last: '2026-11-30', since: '2026-11', n: 3, gm: '2026-11' }, '2026-12-01').save));
});

test('the browser sends its groups only for a score kept on the server, and never its token', () => {
  const st = { s1: { age: 47, sido: '서울특별시', country: 'KR' }, r1: { idx: 120, mi: raw(120).mi, top: ['M1'], shares: { M1: 0.2 }, stage: 1 }, synced: { t: 1, stage: 1 }, token: 'secret' };
  const w = { RORLabs: { _: { state: st } } };
  /* staywith.tech takes no Korean address (2026-12-08): a Korean answer's groups go without its 시·도 or 시·군·구 */
  assert.deepStrictEqual(page.groupOf(w), { country: 'KR', region: '', age: 47, idx: 120, mi: raw(120).mi }, 'no 시·도, none sent');
  const krSt = Object.assign({}, st, { s1: { age: 47, sido: '부산광역시', sgg: '중구', country: 'KR' } });
  assert.ok(!/부산|중구/.test(JSON.stringify(page.groupOf({ RORLabs: { _: { state: krSt } } }))), 'no 시·군·구 either');
  const usSt = Object.assign({}, st, { s1: { age: 52, country: 'US', zip: '11201', us: { fips: '36047', name: 'Kings', st: 'NY', d: 0.4 } } });
  const usG = page.groupOf({ RORLabs: { _: { state: usSt } } });
  assert.deepStrictEqual(usG, { country: 'US', region: 'NY', district: '36047', age: 52, idx: 120, mi: raw(120).mi }, 'state and county code, never the ZIP code');
  assert.ok(!JSON.stringify(usG).includes('11201'));
  assert.ok(G.group(page.groupOf(w)), 'what the browser sends is what the server takes');
  assert.strictEqual(page.groupOf({ RORLabs: { _: { state: Object.assign({}, st, { synced: null }) } } }), null, 'a score not kept on the server is not sent');
  assert.strictEqual(page.groupOf({ RORLabs: { _: { state: { s1: null, r1: null } } } }), null, 'no score, nothing to say');
  assert.strictEqual(page.groupOf({}), null);
});

test('a saved score with a county falls in that county and its state, one with a state in the state only', () => {
  const r = raw(100), rec = (place) => ({ ck: ['US', '45-54', place, 'office'].join('|'), index_total: r.idx, index_modules: r.mi });
  const at = (place) => { const g = G.fromScore(rec(place)); return [g.r, g.d]; };
  assert.deepStrictEqual(at('36047'), ['NY', '36047']);
  assert.strictEqual(at('NY')[0], 'NY');
  assert.notStrictEqual(at('NY')[1], '36047');
  assert.notStrictEqual(at('99999')[0], '99999');
});
