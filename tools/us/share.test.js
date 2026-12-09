'use strict';
/* Sharing a file or text into the installed site from another app (Android, 2026-12-09).
   The service worker takes the shared form itself: it is never sent to the server. The page reads it once and removes it. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8').replace(/\r\n/g, '\n');
const swSrc = read('site', 'sw.js');
const auto = read('site', 'assets', 'ror-auto.js');
const onboard = read('site', 'assets', 'ror-onboard.js');
const files = read('site', 'assets', 'ror-files.js');
const fnBody = (src, start, end) => { const a = src.indexOf(start); assert.ok(a > -1, 'found: ' + start); const b = src.indexOf(end, a + start.length); assert.ok(b > a, 'found end: ' + end); return src.slice(a, b); };

/* the worker, run with stand-ins for what the browser gives it */
function worker() {
  const listeners = {}, stores = new Map(), sent = [];
  const cacheOf = (name) => { if (!stores.has(name)) stores.set(name, new Map()); const m = stores.get(name); return { put: (k, v) => { m.set(String(k), v); return Promise.resolve(); }, match: (k) => Promise.resolve(m.get(String(k.url || k))), addAll: () => Promise.resolve(), keys: () => Promise.resolve([...m.keys()]) }; };
  const ctx = {
    self: { addEventListener: (k, f) => { listeners[k] = f; }, location: { origin: 'https://staywith.tech' }, skipWaiting() {}, clients: { claim() {} }, registration: {} },
    caches: { open: (n) => Promise.resolve(cacheOf(n)), delete: (n) => Promise.resolve(stores.delete(n)), keys: () => Promise.resolve([...stores.keys()]), match: () => Promise.resolve(undefined) },
    fetch: (r) => { sent.push(r.url || String(r)); return Promise.resolve(new Response('net')); },
    Response, URL, Promise, console
  };
  vm.runInNewContext(swSrc, ctx);
  const fire = (request) => { let answer; listeners.fetch({ request, respondWith: (p) => { answer = Promise.resolve(p); } }); return answer; };
  return { fire, stores, sent, listeners };
}
const form = (fileList, fields) => { const fd = new FormData(); fileList.forEach(f => fd.append('files', f)); Object.keys(fields || {}).forEach(k => fd.append(k, fields[k])); return fd; };
const post = (fd) => ({ method: 'POST', url: 'https://staywith.tech/share-in', formData: () => Promise.resolve(fd) });

test('the installed site offers itself as a place to share files and text', () => {
  const m = JSON.parse(read('site', 'manifest.json'));
  assert.deepStrictEqual(m.share_target, {
    action: '/share-in', method: 'POST', enctype: 'multipart/form-data',
    params: { title: 'title', text: 'text', url: 'url', files: [{ name: 'files', accept: ['application/pdf', 'image/png', 'image/jpeg', 'text/csv', 'text/plain', 'application/json', 'text/xml', '.pdf', '.png', '.jpg', '.jpeg', '.csv', '.txt', '.json', '.xml'] }] }
  });
});

test('a shared form is kept on the device and never sent: the worker answers with a way back to the page', async () => {
  const w = worker();
  const res = await w.fire(post(form([new File(['%PDF-1'], 'statement.pdf', { type: 'application/pdf' }), new File(['x'], 'shot one.png', { type: 'image/png' })], { title: 'My score', text: 'Score 712', url: '' })));
  assert.strictEqual(res.status, 303);
  assert.strictEqual(res.headers.get('location'), 'https://staywith.tech/?shared=1');
  assert.deepStrictEqual(w.sent, [], 'nothing went to the network');
  const held = w.stores.get('ror-share');
  assert.deepStrictEqual([...held.keys()].sort(), ['/__share/f0', '/__share/f1', '/__share/text']);
  assert.strictEqual(decodeURIComponent(held.get('/__share/f1').headers.get('x-name')), 'shot one.png');
  assert.strictEqual(await held.get('/__share/f0').text(), '%PDF-1');
  assert.strictEqual(await held.get('/__share/text').text(), 'My score\nScore 712');
});

