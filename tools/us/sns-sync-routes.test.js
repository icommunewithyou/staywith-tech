'use strict';
/* the routes of SNS sync: a signed-in device puts its locked slot, takes the others, and turns it off (spec 7-1) */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 40000 + Math.floor(Math.random() * 900);
const SITE = 'https://staywith.tech';
const OLD = 'tok_eQ7xK2mP9vR4sT8wY3zN6bH1jL5c', NEW = 'tok_fQ7xK2mP9vR4sT8wY3zN6bH1jL5c';
const DEV = ['Dev0aaaaaaaaaaaa', 'Dev1bbbbbbbbbbbb', 'Dev2cccccccccccc', 'Dev3dddddddddddd', 'Dev4eeeeeeeeeeee', 'Dev5ffffffffffff'];
const BLOB = { v: 1, salt: 'c2FsdHNhbHRzYWx0c2FsdA==', iv: 'aXZpdml2aXZpdml2', ct: 'Y2lwaGVydGV4dA==' };
const blobOf = (ct) => Object.assign({}, BLOB, { ct });
let child, dir;

function call(method, pathname, body, opts) {
  const data = body === undefined ? null : JSON.stringify(body);
  const headers = Object.assign({ 'X-Forwarded-For': (opts && opts.ip) || '198.51.100.61', Origin: SITE }, (opts && opts.headers) || {});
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
const slotFiles = () => { try { return fs.readdirSync(path.join(dir, 'sns-sync')).filter(n => n.endsWith('.json')); } catch (e) { return []; } };
const put = (id, dev, blob, token, since) => call('PUT', '/api/account/sns-sync', { id, token: token || OLD, dev, blob: blob || BLOB, since: since === undefined ? Date.now() : since });
const pull = (id, dev, token) => call('POST', '/api/account/sns-sync/pull', { id, token: token || OLD, dev });
const off = (id, dev, extra, token) => call('POST', '/api/account/sns-sync/off', Object.assign({ id, token: token || OLD, dev }, extra || {}));

test.before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sns-sync-routes-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: 'operator-key-for-tests' }), stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('a device puts its slot and another device of the account pulls it; its own slot is left out', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'sync_one', token: OLD, terms: true })).status, 200);
  const up = await put('sync_one', DEV[0], blobOf('b25l'));
  assert.strictEqual(up.status, 200);
  assert.deepStrictEqual(Object.keys(up.data).sort(), ['at', 'ok']);
  assert.strictEqual(up.data.ok, true);
  assert.strictEqual(typeof up.data.at, 'number');
  assert.strictEqual((await put('sync_one', DEV[1], blobOf('dHdv'))).status, 200);

  const mine = await pull('sync_one', DEV[0]);
  assert.strictEqual(mine.status, 200);
  assert.deepStrictEqual(Object.keys(mine.data).sort(), ['now', 'ok', 'slots']);
  assert.ok(Math.abs(mine.data.now - Date.now()) < 60000, 'the server\'s time');
  assert.deepStrictEqual(mine.data.slots.map(s => [s.dev, s.blob.ct]), [[DEV[1], 'dHdv']]);
  assert.deepStrictEqual(Object.keys(mine.data.slots[0]).sort(), ['at', 'blob', 'dev']);
  assert.deepStrictEqual((await pull('sync_one', DEV[2])).data.slots.map(s => s.dev), [DEV[1], DEV[0]]);
  assert.strictEqual(slotFiles().length, 1);
});

test('a stranger is turned away before anything is looked at; wrong shapes are 400', async () => {
  assert.deepStrictEqual(await put('sync_one', DEV[2], BLOB, NEW), { status: 403, data: { error: 'auth' } });
  assert.strictEqual((await put('sync_one', 'bad', { v: 1 }, NEW)).status, 403);
  assert.strictEqual((await put('sync_one', DEV[2], blobOf('A'.repeat(512 * 1024 + 4)), NEW)).status, 403);
  assert.strictEqual((await pull('sync_one', 'bad', NEW)).status, 403);
  assert.strictEqual((await off('sync_one', 'bad', { all: true }, NEW)).status, 403);
  assert.strictEqual((await pull('no_such_id', DEV[0])).status, 403);

  assert.deepStrictEqual(await put('sync_one', 'short', BLOB), { status: 400, data: { error: 'dev' } });
  assert.deepStrictEqual(await put('sync_one', DEV[2], { v: 1, ct: 'x' }), { status: 400, data: { error: 'blob' } });
  assert.deepStrictEqual(await pull('sync_one', '../../x'), { status: 400, data: { error: 'dev' } });
  assert.deepStrictEqual(await off('sync_one', 'short'), { status: 400, data: { error: 'dev' } });
  assert.deepStrictEqual((await pull('sync_one', DEV[2])).data.slots.length, 2);
});

test('a sixth device is refused with 409; a known device replaces its slot', async () => {
  for (let i = 2; i < 5; i++) assert.strictEqual((await put('sync_one', DEV[i])).status, 200);
  assert.deepStrictEqual(await put('sync_one', DEV[5]), { status: 409, data: { error: 'full' } });
  assert.strictEqual((await put('sync_one', DEV[0], blobOf('YWdhaW4='))).status, 200);
  const slots = (await pull('sync_one', DEV[5])).data.slots;
  assert.strictEqual(slots.length, 5);
  assert.strictEqual(slots[0].dev, DEV[0]);
  assert.strictEqual(slots[0].blob.ct, 'YWdhaW4=');
});

