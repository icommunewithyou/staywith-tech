/* Features shown on the page that are not built yet carry a "Coming soon" mark, and the copy fixes stay in place (2026-12-05). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const read = f => fs.readFileSync(path.join(__dirname, '..', '..', 'site', f), 'utf8');
const page = read('index.html'), onboard = read('assets/ror-onboard.js'), css = read('assets/ror-site.css');
function tile(cls) {
  const i = page.indexOf('class="tile ' + cls);
  assert.ok(i >= 0, cls);
  const next = page.indexOf('<div class="tile', i + 10);
  return page.slice(i, next > 0 ? next : page.indexOf('</section>', i));
}

test('each unbuilt feature is marked "Coming soon"', () => {
  for (const cls of ['t-mind']) assert.match(tile(cls), /class="tag soon">[^<]*coming soon/i, cls);
  assert.match(tile('t-score'), /class="tag soon">Coming soon<\/span> Your own 12-month trend/);
  const app = page.slice(page.indexOf('<section class="app"'), page.indexOf('</section>', page.indexOf('<section class="app"')));
  assert.match(app, /class="tag soon">Mobile app · coming soon/);
  assert.match(page, /class="tag soon">Articles · coming soon/);
  assert.match(page, /Coming soon for the U\.S\./);
  assert.match(onboard, /stTitle:'Example week'/);
});

test('the sample group trends no longer look live', () => {
  assert.ok(!/class="tag live">Group trends/.test(page));
  assert.ok(!/coming soon/i.test(tile('t-pulse')), 'built on 2026-12-25');
});

test('"Coming soon" has its own style', () => {
  assert.match(css, /\.tag\.soon\{/);
});

test('income ranges are ascending and do not overlap', () => {
  const en = onboard.match(/brackets:\[(\[[^\]]*\](?:,\[[^\]]*\])*)\]/g).find(x => x.includes('$'));
  const labels = [...en.matchAll(/\['([^']+)',\d+\]/g)].map(m => m[1]);
  const nums = l => (l.match(/\$[\d,]+/g) || []).map(x => +x.replace(/[$,]/g, ''));
  assert.ok(labels.length >= 5, labels.join(' | '));
  for (let i = 1; i < labels.length; i++) {
    const prev = nums(labels[i - 1]), cur = nums(labels[i]);
    assert.ok(!/\+$/.test(labels[i - 1]), 'only the last range is open-ended: ' + labels[i - 1]);
    assert.strictEqual(cur[0], prev[prev.length - 1], labels[i - 1] + ' then ' + labels[i]);
  }
});

test('built features are not marked "Coming soon"', () => {
  for (const cls of ['t-ask', 't-share', 't-future', 't-story']) assert.ok(!/tag soon/.test(tile(cls)), cls);
});

test('the story tile (weekly summary, 2026-12-08) describes the example summary it opens', () => {
  const t = tile('t-story');
  assert.ok(!/\$43|Five quick cards/.test(t));
  assert.match(t, /Six cards/);
});

test('the sample article cannot be upvoted or saved', () => {
  const art = page.slice(page.indexOf('Articles · coming soon'), page.indexOf('</article>', page.indexOf('Articles · coming soon')));
  assert.strictEqual((art.match(/<button type="button" disabled>/g) || []).length, 3);
});

test('the page no longer speaks of an app that does not exist yet', () => {
  assert.ok(!/on the web and in the app/.test(page));
  assert.ok(!/Everything in the app, the feed/.test(page));
});
