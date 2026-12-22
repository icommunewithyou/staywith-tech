/* Run: node --test tools/us/mind-sync.test.js — mind & relationships from social media records, keeping the numbers
   in step across a person's devices (ror-mind-sync.js, spec 7-1): the key from the ID and passphrase, the locked blob,
   merging, and two devices of the staywith.tech page talking to the real server routes (api/sns-sync.js).
   Invented conversations only. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const vm = require('node:vm');
const { spawn } = require('node:child_process');
const { webcrypto } = require('node:crypto');
const Sealed = require('../../site/assets/ror-sealed.js');
const M = require('../../site/assets/ror-mind.js');
const S = require('../../site/assets/ror-mind-sync.js');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8').split('\r').join('');
const FIX = fs.readFileSync(path.join(__dirname, 'fixtures', 'mind', 'whatsapp-android.txt'), 'utf8');
const CHAT = 'WhatsApp Chat with Study group.txt', ME = 'Sam Hill';
const PASS = 'spring rain on a quiet afternoon walk', PASS2 = 'the passphrase of another device';
const MISMATCH = 'Your other devices use a different passphrase. Turn this on again with the same passphrase.';
const AGAIN = 'Reading this device\'s records again.';
const OFF_ELSEWHERE = 'Another device turned off keeping in step for all your devices, so it\'s off here too.';
const SRCS = ['whatsapp', 'instagram', 'facebook', 'snapchat', 'x', 'youtube', 'tiktok', 'blog'];
const SALT_A = 'c2FsdEFzYWx0QXNhbHRBcw==', SALT_B = 'c2FsdEJzYWx0QnNhbHRCcw==';
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 15));
const plain = (x) => JSON.parse(JSON.stringify(x));
const today = () => Date.now();
const dayAgo = (n) => { const d = new Date(); return M.dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n).getTime()); };

/* ---------------------------------------------------------------- the real server */
const PORT = 43000 + Math.floor(Math.random() * 900);
let child, dataDir, round = 0;
function call(method, pathname, body, ip) {
  const data = body === undefined ? null : JSON.stringify(body);
  const headers = { 'X-Forwarded-For': ip || '198.51.100.' + (10 + (round++ % 200)), Origin: 'https://staywith.tech' };
  if (data) headers['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { let parsed = null; try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { parsed = null; } resolve({ status: res.statusCode, data: parsed }); });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
/* the page's own client (ror-onboard.js api): a refusal (4xx) is answered with the server's words, anything else throws */
function api(p, body, method, refusals) {
  return call(method || 'POST', '/api' + p, body).then((r) => {
    if (r.status >= 200 && r.status < 300) return r.data;
    if (refusals && r.status >= 400 && r.status < 500 && r.data && typeof r.data.error === 'string') return r.data;
    throw new Error('http ' + r.status);
  });
}
let accounts = 0;
async function account() {
  const id = 'sync_' + (++accounts) + '_' + Math.floor(Math.random() * 1e6);
  const token = 'tok_' + require('node:crypto').randomBytes(8).toString('hex') + 'AbCdEfGhIjKlMnOpQr';   /* always 38 characters: the server takes a new token from 32 */
  const r = await call('POST', '/api/account/register', { id, token, terms: true }, '203.0.113.' + accounts);   /* one address per sign-up: the server allows 5 a day from one */
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { id, token };
}
test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mind-sync-'));
  child = spawn(process.execPath, [path.join(__dirname, '..', '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dataDir, PUSH_ADMIN_KEY: 'operator-key-for-tests' }), stdio: 'ignore' });
  for (let i = 0; i < 80; i++) {
    try { const r = await call('GET', '/api/health'); if (r.status === 200) return; } catch (e) { /* not listening yet */ }
    await tick(100);
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

/* ---------------------------------------------------------------- a small page per device */
function node(tag) {
  const n = { tag, className: '', children: [], attrs: {}, style: {}, hidden: false, value: '', type: '', checked: false, disabled: false,
    parentNode: null, own: '', listeners: {},
    appendChild(c) { if (c) { if (c.parentNode) c.parentNode.removeChild(c); c.parentNode = n; n.children.push(c); } return c; },
    insertBefore(c) { return n.appendChild(c); },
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
function blob(name, u8) {
  return { name, size: u8.length, lastModified: 1, type: '',
    slice(a, b) { return blob(name, u8.subarray(a, b === undefined ? u8.length : b)); },
    arrayBuffer() { return Promise.resolve(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length)); } };
}

async function device(acc, o) {
  o = o || {};
  const key = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const stored = {}, opened = [], toasts = [], refreshed = [];
  const ls = (k, v) => { if (v === undefined) return k in stored ? JSON.parse(stored[k]) : null; if (v === null) delete stored[k]; else stored[k] = JSON.stringify(v); };
  ls('ror-mind-consent', { sources: o.sources || { whatsapp: true, instagram: true }, at: 1 });
  if (o.salt !== null) ls('ror-mind-salt', o.salt || SALT_A);
  const state = { s1: { country: 'US', age: 40 }, s2: null, key, vault: { salt: 'V' + Math.random() }, locked: false };
  const sealed = Sealed.create({ ls, subtle: webcrypto.subtle, getKey: () => state.key, getVault: () => state.vault });
  if (o.rows) await sealed.set('mind', o.rows);
  const pass = o.pass || PASS;
  const I = { state, ls, sealed, T: {}, api, toast: (t) => toasts.push(t), close() {},
    open(build) { const m = node('div'); opened.push(m); build(m); return m; },
    recompute() { return null; } };
  const doc = { documentElement: { lang: o.lang || 'en' }, head: node('head'), body: node('body'), listeners: {},
    createElement: (t) => node(t), addEventListener(k, f) { (doc.listeners[k] = doc.listeners[k] || []).push(f); } };
  const win = { document: doc, RORLabs: { _: I, openSetup() {}, openUnlock() {} },
    RORAccount: { account: () => (o.noAccount ? null : { id: acc.id, token: acc.token, registered: true }), prove: (p) => (p === pass ? Promise.resolve(true) : Promise.reject(new Error('wrong'))) },
    crypto: { getRandomValues: (a) => webcrypto.getRandomValues(a), subtle: webcrypto.subtle },
    navigator: {}, TextDecoder, TextEncoder, Promise, JSON, Math, Date, Object, Array, String, Number, RegExp, Error, Uint8Array, ArrayBuffer,
    isFinite, isNaN, parseInt, parseFloat, setTimeout, clearTimeout, btoa, atob, console, DecompressionStream, escape };
  win.window = win; win.self = win;
  vm.createContext(win);
  ['ror-mind-words.js', 'ror-mind-parse.js', 'ror-mind-parse2.js', 'ror-mind.js', 'ror-zip.js', 'ror-mind-remind.js', 'ror-mind-ui.js', 'ror-mind-sync.js']
    .forEach((f) => vm.runInContext(read('assets/' + f), win, { filename: f }));
  const R = win.RORMind, Y = win.RORMindSync;
  const realRefresh = R.refresh;
  R.refresh = (x) => { refreshed.push(1); return realRefresh(x); };
  await tick();
  return { win, R, Y, ls, sealed, stored, opened, toasts, refreshed, state, last: () => opened[opened.length - 1] };
}

/* `days` days of one chat ending today: each day I write `mine` messages after the partner's. Made with `salt`. */
function chatRows(salt, o) {
  o = Object.assign({ days: 80, mine: 5, text: 'nice weather today', src: 'whatsapp', partner: 'Casey Rivers', fuller: null }, o);
  const now = new Date(), msgs = [];
  for (let d = o.days - 1; d >= 0; d--) {
    const n = d === o.fuller ? o.mine + 3 : o.mine;
    for (let i = 0; i < n; i++) {
      const t = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d, 10, i * 5).getTime();
      msgs.push({ t, who: o.partner, text: 'ok' }, { t: t + 60000, who: 'me', text: o.text });
    }
  }
  return M.toRows({ source: o.src, names: [o.partner, 'me'], messages: msgs }, 'me', salt);
}
const useRows = (dev, days, min) => Array.from({ length: days }, (_, i) => ({ src: 'screentime', dev, day: dayAgo(i), min, night: 1 }));
const slotsOf = async (acc, dev) => (await call('POST', '/api/account/sns-sync/pull', { id: acc.id, token: acc.token, dev: dev || 'Zzzzzzzzzzzzzzzz' })).data.slots;
const talk = (rows) => rows.filter((r) => r.src !== 'screentime');
/* a slot as another device would leave it, locked with the key of `pass` */
async function slotFrom(acc, dev, pass, o) {
  o = o || {};
  const k = await S.keyFrom(acc.id, pass);
  const b = await S.pack(o.rows || [], o.useRows || [], [], [], o.salt || SALT_A, k, { since: 1, dev: o.inner || dev });
  const r = await call('PUT', '/api/account/sns-sync', { id: acc.id, token: acc.token, dev, blob: b, since: Date.now() });
  assert.equal(r.status, 200, JSON.stringify(r.data));
}
const lockVault = (D) => { D.state.key = null; D.state.locked = true; (D.win.document.listeners['ror:lock'] || []).forEach((f) => f({})); };

/* ---------------------------------------------------------------- the key and the blob */
test('the key comes from the ID and passphrase alone (PBKDF2-SHA256, AES-GCM 256)', async () => {
  const raw = async (id, p) => Buffer.from(await webcrypto.subtle.exportKey('raw', await S.keyFrom(id, p))).toString('hex');
  const a = await raw('Casey_1', PASS);
  assert.equal(a.length, 64, '256 bits');
  assert.equal(await raw('  casey_1 ', PASS), a, 'the ID is taken as the server takes it (trimmed, lower case)');
  assert.notEqual(await raw('casey_1', PASS2), a, 'another passphrase, another key');
  assert.notEqual(await raw('casey_2', PASS), a, 'another ID, another key');
  const k = await S.keyFrom('Casey_1', PASS);
  assert.equal(k.algorithm.name, 'AES-GCM');
  assert.equal(k.algorithm.length, 256);
  assert.equal(S.ROUNDS, 250000);
});

test('a blob opens only with the same key and carries numbers, hashes and the salt', async () => {
  const k = await S.keyFrom('casey_1', PASS), other = await S.keyFrom('casey_1', PASS2);
  const rows = chatRows(SALT_A, { days: 3 }), use = useRows('phone1', 2, 30);
  const me = [{ conv: rows[0].conv, src: 'whatsapp', me: M.nameHash(SALT_A, 'me') }], friends = [M.nameHash(SALT_A, 'Casey Rivers')];
  const b = await S.pack(rows, use, me, friends, SALT_A, k, { since: 5, meAt: 7, dev: 'Dev0aaaaaaaaaaaa' });
  assert.equal(b.v, 1);
  assert.ok(typeof b.salt === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(b.salt) && b.salt.length <= 64);
  assert.ok(/^[A-Za-z0-9+/]+={0,2}$/.test(b.iv) && /^[A-Za-z0-9+/]+={0,2}$/.test(b.ct));
  const u = await S.unpack(b, k);
  assert.deepEqual(plain(u.rows), plain(rows));
  assert.deepEqual(plain(u.useRows), plain(use));
  assert.deepEqual(plain(u.me), me);
  assert.deepEqual(plain(u.friends), friends);
  assert.equal(u.salt, SALT_A);
  assert.equal(u.since, 5);
  assert.equal(u.meAt, 7);
  assert.equal(u.dev, 'Dev0aaaaaaaaaaaa', 'the slot number is inside the lock too');
  assert.equal(typeof u.at, 'number');
  await assert.rejects(S.unpack(b, other), 'another passphrase does not open it');
});

test('a blob over the size limit drops the oldest days first until it fits', async () => {
  const k = await S.keyFrom('casey_1', PASS);
  const partners = {};
  for (let i = 0; i < 260; i++) partners[M.sha256('p' + i).slice(0, 16)] = i + 1;
  const rows = [];
  for (let d = 0; d < 180; d++) rows.push(Object.assign(chatRows(SALT_A, { days: 1 })[0], { day: dayAgo(d), partners }));
  assert.ok(JSON.stringify(rows).length > S.CT_MAX, 'the test rows are too large as they are');
  const b = await S.pack(rows, useRows('p', 30, 10), [], [], SALT_A, k, {});
  assert.ok(b.ct.length <= S.CT_MAX, 'fits: ' + b.ct.length);
  const u = await S.unpack(b, k);
  const kept = u.rows.map((r) => r.day).sort(), gone = rows.map((r) => r.day).filter((d) => kept.indexOf(d) < 0);
  assert.ok(kept.length > 50 && gone.length > 0);
  assert.equal(kept[kept.length - 1], dayAgo(0), 'today is kept');
  assert.ok(gone.every((d) => d < kept[0]), 'only older days went');
});

/* ---------------------------------------------------------------- merging */
test('the same chat on the same day on two devices counts once, the fuller day wins', () => {
  const mine = chatRows(SALT_A, { days: 10 }), theirs = chatRows(SALT_A, { days: 10, fuller: 2 });
  const out = S.merge({ rows: mine, useRows: [], me: [], friends: [], salt: SALT_A }, [{ dev: 'Dev1bbbbbbbbbbbb', at: 9, rows: theirs, useRows: [], me: [], friends: [], salt: SALT_A }]);
  assert.equal(out.rows.length, 10, 'no day twice');
  const d2 = out.rows.find((r) => r.day === dayAgo(2));
  assert.equal(d2.me.n, 8, 'the fuller export of that day');
  assert.equal(out.rows.find((r) => r.day === dayAgo(3)).me.n, 5);
  const back = S.merge({ rows: theirs, useRows: [], me: [], friends: [], salt: SALT_A }, [{ dev: 'Dev0aaaaaaaaaaaa', at: 9, rows: mine, useRows: [], me: [], friends: [], salt: SALT_A }]);
  assert.deepEqual(plain(back.rows.slice().sort((a, b) => a.day < b.day ? -1 : 1)), plain(out.rows.slice().sort((a, b) => a.day < b.day ? -1 : 1)), 'the same either way round');
});

test('a re-export kept under another id on another device counts once (the days match)', () => {
  const mine = chatRows(SALT_A, { days: 10 });
  const later = chatRows(SALT_A, { days: 14 }).map((r) => Object.assign({}, r, { conv: 'ffffffffffffffff' }));   /* a later export, another id */
  const out = S.merge({ rows: mine, useRows: [], me: [], friends: [], salt: SALT_A }, [{ dev: 'Dev1bbbbbbbbbbbb', at: 9, rows: later, useRows: [], me: [], friends: [], salt: SALT_A }]);
  assert.equal(out.rows.length, 14, 'no day twice');
  assert.deepEqual(Array.from(new Set(out.rows.map((r) => r.conv))), [mine[0].conv]);
});

/* staywith.tech collects no screen time, but a slot may carry screen-time rows: the merge still keeps them apart */
test('screen time adds up across devices and a device day is not counted twice', () => {
  const others = [
    { dev: 'Dev1bbbbbbbbbbbb', at: 5, rows: [], useRows: useRows('', 3, 20).concat(useRows('tablet', 1, 7)), me: [], friends: [], salt: SALT_A },
    { dev: 'Dev2cccccccccccc', at: 4, rows: [], useRows: useRows('tablet', 1, 7), me: [], friends: [], salt: SALT_A }];
  const out = S.merge({ rows: [], useRows: useRows('', 3, 30), me: [], friends: [], salt: SALT_A }, others);
  const sum = (day) => out.useRows.filter((r) => r.day === day).reduce((s, r) => s + r.min, 0);
  assert.equal(sum(dayAgo(0)), 30 + 20 + 7, 'phone + other phone + the tablet once');
  assert.equal(sum(dayAgo(1)), 50);
  const m = M.measures([], out.useRows, today());
  assert.ok(m, 'measures read the merged rows');
});

test('a screen-time row carries the time it was saved (at): the later save wins either way round, a bad one is dropped', () => {
  const at = (rows, t) => rows.map((r) => Object.assign({}, r, { at: t }));
  const early = at(useRows('week', 3, 600), 100), late = at(useRows('week', 3, 60), 200);
  [[early, late], [late, early]].forEach(([mine, theirs]) => {
    const out = S.merge({ rows: [], useRows: mine, me: [], friends: [], salt: SALT_A }, [{ dev: 'Dev1bbbbbbbbbbbb', at: 1, rows: [], useRows: theirs, me: [], friends: [], salt: SALT_A }]);
    assert.equal(out.useRows.length, 3);
    assert.ok(out.useRows.every((r) => r.min === 60 && r.at === 200), JSON.stringify(out.useRows));
  });
  const bad = [Object.assign({}, useRows('week', 1, 5)[0], { at: 'x' }), Object.assign({}, useRows('week', 1, 5)[0], { at: -1 })];
  const out = S.merge({ rows: [], useRows: [], me: [], friends: [], salt: SALT_A }, [{ dev: 'Dev1bbbbbbbbbbbb', at: 1, rows: [], useRows: bad, me: [], friends: [], salt: SALT_A }]);
  assert.deepEqual(out.useRows, []);
});

test('pulled rows are checked: old shapes and wrong types are dropped, own posts stay solo', () => {
  const good = chatRows(SALT_A, { days: 2 });
  const solo = Object.assign({}, chatRows(SALT_A, { days: 1, src: 'blog' })[0], { conv: M.nameHash(SALT_A, 'blog|'), solo: true, day: dayAgo(5) });
  const bad = [
    Object.assign({}, good[0], { day: dayAgo(9), replyMin: [3] }),
    Object.assign({}, good[0], { day: dayAgo(10), src: undefined }),
    Object.assign({}, good[0], { day: 'yesterday' }),
    Object.assign({}, good[0], { day: dayAgo(11), me: undefined }),
    Object.assign({}, good[0], { day: dayAgo(12), me: Object.assign({}, good[0].me, { n: '5' }) }),
    Object.assign({}, good[0], { day: dayAgo(13), partners: { '<b>': 1 } }),
    Object.assign({}, good[0], { day: dayAgo(14), replySec: ['x'] }),
    Object.assign({}, good[0], { day: dayAgo(15), conv: { a: 1 } }),
    Object.assign({}, good[0], { day: dayAgo(16), src: 'mail' }),
    Object.assign({}, good[0], { day: dayAgo(17), text: 'hello there' }),
    Object.assign({}, good[0], { day: dayAgo(18), src: 'kakao' }),
    null, 7, 'row'];
  const out = S.merge({ rows: [], useRows: [], me: [], friends: [], salt: SALT_A },
    [{ dev: 'Dev1bbbbbbbbbbbb', at: 1, rows: good.concat([solo]).concat(bad), useRows: [{ src: 'screentime', dev: 'x', day: dayAgo(1), min: -5, night: 0 }, { src: 'screentime', day: 'no', min: 3 }, null], me: [], friends: [], salt: SALT_A }]);
  const days = out.rows.map((r) => r.day).sort();
  assert.deepEqual(days, [dayAgo(1), dayAgo(0), dayAgo(5)].sort(), 'only the well-formed rows: ' + days.join());
  const s = out.rows.find((r) => r.src === 'blog');
  assert.equal(s.solo, true);
  assert.ok(!('text' in out.rows[0]));
  assert.equal(out.useRows.length, 0, 'a negative or dateless usage row is dropped');
});

test('a slot made with another salt brings no chat rows, only screen time', () => {
  const out = S.merge({ rows: chatRows(SALT_A, { days: 2 }), useRows: [], me: [], friends: [], salt: SALT_A },
    [{ dev: 'Dev1bbbbbbbbbbbb', at: 1, rows: chatRows(SALT_B, { days: 2, partner: 'Jordan Blake' }), useRows: useRows('t', 1, 4), me: [], friends: [], salt: SALT_B }]);
  assert.equal(out.rows.length, 2);
  assert.equal(out.useRows.length, 1);
});

test('who I am and close friends: the later change wins', () => {
  const meA = [{ conv: 'aaaaaaaaaaaaaaaa', src: 'whatsapp', me: '1111111111111111' }, { conv: 'bbbbbbbbbbbbbbbb', src: 'whatsapp', me: '2222222222222222' }];
  const meB = [{ conv: 'aaaaaaaaaaaaaaaa', src: 'whatsapp', me: '3333333333333333' }, { conv: 'cccccccccccccccc', src: 'snapchat', me: '4444444444444444' },
    { conv: 'dddddddddddddddd', src: 'kakao', me: '7777777777777777' }];
  const out = S.merge({ rows: [], useRows: [], me: meA, friends: ['5555555555555555'], meAt: 10, salt: SALT_A },
    [{ dev: 'Dev1bbbbbbbbbbbb', at: 3, rows: [], useRows: [], me: meB, friends: ['6666666666666666'], meAt: 20, salt: SALT_A }]);
  assert.deepEqual(out.friends, ['6666666666666666']);
  assert.equal(out.meAt, 20);
  const by = {}; out.me.forEach((x) => { by[x.conv] = x.me; });
  assert.deepEqual(by, { aaaaaaaaaaaaaaaa: '3333333333333333', bbbbbbbbbbbbbbbb: '2222222222222222', cccccccccccccccc: '4444444444444444' }, 'a source not offered here is not taken');
  const keep = S.merge({ rows: [], useRows: [], me: meA, friends: ['5555555555555555'], meAt: 30, salt: SALT_A },
    [{ dev: 'Dev1bbbbbbbbbbbb', at: 3, rows: [], useRows: [], me: meB, friends: ['6666666666666666'], meAt: 20, salt: SALT_A }]);
  assert.deepEqual(keep.friends, ['5555555555555555']);
  assert.equal(keep.me.find((x) => x.conv === 'aaaaaaaaaaaaaaaa').me, '1111111111111111');
});

/* ---------------------------------------------------------------- two devices, the real routes */
test('two devices: one device\'s WhatsApp numbers show on the other, the later device takes the account salt', async () => {
  const acc = await account();
  const A = await device(acc, { salt: SALT_A, rows: chatRows(SALT_A) });
  await A.Y.on(PASS);
  assert.equal(A.Y.isOn(), true);
  assert.equal(A.ls('ror-mind-dev').length, 16);
  assert.equal((await slotsOf(acc)).length, 1, 'A put its slot');

  const B = await device(acc, { salt: SALT_B, rows: chatRows(SALT_B, { partner: 'Jordan Blake', days: 10 }).concat(chatRows(SALT_B, { days: 5, src: 'snapchat' })) });
  B.ls('ror-mind-seen', ['whatsapp|1|2']);
  await B.sealed.set('mind-me', [{ conv: 'dddddddddddddddd', src: 'whatsapp', me: M.nameHash(SALT_B, 'me') }]);
  await B.Y.on(PASS);
  assert.equal(B.ls('ror-mind-salt'), SALT_A, 'the first device\'s salt is the account salt');
  assert.deepEqual(B.sealed.get('mind'), [], 'rows made with the old salt are gone');
  assert.equal(B.ls('ror-mind-seen'), null, 'its files are read again on the next scan');
  assert.deepEqual(plain(B.sealed.get('mind-me')), [], 'the old-salt me went');
  assert.ok(B.toasts.includes(AGAIN), B.toasts.join('|'));
  assert.ok(B.refreshed.length > 0, 'a folder scan was asked for');

  await B.R.update();
  const m = B.R.measuresNow();
  assert.equal(m.burden.enough, true, 'A\'s chat counts on B');

  /* B reads the same chat again, now with the account salt, one day fuller: that day is B's, no day counts twice */
  await B.sealed.update('mind', (rows) => M.upsert(rows, chatRows(SALT_A, { fuller: 1 })));
  await B.Y.send();
  await A.Y.pull();
  const onA = talk(await A.Y.merged(A.sealed.get('mind')));
  assert.equal(onA.length, 80, 'one row a day');
  assert.equal(onA.find((r) => r.day === dayAgo(1)).me.n, 8, 'the fuller day from B');
  assert.equal(A.ls('ror-mind-salt'), SALT_A, 'A keeps its salt');
  assert.ok(!A.toasts.includes(AGAIN));
});

test('a slot that will not open is skipped and reported', async () => {
  const acc = await account();
  const C = await device(acc, { pass: PASS2, salt: SALT_B, rows: chatRows(SALT_B, { days: 5 }) });
  const before = plain(C.sealed.get('mind'));
  await C.Y.on(PASS2);
  /* an older device turned on with another passphrase before that was refused */
  await slotFrom(acc, 'Dev8hhhhhhhhhhhh', PASS, { rows: chatRows(SALT_A) });
  const r = await C.Y.pull();
  assert.equal(r.skipped, 1, JSON.stringify(r));
  assert.deepEqual(plain(C.sealed.get('mind')), before, 'my rows are as they were');
  assert.equal(C.ls('ror-mind-salt'), SALT_B, 'nothing was taken from a slot that did not open');
  assert.deepEqual(plain(await C.Y.merged(C.sealed.get('mind'))), before);
  C.R.consent();
  await tick();
  assert.ok(text(C.last()).includes(MISMATCH), text(C.last()).slice(0, 600));
  const box = node('div');
  C.R.card(box);
  await tick(50);
  assert.ok(text(box).includes(MISMATCH), 'the card says so too');
});

/* every string a blob may hold: a hash, a day, a source id (the salt and slot number are checked apart) */
const SHAPES = [/^[0-9a-f]{16}$/, /^\d{4}-\d{2}-\d{2}$/, new RegExp('^(?:' + SRCS.join('|') + ')$')];
function strings(x, key, out) {
  if (typeof x === 'string') out.push([key, x]);
  else if (Array.isArray(x)) x.forEach((v) => strings(v, key, out));
  else if (x && typeof x === 'object') Object.keys(x).forEach((k) => { out.push(['(key)', k]); strings(x[k], k, out); });
  return out;
}
test('no word of the chat is in the blob: only numbers and hashes leave the device', async () => {
  const acc = await account();
  const D = await device(acc, { rows: [], sources: { whatsapp: true } });
  const done = D.R.importFiles([blob(CHAT, new Uint8Array(Buffer.from(FIX)))], { ask: true });
  await tick();
  press(D.last(), 'me:' + ME);
  await press(D.last(), 'me-done');
  await done;
  assert.ok(D.sealed.get('mind').length >= 2);
  await D.Y.on(PASS);
  const slot = (await slotsOf(acc))[0];
  const k = await S.keyFrom(acc.id, PASS);
  const pt = Buffer.from(await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: Buffer.from(slot.blob.iv, 'base64') }, k, Buffer.from(slot.blob.ct, 'base64'))).toString('utf8');
  ['Sam Hill', 'Casey', 'Rivers', 'Jamie', 'Study group', 'lunch', 'Nice to see you', 'continues', 'second line', 'still up', 'good morning', 'encrypted']
    .forEach((w) => assert.ok(!pt.includes(w), w + ' left the device'));
  const body = JSON.parse(pt);
  assert.ok(body.rows.length >= 2);
  const keys = new Set(['rows', 'useRows', 'me', 'friends', 'salt', 'since', 'meAt', 'dev', 'at', 'v', 'src', 'conv', 'day', 'meSet', 'them', 'init',
    'replySec', 'partners', 'solo', 'n', 'w', 'i', 'we', 'q', 'harsh', 'neg', 'night', 'chars', 'min']);
  strings(body, '', []).forEach(([key, v]) => {
    if (key === '(key)') { assert.ok(keys.has(v) || /^[0-9a-f]{16}$/.test(v), 'an unknown field name: ' + v); return; }
    if (key === 'salt' || key === 'dev') return;
    assert.ok(SHAPES.some((re) => re.test(v)), 'a string that is not a hash, a day or a source: ' + key + '=' + v);
  });
  assert.equal(body.salt, D.ls('ror-mind-salt'));
  assert.equal(body.dev, D.ls('ror-mind-dev'));
});

test('turning one source off uploads again without that source\'s rows', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 5 }).concat(chatRows(SALT_A, { days: 5, src: 'instagram' })) });
  A.Y._wait(20);
  await A.Y.on(PASS);
  const B = await device(acc, { rows: [] });
  await B.Y.on(PASS);
  assert.ok((await B.Y.merged([])).some((r) => r.src === 'instagram'));
  await A.R.setConsent({ whatsapp: true });
  await tick(80);
  await A.Y.idle();
  await B.Y.pull();
  const seen = await B.Y.merged([]);
  assert.ok(seen.length > 0 && seen.every((r) => r.src === 'whatsapp'), seen.map((r) => r.src).join());
});

