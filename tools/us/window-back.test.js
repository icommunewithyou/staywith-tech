'use strict';
/* From an area to another one, or to the table of all nine: "← Back" and the phone's own back lead to the screen before,
   at the place it was left (site/assets/ror-risk.js, ror-onboard.js). Real page, real scripts (real-page.js). */
require('./fixtures/law-pin.js').install();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('./real-page.js');

const visit = () => P.open({ page: 'index.html', at: '2026-12-25T15:00:00Z', scripts: ['ror-onboard.js', 'ror-risk.js'] });
const sheet = (p) => p.doc.querySelector('.ob-m');
const title = (p) => sheet(p).querySelector('h3').textContent;
const button = (p, words) => sheet(p).querySelectorAll('button').find((b) => b.textContent.trim() === words);
const top = (p) => sheet(p).querySelector('.ob-bk');
const chip = (p, k) => sheet(p).querySelectorAll('.rk-chips button')[k - 1];
const area = (p, k) => p.win.RORLabs._.T.mods['M' + k] + ' · ';
const isArea = (p, k) => assert.ok(title(p).startsWith(area(p, k)), title(p));
const isTable = (p) => assert.ok(sheet(p).textContent.includes('How your index was calculated'));

/* the history of a tab: back() fires popstate later, as in a browser */
function historyOf(p) {
  const list = [null]; let at = 0;
  const h = {
    get state() { return list[at]; }, get depth() { return at; },
    pushState(s) { list.length = at + 1; list.push(s); at++; }, replaceState(s) { list[at] = s; },
    back() { setTimeout(() => { if (at > 0) { at--; p.fire('popstate', { state: list[at] }); } }, 0); },
  };
  p.win.history = h;
  return h;
}
const settle = () => new Promise((r) => setTimeout(r, 10));

test('another area has a way back at the top and at the bottom, to the place that was left', async () => {
  for (const where of ['top', 'bottom']) {
    const p = await visit(); p.win.RORLabs.openRisk('M4');
    sheet(p).scrollTop = 900; chip(p, 3).onclick();
    isArea(p, 3); assert.equal(sheet(p).scrollTop, 0);
    assert.equal(top(p).textContent, '← Back'); assert.equal(top(p).getAttribute('aria-label'), 'Back to the previous screen');
    (where === 'top' ? top(p) : button(p, 'Back')).onclick();
    isArea(p, 4); assert.equal(sheet(p).scrollTop, 900); assert.equal(top(p), null, 'the first screen has nothing before it');
  }
});
test('from area to area it goes back one at a time', async () => {
  const p = await visit(); p.win.RORLabs.openRisk('M4'); chip(p, 3).onclick(); chip(p, 1).onclick();
  top(p).onclick(); isArea(p, 3); top(p).onclick(); isArea(p, 4); assert.equal(top(p), null);
});
test('an area opened from its card has nothing before it, and choosing it again is no step', async () => {
  const p = await visit(); p.win.RORLabs.openRisk('M6');
  assert.equal(top(p), null); assert.equal(button(p, 'Back'), undefined);
  chip(p, 6).onclick(); assert.equal(top(p), null);
});
test('the table of all nine areas leads back to the area it was opened from, and that one to the area before', async () => {
  const p = await visit(); p.win.RORLabs.openRisk('M4'); chip(p, 3).onclick(); sheet(p).scrollTop = 640;
  button(p, 'All 9 areas').onclick(); isTable(p); assert.equal(top(p).textContent, '← Back');
  top(p).onclick(); isArea(p, 3); assert.equal(sheet(p).scrollTop, 640);
  top(p).onclick(); isArea(p, 4); assert.equal(top(p), null);
});
test('the table opened from the page or a result has no way back: a click event is not a screen', async () => {
  const p = await visit();
  for (const arg of [undefined, { type: 'click' }]) { p.win.RORLabs.openWhy(arg); isTable(p); assert.equal(top(p), null); }
});
test("the phone's back goes the same way, and closes only the first screen, leaving no entry behind", async () => {
  const p = await visit(), h = historyOf(p);
  p.win.RORLabs.openRisk('M4'); chip(p, 3).onclick(); button(p, 'All 9 areas').onclick(); await settle(); isTable(p);
  h.back(); await settle(); isArea(p, 3); assert.equal(h.depth, 1);
  h.back(); await settle(); isArea(p, 4); assert.equal(h.depth, 1);
  h.back(); await settle(); assert.equal(sheet(p), null); assert.equal(h.depth, 0);
});
test('Exit and Close close at once from any depth', async () => {
  for (const words of ['Close', 'x']) for (const table of [false, true]) {
    const p = await visit(), h = historyOf(p);
    p.win.RORLabs.openRisk('M4'); chip(p, 3).onclick(); if (table) button(p, 'All 9 areas').onclick(); await settle();
    (words === 'x' ? sheet(p).querySelector('.ob-x') : button(p, words)).onclick(); await settle();
    assert.equal(sheet(p), null); assert.equal(h.depth, 0);
  }
});
test('the names of these two screens are large; the other windows are as they were', async () => {
  const css = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-onboard.js'), 'utf8');
  const size = +(css.match(/\.ob-eb\.lg\{font-size:(\d+)px/) || [])[1];
  assert.ok(size >= 17 && size < 24, 'larger than the text, smaller than the title'); assert.match(css, /'\.ob-eb\{font-size:12px/);
  const p = await visit(), large = () => sheet(p).querySelector('.ob-eb').classList.contains('lg');
  p.win.RORLabs.openRisk('M1'); assert.ok(large()); p.win.RORLabs.openWhy(); assert.ok(large());
  p.win.RORLabs.openOnboard(); assert.ok(!large());
});
