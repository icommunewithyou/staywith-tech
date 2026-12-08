'use strict';
/* ror-keep.js against a small stand-in for the page and the real account and copy stores:
   an old phone leaves a locked copy, a new phone gets it back with the ID and the passphrase. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { webcrypto } = require('crypto');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const SOURCE = read('assets/ror-keep.js'), page = read('index.html'), englishPage = page;
const onboard = read('assets/ror-onboard.js'), accountScript = read('assets/ror-account.js'), linkScript = read('assets/ror-link.js');
const enc = new TextEncoder(), dec = new TextDecoder();
const PASS = 'correct horse', OTHER = 'wrong horse 1', ID = 'phone_only';
const ANSWERS = { age: 47, income: 5200000, note: 'only-on-my-phone' };
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const deriveKey = (pass, salt) => webcrypto.subtle.importKey('raw', enc.encode(pass.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  .then(km => webcrypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 1000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']));
const MAIL = { configured: false, send: async () => ({ sent: false, configured: false }) };

function element(tag) {
  const handlers = {}; let words = '';
  return { tag, className: '', children: [], attrs: {}, style: {}, value: '', type: '', placeholder: '', hidden: false, disabled: false,
    get textContent() { return words + this.children.map(c => c.textContent).join(' '); },
    set textContent(v) { words = String(v); this.children = []; },
    get own() { return words; },
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(n, fn) { handlers[n] = fn; },
    click() { return handlers.click(); },
    fire(n, e) { return handlers[n](Object.assign({ preventDefault() {} }, e || {})); },
    all() { const out = []; (function walk(e) { out.push(e); e.children.forEach(walk); })(this); return out; } };
}
/* the server behind every device of a test: the real account and copy stores, spoken to as the routes do */
function server() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'keep-page-'));
  const KEEP = require('../../api/keep.js');
  const account = require('../../api/account.js').init(dir, MAIL), keep = KEEP.init(dir);
  const seen = [];
  function answer(url, body) {
    seen.push({ url, body: JSON.parse(JSON.stringify(body || null)) });
    if (url === '/account/keep') {
      const r = account.keepSet(body, (key) => keep.put(key, body.blob)); if (r.error) return { status: r.error === 'off' || r.error === 'stale' ? 409 : r.error === 'blob' ? 400 : 403, data: { error: r.error } };
      return { status: 200, data: { ok: true, at: r.at } };
    }
    if (url === '/account/keep/off') { const r = account.keepOff(body); if (r.error) return { status: 403, data: { error: r.error } }; keep.drop(r.key); return { status: 200, data: { ok: true } }; }
    if (url === '/account/keep/open') { let blob = null; const r = account.keepOpen(body, '203.0.113.9', (key) => !!(blob = keep.get(key))); if (r.error) return { status: r.error === 'rate' ? 429 : 403, data: { error: r.error } }; return { status: 200, data: { ok: true, blob, rec: r.rec, marketing: r.marketing } }; }
    return { status: 404, data: { error: 'none' } };
  }
  return { account, keep, answer, seen, dir, down: false };
}
function device(srv, opts) {
  const o = opts || {};
  const store = {}, toasts = [], timers = [];
  let modal = null, cards = 0;
  const ls = (k, v) => { if (v === undefined) return k in store ? JSON.parse(store[k]) : null; if (v === null) delete store[k]; else store[k] = JSON.stringify(v); };
  const state = { vault: null, key: null, locked: false, s1: null, token: o.scoreToken || null, list: o.list || [] };
  const api = (p, body, method, refusals) => {
    if (srv.down) return Promise.reject(new Error('offline'));
    const a = srv.answer(p, body);
    /* the server did its part and the answer was lost on the way back */
    if (srv.lose && srv.lose(p, body)) return Promise.reject(new Error('lost'));
    if (a.status < 400) return Promise.resolve(JSON.parse(JSON.stringify(a.data)));
    return refusals && a.data && typeof a.data.error === 'string' ? Promise.resolve(a.data) : Promise.reject(new Error('http ' + a.status));
  };
  async function vaultWrite() {
    const iv = webcrypto.getRandomValues(new Uint8Array(12));
    const ct = await webcrypto.subtle.encrypt({ name: 'AES-GCM', iv }, state.key, enc.encode(JSON.stringify({ s1: state.s1 })));
    state.vault = { v: 1, salt: state.vault.salt, iv: b64(iv), ct: b64(new Uint8Array(ct)) }; ls('ror-vault', state.vault);
    if (win.RORKeep) win.RORKeep.changed();
  }
  async function vaultOpen(pass) {
    const key = await deriveKey(pass, unb64(state.vault.salt));
    const plain = await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(state.vault.iv) }, key, unb64(state.vault.ct));
    state.key = key; state.s1 = JSON.parse(dec.decode(plain)).s1; state.locked = false;
  }
  const I = { state, ls, api, deriveKey, b64, unb64, vaultOpen, T: {},
    backupData: () => ({ v: 3, t: 1, token: state.token, list: state.list, vault: state.vault, files: ls('ror-files') }),
    adoptBackup: (d) => { state.vault = d.vault; ls('ror-vault', d.vault); ls('ror-files', d.files || null); state.key = null; state.locked = true; state.s1 = null; if (d.token) state.token = d.token; if (d.list) state.list = d.list; },
    open: (build) => { modal = element('div'); build(modal); }, close: () => { modal = null; }, toast: (t) => toasts.push(t), updateLockBadge() {}, applyToPage() {}, cur: () => null,
    passField: (ph) => { const i = element('input'); i.placeholder = ph; i.box = i; return i; } };
  const win = {
    RORLabs: { _: I },
    RORAccount: { account: () => ls('ror-account'), renderCard: () => { cards += 1; }, checkConsent() {}, prove: (pv) => vaultProve(pv) },
    RORLink: { kind: () => o.kind || 'phone' },
    crypto: webcrypto, TextEncoder, TextDecoder, Uint8Array, Promise, Date, JSON, Math, Object, String, Array, Error, RegExp,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (n) => { if (timers[n - 1]) timers[n - 1].fn = null; },
    document: { documentElement: { lang: o.lang || 'en' }, createElement: t => element(t), createTextNode: t => ({ tag: '#text', className: '', children: [], textContent: String(t) }) },
  };
  win.window = win;
  const vaultProve = async (pv) => { const key = await deriveKey(pv, unb64(state.vault.salt)); await webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(state.vault.iv) }, key, unb64(state.vault.ct)); };
  async function signUp(token) {
    const salt = webcrypto.getRandomValues(new Uint8Array(16));
    state.key = await deriveKey(o.pass || PASS, salt); state.vault = { salt: b64(salt) }; state.s1 = ANSWERS;
    await vaultWrite();
    assert.deepStrictEqual(srv.account.register({ id: ID, token, terms: true }), { ok: true });
    ls('ror-account', { id: ID, token, registered: true });
  }
  const load = () => vm.runInNewContext(SOURCE, win);
  const runTimers = async () => { const due = timers.splice(0); for (const t of due) if (t.fn) await t.fn(); };
  const button = (words) => modal.all().find(e => e.tag === 'button' && e.own === words);
  const input = (ph) => modal.all().find(e => e.tag === 'input' && e.placeholder === ph);
  return { win, store, ls, state, toasts, timers, signUp, load, runTimers, vaultWrite, button, input, modal: () => modal, words: () => (modal ? modal.textContent : ''), cards: () => cards };
}
const tok = (c) => 'tok_' + c.repeat(28);
async function oldPhone(srv, opts) { const d = device(srv, Object.assign({ scoreToken: 'score-token-1', list: [{ t: 'check brakes' }] }, opts)); await d.signUp(tok('a')); d.load(); return d; }
const settle = async () => { for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r)); };

