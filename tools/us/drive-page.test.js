'use strict';
/* Driving records (2026-12-10): the page part of ror-drive.js run against a stand-in for the app's recorder, the weekly
   card, and the places the new script is wired in. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..', 'site');
const SRC = fs.readFileSync(path.join(ROOT, 'assets', 'ror-drive.js'), 'utf8');
const onboard = fs.readFileSync(path.join(ROOT, 'assets', 'ror-onboard.js'), 'utf8');
const week = fs.readFileSync(path.join(ROOT, 'assets', 'ror-week.js'), 'utf8');
const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const W = require(path.join(ROOT, 'assets', 'ror-week.js'));
const tick = () => new Promise(r => setImmediate(r));
const settle = async () => { for (let i = 0; i < 8; i++) await tick(); };
const KMH = 1 / 3.6;
const drive = (id, kmh) => ({ id, samples: kmh.map((k, i) => ({ t: 1000000 + i * 1000, v: k * KMH })) });

function page(opt) {
  const o = Object.assign({ app: true, waiting: [], recording: false, startFails: false, quota: false }, opt);
  const body = [], store = new Map(), listeners = {};
  const calls = { start: 0, stop: 0, ack: [], clear: 0, toast: [], hotspots: [], auto: [] };
  let auto = !!o.auto;
  let waiting = o.waiting.slice(), recording = o.recording;
  const recorder = {
    start: () => { calls.start++; if (o.startFails) return Promise.reject(new Error('denied')); recording = true; return Promise.resolve({}); },
    stop: () => { calls.stop++; recording = false; if (o.onStop) waiting = waiting.concat(o.onStop); return Promise.resolve({}); },
    status: () => Promise.resolve({ recording, auto }),
    setHotspots: (a) => { calls.hotspots.push(a); return Promise.resolve({}); },
    setAuto: (a) => { calls.auto.push(a.on); if (o.autoRefused) return Promise.resolve({ on: false }); auto = a.on; return Promise.resolve({ on: auto }); },
    takeTrips: () => Promise.resolve({ trips: waiting.slice() }),
    ack: (a) => { calls.ack.push(a.ids); waiting = waiting.filter(t => a.ids.indexOf(String(t.id)) < 0); return Promise.resolve({}); },
    clear: () => { calls.clear++; waiting = []; recording = false; return Promise.resolve({}); }
  };
  const win = {
    document: {
      visibilityState: 'visible',
      createElement: () => { const n = { style: {}, attrs: {}, setAttribute(k, v) { n.attrs[k] = v; }, getAttribute(k) { return n.attrs[k]; } }; return n; },
      body: { appendChild(n) { body.push(n); } },
      addEventListener: (k, fn) => { listeners[k] = fn; }
    },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { if (o.quota) throw new Error('full'); store.set(k, v); },
      removeItem: (k) => { store.delete(k); }
    },
    RORLabs: { _: { toast: (m) => calls.toast.push(m) } },
    Promise, Date, JSON, Math
  };
  if (o.app) win.Capacitor = { Plugins: { DriveRecorder: recorder } };
  win.window = win; win.self = win;
  vm.runInNewContext(SRC, win);
  return { win, D: win.RORDrive, calls, store, pill: () => body.filter(n => n.className === 'dr-pill')[0], chip: () => body.filter(n => n.className === 'dr-auto')[0], waiting: () => waiting, listeners, saved: () => JSON.parse(store.get('ror-drive') || '[]') };
}

test('on the web there is no recorder: no button, nothing called, and the page says so', async () => {
  const p = page({ app: false });
  await settle();
  assert.strictEqual(p.pill(), undefined);
  assert.strictEqual(p.D.available(), false);
  assert.strictEqual(p.D.week(Date.now()), null);
});

test('in the app: a Start button; a tap starts, the next tap ends and saves the drive', async () => {
  const p = page({ onStop: [drive('t1', [0, 0, 12, 30, 30, 20, 20])] });
  await settle();
  assert.strictEqual(p.pill().textContent, 'Start a drive');
  p.pill().onclick(); await settle();
  assert.strictEqual(p.calls.start, 1);
  assert.strictEqual(p.pill().textContent, 'End drive');
  p.pill().onclick(); await settle();
  assert.strictEqual(p.calls.stop, 1);
  assert.strictEqual(p.pill().textContent, 'Start a drive');
  const saved = p.saved();
  assert.strictEqual(saved.length, 1);
  assert.deepStrictEqual([saved[0].id, saved[0].hardStart, saved[0].hardBrake], ['t1', 1, 1]);
  assert.strictEqual(saved[0].samples, undefined, 'the samples are not kept');
  assert.deepStrictEqual(p.calls.ack, [['t1']]);
  assert.match(p.calls.toast[0], /Drive saved/);
});

test('a drive that ended while the page was closed is picked up when the page opens, and is told to the app only after it is saved', async () => {
  const p = page({ waiting: [drive('a', [50, 50, 50]), drive('b', [60, 60, 60])] });
  await settle();
  assert.deepStrictEqual(p.saved().map(t => t.id).sort(), ['a', 'b']);
  assert.deepStrictEqual(p.calls.ack, [['a', 'b']]);
  assert.strictEqual(p.waiting().length, 0);
});

test('when the phone cannot save, the app keeps the drive: nothing is acknowledged', async () => {
  const p = page({ waiting: [drive('a', [50, 50, 50])], quota: true });
  await settle();
  assert.deepStrictEqual(p.calls.ack, []);
  assert.strictEqual(p.waiting().length, 1);
  assert.strictEqual(p.calls.toast.length, 1);
});

test('a drive with nothing readable in it is dropped from the app rather than kept forever', async () => {
  const p = page({ waiting: [{ id: 'empty', samples: [] }] });
  await settle();
  assert.deepStrictEqual(p.calls.ack, [['empty']]);
  assert.deepStrictEqual(p.saved(), []);
});

test('a start that is refused says why and leaves the button at Start', async () => {
  const p = page({ startFails: true });
  await settle();
  p.pill().onclick(); await settle();
  assert.strictEqual(p.pill().textContent, 'Start a drive');
  assert.match(p.calls.toast[0], /location/);
});

test('a button already showing End when the app was recording before the page opened', async () => {
  const p = page({ recording: true });
  await settle();
  assert.strictEqual(p.pill().textContent, 'End drive');
});

test('delete everything: the saved counts go, and the app is told to drop what it holds', async () => {
  const p = page({ waiting: [drive('a', [50, 50, 50])] });
  await settle();
  assert.strictEqual(p.saved().length, 1);
  await p.D.wipe();
  assert.strictEqual(p.store.has('ror-drive'), false);
  assert.strictEqual(p.calls.clear, 1);
});

test('the page part sends nothing and writes no markup', () => {
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|innerHTML/.test(SRC));
  assert.ok(!/latitude|longitude|coords/.test(SRC));
});

test('crash hotspots passed on a drive wait on this phone as id and time only, until the weekly summary takes them', async () => {
  const d = drive('h1', [50, 50, 50]); d.hits = [{ id: 7, t: 1000500 }, { id: 9, t: 1001500 }, { id: 'x', t: 5 }, null];
  const p = page({ waiting: [d] });
  await settle();
  assert.strictEqual(p.saved()[0].hotspots, 2);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.D.takeHits())), [{ id: 7, at: 1000500 }, { id: 9, at: 1001500 }]);
  p.D.clearHits();
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.D.takeHits())), []);
});

test('the app is given the hotspot points as id, place and radius, and an empty list turns the counting off', async () => {
  const p = page({});
  await settle();
  await p.D.setHotspots([[1, 'US-13 & Chincoteague Rd', 37.94601, -75.54018, 3, 3, 'Accomack, VA', 'fatal', 150], [2, 'x', 39.9, -104.8, 3, 5, 'Adams, CO', 'fatal']], 100);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.calls.hotspots[0])), { points: [[1, 37.94601, -75.54018, 150], [2, 39.9, -104.8, 100]] });
  await p.D.setHotspots(null, 100);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(p.calls.hotspots[1])), { points: [] });
  const web = page({ app: false });
  await web.D.setHotspots([[1, 'a', 1, 2]], 100);   /* on the web: nothing to tell */
});

