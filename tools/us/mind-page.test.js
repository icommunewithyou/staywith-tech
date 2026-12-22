/* Run: node --test tools/us/mind-page.test.js — mind & relationships from social media records, the screen part
   (ror-mind-ui.js): consent, the rorlabs/sns folder, reading a file on the device, the mind card and how the numbers
   reach the index (the real U.S. engine). Runs against a small stand-in for the staywith.tech page.
   Invented conversations only. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const zlib = require('node:zlib');
const Sealed = require('../../site/assets/ror-sealed.js');
const M = require('../../site/assets/ror-mind.js');
const E = require('../../api/engine.js');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8').split('\r').join('');
const fixture = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', 'mind', n), 'utf8');
const FIX = fixture('whatsapp-android.txt');
const CHAT = 'WhatsApp Chat with Study group.txt';
const ME = 'Sam Hill', OTHER = 'Casey Rivers';
const BANNED = ['depression', 'depressed', 'bipolar', 'aggressive person', 'narcissist', 'self-centered', 'diagnosis', 'diagnose',
  'at risk', 'disorder', 'mental illness'];
const OTHERS = 'We never read what other people wrote. For their messages we only use when they were sent and how long they were.';
const OWN = 'worked out from changes in your own records, not from a public statistic';
/* a valid U.S. stage-1 answer set (as in sns-stays-home.test.js) */
const S1 = { country: 'US', age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, fx: 1, regionCat: 2,
  us: { st: 'OH', fips: '39049' } };
/* the real crisis-line entry of the action list (ror-actions.js CHECKS) */
const LIFELINE = vm.runInNewContext('(' + (read('assets/ror-actions.js').match(/\{ id: 'lifeline988'[^}]*\}/) || ['null'])[0] + ')');
const tick = () => new Promise((r) => setTimeout(r, 15));
const plain = (x) => JSON.parse(JSON.stringify(x));

/* ---------------------------------------------------------------- a small page */
function node(tag) {
  const n = { tag, className: '', children: [], attrs: {}, style: {}, hidden: false, value: '', type: '', checked: false, disabled: false,
    parentNode: null, own: '', listeners: {},
    appendChild(c) { if (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = n; n.children.push(c); } return c; },
    removeChild(c) { const i = n.children.indexOf(c); if (i > -1) n.children.splice(i, 1); c.parentNode = null; return c; },
    setAttribute(k, v) { n.attrs[k] = String(v); }, getAttribute(k) { return k in n.attrs ? n.attrs[k] : null; },
    addEventListener(k, f) { (n.listeners[k] = n.listeners[k] || []).push(f); },
    click() { return n.onclick ? n.onclick() : undefined; }, remove() { if (n.parentNode) n.parentNode.removeChild(n); } };
  Object.defineProperty(n, 'firstChild', { get() { return n.children[0] || null; } });
  Object.defineProperty(n, 'textContent', { get() { return n.own + n.children.map((c) => c.textContent).join(''); },
    set(v) { n.own = String(v); n.children.forEach((c) => { c.parentNode = null; }); n.children = []; } });
  Object.defineProperty(n, 'innerHTML', { get() { throw new Error('innerHTML read'); }, set() { throw new Error('innerHTML written'); } });
  return n;
}
const all = (n) => [n].concat(...n.children.map(all));
const text = (n) => [n.own].concat(n.children.map(text)).join(' ').replace(/\s+/g, ' ').trim();
const byAct = (m, act) => all(m).find((x) => x.getAttribute('data-act') === act);
const press = (m, act) => { const b = byAct(m, act); assert.ok(b, 'no [data-act=' + act + '] in: ' + text(m).slice(0, 400)); return b.onclick(); };
const boxes = (m) => all(m).filter((x) => x.tag === 'input' && x.type === 'checkbox');
const srcBox = (m, s) => boxes(m).find((x) => x.getAttribute('data-src') === s);

function blob(name, u8, mtime) {
  return { name, size: u8.length, lastModified: mtime || 1, type: '',
    slice(a, b) { return blob(name, u8.subarray(a, b === undefined ? u8.length : b), mtime); },
    arrayBuffer() { return Promise.resolve(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length)); } };
}
const fileOf = (name, s, mtime) => blob(name, new Uint8Array(Buffer.from(s)), mtime);

function dirFake(name, log) {
  const d = { kind: 'directory', name, dirs: {}, files: {}, made: [],
    getDirectoryHandle(n, o) {
      if (!d.dirs[n]) { if (!o || !o.create) return Promise.reject(Object.assign(new Error('nf'), { name: 'NotFoundError' })); d.dirs[n] = dirFake(n, log); d.made.push(n); }
      return Promise.resolve(d.dirs[n]);
    },
    getFileHandle(n, o) {
      if (!(n in d.files)) { if (!o || !o.create) return Promise.reject(Object.assign(new Error('nf'), { name: 'NotFoundError' })); d.files[n] = { u8: new Uint8Array(0), mtime: 1 }; }
      return Promise.resolve({ kind: 'file', name: n, getFile: () => Promise.resolve(blob(n, d.files[n].u8, d.files[n].mtime)),
        createWritable: () => Promise.resolve({ write(b) { return b.arrayBuffer().then((ab) => { d.files[n] = { u8: new Uint8Array(ab), mtime: 2 }; log.push(name + '/' + n); }); }, close: () => Promise.resolve() }) });
    },
    entries() {
      const list = Object.keys(d.files).map((n) => [n, { kind: 'file', name: n, getFile: () => Promise.resolve(blob(n, d.files[n].u8, d.files[n].mtime)) }]);
      let i = 0;
      return { next: () => Promise.resolve(i < list.length ? { done: false, value: list[i++] } : { done: true, value: undefined }) };
    },
    queryPermission: () => Promise.resolve('granted'), requestPermission: () => Promise.resolve('granted') };
  return d;
}

/* the staywith.tech page as ror-mind-ui.js sees it: RORLabs._ from ror-onboard.js (recompute runs the real engine) */
async function setup(o) {
  o = o || {};
  const key = o.noVault ? null : await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const stored = {}, opened = [], toasts = [], added = [], writes = [];
  const ls = (k, v) => { if (v === undefined) return k in stored ? JSON.parse(stored[k]) : null; if (v === null) delete stored[k]; else stored[k] = JSON.stringify(v); };
  Object.keys(o.ls || {}).forEach((k) => ls(k, o.ls[k]));
  const state = { s1: o.s1 === undefined ? plain(S1) : o.s1, s2: o.s2 || null, r2: null, key, vault: key ? { salt: 'S1' } : null, locked: false };
  const sealed = Sealed.create({ ls, subtle: webcrypto.subtle, getKey: () => state.key, getVault: () => state.vault });
  const api = { reminded: [], blobs: [], stored, opened, toasts, added, writes, state, sealed, ls, recomputed: 0, setS2: 0, setups: 0, unlocks: 0 };
  const I = { state, ls, sealed, T: {}, toast: (t) => toasts.push(t), close() { const ov = api.ov; api.ov = null; if (ov && ov._cleanup) ov._cleanup(); },
    open(build) { I.close(); const ov = node('div'), m = node('div'); m.className = 'ob-m'; ov.appendChild(m); api.ov = ov; opened.push(m); build(m); return m; },
    setS2(v) { api.setS2++; state.s2 = v; },
    recompute() { api.recomputed++; if (!state.s1) return null; state.r2 = state.s2 ? E.stage2(state.s1, state.s2) : null; return state.r2; } };
  const doc = { documentElement: { lang: o.lang || 'en' }, head: node('head'), body: node('body'), listeners: {},
    createElement: (t) => node(t), addEventListener(k, f) { (doc.listeners[k] = doc.listeners[k] || []).push(f); } };
  const win = { document: doc, RORLabs: { _: I,
      openSetup(cb) { api.setups++; if (o.setupMakesVault) webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']).then((k) => { state.key = k; state.vault = { salt: 'S2' }; cb && cb(); }); },
      openUnlock() { api.unlocks++; } },
    RORActions: { CHECKS: [LIFELINE], addItem: (x) => added.push(x) },
    crypto: { getRandomValues: (a) => webcrypto.getRandomValues(a), subtle: webcrypto.subtle },
    navigator: {}, TextDecoder, TextEncoder, Promise, JSON, Math, Date, Object, Array, String, Number, RegExp, Error, Uint8Array, ArrayBuffer,
    isFinite, isNaN, parseInt, parseFloat, setTimeout, clearTimeout, btoa, atob, console, DecompressionStream, escape };
  if (o.picker) win.showDirectoryPicker = o.picker;
  if (o.ocr) win.ROROcr = { toText: o.ocr };
  if (o.native) win.RORNative = { folder: o.native };
  if (o.remind || o.usage) win.RORNative = Object.assign(win.RORNative || {}, o.remind ? { remind: (x) => api.reminded.push(plain(x)) } : {}, o.usage ? { usage: () => null } : {});
  win.Blob = class { constructor(parts, opt) { this.parts = parts; this.type = opt && opt.type; } };
  win.URL = { createObjectURL: (b) => { api.blobs.push(b); return 'blob:x' + api.blobs.length; }, revokeObjectURL() {} };
  win.window = win; win.self = win;
  vm.createContext(win);
  ['ror-mind-words.js', 'ror-mind-parse.js', 'ror-mind-parse2.js', 'ror-mind.js', 'ror-zip.js', 'ror-mind-remind.js', 'ror-mind-week.js', 'ror-mind-cap.js', 'ror-mind-ui.js'].forEach((f) => vm.runInContext(read('assets/' + f), win, { filename: f }));
  api.win = win; api.doc = doc; api.R = win.RORMind; api.U = win.RORMind._ui;
  api.close = () => I.close();
  api.last = () => opened[opened.length - 1];
  api.score = () => (doc.listeners['ror:score'] || []).forEach((f) => f({}));
  return api;
}

/* `days` days of a chat ending today: each day I write `mine` messages after a partner's message */
function chatRows(p, o) {
  o = Object.assign({ days: 80, mine: 5, recent: null, text: 'nice weather today', src: 'whatsapp' }, o);
  const now = new Date(), msgs = [];
  for (let d = o.days - 1; d >= 0; d--) {
    const n = o.recent !== null && d < 30 ? o.recent : o.mine;   /* recent: more messages a day in the last 30 days */
    for (let i = 0; i < n; i++) {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, 10, i * 10).getTime();
      msgs.push({ t, who: OTHER, text: 'ok' }, { t: t + 60000, who: 'me', text: o.text });
    }
  }
  return M.toRows({ source: o.src, names: [OTHER, 'me'], messages: msgs }, 'me', p.ls('ror-mind-salt'));
}
const consentOn = (p, sources) => p.R.setConsent(sources);
const pickMe = async (m, name, friends) => {
  press(m, 'me:' + name);
  (friends || []).forEach((f) => { const b = all(m).find((x) => x.getAttribute('data-friend') === f); assert.ok(b, 'friend box ' + f); b.checked = true; });
  return press(m, 'me-done');
};
const snsSteps = (r) => ((r && r.trace2 && r.trace2.M8) || []).filter((s) => /^sns/.test(s.f));
const kept = (p) => JSON.stringify(p.stored);
/* words long enough (or with a space) that they cannot turn up by chance in base64 or hex */
const notKept = (p, words) => words.forEach((w) => assert.ok(!kept(p).includes(w), w + ' is not kept'));

