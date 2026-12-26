'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const S = require('../../api/cohort-groups.js');
const G = require('../../site/assets/ror-group.js');
const E = require('../../api/engine.js');
const { AGE_BANDS } = require('../../api/cohort-ages.js');

const now = (r) => (/^[A-Z]{2}$/.test(r) ? [r] : r === '53033' ? ['WA', r] : []);
const rec = (band, region, occ, index, country) => ({ index_total: index === undefined ? 100 : index, ck: [country || 'US', band, region, occ].join('|') });
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i));

test('a group is a life stage, a place and a job; every one of them can be "all"', () => {
  const list = many(25, () => rec('25-34', '', 'it')).concat(many(25, () => rec('25-34', '', 'office')));
  const { groups } = S.groupStats(list, 'US', now);
  assert.deepEqual(Object.keys(groups).sort(), ['25-34||', '||'].sort(), 'each job group holds only 25');
  assert.equal(groups['25-34||'].n, 50);
});

test('49 people give nothing, and the number of people is rounded down to ten', () => {
  assert.deepEqual(S.groupStats(many(49, () => rec('85+', '', 'retired')), 'US', now), { groups: {} });
  const { groups } = S.groupStats(many(108, () => rec('45-54', '', 'self')).concat(many(3, () => rec('45-54', '', 'driving'))), 'US', now), sent = JSON.stringify(groups);
  assert.equal(groups['45-54||'].n, 110);
  assert.equal(groups['45-54||self'].n, 100);
  assert.ok(!sent.includes('driving') && !sent.includes('108') && !sent.includes('111'));
});

test('the nine deciles of the index, in whole numbers', () => {
  assert.deepEqual(S.groupStats(many(101, (i) => rec('55-64', '', 'home', 100 - i)), 'US', now).groups['55-64||home'].q, [10, 20, 30, 40, 50, 60, 70, 80, 90]);
});

test('a state is a group of its own; other countries and broken records do not count', () => {
  const list = many(50, () => rec('65-74', 'WA', 'home')).concat(many(20, () => rec('65-74', 'NY', 'home')), many(60, () => rec('65-74', '', 'home', 900, 'KR')), [null, {}, { ck: 'US|65-74||home', index_total: null }, rec('everyone', '', 'home')]);
  const { groups } = S.groupStats(list, 'US', now);
  assert.deepEqual(Object.keys(groups).sort(), ['65-74||', '65-74||home', '65-74|WA|', '65-74|WA|home', '||', '||home', '|WA|', '|WA|home'].sort());
  assert.deepEqual([groups['65-74||'].n, groups['65-74|WA|'].n], [70, 50]);
  assert.equal(groups['65-74||'].q[4], 100);
  assert.ok(!JSON.stringify(groups).includes('NY'), 'a small state is not even named');
  for (const c of ['', 'U', 'US|x', undefined]) assert.deepEqual(S.groupStats(list, c, now), { groups: {} });
});

test('a county counts in its state too; a small county is not even named', () => {
  const { groups } = S.groupStats(many(50, () => rec('35-44', '53033', 'it')).concat(many(20, () => rec('35-44', 'WA', 'it'))), 'US', now);
  assert.equal(groups['35-44|WA|it'].n, 70);
  assert.equal(groups['35-44|53033|it'].n, 50);
  assert.ok(!JSON.stringify(S.groupStats(many(49, () => rec('35-44', '53033', 'it')).concat(many(20, () => rec('35-44', 'WA', 'it'))), 'US', now)).includes('53033'));
});

