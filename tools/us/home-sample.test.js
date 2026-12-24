/* Run: node --test tools/us — the sample person on the home page has the numbers the engine gives today (the page swaps them
   for the visitor's own by looking for exactly these). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const E = require('../../api/engine.js');
const read = (p) => fs.readFileSync(path.join(__dirname, '../../site', p), 'utf8').replace(/\r\n/g, '\n');

test('the home page sample is what the engine gives for the example person', () => {
  const src = read('assets/ror-onboard.js'), page = read('index.html'), box = {};
  const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
  vm.runInNewContext('var KO=false;' + cut('var RANK_Q=', '\n  /* the index is the yearly') + cut('function exampleAnswers(){', '\n  }') + '\n}\nthis.rankOf=rankOf;this.example=exampleAnswers;', box);
  const s = JSON.parse(JSON.stringify(box.example())); assert.equal(s.asOf, '2027-01', 'a fixed month: the page does not change by itself');
  const r = E.stage1(s), idx = Math.round(r.idx), pct = (Math.round(r.idx / 12 * 10) / 10).toFixed(1) + '%', rank = box.rankOf(r.idx).toLocaleString('en-US');
  const usd = '$' + (Math.round(r.el / 10) * 10).toLocaleString('en-US');
  for (const t of ['<div class="num">' + idx + '</div><div class="inc">' + pct + ' of yearly income', 'Safety rank ' + rank + ' of 10,000', 'An index of ' + idx + ' means ' + pct,
    '<div class="big num">' + usd + '</div>', 'range <span class="num">' + Math.round(r.idxLo) + '-' + Math.round(r.idxHi) + '</span>', '<div class="num-big">' + idx + '</div>', 'Safety rank<b>' + rank + '</b>', 'total <b>' + idx + ' →']) assert.ok(page.includes(t), t);
});
