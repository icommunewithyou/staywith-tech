'use strict';
/* /api/visits and /api/visits/admin on the real server */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 38000 + Math.floor(Math.random() * 900);
const KEY = 'test-only-key';
let child;

function call(method, pathname, opts) {
  const o = opts || {};
  const body = o.body === undefined ? null : JSON.stringify(o.body);
  const headers = Object.assign({ 'X-Forwarded-For': o.ip || '198.51.100.30' }, o.headers || {});
  if (body) headers['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => { let data = null; try { data = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { data = null; } resolve({ status: res.statusCode, data }); });
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test.before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visits-routes-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: KEY }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('a visit from the site is counted; one from elsewhere is refused', async () => {
  const ok = await call('POST', '/api/visits', { body: { visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1 }, headers: { Origin: 'https://staywith.tech' } });
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.data.counted, true);
  const app = await call('POST', '/api/visits', { body: { visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1, app: true }, headers: { Origin: 'capacitor://localhost' } });
  assert.strictEqual(app.status, 200);
  const other = await call('POST', '/api/visits', { body: { visit: true }, headers: { Origin: 'https://example.com' } });
  assert.strictEqual(other.status, 403);
  const bad = await call('POST', '/api/visits', { body: { visit: 1 }, headers: { Origin: 'https://staywith.tech' } });
  assert.strictEqual(bad.status, 400);
  /* a browser that sends Sec-GPC or DNT is counted as a visit only, whatever the page said */
  const gpc = await call('POST', '/api/visits', { body: { visit: true, day: true, month: true, fresh: true, since: '2026-12', nth: 1 }, headers: { Origin: 'https://staywith.tech', 'Sec-GPC': '1' } });
  assert.strictEqual(gpc.data.optout, true);
  const dnt = await call('POST', '/api/visits', { body: { visit: true, optout: true }, headers: { Origin: 'https://staywith.tech', DNT: '1' } });
  assert.strictEqual(dnt.data.optout, true);
});

test('only the operator reads the totals', async () => {
  assert.strictEqual((await call('GET', '/api/visits/admin', { ip: '198.51.100.31' })).status, 403);
  const r = await call('GET', '/api/visits/admin', { headers: { 'X-Admin-Key': KEY } });
  assert.strictEqual(r.status, 200);
  const month = r.data.months[r.data.months.length - 1];
  assert.strictEqual(month.active, 2);
  assert.strictEqual(month.app, 1);
  assert.strictEqual(month.visits, 2);
  assert.strictEqual(month.optout, 2);
  assert.ok(Array.isArray(r.data.days));
  assert.ok(typeof r.data.timezone === 'string');
});
