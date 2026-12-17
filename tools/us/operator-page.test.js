'use strict';
/* The page where the operator key is set and changed (site/operator-key.html, 2026-12-17). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '..', '..', 'site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const PAGE = require('../../site/assets/operator-key.js');
const OPKEY = require('../../api/opkey.js');

test('the page is kept out of search, sends no referrer, has no inline script and no Korean', () => {
  const html = read('operator-key.html');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.match(html, /<script src="\/assets\/operator-key\.js\?v=[0-9a-z]{9,}" defer><\/script>/);
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)/);
  assert.doesNotMatch(html, /\son[a-z]+=/);
  assert.doesNotMatch(html + read('assets/operator-key.js'), /[가-힣]/);
});

test('every box that takes a secret hides what is typed, and the browser is told which is which', () => {
  const html = read('operator-key.html');
  assert.match(html, /<input type="password" id="code" autocomplete="off"/);
  assert.match(html, /<input type="password" id="cur" autocomplete="current-password"/);
  assert.match(html, /<input type="password" id="k1" autocomplete="new-password"/);
  assert.match(html, /<input type="password" id="k2" autocomplete="new-password"/);
  for (const id of ['code', 'cur', 'k1', 'k2']) assert.match(html, new RegExp('<label for="' + id + '">'), id);
  assert.match(html, /id="msg" role="status" aria-live="polite"/);
});

test('the new key is checked on the page by the server\'s own rule, and both copies must match', () => {
  assert.strictEqual(PAGE.problem('good-enough-key-1', 'good-enough-key-1'), null);
  assert.strictEqual(PAGE.problem('short', 'short'), 'key');
  assert.strictEqual(PAGE.problem('has a space in it', 'has a space in it'), 'key');
  assert.strictEqual(PAGE.problem('good-enough-key-1', 'good-enough-key-2'), 'mismatch');
  assert.strictEqual(PAGE.problem('', ''), 'key');
  for (const key of ['x'.repeat(11), 'x'.repeat(12), 'y'.repeat(128), 'y'.repeat(129), 'tab\tinside-the-key', 'not-ascii-é-in-here', 'Aa1!@#$%^&*()_+-=[]{}'])
    assert.strictEqual(PAGE.problem(key, key) === null, OPKEY.goodKey(key), JSON.stringify(key));
});

test('every answer the server can give has its own words, and so does a lost connection', () => {
  for (const name of ['code', 'forbidden', 'key', 'same', 'configured', 'save', 'rate', 'origin', 'mismatch', 'offline', 'other', 'needCode', 'needCurrent', 'setDone', 'changeDone'])
    assert.ok(typeof PAGE.TEXT[name] === 'string' && PAGE.TEXT[name].length > 10, name);
  assert.match(PAGE.TEXT.rate, /hour/);
  assert.match(PAGE.TEXT.changeDone, /old key no longer works/);
});

test('the page asks the server for the state, sends the code in the body and the current key in the header, and keeps nothing', () => {
  const src = read('assets/operator-key.js');
  assert.match(src, /\/api\/operator\/state/);
  assert.match(src, /\/api\/operator\/setup/);
  assert.match(src, /\/api\/operator\/change/);
  assert.match(src, /headers\['X-Admin-Key'\] = key;/);
  assert.match(src, /ask\('POST', '\/api\/operator\/setup', \{ code: code, key: key \}\)/);
  assert.doesNotMatch(src, /localStorage|sessionStorage|document\.cookie|innerHTML|console\./);
});

test('each operator page links to the key page', () => {
  for (const f of ['hazards-admin.html', 'feed-admin.html', 'biz-admin.html', 'ideas-admin.html', 'visits-admin.html'])
    assert.match(read(f), /<a href="\/operator-key\.html">Set or change the operator key<\/a>/, f);
});

test('after the key is set the page lists the five operator pages', () => {
  const html = read('operator-key.html');
  for (const f of ['hazards-admin.html', 'feed-admin.html', 'biz-admin.html', 'ideas-admin.html', 'visits-admin.html'])
    assert.match(html, new RegExp('<a href="/' + f.replace('.', '\\.') + '">'), f);
});

test('the link to the key page looks like a link', () => {
  assert.match(read('assets/ror-site.css'), /\.adm-msg a\{color:var\(--navy\);font-weight:700;text-decoration:underline\}/);
});

/* the page script run against a stand-in page: boxes that hold a value, and a server that answers as told */
function runPage(answers) {
  const ids = ['lead', 'keyForm', 'codeRow', 'curRow', 'code', 'cur', 'k1', 'k2', 'go', 'msg', 'done'];
  const box = {}, sent = [], page = { focused: null, submit: null };
  ids.forEach(id => { box[id] = { id, hidden: id !== 'lead' && id !== 'msg', textContent: '', value: '', attrs: {}, focus() { page.focused = id; }, setAttribute(n, v) { this.attrs[n] = v; }, removeAttribute(n) { delete this.attrs[n]; }, addEventListener(type, fn) { if (id === 'keyForm' && type === 'submit') page.submit = fn; } }; });
  const queue = answers.slice();
  const win = { document: { getElementById: id => box[id] }, fetch(url, init) {
    sent.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : null });
    const a = queue.shift();
    if (!a) return Promise.reject(new Error('offline'));
    return Promise.resolve({ status: a.status, json: () => a.data === undefined ? Promise.reject(new Error('not json')) : Promise.resolve(a.data) });
  } };
  const file = require.resolve('../../site/assets/operator-key.js'), before = global.window;
  delete require.cache[file]; global.window = win;
  try { require(file); } finally { if (before === undefined) delete global.window; else global.window = before; delete require.cache[file]; }
  const settle = () => new Promise(r => setTimeout(r, 5));
  const type = (values) => Object.keys(values).forEach(id => { box[id].value = values[id]; });
  const submit = () => { page.submit({ preventDefault() {} }); return settle(); };
  return { box, sent, page, settle, type, submit };
}
const NEW = 'page-test-Operator-key-1';

