'use strict';
/* ror-link.js against a small stand-in for the page: making a code, joining with one, the device list. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { webcrypto } = require('crypto');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const SOURCE = read('assets/ror-link.js'), page = read('index.html'), accountScript = read('assets/ror-account.js');
const enc = new TextEncoder();
const PASS = 'correct horse', OTHER = 'wrong horse 1';
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
/* the page's own key maker, with fewer rounds so the tests stay quick */
const deriveKey = (pass, salt) => webcrypto.subtle.importKey('raw', enc.encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  .then(km => webcrypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 1000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));

function element(tag) {
  const handlers = {}; let words = '';
  return { tag, className: '', children: [], attrs: {}, style: {}, value: '', type: '', placeholder: '', hidden: false, disabled: false,
    get textContent() { return words + this.children.map(c => c.textContent).join(' '); },
    set textContent(v) { words = String(v); this.children = []; },
    get own() { return words; },
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(n, fn) { handlers[n] = fn; },
    focus() {}, select() {},
    fire(n, e) { return (handlers[n] || this['on' + n])(Object.assign({ preventDefault() {} }, e || {})); },
    all() { const out = []; (function walk(e) { out.push(e); e.children.forEach(walk); })(this); return out; } };
}

/* answer: (url, body) -> { status, data } */
function setup(opts) {
  const o = opts || {};
  const sent = [], store = {}, toasts = [];
  let modal = null, cards = 0;
  const ls = (k, v) => { if (v === undefined) return k in store ? JSON.parse(store[k]) : null; if (v === null) delete store[k]; else store[k] = JSON.stringify(v); };
  if (o.me) ls('ror-account', { id: o.me, token: 'tok_' + 'a'.repeat(28), registered: true, mk: false });
  const state = { vault: o.vault || null, key: o.key || null, locked: false, s1: null };
  const api = (p, body, method, refusals) => {
    sent.push({ url: p, body, method: method || 'POST' });
    const a = (o.answer || (() => ({ status: 200, data: { ok: true } })))(p, body);
    if (a.status < 400) return Promise.resolve(a.data);
    return refusals && a.data && typeof a.data.error === 'string' ? Promise.resolve(a.data) : Promise.reject(new Error('http ' + a.status));
  };
  const I = { state, ls, api, deriveKey, b64, unb64,
    T: { vPass: 'Passphrase', vNoCrypto: 'Could not finish that on this device' },
    open: (build) => { modal = element('div'); build(modal); }, close: () => { modal = null; }, toast: (t) => toasts.push(t), updateLockBadge() {},
    passField: (ph) => { const i = element('input'); i.placeholder = ph; i.box = i; return i; },
    vaultWrite: () => { state.vault = Object.assign({}, state.vault, { iv: 'x', ct: 'y' }); ls('ror-vault', state.vault); return Promise.resolve(); } };
  const win = {
    RORLabs: { _: I },
    RORAccount: { account: () => ls('ror-account'), renderCard: () => { cards += 1; }, prove: (pv) => (pv === (o.devicePass || PASS) ? Promise.resolve() : Promise.reject(new Error('wrong'))) },
    crypto: webcrypto, TextEncoder, TextDecoder, Uint8Array, Promise, Date, JSON, Math, Object, String, Array, Error, RegExp, Intl,
    navigator: { maxTouchPoints: o.touch || 0 }, screen: { width: o.width || 1440, height: o.height || 900 },
    setTimeout: (fn) => fn(), sessionStorage: { setItem() {} },
    document: { documentElement: { lang: o.lang || 'en' }, createElement: t => element(t), createTextNode: t => ({ tag: '#text', className: '', children: [], textContent: String(t) }), head: element('head') },
  };
  win.window = win;
  vm.runInNewContext(SOURCE, win);
  const settle = async () => { for (let i = 0; i < 40; i++) await new Promise(r => setImmediate(r)); await new Promise(r => setTimeout(r, 200)); for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
  const button = (words) => modal.all().find(e => e.tag === 'button' && e.own === words);
  const input = (ph) => modal.all().find(e => e.tag === 'input' && e.placeholder === ph);
  return { win, sent, store, ls, state, toasts, settle, button, input, modal: () => modal, words: () => (modal ? modal.textContent : ''), cards: () => cards };
}
/* what the first device hid in the check; the joining device must send it back as the key */
const SECRET = new Uint8Array(32).fill(7), SECRET_KEY = b64(SECRET);
const sha256hex = (text) => require('crypto').createHash('sha256').update(text).digest('hex');
async function checkFor(pass) {
  const salt = webcrypto.getRandomValues(new Uint8Array(16)), iv = webcrypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pass, salt);
  const ct = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, SECRET);
  return { salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}

