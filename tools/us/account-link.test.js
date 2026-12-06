'use strict';
/* one account on several devices: a signed-in device makes a six-digit code, the new device claims it with its own token */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAIL = { configured: false, send: async () => ({ sent: false, configured: false }) };
const MINUTE = 60000, DAY = 24 * 3600000;
function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'link-'));
  const clock = { t: Date.UTC(2026, 11, 6, 12) };
  const account = require('../../api/account.js').init(dir, MAIL, { now: () => clock.t });
  return { dir, clock, account };
}
const tok = (c) => 'tok_' + c.repeat(28);
const PC = tok('a'), PHONE = tok('b'), PAD = tok('c');
const CHECK = { salt: 'c2FsdHNhbHRzYWx0c2FsdA==', iv: 'aXZpdml2aXZpdml2', ct: 'Y2hlY2stYm94' };
const ID = 'first_user';
/* the proof that the new device opened the check: the maker sends the lock (a hash), the joiner sends the key */
const KEY = 'c2VjcmV0LXNlY3JldC1zZWNyZXQtc2VjcmV0LTAwMDE=';
const LOCK = require('crypto').createHash('sha256').update(KEY).digest('hex');
function signedUp() {
  const s = fresh();
  assert.deepStrictEqual(s.account.register({ id: ID, token: PC, terms: true }), { ok: true });
  return s;
}
function code(s, token) { const r = s.account.linkStart({ id: ID, token: token || PC, check: CHECK, lock: LOCK, kind: 'computer' }); assert.strictEqual(r.ok, true, JSON.stringify(r)); return r.code; }
/* a device is named by a short id from the list, never by its place in it */
const dev = (s, token, n) => s.account.devices({ id: ID, token }).devices[n].d;
const plain = (list) => list.map(({ d, ...rest }) => { assert.match(d, /^[0-9a-f]{12}$/); return rest; });
const wrongOf = (c) => (c === '000000' ? '000001' : '000000');

test('a signed-in device gets a six-digit code that lasts ten minutes; nobody else does', () => {
  const s = signedUp();
  const r = s.account.linkStart({ id: ID, token: PC, check: CHECK, lock: LOCK });
  assert.match(r.code, /^\d{6}$/);
  assert.strictEqual(r.expires_in, 600);
  assert.deepStrictEqual(s.account.linkStart({ id: ID, token: PHONE, check: CHECK, lock: LOCK }), { error: 'auth' });
  assert.deepStrictEqual(s.account.linkStart({ id: 'nobody_here', token: PC, check: CHECK, lock: LOCK }), { error: 'auth' });
  assert.deepStrictEqual(s.account.linkStart({ id: ID, token: PC }), { error: 'check' });
  assert.deepStrictEqual(s.account.linkStart({ id: ID, token: PC, check: { salt: 'x'.repeat(500), iv: 'a', ct: 'b' } }), { error: 'check' });
});

test('the new device reads the passphrase check with the code, then joins with its own token', () => {
  const s = signedUp();
  const c = code(s);
  assert.deepStrictEqual(s.account.linkCheck({ id: ID, code: c }, '1.1.1.1'), { ok: true, check: CHECK });
  const joined = s.account.linkClaim({ key: KEY, id: 'FIRST_user', code: c, token: PHONE, kind: 'phone' }, '1.1.1.1');
  assert.strictEqual(joined.ok, true);
  assert.strictEqual(joined.marketing, false);
  assert.strictEqual(s.account.status({ id: ID, token: PHONE }).ok, true);
  assert.strictEqual(s.account.status({ id: ID, token: PC }).ok, true);
  assert.strictEqual(s.account.keyFor(ID, PHONE), s.account.keyFor(ID, PC), 'one account, so one key for the feed');
  assert.strictEqual(s.account.member(ID, PHONE).name, ID);
});

test('a code works once, and not after ten minutes', () => {
  const s = signedUp();
  const c = code(s);
  assert.strictEqual(s.account.linkClaim({ key: KEY, id: ID, code: c, token: PHONE, kind: 'phone' }, '1.1.1.1').ok, true);
  assert.deepStrictEqual(s.account.linkClaim({ key: KEY, id: ID, code: c, token: PAD, kind: 'tablet' }, '1.1.1.1'), { error: 'code' });
  const late = code(s);
  s.clock.t += 10 * MINUTE + 1;
  assert.deepStrictEqual(s.account.linkCheck({ id: ID, code: late }, '1.1.1.1'), { error: 'code' });
  assert.deepStrictEqual(s.account.linkClaim({ key: KEY, id: ID, code: late, token: PAD, kind: 'tablet' }, '1.1.1.1'), { error: 'code' });
});

