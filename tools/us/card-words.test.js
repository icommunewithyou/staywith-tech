/* Run: node --test tools/us — the share card and the file button say only what the code does */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const page = read('index.html');
const onboard = read('assets/ror-onboard.js');
const files = read('assets/ror-files.js');

test('the share card shows the month of the device, not a fixed month', () => {
  assert.ok(!page.includes('Risk Index · Sep 2026'));
  assert.ok(!/month:'[^']*'/.test(onboard), 'no fixed month in the script');
  assert.match(onboard, /getMonth\(\)/);
  assert.ok(page.includes('<div class="top"><span data-card-top>Risk Index</span><span>ROR Labs</span></div>'));
  assert.match(onboard, /\[data-card-top\]/);
});

test('the third tile of the share card is the safety rank, not a monthly change nobody counts', () => {
  assert.ok(!page.includes('<div>This month<b>'));
  assert.ok(!/this month’s change|three area names/.test(page));
  assert.ok(page.includes('<div>Safety rank<b>1,543</b></div></div>'));
  assert.ok(!onboard.includes('thisMonth'));
  assert.ok(onboard.includes("rankTile:'Safety rank'"));
  assert.match(onboard, /row\[2\]\.textContent=/, 'the tile follows the visitor\'s own rank');
  assert.ok(page.includes('with your index, your grade, two area names and your safety rank.'));
  assert.ok(page.includes('On the card: your index, grade, two area names and your safety rank among 10,000 simulated adults.'));
});

test('the file button says the visitor downloads the record from the provider', () => {
  assert.ok(!/with my login/.test(files + onboard));
  assert.ok(!(files + onboard).includes('인증서로 가져오기'));
  assert.ok(files.includes("cert:'Download from the provider'") && files.includes("cert:'기관에서 내려받기'"));
  assert.ok(onboard.includes("s2Files:'Download from the provider · my file vault'"));
});