test('a slot bigger than an ordinary request is taken up to 512×1024 characters; over it is 413', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'sync_big', token: OLD, terms: true }, { ip: '198.51.100.62' })).status, 200);
  assert.strictEqual((await put('sync_big', DEV[0], blobOf('A'.repeat(512 * 1024)))).status, 200);
  const over = await put('sync_big', DEV[1], blobOf('A'.repeat(512 * 1024 + 4)));
  assert.strictEqual(over.status, 413);
  assert.strictEqual((await put('sync_big', DEV[1], blobOf('A'.repeat(600 * 1024)))).status, 413);
  assert.strictEqual((await pull('sync_big', DEV[1])).data.slots.length, 1);
});

test('another account’s slots are never seen', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'sync_two', token: NEW, terms: true }, { ip: '198.51.100.63' })).status, 200);
  assert.deepStrictEqual((await pull('sync_two', DEV[3], NEW)).data.slots, []);
  assert.strictEqual((await put('sync_two', DEV[1], blobOf('c2Vjb25k'), NEW)).status, 200);
  assert.deepStrictEqual((await pull('sync_two', DEV[0], NEW)).data.slots.map(s => s.blob.ct), ['c2Vjb25k']);
  assert.ok((await pull('sync_one', DEV[5])).data.slots.every(s => s.blob.ct !== 'c2Vjb25k'));
});

test('off removes my slot; with all:true it removes every slot of the account', async () => {
  const mine = await off('sync_one', DEV[4]);
  assert.deepStrictEqual(mine, { status: 200, data: { ok: true } });
  assert.deepStrictEqual((await pull('sync_one', DEV[5])).data.slots.map(s => s.dev).sort(), [DEV[0], DEV[1], DEV[2], DEV[3]]);
  assert.deepStrictEqual(await off('sync_one', DEV[0], { all: true }), { status: 200, data: { ok: true } });
  const after = await pull('sync_one', DEV[5]);
  assert.deepStrictEqual(after.data.slots, []);
  assert.strictEqual(typeof after.data.offAt, 'number', 'the account remembers when');
  /* all:true needs no device number */
  assert.strictEqual((await call('POST', '/api/account/sns-sync/off', { id: 'sync_one', token: OLD, all: true })).status, 200);
});

test('after off on every device, a device turned on before it is answered 410; one turned on after it is taken', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'sync_tomb', token: OLD, terms: true }, { ip: '198.51.100.66' })).status, 200);
  const on = (await pull('sync_tomb', DEV[0])).data.now;
  assert.strictEqual((await put('sync_tomb', DEV[0], BLOB, OLD, on)).status, 200);
  assert.strictEqual((await put('sync_tomb', DEV[1], BLOB, OLD, on)).status, 200);
  assert.strictEqual((await off('sync_tomb', DEV[0], { all: true })).status, 200);
  assert.deepStrictEqual(await put('sync_tomb', DEV[1], BLOB, OLD, on), { status: 410, data: { error: 'off' } });
  assert.deepStrictEqual((await pull('sync_tomb', DEV[2])).data.slots, []);
  const again = (await pull('sync_tomb', DEV[1])).data;
  assert.ok(again.now >= again.offAt);
  assert.strictEqual((await put('sync_tomb', DEV[1], BLOB, OLD, again.now)).status, 200);
  for (const since of [null, 'x', -5, Date.now() + 3 * 24 * 3600000]) assert.deepStrictEqual(await put('sync_tomb', DEV[2], BLOB, OLD, since), { status: 400, data: { error: 'since' } }, String(since));
  assert.deepStrictEqual(await call('PUT', '/api/account/sns-sync', { id: 'sync_tomb', token: OLD, dev: DEV[2], blob: BLOB }), { status: 400, data: { error: 'since' } }, 'since is required');
});

test('deleting the account removes its slots', async () => {
  assert.strictEqual((await pull('sync_big', DEV[1])).data.slots.length, 1);
  const before = slotFiles().length;
  assert.strictEqual((await call('POST', '/api/account/delete', { id: 'sync_big', token: OLD })).status, 200);
  assert.strictEqual(slotFiles().length, before - 1);
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'sync_big', token: OLD, terms: true }, { ip: '198.51.100.64' })).status, 200);
  assert.deepStrictEqual((await pull('sync_big', DEV[1])).data.slots, []);
});

test('writes are limited to 60 an hour per account (429); pulling is not counted', async () => {
  assert.strictEqual((await call('POST', '/api/account/register', { id: 'sync_busy', token: OLD, terms: true }, { ip: '198.51.100.65' })).status, 200);
  for (let i = 0; i < 30; i++) assert.strictEqual((await put('sync_busy', DEV[0])).status, 200, 'put ' + i);
  for (let i = 0; i < 30; i++) assert.strictEqual((await off('sync_busy', DEV[1])).status, 200, 'off ' + i);
  assert.deepStrictEqual(await put('sync_busy', DEV[0]), { status: 429, data: { error: 'rate' } });
  assert.strictEqual((await off('sync_busy', DEV[0])).status, 429);
  assert.strictEqual((await pull('sync_busy', DEV[1])).status, 200);
  assert.strictEqual((await pull('sync_busy', DEV[1])).data.slots.length, 1);
});
