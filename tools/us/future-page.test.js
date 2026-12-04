'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const PAGES = { en: read('index.html') };
const onboard = read('assets/ror-onboard.js');
const future = read('assets/ror-future.js');
const F = require('../../site/assets/ror-future.js');

for (const [lang, page] of Object.entries(PAGES)) {
  const section = page.slice(page.indexOf('<section class="block" id="future">'), page.indexOf('</section>', page.indexOf('id="future"')));

  test(lang + ': the future section is no longer a mock-up', () => {
    assert.ok(!page.includes('base={0:['), 'the fixed table of sample numbers is gone');
    assert.ok(!/준비 중|Coming later|in the works/.test(section), 'not marked as coming later');
    const tile = page.slice(page.indexOf('class="tile t-future"'), page.indexOf('</div>', page.indexOf('class="foot"', page.indexOf('class="tile t-future"'))));
    assert.ok(!/준비 중|in the works/.test(tile), 'nor is its tile');
    assert.ok(tile.includes('id="futTile"'), 'the tile heading can be filled in');
  });

  test(lang + ': the section has every place the script fills, and a mark for sample numbers', () => {
    for (const id of ['yrs', 'leverToggle', 'fYear', 'fScore', 'fBand', 'fLoss', 'fWhy', 'fSample']) assert.ok(section.includes('id="' + id + '"'), id);
    assert.match(section, /id="fSample"[^>]*hidden/, 'the sample mark starts hidden');
  });

  test(lang + ': the script loads with the engine still in reach, right after the answers script', () => {
    assert.match(page, /data-load="[^"]*\/assets\/ror-onboard\.js\?v=\w+\|\/assets\/ror-future\.js\?v=\w+/);
  });
}

test('the sample person\'s answers come from one place', () => {
  assert.match(onboard, /function exampleAnswers\(\)/);
  assert.match(onboard, /exampleAnswers:exampleAnswers/);
  assert.match(onboard, /EXAMPLE=E\.stage1\(exampleAnswers\(\)\)/);
  assert.ok(!/서초구|4500/.test(future), 'not copied into the future script');
});

test('what a visitor reads is put on the page as text, never as HTML', () => {
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(future));
});

test('the request for other people\'s figures names the country and nothing else', () => {
  assert.strictEqual(F.agesPath('KR'), '/cohort/ages?country=KR');
  assert.strictEqual(F.agesPath('US'), '/cohort/ages?country=US');
  assert.strictEqual(F.agesPath('kr|40-49'), null, 'anything that is not a country code is not asked about');
  assert.strictEqual(F.agesPath(undefined), null);
});

test('wording: Korean and English say the same things', () => {
  const k = F.wordsFor('ko'), e = F.wordsFor('en');
  assert.deepStrictEqual(Object.keys(e).sort(), Object.keys(k).sort());
  assert.deepStrictEqual(Object.keys(e.areas).sort(), Object.keys(k.areas).sort());
  assert.ok(!/[가-힣]/.test(JSON.stringify(e, (key, v) => typeof v === 'function' ? v(1, 2, 3) : v)), 'no Korean in the English wording');
  assert.match(k.assumed, /가정/, 'the widening of the range is called an assumption');
  assert.match(e.assumed, /assumption/i);
  assert.match(k.fewPeers, /50명/);
  assert.match(e.fewPeers, /50/);
});

test('amounts are written the way the rest of the page writes them', () => {
  assert.strictEqual(F.money(3503249, 'KR'), '₩3,500,000');
  assert.strictEqual(F.money(4931, 'US'), '$4,930');
});
