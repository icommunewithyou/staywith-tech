'use strict';
/* Offline evaluation of the English harsh-word lists (site/assets/ror-mind-words.js). Not shipped on the site.
   Input: a TSV of  text<TAB>label(0|1).  Output: precision=0.xx recall=0.xx f1=0.xx n=N
   Usage: node tools/eval-harsh.js <tsv path> */
const fs = require('fs');
const path = require('path');

const USAGE = 'Usage: node tools/eval-harsh.js <tsv path>   (lines: text<TAB>label 0|1)';

/* text → [{text, label}]. A first line whose label column is not 0/1 is a header. Throws naming the bad line number. */
function parseTsv(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/);
  const rows = [];
  lines.forEach((line, i) => {
    if (line.trim() === '') return;
    const cut = line.lastIndexOf('\t');
    const label = cut < 0 ? '' : line.slice(cut + 1).trim();
    if (label === '0' || label === '1') {
      rows.push({ text: line.slice(0, cut), label: Number(label) });
      return;
    }
    if (rows.length === 0 && i === 0 && cut >= 0) return; /* header */
    throw new Error('line ' + (i + 1) + ': expected "text<TAB>0|1"');
  });
  return rows;
}

function ratio(a, b) { return b === 0 ? 0 : a / b; }

/* rows → confusion counts and precision/recall/f1 (0 when a denominator is 0). */
function evaluate(rows) {
  const W = require('../site/assets/ror-mind-words.js');
  let tp = 0, fp = 0, fn = 0, tn = 0;
  rows.forEach(r => {
    const hit = W.isHarsh(r.text);
    if (hit && r.label === 1) tp++;
    else if (hit) fp++;
    else if (r.label === 1) fn++;
    else tn++;
  });
  const precision = ratio(tp, tp + fp);
  const recall = ratio(tp, tp + fn);
  const f1 = ratio(2 * precision * recall, precision + recall);
  return { precision, recall, f1, n: rows.length, tp, fp, fn, tn };
}

function main(argv) {
  const file = argv[2];
  if (!file) { console.error(USAGE); return 2; }
  let raw;
  try { raw = fs.readFileSync(path.resolve(file), 'utf8'); } catch (e) {
    console.error('Cannot read ' + file + ' (' + e.code + ')\n' + USAGE); return 2;
  }
  let r;
  try { r = evaluate(parseTsv(raw)); } catch (e) { console.error(e.message); return 1; }
  console.log('precision=' + r.precision.toFixed(2) + ' recall=' + r.recall.toFixed(2) + ' f1=' + r.f1.toFixed(2) + ' n=' + r.n);
  return 0;
}

module.exports = { evaluate, parseTsv };
if (require.main === module) process.exitCode = main(process.argv);