test('making a new code replaces the one before it', () => {
  const s = signedUp();
  const first = code(s);
  let second = code(s);
  while (second === first) second = code(s);
  assert.deepStrictEqual(s.account.linkCheck({ id: ID, code: first }, '1.1.1.1'), { error: 'code' });
  assert.strictEqual(s.account.linkCheck({ id: ID, code: second }, '2.2.2.2').ok, true);
});

test('five wrong codes throw the code away, even when the sixth try is right', () => {
  const s = signedUp();
  const c = code(s);
  for (let i = 0; i < 5; i++) assert.deepStrictEqual(s.account.linkCheck({ id: ID, code: wrongOf(c) }, '1.1.1.' + i), { error: 'code' });
  assert.deepStrictEqual(s.account.linkClaim({ key: KEY, id: ID, code: c, token: PHONE, kind: 'phone' }, '9.9.9.9'), { error: 'code' });
  assert.deepStrictEqual(s.account.status({ id: ID, token: PHONE }), { error: 'auth' });
});

test('one address gets ten wrong tries an hour, whatever ID it names', () => {
  const s = signedUp();
  for (let i = 0; i < 10; i++) assert.deepStrictEqual(s.account.linkCheck({ id: 'someone_' + i, code: '123456' }, '7.7.7.7'), { error: 'code' });
  const c = code(s);
  assert.deepStrictEqual(s.account.linkCheck({ id: ID, code: c }, '7.7.7.7'), { error: 'rate' });
  assert.deepStrictEqual(s.account.linkClaim({ key: KEY, id: ID, code: c, token: PHONE, kind: 'phone' }, '7.7.7.7'), { error: 'rate' });
  assert.strictEqual(s.account.linkCheck({ id: ID, code: c }, '8.8.8.8').ok, true, 'another address is not held back');
  s.clock.t += 3600000 + 1;
  const again = code(s);
  assert.strictEqual(s.account.linkCheck({ id: ID, code: again }, '7.7.7.7').ok, true);
});

test('a join is refused for a bad token, a token already on the account, or an odd kind of device', () => {
  const s = signedUp();
  const c = code(s);
  assert.deepStrictEqual(s.account.linkClaim({ key: KEY, id: ID, code: c, token: 'short', kind: 'phone' }, '1.1.1.1'), { error: 'token' });
  assert.deepStrictEqual(s.account.linkClaim({ key: KEY, id: ID, code: c, token: PC, kind: 'phone' }, '1.1.1.1'), { error: 'token' });
  const r = s.account.linkClaim({ key: KEY, id: ID, code: c, token: PHONE, kind: '<b>fridge</b>' }, '1.1.1.1');
  assert.strictEqual(r.ok, true);
  assert.strictEqual(s.account.devices({ id: ID, token: PC }).devices[1].kind, '');
});

test('the device list shows kind, the day added and the day last used, and marks the one asking', () => {
  const s = signedUp();
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  s.clock.t += 2 * DAY;
  s.account.status({ id: ID, token: PHONE });
  const list = s.account.devices({ id: ID, token: PHONE });
  assert.strictEqual(list.max, 5);
  assert.deepStrictEqual(plain(list.devices), [
    { n: 0, kind: 'computer', added: '2026-12-06', seen: '2026-12-06', current: false },
    { n: 1, kind: 'phone', added: '2026-12-06', seen: '2026-12-08', current: true },
  ]);
  assert.ok(!JSON.stringify(list).includes(PHONE) && !/[0-9a-f]{64}/.test(JSON.stringify(list)), 'no token and no hash leaves the server');
  assert.deepStrictEqual(s.account.devices({ id: ID, token: PAD }), { error: 'auth' });
});

test('an account takes five devices; the sixth is told it is full before a code is made', () => {
  const s = signedUp();
  for (const c of ['b', 'c', 'd', 'e']) assert.strictEqual(s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: tok(c), kind: 'phone' }, '1.1.1.1').ok, true);
  assert.deepStrictEqual(s.account.linkStart({ id: ID, token: PC, check: CHECK, lock: LOCK }), { error: 'full' });
});

