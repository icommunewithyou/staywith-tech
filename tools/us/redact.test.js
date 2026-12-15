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
  assert.match(R.TEXT.en.noFaces, /could not be looked for/);
  const js = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-redact.js'), 'utf8');
  assert.ok(!/innerHTML|console\.log/.test(js));
});

test('every file the face finder needs is in the repository with the recorded hash', () => {
  const crypto = require('crypto');
  const FACE = path.join(__dirname, '..', '..', 'site', 'assets', 'face');
  const rows = fs.readFileSync(path.join(FACE, 'SOURCES.md'), 'utf8').split('\n').filter(l => /^\| [a-z]/.test(l)).map(l => l.split('|').map(c => c.trim()));
  assert.deepStrictEqual(rows.map(r => r[1]), ['vision_bundle.esm.js', 'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm', 'blaze_face_short_range.tflite']);
  rows.forEach(r => { const b = fs.readFileSync(path.join(FACE, r[1])); assert.strictEqual(b.length, +r[2], r[1]); assert.strictEqual(crypto.createHash('sha256').update(b).digest('hex'), r[3], r[1]); });
  assert.ok(fs.existsSync(path.join(FACE, 'LICENSE')) && fs.existsSync(path.join(FACE, 'NOTICE')));
});

test('the face finder comes only from this site, and the site does not let its files talk to another server', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-redact.js'), 'utf8');
  assert.deepStrictEqual(R.FACE_PATHS, { bundle: '/assets/face/vision_bundle.esm.js', loader: '/assets/face/wasm/vision_wasm_internal.js', binary: '/assets/face/wasm/vision_wasm_internal.wasm', model: '/assets/face/blaze_face_short_range.tflite' });
  assert.ok(!/https?:\/\//.test(js.replace(/\/\*[\s\S]*?\*\//g, '')), 'no outside address in the code');
  const caddy = fs.readFileSync(path.join(__dirname, '..', '..', 'kvm4_config', 'Caddyfile'), 'utf8');
  const connect = /connect-src ([^;]*);/.exec(caddy)[1];
  assert.strictEqual(connect, "'self' https://nominatim.openstreetmap.org", 'the logging address inside the bundle is not allowed');
});

test('a photo is looked over whole, in nine overlapping halves and in 49 overlapping quarters, so a small face far away is seen larger', () => {
  const tiles = R.faceTiles(1600, 1200);
  assert.strictEqual(tiles.length, 1 + 9 + 49);
  assert.deepStrictEqual(tiles[10], { x: 0, y: 0, w: 400, h: 300 });
  assert.deepStrictEqual(tiles[11], { x: 200, y: 0, w: 400, h: 300 });
  assert.deepStrictEqual(tiles[58], { x: 1200, y: 900, w: 400, h: 300 });
  assert.deepStrictEqual(tiles[0], { x: 0, y: 0, w: 1600, h: 1200 });
  assert.deepStrictEqual(tiles[1], { x: 0, y: 0, w: 800, h: 600 });
  assert.deepStrictEqual(tiles[5], { x: 400, y: 300, w: 800, h: 600 });
  assert.deepStrictEqual(tiles[9], { x: 800, y: 600, w: 800, h: 600 });
  assert.deepStrictEqual(R.faceTiles(300, 200), [{ x: 0, y: 0, w: 300, h: 200 }], 'a small picture is looked at once');
  /* a face found in a part is put back where it is in the whole picture */
  assert.deepStrictEqual(R.faceBox({ originX: 100, originY: 50, width: 40, height: 40 }, { x: 400, y: 300, w: 800, h: 600 }, 1600, 1200), { x: 490, y: 340, w: 60, h: 60, kind: 'face' });
  assert.strictEqual(R.faceBox(null, { x: 0, y: 0, w: 10, h: 10 }, 100, 100), null);
});

test('one face found several times is covered once', () => {
  const a = { x: 100, y: 100, w: 100, h: 100, kind: 'face' }, same = { x: 105, y: 98, w: 100, h: 104, kind: 'face' }, other = { x: 400, y: 100, w: 100, h: 100, kind: 'face' }, edge = { x: 180, y: 100, w: 100, h: 100, kind: 'face' };
  assert.deepStrictEqual(R.distinct([a, same, other, edge]), [a, other, edge]);
  assert.deepStrictEqual(R.distinct([]), []);
});

test('the picture given to the text finder is at most 960 on its long side, with both sides multiples of 32', () => {
  assert.deepStrictEqual(R.textInputSize(1600, 1200), [960, 736]);
  assert.deepStrictEqual(R.textInputSize(1200, 1600), [736, 960]);
  assert.deepStrictEqual(R.textInputSize(640, 480), [640, 480]);
  assert.deepStrictEqual(R.textInputSize(20, 10), [32, 32]);
});

