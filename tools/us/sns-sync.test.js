'use strict';
/* SNS sync slots: each device of an account leaves its own locked numbers; the others take them and merge (spec 7-1) */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const SYNC = require('../../api/sns-sync.js');

const DAY = 24 * 3600000;
const KEY_A = 'a'.repeat(64), KEY_B = 'b'.repeat(64);
const DEV = ['Dev0aaaaaaaaaaaa', 'Dev1bbbbbbbbbbbb', 'Dev2cccccccccccc', 'Dev3dddddddddddd', 'Dev4eeeeeeeeeeee', 'Dev5ffffffffffff'];
const BLOB = { v: 1, salt: 'c2FsdHNhbHRzYWx0c2FsdA==', iv: 'aXZpdml2aXZpdml2', ct: 'Y2lwaGVydGV4dA==' };
const blobOf = (ct) => Object.assign({}, BLOB, { ct });

function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sns-sync-'));
  const clock = { t: Date.UTC(2026, 11, 21, 12) };
  return { dir, clock, sync: SYNC.init(dir, { now: () => clock.t }) };
}
const files = (dir) => fs.readdirSync(path.join(dir, 'sns-sync'));

test('a slot is put by one device and pulled by another; the caller’s own slot is left out', () => {
  const { sync, clock } = fresh();
  const put = sync.put(KEY_A, DEV[0], blobOf('b25l'), 0);
  assert.deepStrictEqual(put, { ok: true, at: clock.t });
  clock.t += 1000;
  assert.strictEqual(sync.put(KEY_A, DEV[1], blobOf('dHdv'), 0).ok, true);
  const seen = sync.pull(KEY_A, DEV[0]);
  assert.deepStrictEqual(seen, [{ dev: DEV[1], at: clock.t, blob: blobOf('dHdv') }]);
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[1]).map(s => s.dev), [DEV[0]]);
});

test('slots come newest first, and a device that uploads again replaces its own slot', () => {
  const { sync, clock } = fresh();
  sync.put(KEY_A, DEV[1], blobOf('MQ=='), 0);
  clock.t += 1000; sync.put(KEY_A, DEV[2], blobOf('Mg=='), 0);
  clock.t += 1000; sync.put(KEY_A, DEV[3], blobOf('Mw=='), 0);
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[0]).map(s => s.dev), [DEV[3], DEV[2], DEV[1]]);
  clock.t += 1000; sync.put(KEY_A, DEV[1], blobOf('bmV3'), 0);
  const slots = sync.pull(KEY_A, DEV[0]);
  assert.deepStrictEqual(slots.map(s => s.dev), [DEV[1], DEV[3], DEV[2]]);
  assert.strictEqual(slots[0].blob.ct, 'bmV3');
  assert.strictEqual(slots.length, 3);
});

test('an account holds five device slots; a sixth device is refused, a known one still replaces', () => {
  const { sync } = fresh();
  for (let i = 0; i < 5; i++) assert.strictEqual(sync.put(KEY_A, DEV[i], BLOB, 0).ok, true);
  assert.deepStrictEqual(sync.put(KEY_A, DEV[5], BLOB, 0), { error: 'full' });
  assert.strictEqual(sync.put(KEY_A, DEV[4], blobOf('YWdhaW4='), 0).ok, true);
  assert.strictEqual(sync.pull(KEY_A, DEV[5]).length, 5);
});

test('a slot over 512×1024 base64 characters is refused as too big; at the limit it is taken', () => {
  const { sync } = fresh();
  assert.strictEqual(SYNC.CT_MAX, 512 * 1024);
  assert.deepStrictEqual(sync.put(KEY_A, DEV[0], blobOf('A'.repeat(512 * 1024 + 4)), 0), { error: 'big' });
  assert.strictEqual(sync.put(KEY_A, DEV[0], blobOf('A'.repeat(512 * 1024)), 0).ok, true);
});