test('changes go up after a 4-second wait, not at once', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  assert.equal(A.Y.WAIT_MS, 4000);
  await A.Y.on(PASS);
  const at0 = (await slotsOf(acc))[0].at;
  A.Y._wait(60);
  await A.sealed.update('mind', (rows) => rows.concat(chatRows(SALT_A, { days: 2, src: 'whatsapp' })));
  A.Y.push();
  assert.equal((await slotsOf(acc))[0].at, at0, 'not yet');
  await tick(150);
  await A.Y.idle();
  assert.ok((await slotsOf(acc))[0].at >= at0);
  const B = await device(acc, { rows: [] });
  await B.Y.on(PASS);
  assert.ok((await B.Y.merged([])).some((r) => r.src === 'whatsapp'), 'the change arrived');
});

test('turning it off removes this device\'s slot and the key; turning SNS fully off turns it off too', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  const B = await device(acc, { rows: chatRows(SALT_A, { days: 2 }) });
  await A.Y.on(PASS);
  await B.Y.on(PASS);
  assert.equal((await slotsOf(acc)).length, 2);
  assert.ok(A.stored['ror-sealed-mind-sync'], 'the key is kept sealed');
  assert.ok(!JSON.stringify(A.stored).includes(Buffer.from(await webcrypto.subtle.exportKey('raw', await S.keyFrom(acc.id, PASS))).toString('base64')), 'never in clear');
  await A.Y.off(false);
  assert.equal(A.Y.isOn(), false);
  assert.equal(A.stored['ror-sealed-mind-sync'], undefined);
  assert.equal(A.stored['ror-sealed-mind-others'], undefined);
  assert.equal(A.ls('ror-mind-dev'), null);
  assert.deepEqual((await slotsOf(acc)).map((s) => s.dev), [B.ls('ror-mind-dev')], 'only B is left');
  await B.R.setConsent({});
  await tick(30);
  await B.Y.idle();
  assert.equal(B.Y.isOn(), false, 'SNS off: sync off');
  assert.deepEqual(await slotsOf(acc), []);
});

