/* Run: node --test tools/us — the picture reader (ror-ocr.js): it loads only from this site, shrinks large pictures,
   refuses oversized ones before loading anything, and always shuts the worker down. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const OCR = path.join(__dirname, '../../site/assets/ocr');
const src = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-ocr.js'), 'utf8');
const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);

function setup(o) {
  o = o || {};
  const loaded = [], workers = [], drawn = [];
  let win;
  const doc = { head: { appendChild(s) { loaded.push(s.src); setTimeout(() => { if (o.loadFails) return s.onerror(new Error('net')); if (!o.noLib) win.Tesseract = lib; s.onload(); }, 0); } }, querySelector: () => null,
    createElement(tag) { return tag === 'canvas' ? { getContext: () => ({ drawImage(b, x, y, w, h) { drawn.push([w, h]); } }), toBlob(cb) { cb({ size: 5, small: true }); } } : { tag }; } };
  win = { document: doc, setTimeout, clearTimeout, Promise, Error, Math,
    createImageBitmap: (b) => Promise.resolve({ width: b.w || 100, height: b.h || 100, close() {} }) };
  win.window = win;
  const lib = { createWorker(lang, oem, opt) { if (o.workerHangs) return new Promise(() => {}); const w = { lang, oem, opt, ended: 0, got: null,
    recognize(b) { w.got = b; return o.hangs ? new Promise(() => {}) : o.readFails ? Promise.reject(new Error('bad')) : Promise.resolve({ data: { text: 'FICO Score 742' } }); },
    terminate() { w.ended++; return Promise.resolve(); } }; workers.push(w); return Promise.resolve(w); } };
  vm.createContext(win); vm.runInContext(src, win);
  return { O: win.ROROcr, loaded, workers, drawn, win };
}

test('the reader comes only from this site', () => {
  const { O } = setup();
  eq(O.PATHS, { main: '/assets/ocr/tesseract.min.js', worker: '/assets/ocr/worker.min.js', core: '/assets/ocr/core', lang: '/assets/ocr/lang' });
  assert.ok(!/https?:\/\//.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), 'no outside address in the code');
});
test('every file the reader needs is in the repository with the recorded hash', () => {
  const rows = fs.readFileSync(path.join(OCR, 'SOURCES.md'), 'utf8').split('\n').filter(l => /^\| [a-z]/.test(l)).map(l => l.split('|').map(c => c.trim()));
  assert.equal(rows.length, 6);
  rows.forEach(r => { const b = fs.readFileSync(path.join(OCR, r[1])); assert.equal(b.length, +r[2], r[1]); assert.equal(crypto.createHash('sha256').update(b).digest('hex'), r[3], r[1]); });
  ['tesseract.min.js', 'worker.min.js', 'core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js', 'lang/eng.traineddata.gz']
    .forEach(f => assert.ok(rows.some(r => r[1] === f), f));
});
test('a large picture is scaled so its longer side is 2400', () => {
  const { O } = setup();
  eq(O.fit(4800, 2400), { w: 2400, h: 1200 }); eq(O.fit(1170, 2532), { w: 1109, h: 2400 }); eq(O.fit(800, 600), { w: 800, h: 600 });
  assert.equal(O.MAX_SIDE, 2400); assert.equal(O.MAX_BYTES, 20 * 1024 * 1024); assert.equal(O.TIMEOUT_MS, 60000);
});
test('a picture over 20 MB is refused before anything is loaded', async () => {
  const p = setup();
  await assert.rejects(p.O.toText({ size: 21 * 1024 * 1024 }), /ocr-size/);
  assert.deepEqual(p.loaded, []); assert.equal(p.workers.length, 0);
});
test('reading: the worker is given this site’s files, reads the picture, and is shut down', async () => {
  const p = setup(); const blob = { size: 10, w: 800, h: 600 };
  assert.equal(await p.O.toText(blob), 'FICO Score 742');
  assert.deepEqual(p.loaded, ['/assets/ocr/tesseract.min.js']);
  const w = p.workers[0];
  assert.equal(w.lang, 'eng'); assert.equal(w.oem, 1);
  eq(w.opt, { workerPath: '/assets/ocr/worker.min.js', corePath: '/assets/ocr/core', langPath: '/assets/ocr/lang', workerBlobURL: false });
  assert.equal(w.got, blob, 'a small picture goes in as it is'); assert.equal(w.ended, 1);
});
test('a large picture is drawn smaller before it is read', async () => {
  const p = setup();
  await p.O.toText({ size: 10, w: 4800, h: 2400 });
  assert.deepEqual(p.drawn, [[2400, 1200]]); assert.equal(p.workers[0].got.small, true);
});
test('when the reader cannot be loaded the answer is ocr-load', async () => {
  await assert.rejects(setup({ loadFails: true, noLib: true }).O.toText({ size: 10 }), /ocr-load/);
});
test('a failed read still shuts the worker down', async () => {
  const p = setup({ readFails: true });
  await assert.rejects(p.O.toText({ size: 10 }), /ocr-read/);
  assert.equal(p.workers[0].ended, 1);
});
test('a read that hangs is stopped after the time limit', async () => {
  const p = setup({ hangs: true }); p.O.TIMEOUT_MS = 20;
  await assert.rejects(p.O.toText({ size: 10 }), /ocr-timeout/);
  assert.equal(p.workers[0].ended, 1);
});
test('a reader that never finishes loading is stopped after the time limit', async () => {
  const p = setup({ workerHangs: true }); p.O.TIMEOUT_MS = 20;
  await assert.rejects(p.O.toText({ size: 10 }), /ocr-timeout/);
});
