'use strict';
/* a locked copy kept on the server: turned on from a signed-in device, opened on a new one with the ID and a proof made from the passphrase */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAIL = { configured: false, send: async () => ({ sent: false, configured: false }) };
const DAY = 24 * 3600000;
const tok = (c) => 'tok_' + c.repeat(28);
const OLD = tok('a'), NEW = tok('b');
const ID = 'phone_only';
const PROOF = 'ab'.repeat(32), OTHER = 'cd'.repeat(32);
const CHECK = { salt: 'c2FsdHNhbHRzYWx0c2FsdA==', iv: 'aXZpdml2aXZpdml2', ct: 'Y2hlY2stYm94' };
const KEY = 'c2VjcmV0LXNlY3JldC1zZWNyZXQtc2VjcmV0LTAwMDE=';
const LOCK = require('crypto').createHash('sha256').update(KEY).digest('hex');
const HAS = () => true, NONE = () => false;
function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-'));
  const clock = { t: Date.UTC(2026, 11, 6, 12) };
  const account = require('../../api/account.js').init(dir, MAIL, { now: () => clock.t });
  assert.deepStrictEqual(account.register({ id: ID, token: OLD, terms: true }), { ok: true });
  return { dir, clock, account };
}
function kept() { const s = fresh(); const r = s.account.keepSet({ id: ID, token: OLD, proof: PROOF }); assert.strictEqual(r.ok, true, JSON.stringify(r)); s.key = r.key; return s; }
function join(s, token) { const c = s.account.linkStart({ id: ID, token: OLD, check: CHECK, lock: LOCK }).code; assert.strictEqual(s.account.linkClaim({ id: ID, code: c, key: KEY, token }).ok, true); }