test('the script never writes HTML, and both pages load it with the page version', () => {
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|outerHTML/.test(SOURCE));
  const version = /ror-core\.js\?v=(\w+)/.exec(page)[1];
  assert.ok(page.includes('/assets/ror-keep.js?v=' + version));
  assert.ok(englishPage.includes('/assets/ror-keep.js?v=' + version), 'the English page loads it too');
});
test('English and Korean wordings have the same entries, each in its own language', () => {
  const d = device(server()); d.load();
  const en = d.win.RORKeep.wordsFor('en'), ko = d.win.RORKeep.wordsFor('ko');
  assert.deepStrictEqual(Object.keys(en).sort(), Object.keys(ko).sort());
  assert.ok(!/[가-힣]/.test(JSON.stringify(en)));
  assert.ok(!/[–—]/.test(JSON.stringify(ko)));
});
test('the proof depends on the passphrase and the ID, and is the same however the ID is typed', async () => {
  const d = device(server()); d.load();
  const p = await d.win.RORKeep.proofOf(ID, PASS);
  assert.match(p, /^[0-9a-f]{64}$/);
  assert.strictEqual(await d.win.RORKeep.proofOf(' Phone_Only ', PASS), p);
  assert.notStrictEqual(await d.win.RORKeep.proofOf(ID, OTHER), p);
  assert.notStrictEqual(await d.win.RORKeep.proofOf('someone_else', PASS), p);
});
test('nothing is kept until the person turns it on', async () => {
  const srv = server(), d = await oldPhone(srv);
  d.state.s1 = Object.assign({}, ANSWERS, { age: 48 });
  await d.vaultWrite(); await d.runTimers();
  assert.strictEqual(srv.seen.length, 0);
  assert.strictEqual(srv.keep.count(), 0);
  assert.strictEqual(d.win.RORKeep.isOn(), false);
});
test('turning it on sends a proof and a locked copy: never the passphrase, never a readable answer', async () => {
  const srv = server(), d = await oldPhone(srv);
  assert.strictEqual(await d.win.RORKeep.turnOn(PASS), true);
  assert.strictEqual(srv.seen.length, 1);
  const sent = JSON.stringify(srv.seen[0].body);
  assert.deepStrictEqual(Object.keys(srv.seen[0].body).sort(), ['blob', 'id', 'proof', 'token']);
  assert.ok(!sent.includes(PASS));
  assert.ok(!sent.includes('only-on-my-phone') && !sent.includes('check brakes') && !sent.includes('score-token-1'));
  assert.strictEqual(srv.keep.count(), 1);
  assert.strictEqual(d.win.RORKeep.isOn(), true);
  assert.strictEqual(d.ls('ror-keep').salt, d.state.vault.salt);
});
test('a wrong passphrase turns nothing on', async () => {
  const srv = server(), d = await oldPhone(srv);
  await assert.rejects(() => d.win.RORKeep.turnOn(OTHER), (e) => e.words === d.win.RORKeep.words.passBad);
  assert.strictEqual(srv.seen.length, 0);
  assert.strictEqual(d.win.RORKeep.isOn(), false);
});
test('a new phone gets the answers back with the ID and the passphrase alone', async () => {
  const srv = server(), old = await oldPhone(srv);
  await old.win.RORKeep.turnOn(PASS);
  const fresh = device(srv); fresh.load();
  assert.strictEqual(await fresh.win.RORKeep.restore('Phone_Only', PASS), true);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(fresh.state.s1)), ANSWERS);
  assert.strictEqual(fresh.state.token, 'score-token-1');
  assert.deepStrictEqual(JSON.parse(JSON.stringify(fresh.state.list)), [{ t: 'check brakes' }]);
  const acc = fresh.ls('ror-account');
  assert.strictEqual(acc.registered, true);
  assert.notStrictEqual(acc.token, tok('a'));
  assert.strictEqual(srv.account.devices({ id: ID, token: acc.token }).devices.length, 2, 'the new phone is a device of the account');
  assert.strictEqual(fresh.win.RORKeep.isOn(), true, 'the new phone keeps the copy up to date from now on');
  assert.ok(fresh.cards() > 0);
  const asked = srv.seen[srv.seen.length - 1];
  assert.strictEqual(asked.url, '/account/keep/open');
  assert.ok(!JSON.stringify(asked.body).includes(PASS));
});
test('a wrong passphrase or an unknown ID gets nothing and leaves the new phone as it was', async () => {
  const srv = server(), old = await oldPhone(srv);
  await old.win.RORKeep.turnOn(PASS);
  const fresh = device(srv); fresh.load();
  const wrong = fresh.win.RORKeep.words.wrong;
  await assert.rejects(() => fresh.win.RORKeep.restore(ID, OTHER), (e) => e.words === wrong);
  await assert.rejects(() => fresh.win.RORKeep.restore('nobody_here', PASS), (e) => e.words === wrong);
  assert.strictEqual(fresh.state.vault, null);
  assert.strictEqual(fresh.ls('ror-account'), null);
  assert.strictEqual(fresh.ls('ror-keep'), null);
  assert.strictEqual(srv.account.devices({ id: ID, token: tok('a') }).devices.length, 1);
});
test('a device that already holds answers is not written over', async () => {
  const srv = server(), old = await oldPhone(srv);
  await old.win.RORKeep.turnOn(PASS);
  const before = JSON.stringify(old.state.vault);
  await assert.rejects(() => old.win.RORKeep.restore(ID, PASS), (e) => e.words === old.win.RORKeep.words.here);
  assert.strictEqual(JSON.stringify(old.state.vault), before);
});
test('saving answers again sends a newer copy a moment later, without the proof', async () => {
  const srv = server(), d = await oldPhone(srv);
  await d.win.RORKeep.turnOn(PASS);
  d.state.s1 = Object.assign({}, ANSWERS, { age: 48 });
  await d.vaultWrite();
  assert.strictEqual(srv.seen.length, 1, 'not sent at once');
  assert.strictEqual(d.ls('ror-keep').dirty, true);
  await d.runTimers();
  assert.strictEqual(srv.seen.length, 2);
  assert.deepStrictEqual(Object.keys(srv.seen[1].body).sort(), ['blob', 'id', 'token']);
  assert.strictEqual(d.ls('ror-keep').dirty, false);
  const fresh = device(srv); fresh.load();
  await fresh.win.RORKeep.restore(ID, PASS);
  assert.strictEqual(fresh.state.s1.age, 48);
});
test('a copy that could not be sent waits, and goes when the answers are opened again', async () => {
  const srv = server(), d = await oldPhone(srv);
  await d.win.RORKeep.turnOn(PASS);
  srv.down = true;
  d.state.s1 = Object.assign({}, ANSWERS, { age: 49 });
  await d.vaultWrite(); await d.runTimers();
  assert.strictEqual(d.ls('ror-keep').dirty, true);
  srv.down = false;
  d.win.RORKeep.opened(); await d.runTimers();
  assert.strictEqual(d.ls('ror-keep').dirty, false);
  assert.strictEqual(srv.seen.length, 2);
});
test('after the passphrase changes, no copy goes until the new passphrase makes a new proof', async () => {
  const srv = server(), d = await oldPhone(srv);
  await d.win.RORKeep.turnOn(PASS);
  /* what the change-passphrase screen does: a new salt and key, then the vault is written again */
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  d.state.key = await deriveKey(OTHER, salt); d.state.vault = Object.assign({}, d.state.vault, { salt: b64(salt) });
  await d.vaultWrite(); await d.runTimers();
  assert.strictEqual(d.win.RORKeep.stale(), true);
  assert.strictEqual(srv.seen.length, 1, 'a copy locked with the new key is not left under the old proof');
  assert.strictEqual(await d.win.RORKeep.turnOn(OTHER, { trusted: true }), true);
  assert.strictEqual(d.win.RORKeep.stale(), false);
  const fresh = device(srv); fresh.load();
  await assert.rejects(() => fresh.win.RORKeep.restore(ID, PASS));
  assert.strictEqual(await fresh.win.RORKeep.restore(ID, OTHER), true);
});
test('turning it off deletes the copy on the server and stops sending', async () => {
  const srv = server(), d = await oldPhone(srv);
  await d.win.RORKeep.turnOn(PASS);
  assert.strictEqual(await d.win.RORKeep.turnOff(), true);
  assert.strictEqual(srv.keep.count(), 0);
  assert.strictEqual(d.win.RORKeep.isOn(), false);
  const n = srv.seen.length;
  await d.vaultWrite(); await d.runTimers();
  assert.strictEqual(srv.seen.length, n);
});
test('when another device turned it off, this one stops too instead of failing forever', async () => {
  const srv = server(), d = await oldPhone(srv);
  await d.win.RORKeep.turnOn(PASS);
  srv.account.keepOff({ id: ID, token: tok('a') });
  await d.vaultWrite(); await d.runTimers();
  assert.strictEqual(d.win.RORKeep.isOn(), false);
});
test('the panel asks for the passphrase to turn it on, says what is kept, and offers to delete the copy once on', async () => {
  const srv = server(), d = await oldPhone(srv), T = d.win.RORKeep.words;
  d.win.RORKeep.panel();
  assert.ok(d.words().includes(T.lead) && d.words().includes(T.what) && d.words().includes(T.one));
  assert.strictEqual(d.button(T.turnOff), undefined);
  d.button(T.turnOn).click();
  assert.ok(d.words().includes(T.passNeed));
  d.input(T.pass).value = PASS;
  d.button(T.turnOn).click(); await settle(); await new Promise(r => setTimeout(r, 400)); await settle();
  assert.strictEqual(d.modal(), null);
  assert.deepStrictEqual(d.toasts, [T.turnedOn]);
  d.win.RORKeep.panel();
  assert.ok(d.words().includes(T.onNow));
  assert.strictEqual(d.input(T.pass), undefined, 'no passphrase is asked for while the copy is current');
  const off = d.button(T.turnOff);
  off.click();
  assert.strictEqual(off.own, T.offSure);
  assert.strictEqual(srv.keep.count(), 1, 'one tap deletes nothing');
  off.click(); await settle();
  assert.strictEqual(srv.keep.count(), 0);
});
test('the get-back screen checks what was typed, and says so when nothing matches', async () => {
  const srv = server(), old = await oldPhone(srv);
  await old.win.RORKeep.turnOn(PASS);
  const fresh = device(srv); fresh.load(); const T = fresh.win.RORKeep.words;
  fresh.win.RORKeep.openRestore();
  fresh.button(T.get).click();
  assert.ok(fresh.words().includes(T.idBad));
  fresh.input(T.id).value = ID;
  fresh.button(T.get).click();
  assert.ok(fresh.words().includes(T.passNeed));
  fresh.input(T.pass).value = OTHER;
  fresh.button(T.get).click(); await settle(); await new Promise(r => setTimeout(r, 400)); await settle();
  assert.ok(fresh.words().includes(T.wrong));
  fresh.input(T.pass).value = PASS;
  fresh.button(T.get).click(); await settle(); await new Promise(r => setTimeout(r, 400)); await settle();
  assert.strictEqual(fresh.modal(), null);
  assert.deepStrictEqual(fresh.toasts, [T.got]);
});
test('the page hooks: a saved vault tells safekeeping, the backup content is shared, and deleting everything forgets the switch', () => {
  assert.ok(onboard.includes("if(window.RORKeep)window.RORKeep.changed();"));
  assert.ok(onboard.includes("if(window.RORKeep)window.RORKeep.opened();"));
  assert.ok(/function downloadBackup\(\)\{var data=backupData\(\);/.test(onboard));
  assert.ok(onboard.includes("backupData:backupData,adoptBackup:adoptBackup"));
  assert.ok(/'ror-keep','ror-visits-on','ror-visits-offer-closed','ror-feed-blocked','ror-feed-mine','ror-feed-view','ror-streak']\.forEach/.test(onboard));
});
test('sign-up offers it unticked, a new passphrase renews the proof, and logging in without a code asks for the kept copy', () => {
  assert.ok(/kp=check\(T\.keep\)/.test(accountScript), 'a box on the sign-up form, empty until the person ticks it');
  assert.ok(accountScript.includes("window.RORKeep.turnOn(a,{trusted:true})"));
  assert.ok(/code\.value\.replace\(\/\\s\+\/g,''\)===''&&window\.RORKeep/.test(accountScript));
  assert.ok(accountScript.includes('window.RORKeep.openRestore('));
  assert.ok(linkScript.includes('window.RORKeep.openRestore('), 'the join screen points to it too');
});
test('a copy that will not open costs the account no device and leaves the new phone as it was', async () => {
  const srv = server(), old = await oldPhone(srv);
  await old.win.RORKeep.turnOn(PASS);
  const key = srv.account.keyFor(ID, tok('a'));
  assert.strictEqual(srv.keep.put(key, Object.assign({}, srv.keep.get(key), { ct: 'bm90LXRoZS1jb3B5LWF0LWFsbC1ub3QtYXQtYWxs' })).ok, true);
  const fresh = device(srv); fresh.load();
  await assert.rejects(() => fresh.win.RORKeep.restore(ID, PASS), (e) => e.words === fresh.win.RORKeep.words.broken);
  assert.strictEqual(srv.account.devices({ id: ID, token: tok('a') }).devices.length, 1);
  assert.strictEqual(fresh.ls('ror-account'), null);
  assert.strictEqual(fresh.state.vault, null);
});
test('the new phone joins only after it has unlocked the copy, and asks twice: once to look, once to join', async () => {
  const srv = server(), old = await oldPhone(srv);
  await old.win.RORKeep.turnOn(PASS);
  const fresh = device(srv); fresh.load();
  await fresh.win.RORKeep.restore(ID, PASS);
  const opens = srv.seen.filter(q => q.url === '/account/keep/open').map(q => q.body);
  assert.strictEqual(opens.length, 2);
  assert.strictEqual(opens[0].join, undefined);
  assert.strictEqual(opens[0].token, undefined, 'looking names no device');
  assert.strictEqual(opens[1].join, true);
  assert.strictEqual(opens[1].token, fresh.ls('ror-account').token);
});
test('when the answer to joining is lost, the next try uses the same token: one device is added, not two', async () => {
  const srv = server(), old = await oldPhone(srv);
  await old.win.RORKeep.turnOn(PASS);
  const fresh = device(srv); fresh.load();
  let lost = 0;
  srv.lose = (url, body) => url === '/account/keep/open' && body.join === true && lost++ === 0;
  await assert.rejects(() => fresh.win.RORKeep.restore(ID, PASS), (e) => e.words === fresh.win.RORKeep.words.netErr);
  assert.strictEqual(fresh.ls('ror-account'), null);
  assert.strictEqual(fresh.state.vault, null);
  assert.strictEqual(await fresh.win.RORKeep.restore(ID, PASS), true);
  assert.strictEqual(srv.account.devices({ id: ID, token: tok('a') }).devices.length, 2);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(fresh.state.s1)), ANSWERS);
});
test('when another device has left its own copy, this one stops sending and says the copy is no longer its own', async () => {
  const srv = server(), d = await oldPhone(srv), T = d.win.RORKeep.words;
  await d.win.RORKeep.turnOn(PASS);
  assert.strictEqual(srv.account.keepSet({ id: ID, token: tok('a'), proof: 'ef'.repeat(32), blob: { salt: 'b3RoZXItZGV2aWNl' } }).ok, true);
  const kept = JSON.stringify(srv.keep.get(srv.account.keyFor(ID, tok('a'))));
  d.state.s1 = Object.assign({}, ANSWERS, { age: 50 });
  await d.vaultWrite(); await d.runTimers();
  assert.strictEqual(JSON.stringify(srv.keep.get(srv.account.keyFor(ID, tok('a')))), kept, 'the other device’s copy is not written over');
  assert.strictEqual(d.win.RORKeep.stale(), true);
  const n = srv.seen.length;
  await d.vaultWrite(); await d.runTimers();
  assert.strictEqual(srv.seen.length, n, 'nothing more is sent until the passphrase is typed');
  d.win.RORKeep.panel();
  assert.ok(d.words().includes(T.moved));
  assert.ok(d.input(T.pass), 'the passphrase is asked for');
  assert.strictEqual(await d.win.RORKeep.turnOn(PASS), true);
  assert.strictEqual(d.win.RORKeep.stale(), false);
});
test('a passphrase shorter than ten characters is not enough to leave a copy', async () => {
  const srv = server(), d = await oldPhone(srv, { pass: 'short 789' }), T = d.win.RORKeep.words;
  assert.strictEqual(d.win.RORKeep.MIN_PASS, 10);
  await assert.rejects(() => d.win.RORKeep.turnOn('short 789'), (e) => e.words === T.passShort);
  assert.strictEqual(srv.seen.length, 0);
  assert.strictEqual(d.win.RORKeep.isOn(), false);
  assert.ok(T.passShort.includes('10') && d.win.RORKeep.wordsFor('en').passShort.includes('10'));
});
test('the sign-up form and the change-passphrase form hold the passphrase to the longer length while a copy is kept', () => {
  const d = device(server()); d.load();
  ['en', 'ko'].forEach((lang) => { const W = d.win.RORKeep.wordsFor(lang); assert.ok(W.passShortNew.includes('10') && W.passShortKept.includes('10'), lang); });
  assert.ok(accountScript.includes("if(kp.box.checked&&window.RORKeep&&a.length<window.RORKeep.MIN_PASS)return fail(err,go,window.RORKeep.words.passShortNew);"), 'sign-up refuses before anything is made');
  assert.ok(accountScript.includes("if(window.RORKeep&&window.RORKeep.isOn()&&a.length<window.RORKeep.MIN_PASS)return fail(err,null,window.RORKeep.words.passShortKept);"), 'a kept copy is not left under a short passphrase');
  assert.ok(/keep:'[^']*10자 이상/.test(accountScript) && /keep:'[^']*10 or more characters/.test(accountScript), 'the tick box says so');
});
test('when the copy could not be left at sign-up, the person is told so in the message that stays on screen', () => {
  assert.ok(!accountScript.includes("function(){toast(window.RORKeep.words.later);}"), 'a message that the next one replaces at once tells nobody');
  assert.ok(accountScript.includes("toast(notes.length?notes.join(' '):"));
  assert.ok(accountScript.includes("toast(T.cpDone+(keepLater?' '+window.RORKeep.words.later:''));"));
});
test('when the copy cannot be saved on the new phone after it joined, the phone is left clean and the next try succeeds as the same device', async () => {
  const srv = server(), old = await oldPhone(srv);
  await old.win.RORKeep.turnOn(PASS);
  const fresh = device(srv); fresh.load();
  const I = fresh.win.RORLabs._, open = I.vaultOpen;
  I.vaultOpen = () => Promise.reject(new Error('storage'));
  await assert.rejects(() => fresh.win.RORKeep.restore(ID, PASS), (e) => e.words === fresh.win.RORKeep.words.saveFail);
  assert.strictEqual(fresh.state.vault, null);
  assert.strictEqual(fresh.ls('ror-vault'), null);
  assert.strictEqual(fresh.ls('ror-account'), null);
  assert.strictEqual(fresh.ls('ror-keep'), null);
  I.vaultOpen = open;
  assert.strictEqual(await fresh.win.RORKeep.restore(ID, PASS), true);
  assert.strictEqual(srv.account.devices({ id: ID, token: tok('a') }).devices.length, 2);
});
test('the account box shows “use on another device” and the locked copy side by side, and says the copy is for a change of device', () => {
  const css = read('assets/ror-site.css');
  assert.ok(accountScript.includes("var links=el('div','su-links');"), 'one row holds both links');
  assert.ok(/links\.appendChild\(linkButton\('su-link',T\.other/.test(accountScript));
  assert.ok(/if\(window\.RORKeep\)links\.appendChild\(linkButton\('su-link'/.test(accountScript));
  assert.ok(/\.signup \.su-links\{[^}]*display:flex[^}]*flex-wrap:wrap/.test(css), 'side by side, wrapping on a narrow phone');
  assert.ok(/keepOff:'[^']*\(기기 변경\)[^']*', keepOn:'[^']*\(기기 변경\)/.test(accountScript));
  assert.ok(/keepOff:'[^']*\(new device\)[^']*', keepOn:'[^']*\(new device\)/.test(accountScript));
});
