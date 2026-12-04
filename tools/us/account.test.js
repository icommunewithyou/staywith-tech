'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MAIL = { configured: false, send: async () => ({ sent: false, configured: false }) };
const fresh = () => require('../../api/account.js').init(fs.mkdtempSync(path.join(os.tmpdir(), 'account-')), MAIL);
const TOKEN = 'tok_' + 'a'.repeat(28);
const REC = { salt: 'c2FsdA==', seals: [0, 1, 2, 3, 4].map(() => ({ iv: 'aXY=', ct: 'Y3Q=' })) };

test('an account can be registered with only an ID and a token, and the recovery seal added later', () => {
  const account = fresh();
  assert.deepStrictEqual(account.register({ id: 'first_user', token: TOKEN, terms: true }), { ok: true });
  assert.strictEqual(account.status({ id: 'first_user', token: TOKEN }).recovery, false);
  assert.deepStrictEqual(account.update({ id: 'first_user', token: TOKEN, rec: REC }), { ok: true });
  assert.strictEqual(account.status({ id: 'first_user', token: TOKEN }).recovery, true);
});

test('a recovery seal that is sent but malformed is still refused', () => {
  const account = fresh();
  assert.deepStrictEqual(account.register({ id: 'bad_seal', token: TOKEN, terms: true, rec: { salt: 'x', seals: [] } }), { error: 'rec' });
});

test('the marketing choice is off unless the visitor said yes, and is kept with the date it was made', () => {
  const account = fresh();
  account.register({ id: 'quiet_one', token: TOKEN, terms: true });
  assert.strictEqual(account.status({ id: 'quiet_one', token: TOKEN }).marketing, false);

  account.register({ id: 'said_yes', token: TOKEN, terms: true, marketing: true });
  const s = account.status({ id: 'said_yes', token: TOKEN });
  assert.strictEqual(s.marketing, true);
  assert.strictEqual(typeof s.marketingAt, 'number');
  assert.strictEqual(typeof s.termsAt, 'number');
  assert.strictEqual(account.stats().marketing, 1);
});

test('only a real yes counts as agreeing to marketing', () => {
  const account = fresh();
  account.register({ id: 'truthy_one', token: TOKEN, terms: true, marketing: 'yes' });
  assert.strictEqual(account.status({ id: 'truthy_one', token: TOKEN }).marketing, false);
});

test('the marketing choice can be withdrawn and given again, only with the account token', () => {
  const account = fresh();
  account.register({ id: 'changer', token: TOKEN, terms: true, marketing: true });
  assert.deepStrictEqual(account.marketing({ id: 'changer', token: 'tok_' + 'z'.repeat(28), on: false }), { error: 'auth' });
  assert.strictEqual(account.status({ id: 'changer', token: TOKEN }).marketing, true);
  assert.deepStrictEqual(account.marketing({ id: 'changer', token: TOKEN, on: false }), { ok: true, marketing: false });
  assert.strictEqual(account.status({ id: 'changer', token: TOKEN }).marketing, false);
  assert.strictEqual(account.stats().marketing, 0);
  assert.deepStrictEqual(account.marketing({ id: 'changer', token: TOKEN, on: true }), { ok: true, marketing: true });
});

test('status is refused without the right token', () => {
  const account = fresh();
  account.register({ id: 'private_one', token: TOKEN, terms: true });
  assert.deepStrictEqual(account.status({ id: 'private_one', token: 'tok_' + 'z'.repeat(28) }), { error: 'auth' });
  assert.deepStrictEqual(account.status(null), { error: 'auth' });
});

test('e-mail recovery answers "answers" for an account that has no recovery seal yet', async () => {
  const account = fresh();
  account.register({ id: 'no_seal', token: TOKEN, terms: true });
  const r = await account.recoverPass('no_seal', ['a', 'b', 'c', 'd', 'e'], 'someone@example.com', 'en');
  assert.deepStrictEqual(r, { error: 'answers' });
});

test('sign-up is refused unless the terms were accepted', () => {
  const account = fresh();
  assert.deepStrictEqual(account.register({ id: 'no_terms', token: TOKEN }), { error: 'terms' });
  assert.deepStrictEqual(account.register({ id: 'no_terms', token: TOKEN, terms: 'yes' }), { error: 'terms' });
  assert.strictEqual(account.check('no_terms').available, true);
});

test('registering again with the same token succeeds and can add the recovery seal, but another token is told the ID is taken', () => {
  const account = fresh();
  account.register({ id: 'twice', token: TOKEN, terms: true, marketing: true });
  assert.deepStrictEqual(account.register({ id: 'twice', token: TOKEN, terms: true, rec: REC }), { ok: true });
  const s = account.status({ id: 'twice', token: TOKEN });
  assert.strictEqual(s.recovery, true);
  assert.strictEqual(s.marketing, true);
  assert.deepStrictEqual(account.register({ id: 'twice', token: 'tok_' + 'z'.repeat(28), terms: true }), { error: 'taken' });
});

const PUSH_A = 'a'.repeat(32), PUSH_B = 'b'.repeat(32);

test('alerts can reach only the browsers of people whose marketing choice is on', () => {
  const account = fresh();
  account.register({ id: 'with_push', token: TOKEN, terms: true, marketing: true, pushId: PUSH_A });
  account.register({ id: 'no_consent', token: TOKEN, terms: true, pushId: PUSH_B });
  account.register({ id: 'no_browser', token: TOKEN, terms: true, marketing: true });
  assert.deepStrictEqual(account.marketingPush(), [PUSH_A]);
  account.marketing({ id: 'no_consent', token: TOKEN, on: true, pushId: PUSH_B });
  assert.deepStrictEqual(account.marketingPush().sort(), [PUSH_A, PUSH_B]);
  account.marketing({ id: 'with_push', token: TOKEN, on: false });
  assert.deepStrictEqual(account.marketingPush(), [PUSH_B]);
});

test('turning marketing on again without naming a browser keeps the one already linked, and a malformed one is ignored', () => {
  const account = fresh();
  account.register({ id: 'keeper', token: TOKEN, terms: true, marketing: true, pushId: PUSH_A });
  account.marketing({ id: 'keeper', token: TOKEN, on: true });
  assert.deepStrictEqual(account.marketingPush(), [PUSH_A]);
  account.marketing({ id: 'keeper', token: TOKEN, on: true, pushId: 'not-a-push-id' });
  assert.deepStrictEqual(account.marketingPush(), [PUSH_A]);
});

test('a browser that turned its alerts off is no longer linked', () => {
  const account = fresh();
  account.register({ id: 'leaver', token: TOKEN, terms: true, marketing: true, pushId: PUSH_A });
  account.dropPush(PUSH_A);
  assert.deepStrictEqual(account.marketingPush(), []);
  assert.strictEqual(account.status({ id: 'leaver', token: TOKEN }).marketing, true, 'the choice itself stays');
});
