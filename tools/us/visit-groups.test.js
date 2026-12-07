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
const REGIONS = Object.keys(E.KR_REGIONS);
const G = GROUPS.make({ gradeOf: E.gradeOf, weightsOf, regions: REGIONS });
const at = (iso) => () => Date.parse(iso);
/* a visitor's result whose total and every type sit at the given index */
function raw(idx, over) {
  const mi = {}; for (const k of MODS) mi[k] = Math.round(W[k] * idx * 10) / 10;
  return Object.assign({ country: 'KR', region: '서울특별시', age: 47, idx, mi }, over || {});
}
function fresh(scores, nowFn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visit-groups-'));
  return { dir, v: VISITS.init(dir, { now: nowFn || at('2026-12-07T15:00:00Z'), tz: 'America/New_York', gradeOf: E.gradeOf, weightsOf, regions: REGIONS, scores: scores || (() => []) }) };
}
const q = (s) => new URLSearchParams(s);

test('a result is put in groups; the nine type indices are not kept', () => {
  const g = G.group(raw(120.4, { mi: Object.assign(raw(120).mi, { M4: 60 }) }));
  assert.strictEqual(g.c, 'KR');
  assert.strictEqual(g.r, '서울특별시');
  assert.strictEqual(g.age, 47);
  assert.strictEqual(g.a, '40-49');
  assert.strictEqual(g.s, 120, 'the index as a whole number');
  assert.strictEqual(g.g, E.gradeOf(120.4));
  assert.strictEqual(g.t, 'M4', 'the type that costs most');
  assert.strictEqual(g.M4, E.gradeOf(60 / W.M4));
  assert.ok(!('idx' in g) && !('mi' in g));
});

test('ages are banded the same way as the engine', () => {
  for (let age = 10; age <= 110; age++) assert.strictEqual(GROUPS.bandOfAge(age), E.ageBand(age), String(age));
});

test('strange values are not believed', () => {
  for (const bad of [null, 'x', raw(-5), raw(Infinity), raw(80, { age: 9 }), raw(80, { age: 47.5 }), raw(80, { age: '47' }),
    raw(80, { age: undefined, age_band: '41' }), raw(80, { country: 'korea' }), raw(80, { country: ['KR'] }), raw(80, { region: 5 }), raw(80, { mi: { M1: 5 } }),
    raw(80, { mi: Object.assign(raw(80).mi, { M3: -1 }) })]) assert.strictEqual(G.group(bad), null, JSON.stringify(bad));
  for (const odd of ['', 'New York', 'Evil Region', '서울특별시 ', '<script>', 'a|b', 'x'.repeat(41)]) {
    assert.strictEqual(G.group(raw(80, { region: odd })).r, '?', 'only a known 시·도 is kept as a region: ' + JSON.stringify(odd));
  }
  assert.strictEqual(GROUPS.make({ gradeOf: E.gradeOf, weightsOf }).group(raw(80)).r, '?', 'no list, no regions');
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
  assert.deepStrictEqual(r.by.a, { '40-49': 2, '20-29': 1 });
  assert.deepStrictEqual(r.months, ['2026-12']);
  assert.strictEqual(v.groups(v.query(q('source=visitors&month=2026-12&ageFrom=20&ageTo=30'))).n, 1);
  assert.strictEqual(v.groups(v.query(q('source=visitors&scoreFrom=120'))).n, 2, 'one end alone asks for that score exactly');
  assert.strictEqual(v.report().months[0].visits, 0, 'saying a group is not another visit');
  v.flush();
  const text = fs.readFileSync(path.join(dir, 'visits.json'), 'utf8');
  assert.ok(!/"idx"|"mi"|"M1":/.test(text), 'no index object on disk');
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
  assert.deepStrictEqual(page.groupOf(w), { country: 'KR', region: '서울특별시', age: 47, idx: 120, mi: raw(120).mi });
  assert.ok(G.group(page.groupOf(w)), 'what the browser sends is what the server takes');
  assert.strictEqual(page.groupOf({ RORLabs: { _: { state: Object.assign({}, st, { synced: null }) } } }), null, 'a score not kept on the server is not sent');
  assert.strictEqual(page.groupOf({ RORLabs: { _: { state: { s1: null, r1: null } } } }), null, 'no score, nothing to say');
  assert.strictEqual(page.groupOf({}), null);
});
