'use strict';
/* Defects the 100-person rehearsal and the code read turned up (docs/sim/01): each one is pinned here. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn } = require('child_process');

const PORT = 39000 + Math.floor(Math.random() * 900);
const SITE = 'https://staywith.tech';
const TOKEN = 'tok_' + 'c'.repeat(28);
const SERVER = path.join(__dirname, '..', '..', 'api', 'server.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hardening-'));
let child;

function call(method, pathname, body, opts) {
  opts = opts || {};
  const data = body === undefined ? null : (typeof body === 'string' ? body : JSON.stringify(body));
  const headers = Object.assign({ 'X-Forwarded-For': opts.ip || '198.51.100.40', Origin: SITE }, opts.headers || {});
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
/* a request line no browser would send, written straight to the socket */
function raw(text) {
  return new Promise((resolve, reject) => {
    const s = net.connect(PORT, '127.0.0.1', () => s.write(text));
    let got = '';
    s.on('data', c => { got += c; });
    s.on('end', () => resolve(got));
    s.on('close', () => resolve(got));
    s.on('error', reject);
  });
}
async function start() {
  child = spawn(process.execPath, [SERVER], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: 'k'.repeat(40) }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
}
function stopHard() { return new Promise(resolve => { child.once('exit', resolve); child.kill('SIGKILL'); }); }

test.before(start);
test.after(() => { if (child) child.kill(); });

test('an address that cannot be parsed gets a plain refusal and the server keeps running', async () => {
  const answer = await raw('GET // HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n');
  assert.match(answer, /^HTTP\/1\.1 400/);
  assert.strictEqual((await call('GET', '/api/health')).status, 200);
});

test('a request that is too large is told so, not cut off', async () => {
  const r = await call('POST', '/api/account/check', JSON.stringify({ id: 'x'.repeat(70 * 1024) }));
  assert.strictEqual(r.status, 413);
  assert.deepStrictEqual(r.data, { error: 'too large' });
});

test('forty people behind one address can all load the model within a minute', async () => {
  const statuses = [];
  for (let i = 0; i < 40; i++) statuses.push((await call('GET', '/api/model?set=us', undefined, { ip: '203.0.113.77' })).status);
  assert.strictEqual(statuses.filter(s => s === 200).length, 40);
});

test('a wrong operator key on the alert routes is cut off after a few tries, like the other operator routes', async () => {
  const statuses = [];
  for (let i = 0; i < 30; i++) statuses.push((await call('GET', '/api/push/stats', undefined, { ip: '203.0.113.90', headers: { 'X-Admin-Key': 'wrong' } })).status);
  assert.strictEqual(statuses[0], 403);
  assert.ok(statuses.includes(429), 'tries are limited');
});

test('a sign-up survives the server being stopped hard right after it', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'kept_user', token: TOKEN, terms: true })).status, 200);
  await stopHard();
  await start();
  assert.deepStrictEqual((await call('POST', '/api/account/check', { id: 'kept_user' })).data, { ok: true, available: false });
});