/* ---------------------------------------------------------------- consent */
test('the consent screen starts with every source off and says what it reads', async () => {
  const p = await setup();
  p.R.consent();
  const m = p.last(), b = boxes(m);
  assert.equal(b.length, 9, 'a switch per source');
  assert.ok(b.every((x) => x.checked === false), 'all off');
  const t = text(m);
  assert.ok(t.includes(OTHERS), 'others\' words are not read');
  assert.ok(t.includes(OWN), 'own-record line');
  assert.ok(t.includes('rorlabs/sns'), 'says where the originals are');
  assert.ok(t.includes('only daily counts') || t.includes('daily counts only'), 'says what is kept');
});

test('every U.S. service and phone screen time can be turned on; KakaoTalk is not offered', async () => {
  const p = await setup();
  p.R.consent();
  const m = p.last();
  assert.deepEqual(boxes(m).map((x) => x.getAttribute('data-src')), ['whatsapp', 'instagram', 'facebook', 'snapchat', 'x', 'youtube', 'tiktok', 'blog', 'screentime']);
  assert.ok(boxes(m).every((x) => !x.disabled));
  assert.equal(srcBox(m, 'kakao'), undefined);
  assert.ok(text(m).includes('without photos or videos'), 'says to leave out photos and videos');
  assert.ok(!/kakao/i.test(text(m)), text(m).slice(0, 300));
  const t = text(m);
  assert.ok(t.includes('Settings > Screen Time > See All App & Website Activity > Week'), 'says where the iPhone report is');
  assert.ok(t.includes('Digital Wellbeing & parental controls'), 'says where the Android report is');
  assert.ok(t.includes('We remind you every week'));
  /* asked for anyway (an old setting, another page), KakaoTalk stays off */
  await consentOn(p, { kakao: true, whatsapp: true });
  assert.deepEqual(plain(p.ls('ror-mind-consent').sources), { whatsapp: true });
  const out = await p.R.importFiles([fileOf('2026-12.json', fixture('screentime-2026-12.json'))], { ask: true });
  assert.equal(out[0].why, 'off', 'a screen-time file is not read while screen time is off');
  assert.deepEqual(p.sealed.get('mind'), []);
});

test('the Korean page has its own: on a page in Korean the English screen part does nothing', async () => {
  const p = await setup({ lang: 'ko' });
  assert.equal(typeof p.R.consent, 'undefined');
  assert.equal(p.U, undefined);
});

test('agreeing keeps the consent and makes a 16-byte salt once', async () => {
  const p = await setup();
  p.R.consent();
  srcBox(p.last(), 'whatsapp').checked = true;
  await press(p.last(), 'mind-agree');
  const c = p.ls('ror-mind-consent');
  assert.equal(c.sources.whatsapp, true);
  assert.ok(!c.sources.instagram);
  assert.equal(typeof c.at, 'number');
  const salt = p.ls('ror-mind-salt');
  assert.equal(Buffer.from(salt, 'base64').length, 16);
  await consentOn(p, { whatsapp: true, instagram: true });
  assert.equal(p.ls('ror-mind-salt'), salt, 'the salt stays');
});

test('turning a source off deletes its numbers and nothing else', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true, instagram: true });
  await p.sealed.set('mind', chatRows(p).concat(chatRows(p, { src: 'instagram' })));
  p.R.consent();
  const b = boxes(p.last());
  assert.equal(srcBox(p.last(), 'whatsapp').checked, true, 'shows what is on now');
  srcBox(p.last(), 'whatsapp').checked = false;
  assert.ok(b.length);
  await press(p.last(), 'mind-agree');
  const left = p.sealed.get('mind');
  assert.ok(left.length > 0);
  assert.ok(left.every((r) => r.src === 'instagram'));
});

/* ---------------------------------------------------------------- reading a file */
test('a WhatsApp chat asks who I am, then keeps numbers only', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const done = p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  await tick();
  const m = p.last();
  assert.ok(text(m).includes(OTHER) && text(m).includes(ME), 'the names, on screen only');
  assert.ok(!byAct(m, 'me:Jamie Fox'), 'someone with only a deleted message is not offered');
  await pickMe(m, ME);
  await done;
  const rows = p.sealed.get('mind');
  assert.ok(rows.length >= 2);
  assert.ok(rows.every((r) => r.src === 'whatsapp' && r.meSet === true));
  notKept(p, [ME, OTHER, 'Casey', 'Rivers', 'Jamie Fox', 'Study group', 'lunch', 'Nice to see you', 'continues', 'good morning', 'still up']);
  const me = p.sealed.get('mind-me');
  assert.equal(me.length, 1);
  assert.equal(me[0].me, M.nameHash(p.ls('ror-mind-salt'), ME));
  assert.equal(me[0].src, 'whatsapp');
});

test('the same conversation again is not asked again and does not count twice', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const first = p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  await tick(); await pickMe(p.last(), ME); await first;
  const before = plain(p.sealed.get('mind'));
  const n = p.opened.length;
  await p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  assert.equal(p.opened.length, n, 'no second question');
  assert.deepEqual(plain(p.sealed.get('mind')), before);
});

test('reading in small pieces gives the same numbers as one piece', async () => {
  const run = async (size) => {
    const p = await setup({ ls: { 'ror-mind-salt': 'c2FsdHNhbHRzYWx0c2FsdA==' } });
    await consentOn(p, { whatsapp: true });
    if (size) p.U.setChunk(size);
    const d = p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
    await tick(); await pickMe(p.last(), ME); await d;
    return plain(p.sealed.get('mind'));
  };
  assert.deepEqual(await run(7), await run(0));
});

/* a day-first export (as a phone set to U.K. dates writes it): the first line could be read either way */
test('a day-first WhatsApp file is read with the right dates from its first line', async () => {
  const now = new Date(), at = (k) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - k, 14, 5);
  let k = 40;
  while (!(at(k).getDate() <= 12 && at(k).getDate() !== at(k).getMonth() + 1)) k++;
  let j = k - 1;
  while (at(j).getDate() <= 12) j--;
  const two = (n) => ('0' + n).slice(-2);
  const line = (d, who, s) => two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + two(d.getFullYear() % 100) + ', ' + two(d.getHours()) + ':' + two(d.getMinutes()) + ' - ' + who + ': ' + s + '\n';
  const body = line(at(k), 'Pat Lee', 'are you around?') + line(at(k), ME, 'yes, what is up') +
    line(at(j), 'Pat Lee', 'see you soon') + line(at(j), ME, 'see you');
  assert.ok(at(j).getDate() > 12 && body.indexOf(two(at(j).getDate()) + '/') > 0, 'the line that settles it comes later');
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  p.U.setChunk(16);   /* the deciding line is far behind the first piece */
  const d = p.R.importFiles([fileOf('WhatsApp Chat with Pat Lee.txt', body)], { ask: true });
  await tick(); await pickMe(p.last(), ME); await d;
  const days = p.sealed.get('mind').map((r) => r.day).sort();
  assert.deepEqual(days, [M.dayKey(at(k).getTime()), M.dayKey(at(j).getTime())].sort());
});

/* when every date in the first 64 KB could be either, the whole file settles the order before any line is read */
test('a day-first WhatsApp file whose first 64 KB is ambiguous still lands on the right days', async () => {
  const now = new Date(), at = (k) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - k, 14, 5);
  let k = 40;
  while (!(at(k).getDate() <= 12 && at(k).getDate() !== at(k).getMonth() + 1)) k++;
  let j = k - 1;
  while (at(j).getDate() <= 12) j--;
  const two = (n) => ('0' + n).slice(-2);
  const line = (d, who, s) => two(d.getDate()) + '/' + two(d.getMonth() + 1) + '/' + two(d.getFullYear() % 100) + ', ' + two(d.getHours()) + ':' + two(d.getMinutes()) + ' - ' + who + ': ' + s + '\n';
  const pad = 'x'.repeat(70 * 1024);   /* one long message pushes the deciding date past the head */
  const body = line(at(k), 'Pat Lee', 'are you around? ' + pad) + line(at(k), ME, 'yes, what is up') +
    line(at(j), 'Pat Lee', 'see you soon') + line(at(j), ME, 'see you');
  assert.ok(body.indexOf(two(at(j).getDate()) + '/') > 64 * 1024, 'the deciding line is past the head');
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const d = p.R.importFiles([fileOf('WhatsApp Chat with Pat Lee.txt', body)], { ask: true });
  await tick(); await pickMe(p.last(), ME); await d;
  const days = p.sealed.get('mind').map((r) => r.day).sort();
  assert.deepEqual(days, [M.dayKey(at(k).getTime()), M.dayKey(at(j).getTime())].sort());
});

test('without a chosen me nothing is counted and the card asks for one', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const d = p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  await tick(); await press(p.last(), 'me-later'); await d;
  assert.deepEqual(p.sealed.get('mind'), []);
  const box = node('div');
  p.R.card(box);
  await tick();
  assert.ok(text(box).includes('Which name in this chat is you?'));
  assert.ok(text(box).includes('1 chat is waiting for you to pick your name'));
  assert.ok(byAct(box, 'mind-pick'));
});

test('a file from a source that is off is not read', async () => {
  const p = await setup();
  await consentOn(p, { instagram: true });
  const out = await p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  assert.deepEqual(p.sealed.get('mind'), []);
  assert.equal(out[0].why, 'off');
  assert.equal(p.toasts[p.toasts.length - 1], 'Files from services you haven\'t turned on were skipped');
});

/* ---------------------------------------------------------------- the index */
test('numbers that are enough reach stage 2 and move M8 in the real engine, even with no other stage-2 input', async () => {
  const p = await setup({ s2: null });
  await consentOn(p, { whatsapp: true });
  await p.sealed.set('mind', chatRows(p, { recent: 9 }));
  await p.R.update();
  assert.ok(p.state.s2 && p.state.s2.sns, 'SNS alone is stage-2 input');
  assert.equal(p.state.s2.sns.burden.enough, true);
  assert.ok(p.state.s2.sns.use.change > 0.3, 'more messages a day lately: ' + JSON.stringify(p.state.s2.sns.use));
  assert.equal(p.recomputed, 1);
  assert.ok(p.state.r2 && p.state.r2.trace2, 'the engine ran stage 2');
  assert.ok(snsSteps(p.state.r2).length > 0, 'the SNS steps are in the mind area: ' + JSON.stringify(p.state.r2.trace2.M8));
  assert.ok(snsSteps(p.state.r2).every((s) => s.x && s.x.own === true), 'each marked as my own record');
  p.score(); await tick();
  assert.equal(p.recomputed, 1, 'the score event does not loop');
  await consentOn(p, { whatsapp: false });
  await p.R.update();
  assert.equal(p.state.s2, null, 'gone with the numbers');
  assert.equal(p.recomputed, 2);
});