test('the script never writes HTML, and the page loads it with the page version', () => {
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|outerHTML/.test(SOURCE));
  const version = /ror-core\.js\?v=(\w+)/.exec(page)[1];
  assert.ok(page.includes('/assets/ror-link.js?v=' + version));
});

test('English and Korean wordings have the same entries', () => {
  const { win } = setup();
  const en = win.RORLink.wordsFor('en'), ko = win.RORLink.wordsFor('ko');
  assert.deepStrictEqual(Object.keys(en).sort(), Object.keys(ko).sort());
  assert.ok(!/[가-힣]/.test(JSON.stringify(en)));
  assert.ok(!/[–—]/.test(JSON.stringify(ko)));
});

test('a device says what kind it is from touch and screen size, and nothing more', () => {
  assert.strictEqual(setup().win.RORLink.kind(), 'computer');
  assert.strictEqual(setup({ touch: 5, width: 390, height: 844 }).win.RORLink.kind(), 'phone');
  assert.strictEqual(setup({ touch: 5, width: 1180, height: 820 }).win.RORLink.kind(), 'tablet');
});

test('a passphrase check opens with the same passphrase and with no other', async () => {
  const { win } = setup();
  const made = await win.RORLink.makeCheck(PASS);
  assert.deepStrictEqual(Object.keys(made.check).sort(), ['ct', 'iv', 'salt']);
  assert.match(made.lock, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(made).includes(PASS));
  const key = await win.RORLink.openCheck(PASS, made.check);
  assert.strictEqual(sha256hex(key), made.lock, 'the key that comes out is the one the lock was made from');
  assert.ok(!JSON.stringify(made).includes(key), 'the key itself is not sent by the device that makes the code');
  await assert.rejects(() => win.RORLink.openCheck(OTHER, made.check));
  const second = await win.RORLink.makeCheck(PASS);
  assert.notStrictEqual(second.lock, made.lock, 'every code gets a new secret');
});

test('making a code: the passphrase is proven on the device, a check goes to the server, the passphrase does not', async () => {
  const p = setup({ me: 'Ann_1', answer: (url) => (url === '/account/devices' ? { status: 200, data: { ok: true, max: 5, devices: [{ n: 0, kind: 'computer', added: '2026-12-05', seen: '2026-12-06', current: true }] } }
    : url === '/account/link/start' ? { status: 200, data: { ok: true, code: '482051', expires_in: 600 } } : { status: 200, data: { ok: true } }) });
  p.win.RORLink.share();
  await p.settle();
  assert.ok(p.words().includes('1 of 5'));
  assert.ok(p.words().includes('This device'));

  p.input('Passphrase').value = OTHER;
  p.button('Make a code').fire('click');
  await p.settle();
  assert.strictEqual(p.sent.filter(s => s.url === '/account/link/start').length, 0);
  assert.ok(p.words().includes('not the passphrase'));

  p.input('Passphrase').value = PASS;
  p.button('Make a code').fire('click');
  await p.settle();
  const start = p.sent.find(s => s.url === '/account/link/start');
  assert.strictEqual(start.body.id, 'Ann_1');
  assert.strictEqual(start.body.kind, 'computer');
  assert.deepStrictEqual(Object.keys(start.body.check).sort(), ['ct', 'iv', 'salt']);
  assert.match(start.body.lock, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(p.sent).includes(PASS));
  assert.ok(p.words().includes('482 051'));
  assert.ok(p.words().includes('10 minutes'));
  assert.strictEqual(p.input('Passphrase').value, '');
});

