'use strict';
/* "Take a calm minute" is a screen of its own: a button beside "Risk details" opens it, in all nine areas, and the way back
   leads to the area at the place it was left (site/assets/ror-risk.js, ror-care.js). Real page, real scripts (real-page.js). */
require('./fixtures/law-pin.js').install();
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('./real-page.js');
const C = require('../../site/assets/ror-care.js');

const AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'], SCRIPTS = ['ror-onboard.js', 'ror-care.js', 'ror-risk.js'];
const visit = (scripts = SCRIPTS) => P.open({ page: 'index.html', at: '2026-12-25T15:00:00Z', scripts });
const sheet = (p) => p.doc.querySelector('.ob-m');
const title = (p) => sheet(p).querySelector('h3').textContent;
const go = (p) => sheet(p).querySelector('.rk-care');
const top = (p) => sheet(p).querySelector('.ob-bk');
const button = (p, words) => sheet(p).querySelectorAll('button').find((b) => b.textContent.trim() === words);
const name = (p, k) => p.win.RORLabs._.T.mods[k];
const CARE = 'Take a calm minute';

test('in every area the button stands beside the name of the screen, and the painting is not in that screen', async () => {
  const p = await visit();
  for (const k of AREAS) {
    p.win.RORLabs.openRisk(k);
    const head = sheet(p).querySelector('.rk-head'), b = go(p);
    assert.ok(b, k); assert.equal(b.textContent, CARE); assert.equal(b.type, 'button'); assert.equal(b.parentNode, head);
    assert.equal(head.querySelector('.ob-eb').textContent, 'Risk details'); assert.equal(sheet(p).querySelectorAll('.rk-care').length, 1);
    assert.equal(sheet(p).querySelector('.rc-card'), null, k);
  }
});
test('the button opens that area’s own card on a screen of its own', async () => {
  const p = await visit();
  for (const k of AREAS) {
    p.win.RORLabs.openRisk(k); sheet(p).scrollTop = 300; go(p).onclick();
    assert.equal(title(p), CARE); assert.equal(sheet(p).scrollTop, 0); assert.equal(sheet(p).querySelector('.ob-eb').textContent, name(p, k));
    assert.equal(sheet(p).textContent.split(CARE).length, 2, 'the name is written once');
    assert.ok(sheet(p).querySelector('.rc-card')); assert.ok(sheet(p).textContent.includes(C.careFor(k).en.todo), k);
    assert.equal(sheet(p).querySelector('.rk-top'), null, 'no numbers here'); assert.equal(go(p), null);
    assert.ok(sheet(p).querySelector('.ob-x'), 'the exit stays');
  }
});
test('back at the top and at the bottom leads to the area, where it was left; closing closes', async () => {
  for (const where of ['top', 'bottom']) {
    const p = await visit(); p.win.RORLabs.openRisk('M4'); const area = title(p); sheet(p).scrollTop = 420; go(p).onclick();
    assert.equal(top(p).textContent, '← Back'); assert.equal(top(p).getAttribute('aria-label'), 'Back to the previous screen');
    (where === 'top' ? top(p) : button(p, 'Back')).onclick();
    assert.equal(title(p), area); assert.equal(sheet(p).scrollTop, 420); assert.equal(top(p), null, 'the area is the first screen again');
    go(p).onclick(); button(p, 'Close').onclick(); assert.equal(sheet(p), null);
  }
});
test('from the table of all nine areas back to an area, its card still opens and leads back one step at a time', async () => {
  const p = await visit(); p.win.RORLabs.openRisk('M4'); sheet(p).querySelectorAll('.rk-chips button')[2].onclick();
  button(p, 'All 9 areas').onclick(); top(p).onclick(); assert.ok(title(p).startsWith(name(p, 'M3')));
  go(p).onclick(); assert.ok(sheet(p).textContent.includes(C.careFor('M3').en.todo));
  top(p).onclick(); assert.ok(title(p).startsWith(name(p, 'M3'))); top(p).onclick(); assert.ok(title(p).startsWith(name(p, 'M4'))); assert.equal(top(p), null);
});
test('the phone’s own back leaves the card for the area', async () => {
  const p = await visit(); p.win.RORLabs.openRisk('M8'); go(p).onclick();
  assert.equal(sheet(p)._onBack(), true); assert.ok(title(p).startsWith(name(p, 'M8') + ' · ')); assert.equal(sheet(p)._onBack(), false);
});
test('without the card’s file the area screen goes on and shows no button', async () => {
  const p = await visit(SCRIPTS.filter((s) => s !== 'ror-care.js'));
  p.win.RORLabs.openRisk('M1'); assert.equal(go(p), null); assert.ok(sheet(p).querySelector('.rk-top'));
});

/* the painting, large: over the whole screen, closed by its button, a tap, Escape or the phone's back */
const large = (p) => p.doc.querySelector('.rc-view');
const open = async () => { const p = await visit(); p.win.RORLabs.openRisk('M1'); go(p).onclick(); return p; };
test('pressing the painting shows that same painting large, with its name', async () => {
  const p = await open(), seen = [];
  for (let i = 0; i < 4; i++) {
    const b = sheet(p).querySelector('.rc-zoom'), img = b.querySelector('img');
    assert.equal(b.localName, 'button'); assert.equal(b.type, 'button'); assert.ok(b.textContent.includes('View larger'));
    assert.equal(large(p), null); b.onclick();
    const v = large(p), big = v.querySelector('img'); seen.push(big.src);
    assert.equal(big.src, img.src); assert.equal(big.alt, img.alt); assert.ok(v.textContent.includes(sheet(p).querySelector('figcaption').textContent));
    assert.equal(v.getAttribute('role'), 'dialog'); assert.ok(v.getAttribute('aria-label')); assert.equal(sheet(p).inert, true, 'nothing behind it can be reached');
    v.querySelector('button').onclick({ stopPropagation() {} }); assert.equal(large(p), null); assert.equal(sheet(p).inert, false);
    assert.equal(title(p), CARE, 'the card is still there'); sheet(p).querySelector('.rc-bar button').onclick();
  }
  assert.equal(new Set(seen).size, 4);
});
test('a tap on it and the phone’s back close only the large painting', async () => {
  const p = await open(); sheet(p).querySelector('.rc-zoom').onclick(); large(p).onclick(); assert.equal(large(p), null); assert.equal(title(p), CARE);
  sheet(p).querySelector('.rc-zoom').onclick(); assert.equal(sheet(p)._onBack(), true); assert.equal(large(p), null); assert.equal(title(p), CARE);
  assert.equal(sheet(p)._onBack(), true); assert.ok(title(p).startsWith(name(p, 'M1') + ' · '), 'the next one leads to the area');
});
test('the large painting and its button stay clear of the notch and the bars', () => {
  const css = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../site/assets/ror-care.js'), 'utf8');
  for (const side of ['top', 'right', 'bottom', 'left']) assert.ok(css.includes('env(safe-area-inset-' + side + ',var(--safe-area-inset-' + side + ',0px))'), side);
  assert.match(css, /\.rc-x\{position:absolute;top:calc\(12px \+ var\(--t\)\);right:calc\(12px \+ var\(--r\)\)/);
});