test('a removed device can no longer act; the last one cannot be removed', () => {
  const s = signedUp();
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PAD, d: 'aaaaaaaaaaaa' }), { error: 'auth' });
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PHONE, d: 'aaaaaaaaaaaa' }), { error: 'none' });
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PHONE, n: 0 }), { error: 'none' }, 'a place in the list names nothing');
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PHONE, d: dev(s, PHONE, 0) }), { ok: true });
  assert.deepStrictEqual(s.account.status({ id: ID, token: PC }), { error: 'auth' });
  assert.strictEqual(s.account.status({ id: ID, token: PHONE }).ok, true);
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PHONE, d: dev(s, PHONE, 0) }), { error: 'last' });
  assert.deepStrictEqual(s.account.register({ id: ID, token: PC, terms: true }), { error: 'taken' }, 'the removed browser cannot walk back in through sign-up');
});

test('devices are kept across a restart; a code is not', () => {
  const s = signedUp();
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  const waiting = code(s);
  s.account.flush();
  const again = require('../../api/account.js').init(s.dir, MAIL, { now: () => s.clock.t });
  assert.strictEqual(again.status({ id: ID, token: PHONE }).ok, true);
  assert.strictEqual(again.devices({ id: ID, token: PC }).devices.length, 2);
  assert.deepStrictEqual(again.linkCheck({ id: ID, code: waiting }, '1.1.1.1'), { error: 'code' });
});

test('every device of an account may do what the first could: the seal, marketing, the same-browser sign-up retry, deleting', () => {
  const s = signedUp();
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  assert.deepStrictEqual(s.account.register({ id: ID, token: PHONE, terms: true }), { ok: true });
  assert.strictEqual(s.account.marketing({ id: ID, token: PHONE, on: true }).marketing, true);
  assert.strictEqual(s.account.status({ id: ID, token: PC }).marketing, true);
  assert.deepStrictEqual(s.account.remove({ id: ID, token: PHONE }), { ok: true });
  assert.deepStrictEqual(s.account.status({ id: ID, token: PC }), { error: 'auth' }, 'deleting the account ends it on every device');
});

test('the operator sees how many accounts have one, two, or more devices, and nothing about whose', () => {
  const s = signedUp();
  s.account.register({ id: 'second_user', token: tok('x'), terms: true });
  s.account.register({ id: 'third_user', token: tok('y'), terms: true });
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PAD, kind: 'tablet' }, '1.1.1.1');
  const c2 = s.account.linkStart({ id: 'second_user', token: tok('x'), check: CHECK, lock: LOCK }).code;
  s.account.linkClaim({ key: KEY, id: 'second_user', code: c2, token: tok('z'), kind: 'phone' }, '1.1.1.1');
  assert.deepStrictEqual(s.account.stats().devices, { one: 1, two: 1, more: 1 });
});

test('the join answer carries the recovery seal, so the new device is not asked the five questions again', () => {
  const s = signedUp();
  const REC = { salt: 'c2FsdA==', seals: [0, 1, 2, 3, 4].map(() => ({ iv: 'aXY=', ct: 'Y3Q=' })) };
  s.account.update({ id: ID, token: PC, rec: REC });
  const r = s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  assert.deepStrictEqual(r.rec, REC);
  const none = signedUp();
  assert.strictEqual(none.account.linkClaim({ key: KEY, id: ID, code: code(none), token: PHONE, kind: 'phone' }, '1.1.1.1').rec, null);
});

test('an account with one device keeps no day of last use: signing in writes nothing new about it', () => {
  const s = signedUp();
  s.account.flush();
  const before = fs.readFileSync(path.join(s.dir, 'accounts.json'), 'utf8');
  s.clock.t += 3 * DAY;
  assert.strictEqual(s.account.status({ id: ID, token: PC }).ok, true);
  code(s);
  s.account.flush();
  assert.strictEqual(fs.readFileSync(path.join(s.dir, 'accounts.json'), 'utf8'), before);
  assert.deepStrictEqual(plain(s.account.devices({ id: ID, token: PC }).devices), [{ n: 0, kind: '', added: '2026-12-06', seen: null, current: true }]);
});

test('back to one device, the list and its days are dropped from the record', () => {
  const s = signedUp();
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PHONE, d: dev(s, PHONE, 0) }), { ok: true });
  s.account.flush();
  const kept = JSON.parse(fs.readFileSync(path.join(s.dir, 'accounts.json'), 'utf8'));
  assert.ok(!JSON.stringify(kept).includes('"devices"'));
  assert.strictEqual(s.account.status({ id: ID, token: PHONE }).ok, true);
  assert.deepStrictEqual(s.account.status({ id: ID, token: PC }), { error: 'auth' });
  assert.deepStrictEqual(plain(s.account.devices({ id: ID, token: PHONE }).devices), [{ n: 0, kind: '', added: '2026-12-06', seen: null, current: true }]);
});