test('a county and its state through the server; an unknown county is refused and a kept one stays', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cohort-county-')), port = 38000 + Math.floor(Math.random() * 900), base = 'http://127.0.0.1:' + port;
  const id = (i) => '22222222-2222-4222-8222-2222222222' + String(i).padStart(2, '0');
  fs.writeFileSync(path.join(dir, 'scores.json'), JSON.stringify(Object.fromEntries(many(49, (i) => [id(i), rec('25-34', '53033', 'it')]))));
  const child = spawn(process.execPath, [path.join(__dirname, '../../api/server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, PUSH_ADMIN_KEY: 'test-only-key' }, stdio: 'ignore' });
  t.after(() => child.kill());
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/health'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
  const s1 = { age: 30, sex: 'm', occ: 2, hours: 2, house: 1, income: 5200, health: 1, housing: 0, country: 'US', fx: 1 };
  const send = (region) => { const p = E.serverPayload(id(77), s1, E.stage1(s1)); p.cohort_key.region = region; return fetch(base + '/api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) }); };
  for (const bad of ['00000', '09001', '5303', 'King']) assert.equal((await send(bad)).status, 400, bad);
  assert.equal((await send('53033')).status, 200);
  const { groups } = await (await fetch(base + '/api/cohort/groups?country=US')).json();
  assert.ok(groups['25-34|53033|it'] && groups['25-34|WA|it'], Object.keys(groups).join());
});

test('the label holds the state found from the ZIP code, and none without one', () => {
  const s1 = { age: 40, sex: 'm', occ: 0, hours: 2, house: 1, income: 5200, health: 1, housing: 0, country: 'US', fx: 1 };
  const region = (extra) => { const a = Object.assign({}, s1, extra); return E.serverPayload('', a, E.stage1(a)).cohort_key.region; };
  assert.equal(region({ zip: '11201', us: { fips: '36047', name: 'Kings', st: 'NY', d: 0.4 } }), 'NY');
  assert.equal(region({ regionCat: 1 }), '');
  assert.ok(!JSON.stringify(E.serverPayload('', Object.assign({}, s1, { zip: '11201', us: { fips: '36047', name: 'Kings', st: 'NY', d: 0.4 } }), E.stage1(s1))).match(/11201|36047|Kings/));
});

test('a record saved under a former age band counts for every age only', () => {
  const { groups } = S.groupStats(many(50, () => rec('30-39', '', 'it')), 'US', now);
  assert.deepEqual(Object.keys(groups).sort(), ['||', '||it']);
});

test('the page and the server name the groups alike, and job groups are in the order of the engine\'s answers', () => {
  assert.deepEqual(G.STAGES, AGE_BANDS);
  assert.deepEqual(G.OCCS, S.OCCS);
  const s1 = (occ, age) => ({ sido: null, sgg: null, reg: 1, regionLabel: 'City', age, sex: 'm', occ, hours: 2, house: 1, income: 5200, health: 1, housing: 0, country: 'US', assets: { dep: 0, stock: 0, deriv: 0, coin: 0 } });
  const label = (occ, age) => E.serverPayload('', s1(occ, age), E.stage1(s1(occ, age))).cohort_key;
  S.OCCS.forEach((o, i) => assert.equal(label(i, 40).occ, o));
  for (const [age, stage] of [[15, '15-24'], [24, '15-24'], [25, '25-34'], [44, '35-44'], [45, '45-54'], [64, '55-64'], [65, '65-74'], [84, '75-84'], [85, '85+'], [99, '85+']]) assert.equal(label(0, age).age_band, stage, String(age));
});

test('GET /api/cohort/groups through the server; an erased record leaves at once', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cohort-groups-')), port = 39000 + Math.floor(Math.random() * 900), base = 'http://127.0.0.1:' + port;
  const id = (i) => '11111111-1111-4111-8111-1111111111' + String(i).padStart(2, '0');
  fs.writeFileSync(path.join(dir, 'scores.json'), JSON.stringify(Object.fromEntries(many(50, (i) => [id(i), rec('25-34', 'PR', 'it')]))));
  const child = spawn(process.execPath, [path.join(__dirname, '../../api/server.js')], { env: { ...process.env, PORT: String(port), DATA_DIR: dir, PUSH_ADMIN_KEY: 'test-only-key' }, stdio: 'ignore' });
  t.after(() => child.kill());
  const get = async (q) => (await fetch(base + '/api/cohort/groups' + q)).json();
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/health'); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
  assert.equal(Object.keys((await get('?country=US')).groups).length, 8);
  assert.deepEqual(await get('?country=KR'), { groups: {} });
  assert.deepEqual(await get(''), { groups: {} });
  await fetch(base + '/api/scores/' + id(0), { method: 'DELETE' });
  assert.deepEqual(await get('?country=US'), { groups: {} });
});