test('other stage-2 answers stay when SNS numbers come and go', async () => {
  const p = await setup({ s2: { credit: 742 } });
  await consentOn(p, { whatsapp: true });
  await p.sealed.set('mind', chatRows(p, { recent: 9 }));
  await p.R.update();
  assert.equal(p.state.s2.credit, 742);
  assert.ok(p.state.s2.sns);
  assert.ok(snsSteps(p.state.r2).length > 0);
  await consentOn(p, {});
  await p.R.update();
  assert.deepEqual(plain(p.state.s2), { credit: 742 });
  assert.equal(snsSteps(p.state.r2).length, 0);
});

test('too little record changes nothing in the index', async () => {
  const p = await setup({ s2: { credit: 742 } });
  await consentOn(p, { whatsapp: true });
  await p.sealed.set('mind', chatRows(p, { days: 20 }));
  await p.R.update();
  assert.deepEqual(plain(p.state.s2), { credit: 742 });
  assert.equal(p.recomputed, 0);
});

/* ---------------------------------------------------------------- the vault */
test('with no vault, agreeing stores nothing and opens the vault setup first', async () => {
  const p = await setup({ noVault: true });
  p.R.consent();
  srcBox(p.last(), 'whatsapp').checked = true;
  await press(p.last(), 'mind-agree');
  assert.equal(p.setups, 1, 'vault setup opened');
  assert.ok(p.toasts.includes('Social media records are only kept locked with your vault key. Please set up your vault first.'));
  assert.equal(p.ls('ror-mind-consent'), null);
  assert.equal(p.ls('ror-mind-salt'), null);
  const out = await p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  assert.deepEqual(plain(out), []);
  assert.ok(!Object.keys(p.stored).some((k) => /^ror-(sealed-)?mind($|-me|-friends)/.test(k)), 'no mind list written: ' + Object.keys(p.stored));
});

test('once the vault is made, agreeing goes on and the lists are sealed', async () => {
  const p = await setup({ noVault: true, setupMakesVault: true });
  p.R.consent();
  srcBox(p.last(), 'whatsapp').checked = true;
  await press(p.last(), 'mind-agree');
  await tick(); await tick();
  assert.equal(p.ls('ror-mind-consent').sources.whatsapp, true);
  const d = p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  await tick(); await pickMe(p.last(), ME); await d;
  assert.ok(p.stored['ror-sealed-mind'], 'sealed');
  assert.ok(!('ror-mind' in p.stored) && !('ror-mind-me' in p.stored) && !('ror-mind-friends' in p.stored), 'never in clear');
});

test('a locked vault asks to unlock before reading', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  p.state.key = null; p.state.locked = true;
  const out = await p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  assert.deepEqual(plain(out), []);
  assert.equal(p.unlocks, 1);
});

test('turning one source off moves the index at once', async () => {
  const p = await setup({ s2: null });
  await consentOn(p, { whatsapp: true, instagram: true });
  await p.sealed.set('mind', chatRows(p));
  await p.R.update();
  assert.ok(p.state.s2 && p.state.s2.sns);
  const n = p.recomputed;
  p.R.consent();
  srcBox(p.last(), 'whatsapp').checked = false;
  await press(p.last(), 'mind-agree');
  await tick();
  assert.equal(p.state.s2, null, 'WhatsApp numbers left the index without a separate update');
  assert.equal(p.recomputed, n + 1);
});

test('days past 186 are pruned before measuring', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const rows = chatRows(p);
  const old = Object.assign({}, rows[0], { day: '2020-01-01' });
  await p.sealed.set('mind', rows.concat([old]));
  await p.R.update();
  assert.ok(!p.sealed.get('mind').some((r) => r.day === '2020-01-01'));
});

test('the pick-me window lets me mark each other person as a close friend, kept as a hash', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const d = p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  await tick();
  press(p.last(), 'me:' + ME);
  const friendBoxes = all(p.last()).filter((x) => x.getAttribute('data-friend'));
  assert.deepEqual(friendBoxes.map((x) => x.getAttribute('data-friend')), [OTHER], 'only the others, one box each');
  assert.ok(text(p.last()).includes('Mark your close friends'));
  friendBoxes[0].checked = true;
  await press(p.last(), 'me-done'); await d;
  const f = p.sealed.get('mind-friends');
  assert.deepEqual(plain(f), [M.nameHash(p.ls('ror-mind-salt'), OTHER)]);
  assert.ok(p.sealed.get('mind').every((r) => r.me.harsh === null), 'a chat with close friends only counts no harsh words');
  notKept(p, [OTHER, ME]);
});

test('turning everything off also clears the friends, who I am and the salt', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  await p.sealed.set('mind-friends', ['abc']);
  await p.sealed.set('mind-me', [{ conv: 'aaaaaaaaaaaaaaaa', src: 'whatsapp', me: 'bbbbbbbbbbbbbbbb' }]);
  await consentOn(p, {});
  assert.deepEqual(plain(p.sealed.get('mind-friends')), []);
  assert.deepEqual(plain(p.sealed.get('mind-me')), []);
  assert.equal(p.ls('ror-mind-salt'), null);
  assert.equal(p.ls('ror-mind-seen'), null);
});

test('the SNS numbers go into state.s2 without resetting an open stage-2 form', async () => {
  const p = await setup({ s2: { credit: 742 } });
  await consentOn(p, { whatsapp: true });
  await p.sealed.set('mind', chatRows(p));
  await p.R.update();
  assert.ok(p.state.s2.sns);
  assert.equal(p.setS2, 0, 'setS2 resets the form draft');
});

/* ---------------------------------------------------------------- the card */
const MEAS = (o) => Object.assign({
  use: { now: 40, base: 30, change: 1 / 3, enough: true, why: '', from: 'messages' },
  night: { now: 0.2, base: 0.1, change: 1, enough: true, why: '', from: 'messages' },
  harsh: { now: 0.01, base: 0.01, change: 0, enough: true, why: '' },
  burden: { now: 0.12, base: 0.08, change: 0.5, enough: true, why: '' },
  care: { now: {}, base: {}, change: -0.1, enough: true, why: '' },
  width: { now: 3, base: 4, change: -0.25, enough: true, why: '' }
}, o);

test('the card has a row for each of the six measures', async () => {
  const p = await setup();
  const box = node('div');
  p.U.draw(box, MEAS({}), 0);
  const rows = all(box).filter((x) => /\bmc-row\b/.test(x.className));
  assert.equal(rows.length, 6);
  const t = text(box);
  ['Use', 'Late-night use', 'Harsh words', 'Strain signals', 'Attention to others', 'Circle of contacts'].forEach((w) => assert.ok(t.includes(w), w));
  assert.ok(t.includes('Use is 33% higher than usual'), t);
  assert.ok(t.includes('Circle of contacts is 25% lower than usual'));
  assert.ok(t.includes('About the same as usual'), 'harsh words did not change');
  assert.ok(t.includes('This month 40 messages a day · Usual 30 messages a day'));
  assert.ok(t.includes(OWN));
});

test('a big rise in strain signals offers the 988 Lifeline and the Crisis Text Line', async () => {
  assert.ok(LIFELINE && LIFELINE.id === 'lifeline988' && LIFELINE.area === 'M8', 'the action list has the 988 entry');
  const p = await setup();
  const box = node('div');
  p.U.draw(box, MEAS({}), 0);
  assert.ok(byAct(box, 'chk:lifeline988'), 'the 988 action');
  const t = text(box);
  assert.ok(t.includes('You don\'t have to carry this alone.'));
  assert.ok(t.includes(LIFELINE.en) && t.includes('988'));
  assert.ok(t.includes('text HOME to 741741'));
  const link = all(box).find((x) => x.tag === 'a');
  assert.equal(link.href, LIFELINE.url);
  assert.equal(link.rel, 'noopener');
  press(box, 'chk:lifeline988');
  assert.deepEqual(plain(p.added[0]), { id: 'lifeline988', kind: 'check', title: LIFELINE.en, area: 'M8' });
  const low = node('div');
  p.U.draw(low, MEAS({ burden: { now: 0.1, base: 0.08, change: 0.49, enough: true, why: '' } }), 0);
  assert.ok(!byAct(low, 'chk:lifeline988'));
  assert.ok(!text(low).includes('988'));
  const thin = node('div');
  p.U.draw(thin, MEAS({ burden: { now: 0.2, base: 0.08, change: 1.5, enough: false, why: 'Your record is shorter than 60 days' } }), 0);
  assert.ok(!byAct(thin, 'chk:lifeline988'), 'not from a thin record');
  assert.ok(text(thin).includes('Your record is shorter than 60 days'));
});

test('without the action list the help still names 988', async () => {
  const p = await setup();
  p.win.RORActions = undefined;
  const box = node('div');
  p.U.draw(box, MEAS({}), 0);
  assert.ok(text(box).includes('Call or text 988, the Suicide & Crisis Lifeline'));
  assert.equal(byAct(box, 'chk:lifeline988'), undefined);
});

test('with no consent the card offers the consent screen', async () => {
  const p = await setup();
  const box = node('div');
  p.R.card(box);
  assert.ok(text(box).includes('See how your mind and relationships are changing'));
  press(box, 'mind-consent');
  assert.equal(boxes(p.last()).length, 9);
});

/* ---------------------------------------------------------------- the folder */
test('the web folder makes rorlabs/sns/<source> and leaves the records folder alone', async () => {
  const parent = dirFake('Documents', []);
  const p = await setup({ picker: () => Promise.resolve(parent) });
  await p.R.folder.link();
  assert.deepEqual(parent.made, ['rorlabs']);
  const sns = parent.dirs.rorlabs.dirs.sns;
  assert.deepEqual(sns.made.slice().sort(), ['blog', 'facebook', 'instagram', 'screentime', 'snapchat', 'tiktok', 'whatsapp', 'x', 'youtube']);
  assert.deepEqual(Object.keys(parent.dirs), ['rorlabs']);
  assert.equal(p.R.folder.status(), 'granted');
  await assert.rejects(p.R.folder.write('kakao', 'a.txt', fileOf('a.txt', 'hi')), /unknown folder/);
});

test('a folder scan reads new files of sources that are on, once', async () => {
  const log = [], parent = dirFake('Documents', log);
  const p = await setup({ picker: () => Promise.resolve(parent) });
  await consentOn(p, { whatsapp: true });
  await p.R.folder.link();
  await p.R.folder.write('whatsapp', CHAT, fileOf(CHAT, FIX));
  assert.deepEqual(log, ['whatsapp/' + CHAT]);
  const found = await p.R.folder.scan();
  assert.equal(found.length, 1);
  assert.equal(found[0].src, 'whatsapp');
  const d = p.R.refresh({ ask: true });
  await tick(); await pickMe(p.last(), ME); await d;
  assert.ok(p.sealed.get('mind').length > 0);
  assert.equal((await p.R.folder.scan()).length, 0, 'read files are not offered again');
  assert.ok(p.ls('ror-mind-seen').every((k) => !k.includes('Study')), 'files read are kept as folder|size|time, no names');
});

