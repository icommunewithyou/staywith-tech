'use strict';
/* The words on the home page that say "these are not your numbers": gone once the numbers are the visitor's own.
   And the boxes of "Your risk 20 years from now" on a narrow phone. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const site = path.join(__dirname, '..', '..', 'site');
const read = (...p) => fs.readFileSync(path.join(site, ...p), 'utf8').replace(/\r\n/g, '\n');   /* a Windows checkout may have CRLF */
const css = read('assets', 'ror-site.css'), page = read('index.html'), onboard = read('assets', 'ror-onboard.js');

const LINK = /<a class="tag live" href="#" data-onboard data-own="([^"]*)">([^<]*)<\/a>/;

/* the page's own applyToPage(), run with stand-ins for what is around it */
function applied(result) {
  const from = onboard.indexOf('  function applyToPage(r){'), to = onboard.indexOf('  if(state.r1||state.r2)applyToPage(cur());', from);
  assert.ok(from > -1 && to > from, 'applyToPage found');
  const link = { textContent: 'sample words', getAttribute: (k) => (k === 'data-own' ? 'own words' : null) };
  const example = { idx: 87, idxLo: 68, idxHi: 111, el: 3900, grade: 'ok', stage: 0 };
  const ctx = {
    document: { querySelector: () => null, querySelectorAll: (s) => (s === '[data-own]' ? [link] : []), dispatchEvent() {} },
    CustomEvent: class {}, KO: false, applied: null, example: () => example, incPct: () => '7.2', rankOf: () => 373, swapText() {},
    T: { curr: String, grades: { ok: 'OK' }, mods: {} }
  };
  vm.runInNewContext(onboard.slice(from, to) + ';applyToPage(result);', Object.assign(ctx, { result: Object.assign({}, example, result) }));
  return link.textContent;
}

test('the link above the cards says sample as served, and carries the words for a result of one\'s own', () => {
  const m = page.match(LINK);
  assert.ok(m, 'the link is there with both texts');
  assert.match(m[2], /Sample/);
  assert.ok(m[1].trim() && !/sample/i.test(m[1]), m[1]);
});

test('with a result of one\'s own the link no longer says sample, at once and without loading the page again', () => {
  assert.strictEqual(applied({ stage: 1 }), 'own words');
  assert.strictEqual(applied({ stage: 2 }), 'own words');
});

test('while the sample person is shown (no answers, or answers still locked) the link keeps its words', () => {
  assert.strictEqual(applied({ stage: 0 }), 'sample words');
});

test('a hidden label is not drawn: .tag sets display, which beats the hidden attribute', () => {
  assert.match(css, /^\.tag\[hidden\]\{display:none\}/m);
});

test('the wide box of the future section does not add a second column where there is one', () => {
  assert.match(css, /\.fut-out\{grid-template-columns:1fr\}/, 'one column on a phone');
  const wide = [...css.matchAll(/\.fut-out \.full\{([^}]*)\}/g)].map((m) => m[1]).join(';');
  assert.match(wide, /grid-column:1\/-1/);
  assert.doesNotMatch(wide, /span/);
});
