'use strict';
/* the routes of safekeeping: a signed-in device leaves a locked copy, a new device takes it with the ID and the proof */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const KEEP = require('../../api/keep.js');

const PORT = 40000 + Math.floor(Math.random() * 900);
const SITE = 'https://staywith.tech';
const KEY = 'operator-key-for-tests';
const OLD = 'tok_' + 'c'.repeat(28), NEW = 'tok_' + 'd'.repeat(28);
const PROOF = 'ab'.repeat(32);
const BLOB = { v: 1, salt: 'c2FsdHNhbHRzYWx0c2FsdA==', iv: 'aXZpdml2aXZpdml2', ct: 'Y2lwaGVydGV4dA==' };
let child, dir;

function call(method, pathname, body, opts) {
  const data = body === undefined ? null : JSON.stringify(body);
  const headers = Object.assign({ 'X-Forwarded-For': (opts && opts.ip) || '198.51.100.41', Origin: SITE }, (opts && opts.headers) || {});
  if (data) headers['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { parsed = null; } resolve({ status: res.statusCode, data: parsed }); });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const copies = () => fs.readdirSync(path.join(dir, 'keep')).filter(n => n.endsWith('.json')).length;

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'account-keep-routes-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: KEY }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('a copy is left by a signed-in device and taken by a new one with the ID and the proof', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'keep_user', token: OLD, terms: true })).status, 200);

  const early = await call('PUT', '/api/account/keep', { id: 'keep_user', token: OLD, blob: BLOB });
  assert.strictEqual(early.status, 409);
  assert.deepStrictEqual(early.data, { error: 'off' });
  const stranger = await call('PUT', '/api/account/keep', { id: 'keep_user', token: NEW, proof: PROOF, blob: BLOB });
  assert.strictEqual(stranger.status, 403);
  const shapeless = await call('PUT', '/api/account/keep', { id: 'keep_user', token: OLD, proof: PROOF, blob: { v: 1, ct: 'x' } });
  assert.strictEqual(shapeless.status, 400);
  assert.deepStrictEqual(shapeless.data, { error: 'blob' });
  /* a stranger is turned away before the copy is looked at */
  const strangerShapeless = await call('PUT', '/api/account/keep', { id: 'keep_user', token: NEW, proof: PROOF, blob: { v: 1, ct: 'x' } });
  assert.strictEqual(strangerShapeless.status, 403);
  assert.strictEqual((await call('POST', '/api/account/status', { id: 'keep_user', token: OLD })).data.keep, false);
  assert.strictEqual(copies(), 0);

  const on = await call('PUT', '/api/account/keep', { id: 'keep_user', token: OLD, proof: PROOF, blob: BLOB });
  assert.strictEqual(on.status, 200);
  assert.strictEqual(on.data.ok, true);
  assert.strictEqual(typeof on.data.at, 'number');
  assert.deepStrictEqual(Object.keys(on.data).sort(), ['at', 'ok']);
  assert.strictEqual(copies(), 1);
  assert.strictEqual((await call('POST', '/api/account/status', { id: 'keep_user', token: OLD })).data.keep, true);

  const newer = await call('PUT', '/api/account/keep', { id: 'keep_user', token: OLD, blob: Object.assign({}, BLOB, { ct: 'bmV3ZXI=' }) });
  assert.strictEqual(newer.status, 200);

  const wrong = await call('POST', '/api/account/keep/open', { id: 'keep_user', proof: 'cd'.repeat(32), token: NEW, kind: 'phone' });
  assert.strictEqual(wrong.status, 403);
  assert.deepStrictEqual(wrong.data, { error: 'proof' });

  const other = await call('PUT', '/api/account/keep', { id: 'keep_user', token: OLD, blob: Object.assign({}, BLOB, { salt: 'b3RoZXItc2FsdA==', ct: 'b3RoZXI=' }) });
  assert.strictEqual(other.status, 409);
  assert.deepStrictEqual(other.data, { error: 'stale' });

  const look = await call('POST', '/api/account/keep/open', { id: 'keep_user', proof: PROOF });
  assert.strictEqual(look.status, 200);
  assert.strictEqual(look.data.blob.ct, 'bmV3ZXI=');
  assert.strictEqual((await call('POST', '/api/account/devices', { id: 'keep_user', token: OLD })).data.devices.length, 1);

  const opened = await call('POST', '/api/account/keep/open', { id: 'keep_user', proof: PROOF, token: NEW, kind: 'phone', join: true });
  assert.strictEqual(opened.status, 200);
  assert.strictEqual(opened.data.ok, true);
  assert.strictEqual(opened.data.blob.ct, 'bmV3ZXI=');
  assert.strictEqual(opened.data.blob.salt, BLOB.salt);
  assert.strictEqual(opened.data.key, undefined);
  const list = await call('POST', '/api/account/devices', { id: 'keep_user', token: NEW });
  assert.strictEqual(list.data.devices.length, 2);
});

test('a copy bigger than an ordinary request is taken, up to the limit', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'big_keeper', token: OLD, terms: true }, { ip: '198.51.100.42' })).status, 200);
  const big = Object.assign({}, BLOB, { ct: 'A'.repeat(200 * 1024) });
  assert.strictEqual((await call('PUT', '/api/account/keep', { id: 'big_keeper', token: OLD, proof: PROOF, blob: big })).status, 200);
  const over = Object.assign({}, BLOB, { ct: 'A'.repeat(KEEP.CT_MAX + 4) });
  const refused = await call('PUT', '/api/account/keep', { id: 'big_keeper', token: OLD, blob: over });
  assert.ok(refused.status === 400 || refused.status === 413, 'status ' + refused.status);
  /* other routes keep the ordinary limit */
  const elsewhere = await call('POST', '/api/account/status', { id: 'big_keeper', token: OLD, pad: 'A'.repeat(100 * 1024) });
  assert.notStrictEqual(elsewhere.status, 200);
});

test('turning it off removes the copy, and so does deleting the account', async () => {
  const before = copies();
  const off = await call('POST', '/api/account/keep/off', { id: 'big_keeper', token: OLD });
  assert.strictEqual(off.status, 200);
  assert.deepStrictEqual(off.data, { ok: true });
  assert.strictEqual(copies(), before - 1);
  assert.strictEqual((await call('POST', '/api/account/keep/open', { id: 'big_keeper', proof: PROOF, token: NEW }, { ip: '198.51.100.43' })).status, 403);

  assert.strictEqual((await call('POST', '/api/account/delete', { id: 'keep_user', token: OLD })).status, 200);
  assert.strictEqual(copies(), before - 2);
});

test('the operator sees how many accounts keep a copy, never the copies', async () => {
  const r = await call('GET', '/api/offers/admin', undefined, { headers: { 'X-Admin-Key': KEY } });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(typeof r.data.keeping, 'number');
  assert.ok(!JSON.stringify(r.data).includes(BLOB.salt));
});