test('automatic start: a switch beside the button; it shows what the app says, and a refusal leaves it off with a reason', async () => {
  const p = page({});
  await settle();
  assert.strictEqual(p.chip().textContent, 'Auto-start: off');
  p.chip().onclick(); await settle();
  assert.deepStrictEqual(p.calls.auto, [true]);
  assert.strictEqual(p.chip().textContent, 'Auto-start: on');
  p.chip().onclick(); await settle();
  assert.deepStrictEqual(p.calls.auto, [true, false]);
  assert.strictEqual(p.chip().textContent, 'Auto-start: off');
  const q = page({ autoRefused: true });
  await settle();
  q.chip().onclick(); await settle();
  assert.strictEqual(q.chip().textContent, 'Auto-start: off');
  assert.match(q.calls.toast[0], /Allow all the time|Always/);
  const on = page({ auto: true });
  await settle();
  assert.strictEqual(on.chip().textContent, 'Auto-start: on');
});

test('a drive the app started by itself that never went faster than a bicycle is not kept; one started by hand always is', async () => {
  const slow = drive('walk', [4, 5, 6, 5, 4]); slow.auto = true;
  const fast = drive('car', [30, 40, 50]); fast.auto = true;
  const byHand = drive('jam', [4, 5, 6, 5, 4]);
  const p = page({ waiting: [slow, fast, byHand] });
  await settle();
  assert.deepStrictEqual(p.saved().map(t => t.id).sort(), ['car', 'jam']);
  assert.deepStrictEqual(p.calls.ack[0].slice().sort(), ['car', 'jam', 'walk']);
});

