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
const ADMIN = { 'X-Admin-Key': KEY };
let child, dir;

function call(method, pathname, opts) {
  const o = opts || {};
  const body = o.body === undefined ? null : JSON.stringify(o.body);
  const headers = Object.assign({ 'X-Forwarded-For': o.ip || '198.51.100.60' }, o.origin === false ? {} : { Origin: SITE }, o.headers || {});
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
let people = 0;
/* a new account from its own address; the token is a test value */
async function person(id) {
  const account = { id, token: 'feed-test-token-' + String(++people).padStart(8, '0') };
  const made = await post('/api/account/register', Object.assign({ terms: true }, account), { ip: '203.0.113.' + people });
  assert.strictEqual(made.status, 200, JSON.stringify(made.data));
  return account;
}
const TIP = { kind: 'tip', area: 'M3', region: 'CA', text: 'I moved my commute thirty minutes earlier.' };
const send = (account, over, opts) => post('/api/feed', Object.assign({ account, agree: true }, TIP, over || {}), opts);

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-routes-'));
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: KEY, FEED_FRESH_MS: '0', OPERATOR_EMAIL: '', RESEND_API_KEY: '' });
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('anyone reads the feed; it starts empty', async () => {
  const r = await call('GET', '/api/feed', { origin: false });
  assert.strictEqual(r.status, 200);
  assert.deepStrictEqual(r.data, { items: [], next: null });
});

test('posting needs the site as origin and a real account', async () => {
  const ann = await person('Ann_Feed');
  assert.deepStrictEqual((await send(ann, {}, { origin: false })).data, { error: 'origin' });
  assert.strictEqual((await send(ann, {}, { origin: false })).status, 403);
  assert.deepStrictEqual([(await send(undefined)).status, (await send(undefined)).data], [403, { error: 'account' }]);
  assert.strictEqual((await send({ id: ann.id, token: 'wrong-token-wrong-token-1' })).status, 403);
  assert.strictEqual((await send({ id: 'nobody_here', token: ann.token })).status, 403);
  for (const route of ['/api/feed/reply', '/api/feed/helpful', '/api/feed/report', '/api/feed/delete']) {
    assert.strictEqual((await post(route, { account: ann, postId: 'x' }, { origin: false })).status, 403, route);
    assert.deepStrictEqual((await post(route, { postId: 'x' })).data, { error: 'account' }, route);
  }
  assert.deepStrictEqual((await call('GET', '/api/feed')).data.items, []);
});

test('a post shows the registered ID, whatever spelling the request used, and nothing private', async () => {
  const bo = await person('Bo_Feed');
  const first = await send({ id: 'bo_feed', token: bo.token }, { agree: false });
  assert.deepStrictEqual([first.status, first.data], [403, { error: 'consent' }]);
  const made = await send({ id: 'BO_FEED', token: bo.token }, { name: 'Someone_Else' });
  assert.strictEqual(made.status, 200);
  assert.strictEqual(made.data.post.name, 'Bo_Feed');
  const listed = (await call('GET', '/api/feed?region=CA&kind=tip&sort=helpful')).data.items;
  assert.strictEqual(listed.length, 1);
  assert.deepStrictEqual(Object.keys(listed[0]).sort(), ['area', 'day', 'helpful', 'id', 'kind', 'name', 'region', 'replies', 'text']);
  assert.deepStrictEqual((await call('GET', '/api/feed?region=NY')).data.items, []);
  const bad = await send(bo, { text: 'short' });
  assert.deepStrictEqual([bad.status, bad.data], [400, { error: 'short' }]);
  assert.strictEqual((await send(bo, { region: 'Seoul' })).status, 400);
  assert.strictEqual((await send(bo, { region: 'DC', text: 'A tip from the District, for a change.' })).status, 200);
});

