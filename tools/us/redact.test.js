'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const R = require('../../site/assets/ror-redact.js');

test('a word counts as a number to cover when it is mostly digits, like a house number', () => {
  for (const w of ['1234', '12', '221B', '#4521', 'No.17', '1200-1210', '7']) assert.strictEqual(R.numberWord(w), true, w);
  for (const w of ['STOP', 'Main', '', 'a1', 'Route66Diner', '   ', '12345678901234']) assert.strictEqual(R.numberWord(w), false, w);
  assert.strictEqual(R.numberWord(null), false);
});

test('the reader\'s answer is flattened to words with their boxes; broken entries are left out', () => {
  const data = { blocks: [{ paragraphs: [{ lines: [{ words: [
    { text: '1234', confidence: 91, bbox: { x0: 10, y0: 20, x1: 110, y1: 60 } },
    { text: 'Main', confidence: 88, bbox: { x0: 120, y0: 20, x1: 200, y1: 60 } },
    { text: '99', confidence: 80, bbox: { x0: 5, y0: 5, x1: 5, y1: 30 } },
    { text: '55', confidence: 80 },
  ] }] }] }] };
  assert.deepStrictEqual(R.wordsOf(data), [
    { text: '1234', conf: 91, x: 10, y: 20, w: 100, h: 40 },
    { text: 'Main', conf: 88, x: 120, y: 20, w: 80, h: 40 },
  ]);
  assert.deepStrictEqual(R.wordsOf(null), []);
  assert.deepStrictEqual(R.wordsOf({ blocks: null }), []);
});

test('only confident number words are covered, each with room around it, inside the picture', () => {
  const words = [
    { text: '1234', conf: 91, x: 10, y: 20, w: 100, h: 40 },
    { text: 'Main', conf: 95, x: 120, y: 20, w: 80, h: 40 },
    { text: '77', conf: 20, x: 300, y: 300, w: 40, h: 30 },
    { text: '9', conf: 90, x: 0, y: 0, w: 1000, h: 800 },
  ];
  assert.deepStrictEqual(R.numberBoxes(words, 1000, 800), [{ x: 0, y: 8, w: 140, h: 64, kind: 'number' }]);
});

test('a box is grown by a share of its size and kept inside the picture, in whole pixels', () => {
  assert.deepStrictEqual(R.grow({ x: 100, y: 100, w: 100, h: 50 }, 1000, 800, 0.2), { x: 80, y: 90, w: 140, h: 70 });
  assert.deepStrictEqual(R.grow({ x: 950, y: 780, w: 100, h: 50 }, 1000, 800, 0.2), { x: 930, y: 770, w: 70, h: 30 });
  assert.strictEqual(R.grow({ x: 10, y: 10, w: 0, h: 5 }, 100, 100, 0.2), null);
  assert.strictEqual(R.grow({ x: NaN, y: 10, w: 5, h: 5 }, 100, 100, 0.2), null);
});

test('covering paints over every pixel of the box with a few flat blocks', () => {
  /* a stand-in drawing surface that records what is filled */
  const fills = [];
  const ctx = {
    getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(100) }),
    set fillStyle(v) { this._f = v; }, get fillStyle() { return this._f; },
    fillRect(x, y, w, h) { fills.push([x, y, w, h, this._f]); },
  };
  R.cover(ctx, { x: 10, y: 20, w: 100, h: 40 });
  const area = fills.reduce((s, f) => s + f[2] * f[3], 0);
  assert.strictEqual(area, 100 * 40, 'the whole box, no gaps and no overlap');
  assert.strictEqual(fills.length, 1, 'one flat colour: nothing of what was there is left');
  assert.ok(fills.every(f => f[4] === 'rgb(100,100,100)'));
  assert.ok(fills.every(f => f[0] >= 10 && f[1] >= 20 && f[0] + f[2] <= 110 && f[1] + f[3] <= 60));
});

test('the cover-up says what it could not do, in both languages', () => {
  for (const lang of ['en', 'ko']) for (const k of ['looking', 'found', 'noFaces', 'failed', 'how', 'remove', 'draw', 'add', 'keys']) assert.ok(R.TEXT[lang][k], lang + ' ' + k);
  assert.match(R.TEXT.en.how, /drag over it/);
  assert.match(R.TEXT.en.noFaces, /cannot find faces/);
  const js = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-redact.js'), 'utf8');
  assert.ok(!/innerHTML|console\.log/.test(js));
});
