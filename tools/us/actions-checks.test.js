/* Run: node --test tools/us — check items: each has a source that was opened and recorded */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const A = require('../../site/assets/ror-actions.js');

test('every check has an area, both languages, a named source and an https link', () => {
  assert.ok(A.CHECKS.length >= 1);
  for (const c of A.CHECKS) {
    assert.match(c.area, /^M[1-9]$/); assert.ok(c.id && c.en && c.ko && c.org, c.id);
    assert.match(c.url, /^https:\/\/[a-z0-9.-]+\.(gov|org)\//);
    assert.ok(!/[—]/.test(c.en + c.ko), c.id);
  }
  assert.equal(new Set(A.CHECKS.map(c => c.id)).size, A.CHECKS.length);
});
test('each check is recorded in the sources file as kept, and dropped ones are not on the site', () => {
  const rows = fs.readFileSync(path.join(__dirname, '../../docs/action-check-sources.md'), 'utf8').split('\n').filter(l => l.startsWith('| '));
  for (const c of A.CHECKS) {
    const row = rows.find(l => l.startsWith('| ' + c.id + ' |'));
    assert.ok(row && row.includes(c.url) && row.includes(c.en) && /\| kept/.test(row), c.id);
  }
  for (const row of rows.filter(l => /\| dropped/.test(l))) assert.ok(!A.CHECKS.some(c => row.startsWith('| ' + c.id + ' |')));
});
test('checksFor filters by area', () => {
  for (const c of A.CHECKS) assert.ok(A.checksFor(c.area).includes(c));
  assert.deepEqual(A.checksFor('M0'), []);
});
