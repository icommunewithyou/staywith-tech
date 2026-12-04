'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 38000 + Math.floor(Math.random() * 900);
const SITE = 'https://staywith.tech';
const TOKEN = 'tok_' + 'b'.repeat(28);
let child;

function call(method, pathname, body) {
  const data = body === undefined ? null : JSON.stringify(body);
  const headers = { 'X-Forwarded-For': '198.51.100.9', Origin: SITE };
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'account-routes-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('sign-up needs only an ID and a token, and reports the choices that were made', async () => {
  const made = await call('POST', '/api/account/register', { id: 'route_user', token: TOKEN, terms: true, marketing: true });
  assert.strictEqual(made.status, 200);
  const s = await call('POST', '/api/account/status', { id: 'route_user', token: TOKEN });
  assert.strictEqual(s.status, 200);
  assert.strictEqual(s.data.recovery, false);
  assert.strictEqual(s.data.marketing, true);
});

test('the marketing choice is changed with the token and refused without it', async () => {
  const off = await call('PUT', '/api/account/marketing', { id: 'route_user', token: TOKEN, on: false });
  assert.deepStrictEqual(off.data, { ok: true, marketing: false });
  assert.strictEqual((await call('PUT', '/api/account/marketing', { id: 'route_user', token: 'tok_' + 'z'.repeat(28), on: true })).status, 403);
  assert.strictEqual((await call('POST', '/api/account/status', { id: 'route_user', token: 'tok_' + 'z'.repeat(28) })).status, 403);
  assert.strictEqual((await call('POST', '/api/account/status', { id: 'route_user', token: TOKEN })).data.marketing, false);
});
