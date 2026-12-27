/* Every button is a soft rectangle (10px corners) of one height: 40px with a mouse, 44px under a finger (2026-12-25).
   Round shapes stay for what is not a button: tags, bars, notices, and the color swatches. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '..', '../site');
const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const pages = files(SITE).filter((f) => /\.(html|css|js)$/.test(f) && !/ror-core|kr-districts|points/.test(f)).map((f) => [path.relative(SITE, f), fs.readFileSync(f, 'utf8')]);
const css = pages.find(([f]) => /ror-site\.css$/.test(f))[1], modal = pages.find(([f]) => /ror-onboard\.js$/.test(f))[1];

const ROUND = /border-radius:\s*(?:9{2,4}px|50%|var\(--radius-(?:pill|card)\))/;
const BUTTON = /(?:button|\.btn|\.btn \.[ta]|\.ob-b|\.ob-x|\.ob-bk|\.ob-chip|\.rk-go|\.rk-care|\.rc-x|\.pick|\.hz-btn|\.side-back|\.feed-tab|\.lang|\.theme|\.chap a)$/;
const SWATCH = /skins button$/;
/* the rules of a file: [selector, declarations] */
function rules(text) {
  const out = []; let at = 0, close;
  while ((close = text.indexOf('}', at)) >= 0) {
    const open = text.lastIndexOf('{', close);
    if (open >= at) out.push([text.slice(Math.max(at, text.lastIndexOf('\n', open) + 1, text.lastIndexOf('{', open - 1) + 1), open).replace(/^[\s'"+]+/, '').trim(), text.slice(open + 1, close)]);
    at = close + 1;
  }
  return out;
}

test('no button on any page or in any pop-up has round ends', () => {
  const round = pages.flatMap(([f, t]) => rules(t).filter(([s, d]) => ROUND.test(d) && s.split(',').some((x) => BUTTON.test(x.trim()) && !SWATCH.test(x.trim()))).map(([s]) => f + ': ' + s));
  assert.deepStrictEqual(round, []);
});

test('the buttons that scripts add with a style of their own have none either', () => {
  const round = pages.filter(([f]) => /\.js$/.test(f)).flatMap(([f, t]) => t.split('\n').filter((l) => /(?:cssText|_CSS)\s*=/.test(l) && /cursor:pointer/.test(l) && ROUND.test(l)).map((l) => f + ': ' + l.trim().slice(0, 80)));
  assert.deepStrictEqual(round, []);
});

test('one corner and one height for all: 10px, 40px, and 44px under a finger', () => {
  assert.match(css, /:root\{[^}]*--radius-btn:10px; --btn-h:40px/);
  assert.match(css, /@media \(pointer:coarse\)\{:root\{--btn-h:44px\}\}/);
  for (const [s, text] of [['.btn', css], ['.ob-b', modal], ['.ob-x', modal]]) {
    const rule = rules(text).find(([x]) => x === s)[1];
    assert.match(rule, /border-radius:var\(--radius-btn/, s); assert.match(rule, /height:var\(--btn-h/, s);
  }
});
