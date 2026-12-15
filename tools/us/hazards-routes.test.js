'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 40000 + Math.floor(Math.random() * 900);
const KEY = 'test-only-key';
const SITE = 'https://staywith.tech';
const ADMIN = { 'X-Admin-Key': KEY };
let child, dir;

/* the answer as bytes, with its headers; `data` is the parsed JSON when it is JSON */
function call(method, pathname, opts) {
  const o = opts || {};
  const body = o.body === undefined ? null : JSON.stringify(o.body);
  const headers = Object.assign({ 'X-Forwarded-For': o.ip || '198.51.100.70' }, o.origin === false ? {} : { Origin: SITE }, o.headers || {});
  if (body) headers['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { const raw = Buffer.concat(chunks); let data = null; try { data = JSON.parse(raw.toString('utf8')); } catch (e) { data = null; } resolve({ status: res.statusCode, headers: res.headers, raw, data }); });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}
const post = (pathname, body, opts) => call('POST', pathname, Object.assign({ body }, opts || {}));
let people = 0;
/* a new account from its own address; the token is a test value */
async function person(id) {
  const account = { id, token: 'hazard-test-token-' + String(++people).padStart(8, '0') };
  const made = await post('/api/account/register', Object.assign({ terms: true }, account), { ip: '203.0.113.' + (100 + people) });
  assert.strictEqual(made.status, 200, JSON.stringify(made.data));
  return account;
}
function seg(marker, bytes) { const len = bytes.length + 2; return Buffer.concat([Buffer.from([0xFF, marker, len >> 8, len & 255]), Buffer.from(bytes)]); }
function jpeg(pad) {
  return Buffer.concat([Buffer.from([0xFF, 0xD8]), seg(0xE1, Buffer.from('Exif\0\0GPS-here', 'latin1')), seg(0xDB, Buffer.alloc(pad || 8, 7)), seg(0xC0, Buffer.from([8, 0, 16, 0, 16, 1, 1, 0x11, 0])), seg(0xDA, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([0x11, 0x22, 0xFF, 0xD9])]);
}
async function upload(account) {
  const r = await post('/api/hazards/photo', { account, agree: true, image: jpeg().toString('base64') });
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  return r.data.photo;
}
const SPOT = { kind: 'road', text: 'A deep pothole in the right lane.', lat: 34.05223, lon: -118.24368, county: '06037' };
async function spot(account, over) {
  const r = await post('/api/hazards', Object.assign({ account, agree: true }, SPOT, { photos: [await upload(account)] }, over || {}));
  assert.strictEqual(r.status, 200, JSON.stringify(r.data));
  return r.data.spot;
}

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hazard-routes-'));
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: KEY, FEED_FRESH_MS: '0', OPERATOR_EMAIL: '', RESEND_API_KEY: '' });
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('anyone reads the spots, the ranking and a county, with no sign-in and from any origin', async () => {
  assert.deepStrictEqual((await call('GET', '/api/hazards', { origin: false })).data, { items: [], next: null });
  assert.deepStrictEqual((await call('GET', '/api/hazards/rank', { origin: false })).data, { posted: [], open: [] });
  const c = await call('GET', '/api/hazards/county/06037', { origin: false });
  assert.deepStrictEqual([c.status, c.data.name, c.data.state, c.data.spots], [200, 'Los Angeles', 'CA', 0]);
  assert.strictEqual((await call('GET', '/api/hazards/county/99999', { origin: false })).status, 404);
});

test('writing needs the site as origin and a real account', async () => {
  const ann = await person('Ann_Haz');
  const image = jpeg().toString('base64');
  assert.deepStrictEqual((await post('/api/hazards/photo', { account: ann, agree: true, image }, { origin: false })).data, { error: 'origin' });
  assert.deepStrictEqual((await post('/api/hazards/photo', { agree: true, image })).data, { error: 'account' });
  assert.strictEqual((await post('/api/hazards/photo', { account: { id: ann.id, token: 'wrong-token-wrong-token-1' }, agree: true, image })).status, 403);
  for (const route of ['/api/hazards', '/api/hazards/agree', '/api/hazards/fixed', '/api/hazards/flag', '/api/hazards/delete']) {
    assert.strictEqual((await post(route, { account: ann, id: 'x' }, { origin: false })).status, 403, route);
    assert.deepStrictEqual((await post(route, { id: 'x' })).data, { error: 'account' }, route);
  }
});

test('a photo goes up, a spot is posted with it, and the photo is served as a plain image without its hidden data', async () => {
  const bo = await person('Bo_Haz');
  assert.deepStrictEqual((await post('/api/hazards/photo', { account: bo, image: jpeg().toString('base64') })).data, { error: 'consent' });
  assert.strictEqual((await post('/api/hazards/photo', { account: bo, agree: true, image: Buffer.from('<script>').toString('base64') })).status, 400);
  const s = await spot(bo);
  assert.strictEqual(s.countyName, 'Los Angeles');
  const listed = (await call('GET', '/api/hazards?county=06037', { origin: false })).data.items;
  assert.strictEqual(listed[0].id, s.id);
  const p = await call('GET', '/api/hazards/photo/' + s.photos[0], { origin: false });
  assert.strictEqual(p.status, 200);
  assert.strictEqual(p.headers['content-type'], 'image/jpeg');
  assert.strictEqual(p.headers['x-content-type-options'], 'nosniff');
  assert.strictEqual(p.headers['content-security-policy'], "default-src 'none'; sandbox");
  assert.deepStrictEqual([...p.raw.subarray(0, 2)], [0xFF, 0xD8]);
  assert.ok(!p.raw.toString('latin1').includes('Exif'));
  for (const bad of ['0000000000000000.jpg', '..%2Ffeed.json', 'x.png']) assert.strictEqual((await call('GET', '/api/hazards/photo/' + bad, { origin: false })).status, 404, bad);
});

test('a photo larger than the limit gets a clear answer, not a dropped line', async () => {
  const cy = await person('Cy_Haz');
  const big = Buffer.concat([Buffer.from([0xFF, 0xD8]), ...Array.from({ length: 11 }, () => seg(0xDB, Buffer.alloc(60000, 7))), seg(0xDA, Buffer.from([1])), Buffer.from([0xFF, 0xD9])]);
  const r = await post('/api/hazards/photo', { account: cy, agree: true, image: big.toString('base64') });
  assert.deepStrictEqual([r.status, r.data], [413, { error: 'large' }]);
});

test('agree, fixed, flag and delete answer as the module does; the county file is a download', async () => {
  const di = await person('Di_Haz'), ed = await person('Ed_Haz');
  const s = await spot(di, { lat: 37.7749, lon: -122.4194, county: '06075', text: '=cmd is a formula-looking description' });
  assert.deepStrictEqual((await post('/api/hazards/agree', { account: di, id: s.id })).data, { error: 'own' });
  assert.strictEqual((await post('/api/hazards/agree', { account: di, id: s.id })).status, 403);
  assert.deepStrictEqual((await post('/api/hazards/agree', { account: ed, id: s.id })).data, { ok: true, on: true, count: 1 });
  assert.deepStrictEqual((await post('/api/hazards/fixed', { account: ed, id: s.id })).data, { ok: true, on: true, count: 1 });
  assert.deepStrictEqual((await post('/api/hazards/flag', { account: ed, id: s.id })).data, { ok: true }, 'the flagger is not told whether theirs was the first');
  assert.strictEqual((await post('/api/hazards/agree', { account: ed, id: 'ffffffffffff' })).status, 404);
  assert.deepStrictEqual((await post('/api/hazards/mine', { account: ed })).data, { ok: true, spots: [], agree: [s.id], fixed: [s.id] });
  assert.deepStrictEqual((await post('/api/hazards/mine', { account: di })).data.spots, [s.id]);
  assert.strictEqual((await post('/api/hazards/mine', { account: { id: 'Nobody_Haz', token: 'x' } })).status, 403);
  const shot = await call('GET', '/api/hazards/photo/' + s.photos[0], { origin: false });
  assert.strictEqual(shot.headers['cache-control'], 'public, max-age=300', 'a deleted photo is not kept by browsers for long');
  const csv = await call('GET', '/api/hazards/county/06075.csv', { origin: false });
  assert.strictEqual(csv.status, 200);
  assert.match(csv.headers['content-type'], /^text\/csv/);
  assert.match(csv.headers['content-disposition'], /^attachment; filename="hazards-06075\.csv"$/);
  assert.ok(csv.raw.toString('utf8').includes('"\'=cmd is a formula-looking description"'));
  assert.strictEqual((await call('GET', '/api/hazards/county/99999.csv', { origin: false })).status, 404);
  assert.strictEqual((await post('/api/hazards/delete', { account: ed, id: s.id })).status, 403);
  assert.deepStrictEqual((await post('/api/hazards/delete', { account: di, id: s.id })).data, { ok: true });
  assert.strictEqual((await call('GET', '/api/hazards/photo/' + s.photos[0], { origin: false })).status, 404);
});

test('the operator page needs the key; it shows flags and can remove a spot', async () => {
  const fa = await person('Fa_Haz'), gu = await person('Gu_Haz');
  const s = await spot(fa, { lat: 40.7128, lon: -74.006, county: '36061' });
  await post('/api/hazards/flag', { account: gu, id: s.id });
  assert.strictEqual((await call('GET', '/api/hazards/admin', { ip: '198.51.100.71' })).status, 403);
  const adm = await call('GET', '/api/hazards/admin', { headers: ADMIN });
  assert.strictEqual(adm.status, 200);
  const row = adm.data.flagged.find(x => x.id === s.id);
  assert.strictEqual(row.flags, 1);
  assert.match(row.key, /^[0-9a-f]{64}$/);
  assert.strictEqual(typeof adm.data.stats.spots, 'number');
  assert.strictEqual((await post('/api/hazards/decide', { action: 'remove', id: s.id }, { ip: '198.51.100.72' })).status, 403);
  assert.deepStrictEqual((await post('/api/hazards/decide', { action: 'remove', id: s.id }, { headers: ADMIN })).data, { ok: true });
  assert.deepStrictEqual((await call('GET', '/api/hazards?county=36061', { origin: false })).data.items, []);
});

test('deleting the account removes its spots and their photos', async () => {
  const hy = await person('Hy_Haz');
  const s = await spot(hy, { lat: 40.7128, lon: -74.006, county: '36061' });
  const gone = await post('/api/account/delete', hy);
  assert.strictEqual(gone.status, 200, JSON.stringify(gone.data));
  assert.deepStrictEqual((await call('GET', '/api/hazards?county=36061', { origin: false })).data.items, []);
  assert.strictEqual((await call('GET', '/api/hazards/photo/' + s.photos[0], { origin: false })).status, 404);
});
