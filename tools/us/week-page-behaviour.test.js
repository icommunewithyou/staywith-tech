'use strict';
/* The page part of site/assets/ror-week.js, run for real against a small fake window:
   history is written only for a visitor who saved something, a push tap while the page is open opens the summary,
   and a revoked location permission stops the visit log. */
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');

const WEEK = path.join(__dirname, '..', '..', 'site', 'assets', 'ror-week.js');
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 30));

function loadPage(opts) {
  opts = opts || {};
  const calls = { updates: [], toasts: [], stories: 0, replaced: 0, cleared: 0, events: [], watching: null };
  const store = Object.assign({}, opts.ls);
  const ls = (k, v) => { if (v === undefined) return store[k] === undefined ? null : store[k]; if (v === null) delete store[k]; else store[k] = v; return v; };
  const listeners = { win: {}, doc: {} };
  const state = Object.assign({ s1: null, s2: null, r1: null, r2: null, list: [], vault: null, plain: false, locked: false }, opts.state);
  const sealed = { get: () => [], update: (name, fn) => { calls.updates.push(name); return Promise.resolve(fn([])); } };
  const doc = {
    documentElement: { lang: opts.lang || 'ko' }, visibilityState: 'visible', head: { appendChild() {} },
    querySelector: () => null, createElement: () => ({}),
    addEventListener: (t, fn) => { listeners.doc[t] = fn; },
    removeEventListener() {}, dispatchEvent: (e) => { calls.events.push(e.type); },
  };
  const win = {
    document: doc, location: { hash: opts.hash || '', pathname: '/', search: '' },
    history: { replaceState: () => { calls.replaced++; } },
    navigator: { geolocation: { watchPosition: (ok, err) => { calls.watching = { ok, err }; return 7; }, clearWatch: () => { calls.cleared++; }, getCurrentPosition() {} } },
    addEventListener: (t, fn) => { listeners.win[t] = fn; },
    CustomEvent: class { constructor(type) { this.type = type; } },
    RORHotspotPoints: { p: [], meta: { radius: 100 } },
    RORLabs: { openUnlock() {}, openStories: () => { calls.stories++; } },
  };
  win.RORLabs._ = { state, sealed, ls, esc: (s) => String(s), el: () => ({}), toast: (m) => { calls.toasts.push(m); }, api: () => Promise.resolve({ items: [] }) };
  delete require.cache[require.resolve(WEEK)];
  global.window = win;
  let page;
  try { page = require(WEEK); } finally { delete global.window; }
  return { page, calls, ls, store, state, win, listeners };
}
const RESULT = { idx: 500, mi: {}, version: '1' };

test('history is not written for answers that are only in memory (no vault, not saved in plain)', async () => {
  const h = loadPage({ state: { s1: { a: 1 }, r1: RESULT } });
  await h.page.record();
  await tick();
  assert.deepStrictEqual(h.calls.updates, []);
  h.state.plain = true;                           /* the visitor chose to keep it on this device */
  await h.page.record();
  assert.deepStrictEqual(h.calls.updates, ['hist']);
});

test('history is written when a vault holds the answers', async () => {
  const h = loadPage({ state: { s1: { a: 1 }, r1: RESULT, vault: { salt: 'x' } } });
  await h.page.record();
  assert.deepStrictEqual(h.calls.updates, ['hist']);
});

test('#week at load opens the summary and clears the hash', async () => {
  const h = loadPage({ hash: '#week' });
  await tick();
  assert.strictEqual(h.calls.stories, 1);
  assert.strictEqual(h.calls.replaced, 1);
});

test('a push tap while the page is open (hashchange to #week) opens the summary and clears the hash', async () => {
  const h = loadPage({ state: { s1: { a: 1 }, r1: RESULT, plain: true } });
  await tick();
  assert.strictEqual(h.calls.stories, 0);
  assert.strictEqual(typeof h.listeners.win.hashchange, 'function');
  h.win.location.hash = '#other';
  h.listeners.win.hashchange();
  await tick();
  assert.strictEqual(h.calls.stories, 0, 'another fragment does nothing');
  h.win.location.hash = '#week';
  h.listeners.win.hashchange();
  await tick();
  assert.strictEqual(h.calls.stories, 1);
  assert.strictEqual(h.calls.replaced, 1);
});

for (const [lang, text] of [['ko', '위치 권한이 꺼져서 방문 기록을 멈췄어요'], ['en', 'Location access was turned off, so visit logging stopped']]) {
  test('location permission revoked (' + lang + '): the visit log turns off, the switch is told, a toast is shown', async () => {
    const h = loadPage({ lang, ls: { 'ror-visits-on': true } });
    await h.page.watchStart();
    assert.ok(h.calls.watching, 'watching');
    h.calls.watching.err({ code: 1 });
    assert.strictEqual(h.ls('ror-visits-on'), null);
    assert.strictEqual(h.page.isVisitsOn(), false);
    assert.ok(h.calls.cleared >= 1);
    assert.deepStrictEqual(h.calls.events, ['ror:visits']);
    assert.deepStrictEqual(h.calls.toasts, [text]);
  });
}

test('other location errors (timeout, no signal) leave the visit log on', async () => {
  const h = loadPage({ ls: { 'ror-visits-on': true } });
  await h.page.watchStart();
  h.calls.watching.err({ code: 2 });
  h.calls.watching.err({ code: 3 });
  h.calls.watching.err();
  assert.strictEqual(h.ls('ror-visits-on'), true);
  assert.deepStrictEqual(h.calls.toasts, []);
  assert.deepStrictEqual(h.calls.events, []);
});
