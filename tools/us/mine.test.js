'use strict';
/* "My own risk index": under the account box, nine equal columns with an up-and-down slider each. The person sets how much each
   area weighs (always 100% together) and sees their own index next to the site's. The weights stay on the device (2026-12-08). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const site = path.join(__dirname, '..', '..', 'site');
const KO_SITE = fs.existsSync(path.join(site, 'ko', 'index.html'));
const read = (...p) => fs.readFileSync(path.join(site, ...p), 'utf8').replace(/\r\n/g, '\n');
const M = require(path.join(site, 'assets', 'ror-mine.js'));
const src = read('assets', 'ror-mine.js'), onboard = read('assets', 'ror-onboard.js'), css = read('assets', 'ror-site.css'), page = KO_SITE ? read('ko', 'index.html') : read('index.html');
const E = require('../../api/engine.js');

const SITE_W = E.weights ? E.weights(KO_SITE ? 'KR' : 'US') : E.W;
const sum = (o) => Object.keys(o).reduce((a, k) => a + o[k], 0);
const near = (a, b, eps) => assert.ok(Math.abs(a - b) < (eps || 1e-5), a + ' ≈ ' + b);   /* weights are kept to six decimals */

test('it starts from the site’s weights, as whole per cent that add up to 100', () => {
  const w = M.defaults(SITE_W);
  assert.deepStrictEqual(Object.keys(w), M.AREAS);
  assert.strictEqual(M.AREAS.length, 9);
  near(sum(w), 100);
  M.AREAS.forEach((k) => near(w[k], SITE_W[k] * 100));
});

test('with the site’s weights, my index is the site’s index', () => {
  const r = E.stage1(KO_SITE ? { sido: '서울특별시', sgg: '서초구', age: 40, sex: 'm', occ: 0, hours: 2, house: 1, income: 363, health: 1, housing: 1, deposit: 0, country: 'KR', assets: { dep: 1000, stock: 500, deriv: 0, coin: 0 } }
    : { age: 40, sex: 'm', occ: 0, house: 1, income: 4500, health: 1, housing: 0, country: 'US', fx: 1, regionCat: 1, assets: { dep: 12000, stock: 6000, deriv: 0, coin: 0 } });
  near(M.myIndex(r.mi, SITE_W, M.defaults(SITE_W)), sum(r.mi), 1e-6);
  near(sum(r.mi), r.idx, 0.6);   /* the area indices are rounded to one decimal */
});

test('an area that weighs twice as much counts twice as much', () => {
  const mi = { M1: 10, M2: 20 }, siteW = { M1: 0.5, M2: 0.5 };
  near(M.myIndex(mi, siteW, { M1: 100, M2: 0 }), 20);
  near(M.myIndex(mi, siteW, { M1: 0, M2: 100 }), 40);
  near(M.myIndex(mi, siteW, { M1: 25, M2: 75 }), 35);
  assert.strictEqual(M.myIndex(null, siteW, { M1: 50, M2: 50 }), null, 'no result, no index');
  near(M.myIndex({ M1: 10, M3: 5 }, { M1: 0.5, M3: 0 }, { M1: 50, M3: 50 }), 10, 1e-9);   /* an area the site does not weigh is left out */
});

test('moving one slider moves the others in proportion, and the total stays 100', () => {
  const w = M.defaults(SITE_W), before = JSON.stringify(w);
  const up = M.rebalance(w, 'M1', 40);
  assert.strictEqual(JSON.stringify(w), before, 'the old weights are not changed');
  near(up.M1, 40);
  near(sum(up), 100);
  near(up.M2 / up.M3, w.M2 / w.M3);
  near(up.M4, w.M4 * 60 / (100 - w.M1));
  const zero = M.rebalance(up, 'M1', 0);
  near(zero.M1, 0); near(sum(zero), 100);
});

test('a slider cannot leave its range, and the last area standing takes the rest', () => {
  const w = M.defaults(SITE_W);
  near(M.rebalance(w, 'M1', 999).M1, M.MAX);
  near(M.rebalance(w, 'M1', -5).M1, 0);
  near(M.rebalance(w, 'M1', NaN).M1, w.M1);
  assert.deepStrictEqual(M.rebalance(w, 'M99', 10), w, 'an unknown area changes nothing');
  /* all the others at zero: what is taken from one is shared equally */
  const only = {}; M.AREAS.forEach((k) => { only[k] = 0; }); only.M1 = 100;
  const back = M.rebalance(only, 'M1', 20);
  near(back.M1, 20); near(sum(back), 100); near(back.M2, 10); near(back.M9, 10);
  /* no other slider is pushed past the top of its range */
  M.AREAS.forEach((k) => assert.ok(back[k] <= M.MAX + 1e-9));
});

test('the per cent shown are whole numbers that add up to exactly 100', () => {
  const w = M.rebalance(M.rebalance(M.defaults(SITE_W), 'M1', 33), 'M7', 3);
  const p = M.percents(w);
  assert.strictEqual(sum(p), 100);
  M.AREAS.forEach((k) => { assert.ok(Number.isInteger(p[k])); assert.ok(Math.abs(p[k] - w[k]) < 1); });
});

