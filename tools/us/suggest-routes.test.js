'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 39000 + Math.floor(Math.random() * 900);
const KEY = 'test-only-key';
const SITE = 'https://staywith.tech';
let child;

function call(method, pathname, opts) {
  const o = opts || {};
  const body = o.body === undefined ? null : JSON.stringify(o.body);
  const headers = Object.assign({ 'X-Forwarded-For': o.ip || '198.51.100.1' }, o.headers || {});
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suggest-routes-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: KEY }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

const TIP = { kind: 'risk', area: 'M3', text: 'I moved my commute thirty minutes earlier.' };

test('a tip is hidden until the operator approves it, then listed without its id', async () => {
  const sent = await call('POST', '/api/suggest', { body: TIP, headers: { Origin: SITE } });
  assert.strictEqual(sent.status, 200);
  assert.deepStrictEqual(sent.data, { ok: true });
  assert.deepStrictEqual((await call('GET', '/api/suggest')).data, { items: [] });

  const admin = await call('GET', '/api/suggest/admin', { headers: { 'X-Admin-Key': KEY } });
  assert.strictEqual(admin.status, 200);
  assert.strictEqual(admin.data.pending.length, 1);

  const ok = await call('POST', '/api/suggest/decide', { headers: { 'X-Admin-Key': KEY }, body: { id: admin.data.pending[0].id, action: 'approve' } });
  assert.strictEqual(ok.status, 200);
  const shown = await call('GET', '/api/suggest');
  assert.strictEqual(shown.status, 200);
  assert.deepStrictEqual(Object.keys(shown.data.items[0]).sort(), ['area', 'kind', 'month', 'text']);
  assert.strictEqual(shown.data.items[0].text, TIP.text);
});

test('a tip from another site or with no origin is refused', async () => {
  assert.strictEqual((await call('POST', '/api/suggest', { body: TIP })).status, 403);
  assert.strictEqual((await call('POST', '/api/suggest', { body: TIP, headers: { Origin: 'https://example.com' } })).status, 403);
});

test('a refused tip answers with its reason and status', async () => {
  const short = await call('POST', '/api/suggest', { body: { area: 'M1', text: 'short' }, headers: { Origin: SITE } });
  assert.strictEqual(short.status, 400);
  assert.strictEqual(short.data.error, 'length');
  const link = await call('POST', '/api/suggest', { body: { area: 'M1', text: 'Everything is at www.example.com today' }, headers: { Origin: SITE } });
  assert.strictEqual(link.data.error, 'contact');
});

test('the fourth tip from one address in a day is turned away', async () => {
  const from = { headers: { Origin: SITE }, body: TIP, ip: '198.51.100.44' };
  for (let i = 0; i < 3; i++) assert.strictEqual((await call('POST', '/api/suggest', from)).status, 200);
  const r = await call('POST', '/api/suggest', from);
  assert.strictEqual(r.status, 429);
  assert.strictEqual(r.data.error, 'rate');
});

test('operator routes need the key, and repeated wrong keys are locked out', async () => {
  const ip = '198.51.100.77';
  assert.strictEqual((await call('GET', '/api/suggest/admin', { ip })).status, 403);
  assert.strictEqual((await call('POST', '/api/suggest/decide', { ip, headers: { 'X-Admin-Key': 'wrong' }, body: { id: 'x', action: 'approve' } })).status, 403);
  for (let i = 0; i < 8; i++) await call('GET', '/api/suggest/admin', { ip, headers: { 'X-Admin-Key': 'wrong' } });
  assert.strictEqual((await call('GET', '/api/suggest/admin', { ip, headers: { 'X-Admin-Key': 'wrong' } })).status, 429);
  assert.strictEqual((await call('GET', '/api/suggest/admin', { ip, headers: { 'X-Admin-Key': KEY } })).status, 429);
  assert.strictEqual((await call('GET', '/api/suggest/admin', { ip: '198.51.100.78', headers: { 'X-Admin-Key': KEY } })).status, 200);
});