test('reply, helpful, report and delete through the routes', async () => {
  const cy = await person('Cy_Feed'), di = await person('Di_Feed'), ed = await person('Ed_Feed'), flo = await person('Flo_Feed');
  const p = (await send(cy, { region: 'TX', text: 'A Texas tip that others will act on.' })).data.post;
  const r = await post('/api/feed/reply', { account: di, postId: p.id, text: 'Same here.', agree: true });
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.data.reply.name, 'Di_Feed');
  assert.strictEqual((await post('/api/feed/reply', { account: di, postId: 'nope', text: 'Hello' })).status, 404);
  assert.deepStrictEqual((await post('/api/feed/helpful', { account: di, postId: p.id })).data, { ok: true, on: true, count: 1 });
  assert.deepStrictEqual((await post('/api/feed/helpful', { account: di, postId: p.id })).data, { ok: true, on: false, count: 0 });
  const own = await post('/api/feed/helpful', { account: cy, postId: p.id });
  assert.deepStrictEqual([own.status, own.data], [403, { error: 'own' }]);
  const notMine = await post('/api/feed/delete', { account: di, postId: p.id });
  assert.deepStrictEqual([notMine.status, notMine.data], [403, { error: 'forbidden' }]);
  assert.deepStrictEqual((await post('/api/feed/delete', { account: di, postId: p.id, replyId: r.data.reply.id })).data, { ok: true });
  assert.deepStrictEqual((await post('/api/feed/report', { account: di, postId: p.id })).data, { ok: true });
  assert.deepStrictEqual((await post('/api/feed/report', { account: ed, postId: p.id })).data, { ok: true });
  /* the reporter is never told whether theirs was the report that hid it */
  assert.deepStrictEqual((await post('/api/feed/report', { account: flo, postId: p.id })).data, { ok: true });
  assert.deepStrictEqual((await call('GET', '/api/feed?region=TX')).data.items, []);

  assert.strictEqual((await call('GET', '/api/feed/admin')).status, 403);
  const admin = await call('GET', '/api/feed/admin', { headers: ADMIN });
  assert.strictEqual(admin.status, 200);
  const row = admin.data.hidden.find(x => x.postId === p.id);
  assert.strictEqual(row.name, 'Cy_Feed');
  assert.strictEqual(row.reports, 3);
  assert.strictEqual((await post('/api/feed/decide', { action: 'restore', postId: p.id })).status, 403);
  assert.deepStrictEqual((await post('/api/feed/decide', { action: 'restore', postId: p.id }, { headers: ADMIN })).data, { ok: true });
  assert.strictEqual((await call('GET', '/api/feed?region=TX')).data.items.length, 1);
  assert.strictEqual((await post('/api/feed/decide', { action: 'block', key: row.key }, { headers: ADMIN })).status, 200);
  const blocked = await send(cy, { text: 'I should not be able to post this.' });
  assert.deepStrictEqual([blocked.status, blocked.data], [403, { error: 'blocked' }]);
  assert.strictEqual((await post('/api/feed/decide', { action: 'remove', postId: 'nope' }, { headers: ADMIN })).status, 404);
  assert.strictEqual((await post('/api/feed/decide', { action: 'explode' }, { headers: ADMIN })).status, 400);
  assert.strictEqual((await post('/api/feed/decide', { action: 'remove', postId: p.id }, { headers: ADMIN })).status, 200);
  assert.deepStrictEqual((await call('GET', '/api/feed?region=TX')).data.items, []);
});

test('deleting the account takes its posts and replies with it', async () => {
  const gus = await person('Gus_Feed'), hal = await person('Hal_Feed');
  const mine = (await send(gus, { region: 'NY', text: 'A New York tip that will vanish.' })).data.post;
  const theirs = (await send(hal, { region: 'NY', text: 'A New York tip that will stay.' })).data.post;
  await post('/api/feed/reply', { account: gus, postId: theirs.id, text: 'A reply that will vanish.' });
  assert.strictEqual((await post('/api/account/delete', gus)).status, 200);
  const left = (await call('GET', '/api/feed?region=NY')).data.items;
  assert.deepStrictEqual(left.map(x => x.id), [theirs.id]);
  assert.deepStrictEqual(left[0].replies, []);
  assert.ok(!left.some(x => x.id === mine.id));
});

test('names that look like the operator cannot be registered', async () => {
  for (const id of ['Admin', 'moderator', 'RORLabs_team', 'ror_labs', 'staywith_help', '운영자', '공식관리자']) {
    const r = await post('/api/account/register', { id, token: 'feed-test-token-reserved1', terms: true }, { ip: '203.0.113.200' });
    assert.deepStrictEqual([r.status, r.data], [400, { error: 'reserved' }], id);
    assert.deepStrictEqual((await post('/api/account/check', { id })).data, { ok: true, available: false }, id);
  }
});

test('one address signs up five accounts a day; signing up again with the same account is not counted', async () => {
  const ip = '203.0.113.250';
  const reg = (n) => post('/api/account/register', { id: 'crowd_' + n, token: 'feed-test-token-crowd-' + n, terms: true }, { ip });
  for (let n = 1; n <= 5; n++) { assert.strictEqual((await reg(n)).status, 200); assert.strictEqual((await reg(n)).status, 200); }
  const sixth = await reg(6);
  assert.deepStrictEqual([sixth.status, sixth.data], [429, { error: 'rate' }]);
  assert.strictEqual((await reg(1)).status, 200);
  assert.deepStrictEqual((await post('/api/account/check', { id: 'crowd_6' })).data, { ok: true, available: true });
});
