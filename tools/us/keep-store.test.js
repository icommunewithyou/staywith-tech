'use strict';
/* the locked copies themselves: one small file per account, taken as they come and never read by the server */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const KEEP = require('../../api/keep.js');

const KEY = 'ab'.repeat(32);
const BLOB = { v: 1, salt: 'c2FsdHNhbHRzYWx0c2FsdA==', iv: 'aXZpdml2aXZpdml2', ct: 'Y2lwaGVydGV4dA==' };
function fresh() { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keepstore-')); return { dir, keep: KEEP.init(dir, { now: () => 1000 }) }; }

test('a copy is a salt, an iv and base64 text, nothing else', () => {
  assert.strictEqual(KEEP.valid(BLOB), true);
  assert.strictEqual(KEEP.valid(null), false);
  assert.strictEqual(KEEP.valid(Object.assign({}, BLOB, { v: 2 })), false);
  assert.strictEqual(KEEP.valid(Object.assign({}, BLOB, { ct: 'not base64 !' })), false);
  assert.strictEqual(KEEP.valid(Object.assign({}, BLOB, { ct: '' })), false);
  assert.strictEqual(KEEP.valid(Object.assign({}, BLOB, { salt: 'x'.repeat(65) })), false);
  assert.strictEqual(KEEP.valid(Object.assign({}, BLOB, { iv: 5 })), false);
});
test('a copy larger than the limit is refused', () => {
  assert.strictEqual(KEEP.valid(Object.assign({}, BLOB, { ct: 'A'.repeat(KEEP.CT_MAX) })), true);
  assert.strictEqual(KEEP.valid(Object.assign({}, BLOB, { ct: 'A'.repeat(KEEP.CT_MAX + 4) })), false);
});
test('what was put comes back with the time it was put, and only its own fields', () => {
  const s = fresh();
  assert.strictEqual(s.keep.has(KEY), false);
  assert.strictEqual(s.keep.get(KEY), null);
  assert.deepStrictEqual(s.keep.put(KEY, Object.assign({ extra: 'dropped' }, BLOB)), { ok: true, at: 1000 });
  assert.strictEqual(s.keep.has(KEY), true);
  assert.deepStrictEqual(s.keep.get(KEY), Object.assign({ at: 1000 }, BLOB));
});
test('a newer copy replaces the older one; a restart keeps it', () => {
  const s = fresh();
  s.keep.put(KEY, BLOB);
  s.keep.put(KEY, Object.assign({}, BLOB, { ct: 'bmV3ZXI=' }));
  assert.strictEqual(KEEP.init(s.dir).get(KEY).ct, 'bmV3ZXI=');
  assert.strictEqual(s.keep.count(), 1);
});
test('dropping removes the file; dropping twice is fine', () => {
  const s = fresh();
  s.keep.put(KEY, BLOB);
  s.keep.drop(KEY);
  s.keep.drop(KEY);
  assert.strictEqual(s.keep.get(KEY), null);
  assert.strictEqual(s.keep.count(), 0);
});
test('a key that is not 64 hex characters names no file', () => {
  const s = fresh();
  assert.deepStrictEqual(s.keep.put('../escape', BLOB), { error: 'key' });
  assert.strictEqual(s.keep.get('../escape'), null);
  assert.strictEqual(s.keep.has('..'), false);
  assert.deepStrictEqual(s.keep.put(KEY, { v: 1 }), { error: 'blob' });
});
test('a file that cannot be read counts as no copy', () => {
  const s = fresh();
  s.keep.put(KEY, BLOB);
  fs.writeFileSync(path.join(s.dir, 'keep', KEY + '.json'), '{broken');
  assert.strictEqual(s.keep.get(KEY), null);
});
test('a half-written copy left by a sudden stop is cleared at the next start, and whole copies stay', () => {
  const s = fresh();
  const key = 'ab'.repeat(32);
  assert.strictEqual(s.keep.put(key, { v: 1, salt: 'c2FsdA==', iv: 'aXY=', ct: 'Y3Q=' }).ok, true);
  const left = path.join(s.dir, 'keep', 'cd'.repeat(32) + '.json.tmp3');
  fs.writeFileSync(left, '{"v":1');
  const again = KEEP.init(s.dir, { now: () => 2000 });
  assert.strictEqual(fs.existsSync(left), false);
  assert.strictEqual(again.get(key).ct, 'Y3Q=');
});
