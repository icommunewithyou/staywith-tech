/* Run: node --test tools/us — the two buttons under the hero: the second one ("Add my own records to the number") is filled with the brand colour so it is seen next to the dark first one. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const css = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-site.css'), 'utf8');

test('the second hero button is filled with the brand colour, in both themes, and its words stay readable on it', () => {
  const rule = (css.match(/\.hero \.cta \.btn-ghost \.t,\.hero \.cta \.btn-ghost \.a\{([^}]*)\}/) || [])[1] || '';
  assert.match(rule, /background:var\(--blue\)/);
  assert.match(rule, /color:var\(--surface\)/);
  assert.ok(!/--glass|backdrop-filter/.test(rule), 'no longer see-through');
  /* --blue and --surface per theme: white on #3F39FC, dark on #8C9BFF */
  const lum = (h) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const blues = css.match(/--blue:#[0-9A-Fa-f]{6}/g).map(s => s.slice(7)), surfaces = css.match(/--surface:#[0-9A-Fa-f]{6}/g).map(s => s.slice(10));
  assert.ok(ratio(blues[0], surfaces[0]) >= 4.5, 'light: ' + ratio(blues[0], surfaces[0]));
  assert.ok(ratio(blues[1], surfaces[1]) >= 4.5, 'dark: ' + ratio(blues[1], surfaces[1]));
});