test('a device number and a blob of the wrong shape are refused', () => {
  const { sync, dir } = fresh();
  for (const dev of ['short', 'Dev0aaaaaaaaaaa!', 'Dev0aaaaaaaaaaaaa', '../../etc/passwd', 16, null]) assert.deepStrictEqual(sync.put(KEY_A, dev, BLOB, 0), { error: 'dev' }, String(dev));
  assert.deepStrictEqual(sync.put(KEY_A, DEV[0], { v: 1, ct: 'x' }, 0), { error: 'blob' });
  assert.deepStrictEqual(sync.put(KEY_A, DEV[0], Object.assign({}, BLOB, { v: 2 }), 0), { error: 'blob' });
  assert.deepStrictEqual(sync.put('../' + KEY_A, DEV[0], BLOB, 0), { error: 'key' });
  assert.strictEqual(SYNC.validDev(DEV[0]), true);
  assert.strictEqual(SYNC.validDev('short'), false);
  assert.deepStrictEqual(files(dir), []);
});

test('slots not uploaded for 90 days are removed by prune, and an empty account file goes too', () => {
  const { sync, clock, dir } = fresh();
  sync.put(KEY_A, DEV[0], BLOB, 0);
  sync.put(KEY_B, DEV[0], BLOB, 0);
  clock.t += 2 * DAY; sync.put(KEY_A, DEV[1], BLOB, 0);
  clock.t += 89 * DAY;                          /* DEV[0]: 91 days old, DEV[1]: 89 days old */
  sync.prune();
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[2]).map(s => s.dev), [DEV[1]]);
  assert.deepStrictEqual(sync.pull(KEY_B, DEV[2]), []);
  assert.deepStrictEqual(files(dir), [KEY_A + '.json']);
});

test('an old slot is not handed out or counted toward five even before prune runs', () => {
  const { sync, clock } = fresh();
  for (let i = 0; i < 5; i++) sync.put(KEY_A, DEV[i], BLOB, 0);
  clock.t += 91 * DAY;
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[5]), []);
  assert.strictEqual(sync.put(KEY_A, DEV[5], BLOB, 0).ok, true);
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[0]).map(s => s.dev), [DEV[5]]);
});

test('prune runs when the store starts', () => {
  const { dir, clock, sync } = fresh();
  sync.put(KEY_A, DEV[0], BLOB, 0);
  clock.t += 91 * DAY;
  SYNC.init(dir, { now: () => clock.t });
  assert.deepStrictEqual(files(dir), []);
});

test('drop with a device removes that slot; without one it removes every slot of the account', () => {
  const { sync, dir } = fresh();
  sync.put(KEY_A, DEV[0], BLOB, 0); sync.put(KEY_A, DEV[1], BLOB, 0); sync.put(KEY_B, DEV[0], BLOB, 0);
  sync.drop(KEY_A, DEV[0]);
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[2]).map(s => s.dev), [DEV[1]]);
  sync.drop(KEY_A, DEV[1]);
  assert.deepStrictEqual(files(dir), [KEY_B + '.json']);
  sync.put(KEY_A, DEV[0], BLOB, 0); sync.put(KEY_A, DEV[1], BLOB, 0);
  sync.drop(KEY_A);
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[2]), []);
  assert.deepStrictEqual(files(dir).sort(), [KEY_A + '.json', KEY_B + '.json'], 'the account keeps only when it was turned off everywhere');
  assert.strictEqual(sync.pull(KEY_B, DEV[2]).length, 1);
  sync.erase(KEY_A);
  assert.deepStrictEqual(files(dir), [KEY_B + '.json'], 'erase (account deleted) leaves nothing');
});

/* ---- 모든 기기에서 지우기: the account remembers when (offAt), so a device turned on before it cannot upload again ---- */
test('off on every device leaves offAt; a device turned on before it is told off, one turned on after it is taken', () => {
  const { sync, clock, dir } = fresh();
  const on = clock.t;
  sync.put(KEY_A, DEV[0], BLOB, on); sync.put(KEY_A, DEV[1], BLOB, on);
  assert.strictEqual(sync.offAt(KEY_A), 0);
  clock.t += 1000;
  assert.deepStrictEqual(sync.drop(KEY_A), { ok: true });
  const offAt = clock.t;
  assert.strictEqual(sync.offAt(KEY_A), offAt);
  clock.t += 1000;
  assert.deepStrictEqual(sync.put(KEY_A, DEV[1], BLOB, on), { error: 'off' });
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[2]), [], 'nothing came back');
  assert.strictEqual(sync.put(KEY_A, DEV[0], BLOB, offAt).ok, true, 'turned on again at or after the off');
  assert.strictEqual(sync.put(KEY_A, DEV[1], BLOB, clock.t).ok, true);
  assert.deepStrictEqual(sync.put(KEY_A, DEV[2], BLOB, on), { error: 'off' }, 'still remembered after new slots');
  assert.strictEqual(sync.offAt(KEY_A), offAt);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'sns-sync', KEY_A + '.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(saved).sort(), ['offAt', 'slots']);
  sync.drop(KEY_A, DEV[0]);
  assert.strictEqual(sync.offAt(KEY_A), offAt, 'dropping one slot keeps it');
  assert.strictEqual(sync.offAt(KEY_B), 0);
});

