'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAIL = { configured: false, send: async () => ({ sent: false, configured: false }) };
const tmpDir = (name) => fs.mkdtempSync(path.join(os.tmpdir(), name));
const fresh = () => require('../../api/account.js').init(tmpDir('account-more-'), MAIL);
const TOKEN = 'tok_' + 'd'.repeat(28);

test('the same browser signing up again can still change its marketing choice', () => {
  const account = fresh();
  account.register({ id: 'twice_one', token: TOKEN, terms: true, marketing: true });
  assert.strictEqual(account.status({ id: 'twice_one', token: TOKEN }).marketing, true);
  assert.deepStrictEqual(account.register({ id: 'twice_one', token: TOKEN, terms: true, marketing: false }), { ok: true });
  assert.strictEqual(account.status({ id: 'twice_one', token: TOKEN }).marketing, false, 'a no on the second try is kept');
  account.register({ id: 'twice_one', token: TOKEN, terms: true });
  assert.strictEqual(account.status({ id: 'twice_one', token: TOKEN }).marketing, false, 'saying nothing changes nothing');
});

test('recovery tries are limited per address as well as per ID', async () => {
  const account = fresh();
  const answers = ['a', 'b', 'c', 'd', 'e'];
  let last = null;
  for (let i = 0; i < 25; i++) last = await account.recoverPass('nobody_' + i, answers, 'someone@example.com', 'en', '203.0.113.5');
  assert.deepStrictEqual(last, { error: 'rate' });
  assert.deepStrictEqual(await account.recoverPass('nobody_x', answers, 'someone@example.com', 'en', '203.0.113.6'), { error: 'answers' }, 'another address is not held back');
});

test('a sign-up is on disk as soon as it is accepted', () => {
  const dir = tmpDir('account-more-');
  require('../../api/account.js').init(dir, MAIL).register({ id: 'on_disk', token: TOKEN, terms: true });
  const again = require('../../api/account.js').init(dir, MAIL);
  assert.deepStrictEqual(again.check('on_disk'), { ok: true, available: false });
});

test('a pairing code works once, whether it arrives as text or as a number', () => {
  const places = require('../../api/places.js').init(tmpDir('places-'), (p) => (Array.isArray(p) ? p : []));
  const made = places.pair({ places: [] });
  /* a code that starts with 0 cannot arrive as a number, so that case is tried as text */
  const typed = /^0/.test(made.code) ? made.code : Number(made.code);
  assert.ok(places.claim(typed), 'accepted the first time');
  assert.strictEqual(places.claim(typed), null, 'the second try is refused');
  assert.strictEqual(places.claim(made.code), null);
});

test('a flood of tries on other IDs does not hand back tries on the first one', async () => {
  const account = fresh();
  const answers = ['a', 'b', 'c', 'd', 'e'];
  for (let i = 0; i < 6; i++) await account.recoverPass('victim_id', answers, 'someone@example.com', 'en');
  assert.deepStrictEqual(await account.recoverPass('victim_id', answers, 'someone@example.com', 'en'), { error: 'rate' });
  for (let i = 0; i < 20050; i++) await account.recoverPass('junk_' + i, answers, 'someone@example.com', 'en');
  assert.deepStrictEqual(await account.recoverPass('victim_id', answers, 'someone@example.com', 'en'), { error: 'rate' });
});

test('guessing pairing codes from one address is cut off', () => {
  const places = require('../../api/places.js').init(tmpDir('places-'), (p) => (Array.isArray(p) ? p : []));
  const made = places.pair({ places: [] });
  for (let i = 0; i < 20; i++) places.claim('x' + i, '203.0.113.9');
  assert.strictEqual(places.claim(made.code, '203.0.113.9'), null, 'the guesser is held back even with the right code');
  assert.ok(places.claim(made.code, '203.0.113.10'), 'someone else can still use it');
});