test('a background scan never asks: the conversation waits for a chosen me', async () => {
  const parent = dirFake('Documents', []);
  const p = await setup({ picker: () => Promise.resolve(parent) });
  await consentOn(p, { whatsapp: true });
  await p.R.folder.link();
  await p.R.folder.write('whatsapp', 'chat.txt', fileOf('chat.txt', FIX));
  const n = p.opened.length;
  await p.R.refresh();
  assert.equal(p.opened.length, n, 'no window opened');
  assert.deepEqual(p.sealed.get('mind'), []);
  assert.equal(p.R.pending(), 1);
});

/* the page still takes an app folder bridge (window.RORNative.folder) when one is there; the staywith.tech app has
   none, so the page falls back to the File System Access API or a plain upload (tests above and below) */
test('the app bridge is used for the folder when it is there', async () => {
  const calls = [];
  const b64 = Buffer.from(FIX).toString('base64');
  const native = {
    status: () => { calls.push(['status']); return Promise.resolve({ ok: true }); },
    request: () => { calls.push(['request']); return Promise.resolve({ ok: true }); },
    list: (sub) => { calls.push(['list', sub]); return Promise.resolve({ ok: true, files: sub === 'whatsapp' ? [{ name: 'big.txt', path: 'sns/whatsapp/big.txt', size: 70e6, mtime: 4 }, { name: 'chat.txt', path: 'sns/whatsapp/chat.txt', size: FIX.length, mtime: 5 }] : [] }); },
    read: (pth) => { calls.push(['read', pth]); return Promise.resolve(/big/.test(pth) ? { ok: false, error: 'big' } : { ok: true, base64: b64, size: FIX.length, eof: true }); },
    write: (pth, data) => { calls.push(['write', pth, data]); return Promise.resolve({ ok: true }); }
  };
  const p = await setup({ native, picker: () => Promise.reject(new Error('the web picker is not used')) });
  await tick();
  assert.equal(p.R.folder.status(), 'granted', 'a folder the app already holds counts as chosen, with no picker');
  await consentOn(p, { whatsapp: true });
  await p.R.folder.link();
  assert.ok(calls.some((c) => c[0] === 'request'));
  await p.R.folder.write('whatsapp', 'x.txt', fileOf('x.txt', 'hi'));
  assert.deepEqual(calls.find((c) => c[0] === 'write'), ['write', 'sns/whatsapp/x.txt', Buffer.from('hi').toString('base64')]);
  const d = p.R.refresh({ ask: true });
  await tick(); await pickMe(p.last(), ME); await d;
  assert.ok(calls.some((c) => c[0] === 'list' && c[1] === 'whatsapp'));
  assert.ok(!calls.some((c) => c[0] === 'list' && c[1] === 'instagram'), 'sources that are off are not listed');
  assert.ok(calls.some((c) => c[0] === 'read' && c[1] === 'sns/whatsapp/chat.txt'));
  assert.ok(calls.some((c) => c[0] === 'read' && c[1] === 'sns/whatsapp/big.txt'), 'a file the app will not read ({ok:false}) is skipped, not thrown');
  assert.ok(p.sealed.get('mind').length > 0);
  assert.ok(!p.ls('ror-mind-seen').some((k) => k.indexOf('|70000000|') > 0), 'a file not read is offered again later');
});

/* a bridge hands a folder file over in pieces of at most 8 MB and the page puts them back together as one file */
test('a file from a folder bridge is read in chunks and joined into one blob of the same bytes', async () => {
  const bytes = Buffer.from(FIX), cut = [0, Math.floor(bytes.length / 3), Math.floor(bytes.length * 2 / 3), bytes.length];
  for (const realBlob of [false, true]) {
    const reads = [];
    const native = {
      status: () => Promise.resolve({ ok: true }),
      request: () => Promise.resolve({ ok: true }),
      list: (sub) => Promise.resolve({ ok: true, files: sub === 'whatsapp' ? [{ name: 'chat.txt', path: 'sns/whatsapp/chat.txt', size: bytes.length, mtime: 5 }] : [] }),
      read: (pth, offset, len) => {
        reads.push([offset, len]);
        const i = cut.indexOf(offset);
        if (i < 0 || i > 2) return Promise.resolve({ ok: false, error: 'range' });
        return Promise.resolve({ ok: true, base64: bytes.subarray(cut[i], cut[i + 1]).toString('base64'), size: bytes.length, eof: i === 2 });
      },
      write: () => Promise.resolve({ ok: true })
    };
    const p = await setup({ native });
    if (realBlob) p.win.Blob = require('node:buffer').Blob;
    await tick();
    await consentOn(p, { whatsapp: true });
    const found = await p.R.folder.scan();
    assert.equal(found.length, 1);
    const b = await found[0].get();
    assert.deepEqual(reads, [[0, 8 << 20], [cut[1], 8 << 20], [cut[2], 8 << 20]], 'three reads, each asking for one 8 MB piece');
    assert.equal(b.size, bytes.length);
    assert.equal(Buffer.from(await b.arrayBuffer()).toString('utf8'), FIX, (realBlob ? 'a real Blob' : 'the in-page blob') + ' holds the same bytes');
    assert.equal(Buffer.from(await b.slice(cut[1] - 3, cut[1] + 3).arrayBuffer()).toString('hex'), bytes.subarray(cut[1] - 3, cut[1] + 3).toString('hex'), 'a slice across two pieces is right');
  }
});

test('without a folder the screen offers a plain file upload', async () => {
  const p = await setup();
  assert.equal(p.R.folder.status(), 'none');
  await consentOn(p, { whatsapp: true });
  p.R.consent();
  await press(p.last(), 'mind-agree');
  await tick();
  assert.ok(text(p.last()).includes('This browser can\'t open folders'));
  assert.ok(byAct(p.last(), 'mind-upload'), 'upload');
  assert.ok(!byAct(p.last(), 'mind-link'), 'no folder button');
});

/* ---------------------------------------------------------------- the other services and export ZIPs */
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
/* entries: {name, data, deflate, declared}; returns the bytes and where each entry lies */
function makeZip(entries) {
  const locals = [], central = [], at = [];
  let offset = 0;
  entries.forEach((e) => {
    const data = Buffer.from(e.data), body = e.deflate ? zlib.deflateRawSync(data) : data, name = Buffer.from(e.name), method = e.deflate ? 8 : 0;
    const local = Buffer.concat([u32(0x04034b50), u16(20), u16(0x800), u16(method), u16(0), u16(0), u32(0), u32(body.length), u32(data.length), u16(name.length), u16(0), name, body]);
    central.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0x800), u16(method), u16(0), u16(0), u32(0), u32(body.length),
      u32(e.declared || data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]));
    at.push([offset, offset + local.length]);
    locals.push(local);
    offset += local.length;
  });
  const cd = Buffer.concat(central);
  return { bytes: Buffer.concat([...locals, cd, u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(cd.length), u32(offset), u16(0)]), at };
}
function spyFile(name, buf, log) {
  const make = (a, z) => ({ name, size: z - a, lastModified: 1, type: '',
    slice(s, e) { const from = a + (s || 0), to = a + (e === undefined ? z - a : Math.min(e, z - a)); log.push([from, to]); return make(from, to); },
    arrayBuffer() { return Promise.resolve(buf.buffer.slice(buf.byteOffset + a, buf.byteOffset + z)); } });
  return make(0, buf.length);
}
const touches = (log, z, i) => log.some(([x, y]) => y !== z.bytes.length && x < z.at[i][1] && y > z.at[i][0]);
/* Meta writes UTF-8 as Latin-1 escapes */
const moji = (s) => Buffer.from(s, 'utf8').toString('latin1');
/* an Instagram thread with `other`, 70 days of messages ending today, newest first like the export */
function thread(other, me) {
  me = me || ME;
  const now = new Date(), messages = [];
  for (let d = 0; d < 70; d++) {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, 10, 0).getTime();
    messages.push({ sender_name: moji(me), timestamp_ms: t + 60000, content: moji('lovely weather today ☀️') }, { sender_name: moji(other), timestamp_ms: t, content: moji('did you have lunch?') });
  }
  return JSON.stringify({ participants: [{ name: moji(other) }, { name: moji(me) }], messages, title: moji(other) });
}
const until = async (f) => { for (let i = 0; i < 200 && !f(); i++) await tick(); };

test('an Instagram ZIP: asked once who I am, each thread its own conversation, the media never read', async () => {
  const p = await setup();
  await consentOn(p, { instagram: true });
  const z = makeZip([{ name: 'your_instagram_activity/messages/inbox/casey_1/message_1.json', data: thread(OTHER), deflate: true },
    { name: 'your_instagram_activity/messages/inbox/casey_1/photos/a.jpg', data: Buffer.alloc(5000, 1) },
    { name: 'your_instagram_activity/messages/inbox/renee_2/message_1.json', data: thread('Renée Park'), deflate: true }]);
  const log = [];
  const done = p.R.importFiles([spyFile('instagram-samhill-2026.zip', z.bytes, log)], { ask: true });
  await until(() => p.opened.length > 0);
  assert.ok(text(p.last()).includes('Renée Park') || text(p.last()).includes(OTHER), 'the names are shown mended');
  await pickMe(p.last(), ME);
  const out = await done;
  assert.equal(p.opened.length, 1, 'asked once: the second thread knows me already');
  assert.equal(out[0].ok, true);
  assert.equal(out[0].src, 'instagram');
  const rows = p.sealed.get('mind');
  assert.ok(rows.length >= 140);
  assert.ok(rows.every((r) => r.src === 'instagram' && r.meSet === true));
  assert.equal(new Set(rows.map((r) => r.conv)).size, 2);
  assert.ok(!touches(log, z, 1), 'no slice reads the photo');
  notKept(p, [ME, OTHER, 'Renée', 'Park', 'weather', 'lunch']);
});