test('a signed-in device turns safekeeping on with a proof; the status says so', () => {
  const s = fresh();
  assert.strictEqual(s.account.status({ id: ID, token: OLD }).keep, false);
  const r = s.account.keepSet({ id: ID, token: OLD, proof: PROOF });
  assert.strictEqual(r.ok, true);
  assert.match(r.key, /^[0-9a-f]{64}$/);
  assert.strictEqual(r.key, s.account.keyFor(ID, OLD));
  assert.strictEqual(s.account.status({ id: ID, token: OLD }).keep, true);
});
test('turning it on needs this account’s device and a proof of 64 hex characters', () => {
  const s = fresh();
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: NEW, proof: PROOF }), { error: 'auth' });
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: OLD, proof: 'short' }), { error: 'proof' });
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: OLD, proof: 'AB'.repeat(32) }), { error: 'proof' });
  assert.strictEqual(s.account.status({ id: ID, token: OLD }).keep, false);
});
test('a newer copy needs no proof once it is on, and is refused while it is off', () => {
  const s = fresh();
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: OLD }), { error: 'off' });
  s.account.keepSet({ id: ID, token: OLD, proof: PROOF });
  assert.strictEqual(s.account.keepSet({ id: ID, token: OLD }).ok, true);
});
test('a new device opens the copy with the ID and the proof, and is then a device of the account', () => {
  const s = kept();
  const look = s.account.keepOpen({ id: ID, proof: PROOF }, '203.0.113.5', HAS);
  assert.strictEqual(look.ok, true, JSON.stringify(look));
  assert.strictEqual(look.key, s.key);
  assert.strictEqual(s.account.devices({ id: ID, token: OLD }).devices.length, 1, 'looking adds no device');
  const r = s.account.keepOpen({ id: ID, proof: PROOF, token: NEW, kind: 'phone', join: true }, '203.0.113.5', HAS);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  assert.strictEqual(r.key, s.key);
  assert.strictEqual(r.marketing, false);
  assert.strictEqual(r.rec, null);
  const list = s.account.devices({ id: ID, token: NEW }).devices;
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[1].kind, 'phone');
  assert.strictEqual(list[1].current, true);
});
test('the ID is matched whatever its capitals', () => {
  const s = kept();
  assert.strictEqual(s.account.keepOpen({ id: 'Phone_Only', proof: PROOF, token: NEW, join: true }, '203.0.113.5', HAS).ok, true);
});
test('a wrong proof, an unknown ID, safekeeping that is off and a missing copy all get the same answer and add no device', () => {
  const s = kept();
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: OTHER, token: NEW }, '203.0.113.1', HAS), { error: 'proof' });
  assert.deepStrictEqual(s.account.keepOpen({ id: 'nobody_here', proof: PROOF, token: NEW }, '203.0.113.2', HAS), { error: 'proof' });
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: NEW }, '203.0.113.3', NONE), { error: 'proof' });
  const off = fresh();
  assert.deepStrictEqual(off.account.keepOpen({ id: ID, proof: PROOF, token: NEW }, '203.0.113.4', HAS), { error: 'proof' });
  assert.strictEqual(s.account.devices({ id: ID, token: OLD }).devices.length, 1);
  assert.deepStrictEqual(s.account.devices({ id: ID, token: NEW }), { error: 'auth' });
});
test('five wrong tries an hour for one ID from one address: the sixth is told to wait even with the right proof', () => {
  const s = kept();
  for (let i = 0; i < 5; i++) assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: OTHER }, '203.0.113.10', HAS), { error: 'proof' });
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: PROOF }, '203.0.113.10', HAS), { error: 'rate' });
});
test('a stranger who uses up their own tries does not shut the owner out', () => {
  const s = kept();
  for (let i = 0; i < 8; i++) s.account.keepOpen({ id: ID, proof: OTHER }, '203.0.113.10', HAS);
  assert.strictEqual(s.account.keepOpen({ id: ID, proof: PROOF }, '203.0.113.99', HAS).ok, true);
});
test('thirty wrong tries an hour for one ID, from however many addresses, and then everyone waits', () => {
  const s = kept();
  for (let i = 0; i < 30; i++) assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: OTHER }, '203.0.113.' + (10 + i), HAS), { error: 'proof' });
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: PROOF }, '203.0.113.200', HAS), { error: 'rate' });
});
test('the right proof uses up none of the ID’s tries', () => {
  const s = kept();
  for (let i = 0; i < 8; i++) assert.strictEqual(s.account.keepOpen({ id: ID, proof: PROOF }, '203.0.113.' + (10 + i), HAS).ok, true);
});
test('a try that is told to wait is not counted, so the wait ends an hour after the last real try', () => {
  const s = kept();
  for (let i = 0; i < 5; i++) s.account.keepOpen({ id: ID, proof: OTHER }, '203.0.113.10', HAS);
  s.clock.t += 30 * 60000;
  for (let i = 0; i < 10; i++) assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: OTHER }, '203.0.113.10', HAS), { error: 'rate' });
  s.clock.t += 31 * 60000;
  for (let i = 0; i < 5; i++) assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: OTHER }, '203.0.113.10', HAS), { error: 'proof' });
});
test('twenty tries an hour from one address, whatever IDs it names', () => {
  const s = kept();
  for (let i = 0; i < 20; i++) s.account.keepOpen({ id: 'guess_' + i, proof: OTHER, token: NEW }, '198.51.100.7', HAS);
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: NEW }, '198.51.100.7', HAS), { error: 'rate' });
});
test('the new device brings a token of its own: a bad one or one already on the account is refused', () => {
  const s = kept();
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: 'x', join: true }, '203.0.113.5', HAS), { error: 'token' });
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: PROOF, join: true }, '203.0.113.5', HAS), { error: 'token' });
});
test('joining twice with the same token adds one device: an answer lost on the way can be asked for again', () => {
  const s = kept();
  assert.strictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: NEW, join: true }, '203.0.113.5', HAS).ok, true);
  assert.strictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: NEW, join: true }, '203.0.113.5', HAS).ok, true);
  assert.strictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: OLD, join: true }, '203.0.113.5', HAS).ok, true);
  assert.strictEqual(s.account.devices({ id: ID, token: OLD }).devices.length, 2);
});
test('a full account loses no device to someone who only looks at the copy', () => {
  const s = kept();
  const others = [tok('c'), tok('d'), tok('e'), tok('f')];
  others.forEach((t) => { s.clock.t += DAY; join(s, t); });
  for (let i = 0; i < 4; i++) assert.strictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: tok('g') }, '203.0.113.5', HAS).ok, true);
  assert.strictEqual(s.account.devices({ id: ID, token: OLD }).devices.length, 5);
  others.forEach((t) => assert.ok(s.account.keyFor(ID, t)));
});
test('a newer copy locked with another passphrase is refused until its own proof comes with it', () => {
  const s = fresh();
  const A = { salt: 'c2FsdC1h' }, B = { salt: 'c2FsdC1i' };
  assert.strictEqual(s.account.keepSet({ id: ID, token: OLD, proof: PROOF, blob: A }).ok, true);
  assert.strictEqual(s.account.keepSet({ id: ID, token: OLD, blob: A }).ok, true);
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: OLD, blob: B }), { error: 'stale' });
  assert.strictEqual(s.account.keepSet({ id: ID, token: OLD, proof: OTHER, blob: B }).ok, true);
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: OLD, blob: A }), { error: 'stale' });
});
test('a copy that could not be stored leaves safekeeping as it was', () => {
  const s = fresh();
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: OLD, proof: PROOF }, () => ({ error: 'save' })), { error: 'save' });
  assert.strictEqual(s.account.status({ id: ID, token: OLD }).keep, false);
  let stored = null;
  const on = s.account.keepSet({ id: ID, token: OLD, proof: PROOF }, (key) => { stored = key; return { ok: true, at: 7 }; });
  assert.strictEqual(on.ok, true);
  assert.strictEqual(stored, on.key);
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: OLD, proof: OTHER }, () => ({ error: 'save' })), { error: 'save' });
  assert.strictEqual(s.account.keepOpen({ id: ID, proof: PROOF }, '203.0.113.5', HAS).ok, true);
});
test('nothing is stored for a device that is not on the account', () => {
  const s = fresh();
  let called = false;
  assert.deepStrictEqual(s.account.keepSet({ id: ID, token: NEW, proof: PROOF }, () => { called = true; return { ok: true, at: 1 }; }), { error: 'auth' });
  assert.strictEqual(called, false);
});
test('turning it off closes the door; the old proof opens nothing', () => {
  const s = kept();
  const r = s.account.keepOff({ id: ID, token: OLD });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.key, s.key);
  assert.strictEqual(s.account.status({ id: ID, token: OLD }).keep, false);
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: NEW }, '203.0.113.5', HAS), { error: 'proof' });
  assert.deepStrictEqual(s.account.keepOff({ id: ID, token: NEW }), { error: 'auth' });
});
test('a new passphrase brings a new proof: the old one stops working', () => {
  const s = kept();
  assert.strictEqual(s.account.keepSet({ id: ID, token: OLD, proof: OTHER }).ok, true);
  assert.deepStrictEqual(s.account.keepOpen({ id: ID, proof: PROOF, token: NEW }, '203.0.113.5', HAS), { error: 'proof' });
  assert.strictEqual(s.account.keepOpen({ id: ID, proof: OTHER, token: NEW }, '203.0.113.6', HAS).ok, true);
});
test('an account that already has five devices lets the new one in and drops the one unused the longest', () => {
  const s = kept();
  const others = [tok('c'), tok('d'), tok('e'), tok('f')];
  others.forEach((t, n) => { s.clock.t += DAY; join(s, t); });
  /* every device but the second is used on a later day */
  s.clock.t += DAY;
  [OLD, others[1], others[2], others[3]].forEach((t) => assert.ok(s.account.keyFor(ID, t)));
  s.clock.t += DAY;
  const r = s.account.keepOpen({ id: ID, proof: PROOF, token: NEW, kind: 'phone', join: true }, '203.0.113.5', HAS);
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  const list = s.account.devices({ id: ID, token: NEW }).devices;
  assert.strictEqual(list.length, 5);
  assert.deepStrictEqual(s.account.devices({ id: ID, token: others[0] }), { error: 'auth' });
  assert.ok(s.account.keyFor(ID, OLD));
});
test('safekeeping survives a restart, and ends with the account', () => {
  const s = kept();
  s.account.flush();
  const again = require('../../api/account.js').init(s.dir, MAIL, { now: () => s.clock.t });
  assert.strictEqual(again.status({ id: ID, token: OLD }).keep, true);
  assert.strictEqual(again.remove({ id: ID, token: OLD }).ok, true);
  assert.deepStrictEqual(again.keepOpen({ id: ID, proof: PROOF, token: NEW }, '203.0.113.5', HAS), { error: 'proof' });
});
