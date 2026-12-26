/* Run: node --test tools/us — what 1,200 made-up people and a scan of every page found on 2026-12-26: words too faint to
   read, buttons too small to tap, a missing-page screen, and headers the browser needs. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '../..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
const css = read('site/assets/ror-site.css');
const MIN_CONTRAST = 4.5, MIN_TAP = 44;

function light(hex) { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4))); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
function contrast(a, b) { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
/* the three places the colours are set: light, dark by the device, dark by the button */
const themes = css.split('\n').reduce((all, line) => { const m = /--good-soft:(#\w{6}).*--warn-soft:(#\w{6}).*--good-ink:(#\w{6}); --warn-ink:(#\w{6})/.exec(line); return m ? all.concat({ goodSoft: m[1], warnSoft: m[2], goodInk: m[3], warnInk: m[4] }) : all; }, []);
const rule = (selector) => { const at = css.indexOf(selector + '{'); assert.ok(at > -1, selector); return css.slice(at, css.indexOf('}', at)); };

test('the small labels can be read in light and dark', () => {
  assert.equal(themes.length, 3);
  themes.forEach((t, i) => {
    assert.ok(contrast(t.goodInk, t.goodSoft) >= MIN_CONTRAST, 'live label, theme ' + i);
    assert.ok(contrast(t.warnInk, t.warnSoft) >= MIN_CONTRAST, 'sample label, theme ' + i);
  });
  assert.match(rule('.tag.live'), /color:var\(--good-ink\)/);
  assert.match(rule('.tag.phase'), /color:var\(--warn-ink\)/);
});
test('white letters never sit on a colour that turns pale in the dark theme', () => {
  assert.match(rule('.mine-me'), /background:#3F39FC;color:#fff/);
  assert.ok(contrast('#3F39FC', '#ffffff') >= MIN_CONTRAST && contrast('#96590A', '#ffffff') >= MIN_CONTRAST);
  assert.ok(!/background:var\(--(blue|warn|navy)\);color:#fff/.test(read('site/index.html')));
});
test('the buttons under a post are big enough to tap', () => {
  assert.ok(Number(/min-height:(\d+)px/.exec(rule('.post .react button'))[1]) >= MIN_TAP);
});
test('the long file button wraps instead of leaving a narrow phone screen', () => {
  assert.match(read('site/assets/ror-onboard.js'), /el\('button','ob-b nv wrap',T\.s2Files/);
});
test('a wrong address gets a page of this site, with a way home', () => {
  const page = read('site/404.html');
  assert.match(page, /<html lang="en">/); assert.match(page, /noindex/); assert.match(page, /href="\/"/);
  assert.equal((page.match(/<h1/g) || []).length, 1);
  ['nginx.conf', 'kvm4_config/nginx.conf', 'kvm4_config/setup.py'].forEach(f => assert.match(read(f), /error_page 404 \/404\.html;/, f));
});
test('the server tells browsers to stay on https, not to guess file types, and to keep addresses private', () => {
  ['Caddyfile', 'kvm4_config/Caddyfile', 'kvm4_config/setup.py'].forEach(f => {
    const text = read(f), block = text.slice(text.search(/\nstaywith\.tech \{\n/));
    ['Strict-Transport-Security "max-age=31536000"', 'X-Content-Type-Options nosniff', 'Referrer-Policy strict-origin-when-cross-origin', 'Permissions-Policy "geolocation=(self)'].forEach(h => assert.ok(block.includes(h), f + ': ' + h));
  });
});
test('the health check does not say how many people use the site', () => {
  const line = read('api/server.js').split('\n').find(l => l.includes("'/api/health'"));
  assert.ok(line && !/records/.test(line.replace(/\/\*.*\*\//, '')));
});
test('"use my location" takes a point in a U.S. territory, whichever way the map names its country', () => {
  const line = read('site/assets/ror-places.js').split('\n').find(l => l.includes('a.country_code'));
  ['us', 'pr', 'gu', 'vi', 'as', 'mp'].forEach(c => assert.ok(line.includes("'" + c + "'"), c));
});