test('a Snapchat chat_history.json: not asked who I am, each conversation its own, only text messages count', async () => {
  const p = await setup();
  await consentOn(p, { snapchat: true });
  const raw = fixture('snapchat-chat_history.json'), json = JSON.parse(raw);
  const msgs = [].concat(...Object.values(json)).filter((m) => m['Media Type'] === 'TEXT' && m.Content);
  const out = await p.R.importFiles([fileOf('chat_history.json', raw)], { ask: true });
  assert.equal(p.opened.length, 0, 'nothing asked: Snapchat marks what I sent');
  assert.equal(out[0].ok, true, JSON.stringify(out));
  assert.equal(out[0].src, 'snapchat');
  const rows = p.sealed.get('mind');
  assert.ok(rows.length > 0 && rows.every((r) => r.src === 'snapchat' && r.meSet === true));
  assert.equal(new Set(rows.map((r) => r.conv)).size, 2, 'the chat with a friend and the group');
  assert.equal(rows.reduce((n, r) => n + r.me.n, 0), msgs.filter((m) => m.IsSender === true).length, 'my text messages');
  assert.equal(rows.reduce((n, r) => n + r.them.n, 0), msgs.filter((m) => m.IsSender !== true).length, 'theirs, snaps and stickers left out');
  assert.ok(rows.every((r) => !r.solo), 'chats are not own posts');
  notKept(p, ['casey.rivers', 'jamie.fox', 'sam_hill', 'Book club', 'tonight', 'snacks']);
  assert.ok(Math.abs(p.ls('ror-mind-last').snapchat - Date.now()) < 60000, 'the import time is recorded');
});

test('an X archive ZIP: posts and each DM conversation read without asking, the media never read', async () => {
  const p = await setup();
  await consentOn(p, { x: true });
  const z = makeZip([{ name: 'data/tweets.js', data: fixture('x-tweets.js'), deflate: true },
    { name: 'data/tweets_media/1-abc.jpg', data: Buffer.alloc(4000, 3) },
    { name: 'data/direct-messages.js', data: fixture('x-direct-messages.js'), deflate: true },
    { name: 'data/account.js', data: fixture('x-account.js'), deflate: true },
    { name: 'Your archive.html', data: '<html>' + 'x'.repeat(3000) + '</html>' }]);
  const log = [];
  const out = await p.R.importFiles([spyFile('twitter-2026-12-01-abc.zip', z.bytes, log)], { ask: true });
  assert.equal(p.opened.length, 0, 'nothing asked: account.js says which messages are mine');
  assert.equal(out[0].ok, true, JSON.stringify(out));
  assert.equal(out[0].src, 'x');
  assert.ok(!touches(log, z, 1) && !touches(log, z, 4), 'no slice reads the media or the viewer page');
  const rows = p.sealed.get('mind');
  assert.ok(rows.every((r) => r.src === 'x' && r.meSet === true));
  assert.equal(new Set(rows.map((r) => r.conv)).size, 2, 'my posts and the one DM conversation');
  const posts = rows.filter((r) => r.solo === true), dm = rows.filter((r) => !r.solo);
  assert.ok(posts.length > 0 && dm.length > 0, 'posts are solo rows, the DM is not');
  assert.equal(posts.reduce((n, r) => n + r.me.n, 0), 2, 'two posts of mine; the retweet is someone else\'s words');
  const dms = (fixture('x-direct-messages.js').match(/"senderId": "1001"/g) || []).length;
  assert.equal(dm.reduce((n, r) => n + r.me.n, 0), dms, 'my DMs');
  assert.ok(dm.reduce((n, r) => n + r.them.n, 0) > 0, 'the other side');
  notKept(p, ['someone@example.test', 'samhill_test', 'Coffee first', 'the trip', 'loved it']);
});

test('YouTube comments count as mine without asking; watch history alone counts nothing', async () => {
  const p = await setup();
  await consentOn(p, { youtube: true });
  const out = await p.R.importFiles([fileOf('my-comments.html', fixture('youtube-comments.html')), fileOf('watch-history.json', fixture('youtube-watch.json'))], { ask: true });
  assert.equal(p.opened.length, 0, 'nothing asked');
  assert.deepEqual(plain(out.map((r) => [r.src, r.why])), [['youtube', ''], ['youtube', 'unknown']]);
  const rows = p.sealed.get('mind');
  assert.ok(rows.every((r) => r.src === 'youtube' && r.meSet === true && r.them.n === 0));
  assert.equal(rows.reduce((n, r) => n + r.me.n, 0), 3);
  notKept(p, ['delicious', 'Walking tour', 'this song']);
});

test('a blog feed read again, shorter, lands on the same rows', async () => {
  const p = await setup();
  await consentOn(p, { blog: true });
  const rss = fixture('blog-rss.xml');
  await p.R.importFiles([fileOf('feed.xml', rss)], { ask: true });
  const before = plain(p.sealed.get('mind'));
  const shorter = rss.replace(/<item>[\s\S]*?<\/item>\n/, '');
  await p.R.importFiles([fileOf('feed2.xml', shorter)], { ask: true });
  assert.deepEqual(plain(p.sealed.get('mind')), before);
  assert.ok(before.length > 0 && before.every((r) => r.src === 'blog'));
  notKept(p, ['First post', 'dinner', 'friend']);
});

test('TikTok: comments and chats under the account name are mine, nothing asked', async () => {
  const p = await setup();
  await consentOn(p, { tiktok: true });
  const out = await p.R.importFiles([fileOf('user_data.json', fixture('tiktok-user_data.json'))], { ask: true });
  assert.equal(out[0].ok, true);
  assert.equal(p.opened.length, 0);
  const rows = p.sealed.get('mind');
  assert.equal(new Set(rows.map((r) => r.conv)).size, 2, 'the comments and the one chat');
  assert.ok(rows.some((r) => r.solo === true) && rows.some((r) => !r.solo), 'comments are solo, the chat is not');
  assert.equal(rows.reduce((n, r) => n + r.me.n, 0), 3);
  notKept(p, ['casey.rivers', 'sam_hill', 'So cute', 'this video']);
});

test('a WhatsApp ZIP with media reads the chat inside', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const z = makeZip([{ name: '_chat.txt', data: FIX, deflate: true }, { name: '00000012-PHOTO-2026-12-01.jpg', data: Buffer.alloc(3000, 2) }]);
  const log = [];
  const done = p.R.importFiles([spyFile('WhatsApp Chat - Study group.zip', z.bytes, log)], { ask: true });
  await until(() => p.opened.length > 0);
  await pickMe(p.last(), ME);
  const out = await done;
  assert.equal(out[0].ok, true);
  assert.ok(p.sealed.get('mind').length > 0 && p.sealed.get('mind').every((r) => r.src === 'whatsapp' && r.meSet));
  assert.ok(!touches(log, z, 1), 'the photo is not read');
});

test('a ZIP that cannot be opened, or an entry too big, is said plainly', async () => {
  const p = await setup();
  await consentOn(p, { instagram: true });
  const out = await p.R.importFiles([fileOf('instagram-x.zip', 'this is not a zip file')], { ask: true });
  assert.equal(out[0].why, 'zip');
  assert.equal(p.toasts[p.toasts.length - 1], 'We can\'t open this ZIP. Please export it again as JSON, without media.');
  const z = makeZip([{ name: 'messages/inbox/a_1/message_1.json', data: '{}', declared: 70 << 20 }]);
  const out2 = await p.R.importFiles([spyFile('instagram-y.zip', z.bytes, [])], { ask: true });
  assert.equal(out2[0].why, 'big');
  assert.ok(p.toasts[p.toasts.length - 1].includes('Some very large entries were skipped'));
});

test('a ZIP of a service that is off is not opened', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const z = makeZip([{ name: 'user_data_tiktok.json', data: fixture('tiktok-user_data.json'), deflate: true }]);
  const log = [];
  const out = await p.R.importFiles([spyFile('TikTok_Data.zip', z.bytes, log)], { ask: true });
  assert.equal(out[0].why, 'off');
  assert.ok(!touches(log, z, 0), 'the entry is not read');
  assert.deepEqual(p.sealed.get('mind'), []);
});

const metaZip = (a, b) => makeZip([{ name: 'messages/inbox/a_1/message_1.json', data: a, deflate: true }, { name: 'messages/inbox/b_2/message_1.json', data: b, deflate: true }]);

test('"Not now" on a ZIP of many threads asks once; the rest wait too', async () => {
  const p = await setup();
  await consentOn(p, { instagram: true });
  const z = metaZip(thread(OTHER), thread('Renée Park'));
  const done = p.R.importFiles([spyFile('instagram-a.zip', z.bytes, [])], { ask: true });
  await until(() => p.opened.length > 0);
  await press(p.last(), 'me-later');
  const out = await done;
  assert.equal(p.opened.length, 1, 'no second window');
  assert.equal(out[0].why, 'noMe');
  assert.equal(p.R.pending(), 1);
  assert.deepEqual(p.sealed.get('mind'), []);
});

test('some threads read and one waiting is said so', async () => {
  const p = await setup();
  await consentOn(p, { instagram: true });
  const z = metaZip(thread(OTHER), thread('Jamie Fox', 'Robin Ray'));
  const done = p.R.importFiles([spyFile('instagram-b.zip', z.bytes, [])], { ask: true });
  await until(() => p.opened.length > 0);
  await pickMe(p.last(), ME);
  await until(() => p.opened.length > 1);
  await press(p.last(), 'me-later');
  const out = await done;
  assert.equal(out[0].why, 'noMe');
  assert.ok(p.sealed.get('mind').length > 0, 'the first thread is kept');
  assert.equal(p.toasts[p.toasts.length - 1], 'Some chats were read. Others are waiting for you to pick your name');
});

test('a file read from a folder is not read again even when it turns out to be another service', async () => {
  const log = [], parent = dirFake('Documents', log);
  const p = await setup({ picker: () => Promise.resolve(parent) });
  await consentOn(p, { facebook: true, instagram: true });
  await p.R.folder.link();
  await p.R.folder.write('facebook', 'threads_and_replies.json', fileOf('threads_and_replies.json', fixture('threads.json')));
  await p.R.refresh({ ask: true });
  assert.ok(p.sealed.get('mind').length > 0);
  assert.ok(p.sealed.get('mind').every((r) => r.src === 'instagram' && r.solo === true), 'Threads posts are solo rows');
  assert.ok(p.ls('ror-mind-seen').every((k) => k.indexOf('facebook|') === 0), 'kept under the folder it came from');
  assert.equal((await p.R.folder.scan()).length, 0, 'not offered again');
});

/* a WhatsApp export of a group chat: each day Casey asks, I answer; from day `joinFrom` on Jordan speaks too */
function waGroup(days, joinFrom) {
  const lines = ['11/1/26, 9:00 AM - Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them.'];
  for (let d = 1; d <= days; d++) {
    lines.push('11/' + d + '/26, 3:0' + (d % 10) + ' PM - ' + OTHER + ': What are you up to today?');
    lines.push('11/' + d + '/26, 3:1' + (d % 10) + ' PM - ' + ME + ': Studying');
    if (joinFrom && d >= joinFrom) lines.push('11/' + d + '/26, 4:00 PM - Jordan Lee: Me too');
  }
  return lines.join('\n') + '\n';
}
test('a group chat exported again after a new member spoke is kept under the same conversation', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true });
  const done = p.R.importFiles([fileOf('WhatsApp Chat with Study group.txt', waGroup(10))], { ask: true });
  await tick(); await pickMe(p.last(), ME); await done;
  const before = p.sealed.get('mind');
  assert.equal(before.length, 10);
  await p.R.importFiles([fileOf('WhatsApp Chat with Study group (1).txt', waGroup(14, 12))], { ask: true });
  const rows = p.sealed.get('mind');
  assert.equal(rows.length, 14, 'no day twice');
  assert.deepEqual(Array.from(new Set(rows.map((r) => r.conv))), [before[0].conv]);
  assert.equal(rows.reduce((s, r) => s + r.me.n, 0), 14);
});