test('what was saved is used only if it is nine sound numbers that make 100', () => {
  const w = M.rebalance(M.defaults(SITE_W), 'M4', 30);
  assert.deepStrictEqual(M.clean(JSON.parse(JSON.stringify(w))), w);
  assert.strictEqual(M.clean(null), null);
  assert.strictEqual(M.clean({ M1: 100 }), null);
  assert.strictEqual(M.clean(Object.assign({}, w, { M1: 'x' })), null);
  assert.strictEqual(M.clean(Object.assign({}, w, { M1: -1 })), null);
  assert.strictEqual(M.clean(Object.assign({}, w, { M1: w.M1 + 9 })), null);
  assert.strictEqual(M.clean(Object.assign({}, w, { M1: Infinity })), null);
  const extra = M.clean(Object.assign({ __proto__: null, evil: 1 }, w));
  assert.deepStrictEqual(Object.keys(extra), M.AREAS, 'nothing else is carried along');
});

test('the card sits right under the account box and is drawn by its own script', () => {
  assert.match(page, /<div class="signup" id="signup"[^>]*><\/div>\s*<section class="mine" id="mine" aria-labelledby="mine-t" hidden><\/section>/);
  assert.match(page, /\|\/assets\/ror-mine\.js\?v=\d{8}[a-z]?/);
  assert.ok(page.indexOf('/assets/ror-mine.js') > page.indexOf('/assets/ror-onboard.js'), 'after the script that holds the result');
});