test('the time a device turned sync on is checked: a number, not before 1970, not more than a day ahead', () => {
  const { sync, clock } = fresh();
  for (const since of [undefined, null, 'x', -1, NaN, Infinity, clock.t + 2 * DAY]) assert.deepStrictEqual(sync.put(KEY_A, DEV[0], BLOB, since), { error: 'since' }, String(since));
  assert.strictEqual(sync.put(KEY_A, DEV[0], BLOB, clock.t + 3600000).ok, true);
});

test('prune keeps offAt for 90 days, then the empty account file goes', () => {
  const { sync, clock, dir } = fresh();
  sync.put(KEY_A, DEV[0], BLOB, clock.t);
  sync.drop(KEY_A);
  const offAt = clock.t;
  clock.t += 89 * DAY; sync.prune();
  assert.strictEqual(sync.offAt(KEY_A), offAt);
  assert.deepStrictEqual(sync.put(KEY_A, DEV[0], BLOB, offAt - 1), { error: 'off' });
  clock.t += 2 * DAY; sync.prune();
  assert.deepStrictEqual(files(dir), []);
  assert.strictEqual(sync.offAt(KEY_A), 0);
});

test('prune keeps offAt beside slots made after it and drops it when it is old', () => {
  const { sync, clock } = fresh();
  sync.drop(KEY_A);
  const offAt = clock.t;
  clock.t += 80 * DAY; sync.put(KEY_A, DEV[0], BLOB, clock.t);
  clock.t += 5 * DAY; sync.prune();
  assert.strictEqual(sync.offAt(KEY_A), offAt);
  clock.t += 10 * DAY; sync.prune();
  assert.strictEqual(sync.offAt(KEY_A), 0);
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[1]).map(s => s.dev), [DEV[0]]);
});

test('another account’s slots are never seen', () => {
  const { sync } = fresh();
  sync.put(KEY_A, DEV[0], blobOf('YQ=='), 0);
  sync.put(KEY_B, DEV[1], blobOf('Yg=='), 0);
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[2]).map(s => s.blob.ct), ['YQ==']);
  assert.deepStrictEqual(sync.pull(KEY_B, DEV[2]).map(s => s.blob.ct), ['Yg==']);
});

test('the file is named by the account key, keeps only the locked blob and its time, and leaves no part-written copy', () => {
  const { sync, dir, clock } = fresh();
  sync.put(KEY_A, DEV[0], Object.assign({}, BLOB, { extra: 'dropped' }), 0);
  assert.deepStrictEqual(files(dir), [KEY_A + '.json']);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'sns-sync', KEY_A + '.json'), 'utf8'));
  assert.deepStrictEqual(saved, { slots: { [DEV[0]]: { at: clock.t, blob: BLOB } } });
  fs.writeFileSync(path.join(dir, 'sns-sync', KEY_A + '.json.tmp7'), 'half');
  SYNC.init(dir, { now: () => clock.t });
  assert.deepStrictEqual(files(dir), [KEY_A + '.json']);
});

/* ---- account.js: the account key for sync, handed only to the server, with writes counted per account ---- */
const MAIL = { configured: false, send: async () => ({ sent: false, configured: false }) };
const OLD = 'tok_aQ7xK2mP9vR4sT8wY3zN6bH1jL5c', NEW = 'tok_bQ7xK2mP9vR4sT8wY3zN6bH1jL5c';
function accountOf() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sns-sync-acct-'));
  const account = require('../../api/account.js').init(dir, MAIL);
  assert.deepStrictEqual(account.register({ id: 'sync_user', token: OLD, terms: true }), { ok: true });
  return account;
}

