/* Run: node --test tools/us — the PDF reader (pdf.js) is served from this site: every file is in the repository with the
   hash recorded in site/assets/pdf/SOURCES.md, and it is a release that has the fix for CVE-2024-4367 (4.2.67 or later). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PDF = path.join(__dirname, '../../site/assets/pdf');
const sources = () => fs.readFileSync(path.join(PDF, 'SOURCES.md'), 'utf8');
const rows = () => sources().split('\n').filter(l => /^\| [a-zA-Z]/.test(l) && !/^\| File /.test(l)).map(l => l.split('|').map(c => c.trim()));

test('every file the PDF reader needs is in the repository with the recorded hash', () => {
  const list = rows();
  assert.deepEqual(list.map(r => r[1]).sort(), ['LICENSE', 'pdf.min.js', 'pdf.worker.min.js']);
  list.forEach(r => { const b = fs.readFileSync(path.join(PDF, r[1])); assert.equal(b.length, +r[2], r[1]); assert.equal(crypto.createHash('sha256').update(b).digest('hex'), r[3], r[1]); });
  assert.deepEqual(fs.readdirSync(PDF).sort(), ['LICENSE', 'SOURCES.md', 'pdf.min.js', 'pdf.worker.min.js'], 'nothing else is served from the folder');
});
test('the recorded release has the fix for CVE-2024-4367, and both files are that same release', () => {
  const v = (sources().match(/pdfjs-dist@(\d+)\.(\d+)\.(\d+)/) || []).slice(1).map(Number);
  assert.equal(v.length, 3, 'the version is written in SOURCES.md');
  assert.ok(v[0] > 4 || (v[0] === 4 && (v[1] > 2 || (v[1] === 2 && v[2] >= 67))), 'pdfjs-dist ' + v.join('.') + ' is 4.2.67 or later');
  const version = v.join('.');
  ['pdf.min.js', 'pdf.worker.min.js'].forEach(f => assert.ok(fs.readFileSync(path.join(PDF, f), 'utf8').includes(version), f + ' is ' + version));
  rows().filter(r => r[1] !== 'LICENSE').forEach(r => assert.ok(r[4].includes('pdfjs-dist@' + version), r[1]));
});
test('the reader no longer builds code from a PDF: the eval path the CVE used is not in the files', () => {
  ['pdf.min.js', 'pdf.worker.min.js'].forEach(f => { const code = fs.readFileSync(path.join(PDF, f), 'utf8'); assert.ok(!/isEvalSupported/.test(code), f); assert.ok(!/new Function\(/.test(code), f); });
});
