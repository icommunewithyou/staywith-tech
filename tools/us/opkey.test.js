'use strict';
/* The operator key (api/opkey.js): set once with a setup code only the server holds, changed with the current key,
   and kept on disk only as a salted scrypt hash (2026-12-17). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const OPKEY = require('../../api/opkey.js');

const GOOD = 'first-Operator-key-01';
const NEXT = 'second-Operator-key-02';
const POSIX = process.platform !== 'win32';
function folder() { return fs.mkdtempSync(path.join(os.tmpdir(), 'opkey-')); }
function codeOf(dir) { return fs.readFileSync(path.join(dir, 'operator-setup-code.txt'), 'utf8').trim(); }
function modeOf(file) { return fs.statSync(file).mode & 0o777; }

test('with no key anywhere a setup code is written for the server\'s owner only, and nothing is accepted as the key', () => {
  const dir = folder(), k = OPKEY.init(dir, '');
  assert.deepStrictEqual(k.state(), { configured: false });
  assert.match(codeOf(dir), /^[A-HJ-NP-Z2-9]{20}$/);
  if (POSIX) assert.strictEqual(modeOf(path.join(dir, 'operator-setup-code.txt')), 0o600);
  assert.strictEqual(k.check(''), false);
  assert.strictEqual(k.check(GOOD), false);
  assert.strictEqual(k.check(undefined), false);
});

test('the setup code is kept across restarts until it is used', () => {
  const dir = folder();
  OPKEY.init(dir, '');
  const first = codeOf(dir);
  OPKEY.init(dir, '');
  assert.strictEqual(codeOf(dir), first);
});

test('a wrong setup code sets nothing; the right one sets the key once and is then gone', () => {
  const dir = folder(), k = OPKEY.init(dir, ''), code = codeOf(dir);
  assert.deepStrictEqual(k.setup('WRONGWRONGWRONGWRONG', GOOD), { error: 'code', code: 403 });
  assert.deepStrictEqual(k.setup('', GOOD), { error: 'code', code: 403 });
  assert.deepStrictEqual(k.setup(undefined, GOOD), { error: 'code', code: 403 });
  assert.deepStrictEqual(k.state(), { configured: false });
  assert.deepStrictEqual(k.setup(code, GOOD), { ok: true });
  assert.deepStrictEqual(k.state(), { configured: true });
  assert.strictEqual(k.check(GOOD), true);
  assert.strictEqual(k.check(GOOD + 'x'), false);
  assert.strictEqual(fs.existsSync(path.join(dir, 'operator-setup-code.txt')), false);
  assert.deepStrictEqual(k.setup(code, NEXT), { error: 'configured', code: 409 });
  assert.strictEqual(k.check(NEXT), false);
});

test('the key file does not hold the key itself and is readable by the owner only', () => {
  const dir = folder(), k = OPKEY.init(dir, '');
  k.setup(codeOf(dir), GOOD);
  const file = path.join(dir, 'operator-key.json'), raw = fs.readFileSync(file, 'utf8'), saved = JSON.parse(raw);
  assert.ok(!raw.includes(GOOD));
  assert.deepStrictEqual(Object.keys(saved).sort(), ['hash', 'salt', 'v']);
  assert.strictEqual(Buffer.from(saved.hash, 'base64').length, 32);
  assert.ok(Buffer.from(saved.salt, 'base64').length >= 16);
  if (POSIX) assert.strictEqual(modeOf(file), 0o600);
});

test('after a restart the saved key still works and no setup code is made', () => {
  const dir = folder(), k = OPKEY.init(dir, '');
  k.setup(codeOf(dir), GOOD);
  const again = OPKEY.init(dir, '');
  assert.deepStrictEqual(again.state(), { configured: true });
  assert.strictEqual(again.check(GOOD), true);
  assert.strictEqual(again.check(NEXT), false);
  assert.strictEqual(fs.existsSync(path.join(dir, 'operator-setup-code.txt')), false);
});

test('a key from the server settings works as before: no setup code, no setup', () => {
  const dir = folder(), k = OPKEY.init(dir, 'key-from-settings');
  assert.deepStrictEqual(k.state(), { configured: true });
  assert.strictEqual(k.check('key-from-settings'), true);
  assert.strictEqual(k.check('key-from-setting'), false);
  assert.strictEqual(fs.existsSync(path.join(dir, 'operator-setup-code.txt')), false);
  assert.deepStrictEqual(k.setup('ANYTHINGANYTHINGANYT', GOOD), { error: 'configured', code: 409 });
  assert.strictEqual(fs.existsSync(path.join(dir, 'operator-key.json')), false);
});

test('changing the key needs the current one; afterwards only the new key works, also after a restart', () => {
  const dir = folder(), k = OPKEY.init(dir, '');
  k.setup(codeOf(dir), GOOD);
  assert.deepStrictEqual(k.change('not-the-current-key', NEXT), { error: 'forbidden', code: 403 });
  assert.deepStrictEqual(k.change(undefined, NEXT), { error: 'forbidden', code: 403 });
  assert.deepStrictEqual(k.change(GOOD, GOOD), { error: 'same', code: 400 });
  assert.strictEqual(k.check(GOOD), true);
  assert.deepStrictEqual(k.change(GOOD, NEXT), { ok: true });
  assert.strictEqual(k.check(GOOD), false);
  assert.strictEqual(k.check(NEXT), true);
  const again = OPKEY.init(dir, '');
  assert.strictEqual(again.check(NEXT), true);
  assert.strictEqual(again.check(GOOD), false);
});

test('a key from the server settings can be changed on the page; the saved key then wins over the settings', () => {
  const dir = folder(), k = OPKEY.init(dir, 'key-from-settings');
  assert.deepStrictEqual(k.change('key-from-settings', NEXT), { ok: true });
  assert.strictEqual(k.check('key-from-settings'), false);
  assert.strictEqual(k.check(NEXT), true);
  const again = OPKEY.init(dir, 'key-from-settings');
  assert.strictEqual(again.check('key-from-settings'), false);
  assert.strictEqual(again.check(NEXT), true);
});

test('a new key must be 12 to 128 visible ASCII characters with no spaces', () => {
  const bad = ['short-key-1', 'has a space in it', 'tab\tinside-the-key', 'not-ascii-키-in-here', 'x'.repeat(129), '', null, undefined, 123456789012, ['an-array-of-a-key'], { key: 'object-as-a-key' }];
  for (const key of bad) {
    const dir = folder(), k = OPKEY.init(dir, '');
    assert.deepStrictEqual(k.setup(codeOf(dir), key), { error: 'key', code: 400 }, String(key));
    assert.deepStrictEqual(k.state(), { configured: false });
    assert.ok(fs.existsSync(path.join(dir, 'operator-setup-code.txt')), 'the code is still good after a refused key');
  }
  const dir = folder(), k = OPKEY.init(dir, '');
  k.setup(codeOf(dir), GOOD);
  assert.deepStrictEqual(k.change(GOOD, 'short'), { error: 'key', code: 400 });
  assert.strictEqual(k.check(GOOD), true);
  for (const key of ['x'.repeat(12), 'y'.repeat(128), 'Aa1!@#$%^&*()_+-=[]{}']) {
    const d = folder(), kk = OPKEY.init(d, '');
    assert.deepStrictEqual(kk.setup(codeOf(d), key), { ok: true }, key);
    assert.strictEqual(kk.check(key), true);
  }
});

test('when the key cannot be saved the old state stays', () => {
  const dir = folder(), k = OPKEY.init(dir, '');
  const code = codeOf(dir);
  fs.mkdirSync(path.join(dir, 'operator-key.json'));          /* a folder where the file should go: the write fails */
  assert.deepStrictEqual(k.setup(code, GOOD), { error: 'save', code: 500 });
  assert.deepStrictEqual(k.state(), { configured: false });
  assert.strictEqual(k.check(GOOD), false);
  assert.strictEqual(codeOf(dir), code);
});

