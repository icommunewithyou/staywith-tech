'use strict';
/* The page part of ror-future.js, run against a small stand-in for the page: what a visitor ends up seeing. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SOURCE = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-future.js'), 'utf8');
const AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
const tick = () => new Promise(r => setImmediate(r));

function element() {
  const handlers = {};
  let words = '';
  return { get textContent() { return words; }, set textContent(v) { words = v; this.children = []; }, hidden: false, value: '10', checked: false, className: '', children: [],
    appendChild(c) { this.children.push(c); },
    addEventListener(name, fn) { handlers[name] = fn; },
    fire(name) { handlers[name](); },
    lines() { return this.children.map(c => c.textContent); } };
}
/* an engine whose health area doubles at 45, like the real tables' steps; everything else is flat */
function engine(calls) {
  const run = (s) => {
    calls.n++;
    const mi = {}; AREAS.forEach(k => { mi[k] = 10; }); mi.M1 = s.age < 45 ? 10 : 20;
    const idx = AREAS.reduce((a, k) => a + mi[k], 0);
    return { mi, idx, idxLo: idx * 0.8, idxHi: idx * 1.25, band: 32, el: idx * 1000 };
  };
  return { stage1: run, stage2: run };
}
function page(opts) {
  opts = opts || {};
  const ids = {}, docHandlers = {}, calls = { n: 0 }, asks = [];
  ['future', 'yrs', 'leverToggle', 'fWhy', 'fSample', 'futTile', 'fYear', 'fScore', 'fBand', 'fLoss'].forEach(id => { ids[id] = element(); });
  const E = engine(calls), sample = { age: 40, country: 'US' };
  const state = { s1: opts.s1 || null, s2: null, r1: null, r2: null, locked: false };
  if (opts.s1 && opts.result !== false) state.r1 = E.stage1(opts.s1);
  const clock = { now: Date.UTC(2026, 11, 4) };
  class FakeDate extends Date { constructor(...a) { super(...(a.length ? a : [clock.now])); } static now() { return clock.now; } }
  const win = {
    Date: FakeDate,
    ROREngine: E,
    RORLabs: { _: { state, exampleAnswers: () => sample, cur: () => state.r2 || state.r1 || E.stage1(sample),
      api: (p) => { asks.push(p); return opts.api ? opts.api(asks.length) : Promise.reject(new Error('offline')); } } },
    document: { documentElement: { lang: 'en' }, getElementById: id => ids[id] || null,
      createElement: () => element(), addEventListener: (n, fn) => { docHandlers[n] = fn; } }
  };
  win.window = win;
  vm.runInNewContext(SOURCE, win);
  calls.n = 0;
  return { ids, state, asks, calls, clock, E, score: () => docHandlers['ror:score'](), set(years) { ids.yrs.value = String(years); ids.yrs.fire('input'); } };
}

test('with no answers the sample person is drawn, and marked as a sample', () => {
  const p = page();
  assert.strictEqual(p.ids.fYear.textContent, 2036);
  assert.strictEqual(p.ids.fSample.hidden, false);
  assert.match(p.ids.fWhy.lines().pop(), /sample person/);
  assert.match(p.ids.futTile.textContent, /2036 looks like index \d+ to \d+\./);
  assert.match(p.ids.fLoss.textContent, /^\$[\d,]+$/);
});

test('today is the index the rest of the page shows, and each step ahead moves the numbers', () => {
  const p = page({ s1: { age: 40, country: 'US' } });
  p.set(0);
  assert.strictEqual(p.ids.fScore.textContent, Math.round(p.state.r1.idx));
  assert.deepStrictEqual(p.ids.fWhy.lines(), ["That is today's index."]);
  assert.strictEqual(p.ids.fSample.hidden, true);
  const seen = [0, 5, 10, 15, 20].map(y => { p.set(y); assert.strictEqual(p.ids.fYear.textContent, 2026 + y); return p.ids.fScore.textContent; });
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i] >= seen[i - 1], seen.join(' '));
  assert.ok(seen[1] > seen[0] && seen[2] > seen[1], 'the step at 45 is spread over the years around it: ' + seen.join(' '));
});

test('driving less lowers the number shown and says so', () => {
  const p = page({ s1: { age: 40, country: 'US' } });
  p.set(10);
  const before = p.ids.fScore.textContent;
  p.ids.leverToggle.checked = true; p.ids.leverToggle.fire('change');
  assert.ok(p.ids.fScore.textContent < before);
  assert.ok(p.ids.fWhy.lines().some(l => /Drive 20% less/.test(l)));
});

test('answers without a result yet are not passed off as the visitor\'s own numbers', () => {
  const p = page({ s1: { age: 60, country: 'US' }, result: false });
  assert.strictEqual(p.ids.fSample.hidden, false, 'what is drawn is the sample person, so it is marked');
  p.set(0);
  assert.strictEqual(p.ids.fScore.textContent, Math.round(p.E.stage1({ age: 40 }).idx));
});

test('other people\'s figures are asked for once, and drawn in when they arrive', async () => {
  const band = (m1) => ({ n: 200, mi: Object.assign({}, ...AREAS.map(k => ({ [k]: 10 })), { M1: m1 }) });
  const p = page({ s1: { age: 35, country: 'US' }, api: () => Promise.resolve({ bands: { '30-39': band(10), '40-49': band(40) } }) });
  await tick();
  p.set(10); p.set(5); p.set(10);
  assert.deepStrictEqual(p.asks, ['/cohort/ages?country=US']);
  assert.ok(p.ids.fWhy.lines().some(l => /200 or more people in the same age groups count for 50%/.test(l)), p.ids.fWhy.lines().join(' | '));
});

test('when the figures cannot be fetched, statistics are used and the request is tried again a minute later, not on every move', async () => {
  const p = page({ s1: { age: 40, country: 'US' } });
  await tick();
  assert.ok(p.ids.fWhy.lines().some(l => /only national statistics/.test(l)));
  p.set(5); p.set(10); await tick();
  assert.strictEqual(p.asks.length, 1, 'not asked again straight away');
  p.clock.now += 60 * 1000;
  p.set(5); await tick();
  assert.strictEqual(p.asks.length, 2, 'asked again once a minute has passed');
  p.set(10); await tick();
  assert.strictEqual(p.asks.length, 2);
});

test('new answers throw away the old runs', () => {
  const p = page({ s1: { age: 40, country: 'US' } });
  p.set(10);
  const kept = p.calls.n;
  p.set(10);
  assert.strictEqual(p.calls.n, kept, 'the same question costs no new runs');
  p.state.s1 = { age: 50, country: 'US' }; p.state.r1 = p.E.stage1(p.state.s1);
  const before = p.calls.n;
  p.score();
  assert.ok(p.calls.n > before);
  p.set(0);
  assert.strictEqual(p.ids.fScore.textContent, Math.round(p.state.r1.idx));
});
