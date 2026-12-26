'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '..', '..', 'site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const H = require('../../site/assets/ror-hazards.js');

test('a photo is shrunk to fit 1600 px on its longest side, never enlarged', () => {
  assert.deepStrictEqual(H.shrinkSize(4000, 3000, 1600), [1600, 1200]);
  assert.deepStrictEqual(H.shrinkSize(3000, 4000, 1600), [1200, 1600]);
  assert.deepStrictEqual(H.shrinkSize(800, 600, 1600), [800, 600]);
  assert.deepStrictEqual(H.shrinkSize(1601, 1, 1600), [1600, 1]);
  assert.strictEqual(H.shrinkSize(0, 10, 1600), null);
  assert.strictEqual(H.shrinkSize(NaN, 10, 1600), null);
});

test('the map link opens the exact point, and only for real numbers', () => {
  assert.strictEqual(H.mapLink(34.05223, -118.24368), 'https://www.openstreetmap.org/?mlat=34.05223&mlon=-118.24368#map=18/34.05223/-118.24368');
  assert.strictEqual(H.mapLink('34', -118), null);
  assert.strictEqual(H.mapLink(NaN, 0), null);
});

test('the list address carries only the filters that are set', () => {
  assert.strictEqual(H.query({}), '/hazards');
  assert.strictEqual(H.query({ state: 'CA', kind: '', open: 'open', sort: 'agree' }), '/hazards?state=CA&open=open&sort=agree');
  assert.strictEqual(H.query({ county: '06037', after: 'a b' }), '/hazards?county=06037&after=a%20b');
});

test('a map-service answer gives a U.S. ZIP code and point, or nothing', () => {
  const ok = { lat: '34.0522', lon: '-118.2437', display_name: 'Main St, Los Angeles', address: { country_code: 'us', postcode: '90012-1234' } };
  assert.deepStrictEqual(H.usPlace(ok), { lat: 34.0522, lon: -118.2437, zip: '90012', label: 'Main St, Los Angeles' });
  assert.strictEqual(H.usPlace({ lat: '48.85', lon: '2.35', address: { country_code: 'fr', postcode: '75001' } }), null);
  /* the map may name a territory by its own country code */
  ['pr', 'gu', 'vi', 'as', 'mp'].forEach(c => assert.strictEqual(H.usPlace({ lat: '18.46', lon: '-66.1', address: { country_code: c, postcode: '00901' } }).zip, '00901', c));
  assert.strictEqual(H.usPlace({ lat: '34', lon: '-118', address: { country_code: 'us' } }), null, 'no ZIP code');
  assert.strictEqual(H.usPlace({ lat: 'x', lon: '-118', address: { country_code: 'us', postcode: '90012' } }), null);
  assert.strictEqual(H.usPlace(null), null);
});

test('a photo name from the server is used only when it has the expected shape', () => {
  assert.strictEqual(H.photoUrl('0123456789abcdef.jpg'), '/api/hazards/photo/0123456789abcdef.jpg');
  assert.strictEqual(H.photoUrl('../../x.jpg'), null);
  assert.strictEqual(H.photoUrl('javascript:alert(1)'), null);
});

test('every refusal the server can give has words in both languages', () => {
  const codes = ['account', 'consent', 'blocked', 'kind', 'short', 'long', 'unsafe', 'contact', 'place', 'county', 'photos', 'image', 'large', 'rate', 'own', 'none', 'forbidden', 'origin', 'save'];
  for (const lang of ['en', 'ko']) for (const c of codes) assert.ok(typeof H.TEXT[lang].err[c] === 'string' && H.TEXT[lang].err[c].length > 5, lang + ' ' + c);
  assert.deepStrictEqual(Object.keys(H.TEXT.en.kinds), ['road', 'sidewalk', 'crossing', 'lighting', 'building', 'water', 'fire', 'other']);
  assert.deepStrictEqual(Object.keys(H.TEXT.ko).sort(), Object.keys(H.TEXT.en).sort());
});

