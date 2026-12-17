'use strict';
/* The operator key over HTTP: asked about, set once with the server's setup code, changed with the current key (2026-12-17). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 41000 + Math.floor(Math.random() * 900);
const SITE = 'https://staywith.tech';
const FIRST = 'route-test-Operator-key-1', SECOND = 'route-test-Operator-key-2';
let child, dir, out = '';

function call(method, pathname, opts) {
  const o = opts || {};
  const body = o.body === undefined ? null : JSON.stringify(o.body);
  const headers = Object.assign({ 'X-Forwarded-For': o.ip || '198.51.100.80' }, o.origin === false ? {} : { Origin: o.origin || SITE }, o.headers || {});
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
const post = (pathname, body, opts) => call('POST', pathname, Object.assign({ body }, opts || {}));
const withKey = (key) => ({ headers: { 'X-Admin-Key': key } });
const codeOnDisk = () => fs.readFileSync(path.join(dir, 'operator-setup-code.txt'), 'utf8').trim();

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'operator-routes-'));
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: '', FEED_FRESH_MS: '0', OPERATOR_EMAIL: '', RESEND_API_KEY: '' });
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', c => { out += c; }); child.stderr.on('data', c => { out += c; });
  for (let i = 0; i < 100; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('with no key the state says so, the operator pages are shut, and a setup code is on the server\'s disk', async () => {
  const s = await call('GET', '/api/operator/state', { origin: false });
  assert.strictEqual(s.status, 200);
  assert.deepStrictEqual(s.data, { configured: false });
  assert.strictEqual((await call('GET', '/api/feed/admin', withKey(FIRST))).status, 403);
  assert.strictEqual((await call('GET', '/api/hazards/admin', withKey(FIRST))).status, 403);
  assert.match(codeOnDisk(), /^[A-HJ-NP-Z2-9]{20}$/);
});

test('setup and change are refused from another site', async () => {
  assert.deepStrictEqual((await post('/api/operator/setup', { code: codeOnDisk(), key: FIRST }, { origin: 'https://example.com' })).status, 403);
  assert.deepStrictEqual((await post('/api/operator/change', { key: SECOND }, Object.assign({ origin: 'https://example.com' }, withKey(FIRST)))).status, 403);
  assert.deepStrictEqual((await call('GET', '/api/operator/state', { origin: false })).data, { configured: false });
});

test('ten wrong setup codes from one address shut that address out, even with the right code', async () => {
  const ip = '203.0.113.9';
  for (let i = 0; i < 10; i++) {
    const r = await post('/api/operator/setup', { code: 'WRONGWRONGWRONGWRONG', key: FIRST }, { ip });
    assert.strictEqual(r.status, 403, 'try ' + i);
    assert.deepStrictEqual(r.data, { error: 'code' });
  }
  const shut = await post('/api/operator/setup', { code: codeOnDisk(), key: FIRST }, { ip });
  assert.strictEqual(shut.status, 429);
  assert.deepStrictEqual(shut.data, { error: 'rate' });
  assert.deepStrictEqual((await call('GET', '/api/operator/state', { origin: false })).data, { configured: false });
});

test('a key that breaks the rules is refused and the code stays good; the right code and a good key set the key', async () => {
  const bad = await post('/api/operator/setup', { code: codeOnDisk(), key: 'short' });
  assert.strictEqual(bad.status, 400);
  assert.deepStrictEqual(bad.data, { error: 'key' });
  assert.strictEqual((await post('/api/operator/setup', null)).status, 403);
  const ok = await post('/api/operator/setup', { code: codeOnDisk(), key: FIRST });
  assert.strictEqual(ok.status, 200);
  assert.deepStrictEqual(ok.data, { ok: true });
  assert.deepStrictEqual((await call('GET', '/api/operator/state', { origin: false })).data, { configured: true });
  assert.strictEqual(fs.existsSync(path.join(dir, 'operator-setup-code.txt')), false);
  assert.strictEqual((await call('GET', '/api/feed/admin', withKey(FIRST))).status, 200);
  assert.strictEqual((await call('GET', '/api/hazards/admin', withKey(FIRST))).status, 200);
  assert.strictEqual((await call('GET', '/api/feed/admin', withKey(SECOND))).status, 403);
  const again = await post('/api/operator/setup', { code: 'WRONGWRONGWRONGWRONG', key: SECOND });
  assert.strictEqual(again.status, 409);
  assert.deepStrictEqual(again.data, { error: 'configured' });
});

test('changing needs the current key; then the old key is refused everywhere and the new one opens the pages', async () => {
  const wrong = await post('/api/operator/change', { key: SECOND }, withKey('not-the-current-key'));
  assert.strictEqual(wrong.status, 403);
  assert.deepStrictEqual(wrong.data, { error: 'forbidden' });
  assert.strictEqual((await post('/api/operator/change', { key: SECOND })).status, 403);
  assert.deepStrictEqual((await post('/api/operator/change', { key: 'short' }, withKey(FIRST))).data, { error: 'key' });
  assert.deepStrictEqual((await post('/api/operator/change', { key: FIRST }, withKey(FIRST))).data, { error: 'same' });
  const ok = await post('/api/operator/change', { key: SECOND }, withKey(FIRST));
  assert.strictEqual(ok.status, 200);
  assert.deepStrictEqual(ok.data, { ok: true });
  assert.strictEqual((await call('GET', '/api/feed/admin', withKey(FIRST))).status, 403);
  assert.strictEqual((await call('GET', '/api/feed/admin', withKey(SECOND))).status, 200);
  assert.strictEqual((await call('GET', '/api/offers/admin', withKey(SECOND))).status, 200);
});

test('ten wrong current keys from one address shut that address out of changing, even with the right key', async () => {
  const ip = '203.0.113.10';
  for (let i = 0; i < 10; i++) assert.strictEqual((await post('/api/operator/change', { key: FIRST }, Object.assign({ ip }, withKey('wrong-current-key-' + i)))).status, 403);
  assert.strictEqual((await post('/api/operator/change', { key: FIRST }, Object.assign({ ip }, withKey(SECOND)))).status, 429);
  assert.strictEqual((await call('GET', '/api/feed/admin', withKey(SECOND))).status, 200);
});

test('only GET and POST are answered, and neither the keys nor the code reach the server\'s log', async () => {
  assert.strictEqual((await call('GET', '/api/operator/setup')).status, 404);
  assert.strictEqual((await call('POST', '/api/operator/state')).status, 404);
  assert.match(out, /operator key set/);
  assert.match(out, /operator key changed/);
  assert.ok(!out.includes(FIRST) && !out.includes(SECOND));
  const saved = fs.readFileSync(path.join(dir, 'operator-key.json'), 'utf8');
  assert.ok(!saved.includes(FIRST) && !saved.includes(SECOND));
});

test('a burst of wrong keys sent at once is counted like tries sent one by one: ten are heard, the rest are shut out', async () => {
  const ip = '203.0.113.11';
  const answers = await Promise.all(Array.from({ length: 30 }, (_, i) => post('/api/operator/change', { key: FIRST }, Object.assign({ ip }, withKey('burst-wrong-key-' + i)))));
  assert.strictEqual(answers.filter(a => a.status === 403).length, 10);
  assert.strictEqual(answers.filter(a => a.status === 429).length, 20);
});

test('the wrong-try limit is asked again after the body has arrived, right before the key is checked', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'api', 'server.js'), 'utf8');
  const at = src.indexOf("url.pathname === '/api/operator/setup' || url.pathname === '/api/operator/change'");
  const block = src.slice(at, src.indexOf('return json(res, r.error ? r.code : 200', at));
  const body = block.indexOf('await readBody(req)'), asked = block.indexOf('suggest.keyBlocked(ip)', body), checked = block.indexOf('opkey.setup(');
  assert.ok(body > 0 && asked > body && checked > asked);
  assert.ok(!block.slice(asked, checked).includes('await'));
});