test('turning off on all devices removes every slot', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  const B = await device(acc, { rows: chatRows(SALT_A, { days: 2 }) });
  await A.Y.on(PASS);
  await B.Y.on(PASS);
  await A.Y.off(true);
  assert.deepEqual(await slotsOf(acc), []);
});

test('Delete from all devices turns the other devices off at their next upload or pull, and they can turn on again later', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  const B = await device(acc, { rows: chatRows(SALT_A, { days: 2 }) });
  const C = await device(acc, { rows: chatRows(SALT_A, { days: 4 }) });
  const D = await device(acc, { rows: chatRows(SALT_A, { days: 5 }) });
  for (const X of [A, B, C, D]) await X.Y.on(PASS);
  assert.equal((await slotsOf(acc)).length, 4);
  await A.Y.off(true);
  assert.deepEqual(await slotsOf(acc), []);
  assert.equal(A.Y.isOn(), false);

  /* B changes something and uploads: the server says off, B forgets its sync state and says so */
  await B.sealed.update('mind', (rows) => M.upsert(rows, chatRows(SALT_A, { days: 6 })));
  const s = await B.Y.send();
  assert.equal(s.error, 'off', JSON.stringify(s));
  assert.equal(B.Y.isOn(), false);
  assert.equal(B.stored['ror-sealed-mind-sync'], undefined, 'the key is gone');
  assert.equal(B.stored['ror-sealed-mind-others'], undefined);
  assert.equal(B.ls('ror-mind-dev'), null);
  assert.ok(B.toasts.includes(OFF_ELSEWHERE), B.toasts.join('|'));
  assert.deepEqual(await slotsOf(acc), [], 'nothing went back up');
  assert.ok(B.sealed.get('mind').length > 0, 'its own numbers stay on the device');

  /* C only pulls (opening the page, the card): the same */
  const p = await C.Y.pull();
  assert.equal(p.error, 'off', JSON.stringify(p));
  assert.equal(C.Y.isOn(), false);
  assert.ok(C.toasts.includes(OFF_ELSEWHERE));
  assert.deepEqual(plain(C.sealed.get('mind-others')), []);

  /* turning on again after it works, from a device that forgot and from one that never heard of it (D) */
  await B.Y.on(PASS);
  assert.equal(B.Y.isOn(), true);
  await D.Y.on(PASS);
  assert.equal(D.Y.isOn(), true);
  assert.ok(!D.toasts.includes(OFF_ELSEWHERE));
  assert.equal((await slotsOf(acc)).length, 2);
  await D.sealed.update('mind', (rows) => M.upsert(rows, chatRows(SALT_A, { days: 7 })));
  assert.equal((await D.Y.send()).ok, true, 'D uploads again');
});