test('making a code on an account that is full says so', async () => {
  const p = setup({ me: 'Ann_1', answer: (url) => (url === '/account/devices' ? { status: 200, data: { ok: true, max: 5, devices: [] } } : url === '/account/link/start' ? { status: 409, data: { error: 'full' } } : { status: 200, data: {} }) });
  p.win.RORLink.share();
  await p.settle();
  p.input('Passphrase').value = PASS;
  p.button('Make a code').fire('click');
  await p.settle();
  assert.ok(p.words().includes('5 devices'));
});

test('the device list shows each device and removes one after a second tap', async () => {
  let removed = false;
  const two = [{ n: 0, d: 'aaaaaaaaaaaa', kind: 'computer', added: '2026-12-05', seen: '2026-12-06', current: true }, { n: 1, d: 'bbbbbbbbbbbb', kind: 'phone', added: '2026-12-06', seen: '2026-12-06', current: false }];
  const p = setup({ me: 'Ann_1', answer: (url) => (url === '/account/devices' ? { status: 200, data: { ok: true, max: 5, devices: removed ? two.slice(0, 1) : two } }
    : url === '/account/devices/remove' ? (removed = true, { status: 200, data: { ok: true } }) : { status: 200, data: {} }) });
  p.win.RORLink.share();
  await p.settle();
  assert.ok(p.words().includes('2 of 5'));
  assert.ok(p.words().includes('Phone'));
  assert.ok(p.words().includes('Dec 6'));
  const removers = p.modal().all().filter(e => e.tag === 'button' && e.own === 'Remove');
  assert.strictEqual(removers.length, 1, 'this device has no Remove button');
  removers[0].fire('click');
  await p.settle();
  assert.strictEqual(p.sent.filter(s => s.url === '/account/devices/remove').length, 0);
  p.button('Tap again to remove').fire('click');
  await p.settle();
  assert.strictEqual(p.sent.find(s => s.url === '/account/devices/remove').body.d, 'bbbbbbbbbbbb');
  assert.strictEqual(p.sent.find(s => s.url === '/account/devices/remove').body.n, undefined);
  assert.ok(p.words().includes('1 of 5'));
});

test('a device that was removed elsewhere is told so and offered a way back', async () => {
  const p = setup({ me: 'Ann_1', answer: () => ({ status: 403, data: { error: 'auth' } }) });
  p.win.RORLink.share();
  await p.settle();
  assert.ok(p.words().includes('no longer connected'));
  assert.ok(p.button('Connect again'));
});

test('joining: the check is opened with the typed passphrase, then the device joins with a token of its own', async () => {
  const check = await checkFor(PASS);
  const rec = { salt: 's', seals: [1, 2, 3, 4, 5] };
  const p = setup({ touch: 5, width: 390, height: 844, answer: (url) => (url === '/account/link/check' ? { status: 200, data: { ok: true, check } }
    : url === '/account/link/claim' ? { status: 200, data: { ok: true, rec, marketing: true } } : { status: 200, data: {} }) });
  let done = 0;
  p.win.RORLink.join(() => { done += 1; });
  p.input('ID').value = ' Ann_1 ';
  p.input('6-digit code').value = '482 051';
  p.input('Passphrase').value = PASS;
  p.button('Connect').fire('click');
  await p.settle();
  assert.deepStrictEqual(p.sent.map(s => s.url), ['/account/link/check', '/account/link/claim']);
  assert.strictEqual(JSON.stringify(p.sent[0].body), JSON.stringify({ id: 'Ann_1', code: '482051' }));
  const claim = p.sent[1].body;
  assert.match(claim.token, /^[A-Za-z0-9_-]{20,64}$/);
  assert.strictEqual(claim.kind, 'phone');
  assert.strictEqual(claim.key, SECRET_KEY);
  assert.ok(!JSON.stringify(p.sent).includes(PASS));
  const acc = p.ls('ror-account');
  assert.strictEqual(acc.id, 'Ann_1');
  assert.strictEqual(acc.token, claim.token);
  assert.strictEqual(acc.registered, true);
  assert.strictEqual(acc.mk, true);
  assert.strictEqual(acc.sealSent, true);
  assert.deepStrictEqual(p.ls('ror-recover'), rec);
  assert.ok(p.ls('ror-vault'), 'this device locks its own data with the passphrase');
  assert.ok(p.state.key);
  assert.strictEqual(done, 1);
  assert.strictEqual(p.cards(), 1);
  assert.strictEqual(p.modal(), null);
});