test('places where the text finder is sure there is writing become boxes, grown a little and scaled back to the picture', () => {
  const W = 64, H = 32, prob = new Float32Array(W * H);
  const fill = (x0, y0, w, h, v) => { for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) prob[y * W + x] = v; };
  fill(10, 10, 20, 6, 0.9);     /* a word */
  fill(45, 4, 2, 2, 0.9);       /* a speck: too small */
  fill(40, 20, 12, 6, 0.35);    /* faint: over the cut but not sure enough */
  const out = R.textRegions(prob, W, H, 2, 2);
  assert.strictEqual(out.length, 1);
  /* 20 × 6 at (10,10): area 120, edge 52, so it grows by 120 × 1.6 / 52 ≈ 3.7 on each side, then × 2 */
  assert.deepStrictEqual(out[0], { x: 12, y: 12, w: 56, h: 28 });
  assert.deepStrictEqual(R.textRegions(new Float32Array(W * H), W, H, 1, 1), []);
});

test('a line of writing is left showing only when it was read with confidence as plain words; anything else is covered', () => {
  /* read on real photos: sign words came back at 75 to 83, a metal house number as "HOT)" at 9 */
  for (const [text, sure] of [['DELIVER', 78], ['BICYCLE RIDING', 83], ['| ROLLER BLADING |', 77]]) assert.strictEqual(R.coverLine(text, sure), false, text);
  for (const [text, sure] of [['1301', 90], ['49-12 49-28', 25], ['31 Place', 80], ['HOT)', 9], ['MOSA Ich', 34], ['', 0], ['A', 94], ['Apt 4B', 95], [null, 99], ['STOP', NaN]]) assert.strictEqual(R.coverLine(text, sure), true, String(text));
});

test('every file the text finder needs is in the repository with the recorded hash, and comes only from this site', () => {
  const crypto = require('crypto');
  const DIR = path.join(__dirname, '..', '..', 'site', 'assets', 'text');
  const rows = fs.readFileSync(path.join(DIR, 'SOURCES.md'), 'utf8').split('\n').filter(l => /^\| [a-z]/.test(l)).map(l => l.split('|').map(c => c.trim()));
  assert.deepStrictEqual(rows.map(r => r[1]), ['ort.wasm.min.esm.js', 'ort-wasm-simd-threaded.esm.js', 'ort-wasm-simd-threaded.wasm', 'text-det.onnx']);
  rows.forEach(r => { const b = fs.readFileSync(path.join(DIR, r[1])); assert.strictEqual(b.length, +r[2], r[1]); assert.strictEqual(crypto.createHash('sha256').update(b).digest('hex'), r[3], r[1]); });
  assert.deepStrictEqual(R.TEXT_PATHS, { lib: '/assets/text/ort.wasm.min.esm.js', glue: '/assets/text/ort-wasm-simd-threaded.esm.js', binary: '/assets/text/ort-wasm-simd-threaded.wasm', model: '/assets/text/text-det.onnx' });
});

test('only the largest lines of writing are read; the rest are covered unread, never left showing', () => {
  const lines = [{ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 50, h: 10 }, { x: 0, y: 0, w: 30, h: 10 }];
  assert.deepStrictEqual(R.sortLines(lines, 2), { read: [lines[1], lines[2]], unread: [lines[0]] });
  assert.deepStrictEqual(R.sortLines([], 2), { read: [], unread: [] });
  assert.deepStrictEqual(lines.map(l => l.w), [10, 50, 30]);
});

test('a line that could not be read is covered, and a photo with no writing found is still looked over the old way', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-redact.js'), 'utf8');
  assert.match(src, /function \(\) \{ cover\(line\); \}/);
  assert.match(src, /if \(!lines\.length\) return numbersLoose\(canvas\);/);
  assert.match(src, /parts\.unread\.forEach\(cover\);/);
});

test('a find counts as a face when the finder is sure, or when overlapping parts of the photo agree on it', () => {
  const at = (x, y, w, score) => ({ box: { x, y, w, h: w, kind: 'face' }, score });
  /* measured on photographs: a round metal ornament was "found" once at 0.67; carved stone twice at 0.33 and 0.37 */
  assert.deepStrictEqual(R.sureFaces([at(490, 351, 722, 0.67)]), []);
  assert.deepStrictEqual(R.sureFaces([at(1523, 868, 78, 0.33), at(1504, 868, 100, 0.37)]), []);
  /* sure on its own */
  assert.deepStrictEqual(R.sureFaces([at(100, 100, 200, 0.8)]), [at(100, 100, 200, 0.8).box]);
  /* two parts agree and one of them is fairly sure */
  assert.deepStrictEqual(R.sureFaces([at(100, 100, 200, 0.45), at(105, 102, 200, 0.55)]), [at(105, 102, 200, 0.55).box]);
  /* a small face far away: weak each time, but seen in three parts */
  assert.deepStrictEqual(R.sureFaces([at(269, 971, 60, 0.40), at(271, 972, 59, 0.39), at(267, 968, 65, 0.48)]), [at(267, 968, 65, 0.48).box]);
  assert.deepStrictEqual(R.sureFaces([at(269, 971, 60, 0.35), at(271, 972, 59, 0.36), at(267, 968, 65, 0.38)]), []);
  /* two faces are kept apart */
  assert.strictEqual(R.sureFaces([at(0, 0, 100, 0.9), at(500, 500, 100, 0.9)]).length, 2);
  assert.deepStrictEqual(R.sureFaces([]), []);
  assert.deepStrictEqual(R.sureFaces([{ box: null, score: 0.9 }, at(0, 0, 100, NaN)]), []);
});
