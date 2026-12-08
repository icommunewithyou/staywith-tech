'use strict';
/* Sealed on-device store (site/assets/ror-sealed.js, from rorlabs.ai): lists kept plainly without a vault, AES-GCM under the vault key with one. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { webcrypto } = require('crypto');
const { create } = require('../../site/assets/ror-sealed.js');

const ONBOARD = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-onboard.js'), 'utf8');
const subtle = webcrypto.subtle;

function fakeLs() {
  const m = new Map();
  const ls = (k, v) => {
    if (v === undefined) return m.has(k) ? JSON.parse(m.get(k)) : null;
    if (v === null) m.delete(k); else m.set(k, JSON.stringify(v));
    return undefined;
  };
  ls.raw = m;
  return ls;
}
const newKey = () => subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
function rig(opts) {
  const ls = fakeLs();
  const st = { key: opts.key || null, vault: opts.vault || null };
  const store = create({ ls, subtle, getKey: () => st.key, getVault: () => st.vault });
  return { ls, st, store };
}
const HIST = [{ d: '2026-12-01', v: 61.5, m: 1, st: 1, ver: 'a', fp: 'x' }];

test('without a vault the list is kept plainly', async () => {
  const { ls, store } = rig({});
  await store.set('hist', HIST);
  assert.deepStrictEqual(ls('ror-hist'), HIST);
  assert.deepStrictEqual(store.get('hist'), HIST);
  const again = create({ ls, subtle, getKey: () => null, getVault: () => null });
  await again.loadAll();
  assert.deepStrictEqual(again.get('hist'), HIST);
});

test('with a vault the list is sealed and the plain copy removed', async () => {
  const { ls, store } = rig({ key: await newKey(), vault: { salt: 'S1' } });
  ls('ror-visits', [{ id: 1, n: 'secret place', at: 1 }]);
  await store.set('visits', [{ id: 1, n: 'secret place', at: 1 }]);
  assert.strictEqual(ls('ror-visits'), null);
  const s = ls('ror-sealed-visits');
  assert.ok(s.salt === 'S1' && s.iv && s.ct);
  assert.ok(!JSON.stringify(s).includes('secret place'));
  assert.strictEqual(store.get('visits')[0].n, 'secret place');
});

test('locked: get gives [] and set keeps nothing', async () => {
  const key = await newKey();
  const { ls, st, store } = rig({ key, vault: { salt: 'S1' } });
  await store.set('hist', HIST);
  const before = JSON.stringify(ls('ror-sealed-hist'));
  st.key = null; store.clear();
  assert.deepStrictEqual(store.get('hist'), []);
  await store.set('hist', [{ d: 'x' }]);
  assert.deepStrictEqual(store.get('hist'), []);
  assert.strictEqual(JSON.stringify(ls('ror-sealed-hist')), before, 'sealed copy untouched');
  await store.loadAll();
  assert.deepStrictEqual(store.get('hist'), []);
  assert.strictEqual(JSON.stringify(ls('ror-sealed-hist')), before);
  st.key = key; await store.loadAll();
  assert.deepStrictEqual(store.get('hist'), HIST);
});

test('reseal after a key change keeps the data readable with the new key only', async () => {
  const k1 = await newKey(), k2 = await newKey();
  const { ls, st, store } = rig({ key: k1, vault: { salt: 'S1' } });
  await store.set('hist', HIST);
  st.key = k2; st.vault = { salt: 'S2' };
  await store.resealAll();
  assert.strictEqual(ls('ror-sealed-hist').salt, 'S2');
  const fresh = create({ ls, subtle, getKey: () => k2, getVault: () => st.vault });
  await fresh.loadAll();
  assert.deepStrictEqual(fresh.get('hist'), HIST);
  const old = create({ ls, subtle, getKey: () => k1, getVault: () => st.vault });
  await old.loadAll();
  assert.deepStrictEqual(old.get('hist'), []);
});

test('a copy sealed under another vault is dropped, not thrown', async () => {
  const k1 = await newKey(), k2 = await newKey();
  const { ls, st, store } = rig({ key: k1, vault: { salt: 'S1' } });
  await store.set('hist', HIST);
  st.key = k2; st.vault = { salt: 'S2' };
  await store.loadAll();
  assert.deepStrictEqual(store.get('hist'), []);
  assert.strictEqual(ls('ror-sealed-hist'), null);
  // same salt but wrong key / garbage ciphertext: also dropped quietly
  st.vault = { salt: 'S3' };
  ls('ror-sealed-visits', { salt: 'S3', iv: 'AAAAAAAAAAAAAAAA', ct: 'AAAA' });
  await store.loadAll();
  assert.deepStrictEqual(store.get('visits'), []);
  assert.strictEqual(ls('ror-sealed-visits'), null);
});

test('vault removed: resealAll writes the lists plainly', async () => {
  const { ls, st, store } = rig({ key: await newKey(), vault: { salt: 'S1' } });
  await store.set('hist', HIST);
  st.key = null; st.vault = null;
  await store.resealAll();
  assert.deepStrictEqual(ls('ror-hist'), HIST);
  assert.strictEqual(ls('ror-sealed-hist'), null);
});

test('a plain copy is sealed when the vault appears', async () => {
  const { ls, store } = rig({ key: await newKey(), vault: { salt: 'S1' } });
  ls('ror-hist', HIST);
  await store.loadAll();
  assert.deepStrictEqual(store.get('hist'), HIST);
  assert.strictEqual(ls('ror-hist'), null);
  assert.ok(ls('ror-sealed-hist'));
});

test('wipe removes both keys', async () => {
  const { ls, store } = rig({ key: await newKey(), vault: { salt: 'S1' } });
  await store.set('hist', HIST);
  ls('ror-visits', [1]);
  store.wipe();
  for (const n of ['hist', 'visits']) {
    assert.strictEqual(ls('ror-' + n), null);
    assert.strictEqual(ls('ror-sealed-' + n), null);
  }
  assert.deepStrictEqual(store.get('hist'), []);
});

function body(re) {
  const m = ONBOARD.match(re);
  assert.ok(m, 'not found: ' + re);
  return m[0];
}

test('onboard hooks the sealed store in', () => {
  assert.match(ONBOARD, /sealed:\s*sealed|\bsealed:sealed/);
  assert.match(body(/function vaultOpen\([^\n]*/), /sealed\.loadAll/);
  assert.match(body(/function vaultWrite\(\)[\s\S]*?function vaultCreate/), /sealed\.resealAll/);
  assert.match(body(/function vaultLock\([^\n]*/), /sealed\.clear/);
  assert.match(body(/y\.onclick=function\(\)\{y\.disabled=true;var done[^\n]*/), /sealed\.wipe/);
  assert.match(body(/function adoptBackup\([^\n]*/), /sealed\.wipe/);
  assert.match(ONBOARD, /sealed\.loadAll\(\)/);
});

test('backup file and vault blob never carry the lists', () => {
  const backup = body(/function backupData\([^\n]*/);
  assert.ok(!/hist|visits/.test(backup));
  const write = body(/function vaultWrite\(\)[\s\S]*?function vaultCreate/);
  assert.ok(!/hist|visits/.test(write));
});

/* races: load is still decrypting while something else happens */
function slowSubtle(gate) {
  return {
    encrypt: (...a) => subtle.encrypt(...a),
    decrypt: async (...a) => { await gate; return subtle.decrypt(...a); },
  };
}
async function sealedRig() {
  const key = await newKey();
  const ls = fakeLs();
  const st = { key, vault: { salt: 'S1' } };
  const seeder = create({ ls, subtle, getKey: () => st.key, getVault: () => st.vault });
  await seeder.set('hist', [{ a: 1 }]);
  let open; const gate = new Promise((r) => { open = r; });
  const store = create({ ls, subtle: slowSubtle(gate), getKey: () => st.key, getVault: () => st.vault });
  return { ls, st, store, open, key };
}

test('resealAll during a load does not empty the sealed copy', async () => {
  const { ls, st, store, open, key } = await sealedRig();
  const l = store.loadAll();
  const r = store.resealAll();
  open(); await l; await r;
  assert.deepStrictEqual(store.get('hist'), [{ a: 1 }]);
  const fresh = create({ ls, subtle, getKey: () => key, getVault: () => st.vault });
  await fresh.loadAll();
  assert.deepStrictEqual(fresh.get('hist'), [{ a: 1 }]);
});

test('set during a load leaves memory and disk the same', async () => {
  const { ls, st, store, open, key } = await sealedRig();
  const l = store.loadAll();
  const s = store.set('hist', [{ a: 2 }]);
  open(); await l; await s;
  assert.deepStrictEqual(store.get('hist'), [{ a: 2 }]);
  const fresh = create({ ls, subtle, getKey: () => key, getVault: () => st.vault });
  await fresh.loadAll();
  assert.deepStrictEqual(fresh.get('hist'), [{ a: 2 }]);
});

test('locking during a load leaves nothing readable', async () => {
  const { st, store, open } = await sealedRig();
  const l = store.loadAll();
  st.key = null; store.clear();
  open(); await l;
  assert.deepStrictEqual(store.get('hist'), []);
});

test('rolled-back account creation keeps the lists: resealAll with no vault after a seal', async () => {
  const { ls, st, store } = rig({ key: await newKey(), vault: { salt: 'S1' } });
  await store.set('hist', HIST);
  st.key = null; st.vault = null;
  await store.resealAll();
  const again = create({ ls, subtle, getKey: () => null, getVault: () => null });
  await again.loadAll();
  assert.deepStrictEqual(again.get('hist'), HIST);
});

test('account rollback reseals the lists', () => {
  const acct = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-account.js'), 'utf8');
  assert.match(acct, /state\.vault=null;[^\n]*ror-recover',null\);if\(I\.sealed\)I\.sealed\.resealAll\(\)/);
});

test('resealAll during a load after the vault object was replaced (same salt) keeps the list', async () => {
  const { ls, st, store, open, key } = await sealedRig();
  const l = store.loadAll();
  st.vault = { v: 1, salt: 'S1', iv: 'x', ct: 'y' };
  const r = store.resealAll();
  open(); await l; await r;
  assert.deepStrictEqual(store.get('hist'), [{ a: 1 }]);
  const fresh = create({ ls, subtle, getKey: () => key, getVault: () => st.vault });
  await fresh.loadAll();
  assert.deepStrictEqual(fresh.get('hist'), [{ a: 1 }]);
});

test('passphrase change during a load (new key, new salt) then resealAll keeps the list', async () => {
  const { ls, st, store, open } = await sealedRig();
  const l = store.loadAll();
  const k2 = await newKey();
  st.key = k2; st.vault = { salt: 'S2' };
  const r = store.resealAll();
  open(); await l; await r;
  assert.deepStrictEqual(store.get('hist'), [{ a: 1 }]);
  assert.strictEqual(ls('ror-sealed-hist').salt, 'S2');
  const fresh = create({ ls, subtle, getKey: () => k2, getVault: () => st.vault });
  await fresh.loadAll();
  assert.deepStrictEqual(fresh.get('hist'), [{ a: 1 }]);
});

test('update during a load keeps the stored entries and the new one', async () => {
  const { ls, st, store, open, key } = await sealedRig();
  const l = store.loadAll();
  const u = store.update('hist', (list) => list.concat([{ a: 2 }]));
  open(); await l; await u;
  assert.deepStrictEqual(store.get('hist'), [{ a: 1 }, { a: 2 }]);
  const fresh = create({ ls, subtle, getKey: () => key, getVault: () => st.vault });
  await fresh.loadAll();
  assert.deepStrictEqual(fresh.get('hist'), [{ a: 1 }, { a: 2 }]);
});
