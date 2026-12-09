'use strict';
/* Records with less work (2026-12-09): the page part of ror-auto.js, run against stand-ins for the page.
   What is checked is what happens, not how it is written: a share is never lost and never handed over twice, a bar never
   sits on top of an open window, and the folder is looked at once a visit. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-auto.js'), 'utf8');
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { for (let i = 0; i < 6; i++) await tick(); };

/* a page with: a body that holds bars, a modal that is open or not, a clock moved by hand, a vault, and optionally a share kept by the worker */
function page(opt) {
  const o = Object.assign({ key: false, vault: true, shared: null, folder: [], search: '' }, opt);
  const timers = []; let now = 0, modal = false;
  const body = [];
  const node = () => { const n = { style: {}, children: [], attrs: {}, setAttribute(k, v) { n.attrs[k] = v; }, appendChild(c) { n.children.push(c); c.parent = n; }, remove() { const i = body.indexOf(n); if (i > -1) body.splice(i, 1); } }; return n; };
  const calls = { importFiles: [], addText: [], openUnlock: [], openSetup: [], scanNew: 0, toast: [], replaced: [] };
  const state = { key: o.key ? {} : null, vault: o.vault ? {} : null, locked: o.vault && !o.key };
  const store = new Map(Object.entries(o.shared || {}));
  let cacheGone = !o.shared;
  const win = {
    document: {
      createElement: node,
      body: { appendChild(n) { body.push(n); } },
      querySelector(sel) { if (sel === '.ob-ov') return modal ? {} : null; if (sel === '.au-bar') return body.filter(n => n.className === 'au-bar')[0] || null; return null; }
    },
    RORLabs: {
      _: { state, toast: (m) => calls.toast.push(m) },
      openUnlock: (fn) => { calls.openUnlock.push(fn); modal = true; },
      openSetup: (fn, m) => { calls.openSetup.push(fn); modal = true; }
    },
    RORFiles: {
      scanNew: () => { calls.scanNew++; return Promise.resolve(o.folder); },
      importFiles: (files, opt2) => { calls.importFiles.push({ files, opt: opt2 }); modal = true; },
      addText: (t) => { calls.addText.push(t); modal = true; },
      sizeLimit: () => 1000
    },
    crypto: { subtle: {} },
    location: { search: o.search, pathname: '/', hash: '' },
    history: { replaceState: (a, b, u) => calls.replaced.push(u) },
    caches: {
      open: () => Promise.resolve({
        keys: () => Promise.resolve([...store.keys()].map(k => ({ url: 'https://staywith.tech' + k }))),
        match: (rq) => { const v = store.get(new URL(rq.url || rq).pathname); return Promise.resolve(v ? new Response(v.body, { headers: v.name ? { 'x-name': encodeURIComponent(v.name) } : {} }) : undefined); }
      }),
      delete: () => { cacheGone = true; store.clear(); return Promise.resolve(true); }
    },
    setTimeout: (fn, ms) => { timers.push({ fn, at: now + ms }); return timers.length; },
    clearTimeout: () => {},
    File, Promise, URL, Date
  };
  win.window = win; win.self = win;
  vm.runInNewContext(SRC, win);
  const advance = async (ms) => { const end = now + ms; for (;;) { const due = timers.filter(t => t.fn && t.at <= end).sort((a, b) => a.at - b.at)[0]; if (!due) break; now = due.at; const f = due.fn; due.fn = null; f(); await settle(); } now = end; };
  return { win, A: win.RORAuto, calls, state, bars: () => body.filter(n => n.className === 'au-bar'), setModal: (v) => { modal = v; }, advance, cacheGone: () => cacheGone };
}
const barText = (b) => b.children[0].textContent;
const click = (b) => b.children[1].onclick();
const SHARE2 = { '/__share/f1': { body: 'b', name: 'second.txt' }, '/__share/f0': { body: 'a', name: 'first one.pdf' }, '/__share/text': { body: 'Score 712' } };

test('with the vault open, a share goes straight to the confirm screen, in the order it was shared, and is gone from the device’s hold', async () => {
  const p = page({ key: true, shared: SHARE2, search: '?shared=1' });
  await settle();
  assert.strictEqual(p.calls.importFiles.length, 1);
  assert.deepStrictEqual(Array.from(p.calls.importFiles[0].files).map(f => f.name), ['first one.pdf', 'second.txt']);
  assert.strictEqual(p.cacheGone(), true);
  assert.deepStrictEqual(p.calls.replaced, ['/']);
  assert.strictEqual(p.calls.addText.length, 0, 'files win over the text that came with them');
  await p.advance(60000);
  assert.strictEqual(p.bars().length, 0, 'nothing is left waiting');
});

test('text alone goes to the paste screen', async () => {
  const p = page({ key: true, shared: { '/__share/text': { body: 'Balance 1,200' } }, search: '?shared=1' });
  await settle();
  assert.deepStrictEqual(p.calls.addText, ['Balance 1,200']);
});

test('a page not opened by a share does not look for one', async () => {
  const p = page({ key: true, shared: SHARE2, search: '' });
  await settle();
  assert.strictEqual(p.calls.importFiles.length, 0);
  assert.strictEqual(p.cacheGone(), false);
});

test('locked: the passphrase is asked for; after it, the share is handed over once', async () => {
  const p = page({ shared: SHARE2, search: '?shared=1' });
  await settle();
  assert.strictEqual(p.calls.openUnlock.length, 1);
  assert.strictEqual(p.calls.importFiles.length, 0);
  p.state.key = {}; p.state.locked = false; p.setModal(false);
  p.calls.openUnlock[0](); p.calls.openUnlock[0]();
  assert.strictEqual(p.calls.importFiles.length, 1, 'once, however often the callback comes');
});