test('syncKey hands back the account key for a signed-in device and refuses others', () => {
  const account = accountOf();
  const r = account.syncKey({ id: 'sync_user', token: OLD });
  assert.deepStrictEqual(r, { ok: true, key: account.keyFor('sync_user', OLD) });
  assert.match(r.key, /^[0-9a-f]{64}$/);
  assert.deepStrictEqual(account.syncKey({ id: 'sync_user', token: NEW }), { error: 'auth' });
  assert.deepStrictEqual(account.syncKey({ id: 'nobody', token: OLD }), { error: 'auth' });
  assert.deepStrictEqual(account.syncKey(null), { error: 'auth' });
});

test('syncKey counts writes: 60 an hour per account, reads are not counted', () => {
  const account = accountOf();
  for (let i = 0; i < 100; i++) assert.strictEqual(account.syncKey({ id: 'sync_user', token: OLD }).ok, true);
  for (let i = 0; i < 60; i++) assert.strictEqual(account.syncKey({ id: 'sync_user', token: OLD }, true).ok, true, 'write ' + i);
  assert.deepStrictEqual(account.syncKey({ id: 'sync_user', token: OLD }, true), { error: 'rate' });
  assert.strictEqual(account.syncKey({ id: 'sync_user', token: OLD }).ok, true);
  /* a stranger is turned away as a stranger, not told about the limit */
  assert.deepStrictEqual(account.syncKey({ id: 'sync_user', token: NEW }, true), { error: 'auth' });
});

/* ---- a read that fails for a passing reason (too many open files, a busy disk) must never empty an account's slots ---- */
function failReadOnce(code) {
  const real = fs.readFileSync;
  let left = 1;
  fs.readFileSync = function (file) {
    if (left > 0 && String(file).includes(path.join('sns-sync', ''))) { left -= 1; const e = new Error(code + ': passing trouble'); e.code = code; throw e; }
    return real.apply(fs, arguments);
  };
  return () => { fs.readFileSync = real; };
}

test('a put whose read fails is refused and the other slots survive', () => {
  const { sync } = fresh();
  for (let i = 0; i < 3; i++) sync.put(KEY_A, DEV[i], BLOB, 0);
  const restore = failReadOnce('EMFILE');
  let r;
  try { r = sync.put(KEY_A, DEV[3], BLOB, 0); } finally { restore(); }
  assert.deepStrictEqual(r, { error: 'save' });
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[5]).map(s => s.dev).sort(), [DEV[0], DEV[1], DEV[2]]);
});

test('a drop of one slot whose read fails is refused and removes nothing', () => {
  const { sync } = fresh();
  sync.put(KEY_A, DEV[0], BLOB, 0); sync.put(KEY_A, DEV[1], BLOB, 0);
  const restore = failReadOnce('EIO');
  let r;
  try { r = sync.drop(KEY_A, DEV[0]); } finally { restore(); }
  assert.deepStrictEqual(r, { error: 'save' });
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[5]).map(s => s.dev).sort(), [DEV[0], DEV[1]]);
  assert.deepStrictEqual(sync.drop(KEY_A, DEV[0]), { ok: true });
  assert.deepStrictEqual(sync.drop(KEY_A), { ok: true });
});

test('prune leaves a file it cannot read, and a pull says it could not read rather than “none”', () => {
  const { sync, dir, clock } = fresh();
  sync.put(KEY_A, DEV[0], BLOB, 0);
  clock.t += 91 * DAY;
  let restore = failReadOnce('EMFILE');
  try { sync.prune(); } finally { restore(); }
  assert.deepStrictEqual(files(dir), [KEY_A + '.json']);
  restore = failReadOnce('EMFILE');
  let seen;
  try { seen = sync.pull(KEY_A, DEV[1]); } finally { restore(); }
  assert.strictEqual(seen, null);
  sync.prune();
  assert.deepStrictEqual(files(dir), []);
});

test('a file that is really damaged (not JSON) still counts as empty and is replaced', () => {
  const { sync, dir } = fresh();
  fs.writeFileSync(path.join(dir, 'sns-sync', KEY_A + '.json'), '{"slots":');
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[1]), []);
  assert.strictEqual(sync.put(KEY_A, DEV[0], BLOB, 0).ok, true);
  assert.deepStrictEqual(sync.pull(KEY_A, DEV[1]).map(s => s.dev), [DEV[0]]);
  fs.writeFileSync(path.join(dir, 'sns-sync', KEY_B + '.json'), 'not json');
  sync.prune();
  assert.deepStrictEqual(files(dir), [KEY_A + '.json']);
});