test('a wrong passphrase makes no key and sends nothing', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await assert.rejects(A.Y.on('not the right passphrase at all'), (e) => e.words === 'That isn\'t this device\'s passphrase.');
  assert.equal(A.Y.isOn(), false);
  assert.equal(A.stored['ror-sealed-mind-sync'], undefined);
  assert.deepEqual(await slotsOf(acc), []);
  const N = await device(acc, { noAccount: true });
  await assert.rejects(N.Y.on(PASS), (e) => e.words === 'You can turn this on once you sign up with an ID.');
  await assert.rejects(A.Y.on('too short'), (e) => /at least 10 characters/.test(e.words), 'a short passphrase is refused before anything is sent');
});

test('a sixth device is told that five is the limit', async () => {
  const acc = await account();
  for (let i = 0; i < 5; i++) await slotFrom(acc, 'Dev' + i + 'aaaaaaaaaaaa', PASS);
  const F = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await assert.rejects(F.Y.on(PASS), (e) => e.words === 'Only 5 devices can keep in step. This one couldn\'t be added. Turn it off on another device first.');
  assert.equal(F.Y.isOn(), false);
});

test('a server that could not answer changes nothing here', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  const before = plain(A.sealed.get('mind'));
  A.win.RORLabs._.api = () => Promise.reject(new Error('http 500'));
  const r = await A.Y.pull();
  assert.ok(r.error, JSON.stringify(r));
  const s = await A.Y.send();
  assert.ok(!s.ok);
  assert.deepEqual(plain(A.sealed.get('mind')), before);
  assert.equal(A.Y.isOn(), true, 'still on: tried again later');
});

