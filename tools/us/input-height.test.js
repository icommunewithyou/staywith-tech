/* Every box people type into or pick from is as tall as the ID row: 44 px (2026-12-06). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const css = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-site.css'), 'utf8').replace(/\r\n/g, '\n');
const tail = css.slice(css.indexOf('/* one height for every box'));

test('single-line inputs and selects share one 44 px height, set last so it wins', () => {
  assert.ok(tail.length < css.length, 'the input-height block is in the stylesheet');
  const rule = tail.match(/:root input:is\(([^)]*(?:\([^)]*\))?[^)]*)\),:root select\{height:(\d+)px;padding-top:0;padding-bottom:0\}/);
  assert.ok(rule, 'one rule for inputs and selects');
  assert.strictEqual(rule[2], '44');
  for (const type of ['text', 'password', 'number', 'email']) assert.ok(rule[1].includes(`[type=${type}]`), type);
  assert.ok(!/checkbox|radio|range/.test(rule[1]), 'tick boxes and sliders keep their own size');
});

test('the ID row is the same height', () => {
  assert.match(tail, /:root \.ac-id\{min-height:44px;align-items:center;/);
});

test('multi-line boxes still grow with their text', () => {
  assert.ok(!/textarea/.test(tail.split('*/')[1]));
});