test('the sliders: nine, up and down, named, in steps a keyboard can make', () => {
  assert.match(src, /s\.type='range';s\.min='0';s\.max=String\(MAX\);s\.step='1';/);
  assert.match(src, /s\.setAttribute\('aria-label',T\.weightOf\(name\)\);/);
  assert.match(src, /s\.setAttribute\('aria-valuetext',/);
  assert.match(src, /s\.setAttribute\('orient','vertical'\);/, 'older Firefox');
  assert.match(css, /\.mine-c input\{[^}]*writing-mode:vertical-lr;direction:rtl/, 'up is more');
  assert.match(css, /\.mine-eq\{display:grid;grid-template-columns:repeat\(9,minmax\(0,1fr\)\)/, 'nine columns of one size');
  assert.match(css, /\.mine-c input\{[^}]*min-width:44px|\.mine-c input\{[^}]*width:100%/, 'wide enough for a finger');
  assert.match(css, /\.mine-c input:focus-visible\{outline:/);
  assert.ok(!/innerHTML/.test(src), 'everything is written as text');
});

test('my index stands in the middle and is told apart from the site’s; changes are announced', () => {
  assert.match(src, /top\.appendChild\(siteBox\);top\.appendChild\(meBox\);top\.appendChild\(diffBox\);/);
  assert.match(css, /\.mine-top\{display:grid;grid-template-columns:1fr auto 1fr/);
  assert.match(css, /\.mine-me\{[^}]*background:/);
  assert.match(src, /live\.setAttribute\('aria-live','polite'\);/);
  assert.ok(!/role','status'/.test(src), 'not read out on every step of a drag');
  assert.match(src, /sayTimer = setTimeout\(function \(\) \{ live\.textContent = T\.me \+ ' ' \+ b \+ '\. ' \+ diffBox\.textContent; \}, SAY_AFTER_MS\);/);
  assert.match(css, /\.mine-live\{position:absolute;width:1px;height:1px;/);
  assert.match(src, /title:'My own risk index'/);
  assert.match(src, /title:'내 기준 위험지수'/);
  assert.match(src, /The grade and the safety rank use the site index\./);
  assert.match(src, /등급과 안전 순위는 사이트 지수로 매겨요\./);
});

test('before the questions are answered it works on the sample and says so', () => {
  assert.match(src, /if\(!r\.stage\)/);
  assert.match(src, /sample:'sample'/);
  assert.match(src, /sample:'샘플'/);
});

test('the weights stay on the device: saved there, listed in My privacy, removed with everything else, never sent', () => {
  assert.match(src, /var KEY='ror-myw';/);
  assert.ok(!/fetch\(|\.api\(|XMLHttpRequest|sendBeacon/.test(src), 'nothing is sent');
  assert.match(onboard, /\['ror-vault',[^\]]*'ror-myw'[^\]]*\]\.forEach\(function\(k\)\{ls\(k,null\);\}\)/, 'deleted with the rest');
  assert.match(onboard, /\['My own weights',s\.myw\?'yes':'none'\]/);
  assert.match(onboard, /\['내 기준 가중치',s\.myw\?'있음':'없음'\]/);
  assert.match(onboard, /myw:!!ls\('ror-myw'\)/);
});

test('“Back to the site’s weights” forgets the saved ones', () => {
  assert.match(src, /reset\.onclick=function\(\)\{w=defaults\(siteW\(\)\);save\(null\);paint\(\);live\.textContent=/);
  assert.match(src, /reset:'Back to the site’s weights'/);
  assert.match(src, /reset:'사이트 기준으로 되돌리기'/);
});

test('review fixes: a weight a hair under 100 does not lose the others, and nothing drifts over many moves', () => {
  const edge = {}; M.AREAS.forEach((k) => { edge[k] = 0; }); edge.M1 = 99.99999999999997;
  const down = M.rebalance(edge, 'M1', 13);
  near(sum(down), 100, 1e-5); near(down.M1, 13); near(down.M2, 87 / 8, 1e-5);
  /* a fixed pseudo-random walk, heavy on the ends of the range */
  let w = M.defaults(SITE_W), seed = 7;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 20000; i++) {
    const k = M.AREAS[Math.floor(rnd() * 9)], t = rnd();
    w = M.rebalance(w, k, t < 0.15 ? 0 : t < 0.3 ? 100 : Math.round(rnd() * 100));
    if (Math.abs(sum(w) - 100) > 1e-4 || M.AREAS.some((a) => !(w[a] >= 0 && w[a] <= 100))) assert.fail('move ' + i + ': ' + JSON.stringify(w));
    if (i % 500 === 0) { assert.ok(M.clean(JSON.parse(JSON.stringify(w))), 'what is saved is read back'); assert.strictEqual(sum(M.percents(w)), 100); }
  }
});

test('review fixes: a saved value a hair over 100 is read as 100; the sliders stand where the labels say; a finger can still scroll sideways and zoom', () => {
  const over = {}; M.AREAS.forEach((k) => { over[k] = 0; }); over.M8 = 100.00000000000001;
  assert.strictEqual(M.clean(over).M8, 100);
  assert.match(src, /if \(k !== moving\) c\.s\.value = String\(p\[k\]\);/);
  assert.match(css, /\.mine-c input\{[^}]*touch-action:pan-x pinch-zoom\}/);
  assert.match(src, /function set\(res\) \{ if \(res && res\.mi\) r = res; paint\(\); \}/, 'an event without the area indices does not hide the card');
});

test('the sliders start where the cards above stand: each area’s share of the index', () => {
  const mi = { M1: 21.4, M2: 6.1, M3: 4.2, M4: 30, M5: 0.5, M6: 9.9, M7: 0.3, M8: 12, M9: 2.6 }, idx = sum(mi);
  const start = M.sharesOf(mi, SITE_W, M.defaults(SITE_W));
  M.AREAS.forEach((k) => near(start[k], mi[k] / idx * 100, 1e-6));
  near(sum(start), 100, 1e-6);
  assert.strictEqual(M.sharesOf(null, SITE_W, M.defaults(SITE_W)), null);
  assert.strictEqual(M.sharesOf({ M1: 0 }, SITE_W, M.defaults(SITE_W)), null, 'no index, nothing to share');
});

test('the shares asked for become weights that give exactly those shares, and the index follows', () => {
  const mi = { M1: 21.4, M2: 6.1, M3: 4.2, M4: 30, M5: 0.5, M6: 9.9, M7: 0.3, M8: 12, M9: 2.6 }, idx = sum(mi);
  const start = M.sharesOf(mi, SITE_W, M.defaults(SITE_W));
  /* back from the starting shares: the site's own weights */
  const same = M.weightsFor(start, mi, SITE_W);
  M.AREAS.forEach((k) => near(same[k], SITE_W[k] * 100, 1e-4));
  /* health up to 50% of my index */
  const asked = M.rebalance(start, 'M1', 50), w = M.weightsFor(asked, mi, SITE_W);
  near(sum(w), 100, 1e-5);
  assert.ok(M.clean(JSON.parse(JSON.stringify(w))), 'what is saved is read back');
  const got = M.sharesOf(mi, SITE_W, w);
  M.AREAS.forEach((k) => near(got[k], asked[k], 1e-3));
  let weigh = 0; M.AREAS.forEach((k) => { weigh += SITE_W[k] * asked[k] / start[k]; });
  near(M.myIndex(mi, SITE_W, w), idx / weigh, 1e-3);
  assert.notStrictEqual(Math.round(M.myIndex(mi, SITE_W, w) * 10), Math.round(idx * 10), 'the index moves');
});

test('an area with no index of its own takes no weight, and all at nothing changes nothing', () => {
  const mi = { M1: 10, M2: 0, M3: 5, M4: 5, M5: 5, M6: 5, M7: 5, M8: 5, M9: 5 };
  const w = M.weightsFor({ M1: 20, M2: 30, M3: 50, M4: 0, M5: 0, M6: 0, M7: 0, M8: 0, M9: 0 }, mi, SITE_W);
  assert.strictEqual(w.M2, 0); near(sum(w), 100, 1e-5);
  assert.strictEqual(M.weightsFor({ M1: 0, M2: 100, M3: 0, M4: 0, M5: 0, M6: 0, M7: 0, M8: 0, M9: 0 }, mi, SITE_W), null);
  assert.match(src, /c\.s\.disabled = !\(r\.mi\[k\] > 0\);/);
  assert.match(src, /var next = now \? weightsFor\(rebalance\(now, k, Number\(s\.value\)\), r\.mi, siteW\(\)\) : null;/);
  assert.match(src, /It starts with the same shares as the cards above\./);
  assert.match(src, /처음에는 위 카드의 비중과 같아요\./);
});
