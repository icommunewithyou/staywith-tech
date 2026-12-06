/* Layout fixes (2026-12-06): the cards get their own band in the hero, sections sit closer, and the
   floating chapter bar ends above the footer wordmark. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const site = path.join(__dirname, '..', '..', 'site');
const hero = require(path.join(site, 'assets', 'ror-hero.js'));
const read = (...p) => fs.readFileSync(path.join(site, ...p), 'utf8').replace(/\r\n/g, '\n');   /* a Windows checkout may have CRLF */
const css = read('assets', 'ror-site.css');
const last = (re) => { const all = [...css.matchAll(re)]; assert.ok(all.length, String(re)); return all[all.length - 1]; };

test('cards that come into the middle make the band taller, never shorter', () => {
  for (const [w, h] of [[405, 720], [1333, 797], [1920, 1080]]) {
    const G = hero.heroFit(w, h);
    const narrow = hero.stageHalf(G, 60), wide = hero.stageHalf(G, 280);
    assert.ok(narrow > 0, `${w}x${h}`);
    assert.ok(wide >= narrow, `${w}x${h}: ${narrow} then ${wide}`);
    assert.ok(wide <= G.ch, `${w}x${h}: a card never looks taller than twice its own height`);
  }
});

test('with almost nothing in the middle, only cards that straddle the centre count', () => {
  const G = hero.heroFit(1333, 797);
  const half = (deg) => G.ch / 2 * G.pp / (G.pp + G.D + G.R * Math.cos(deg * Math.PI / 180));
  const h = hero.stageHalf(G, 1);
  assert.ok(h >= half(9.7) && h <= half(19.4) + 1, `${half(9.7)} <= ${h} <= ${half(19.4)}`);
});

test('the hero grows to the height the script asks for', () => {
  assert.match(last(/\.hero\{height:auto;min-height:max\(([^;]+)\)\}/g)[1], /var\(--hero-need,0px\)/);
});

test('sections are closer together than before', () => {
  assert.strictEqual(last(/section\.block\{padding:(\d+)px 0\}/g)[1], '40');   /* phones (last rule wins on narrow screens) */
  const desktop = [...css.matchAll(/section\.block\{padding:(\d+)px 0\}/g)].map((m) => +m[1]);
  assert.ok(desktop.includes(56) && !desktop.slice(desktop.indexOf(56)).includes(112));
});

test('the footer leaves room for the chapter bar under the wordmark', () => {
  const pad = +last(/footer\{padding-bottom:calc\((\d+)px \+ env\(safe-area-inset-bottom\)\)\}/g)[1];
  const bar = 44 + 2 * 4 + 2;   /* link height, padding, border */
  const bottom = +css.match(/\.chap\{position:fixed;[^}]*bottom:calc\((\d+)px/)[1];
  const margin = 12;            /* footer's bottom margin */
  assert.ok(pad + margin >= bar + bottom, `${pad}+${margin} < ${bar}+${bottom}`);
});

test('on phones the nav gets its bar as soon as the page moves', () => {
  assert.match(css, /@media \(max-width:720px\)\{\n  \.nav-up \.nav\{background:/);
  assert.match(read('assets', 'ror-hero.js'), /classList\.toggle\('nav-up',root\.scrollY>4\)/);
});