test('the consent screen has the switch for keeping devices in step', async () => {
  const acc = await account();
  const A = await device(acc, { rows: [] });
  A.R.consent();
  await tick();
  const m = A.last();
  assert.ok(text(m).includes('Keep in step with my other devices'));
  assert.ok(text(m).includes('No messages or names are sent. Up to 5 devices.'));
  assert.ok(byAct(m, 'sync-on'), 'a switch');
  const pass = all(m).find((x) => x.tag === 'input' && x.type === 'password');
  pass.value = PASS;
  await press(m, 'sync-on');
  await A.Y.idle();
  assert.equal(A.Y.isOn(), true);
  A.R.consent();
  await tick();
  assert.ok(byAct(A.last(), 'sync-off') && byAct(A.last(), 'sync-off-all'));
});

/* ---------------------------------------------------------------- wiring */
test('on a page in Korean nothing attaches: that site has its own', async () => {
  const acc = await account();
  const K = await device(acc, { lang: 'ko', rows: [] });
  assert.equal(typeof K.Y.on, 'undefined', 'the plain library, no switch on the page');
  assert.equal(K.R.card, undefined);
});

test('the page loads ror-mind-sync.js right after ror-keep.js; the sealed store knows its lists', () => {
  const load = (read('index.html').match(/data-load="([^"]*)"/) || [])[1].split('|').map((s) => s.replace(/\?.*$/, '').replace('/assets/', ''));
  assert.ok(load.indexOf('ror-keep.js') > -1);
  assert.equal(load[load.indexOf('ror-keep.js') + 1], 'ror-mind-sync.js');
  assert.ok(load.indexOf('ror-mind-ui.js') < load.indexOf('ror-mind-sync.js'), 'after the screen part it attaches to');
  const names = read('assets/ror-sealed.js');
  assert.ok(names.includes("'mind-sync'") && names.includes("'mind-others'"));
  const s = read('assets/ror-mind-sync.js');
  ['innerHTML', 'insertAdjacentHTML', 'outerHTML', 'fetch(', 'eval(', 'XMLHttpRequest', 'sendBeacon', 'WebSocket'].forEach((w) => assert.ok(!s.includes(w), w));
  assert.match(s, /SRCS = \['whatsapp', 'instagram', 'facebook', 'snapchat', 'x', 'youtube', 'tiktok', 'blog'\]/, 'the U.S. sources only');
});