/* ---------------------------------------------------------------- words and wiring */
const mindFiles = () => fs.readdirSync(path.join(SITE, 'assets')).filter((f) => /^ror-mind.*\.js$/.test(f));
/* every paragraph, list item and table row of the privacy page that is about social media records */
const privacySns = () => (read('privacy.html').match(/<(li|p|tr)[\s>][\s\S]*?<\/\1>/g) || []).filter((b) => /social media/i.test(b)).join('\n');
const riskSns = () => read('assets/ror-risk.js').split('\n').filter((l) => /sns[A-Z]|snsChg|snsOwn/.test(l)).join('\n');
const readSns = () => read('assets/ror-read.js').split('\n').filter((l) => /id: 'sns'/.test(l)).join('\n');

test('no banned words in the mind files and the new privacy text', () => {
  assert.ok(mindFiles().includes('ror-mind-ui.js') && mindFiles().includes('ror-mind-parse2.js') && mindFiles().includes('ror-mind-sync.js'));
  const p = privacySns();
  assert.ok(p.split('\n').length >= 6, 'privacy text about social media records');
  mindFiles().map((f) => [f, read('assets/' + f)]).concat([['privacy.html (social media)', p], ['ror-risk.js (SNS)', riskSns()], ['ror-read.js (sns)', readSns()]]).forEach(([f, s]) => {
    assert.ok(s.length > 0, f);
    BANNED.forEach((w) => assert.ok(!s.toLowerCase().includes(w), f + ' has ' + w));
    assert.ok(!/[가-힣]/.test(s.replace(/\/\*[\s\S]*?\*\//g, '')), f + ' has Korean outside comments');
  });
});

test('the mind files put no markup on the page and fetch nothing', () => {
  mindFiles().forEach((f) => {
    const s = read('assets/' + f);
    ['innerHTML', 'insertAdjacentHTML', 'outerHTML', 'document.write', 'fetch(', 'eval(', 'new Function', 'XMLHttpRequest', 'sendBeacon', 'WebSocket', 'importScripts'].forEach((w) => assert.ok(!s.includes(w), f + ' has ' + w));
  });
});

test('the page loads the mind scripts and the ZIP reader in order, right after ror-files.js', () => {
  const load = (read('index.html').match(/data-load="([^"]*)"/) || [])[1].split('|').map((s) => s.replace(/\?.*$/, '').replace('/assets/', ''));
  const at = load.indexOf('ror-files.js');
  assert.ok(at > -1);
  assert.deepEqual(load.slice(at, at + 10), ['ror-files.js', 'ror-mind-words.js', 'ror-mind-parse.js', 'ror-mind-parse2.js', 'ror-mind.js', 'ror-zip.js', 'ror-mind-remind.js', 'ror-mind-week.js', 'ror-mind-cap.js', 'ror-mind-ui.js']);
  assert.ok(load.indexOf('ror-ocr.js') > -1 && load.indexOf('ror-ocr.js') < load.indexOf('ror-mind-cap.js'), 'the picture reader is there for the screenshots');
  assert.ok(load.indexOf('ror-mind-ui.js') < load.indexOf('ror-risk.js'), 'the card is there before the area window asks for it');
  assert.ok(!fs.existsSync(path.join(SITE, 'ko', 'index.html')), 'staywith.tech has one page');
});

test('the area window names the six SNS steps and says they come from my own record', () => {
  const risk = read('assets/ror-risk.js');
  [['snsUse', 'Daily social media use'], ['snsNight', 'Late-night use'], ['snsHarsh', 'Harsh words'], ['snsBurden', 'Strain signals'], ['snsCare', 'Attention to others'], ['snsWidth', 'Circle of contacts']]
    .forEach(([k, w]) => assert.match(risk, new RegExp(k + ":function\\(x\\)\\{return '" + w)));
  assert.ok(risk.toLowerCase().includes(OWN.toLowerCase()));
  assert.match(risk, /k==='M8'[^;]*RORMind\.card\(body\)/);
});

test('the records page sends social media exports to the mind area, and the page can recompute', () => {
  assert.match(readSns(), /My social media in the Mind & relationships area/);
  assert.match(readSns(), /only daily (?:counts|numbers) are kept/);
  const onboard = read('assets/ror-onboard.js');
  assert.match(onboard, /recompute:recompute/);
  assert.match(onboard, /function recompute\(\)\{if\(!state\.s1\)return null;state\.r2=state\.s2\?E\.stage2\(state\.s1,state\.s2\)/, 'stage 2 is worked out on the device');
  assert.match(onboard, /state\.serverCompute&&!\(state\.s2&&state\.s2\.sns\)/, 'with SNS numbers stage 2 is never sent to /api/compute');
  assert.match(onboard, /'ror-mind-consent','ror-mind-salt','ror-mind-seen'/, 'delete-all removes the mind keys');
});

test('the privacy policy names the social media files, keeps them on the device and dates the change', () => {
  const pv = read('privacy.html');
  assert.match(pv, /<p class="eff">Social media records for the mind &amp; relationships area \(sections 2, 3, 4, 5 and 9\) were added on December 21, 2026[^<]*<\/p>/);
  const sec2 = pv.slice(pv.indexOf('<h2>2. What stays on your device</h2>'), pv.indexOf('<h2>3. What we collect</h2>'));
  const li = (sec2.match(/<li>Social media records for the mind &amp; relationships area[\s\S]*?<\/li>/) || [''])[0];
  assert.ok(li, 'listed among what stays on the device');
  ['only daily counts are kept', 'We never keep the text of a message, anyone’s name, or what other people wrote', 'deleted after 186 days',
    'The changes in the six measures that your index uses', 'are kept with your Stage 2 answers', 'not from a public statistic']
    .forEach((w) => assert.ok(li.includes(w), w));
  assert.ok(!/kakao/i.test(li), 'no source that is not offered here');
  assert.match(li, /screenshots? of your phone’s weekly/, 'the weekly screen-time screenshot is named');
  assert.match(li, /picture is read only on this device and is never sent or stored/);
  const sec4 = pv.slice(pv.indexOf('<h2>4.'), pv.indexOf('<h2>5.'));
  assert.match(sec4, /Mind &amp; relationships from social media/);
  const sec9 = pv.slice(pv.indexOf('<h2>9.'), pv.indexOf('<h2>10.'));
  assert.match(sec9, /device-sync slots for social media counts/, 'delete everything names the slots');
});

/* the privacy line and the vault list name every source the page reads (rorlabs.ai 645e193, for the U.S. sources) */
const snsLi = () => {
  const pv = read('privacy.html');
  const sec2 = pv.slice(pv.indexOf('<h2>2. What stays on your device</h2>'), pv.indexOf('<h2>3. What we collect</h2>'));
  return (sec2.match(/<li>Social media records for the mind &amp; relationships area[\s\S]*?<\/li>/) || [''])[0];
};
const SOURCE_WORDS = ['WhatsApp', 'Instagram', 'Threads', 'Facebook', 'Snapchat', 'X', 'YouTube', 'TikTok', 'blog', 'weekly'];
test('the privacy policy says the overall index sent to the server includes the social media share, and offers use the value without it', () => {
  const li = snsLi();
  assert.match(li, /overall index sent to our server does include their share/);
  assert.match(li, /Business offer conditions use the overall index and the mind &amp; relationships value without them/);
});
test('the privacy policy and the vault list name every source the page reads, and that my own posts and comments are read too', async () => {
  const li = snsLi(), how = (readSns().match(/how: '([^']*)'/) || [])[1] || '';
  SOURCE_WORDS.forEach((w) => {
    assert.ok(new RegExp('\\b' + w + '\\b').test(li), 'privacy names ' + w);
    assert.ok(new RegExp('\\b' + w + '\\b').test(how), 'vault list names ' + w);
  });
  assert.match(li, /posts and comments you wrote/);
  assert.match(how, /your own posts and comments are read too/);
  const p = await setup(); p.R.consent();
  assert.equal(boxes(p.last()).length, SOURCE_WORDS.length - 1, 'one switch per source named (Instagram and Threads share one)');
});

/* ---------------------------------------------------------------- reminders */
const DAY_MS = 86400000;
const band = (p) => all(p.doc.body).find((x) => x.className === 'mc-band');
const startup = async (o) => { const p = await setup(o); p.score(); await tick(); return p; };

test('a source never read shows the banner on a visit, Not now hides it for the rest of the day', async () => {
  const p = await setup({ ls: { 'ror-mind-consent': { sources: { whatsapp: true, youtube: true }, at: 1 } } });
  p.score(); await tick();
  const b = band(p);
  assert.ok(b, 'banner');
  assert.ok(text(b).includes('Time to add new social media records: WhatsApp, YouTube'), text(b));
  assert.ok(byAct(b, 'band-now') && byAct(b, 'band-later'));
  byAct(b, 'band-later').onclick();
  assert.equal(band(p), undefined);
  p.score(); await tick();
  assert.equal(band(p), undefined, 'not again today');
  p.ls('ror-mind-band', '2000-01-01'); p.score(); await tick();
  assert.ok(band(p), 'a later day shows it again');
});

test('no banner while the source was read within its cadence, without consent, or with the vault locked', async () => {
  const fresh = { 'ror-mind-consent': { sources: { whatsapp: true }, at: 1 }, 'ror-mind-last': { whatsapp: Date.now() - 29 * DAY_MS } };
  assert.equal(band(await startup({ ls: fresh })), undefined);
  assert.equal(band(await startup({})), undefined);
  const stale = { 'ror-mind-consent': { sources: { whatsapp: true }, at: 1 }, 'ror-mind-last': { whatsapp: Date.now() - 31 * DAY_MS } };
  assert.ok(band(await startup({ ls: stale })));
  assert.equal(band(await startup({ ls: stale, noVault: true })), undefined, 'no banner when the vault is not open');
});

test('Add now opens the folder screen', async () => {
  const p = await startup({ ls: { 'ror-mind-consent': { sources: { snapchat: true }, at: 1 } } });
  const n = p.opened.length;
  assert.ok(text(band(p)).includes('Snapchat'));
  byAct(band(p), 'band-now').onclick(); await tick(); await tick();
  assert.equal(p.opened.length, n + 1);
  assert.ok(text(p.last()).includes('rorlabs/sns'));
});

test('reading a file records the time for its source, and turning the source off forgets it', async () => {
  const p = await setup();
  await consentOn(p, { whatsapp: true, instagram: true });
  const done = p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  await tick(); await pickMe(p.last(), ME); await done;
  const last = p.ls('ror-mind-last');
  assert.ok(Math.abs(last.whatsapp - Date.now()) < 60000);
  assert.equal(last.instagram, undefined);
  await consentOn(p, { instagram: true });
  assert.equal(p.ls('ror-mind-last').whatsapp, undefined);
  await consentOn(p, {});
  assert.equal(p.ls('ror-mind-last'), null);
  assert.equal(p.ls('ror-mind-takeout'), null);
});

test('the folder screen gives the calendar file and the Takeout guide, built with textContent', async () => {
  const p = await setup({ ls: { 'ror-mind-consent': { sources: { whatsapp: true, youtube: true }, at: 1 } } });
  await p.R.consent(); await press(p.last(), 'mind-agree'); await tick(); await tick();
  const m = p.last(), t = text(m);
  assert.ok(t.includes('select YouTube only') && t.includes('every 2 months') && t.includes('Add to Drive') && t.includes('rorlabs/sns/youtube'), t);
  const link = byAct(m, 'takeout-open');
  assert.equal(link.href, 'https://takeout.google.com/');
  assert.equal(link.target, '_blank');
  assert.equal(link.rel, 'noopener');
  await press(m, 'mind-ics');
  assert.equal(p.blobs.length, 1);
  const ics = p.blobs[0].parts[0];
  assert.ok(ics.includes('BEGIN:VCALENDAR') && ics.includes('INTERVAL=60') && ics.includes('INTERVAL=30') && ics.includes('\r\n'));
  assert.ok(ics.includes('https://staywith.tech/') && !ics.includes('rorlabs.ai'), 'the reminders point home');
  assert.equal(p.blobs[0].type, 'text/calendar;charset=utf-8');
  const a = all(p.doc.body).find((x) => x.getAttribute('data-act') === 'ics-file');
  assert.equal(a, undefined, 'the download link is taken away again');
  assert.ok(p.toasts.includes('Calendar file downloaded'));
});

test('the calendar file is named for staywith.tech', () => {
  assert.match(read('assets/ror-mind-ui.js'), /ICS_NAME='staywith-social-media-reminders\.ics'/);
});

test('I scheduled it records when the Takeout schedule was set; its renewal shows on day 351', async () => {
  const p = await setup({ ls: { 'ror-mind-consent': { sources: { youtube: true }, at: 1 } } });
  await p.R.consent(); await press(p.last(), 'mind-agree'); await tick(); await tick();
  await press(p.last(), 'takeout-done');
  assert.ok(Math.abs(p.ls('ror-mind-takeout') - Date.now()) < 60000);
  assert.ok(text(p.last()).includes('Scheduled on '));
  const R = p.R;
  assert.deepEqual(plain(R.due({ youtube: Date.now() }, { sources: { youtube: true } }, Date.now() + 351 * DAY_MS, { takeout: p.ls('ror-mind-takeout') }))
    .filter((x) => x.renew).map((x) => x.src), ['youtube']);
});

test('an app that schedules notices gets the plan after consent and imports, the weekly screenshot included', async () => {
  const p = await setup({ remind: true });
  await consentOn(p, { whatsapp: true, screentime: true });
  const plan = p.reminded[p.reminded.length - 1];
  assert.deepEqual(plan.map((x) => [x.src, x.every, x.last]), [['whatsapp', 30, null], ['screentime', 7, null]]);
  const d = p.R.importFiles([fileOf(CHAT, FIX)], { ask: true });
  await tick(); await pickMe(p.last(), ME); await d;
  const after = p.reminded[p.reminded.length - 1];
  assert.equal(after.length, 2);
  assert.ok(Math.abs(after[0].last - Date.now()) < 60000, 'the time of the import');
  const q = await setup({ remind: true, usage: true });
  await consentOn(q, { whatsapp: true, screentime: true });
  assert.deepEqual(q.reminded[q.reminded.length - 1].map((x) => x.src), ['whatsapp'], 'not where the app collects screen time');
});

test('opening the page tells the app its reminders once, even with the vault locked and no folder', async () => {
  const on = { 'ror-mind-consent': { sources: { whatsapp: true, youtube: true }, at: 1 }, 'ror-mind-last': { whatsapp: Date.now() - 3 * DAY_MS } };
  const p = await setup({ remind: true, noVault: true, ls: on });
  await tick(); await tick();
  assert.equal(p.reminded.length, 1, 'once on load');
  assert.deepEqual(p.reminded[0].map((x) => x.src), ['whatsapp', 'youtube']);
  assert.equal(p.reminded[0][0].last, on['ror-mind-last'].whatsapp);
  const q = await setup({ remind: true });
  await tick(); await tick();
  assert.equal(q.reminded.length, 0, 'nothing on: nothing to tell');
});

test('RORMind.due and RORMind.ics are the pure rules from ror-mind-remind.js', async () => {
  const p = await setup();
  assert.equal(typeof p.R.due, 'function');
  assert.ok(p.R.ics({ sources: { whatsapp: true } }, Date.now()).includes('INTERVAL=30'));
});

test('a ZIP that holds two sources records the import time for both', async () => {
  const p = await setup();
  await consentOn(p, { instagram: true, tiktok: true, youtube: true });
  const z = makeZip([{ name: 'your_instagram_activity/messages/inbox/casey_1/message_1.json', data: thread(OTHER), deflate: true },
    { name: 'user_data_tiktok.json', data: fixture('tiktok-user_data.json'), deflate: true }]);
  const done = p.R.importFiles([spyFile('export-all.zip', z.bytes, [])], { ask: true });
  await until(() => p.opened.length > 0);
  await pickMe(p.last(), ME);
  await done;
  const last = p.ls('ror-mind-last');
  assert.ok(last.instagram && last.tiktok, JSON.stringify(last));
  assert.equal(last.youtube, undefined, 'a source that was not in the file is still due');
});

test('a ZIP read only in part still records the sources that were read', async () => {
  const p = await setup();
  await consentOn(p, { instagram: true, facebook: true });
  const first = p.R.importFiles([spyFile('instagram-a.zip', makeZip([{ name: 'your_instagram_activity/messages/inbox/casey_1/message_1.json', data: thread(OTHER), deflate: true }]).bytes, [])], { ask: true });
  await until(() => p.opened.length > 0);
  await pickMe(p.last(), ME); await first;
  p.ls('ror-mind-last', null);
  const z = makeZip([{ name: 'your_instagram_activity/messages/inbox/casey_1/message_1.json', data: thread(OTHER), deflate: true },
    { name: 'your_facebook_activity/messages/inbox/jamie_2/message_1.json', data: thread('Jamie Fox', 'Robin Ray'), deflate: true }]);
  const out = await p.R.importFiles([spyFile('export-both.zip', z.bytes, [])], { ask: false });
  assert.equal(out[0].ok, false, 'one group still waits for me: ' + out[0].why);
  assert.equal(out[0].why, 'noMe');
  const last = p.ls('ror-mind-last') || {};
  assert.ok(last.instagram, 'the source that was read is recorded: ' + JSON.stringify(last));
  assert.equal(last.facebook, undefined, 'the one that was not read is not');
});

test('the calendar button is not offered on a folder screen with nothing consented', async () => {
  const on = await setup({ ls: { 'ror-mind-consent': { sources: { whatsapp: true }, at: 1 } } });
  on.U.folderScreen();
  assert.ok(byAct(on.last(), 'mind-ics'), 'offered with a source on');
  const p = await setup();
  assert.equal(p.ls('ror-mind-consent'), null);
  const n = p.opened.length;
  p.U.folderScreen();
  assert.equal(p.opened.length, n + 1, 'the folder screen did open');
  assert.ok(byAct(p.last(), 'mind-upload'), 'it is the folder screen');
  assert.equal(byAct(p.last(), 'mind-ics'), undefined, 'and has no calendar button');
});

test('deleting all my data removes every ror-mind-* key the mind files write', () => {
  const onboard = read('assets/ror-onboard.js');
  const wipe = (onboard.match(/\['ror-vault'[^\]]*\]/) || [''])[0];
  const keys = {};
  ['ror-mind-ui.js', 'ror-mind-remind.js', 'ror-mind-sync.js'].forEach((f) => (read('assets/' + f).match(/'ror-mind-[a-z0-9-]+'/g) || []).forEach((k) => { keys[k] = 1; }));
  assert.ok(Object.keys(keys).length >= 8, Object.keys(keys).join());
  Object.keys(keys).forEach((k) => assert.ok(wipe.includes(k), k + ' is not wiped'));
  const names = read('assets/ror-sealed.js');
  ['mind', 'mind-me', 'mind-friends', 'mind-sync', 'mind-others'].forEach((n) => assert.ok(names.includes("'" + n + "'"), 'the sealed store knows ' + n));
});

/* ---------------------------------------------------------------- the phone's weekly report, from a screenshot */
const CAP = 'Daily Average\n4h 32m\n↑ 12% from last week\nInstagram 5h 15m\nYouTube 7h';
const png = (name) => fileOf(name || 'IMG_0001.PNG', 'not really a picture', 5);
const field = (m, act) => { const n = byAct(m, act); assert.ok(n, 'no field ' + act); return n; };
const useRowsOf = (p) => (p.sealed.get('mind') || []).filter((r) => r.src === 'screentime');

test('a screenshot of the weekly report is read on the device, checked by the person, then kept as a week of days', async () => {
  const p = await setup({ ocr: () => Promise.resolve(CAP) });
  await consentOn(p, { screentime: true });
  const done = p.R.importFiles([png()], { ask: true });
  await tick();
  const m = p.last(), t = text(m);
  assert.ok(t.includes('4h 32m') && t.includes('12% more than the week before'), 'shows what the phone said');
  assert.ok(t.includes('on this device only'), 'says where it is read');
  assert.equal(field(m, 'week-h:instagram').value, '5'); assert.equal(field(m, 'week-m:instagram').value, '15');
  assert.equal(field(m, 'week-h:youtube').value, '7'); assert.equal(field(m, 'week-h:tiktok').value, '');
  assert.equal(field(m, 'week-h:x').getAttribute('aria-label'), 'X (Twitter) hours');
  assert.equal(useRowsOf(p).length, 0, 'nothing is kept before Save');
  field(m, 'week-h:youtube').value = '1'; field(m, 'week-m:youtube').value = '45';
  press(m, 'week-save');
  const out = await done;
  assert.equal(out[0].ok, true);
  const rows = useRowsOf(p);
  assert.equal(rows.length, 14);
  assert.deepEqual(plain([...new Set(rows.map((r) => r.dev + ' ' + r.min))]), ['week:instagram 45', 'week:youtube 15']);
  assert.ok(rows.every((r) => r.night === 0 && r.at > 0));
  assert.ok(p.ls('ror-mind-last').screentime > 0, 'the weekly reminder starts over');
  const w = p.win.RORMindWeek.weeks(Date.now(), null)[0];
  assert.equal(rows[0].day, w.from, 'last week, Sunday first');
  assert.equal(new Date(+w.from.slice(0, 4), +w.from.slice(5, 7) - 1, +w.from.slice(8, 10)).getDay(), 0);
});

test('the picture is read once, in English, and a doubtful time is marked', async () => {
  const langs = [];
  const p = await setup({ ocr: (b, l) => { langs.push(l === undefined ? null : l); return Promise.resolve('Instagram 5h 12m\nYouTube 1h 3 2m'); } });
  await consentOn(p, { screentime: true });
  const done = p.R.importFiles([png()], { ask: true });
  await tick();
  assert.deepEqual(langs, [null], 'one reading, in the reader\'s own language');
  assert.equal(field(p.last(), 'week-h:youtube').value, '1'); assert.equal(field(p.last(), 'week-m:youtube').value, '32');
  assert.equal(text(p.last()).split('Please double-check').length - 1, 1, 'YouTube only');
  press(p.last(), 'week-later'); await done;
  assert.equal(useRowsOf(p).length, 0);
});

test('the same week put in again replaces the old numbers, even with smaller ones, once asked', async () => {
  const p = await setup({ ocr: () => Promise.resolve('Instagram 7h') });
  await consentOn(p, { screentime: true });
  for (const h of ['7', '3']) {
    const done = p.R.importFiles([png()], { ask: true });
    await tick();
    field(p.last(), 'week-h:instagram').value = h; field(p.last(), 'week-m:instagram').value = '30';
    field(p.last(), 'week-which').value = '0';
    press(p.last(), 'week-save');
    if (h === '3') { assert.equal(useRowsOf(p)[0].min, 64.3, 'asks before replacing'); assert.ok(text(p.last()).includes('tap Save again')); press(p.last(), 'week-save'); }
    await done;
  }
  assert.equal(useRowsOf(p).length, 7);
  assert.equal(useRowsOf(p)[0].min, 30);
});

test('a screenshot of one day is pointed out, and kept only when Save is tapped again', async () => {
  const p = await setup({ ocr: () => Promise.resolve('Today\nInstagram 45m') });
  await consentOn(p, { screentime: true });
  const done = p.R.importFiles([png()], { ask: true });
  await tick();
  assert.ok(text(p.last()).includes('looks like one day'), 'said before Save');
  press(p.last(), 'week-save');
  assert.equal(useRowsOf(p).length, 0, 'not on the first tap');
  press(p.last(), 'week-save');
  await done;
  assert.equal(useRowsOf(p).length, 7);
});

test('a picture that cannot be read still opens the form; a form with nothing or too much is not kept', async () => {
  const p = await setup({ ocr: () => Promise.reject(new Error('ocr-load')) });
  await consentOn(p, { screentime: true });
  const done = p.R.importFiles([png('a.jpg')], { ask: true });
  await tick();
  const m = p.last();
  assert.ok(text(m).includes('couldn\'t read any app times'));
  press(m, 'week-save');
  assert.ok(text(m).includes('at least one app'));
  field(m, 'week-h:instagram').value = '200';
  press(m, 'week-save');
  assert.ok(text(m).includes('24 hours'));
  field(m, 'week-h:instagram').value = '2.5';
  press(m, 'week-save');
  assert.ok(text(m).includes('whole numbers'));
  assert.equal(useRowsOf(p).length, 0);
  press(m, 'week-skip');
  assert.equal((await done)[0].why, 'skip');
  assert.equal(p.R.pending(), 0, 'a picture not wanted does not wait');
});

test('found while the page opens, a screenshot waits for the person: no reading, no window', async () => {
  let asked = 0;
  const p = await setup({ ocr: () => { asked++; return Promise.resolve(CAP); } });
  await consentOn(p, { screentime: true });
  const n = p.opened.length;
  await p.R.importFiles([png()], {});
  assert.equal(asked, 0); assert.equal(p.opened.length, n);
  const box = node('div'); p.R.card(box); await tick();
  assert.ok(text(box).includes('1 screen time screenshot is waiting for you to check'));
  assert.ok(!text(box).includes('pick your name'), 'a screenshot is not a chat waiting for a name');
  const go = press(box, 'week-pick'); await tick();
  assert.equal(asked, 1, 'one picture, read once');
  press(p.last(), 'week-save'); await go;
  assert.equal(useRowsOf(p).length, 14);
  assert.ok(!text(box).includes('screenshot is waiting'));
});

test('a screenshot is left alone when screen time is off, and a picture in another folder is not a screenshot', async () => {
  let asked = 0;
  const p = await setup({ ocr: () => { asked++; return Promise.resolve(CAP); } });
  await consentOn(p, { whatsapp: true });
  assert.equal((await p.R.importFiles([png()], { ask: true }))[0].why, 'off');
  await consentOn(p, { whatsapp: true, screentime: true });
  const d = { src: 'whatsapp', name: 'photo.png', size: 5, mtime: 1, get: () => Promise.resolve(png('photo.png')) };
  assert.equal((await p.R.importFiles([d], { ask: true }))[0].ok, false);
  assert.equal(asked, 0);
});

test('closing the window with × is the same as Not now: the screenshot waits and the next file is read', async () => {
  const p = await setup({ ocr: () => Promise.resolve(CAP) });
  await consentOn(p, { screentime: true });
  const done = p.R.importFiles([png('a.png'), png('b.png')], { ask: true });
  await tick(); p.close(); await tick();
  press(p.last(), 'week-save');
  assert.deepEqual(plain((await done).map((r) => r.why)), ['week', '']);
  assert.equal(p.R.pending(), 1);
});

test('three weeks put in at once each find their own week; a second screen of the same week adds its apps', async () => {
  const texts = ['Instagram 7h', 'Instagram 14h', 'Instagram 21h', 'TikTok 7h'];
  let i = 0;
  const p = await setup({ ocr: () => Promise.resolve(texts[i++]) });
  await consentOn(p, { screentime: true });
  const done = p.R.importFiles([png('1.png'), png('2.png'), png('3.png'), png('4.png')], { ask: true });
  for (let k = 0; k < 4; k++) { await tick(); assert.ok(text(p.last()).includes((k + 1) + ' of 4 · ' + (k + 1) + '.png'));
    press(p.last(), 'week-save');
    if (k === 1 || k === 2) { assert.ok(text(p.last()).includes('we picked the week before'), 'says it took an earlier week, and asks once'); press(p.last(), 'week-save'); }
  }
  await done;
  const sum = {}; useRowsOf(p).forEach((r) => { const k = r.dev + ' ' + r.min; sum[k] = (sum[k] || 0) + 1; });
  assert.deepEqual(sum, { 'week:instagram 60': 7, 'week:instagram 120': 7, 'week:instagram 180': 7, 'week:tiktok 60': 7 });
  assert.equal(new Set(useRowsOf(p).map((r) => r.day)).size, 21);
});

test('turned off or closed while the picture is being read: nothing opens, nothing is kept', async () => {
  let go; const slow = () => new Promise((r) => { go = () => r(CAP); });
  const p = await setup({ ocr: slow });
  await consentOn(p, { screentime: true });
  let done = p.R.importFiles([png()], { ask: true });
  await tick(); assert.ok(text(p.last()).includes('Reading your screenshot'));
  await consentOn(p, { whatsapp: true });
  const n = p.opened.length;
  go(); await tick(); go();
  assert.equal((await done)[0].why, 'off'); assert.equal(p.opened.length, n); assert.equal(useRowsOf(p).length, 0);
  await consentOn(p, { screentime: true });
  done = p.R.importFiles([png()], { ask: true });
  await tick(); p.close(); go(); await tick(); go();
  assert.equal((await done)[0].why, 'week');
});

test('closing the reading window ends the batch at once: nothing opens over what comes next', async () => {
  const p = await setup({ ocr: () => new Promise(() => {}) });   /* a reader that never comes back */
  await consentOn(p, { screentime: true });
  const done = p.R.importFiles([png('1.png'), png('2.png')], { ask: true });
  await tick(); const n = p.opened.length;
  p.close();
  assert.deepEqual(plain((await done).map((r) => r.why)), ['week', 'week']);
  assert.equal(p.opened.length, n); assert.equal(p.R.pending(), 2);
  const box = node('div'); p.R.card(box); await tick();
  const b = byAct(box, 'week-pick'); b.onclick(); await tick();
  assert.equal(p.opened.length, n + 1, 'can be started again');
  p.close(); await tick();
  await consentOn(p, { whatsapp: true }); await tick();
  assert.ok(!text(box).includes('screenshots are waiting'), 'not offered while screen time is off');
});

test('a week kept on another device is seen before it is replaced', async () => {
  const p = await setup({ ocr: () => Promise.resolve('Instagram 14h') });
  const wk = p.win.RORMindWeek.weeks(Date.now(), null)[0], other = p.win.RORMindWeek.rows(wk, 'week', { instagram: 420 }, 5);
  p.win.RORMindSync = { merged: (rows) => Promise.resolve(rows.concat(other)), push() {}, pull() {}, note() {}, row() {} };
  await consentOn(p, { screentime: true });
  const done = p.R.importFiles([png()], { ask: true }); await tick();
  assert.ok(text(p.last()).includes('already saved'));
  field(p.last(), 'week-which').value = '0'; field(p.last(), 'week-which').onchange();
  press(p.last(), 'week-save');
  assert.ok(text(p.last()).includes('tap Save again')); assert.equal(useRowsOf(p).length, 0);
  press(p.last(), 'week-save'); await done;
  assert.equal(useRowsOf(p)[0].min, 120);
});

test('a second tap while screenshots are read starts nothing, and a file from the app folder reaches the reader as a Blob', async () => {
  const got = [];
  const p = await setup({ ocr: (b) => { got.push(b); return Promise.resolve(CAP); } });
  await consentOn(p, { screentime: true });
  await p.R.importFiles([png()], {});
  const box = node('div'); p.R.card(box); await tick();
  const b = byAct(box, 'week-pick'), a1 = b.onclick(), a2 = b.onclick();
  assert.equal(a1, a2);
  await tick();
  assert.equal(got.length, 1, 'one picture, one reading');
  assert.ok(got.every((x) => x instanceof p.win.Blob));
  press(p.last(), 'week-save'); await a1;
});

test('the folder screen says how to take the weekly screenshot on iPhone and Android, but not where the app collects it', async () => {
  const p = await setup();
  await consentOn(p, { screentime: true });
  p.U.folderScreen();
  const t = text(p.last());
  assert.ok(t.includes('Settings > Screen Time > See All App & Website Activity, then tap Week'), t.slice(0, 400));
  assert.ok(t.includes('Settings > Digital Wellbeing & parental controls'));
  assert.ok(t.includes('screenshot') && t.includes('3 weeks'));
  const q = await setup({ usage: true });
  await consentOn(q, { screentime: true });
  q.U.folderScreen();
  assert.ok(!text(q.last()).includes('Screen Time'));
});

test('the file picker takes screenshots too', () => {
  assert.match(read('assets/ror-mind-ui.js'), /inp\.accept='[^']*\.png,\.jpg,\.jpeg,\.webp'/);
});
