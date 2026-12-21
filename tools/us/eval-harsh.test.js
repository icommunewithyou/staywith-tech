/* tools/eval-harsh.js: precision and recall of the harsh-word list on a hand-labelled TSV. Invented sentences only.
   Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const { evaluate, parseTsv } = require('../eval-harsh.js');

const TOOL = path.join(__dirname, '..', 'eval-harsh.js');
const SAMPLE = path.join(__dirname, 'fixtures', 'mind', 'harsh-sample.tsv');

test('parseTsv skips a header, blank lines, BOM and CRLF', () => {
  const rows = parseTsv('\uFEFFtext\tlabel\r\n\r\nhello\t0\r\nget lost\t1\r\n');
  assert.deepStrictEqual(rows, [{ text: 'hello', label: 0 }, { text: 'get lost', label: 1 }]);
});

test('parseTsv keeps a first line whose label column is 0 or 1', () => {
  assert.strictEqual(parseTsv('hello\t0\n').length, 1);
});

test('parseTsv names the line number of a malformed line', () => {
  assert.throws(() => parseTsv('a\t0\n\nbad line\n'), /line 3/);
  assert.throws(() => parseTsv('a\t0\nb\t2\n'), /line 2/);
});

test('evaluate counts the confusion matrix and handles zero denominators', () => {
  const r = evaluate([{ text: 'apartment', label: 0 }]);
  assert.deepStrictEqual([r.tp, r.fp, r.fn, r.tn, r.n], [0, 0, 0, 1, 1]);
  assert.strictEqual(r.precision, 0);
  assert.strictEqual(r.recall, 0);
  assert.strictEqual(r.f1, 0);
});

test('sample fixture has pinned counts', () => {
  const r = evaluate(parseTsv(fs.readFileSync(SAMPLE, 'utf8')));
  assert.deepStrictEqual([r.tp, r.fp, r.fn, r.tn, r.n], [8, 2, 3, 13, 26]);
  assert.ok(r.precision < 1 && r.recall < 1);
});

test('CLI prints the summary line', () => {
  const p = spawnSync(process.execPath, [TOOL, SAMPLE], { encoding: 'utf8' });
  assert.strictEqual(p.status, 0);
  assert.strictEqual(p.stdout.trim(), 'precision=0.80 recall=0.73 f1=0.76 n=26');
});

test('CLI exits non-zero with usage when no path or a missing file', () => {
  const a = spawnSync(process.execPath, [TOOL], { encoding: 'utf8' });
  assert.notStrictEqual(a.status, 0);
  assert.match(a.stderr, /Usage/);
  const b = spawnSync(process.execPath, [TOOL, path.join(__dirname, 'nope.tsv')], { encoding: 'utf8' });
  assert.notStrictEqual(b.status, 0);
  assert.match(b.stderr, /Usage|not found|ENOENT/);
});