test('the privacy page says what the per-device locked copies hold and how long they stay', () => {
  const p = read('privacy.html');
  const t3 = p.slice(p.indexOf('<h2>3.'), p.indexOf('<h2>4.'));
  const row = (t3.match(/<tr><td>Device sync for social media counts<\/td>[\s\S]*?<\/tr>/) || [''])[0];
  assert.ok(row, 'a row in table 3');
  ['90 days', 'up to 5 devices', 'passphrase', '10 characters or more', 'No message text, names or original files are in it', 'we cannot open it']
    .forEach((w) => assert.ok(row.includes(w), w));
  assert.ok(/Turning sync off on a device, or turning off all of its social media services, deletes that device’s slot straight away/.test(row), 'turning SNS off here removes this device\'s slot');
  assert.ok(/“Delete from all devices” or deleting your account deletes every slot/.test(row), 'every slot only on Delete from all devices or account deletion');
  ['depression', 'depressed', 'bipolar', 'aggressive person', 'narcissist', 'diagnosis', 'at risk', 'disorder'].forEach((w) => assert.ok(!row.toLowerCase().includes(w), w));
});

/* ---------------------------------------------------------------- fix round 1 */
test('another device\'s passphrase turns it on even when this device\'s own passphrase differs', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  const C = await device(acc, { pass: PASS2, rows: [] });   /* this device's vault was locked with PASS2 (a later passphrase change) */
  await C.Y.on(PASS);
  assert.equal(C.Y.isOn(), true);
  assert.equal((await slotsOf(acc)).length, 2);
  assert.ok((await C.Y.merged([])).length > 0, 'A\'s numbers opened here');
});