test('a damaged key file locks the pages rather than opening setup to anyone', () => {
  const dir = folder();
  fs.writeFileSync(path.join(dir, 'operator-key.json'), '{ not json');
  const k = OPKEY.init(dir, 'key-from-settings');
  assert.deepStrictEqual(k.state(), { configured: true, locked: true });
  assert.strictEqual(k.check('key-from-settings'), false);
  assert.deepStrictEqual(k.change('key-from-settings', GOOD), { error: 'forbidden', code: 403 });
  assert.strictEqual(fs.existsSync(path.join(dir, 'operator-setup-code.txt')), false);
  assert.deepStrictEqual(k.setup('ANYTHINGANYTHINGANYT', GOOD), { error: 'configured', code: 409 });
});

test('when the setup code cannot be written, setup says so instead of calling every code wrong', () => {
  const dir = folder();
  fs.mkdirSync(path.join(dir, 'operator-setup-code.txt'));     /* a folder where the code file should go */
  const lines = [], k = OPKEY.init(dir, '', { log: (line) => lines.push(line) });
  assert.deepStrictEqual(k.state(), { configured: false });
  assert.deepStrictEqual(k.setup('ANYTHINGANYTHINGANYT', GOOD), { error: 'nocode', code: 503 });
  assert.ok(lines.some(line => /setup code could not be written/.test(line)));
});
