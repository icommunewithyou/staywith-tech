'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 37000 + Math.floor(Math.random() * 900);
const KEY = 'test-only-key';
const SITE = 'https://staywith.tech';
let child;

function call(method, pathname, opts) {
  const o = opts || {};
  const body = o.body === undefined ? null : JSON.stringify(o.body);
  const headers = Object.assign({ 'X-Forwarded-For': o.ip || '198.51.100.20' }, o.headers || {});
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
const site = (body, ip) => ({ body, ip, headers: { Origin: SITE } });
const op = (body) => ({ body, ip: '198.51.100.21', headers: { 'X-Admin-Key': KEY } });

test.before(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offers-routes-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: KEY }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

const YES = { id: 'agreed_one', token: 'tok_' + 'e'.repeat(28) };
const NO = { id: 'declined_one', token: 'tok_' + 'f'.repeat(28) };
const OFFER = { company: 'Harbor Mutual', title: 'A free home safety check', body: 'Book a thirty minute visit this month.', url: 'https://example.com/check', filter: { sex: 'f', age: [30, 49] } };

test('the list of offers is the same for every browser and asks for no account, so asking for it says nothing about who is asking', async () => {
  await call('POST', '/api/account/register', site(Object.assign({ terms: true, marketing: true }, YES)));
  await call('POST', '/api/account/register', site(Object.assign({ terms: true }, NO)));
  const made = await call('POST', '/api/offers/create', op(OFFER));
  assert.strictEqual(made.status, 200);
  assert.strictEqual(made.data.targeted, true);

  const got = await call('GET', '/api/offers');
  assert.strictEqual(got.status, 200);
  assert.deepStrictEqual(got.data.items[0].filter, OFFER.filter);
  assert.strictEqual(got.data.items[0].shown, undefined);
});

test('the operator sees how many agreed and how often each offer was shown and opened', async () => {
  const id = (await call('GET', '/api/offers')).data.items[0].id;
  assert.strictEqual((await call('POST', '/api/offers/hit', site({ id, kind: 'shown' }, '198.51.100.30'))).status, 200);
  await call('POST', '/api/offers/hit', site({ id, kind: 'shown' }, '198.51.100.31'));
  await call('POST', '/api/offers/hit', site({ id, kind: 'click' }, '198.51.100.31'));
  assert.strictEqual((await call('POST', '/api/offers/hit', { body: { id, kind: 'shown' }, ip: '198.51.100.32' })).status, 403, 'not from the site');
  const view = await call('GET', '/api/offers/admin', op());
  assert.strictEqual(view.status, 200);
  assert.strictEqual(view.data.agreed, 1);
  assert.strictEqual(view.data.reachable, 0);
  assert.strictEqual(view.data.offers[0].shown, null, 'a filtered offer with two browsers in it: the count stays hidden');
  assert.strictEqual(view.data.minCount, 20);
});

test('an alert goes out only with an offer for everyone who agreed', async () => {
  const targeted = await call('POST', '/api/offers/create', op(Object.assign({}, OFFER, { push: true })));
  assert.strictEqual(targeted.status, 400);
  assert.strictEqual(targeted.data.error, 'push');
  const open = await call('POST', '/api/offers/create', op(Object.assign({}, OFFER, { filter: null, push: true })));
  assert.strictEqual(open.status, 200);
  assert.deepStrictEqual(open.data.alert, { matched: 0, sent: 0 });
});

test('a business enquiry reaches the operator view and can be removed there', async () => {
  const ask = { company: 'Harbor Mutual', name: 'Dana Reyes', email: 'dana@example.com', message: 'We would like to offer home safety checks to your members.' };
  assert.strictEqual((await call('POST', '/api/inquiry', { body: ask })).status, 403, 'not from the site');
  assert.strictEqual((await call('POST', '/api/inquiry', site(ask))).status, 200);
  assert.strictEqual((await call('POST', '/api/inquiry', site(Object.assign({}, ask, { email: 'nope' })))).status, 400);
  const view = await call('GET', '/api/offers/admin', op());
  assert.strictEqual(view.data.inquiries.length, 1);
  assert.strictEqual(view.data.inquiries[0].email, 'dana@example.com');
  assert.strictEqual((await call('POST', '/api/inquiry/remove', op({ id: view.data.inquiries[0].id }))).status, 200);
  assert.strictEqual((await call('GET', '/api/offers/admin', op())).data.inquiries.length, 0);
});

test('operator routes are closed without the key, and removing an offer takes it off the list', async () => {
  for (const [m, p] of [['GET', '/api/offers/admin'], ['POST', '/api/offers/create'], ['POST', '/api/offers/remove'], ['POST', '/api/inquiry/remove']]) {
    assert.strictEqual((await call(m, p, { ip: '198.51.100.40', body: m === 'POST' ? {} : undefined })).status, 403, p);
  }
  const before = (await call('GET', '/api/offers')).data.items;
  assert.strictEqual((await call('POST', '/api/offers/remove', op({ id: before[0].id }))).status, 200);
  assert.strictEqual((await call('GET', '/api/offers')).data.items.length, before.length - 1);
});