test('joining with a passphrase that is not the other device\'s stops before the device is added', async () => {
  const check = await checkFor(PASS);
  const p = setup({ answer: (url) => (url === '/account/link/check' ? { status: 200, data: { ok: true, check } } : { status: 200, data: { ok: true } }) });
  p.win.RORLink.join();
  p.input('ID').value = 'Ann_1'; p.input('6-digit code').value = '482051'; p.input('Passphrase').value = OTHER;
  p.button('Connect').fire('click');
  await p.settle();
  assert.deepStrictEqual(p.sent.map(s => s.url), ['/account/link/check']);
  assert.ok(p.words().includes('same passphrase'));
  assert.strictEqual(p.ls('ror-account'), null);
  assert.strictEqual(p.button('Connect').disabled, false);
});

test('joining: a wrong code, too many tries, a full account and bad typing each get their own words', async () => {
  const run = async (answer, fill) => {
    const p = setup({ answer });
    p.win.RORLink.join();
    p.input('ID').value = 'Ann_1'; p.input('6-digit code').value = '482051'; p.input('Passphrase').value = PASS;
    if (fill) fill(p);
    p.button('Connect').fire('click');
    await p.settle();
    return p;
  };
  assert.ok((await run(() => ({ status: 403, data: { error: 'code' } }))).words().includes('code has run out'));
  assert.ok((await run(() => ({ status: 429, data: { error: 'rate' } }))).words().includes('Too many'));
  const check = await checkFor(PASS);
  const full = await run((url) => (url === '/account/link/check' ? { status: 200, data: { ok: true, check } } : { status: 409, data: { error: 'full' } }));
  assert.ok(full.words().includes('5 devices'));
  assert.strictEqual(full.ls('ror-account'), null);
  const typed = await run(() => ({ status: 200, data: {} }), (p) => { p.input('6-digit code').value = '12'; });
  assert.strictEqual(typed.sent.length, 0);
  assert.ok(typed.words().includes('6 digits'));
});

test('connecting again on a device that already has this account keeps its locked data and only takes a new token', async () => {
  const check = await checkFor(PASS);
  const vault = { salt: 'keep', iv: 'keep', ct: 'keep' };
  const p = setup({ me: 'Ann_1', vault, key: {}, answer: (url) => (url === '/account/link/check' ? { status: 200, data: { ok: true, check } }
    : url === '/account/link/claim' ? { status: 200, data: { ok: true, rec: null, marketing: false } } : { status: 403, data: { error: 'auth' } }) });
  p.win.RORLink.join(null, { again: true });
  assert.strictEqual(p.input('ID').value, 'Ann_1');
  p.input('6-digit code').value = '482051'; p.input('Passphrase').value = PASS;
  p.button('Connect').fire('click');
  await p.settle();
  assert.strictEqual(p.ls('ror-account').token, p.sent[1].body.token);
  assert.notStrictEqual(p.ls('ror-account').token, 'tok_' + 'a'.repeat(28));
  assert.deepStrictEqual(p.state.vault, vault);
});