test('a passphrase that opens no slot there is refused and uploads nothing', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  const C = await device(acc, { pass: PASS2, rows: chatRows(SALT_A, { days: 2 }) });
  await assert.rejects(C.Y.on(PASS2), (e) => e.words === MISMATCH);
  assert.equal(C.Y.isOn(), false);
  assert.equal(C.stored['ror-sealed-mind-sync'], undefined);
  assert.deepEqual((await slotsOf(acc)).map((s) => s.dev), [A.ls('ror-mind-dev')], 'only A\'s slot');
});

test('a failed turn-on again keeps this device\'s slot number and what was on', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  const dev = A.ls('ror-mind-dev');
  const real = A.win.RORLabs._.api;
  A.win.RORLabs._.api = (p, b, m, r) => (m === 'PUT' ? Promise.reject(new Error('http 500')) : real(p, b, m, r));
  await assert.rejects(A.Y.on(PASS), (e) => typeof e.words === 'string');
  A.win.RORLabs._.api = real;
  assert.equal(A.ls('ror-mind-dev'), dev, 'the same slot number, so no stray slot');
  assert.equal(A.Y.isOn(), true, 'still on as before');
  const F = await device(acc, { rows: [] });
  A.win.RORLabs._.api = (p, b, m, r) => (m === 'PUT' ? Promise.reject(new Error('http 500')) : real(p, b, m, r));
  F.win.RORLabs._.api = A.win.RORLabs._.api;
  await assert.rejects(F.Y.on(PASS));
  const fdev = F.ls('ror-mind-dev');
  assert.ok(fdev && fdev.length === 16, 'a new device keeps its number too');
});