test('the page says what it must before anyone posts', () => {
  const t = H.TEXT.en;
  assert.match(t.call911, /call 911/);
  assert.match(t.isPublic, /public/);
  assert.match(t.notHome, /your own home/);
  assert.match(t.notHome, /you check every photo/);
  for (const lang of ['en', 'ko']) for (const k of ['full', 'nocover']) assert.ok(H.TEXT[lang].err[k], lang + ' ' + k);
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-hazards.js'), 'utf8');
  assert.ok(src.includes("'/hazards/mine'"), 'the page asks the server which spots are the account\'s own');
  assert.ok(!src.includes('sessionStorage'), 'what is mine does not depend on this tab');
  assert.ok(src.includes('pushState') && src.includes('popstate'), 'Back stays on the page');
  assert.ok(!/var go\b/.test(src), 'nothing inside a screen hides the function that changes screens');
  assert.match(t.noAgency, /does not report it to any agency/);
  assert.match(t.rankNote, /not how dangerous/);
  assert.match(t.unchecked, /not checked/);
});

test('nothing a person typed is ever put on the page as markup', () => {
  const js = read('assets/ror-hazards.js');
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|outerHTML/.test(js));
  assert.ok(!/console\.log/.test(js));
});

test('the pages load their scripts from files, with the site version, and are linked from the first page', () => {
  const page = read('hazards.html'), adm = read('hazards-admin.html');
  assert.match(page, /<script src="\/assets\/ror-hazards\.js\?v=[0-9a-z]{9,}" defer><\/script>/);
  assert.match(page, /<script src="\/assets\/ror-redact\.js\?v=[0-9a-z]{9,}" defer><\/script>\s*<script src="\/assets\/ror-hazards/, 'the cover-up loads first');
  assert.match(adm, /<script src="\/assets\/hazards-admin\.js\?v=[0-9a-z]{9,}" defer><\/script>/);
  assert.match(adm, /<meta name="robots" content="noindex, nofollow">/);
  assert.ok(!/<meta name="robots"/.test(page), 'the public page may be indexed');
  const inline = (html) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const theme = inline(read('business.html'))[0];
  assert.deepStrictEqual(inline(page), [theme], 'only the theme line every page carries');
  assert.deepStrictEqual(inline(adm), []);
  assert.match(read('index.html'), /href="\/hazards\.html"/);
});

test('the hazards page is in English whatever language the browser asks for: this is the U.S. site', () => {
  const src = read('assets/ror-hazards.js');
  assert.match(src, /var lang = 'en', T = TEXT\[lang\];/);
  assert.doesNotMatch(src, /navigator\.language/);
});

test('the first page has a card that leads to the hazards page, and the last row of cards is three across', () => {
  const html = read('index.html'), css = read('assets/ror-site.css');
  const card = html.match(/<div class="tile t-hazard">[\s\S]*?<\/div>\s*<\/div>/);
  assert.ok(card, 'card');
  assert.match(card[0], /<a href="\/hazards\.html">Report a hazard<\/a>/);
  assert.match(card[0], /covered on your device/);
  assert.ok(html.indexOf('t-future') < html.indexOf('t-hazard'), 'after the other cards');
  assert.match(css, /\.t-share,\.t-future,\.t-hazard\{grid-column:span 2\}/);
  assert.match(css, /\.t-score,\.t-story,\.t-pulse,\.t-ask,\.t-share,\.t-future,\.t-mind,\.t-hazard\{grid-column:span 2\}/);
  assert.doesNotMatch(css, /\.t-share,\.t-future\{grid-column:span 3\}/);
});

test('the top bar of the first page has a shortcut to the hazards page that also shows on phones', () => {
  const html = read('index.html'), css = read('assets/ror-site.css');
  const nav = html.slice(html.indexOf('<nav class="nav">'), html.indexOf('</nav>'));
  assert.match(nav, /<a class="theme hz-link" href="\/hazards\.html" aria-label="Hazard spots" title="Hazard spots">\s*<svg[^>]*aria-hidden="true"/);
  assert.ok(nav.indexOf('hz-link') < nav.indexOf('id="themeBtn"'), 'before the dark-mode button');
  assert.match(css, /\.nav \.hz-link\{display:grid;text-decoration:none\}/);
});

test('the operator page for hazards is in English whatever language the browser asks for', () => {
  const src = read('assets/hazards-admin.js');
  assert.match(src, /var T = TEXT\.en, key = '';/);
  assert.doesNotMatch(src, /navigator\.language/);
});