test('a code does not outlive its account: the same ID signed up again cannot be joined with it', () => {
  const s = signedUp();
  const c = code(s);
  assert.deepStrictEqual(s.account.remove({ id: ID, token: PC }), { ok: true });
  assert.deepStrictEqual(s.account.register({ id: ID, token: PAD, terms: true }), { ok: true });
  assert.deepStrictEqual(s.account.linkCheck({ id: ID, code: c }, '1.1.1.1'), { error: 'code' });
  assert.deepStrictEqual(s.account.linkClaim({ key: KEY, id: ID, code: c, token: PHONE, kind: 'phone' }, '1.1.1.2'), { error: 'code' });
});

test('removing a device throws away a code that is waiting, so a removed device cannot let another one in', () => {
  const s = signedUp();
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  const c = code(s, PHONE);
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PC, d: dev(s, PC, 1) }), { ok: true });
  assert.deepStrictEqual(s.account.linkClaim({ key: KEY, id: ID, code: c, token: PAD, kind: 'tablet' }, '1.1.1.1'), { error: 'code' });
});

test('a device is removed by its own id: a list that changed in the meantime removes the right one or none', () => {
  const s = signedUp();
  for (const c of ['b', 'c', 'd']) s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: tok(c), kind: 'phone' }, '1.1.1.1');
  const seenByPc = s.account.devices({ id: ID, token: PC }).devices;
  assert.strictEqual(new Set(seenByPc.map(x => x.d)).size, 4);
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: tok('d'), d: seenByPc[1].d }), { ok: true });
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PC, d: seenByPc[2].d }), { ok: true });
  assert.deepStrictEqual(s.account.status({ id: ID, token: tok('c') }), { error: 'auth' });
  assert.strictEqual(s.account.status({ id: ID, token: tok('d') }).ok, true);
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PC, d: seenByPc[1].d }), { error: 'none' });
});

test('joining needs the key that only the passphrase gives: the ID and the code alone are not enough', () => {
  const s = signedUp();
  assert.deepStrictEqual(s.account.linkStart({ id: ID, token: PC, check: CHECK }), { error: 'check' }, 'a code is not made without a lock');
  assert.deepStrictEqual(s.account.linkStart({ id: ID, token: PC, check: CHECK, lock: 'short' }), { error: 'check' });
  const c = code(s);
  assert.deepStrictEqual(s.account.linkClaim({ id: ID, code: c, token: PHONE, kind: 'phone' }, '2.2.2.1'), { error: 'proof' });
  assert.deepStrictEqual(s.account.linkClaim({ id: ID, code: c, token: PHONE, kind: 'phone', key: 'not-the-key' }, '2.2.2.2'), { error: 'proof' });
  assert.deepStrictEqual(s.account.linkClaim({ id: ID, code: c, token: PHONE, kind: 'phone', key: { a: 1 } }, '2.2.2.3'), { error: 'proof' });
  assert.deepStrictEqual(s.account.status({ id: ID, token: PHONE }), { error: 'auth' });
  assert.strictEqual(s.account.linkClaim({ id: ID, code: c, token: PHONE, kind: 'phone', key: KEY }, '2.2.2.4').ok, true);
});

test('wrong keys count like wrong codes: five of them throw the code away', () => {
  const s = signedUp();
  const c = code(s);
  for (let i = 0; i < 5; i++) assert.deepStrictEqual(s.account.linkClaim({ id: ID, code: c, token: PHONE, kind: 'phone', key: 'guess-' + i }, '3.3.3.' + i), { error: 'proof' });
  assert.deepStrictEqual(s.account.linkClaim({ id: ID, code: c, token: PHONE, kind: 'phone', key: KEY }, '3.3.3.9'), { error: 'code' });
});

test('a device does not remove itself', () => {
  const s = signedUp();
  s.account.linkClaim({ key: KEY, id: ID, code: code(s), token: PHONE, kind: 'phone' }, '1.1.1.1');
  assert.deepStrictEqual(s.account.deviceRemove({ id: ID, token: PHONE, d: dev(s, PHONE, 1) }), { error: 'self' });
  assert.strictEqual(s.account.status({ id: ID, token: PHONE }).ok, true);
});

test('a very long address is counted under a short key, so it cannot fill the memory or dodge the limit', () => {
  const s = signedUp();
  const long = '9'.repeat(64);
  for (let i = 0; i < 10; i++) assert.deepStrictEqual(s.account.linkCheck({ id: 'nobody_' + i, code: '123456' }, long + 'x'.repeat(4000) + i), { error: 'code' });
  assert.deepStrictEqual(s.account.linkCheck({ id: 'nobody_x', code: '123456' }, long + 'something else'), { error: 'rate' });
});