test('locked and the window closed without a passphrase: the share waits behind a bar that stays, and is read after a later unlock', async () => {
  const p = page({ shared: SHARE2, search: '?shared=1' });
  await settle();
  await p.advance(3000);
  assert.strictEqual(p.bars().length, 0, 'no bar on top of the open window');
  p.setModal(false);
  await p.advance(3000);
  assert.strictEqual(p.bars().length, 1);
  assert.match(barText(p.bars()[0]), /shared/);
  await p.advance(120000);
  assert.strictEqual(p.bars().length, 1, 'it does not go away by itself');
  click(p.bars()[0]);
  assert.strictEqual(p.calls.openUnlock.length, 2, 'still locked: the passphrase is asked for again');
  p.state.key = {}; p.state.locked = false; p.setModal(false);
  p.calls.openUnlock[1]();
  assert.strictEqual(p.calls.importFiles.length, 1);
  await p.advance(5000);
  assert.strictEqual(p.bars().length, 0);
});

test('no vault yet and setup skipped: the share is kept, not thrown at a vault that cannot take it', async () => {
  const p = page({ vault: false, shared: SHARE2, search: '?shared=1' });
  await settle();
  assert.strictEqual(p.calls.openSetup.length, 1);
  p.setModal(false);
  p.calls.openSetup[0]();   /* skipped: the callback comes without a key */
  assert.strictEqual(p.calls.importFiles.length, 0);
  await p.advance(3000);
  assert.strictEqual(p.bars().length, 1, 'still offered');
  p.state.key = {}; p.state.vault = {};
  click(p.bars()[0]);
  assert.strictEqual(p.calls.importFiles.length, 1);
});

test('too many or too large shared files: the rest still arrive and the visitor is told', async () => {
  const shared = {}; for (let i = 0; i < 7; i++) shared['/__share/f' + i] = { body: 'x', name: i + '.txt' };
  const p = page({ key: true, shared, search: '?shared=1' });
  await settle();
  assert.strictEqual(p.calls.importFiles[0].files.length, 5);
  assert.strictEqual(p.calls.toast.length, 1);
  assert.match(p.calls.toast[0], /2 files/);
});

test('the folder is looked at once a visit; new files are told with a bar that opens the confirm screen only on a click', async () => {
  const found = [{ name: 'a.pdf', size: 1 }, { name: 'b.pdf', size: 2 }];
  const p = page({ key: true, folder: found });
  p.A.unlocked(); p.A.unlocked(); p.A.unlocked();
  await settle(); await p.advance(1000);
  assert.strictEqual(p.calls.scanNew, 1);
  assert.strictEqual(p.bars().length, 1);
  assert.strictEqual(barText(p.bars()[0]), '2 new files in your records folder');
  assert.strictEqual(p.calls.importFiles.length, 0);
  click(p.bars()[0]);
  assert.strictEqual(p.calls.importFiles.length, 1);
  assert.strictEqual(p.calls.importFiles[0].files, found);
  assert.deepStrictEqual(Object.assign({}, p.calls.importFiles[0].opt), { fromFolder: true });
  assert.strictEqual(p.bars().length, 0);
});

test('the folder bar goes away by itself, and an empty folder says nothing', async () => {
  const p = page({ key: true, folder: [{ name: 'a.pdf', size: 1 }] });
  p.A.unlocked(); await settle(); await p.advance(1000);
  assert.strictEqual(barText(p.bars()[0]), '1 new file in your records folder');
  await p.advance(20000);
  assert.strictEqual(p.bars().length, 0);
  const q = page({ key: true, folder: [] });
  q.A.unlocked(); await settle(); await q.advance(5000);
  assert.strictEqual(q.bars().length, 0);
});

test('a bar never sits on an open window: it waits, and steps aside when one opens', async () => {
  const p = page({ key: true, folder: [{ name: 'a.pdf', size: 1 }] });
  p.setModal(true);
  p.A.unlocked(); await settle(); await p.advance(5000);
  assert.strictEqual(p.bars().length, 0, 'waits while a window is open');
  p.setModal(false); await p.advance(1000);
  assert.strictEqual(p.bars().length, 1);
  p.setModal(true); await p.advance(1000);
  assert.strictEqual(p.bars().length, 0, 'steps aside');
  p.setModal(false); await p.advance(1000);
  assert.strictEqual(p.bars().length, 1, 'and comes back');
});

test('a waiting share comes before the folder: the folder bar cannot replace the share’s confirm screen', async () => {
  const p = page({ shared: SHARE2, search: '?shared=1', folder: [{ name: 'a.pdf', size: 1 }] });
  await settle();
  p.setModal(false);                       /* unlock window closed without a passphrase */
  p.state.key = {}; p.state.locked = false; /* …then unlocked another way */
  p.A.unlocked(); await settle(); await p.advance(1000);
  assert.strictEqual(p.bars().length, 1);
  assert.match(barText(p.bars()[0]), /shared/);
  click(p.bars()[0]);
  assert.strictEqual(p.calls.importFiles.length, 1);
  assert.strictEqual(p.calls.importFiles[0].opt, undefined, 'the share, not the folder');
  await p.advance(1000);
  assert.strictEqual(p.bars().length, 0, 'the confirm screen is open: the folder bar waits');
});

test('without the vault script nothing breaks', async () => {
  const p = page({ key: true, folder: [{ name: 'a.pdf', size: 1 }] });
  delete p.win.RORFiles;
  p.A.unlocked(); await settle(); await p.advance(2000);
  assert.strictEqual(p.bars().length, 0);
});
