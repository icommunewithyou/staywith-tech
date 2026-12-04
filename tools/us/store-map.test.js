'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { mapStore, readOrCreateJson } = require('../../api/store.js');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'store-map-'));

test('a map store starts empty when there is no file yet', () => {
  const store = mapStore(path.join(tmpDir(), 'a.json'), 'a');
  assert.deepStrictEqual(store.data, {});
});

test('what is saved at once is on disk before the call returns, and is read back at the next start', () => {
  const file = path.join(tmpDir(), 'a.json');
  const store = mapStore(file, 'a');
  store.data.one = { n: 1 };
  store.saveNow();
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { one: { n: 1 } });
  assert.deepStrictEqual(mapStore(file, 'a').data, { one: { n: 1 } });
});

test('a later save is written by flush even when the wait has not run out', () => {
  const file = path.join(tmpDir(), 'a.json');
  const store = mapStore(file, 'a');
  store.data.k = 1;
  store.save();
  store.flush();
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { k: 1 });
});

test('a file that cannot be read is set aside, never overwritten', () => {
  const dir = tmpDir(), file = path.join(dir, 'a.json');
  fs.writeFileSync(file, '{"half":');
  const store = mapStore(file, 'a');
  assert.deepStrictEqual(store.data, {});
  store.data.fresh = 1;
  store.saveNow();
  const aside = fs.readdirSync(dir).filter(n => n.startsWith('a.json.bad-'));
  assert.strictEqual(aside.length, 1, 'the unreadable file is kept under another name');
  assert.strictEqual(fs.readFileSync(path.join(dir, aside[0]), 'utf8'), '{"half":');
});

test('a file holding something other than a map is set aside too', () => {
  const dir = tmpDir(), file = path.join(dir, 'a.json');
  fs.writeFileSync(file, '[1,2]');
  assert.deepStrictEqual(mapStore(file, 'a').data, {});
  assert.strictEqual(fs.readdirSync(dir).filter(n => n.startsWith('a.json.bad-')).length, 1);
});

test('a key file is made once and read back the same', () => {
  const file = path.join(tmpDir(), 'key.json');
  let made = 0;
  const first = readOrCreateJson(file, () => { made++; return { secret: 'abc' }; });
  const second = readOrCreateJson(file, () => { made++; return { secret: 'other' }; });
  assert.deepStrictEqual(first, { secret: 'abc' });
  assert.deepStrictEqual(second, { secret: 'abc' });
  assert.strictEqual(made, 1);
});

test('a key file that is there but unreadable stops the start instead of being replaced', () => {
  const file = path.join(tmpDir(), 'key.json');
  fs.writeFileSync(file, 'not json');
  assert.throws(() => readOrCreateJson(file, () => ({ secret: 'new' })), /key\.json/);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), 'not json', 'the old file is left as it was');
});

test('accounts refuse to start on an unreadable server key, so stored IDs are never orphaned', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'server-key.json'), '{{{');
  const MAIL = { configured: false, send: async () => ({ sent: false, configured: false }) };
  assert.throws(() => require('../../api/account.js').init(dir, MAIL), /server-key\.json/);
});

test('alerts refuse to start on an unreadable signing key, so subscriptions are never orphaned', () => {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'vapid.json'), '');
  assert.throws(() => require('../../api/push.js').init(dir, {}), /vapid\.json/);
});

test('steady saving still reaches the disk: the wait is not pushed back by each new change', async () => {
  const file = path.join(tmpDir(), 'a.json');
  const store = mapStore(file, 'a');
  for (let i = 0; i < 8; i++) { store.data.n = i; store.save(); await new Promise(r => setTimeout(r, 100)); }
  assert.ok(fs.existsSync(file), 'written while changes kept coming');
});

test('a key file is written whole or not at all', () => {
  const dir = tmpDir(), file = path.join(dir, 'key.json');
  readOrCreateJson(file, () => ({ secret: 'abc' }));
  assert.deepStrictEqual(fs.readdirSync(dir), ['key.json'], 'no half-written file is left beside it');
});