test('deciding on an unknown tip answers 404', async () => {
  const r = await call('POST', '/api/suggest/decide', { ip: '198.51.100.90', headers: { 'X-Admin-Key': KEY }, body: { id: 'nope', action: 'approve' } });
  assert.strictEqual(r.status, 404);
});

const ACCOUNT = { id: 'tester_one', token: 'tok_' + 'a'.repeat(28) };
const REC = { salt: 'c2FsdA==', seals: [0, 1, 2, 3, 4].map(() => ({ iv: 'aXY=', ct: 'Y3Q=' })) };
const site = (body, ip) => ({ body, ip: ip || '198.51.100.120', headers: { Origin: SITE } });
const op = (body) => ({ body, ip: '198.51.100.121', headers: { 'X-Admin-Key': KEY } });

test('the operator sees who left a tip, writes to them, and they read and answer when signed in', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', site({ id: ACCOUNT.id, token: ACCOUNT.token, rec: REC, terms: true }))).status, 200);
  const text = 'A tip whose sender asked to hear back.';
  assert.strictEqual((await call('POST', '/api/suggest', site({ kind: 'site', text, account: ACCOUNT }))).status, 200);
  const row = (await call('GET', '/api/suggest/admin', op())).data.pending.find(p => p.text === text);
  assert.strictEqual(row.canReply, true);
  assert.strictEqual(row.from, ACCOUNT.id);
  assert.strictEqual(row.who, undefined);

  const sent = await call('POST', '/api/suggest/message', op({ id: row.id, text: 'Which page was that on?' }));
  assert.deepStrictEqual(sent.data, { ok: true, alert: 'none' });

  const inbox = await call('POST', '/api/suggest/inbox', site({ account: ACCOUNT }));
  assert.strictEqual(inbox.status, 200);
  assert.strictEqual(inbox.data.threads[0].msgs[0].text, 'Which page was that on?');
  assert.strictEqual((await call('POST', '/api/suggest/answer', site({ account: ACCOUNT, ref: row.id, text: 'The result page.' }))).status, 200);
  const after = (await call('GET', '/api/suggest/admin', op())).data.pending.find(p => p.id === row.id);
  assert.deepStrictEqual(after.msgs.map(m => m.from), ['us', 'you']);
});

test('a wrong account token is refused everywhere a sender is named', async () => {
  const wrong = { id: ACCOUNT.id, token: 'tok_' + 'z'.repeat(28) };
  const tip = { kind: 'site', text: 'Trying to post as somebody else here.', account: wrong };
  assert.strictEqual((await call('POST', '/api/suggest', site(tip, '198.51.100.140'))).status, 403);
  assert.strictEqual((await call('POST', '/api/suggest/inbox', site({ account: wrong }, '198.51.100.140'))).status, 403);
  assert.strictEqual((await call('POST', '/api/suggest/inbox', site({}, '198.51.100.140'))).status, 403);
  assert.strictEqual((await call('POST', '/api/suggest/answer', site({ account: wrong, ref: 'x', text: 'Hello there.' }, '198.51.100.140'))).status, 403);
});

test('messaging needs the operator key, and the sender routes need the site origin', async () => {
  assert.strictEqual((await call('POST', '/api/suggest/message', { ip: '198.51.100.130', body: { id: 'x', text: 'Hello there.' } })).status, 403);
  assert.strictEqual((await call('POST', '/api/suggest/inbox', { ip: '198.51.100.131', body: { account: ACCOUNT } })).status, 403);
  assert.strictEqual((await call('POST', '/api/suggest/answer', { ip: '198.51.100.131', body: { account: ACCOUNT, ref: 'x', text: 'Hello there.' } })).status, 403);
});

test('deleting the account cuts the link but keeps the tip', async () => {
  assert.strictEqual((await call('POST', '/api/account/delete', site(ACCOUNT))).status, 200);
  const row = (await call('GET', '/api/suggest/admin', op())).data.pending.find(p => p.text === 'A tip whose sender asked to hear back.');
  assert.strictEqual(row.canReply, false);
  assert.strictEqual(row.from, null);
  assert.deepStrictEqual(row.msgs, []);
});
