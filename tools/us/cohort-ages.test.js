'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { ageMedians, MIN_GROUP } = require('../../api/cohort-ages.js');

const AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
function modules(m1) { const o = {}; AREAS.forEach(k => { o[k] = 10; }); o.M1 = m1; return o; }
function rec(country, band, m1) { return { index_total: 100, index_modules: modules(m1), ck: [country, band, 'CA', 'office'].join('|') }; }
function many(n, make) { return Array.from({ length: n }, (_, i) => make(i)); }

test('a group of 49 is left out entirely; a group of 50 is given with its middle figures', () => {
  assert.strictEqual(MIN_GROUP, 50);
  const records = many(49, i => rec('KR', '30-39', i)).concat(many(50, i => rec('KR', '40-49', i + 1)));
  const out = ageMedians(records, 'KR');
  assert.deepStrictEqual(Object.keys(out.bands), ['40-49']);
  assert.strictEqual(out.bands['40-49'].n, 50);
  assert.strictEqual(out.bands['40-49'].mi.M1, 25.5, 'the middle of 1..50');
  assert.strictEqual(out.bands['40-49'].mi.M2, 10);
  const sent = JSON.stringify(out);
  assert.ok(!sent.includes('30-39') && !sent.includes('"n":49'), 'not even the size of the small group is given');
});

test('countries are kept apart, whatever the region or job group', () => {
  const records = many(60, i => rec('KR', '40-49', 30)).concat(many(60, i => rec('US', '40-49', 90)));
  assert.strictEqual(ageMedians(records, 'KR').bands['40-49'].mi.M1, 30);
  assert.strictEqual(ageMedians(records, 'US').bands['40-49'].mi.M1, 90);
  assert.deepStrictEqual(ageMedians(records, 'JP'), { bands: {} });
  assert.deepStrictEqual(ageMedians(records, ''), { bands: {} });
  assert.deepStrictEqual(ageMedians(records, 'K'), { bands: {} }, 'a prefix of a country is not that country');
});

test('records that cannot be counted are skipped: an unknown age group, a missing or non-numeric area', () => {
  const broken = { index_total: 1, index_modules: { M1: 5 }, ck: 'KR|40-49|x|office' };
  const text = { index_total: 1, index_modules: Object.assign(modules(5), { M4: 'high' }), ck: 'KR|40-49|x|office' };
  const records = many(50, () => rec('KR', '40-49', 30)).concat([broken, text, null, {}], many(80, () => rec('KR', 'everyone', 1)));
  const out = ageMedians(records, 'KR');
  assert.deepStrictEqual(Object.keys(out.bands), ['40-49']);
  assert.strictEqual(out.bands['40-49'].n, 50);
  assert.strictEqual(out.bands['40-49'].mi.M1, 30);
});

/* ---- through the running server */
const PORT = 38000 + Math.floor(Math.random() * 900);
let child, dir;
function call(method, pathname, body, ip) {
  const data = body === undefined ? null : JSON.stringify(body);
  const headers = { 'X-Forwarded-For': ip || '198.51.100.40' };
  if (data) headers['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { let d = null; try { d = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { d = null; } resolve({ status: res.statusCode, data: d }); });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
function score(country, band, m1) {
  return { token: crypto.randomUUID(), stage: 1, index_total: 100, index_modules: modules(m1), index_band_95: [80, 125], factors: [],
    cohort_key: { country, age_band: band, region: 'CA', occ: 'office' }, data_completeness: 0.45, source_mode: 'local', versions: { engine: 'test' } };
}
test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cohort-ages-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: 'test-only-key' }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('GET /api/cohort/ages gives the age groups of 50 or more for one country, and nothing else', async () => {
  for (let i = 0; i < 50; i++) assert.strictEqual((await call('POST', '/api/scores', score('KR', '40-49', 40), '198.51.100.' + (i % 200))).status, 200);
  for (let i = 0; i < 49; i++) assert.strictEqual((await call('POST', '/api/scores', score('KR', '50-59', 70), '198.51.101.' + (i % 200))).status, 200);
  const r = await call('GET', '/api/cohort/ages?country=KR');
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(Object.keys(r.data.bands), ['40-49']);
  assert.strictEqual(r.data.bands['40-49'].n, 50);
  assert.strictEqual(r.data.bands['40-49'].mi.M1, 40);
  assert.deepStrictEqual((await call('GET', '/api/cohort/ages?country=US')).data, { bands: {} });
  assert.deepStrictEqual((await call('GET', '/api/cohort/ages')).data, { bands: {} });
  assert.deepStrictEqual((await call('GET', '/api/cohort/ages?country=' + encodeURIComponent('KR|40-49'))).data, { bands: {} });
});

test('an answer is kept for an hour, an empty one for a minute, and both are dropped when a record is erased', () => {
  const { cachedAges, CACHE_MS, EMPTY_CACHE_MS } = require('../../api/cohort-ages.js');
  let records = [], reads = 0, clock = 1000;
  const ages = cachedAges(() => { reads++; return records; }, () => clock);
  assert.deepStrictEqual(ages('KR'), { bands: {} });
  records = many(50, () => rec('KR', '40-49', 30));
  assert.deepStrictEqual(ages('KR'), { bands: {} }, 'an empty answer is kept briefly, so asking again costs nothing');
  assert.strictEqual(reads, 1);
  clock += EMPTY_CACHE_MS;
  assert.strictEqual(ages('KR').bands['40-49'].n, 50, 'the first group of 50 shows within a minute');
  records = records.concat(many(10, () => rec('KR', '40-49', 30)));
  assert.strictEqual(ages('KR').bands['40-49'].n, 50, 'kept');
  const before = reads;
  ages('KR'); ages('??'); ages(null);
  assert.strictEqual(reads, before, 'kept answers and refused countries read nothing');
  clock += CACHE_MS;
  assert.strictEqual(ages('KR').bands['40-49'].n, 60, 'read again after an hour');
  records = records.slice(0, 49);
  ages.forget();
  assert.deepStrictEqual(ages('KR'), { bands: {} }, 'after an erasure the group is counted again at once, and is now too small to give');
});

test('erasing a record takes a group that falls under 50 out of the answer straight away', async () => {
  const mine = score('KR', '20-29', 55);
  for (let i = 0; i < 49; i++) await call('POST', '/api/scores', score('KR', '20-29', 55), '198.51.102.' + (i % 200));
  await call('POST', '/api/scores', mine, '198.51.102.250');
  assert.strictEqual((await call('GET', '/api/cohort/ages?country=KR')).data.bands['20-29'], undefined, 'the earlier answer is still kept');
  assert.strictEqual((await call('DELETE', '/api/scores/' + mine.token)).status, 200);
  await call('POST', '/api/scores', mine, '198.51.102.250');
  assert.strictEqual((await call('DELETE', '/api/scores/' + score('KR', '20-29', 1).token)).data.deleted, false);
  const r = await call('GET', '/api/cohort/ages?country=KR');
  assert.strictEqual(r.data.bands['20-29'].n, 50, 'counted afresh after the erasure');
  assert.strictEqual((await call('DELETE', '/api/scores/' + mine.token)).data.deleted, true);
  assert.strictEqual((await call('GET', '/api/cohort/ages?country=KR')).data.bands['20-29'], undefined);
  assert.strictEqual((await call('GET', '/api/cohort/ages?country=KR')).data.bands['40-49'].n, 50, 'the other group is untouched');
});