/* ---- the weekly summary ---- */
const SCORED = { hasScore: true, ko: false, now: Date.UTC(2026, 11, 10), hist: [], visitsOn: true, visits: [], points: null, alerts: [], list: [], goal: null, fresh: [] };

test('weekly summary on the web: one card says drives are recorded in the app and the web works only while open', () => {
  const c = W.buildCards(Object.assign({}, SCORED, { drive: { app: false, week: null } })).filter(x => x.drive);
  assert.strictEqual(c.length, 1);
  assert.strictEqual(c[0].k, 'Driving');
  assert.strictEqual(c[0].t, 'Driving records are made in the app');
  assert.match(c[0].d, /On the web, this site works only while it is open/);
  assert.match(c[0].d, /not in the app stores yet/);
});

test('weekly summary in the app: this week’s numbers in miles, with the note that the rule is this site’s own', () => {
  const wk = { drives: 4, km: 80.5, hardAccel: 1, hardBrake: 2, hardStart: 0, speedingMinutes: 3 };
  const c = W.buildCards(Object.assign({}, SCORED, { drive: { app: true, week: wk } })).filter(x => x.drive)[0];
  assert.strictEqual(c.v, '4');
  assert.strictEqual(c.t, '4 drives recorded this week');
  assert.strictEqual(c.d, '50 miles. Hard brakes 2, hard accelerations 1, hard starts 0, over 80 mph 3 min. Counted from speed by this site’s own rule, not an insurer’s.');
  const one = W.buildCards(Object.assign({}, SCORED, { drive: { app: true, week: Object.assign({}, wk, { drives: 1 }) } })).filter(x => x.drive)[0];
  assert.strictEqual(one.t, '1 drive recorded this week');
});

test('weekly summary in the app with no drive this week: how to record one, and what is kept', () => {
  const c = W.buildCards(Object.assign({}, SCORED, { drive: { app: true, week: null } })).filter(x => x.drive)[0];
  assert.strictEqual(c.t, 'No drives recorded this week');
  assert.match(c.d, /your route is not stored/);
  assert.match(c.d, /crash-hotspot record is on, the hotspots you pass are noted/, 'says what else is kept when that switch is on');
});

test('no driving card without a score or when the page gave nothing about driving; in Korean the card is in Korean', () => {
  assert.ok(!W.buildCards(SCORED).some(c => c.drive));
  assert.ok(!W.buildCards({ hasScore: false, ko: false, drive: { app: false, week: null } }).some(c => c.drive));
  const ko = W.buildCards(Object.assign({}, SCORED, { ko: true, drive: { app: false, week: null } })).filter(x => x.drive)[0];
  assert.strictEqual(ko.k, '운전');
});

test('the driving card is not cut off when every other card is there: the limit is eight', () => {
  const full = Object.assign({}, SCORED, {
    hist: [{ t: SCORED.now - 86400000, v: 50 }, { t: SCORED.now, v: 52 }], visitsOn: false,
    goal: { id: 'r-kit-expired', area: 'M7', en: 'x', org: 'y', url: 'https://example.com' },
    fresh: [{ field: 'credit', days: 120 }], drive: { app: false, week: null }
  });
  const cards = W.buildCards(full);
  assert.ok(cards.some(c => c.drive), 'cards: ' + cards.length);
});

/* ---- wiring ---- */
test('the script is loaded with the others, the summary asks it, and delete-everything clears it', () => {
  assert.match(index, /\|\/assets\/ror-auto\.js\?v=([0-9a-z]+)\|\/assets\/ror-drive\.js\?v=\1\|/);
  assert.ok(week.includes("drive:win.RORDrive?{app:win.RORDrive.available(),week:win.RORDrive.week(Date.now())}:null"));
  assert.ok(week.includes("function syncDrive(){"));
  assert.ok(week.includes("function drainDriveHits(){"));
  assert.ok(week.includes("if(!visitsFlag()){if(Dr.clearHits)Dr.clearHits();return Promise.resolve(Dr.setHotspots([],0)).catch(function(){});}"), 'switching the hotspot record off drops what was waiting');
  assert.ok(onboard.includes("if(window.RORDrive&&window.RORDrive.wipe)jobs.push(window.RORDrive.wipe());else try{localStorage.removeItem('ror-drive');}catch(e){}"));
});
