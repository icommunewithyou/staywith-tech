/* The scrollbar of a pop-up is a thin rounded bar inside the window, clear of its rounded corners (2026-12-24). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-onboard.js'), 'utf8');
const mouse = (src.match(/@media \(hover:hover\) and \(pointer:fine\) and \(forced-colors:none\)\{(.*?\})\}'/) || [])[1] || '';
const rule = (part) => (mouse.match(new RegExp('::-webkit-scrollbar' + part + '[^{}]*\\{([^}]*)\\}')) || [])[1] || '';

test('the pop-up scrollbar has no arrows and no visible track', () => {
  assert.match(rule('-button'), /display:none/);
  assert.match(rule('-track'), /background:transparent/);
});

test('the bar is rounded and keeps a gap from the edge of the window', () => {
  assert.match(rule('-thumb'), /border:3px solid transparent/);
  assert.match(rule('-thumb'), /border-radius:999px/);
  assert.match(rule('-thumb'), /background-clip:content-box/);
});

test('the bar stops before the rounded corners', () => {
  const radius = +src.match(/'\.ob-m\{[^}]*border-radius:(\d+)px/)[1];
  const gap = +(mouse.match(/\.ob-m::-webkit-scrollbar-track\{margin:(\d+)px 0\}/) || [])[1];
  assert.ok(gap >= radius - 4, gap + ' px gap for a ' + radius + ' px corner');
});

test('Firefox gets a thin bar too, and the standard properties do not switch the rounded bar off in Chrome', () => {
  assert.match(src, /@supports not selector\(::-webkit-scrollbar\)\{[^']*scrollbar-width:thin;scrollbar-color:[^']*transparent/);
  assert.strictEqual(src.split('scrollbar-width').length, 2);
});