test('no key yet: the setup code box shows; the code and the new key go in the body, and success turns the page to "change"', async () => {
  const p = runPage([{ status: 200, data: { configured: false } }, { status: 200, data: { ok: true } }]);
  await p.settle();
  assert.strictEqual(p.box.keyForm.hidden, false);
  assert.strictEqual(p.box.codeRow.hidden, false);
  assert.strictEqual(p.box.curRow.hidden, true);
  assert.strictEqual(p.box.go.textContent, PAGE.TEXT.setButton);
  p.type({ code: ' abcdefghjklmnpqrstuv ', k1: NEW, k2: NEW });
  await p.submit();
  assert.deepStrictEqual(p.sent[1], { url: '/api/operator/setup', method: 'POST', headers: { 'Content-Type': 'application/json' }, body: { code: 'abcdefghjklmnpqrstuv', key: NEW } });
  assert.strictEqual(p.box.msg.textContent, PAGE.TEXT.setDone);
  assert.deepStrictEqual(['code', 'cur', 'k1', 'k2'].map(id => p.box[id].value), ['', '', '', '']);
  assert.strictEqual(p.box.codeRow.hidden, true);
  assert.strictEqual(p.box.curRow.hidden, false);
  assert.strictEqual(p.box.done.hidden, false);
  assert.strictEqual(p.page.focused, 'msg');
});

