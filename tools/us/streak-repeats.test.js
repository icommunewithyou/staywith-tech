/* Run: node --test tools/us — the repeatable weekly actions and their recorded sources */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../../site/assets/ror-streak.js');
const A = require('../../site/assets/ror-actions.js');

const sources = fs.readFileSync(path.join(__dirname, '../../docs/action-check-sources.md'), 'utf8');

test('there are 12 to 18 repeatable actions with unique r- ids that do not collide with the checks', () => {
  assert.ok(S.REPEATS.length >= 12 && S.REPEATS.length <= 18, 'count ' + S.REPEATS.length);
  const ids = S.REPEATS.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length);
  const checkIds = new Set(A.CHECKS.map(c => c.id));
  for (const id of ids) { assert.ok(id.startsWith('r-'), id); assert.ok(!checkIds.has(id), id); }
});
test('every area M1 to M9 has at least one', () => {
  for (let n = 1; n <= 9; n++) assert.ok(S.REPEATS.some(r => r.area === 'M' + n), 'M' + n);
});
test('each has text, an agency and an https link', () => {
  for (const r of S.REPEATS) {
    assert.match(r.area, /^M[1-9]$/, r.id);
    assert.ok(r.en && r.org, r.id);
    assert.ok(r.url.startsWith('https://'), r.id);
    assert.ok(!/[—]/.test(r.en), r.id);
  }
});
test('each is recorded in the sources file as kept', () => {
  const rows = sources.split('\n').filter(l => l.startsWith('| '));
  for (const r of S.REPEATS) {
    const row = rows.find(l => l.split('|')[1].trim() === r.id);
    assert.ok(row, r.id + ' is in the sources file');
    assert.ok(row.includes(r.url), r.id + ' url');
    assert.ok(/\|\s*kept[^|]*\|[^|]*\|\s*$/.test(row), r.id + ' status');
  }
});