test('the account script offers both doors: "I already have an account" and "Use on another device"', () => {
  assert.ok(accountScript.includes('I already have an account'));
  assert.ok(accountScript.includes('Use on another device'));
  assert.ok(/RORLink\.join/.test(accountScript) && /RORLink\.share/.test(accountScript));
  assert.ok(/prove:proveAndOpen/.test(accountScript));
});

test('the privacy policy says what is kept about connected devices, and deleting says it ends the account everywhere', () => {
  const privacy = read('privacy.html'), onboard = read('assets/ror-onboard.js');
  assert.ok(privacy.includes('<td>Connected devices</td>'));
  assert.ok(/computer, phone or tablet/.test(privacy) && /day it was added/.test(privacy) && /day it was last used/.test(privacy));
  assert.ok(/up to 10 minutes/.test(privacy) && /not saved/.test(privacy));
  assert.ok(/December 6, 2026/.test(privacy));
  assert.ok(/every device connected to it/.test(privacy));
  assert.ok(/delBody:'[^']*other devices[^']*'/.test(onboard.slice(onboard.indexOf("delTitle:'Delete everything?'"))));
});

test('the operator page shows how many accounts there are and how many devices they use, as totals', () => {
  const admin = read('biz-admin.html'), words = read('assets/biz-admin-text.js');
  assert.ok(/d\.accounts/.test(admin) && /d\.devices/.test(admin));
  for (const k of ['numAccounts', 'numOne', 'numTwo', 'numMore']) assert.strictEqual((words.match(new RegExp(k + ':', 'g')) || []).length, 2, k);
});

test('the page version and the offline cache name moved on with this change', () => {
  assert.ok(page.includes('ror-core.js?v=20261226h'));
  assert.ok(read('sw.js').includes("'staywith-v86'"));
});

test('joining: when this device cannot save after the server added it, the words say to remove it from the list and try again', async () => {
  const check = await checkFor(PASS);
  const p = setup({ answer: (url) => (url === '/account/link/check' ? { status: 200, data: { ok: true, check } } : { status: 200, data: { ok: true, rec: null, marketing: false } }) });
  p.win.RORLabs._.vaultWrite = () => Promise.reject(new Error('quota'));
  p.win.RORLink.join();
  p.input('ID').value = 'Ann_1'; p.input('6-digit code').value = '482051'; p.input('Passphrase').value = PASS;
  p.button('Connect').fire('click');
  await p.settle();
  assert.ok(p.words().includes('remove'), p.words());
  assert.strictEqual(p.ls('ror-account'), null);
});

test('the Log in tab on the first screen hands its ID, code and passphrase to joining, which starts at once', async () => {
  const check = await checkFor(PASS);
  const p = setup({ answer: (url) => (url === '/account/link/check' ? { status: 200, data: { ok: true, check } }
    : url === '/account/link/claim' ? { status: 200, data: { ok: true, rec: null } } : { status: 200, data: {} }) });
  p.win.RORLink.join(null, { pre: { id: 'Ann_1', code: '482051', pass: PASS } });
  await p.settle();
  assert.deepStrictEqual(p.sent.map(s => s.url), ['/account/link/check', '/account/link/claim']);
  assert.strictEqual(JSON.stringify(p.sent[0].body), JSON.stringify({ id: 'Ann_1', code: '482051' }));
  assert.ok(!JSON.stringify(p.sent).includes(PASS));
  assert.strictEqual(p.ls('ror-account').id, 'Ann_1');
  assert.strictEqual(p.modal(), null);
});

test('a wrong code typed in the Log in tab is answered in the joining window', async () => {
  const p = setup({ answer: () => ({ status: 404, data: { error: 'code' } }) });
  p.win.RORLink.join(null, { pre: { id: 'Ann_1', code: '000000', pass: PASS } });
  await p.settle();
  assert.ok(p.words().includes('don’t match'));
  assert.strictEqual(p.input('ID').value, 'Ann_1');
});