test('without the vault key turning off waits: nothing is half removed', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  const dev = A.ls('ror-mind-dev');
  lockVault(A);
  await assert.rejects(A.Y.off(false), (e) => e.words === 'Please unlock your information first.');
  assert.equal(A.ls('ror-mind-dev'), dev);
  assert.ok(A.stored['ror-sealed-mind-sync'], 'the sealed record stays for the next unlock');
  assert.equal((await slotsOf(acc)).length, 1, 'the slot stays');
});

test('locking the vault drops the key from memory', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  assert.equal(A.Y.isOn(), true);
  lockVault(A);
  assert.equal(A.Y.isOn(), false);
  const r = await A.Y.send();
  assert.ok(!r.ok);
  assert.ok(/dispatchEvent\(new CustomEvent\('ror:lock'\)\)/.test(read('assets/ror-onboard.js').match(/function vaultLock\(\)\{[^\n]*/)[0]), 'vaultLock says so');
});

test('a lock while the sealed record is still being read leaves no key in memory', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  lockVault(A);
  A.state.key = await webcrypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  A.state.locked = false;   /* opened again: the record is read once more */
  const key = A.state.key;
  const busy = A.sealed.set('mind', A.sealed.get('mind'));   /* the store is busy sealing: the read waits behind it */
  const pending = A.Y.merged([]);   /* the measures ask for the record (load) */
  lockVault(A);              /* locked before the read comes back */
  await busy; await pending;
  assert.equal(A.Y.isOn(), false, 'no key after the lock');
  const r = await A.Y.pull();
  assert.ok(!r.ok, JSON.stringify(r));
  assert.equal(A.Y.isOn(), false);
  A.state.key = key; A.state.locked = false;
  const s = await A.Y.send();
  assert.ok(s.ok || s.same, 'opened again, it reads the record afresh: ' + JSON.stringify(s));
  assert.equal(A.Y.isOn(), true);
});

test('pulled numbers are bounded: huge counts, impossible dates and future days are not kept', async () => {
  const good = chatRows(SALT_A, { days: 2 });
  const out = S.merge({ rows: [], useRows: [], me: [], friends: [], salt: SALT_A }, [{ dev: 'Dev1bbbbbbbbbbbb', at: 1, salt: SALT_A,
    rows: good.concat([Object.assign({}, good[0], { day: dayAgo(9), me: Object.assign({}, good[0].me, { n: 2e6 }) }), Object.assign({}, good[0], { day: '2026-02-30' }),
      Object.assign({}, good[0], { day: dayAgo(8), partners: { aaaaaaaaaaaaaaaa: 5e6 } }), Object.assign({}, good[0], { day: dayAgo(7), replySec: [1e7] })]),
    useRows: [{ src: 'screentime', dev: 'x', day: dayAgo(1), min: 2e6, night: 0 }, { src: 'screentime', dev: 'x', day: '2026-13-01', min: 3, night: 0 }], me: [], friends: [] }]);
  assert.deepEqual(out.rows.map((r) => r.day).sort(), [dayAgo(1), dayAgo(0)].sort());
  assert.equal(out.useRows.length, 0);
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  const ahead = Object.assign({}, good[0], { day: dayAgo(-3) });
  await slotFrom(acc, 'Dev6gggggggggggg', PASS, { rows: good.concat([ahead]), useRows: [{ src: 'screentime', dev: 'z', day: dayAgo(-2), min: 5, night: 0 }] });
  await A.Y.pull();
  const others = plain(A.sealed.get('mind-others'));
  assert.equal(others.length, 1);
  assert.deepEqual(others[0].rows.map((r) => r.day).sort(), [dayAgo(1), dayAgo(0)].sort(), 'no day after today');
  assert.deepEqual(others[0].useRows, []);
});

test('a slot served under another device\'s number is not taken', async () => {
  const acc = await account();
  const A = await device(acc, { rows: chatRows(SALT_A, { days: 3 }) });
  await A.Y.on(PASS);
  const mine = (await slotsOf(acc))[0];
  assert.equal((await call('PUT', '/api/account/sns-sync', { id: acc.id, token: acc.token, dev: 'Dev7aaaaaaaaaaaa', blob: mine.blob, since: Date.now() })).status, 200);
  await slotFrom(acc, 'Dev5aaaaaaaaaaaa', PASS, { inner: 'Dev4aaaaaaaaaaaa', rows: chatRows(SALT_A, { days: 2, src: 'whatsapp' }) });
  const r = await A.Y.pull();
  assert.equal(r.opened, 0, JSON.stringify(r));
  assert.equal(r.skipped, 0);
  assert.deepEqual(plain(A.sealed.get('mind-others')), []);
});