test('a new share replaces the one before it, and a broken one still comes back to the page', async () => {
  const w = worker();
  await w.fire(post(form([new File(['a'], 'a.txt'), new File(['b'], 'b.txt')], {})));
  await w.fire(post(form([new File(['c'], 'c.txt')], {})));
  assert.deepStrictEqual([...w.stores.get('ror-share').keys()], ['/__share/f0']);
  const bad = await w.fire({ method: 'POST', url: 'https://staywith.tech/share-in', formData: () => Promise.reject(new Error('no form')) });
  assert.strictEqual(bad.status, 303);
  assert.deepStrictEqual(w.sent, []);
});

test('no more than ten files are held, and text alone is held too', async () => {
  const w = worker();
  await w.fire(post(form(Array.from({ length: 12 }, (_, i) => new File(['x'], i + '.txt')), {})));
  assert.strictEqual([...w.stores.get('ror-share').keys()].length, 10);
  await w.fire(post(form([], { text: 'Balance 1,200' })));
  assert.deepStrictEqual([...w.stores.get('ror-share').keys()], ['/__share/text']);
});

test('what was shared cannot be asked for from the network, and other posts are left alone', async () => {
  const w = worker();
  const res = await w.fire({ method: 'GET', url: 'https://staywith.tech/__share/f0' });
  assert.strictEqual(res.status, 404);
  assert.deepStrictEqual(w.sent, []);
  assert.strictEqual(w.fire({ method: 'POST', url: 'https://staywith.tech/api/scores' }), undefined, 'the worker does not touch it');
});

test('the page looks for a share only when it was opened by one, and neither sends nor stores what it reads', () => {
  assert.ok(auto.includes('if(win.caches&&/[?&]shared=1(&|$)/.test(win.location.search))takeShared().then('));
  assert.ok(!/innerHTML|fetch\(|XMLHttpRequest|sendBeacon|localStorage|\bls\(/.test(auto));
});

test('a worker that takes over while a share waits does not throw the share away with the old caches', async () => {
  const w = worker();
  await w.fire(post(form([new File(['a'], 'a.txt')], {})));
  w.stores.set('staywith-old', new Map()); w.stores.set(swSrc.match(/const CACHE = '([^']+)'/)[1], new Map());
  let done; w.listeners.activate({ waitUntil: (p) => { done = p; } });
  await done;
  assert.ok(w.stores.has('ror-share'), 'kept');
  assert.ok(!w.stores.has('staywith-old'), 'old page caches still go');
});

test('the vault says how large a shared file may be: a picture as large as a PDF', () => {
  assert.ok(files.includes('sizeLimit:function(ext){return IMG_EXT.indexOf(ext)>-1?LIMITS.pdf:limitFor(ext);}'));
});

test('“Delete everything” also removes a share that was never read, and the list it clears is unchanged at the end', () => {
  const wipe = fnBody(onboard, 'function wipeLocalStores(){', '\n  }');
  assert.ok(wipe.includes("if(window.caches)jobs.push(caches.delete('ror-share'));"));
  assert.ok(onboard.includes("'ror-feed-view','ror-streak'].forEach(function(k){ls(k,null);});"));
});

test('the privacy page says so, in the source and in the page, next to the sentence that was there', () => {
  const NEW = 'Files and text you share into the site from another app are handled the same way: they are read on your device, are not sent to our server, and the temporary copy is removed as soon as it has been read.';
  [read('tools', 'legal', 'privacy.html'), read('site', 'privacy.html')].forEach((p) => {
    assert.ok(p.includes('Records you hand over as a file, as pasted text or as a screenshot are read on your device and are not sent to our server.'));
    assert.ok(p.includes('The tools that read PDF files and screenshots are downloaded from this site. ' + NEW + '</li>'));
  });
});
