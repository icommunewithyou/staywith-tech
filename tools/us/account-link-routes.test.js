'use strict';
/* the routes of "use this account on another device": the server speaks them, and the operator sees only totals */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 39000 + Math.floor(Math.random() * 900);
const SITE = 'https://staywith.tech';
const KEY = 'operator-key-for-tests';
const FIRST = 'tok_' + 'c'.repeat(28);
const SECOND = 'tok_' + 'd'.repeat(28);
const PROOF = 'cm91dGUtdGVzdC1rZXktcm91dGUtdGVzdC1rZXktMDE=';
const LOCK = require('crypto').createHash('sha256').update(PROOF).digest('hex');
const CHECK = { salt: 'c2FsdA==', iv: 'aXZpdml2aXZpdml2', ct: 'Y2lwaGVydGV4dA==' };
let child;

function call(method, pathname, body, opts) {
  const data = body === undefined ? null : JSON.stringify(body);
  const headers = Object.assign({ 'X-Forwarded-For': (opts && opts.ip) || '198.51.100.31', Origin: SITE }, (opts && opts.headers) || {});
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

test.before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'account-link-routes-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: KEY }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('a second device joins an account through the routes, and both then act as that account', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'link_user', token: FIRST, terms: true })).status, 200);

  const nobody = await call('POST', '/api/account/link/start', { id: 'link_user', token: SECOND, check: CHECK, lock: LOCK });
  assert.strictEqual(nobody.status, 403);
  const made = await call('POST', '/api/account/link/start', { id: 'link_user', token: FIRST, check: CHECK, lock: LOCK, kind: 'computer' });
  assert.strictEqual(made.status, 200);
  assert.match(made.data.code, /^\d{6}$/);
  assert.strictEqual(made.data.expires_in, 600);

  const wrong = await call('POST', '/api/account/link/check', { id: 'link_user', code: made.data.code === '000000' ? '000001' : '000000' });
  assert.strictEqual(wrong.status, 403);
  assert.deepStrictEqual(wrong.data, { error: 'code' });

  const seen = await call('POST', '/api/account/link/check', { id: 'link_user', code: made.data.code });
  assert.strictEqual(seen.status, 200);
  assert.deepStrictEqual(seen.data.check, CHECK);

  const noKey = await call('POST', '/api/account/link/claim', { id: 'link_user', code: made.data.code, token: SECOND, kind: 'phone' });
  assert.strictEqual(noKey.status, 403);
  assert.deepStrictEqual(noKey.data, { error: 'proof' });
  const joined = await call('POST', '/api/account/link/claim', { key: PROOF, id: 'link_user', code: made.data.code, token: SECOND, kind: 'phone' });
  assert.strictEqual(joined.status, 200);
  assert.strictEqual(joined.data.ok, true);

  const again = await call('POST', '/api/account/link/claim', { key: PROOF, id: 'link_user', code: made.data.code, token: 'tok_' + 'e'.repeat(28), kind: 'phone' });
  assert.strictEqual(again.status, 403);

  const status = await call('POST', '/api/account/status', { id: 'link_user', token: SECOND });
  assert.strictEqual(status.status, 200);

  const list = await call('POST', '/api/account/devices', { id: 'link_user', token: SECOND });
  assert.strictEqual(list.status, 200);
  assert.strictEqual(list.data.devices.length, 2);
  assert.deepStrictEqual(list.data.devices.map(d => d.current), [false, true]);
  assert.strictEqual(JSON.stringify(list.data).includes('tok_'), false);
});

test('a device is removed through the routes; the last one is not', async () => {
  const stranger = await call('POST', '/api/account/devices', { id: 'link_user', token: 'tok_' + 'f'.repeat(28) });
  assert.strictEqual(stranger.status, 403);
  const list = (await call('POST', '/api/account/devices', { id: 'link_user', token: FIRST })).data.devices;
  const gone = await call('POST', '/api/account/devices/remove', { id: 'link_user', token: FIRST, d: list[1].d });
  assert.strictEqual(gone.status, 200);
  assert.strictEqual((await call('POST', '/api/account/status', { id: 'link_user', token: SECOND })).status, 403);
  const last = await call('POST', '/api/account/devices/remove', { id: 'link_user', token: FIRST, d: list[0].d });
  assert.strictEqual(last.status, 400);
  assert.deepStrictEqual(last.data, { error: 'last' });
});

test('too many wrong codes from one address are turned away with 429', async () => {
  const ip = '198.51.100.77';
  let last = null;
  for (let i = 0; i < 11; i++) last = await call('POST', '/api/account/link/check', { id: 'nobody_' + i, code: '123456' }, { ip });
  assert.strictEqual(last.status, 429);
  assert.deepStrictEqual(last.data, { error: 'rate' });
});

test('the operator sees how many accounts have one, two or more devices; nobody else does', async () => {
  const closed = await call('GET', '/api/offers/admin', undefined, { ip: '198.51.100.40' });
  assert.strictEqual(closed.status, 403);
  const open = await call('GET', '/api/offers/admin', undefined, { ip: '198.51.100.41', headers: { 'X-Admin-Key': KEY } });
  assert.strictEqual(open.status, 200);
  assert.strictEqual(open.data.accounts, 1);
  assert.deepStrictEqual(open.data.devices, { one: 1, two: 0, more: 0 });
});