test('a key is set: the current key goes in the header only, and a wrong one is said so', async () => {
  const p = runPage([{ status: 200, data: { configured: true } }, { status: 403, data: { error: 'forbidden' } }, { status: 200, data: { ok: true } }]);
  await p.settle();
  assert.strictEqual(p.box.codeRow.hidden, true);
  assert.strictEqual(p.box.curRow.hidden, false);
  assert.strictEqual(p.box.go.textContent, PAGE.TEXT.changeButton);
  p.type({ cur: 'the-current-key-0001', k1: NEW, k2: NEW });
  await p.submit();
  assert.deepStrictEqual(p.sent[1], { url: '/api/operator/change', method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Admin-Key': 'the-current-key-0001' }, body: { key: NEW } });
  assert.strictEqual(p.box.msg.textContent, PAGE.TEXT.forbidden);
  assert.strictEqual(p.box.k1.value, NEW, 'what was typed stays after a refusal');
  assert.strictEqual(p.box.done.hidden, true);
  await p.submit();
  assert.strictEqual(p.box.msg.textContent, PAGE.TEXT.changeDone);
});

test('nothing is sent while something is wrong on the page, and the box at fault gets the cursor', async () => {
  const p = runPage([{ status: 200, data: { configured: true } }]);
  await p.settle();
  p.type({ cur: '', k1: NEW, k2: NEW });
  await p.submit();
  assert.strictEqual(p.box.msg.textContent, PAGE.TEXT.needCurrent);
  assert.strictEqual(p.page.focused, 'cur');
  p.type({ cur: 'the-current-key-0001', k1: 'short', k2: 'short' });
  await p.submit();
  assert.strictEqual(p.box.msg.textContent, PAGE.TEXT.key);
  assert.strictEqual(p.page.focused, 'k1');
  p.type({ k1: NEW, k2: NEW + 'x' });
  await p.submit();
  assert.strictEqual(p.box.msg.textContent, PAGE.TEXT.mismatch);
  assert.strictEqual(p.page.focused, 'k2');
  p.type({ cur: 'not-ascii-\u00e9-current-key', k2: NEW });
  await p.submit();
  assert.strictEqual(p.box.msg.textContent, PAGE.TEXT.forbidden);
  assert.strictEqual(p.sent.length, 1, 'only the first question about the state went out');
});

test('a second tap while the first is on its way sends nothing more', async () => {
  const p = runPage([{ status: 200, data: { configured: true } }, { status: 200, data: { ok: true } }]);
  await p.settle();
  p.type({ cur: 'the-current-key-0001', k1: NEW, k2: NEW });
  p.page.submit({ preventDefault() {} });
  p.page.submit({ preventDefault() {} });
  await p.settle();
  assert.strictEqual(p.sent.length, 2);
});

test('when the state cannot be read the form stays shut and the page says why', async () => {
  const offline = runPage([]);
  await offline.settle();
  assert.strictEqual(offline.box.keyForm.hidden, true);
  assert.strictEqual(offline.box.lead.textContent, PAGE.TEXT.offline);
  const odd = runPage([{ status: 200, data: { something: 'else' } }]);
  await odd.settle();
  assert.strictEqual(odd.box.keyForm.hidden, true);
  assert.strictEqual(odd.box.lead.textContent, PAGE.TEXT.other);
  const locked = runPage([{ status: 200, data: { configured: true, locked: true } }]);
  await locked.settle();
  assert.strictEqual(locked.box.keyForm.hidden, true);
  assert.strictEqual(locked.box.lead.textContent, PAGE.TEXT.locked);
});

test('if someone else set the key meanwhile, the page turns to "change"; a server with no setup code says so', async () => {
  const p = runPage([{ status: 200, data: { configured: false } }, { status: 409, data: { error: 'configured' } }]);
  await p.settle();
  p.type({ code: 'ABCDEFGHJKLMNPQRSTUV', k1: NEW, k2: NEW });
  await p.submit();
  assert.strictEqual(p.box.msg.textContent, PAGE.TEXT.configured);
  assert.strictEqual(p.box.curRow.hidden, false);
  assert.strictEqual(p.box.codeRow.hidden, true);
  const q = runPage([{ status: 200, data: { configured: false } }, { status: 503, data: { error: 'nocode' } }, { status: 500 }]);
  await q.settle();
  q.type({ code: 'ABCDEFGHJKLMNPQRSTUV', k1: NEW, k2: NEW });
  await q.submit();
  assert.strictEqual(q.box.msg.textContent, PAGE.TEXT.nocode);
  await q.submit();
  assert.strictEqual(q.box.msg.textContent, PAGE.TEXT.offline);
});
