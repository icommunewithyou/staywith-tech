/* Run: node --test tools/us — the record vault (ror-files.js) against a small stand-in for the page:
   what is kept, where the original goes, the confirm screen, and the three ways in (file, paste, picture). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8').split('\r').join('');
const filesSrc = read('assets/ror-files.js'), readSrc = read('assets/ror-read.js'), onboard = read('assets/ror-onboard.js'), page = read('index.html');
const tick = () => new Promise(r => setTimeout(r, 10));
const eq = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);   /* the page module runs in its own realm, so what it makes is compared by value */
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

function node(tag, cls, html) {
  let h = html == null ? '' : String(html);
  const n = { tag, className: cls || '', children: [], attrs: {}, style: {}, hidden: false, value: '', listeners: {},
    appendChild(c) { if (c) this.children.push(c); return c; }, remove() {}, click() { if (this.onclick) this.onclick(); },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; }, addEventListener(k, f) { this.listeners[k] = f; },
    querySelector(q) { return q === '.ob-body' ? all(this).find(x => /\bob-body\b/.test(x.className)) || null : null; } };
  Object.defineProperty(n, 'innerHTML', { enumerable: true, get() { return h; }, set(v) { h = String(v); n.children = []; } });   /* as on a page: new markup replaces the children */
  Object.defineProperty(n, 'textContent', { set(v) { n.innerHTML = String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'); n.children = []; }, get() { return text(n); } });
  return n;
}
const all = (n) => [n].concat(...n.children.map(all));
const html = (n) => '<' + n.tag + '>' + n.innerHTML + n.children.map(html).join('') + '</' + n.tag + '>';
const text = (n) => html(n).replace(/<[^>]*>/g, ' ').replace(/&lt;/g, '<').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const button = (m, label) => all(m).find(x => x.tag === 'button' && text(x) === label);
const press = (m, label) => { const b = button(m, label); assert.ok(b, 'button "' + label + '" in: ' + text(m).slice(0, 300)); return b.onclick(); };

function folder(pathName, log, removed) {
  const d = { kind: 'directory', name: pathName.replace(/\/$/, '') || 'Documents', made: [], dirs: {}, files: {},
    getDirectoryHandle(n, o) { if (!d.dirs[n]) { if (!o || !o.create) return Promise.reject(new Error('NotFound')); d.dirs[n] = folder(pathName + n + '/', log, removed); d.made.push(n); } return Promise.resolve(d.dirs[n]); },
    getFileHandle(n, o) {
      if (!(n in d.files)) { if (!o || !o.create) return Promise.reject(new Error('NotFound')); d.files[n] = new Uint8Array(0); }
      return Promise.resolve({ kind: 'file', name: n, getFile: () => Promise.resolve(file(n, d.files[n])),
        createWritable: () => Promise.resolve({ write(u8) { d.files[n] = u8; log.push([pathName + n, Buffer.from(u8).toString()]); return Promise.resolve(); }, close: () => Promise.resolve() }) });
    },
    removeEntry(n) { removed.push(pathName + n); delete d.files[n]; return Promise.resolve(); },
    entries() { const list = Object.keys(d.files).map(n => [n, { kind: 'file', getFile: () => Promise.resolve(file(n, d.files[n])) }]); return (async function* () { for (const e of list) yield e; })(); },
    queryPermission: () => Promise.resolve('granted'), requestPermission: () => Promise.resolve('granted') };
  return d;
}
function file(name, body) { const u8 = typeof body === 'string' ? new Uint8Array(Buffer.from(body)) : (body || new Uint8Array(0)); return { name, size: u8.length, type: '', arrayBuffer: () => Promise.resolve(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length)) }; }

const S2_GROUPS = [
  { k: 'credit', t: 'Credit', f: [['credit', 'Credit score (300–850)', 'num', 'e.g., 720', 'credit']] },
  { k: 'tax', t: 'Income & work', f: [['annualIncome', 'Annual income ($)', 'num', ''], ['workClass', 'Type of employer', 'sel', ['Private company', 'Government', 'Self-employed', 'Not working'], 'workClass'], ['tenure', 'Years at current job', 'num', '', 'tenure']] },
  { k: 'bank', t: 'Banking', f: [['deposits', 'Checking & savings ($)', 'num', ''], ['invest', 'Investments ($)', 'num', ''], ['derivCoin', 'Options, futures & crypto ($)', 'num', '']] },
  { k: 'health', t: 'Health', f: [['chronic2', 'Chronic conditions being treated', 'sel', ['None or one', 'Two or more'], 'chronic'], ['coverage', 'Health coverage', 'cov', null, 'coverage']] },
  { k: 'mobility', t: 'Driving', f: [['carCover', 'Auto insurance', 'sel', ['Yes', 'No', 'I don’t drive'], 'carIns'], ['accidents', 'Crashes in the past 3 years', 'num', '', 'priorCrash']] }
];
const S2_COV = { young: [[0, 'Private insurance'], [1, 'Medicaid or other public only'], [2, 'None']], old: [[3, 'Medicare only'], [4, 'Medicare + private'], [5, 'Medicare + Medicaid or other public']] };

function setup(o) {
  o = o || {};
  const stored = Object.assign({}, o.stored), opened = [], toasts = [], opfsWrites = [], opfsRemoved = [], folderWrites = [], folderRemoved = [], ocrCalls = [], winOpened = [];
  const state = { key: o.key === null ? null : {}, locked: false, s1: o.s1 === undefined ? { age: 40 } : o.s1, s2: o.s2 || null };
  const api = { state, stored, opened, toasts, opfsWrites, opfsRemoved, folderWrites, folderRemoved, ocrCalls, winOpened, setups: 0, computed: 0, persisted: 0 };
  const opfsRoot = folder('', opfsWrites, opfsRemoved);
  if (o.opfs) { opfsRoot.dirs.ror = folder('ror/', opfsWrites, opfsRemoved); Object.assign(opfsRoot.dirs.ror.files, o.opfs); }
  const I = { state, el: node, toast: (m) => toasts.push(m), close() {}, esc: (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    T: { s2Groups: S2_GROUPS, s2Cov: S2_COV },
    open(build) { const m = node('div', 'ob-m'); opened.push(m); build(m); return m; },
    ls(k, v) { if (v === undefined) return stored[k] === undefined ? null : stored[k]; if (v === null) delete stored[k]; else stored[k] = v; },
    b64: (u8) => Buffer.from(u8).toString('base64'), unb64: (s) => new Uint8Array(Buffer.from(s, 'base64')),
    num: (v) => (v === '' || v == null || isNaN(+v) ? null : +v),
    mkNum(ph, val, onin) { const n = node('input'); n.value = val == null ? '' : val; n.type = 'number'; n.oninput = (v) => { n.value = v; onin(String(v), n); }; return n; },
    mkSel(opts, val, onch) { const s = node('select'); s.opts = opts; s.value = val == null ? '' : String(val); s.onpick = (v) => { s.value = String(v); onch(String(v), s); }; return s; },
    setS2(v) { state.s2 = v; }, persist() { api.persisted++; }, computeStage2() { api.computed++; } };
  const head = node('head'); head.appendChild = (s) => { setTimeout(() => s.onload && s.onload(), 0); return s; };   /* a script tag "loads" at once */
  const doc = { documentElement: { lang: o.lang || 'en' }, head, body: node('body'), listeners: {}, createElement: (t) => node(t), addEventListener(k, f) { doc.listeners[k] = f; },
    querySelector: (q) => { const top = opened[opened.length - 1]; if (!top) return null; if (q === '.ob-ov') return top; const c = { '.fv-vault': /\bfv-vault\b/, '.fv-guide': /\bfv-guide\b/ }[q]; return c ? all(top).find(x => c.test(x.className)) || null : null; }, visibilityState: 'visible' };
  const subtle = { encrypt: (a, k, u8) => Promise.resolve(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length)), decrypt: (a, k, u8) => Promise.resolve(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length)) };
  const win = { document: doc, navigator: { storage: { getDirectory: () => Promise.resolve(opfsRoot), persisted: () => Promise.resolve(false) } },
    crypto: { subtle, getRandomValues: (a) => a }, RORLabs: { _: I, engine: { s2Tables: o.tables || ['credit', 'chronic', 'coverage', 'workClass', 'tenure', 'carIns', 'priorCrash', 'ui'] }, openSetup() { api.setups++; }, openUnlock() { api.setups++; } },
    ROROcr: { toText(f) { ocrCalls.push(f.name); return o.ocrFails ? Promise.reject(new Error('ocr-load')) : Promise.resolve(o.ocrText || ''); } },
    open(u, t, f) { winOpened.push([u, t, f]); }, showDirectoryPicker: () => (o.pickFails ? Promise.reject(Object.assign(new Error('refused'), { name: o.pickFails })) : Promise.resolve(api.parent)),
    Object, JSON, Math, Date, Array, Promise, Uint8Array, TextEncoder, TextDecoder, Set, String, Number, isFinite, isNaN, parseFloat, setTimeout, RegExp, Error, File: function (parts, name) { return file(name, parts[0]); } };
  win.window = win; win.crypto.subtle = subtle;
  vm.createContext(win);
  vm.runInContext('var crypto=window.crypto,navigator=window.navigator,document=window.document,indexedDB=undefined;', win);
  vm.runInContext(readSrc, win); vm.runInContext(filesSrc, win);
  api.R = win.RORFiles; api.F = win.RORFiles._test; api.doc = doc; api.win = win;
  api.parent = folder('', folderWrites, folderRemoved);
  api.last = () => opened[opened.length - 1];
  api.saved = () => (stored['ror-files'] ? JSON.parse(Buffer.from(stored['ror-files'], 'base64').subarray(12).toString()) : null);
  return api;
}
const rec = (o) => Object.assign({ id: 'f1', name: 'score.pdf', size: 3, source: 'bureau', at: 1, how: 'file', values: {}, inFolder: false }, o);
const oldStore = (list) => Buffer.concat([Buffer.alloc(12), Buffer.from(JSON.stringify(list))]).toString('base64');

/* ---------------------------------------------------------------- what is kept, and where */
test('a new record keeps values only: nothing is written to browser storage', async () => {
  const p = setup();
  await p.F.saveRecord(rec({ values: { credit: 742 } }), file('score.pdf', 'RAW'), false);
  assert.deepEqual(p.opfsWrites, []); assert.deepEqual(p.folderWrites, []);
  assert.equal(p.saved().files[0].values.credit, 742);
});
test('with a linked folder and a yes, the original goes into the folder as it is', async () => {
  const p = setup(); await p.F.linkFolder(p.parent);
  await p.F.saveRecord(rec({}), file('score.pdf', 'RAW'), true);
  assert.deepEqual(p.folderWrites, [['StayWith records/score.pdf', 'RAW']]);
  assert.equal(p.saved().files[0].inFolder, true);
  await p.F.saveRecord(rec({ id: 'f2' }), file('score.pdf', 'RAW2'), true);
  assert.equal(p.folderWrites[1][0], 'StayWith records/score (2).pdf', 'an original already there is not overwritten');
});
test('a new link makes a StayWith records folder and no ROR-vault, no encrypted copy, no manifest.enc', async () => {
  const p = setup(); await p.F.linkFolder(p.parent); await p.F.saveRecord(rec({}), file('a.pdf', 'x'), false);
  assert.deepEqual(p.parent.made, ['StayWith records']);
  assert.deepEqual(p.parent.dirs['StayWith records'].made, []);
  assert.ok(!p.folderWrites.some(w => /\.enc$/.test(w[0])));
  assert.ok(!/manifest\.enc/.test(filesSrc.replace(/\/\*[\s\S]*?\*\//g, '')), 'the code no longer names a manifest file');
});
test('the saved record holds no words from the document', async () => {
  const p = setup();
  await p.F.saveRecord(rec({ values: { credit: 742 }, from: 'FICO Score 742', text: 'whole text', rows: [{ from: 'FICO' }] }), null, false);
  const saved = JSON.stringify(p.saved());
  assert.ok(!/FICO|whole text/.test(saved)); assert.ok(/"credit":742/.test(saved));
  assert.deepEqual(Object.keys(p.saved().files[0]).sort(), ['at', 'how', 'id', 'inFolder', 'name', 'size', 'source', 'values']);
});
test('a skipped file is remembered and not offered again', async () => {
  const p = setup(); await p.F.linkFolder(p.parent);
  const dir = p.parent.dirs['StayWith records']; dir.files['old.png'] = new Uint8Array(10); dir.files['new.pdf'] = new Uint8Array(4);
  await p.F.skipFile('old.png', 10);
  assert.equal(p.F.isKnown('old.png', 10), true); assert.equal(p.F.isKnown('new.pdf', 4), false);
  eq((await p.F.scan()).map(f => f.name), ['new.pdf']);
  assert.deepEqual(p.saved().skipped, ['old.png|10']);
});
test('records saved the old way are still listed, and reading one again keeps its browser copy', async () => {
  const old = [{ id: 'fold', name: 'w2.txt', size: 5, type: 'txt', source: 'tax_income', at: 5, values: { annualIncome: 50000 }, stored: true }];
  const body = Buffer.concat([Buffer.alloc(12), Buffer.from('1 Wages, tips, other compensation 62,400.00')]);
  const p = setup({ stored: { 'ror-files': oldStore(old) }, opfs: { 'fold.enc': new Uint8Array(body) } });
  p.R.open(); await tick();
  assert.ok(text(p.last()).includes('w2.txt'));
  await press(p.last(), 'Read again'); await tick();
  assert.equal(p.F.last().rows.find(r => r.field === 'annualIncome').value, 62400);
  await p.F.last().save(false); await tick();
  assert.deepEqual(p.opfsRemoved, []);
  assert.equal(p.saved().files.length, 1); assert.equal(p.saved().files[0].stored, true); assert.equal(p.saved().files[0].values.annualIncome, 62400);
});
test('deleting a record removes the numbers, never a file in the visitor’s folder', async () => {
  const p = setup(); await p.F.linkFolder(p.parent); await p.F.saveRecord(rec({}), file('score.pdf', 'RAW'), true);
  p.R.open(); await tick(); await press(p.last(), 'Delete'); await tick();
  assert.deepEqual(p.saved().files, []); assert.deepEqual(p.folderRemoved, []);
});
test('the backup carries the record list and restore brings it back', () => {
  const dl = onboard.slice(onboard.indexOf('function downloadBackup('), onboard.indexOf('function restoreBackup('));
  assert.ok(dl.includes("files:ls('ror-files')||null"));
  const rs = onboard.slice(onboard.indexOf('function restoreBackup('), onboard.indexOf('function restoreBackup(') + 3000);
  assert.equal(rs.split("ls('ror-files',d.files);").length - 1, 2, 'both the locked and the plain backup');
});
test('the Korean catalogue, rules and provider links in the file are unchanged', () => {
  const cut = (a, b) => { const i = filesSrc.indexOf(a), j = filesSrc.indexOf(b, i); assert.ok(i > -1 && j > -1, a); return filesSrc.slice(i, j); };
  assert.equal(sha(cut('var CAT = KO ? {', '\n  } : {')), 'a3d78235db96a2c797903860bcf445d68092490b7cd47d190cf090260e03fcb9');
  assert.equal(sha(cut('  function toNum(s)', '  /* ------------------------------------------------------------------ import flow')), '106d188e8459c12ba608ecb77398d86ce835f265ad5a0b65435e8b86038dffd7');
  assert.equal(sha(cut('  var URLS={', '  var certOpened')), '5df690b90010854faeef68c36a4a06c80140c481af540ebc6acde6c79fad3742');
});
test('the page loads the reading rules before the vault', () => {
  const list = /data-load="([^"]+)"/.exec(page)[1];
  assert.ok(list.indexOf('/assets/ror-read.js') > -1 && list.indexOf('/assets/ror-read.js') < list.indexOf('/assets/ror-files.js'));
  assert.ok(list.indexOf('/assets/ror-ocr.js') > -1);
});

/* ---------------------------------------------------------------- three ways in */
test('pasted text goes through the same reader; the record is named "Pasted text" and keeps no file', async () => {
  const p = setup();
  p.R.addText('Your FICO Score 8 is 742'); await tick();
  const m = p.F.last(); assert.equal(m.rows.find(r => r.field === 'credit').value, 742);
  await m.save(false); await tick();
  assert.equal(p.state.s2.credit, 742);
  const r = p.saved().files[0]; assert.deepEqual([r.name, r.how, r.inFolder, r.source], ['Pasted text', 'paste', false, 'bureau']);
  assert.ok(!/FICO/.test(JSON.stringify(p.stored)));
});
test('without a lock, paste and screenshot lead to making one, and nothing is applied', async () => {
  const p = setup({ key: null });
  p.R.addText('FICO Score 742'); p.R.addImage(file('shot.png', 'x'), 'shot.png'); await tick();
  assert.equal(p.setups, 2); assert.equal(p.state.s2, null); assert.deepEqual(p.ocrCalls, []); assert.equal(p.F.last(), null);
});
test('a picture is not read until the visitor says so, and the first time the download is announced', async () => {
  const p = setup({ ocrText: 'VantageScore 715' });
  p.R.importFiles([file('shot.png', 'x')]); await tick();
  assert.deepEqual(p.ocrCalls, []);
  assert.ok(/about 7 MB/.test(text(p.last())));
  await press(p.last(), 'Read this image'); await tick();
  assert.deepEqual(p.ocrCalls, ['shot.png']);
  const row = p.F.last().rows.find(r => r.field === 'credit');
  assert.deepEqual([row.value, row.check], [715, 'image']);
  assert.ok(/Check each digit/.test(text(p.last())));
  p.R.importFiles([file('shot2.png', 'x')]); await tick();
  assert.ok(!/about 7 MB/.test(text(p.last())), 'said once');
});
test('when the picture cannot be read the confirm screen opens empty with the plain message', async () => {
  const p = setup({ ocrFails: true });
  p.R.addImage(file('shot.png', 'x'), 'shot.png'); await tick(); await press(p.last(), 'Read this image'); await tick();
  assert.ok(text(p.last()).includes('Couldn’t read this image. Paste the text or enter the numbers yourself.'));
  assert.ok(p.F.last().rows.every(r => r.value === '' || r.value == null));
});
test('a skipped picture from the folder is not offered again', async () => {
  const p = setup(); await p.F.linkFolder(p.parent);
  p.parent.dirs['StayWith records'].files['shot.png'] = new Uint8Array(3);
  const found = await p.F.scan(); p.R.importFiles(found, { fromFolder: true }); await tick();
  await press(p.last(), 'Skip'); await tick();
  eq(await p.F.scan(), []);
});
test('pasting into the open vault reads a picture or text; pasting elsewhere does nothing', async () => {
  const p = setup(); const ev = (o) => ({ clipboardData: o, preventDefault() {}, target: { tagName: 'DIV' } });
  p.doc.listeners.paste(ev({ items: [], getData: () => 'FICO Score 742' })); await tick();
  assert.equal(p.F.last(), null, 'no vault on screen');
  p.R.open(); await tick();
  p.doc.listeners.paste(ev({ items: [], getData: () => 'FICO Score 742' })); await tick();
  assert.equal(p.F.last().rows.find(r => r.field === 'credit').value, 742);
});

/* ---------------------------------------------------------------- the confirm screen */
const model = (p, textIn, src, how, rows) => p.F.model({ name: 'x', size: 1, how: how || 'file', file: null }, { text: textIn, rows: rows || null }, src);
const row = (m, f) => m.rows.find(r => r.field === f);

test('each value shows the words it came from, as text and never as markup', async () => {
  const p = setup(); const m = model(p, '<img src=x onerror=alert(1)> FICO Score 742', 'bureau');
  const n = p.F.rowNode(row(m, 'credit'), m);
  assert.ok(!/<img/i.test(html(n)), html(n)); assert.ok(text(n).includes('<img src=x onerror=alert(1)>'));
  assert.ok(text(n).includes('Read from:'));
});
test('a file name with markup in it is shown as text', async () => {
  const p = setup(); p.R.importFiles([file('<b onclick=x>.txt', 'FICO Score 742')]); await tick();
  assert.ok(!/<b onclick/.test(html(p.last())));
});
test('a guess is not applied until the visitor confirms or changes it', async () => {
  const p = setup(); const m = model(p, 'Member ID 1 Medicaid plan', 'health_ins');
  assert.deepEqual([row(m, 'coverage').value, row(m, 'coverage').check], [1, 'guess']);
  eq(m.values(), {});
  m.touch('coverage', 1); eq(m.values(), { coverage: 1 });
  const n = p.F.rowNode(row(model(p, 'Member ID 1 Medicaid plan', 'health_ins'), 'coverage'), m);
  assert.ok(text(n).includes('Our best guess from the document. Please confirm.'));
});
test('an existing balance or income can be replaced or added to; other fields only replace', async () => {
  const p = setup({ s2: { deposits: 1000, credit: 700 } });
  const m = model(p, 'Ending balance $500.00 FICO Score 742', null);
  assert.equal(row(m, 'deposits').canAdd, true); assert.equal(row(m, 'credit').canAdd, false);
  assert.equal(m.values().deposits, 500);
  m.setMode('deposits', 'add'); assert.equal(m.values().deposits, 1500);
  m.setMode('credit', 'add'); assert.equal(m.values().credit, 742);
  const fresh = model(setup(), 'Ending balance $500.00', 'bank'); assert.equal(row(fresh, 'deposits').canAdd, false, 'nothing to add to');
});
test('the row shows what will change', async () => {
  const p = setup({ s2: { credit: 720 } }); const m = model(p, 'FICO Score 742', 'bureau');
  assert.ok(/Now 720/.test(text(p.F.rowNode(row(m, 'credit'), m))));
});
test('choice fields use the Stage 2 choices; coverage waits for Stage 1', async () => {
  const p = setup(); const m = model(p, 'Member ID 1', 'health_ins');
  assert.deepEqual(row(m, 'coverage').opts, S2_COV.young);
  assert.deepEqual(row(model(setup({ s1: { age: 70 } }), 'Medicare', 'health_ins'), 'coverage').opts, S2_COV.old);
  const none = setup({ s1: null }), w = row(model(none, 'Member ID 1', 'health_ins'), 'coverage');
  assert.equal(w.kind, 'wait'); assert.ok(text(none.F.rowNode(w, {})).includes('Answer Stage 1 first'));
  const car = row(model(p, 'Auto Policy', 'insurance'), 'carCover');
  eq(car.opts, [[0, 'Yes'], [1, 'No'], [2, 'I don’t drive']]);
});
test('chronic conditions: the words found are listed and nothing is preselected', async () => {
  const p = setup(); const m = model(p, 'Active problems: hypertension, diabetes', 'patient_portal'), r = row(m, 'chronic2');
  assert.equal(r.value, ''); eq(m.values(), {});
  const n = p.F.rowNode(r, m); assert.ok(text(n).includes('hypertension, diabetes')); assert.ok(text(n).includes('Count the conditions you are being treated for'));
  m.touch('chronic2', 1); eq(m.values(), { chronic2: 1 });
});
test('fields the Stage 2 form hides are hidden here too', async () => {
  const p = setup({ tables: ['chronic', 'coverage'] });
  assert.equal(row(model(p, 'FICO Score 742', null), 'credit'), undefined);
  assert.ok(row(model(p, 'Ending balance $5', null), 'deposits'));
});
test('changing the source reads again but keeps what the visitor typed', async () => {
  const p = setup(); const m = model(p, 'FICO Score 742 Ending balance $900', 'bureau');
  m.touch('credit', 750); m.setSource('bank');
  assert.equal(row(m, 'credit'), undefined); assert.equal(row(m, 'deposits').value, 900);
  m.setSource(''); assert.equal(row(m, 'credit').value, 750);
});
test('saving applies only confirmed values, merges into Stage 2 and keeps the applied numbers on the record', async () => {
  const p = setup({ s2: { tenure: 4, deposits: 100 } });
  const m = model(p, 'Ending balance $900', 'bank'); m.setMode('deposits', 'add');
  await m.save(false); await tick();
  assert.deepEqual(JSON.parse(JSON.stringify(p.state.s2)), { tenure: 4, deposits: 1000 });
  assert.deepEqual(p.saved().files[0].values, { deposits: 1000 }); assert.equal(p.persisted, 1);
});
test('use previous records computes with what was confirmed, not newest-per-field', async () => {
  const p = setup({ s2: { deposits: 1500 }, stored: { 'ror-files': oldStore([{ id: 'a', name: 'a', at: 1, values: { deposits: 1000 } }, { id: 'b', name: 'b', at: 2, values: { deposits: 500 } }]) } });
  p.R.open(); await tick(); await press(p.last(), 'Use previous records'); await tick();
  assert.equal(p.state.s2.deposits, 1500); assert.equal(p.computed, 1);
});

/* ---------------------------------------------------------------- guide, integrity, wording */
test('the PDF reader comes only from this site, and nothing in the vault loads from another server', () => {
  const code = filesSrc.replace(/\/\*[\s\S]*?\*\//g, '');
  eq(setup().F.pdfPaths, { main: '/assets/pdf/pdf.min.js', worker: '/assets/pdf/pdf.worker.min.js' });
  assert.ok(!/cdnjs|cloudflare|unpkg|jsdelivr/i.test(code), 'no CDN address');
  assert.ok(!/loadScript\(\s*['"]https?:/.test(code) && !/fetch\(/.test(code) && !/createObjectURL/.test(code), 'no outside script, no fetched worker');
  assert.ok(!/XLSX|xlsx\.full/.test(code), 'the old spreadsheet tool is gone');
});
/* stands in for the browser loading pdf.min.js: the script tag goes on the page, the library appears, onload fires */
function pdfStub(p, pagesText) {
  const seen = { scripts: [], docs: [], asked: [] };
  const lib = { GlobalWorkerOptions: {}, getDocument(opt) { seen.docs.push(opt); return { promise: Promise.resolve({ numPages: pagesText.length, destroy() { seen.destroyed = (seen.destroyed || 0) + 1; return Promise.resolve(); },
    getPage(n) { seen.asked.push(n); return Promise.resolve({ getTextContent: () => Promise.resolve({ items: [{ str: pagesText[n - 1], hasEOL: true }] }) }); } }) }; } };
  p.doc.head.appendChild = (n) => { if (n.tag === 'script') { seen.scripts.push({ src: n.src, type: n.type, integrity: n.integrity }); setTimeout(() => { p.win.pdfjsLib = lib; n.onload(); }, 0); } return n; };
  seen.lib = lib; return seen;
}
test('a PDF is read with the reader from this site: its worker is this site’s file and only the first 30 pages are read', async () => {
  const p = setup(), pages = []; for (let n = 1; n <= 40; n++) pages.push(n === 2 ? 'Your FICO Score 742 as of today' : 'page ' + n);
  const seen = pdfStub(p, pages);
  p.R.importFiles([file('report.pdf', '%PDF-1.4 x')]); await tick(); await tick(); await tick();
  eq(seen.scripts, [{ src: '/assets/pdf/pdf.min.js', type: 'module' }]);
  assert.equal(seen.lib.GlobalWorkerOptions.workerSrc, '/assets/pdf/pdf.worker.min.js');
  assert.equal(seen.docs.length, 1);
  const opt = Object.assign({}, seen.docs[0]); delete opt.data;
  eq(opt, { isEvalSupported: false, disableFontFace: true, enableXfa: false, useWasm: false, useWorkerFetch: false });
  assert.equal(seen.asked.length, 30); assert.equal(Math.max(...seen.asked), 30);
  const M = p.F.last(); M.setSource('bureau');
  assert.equal((M.rows.find(r => r.field === 'credit') || {}).value, 742);
});
test('when the PDF reader cannot be loaded the confirm screen opens empty with the plain message', async () => {
  const p = setup();
  p.doc.head.appendChild = (n) => { if (n.tag === 'script') setTimeout(() => n.onerror(new Error('net')), 0); return n; };
  p.R.importFiles([file('report.pdf', '%PDF-1.4 x')]); await tick(); await tick();
  assert.match(text(p.last()), /Couldn’t load the file reader/);
});
test('an Excel file is not opened: no tool is loaded, and the screen says to save it as CSV or paste the text', async () => {
  for (const name of ['balances.xlsx', 'old.xls']) {
    const p = setup(); let readIt = 0;
    p.R.importFiles([{ name, size: 2000, type: '', arrayBuffer() { readIt++; return Promise.resolve(new ArrayBuffer(8)); } }]); await tick(); await tick();
    assert.equal(readIt, 0, name + ' is not read');
    assert.equal(all(p.doc.head).filter(n => n.tag === 'script').length, 0);
    assert.match(text(p.last()), /Excel files can’t be read here\. Save the sheet as CSV and add that file, or paste the text\./);
  }
});
test('Excel is no longer among the file kinds the vault offers, scans for, or lists for a source', async () => {
  const code = filesSrc.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.match(code, /inp\.accept=images\?'image\/png,image\/jpeg,image\/webp':'\.pdf,\.csv,\.json,\.txt,\.xml,\.png,\.jpg,\.jpeg,\.webp'/);
  const p = setup(); await p.F.linkFolder(p.parent);
  const dir = p.parent.dirs['StayWith records']; dir.files['a.xlsx'] = new Uint8Array(4); dir.files['b.xls'] = new Uint8Array(4); dir.files['c.csv'] = new Uint8Array(4);
  eq((await p.F.scan()).map(f => f.name), ['c.csv']);
  p.R.sources.forEach(s => assert.ok(s.types.indexOf('xlsx') < 0 && s.types.indexOf('xls') < 0, s.id));
});
test('the English provider list opens each official page in a new tab without an opener', async () => {
  const p = setup(); p.R.cert(); await tick();
  const irs = all(p.last()).filter(x => x.tag === 'button' && text(x) === 'Open in new tab');
  assert.ok(irs.length >= 3); irs[0].onclick();
  assert.equal(p.winOpened[0][0], 'https://www.irs.gov/payments/online-account-for-individuals'); assert.match(p.winOpened[0][2], /noopener/);
  assert.ok(text(p.last()).includes('Form W-2'));
});
test('the vault says where the records stay', async () => {
  const p = setup(); p.R.open(); await tick();
  assert.ok(text(p.last()).includes('Your records stay in your own folder. We read them on this device and keep only the numbers you confirm.'));
  ['Add a file', 'Paste text', 'Add a screenshot'].forEach(b => assert.ok(button(p.last(), b), b));
});
test('new wording gives no advice', () => {
  const en = filesSrc.slice(filesSrc.indexOf('\n  } : {')) + readSrc;
  assert.ok(!/you should|we recommend/i.test(en));
  assert.ok(!/\bbest\b(?! guess)/i.test(en));
});
test('the privacy page says what reading a record does, in the source and in the built page', () => {
  const src = fs.readFileSync(path.join(__dirname, '../legal/privacy.html'), 'utf8'), built = read('privacy.html');
  [src, built].forEach((p) => {
    assert.ok(p.includes('Records you hand over as a file, as pasted text or as a screenshot are read on your device and are not sent to our server.'));
    assert.ok(p.includes('only the numbers you confirm and the file name are kept'));
    assert.ok(p.includes('The tools that read PDF files and screenshots are downloaded from this site.'));
    assert.ok(!/cdnjs|spreadsheet/i.test(p), 'no reader tool comes from another company any more');
    assert.match(p, /<(b|strong)>Google Fonts and jsDelivr<\/\1> deliver fonts and icons\. They receive your IP address and browser details, as any website host does\./);
    assert.ok(!p.includes('Imported files are read in your browser.'));
  });
});

/* ---------------------------------------------------------------- found in review */
test('deleting a record: the screen says the applied numbers stay in Stage 2', async () => {
  const p = setup(); await p.F.saveRecord(rec({ values: { credit: 742 } }), null, false);
  p.R.open(); await tick();
  assert.match(text(p.last()), /already applied stay in Stage 2/);
  assert.ok(!/removes its numbers/.test(filesSrc));
});
test('coming back to the tab does not replace a confirm screen that is open', async () => {
  const p = setup(); await p.F.linkFolder(p.parent);
  p.parent.dirs['StayWith records'].files['new.txt'] = new Uint8Array(Buffer.from('FICO Score 701'));
  p.R.cert(); await tick();
  const go = all(p.last()).find(x => x.tag === 'button' && /\bnv sm\b/.test(x.className)); assert.ok(go, 'a provider button'); go.onclick();
  p.R.addText('Your FICO Score 8 is 742'); await tick();
  const before = p.opened.length, model = p.F.last();
  p.doc.listeners.visibilitychange(); await tick(); await tick();
  assert.equal(p.opened.length, before, 'no new screen'); assert.equal(p.F.last(), model);
  p.R.open(); await tick(); const n = p.opened.length;
  p.doc.listeners.visibilitychange(); await tick(); await tick();
  assert.ok(p.opened.length > n, 'on the vault screen the new download is picked up');
});
test('reset drops the cached list, and restore and lock call it', async () => {
  const p = setup(); await p.F.saveRecord(rec({ name: 'old.pdf' }), null, false);
  p.stored['ror-files'] = oldStore({ files: [rec({ id: 'r9', name: 'restored.pdf' })], skipped: [] });
  p.R.reset(); p.R.open(); await tick();
  assert.match(text(p.last()), /restored\.pdf/); assert.ok(!/old\.pdf/.test(text(p.last())));
  const rs = onboard.slice(onboard.indexOf('function restoreBackup('), onboard.indexOf('function restoreBackup(') + 3000);
  assert.match(rs, /RORFiles\.reset\(\)/);
  assert.match(onboard.slice(onboard.indexOf('function vaultLock('), onboard.indexOf('function vaultLock(') + 400), /RORFiles\.reset\(\)/);
});
test('a restored record list is taken only when it is a base64 string, and a bad stored one does not stop the vault', async () => {
  const rs = onboard.slice(onboard.indexOf('function restoreBackup('), onboard.indexOf('function restoreBackup(') + 3000);
  assert.ok(!rs.includes("if(d.files)ls('ror-files',d.files);"), 'not written unchecked');
  assert.equal(rs.split('okFiles(d.files)').length - 1, 2);
  const p = setup({ stored: { 'ror-files': 12345 } });
  assert.doesNotThrow(() => p.R.open()); await tick();
  assert.match(text(p.last()), /No records yet/);
});
test('a stored list with broken entries shows the good ones and nothing else', async () => {
  const raw = '{"files":[null,7,{"name":5},{"id":"a","name":"ok.pdf","at":1,"values":{"constructor":1,"credit":700,"deposits":"x"}}],"skipped":[3,"a|1"]}';
  const p = setup({ stored: { 'ror-files': Buffer.concat([Buffer.alloc(12), Buffer.from(raw)]).toString('base64') } });
  p.R.open(); await tick();
  const t = text(p.last());
  assert.match(t, /ok\.pdf/); assert.match(t, /Credit score 700/); assert.ok(!/constructor|function/.test(t));
  eq(p.R.manifest(), [{ id: 'a', name: 'ok.pdf', size: 0, source: null, at: 1, how: 'file', values: { credit: 700 }, inFolder: false }]);
});
test('a file too large to read is refused before it is opened', async () => {
  const p = setup(); let readIt = 0;
  p.R.importFiles([{ name: 'big.pdf', size: 60 * 1024 * 1024, type: '', arrayBuffer() { readIt++; return Promise.resolve(new ArrayBuffer(0)); } }]); await tick();
  assert.equal(readIt, 0); assert.match(text(p.last()), /too large/i);
  assert.equal(p.F.limits.pdf, 50 * 1024 * 1024); assert.equal(p.F.limits.sheet, 10 * 1024 * 1024); assert.equal(p.F.limits.text, 2 * 1024 * 1024); assert.equal(p.F.limits.chars, 500000);
});
test('only the first part of a very long text is read', async () => {
  const p = setup();
  p.R.addText('x'.repeat(500001) + ' FICO Score 742'); await tick();
  assert.equal((p.F.last().rows.find(r => r.field === 'credit') || {}).value || '', '');
});
test('the PDF reader is told not to build code from the file', () => {
  assert.match(filesSrc, /getDocument\(\{data:u8,isEvalSupported:false,disableFontFace:true,enableXfa:false,useWasm:false,useWorkerFetch:false\}\)/);
});
test('copying the original into the folder is off until the visitor ticks it', async () => {
  const p = setup(); await p.F.linkFolder(p.parent);
  p.R.importFiles([file('score.txt', 'Your FICO Score 8 is 742')]); await tick(); await tick();
  const box = all(p.last()).find(x => x.tag === 'input' && x.type === 'checkbox'); assert.ok(box, 'the copy box');
  assert.equal(!!box.checked, false);
});
test('a negative number typed on the confirm screen is not applied', async () => {
  const p = setup();
  p.R.addText('Ending balance $100.00'); await tick();
  const m = p.F.last(); m.touch('deposits', '-50');
  assert.equal(m.values().deposits, undefined);
  m.touch('deposits', '250'); assert.equal(m.values().deposits, 250);
});

/* ---------------------------------------------------------------- hardening: a CSV is read by our own small parser, with no outside tool */
test('our CSV parser keeps commas, quotes and line breaks that sit inside quoted cells', () => {
  const { F } = setup();
  eq(F.csvRows('Date,Description,Balance\r\n11/30/2026,"Coffee, tea","2,500.10"\r\n11/15/2026,"She said ""hi""",1800\n11/01/2026,"two\nlines",1000\n'),
    [['Date', 'Description', 'Balance'], ['11/30/2026', 'Coffee, tea', '2,500.10'], ['11/15/2026', 'She said "hi"', '1800'], ['11/01/2026', 'two\nlines', '1000']]);
  eq(F.csvRows('a;b;c\n1;"x;y";3'), [['a', 'b', 'c'], ['1', 'x;y', '3']]);
  eq(F.csvRows('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
  eq(F.csvRows(''), []);
  eq(F.csvRows('a,b\n\n1,2\n'), [['a', 'b'], ['1', '2']]);
  eq(F.csvRows('a,"unclosed'), [['a', 'unclosed']]);
});
test('our CSV parser stops at the row limit', () => {
  const { F } = setup();
  assert.equal(F.csvRows(new Array(F.limits.rows + 500).join('1,2\n')).length, F.limits.rows);
});
test('adding a CSV file reads it without loading any script', async () => {
  const p = setup();
  p.R.importFiles([file('statement.csv', '﻿Date,Description,Balance\n11/30/2026,y,"2,500.10"\n11/01/2026,x,"1,000.00"\n')]); await tick(); await tick();
  assert.equal(all(p.doc.head).filter(n => n.tag === 'script').length, 0, 'no reader script is fetched for a CSV');
  const M = p.F.last(); M.setSource('bank');
  assert.equal((M.rows.find(r => r.field === 'deposits') || {}).value, 2500);
});

/* ---------------------------------------------------------------- found in the review of the hardening */
test('a file that is not opened (Excel, or over the size limit) is not offered for copying into the folder either', async () => {
  for (const f of [{ name: 'balances.xlsx', size: 2000 }, { name: 'big.pdf', size: 60 * 1024 * 1024 }]) {
    const p = setup(); await p.F.linkFolder(p.parent); let readIt = 0;
    p.R.importFiles([Object.assign({ type: '', arrayBuffer() { readIt++; return Promise.resolve(new ArrayBuffer(8)); } }, f)]); await tick(); await tick();
    assert.equal(all(p.last()).filter(x => x.tag === 'input' && x.type === 'checkbox').length, 0, f.name + ': no copy box');
    await press(p.last(), 'Apply to Stage 2'); await tick();
    assert.equal(readIt, 0, f.name + ' is never read'); assert.deepEqual(p.folderWrites, []);
  }
});
test('our CSV parser: the separator is counted outside quotes, and an old-Mac line ending still ends a row', () => {
  const { F } = setup();
  eq(F.csvRows('"Name, Inc, Ltd";Balance\n"A, B";10'), [['Name, Inc, Ltd', 'Balance'], ['A, B', '10']]);
  eq(F.csvRows('a,b\r1,2\r3,4'), [['a', 'b'], ['1', '2'], ['3', '4']]);
});
test('after a PDF is read its document is closed, so the reader lets go of the file', async () => {
  const p = setup(), seen = pdfStub(p, ['Your FICO Score 742']);
  p.R.importFiles([file('report.pdf', '%PDF-1.4 x')]); await tick(); await tick(); await tick();
  assert.equal(seen.destroyed, 1);
});

/* ---------------------------------------------------------------- found with sample documents (2026-12-06) */
test('a folder that cannot be linked is said so; closing the picker says nothing', async () => {
  const p = setup({ pickFails: 'NotAllowedError' });
  p.R.open(); await tick(); await press(p.last(), 'Link a folder'); await tick();
  assert.ok(p.toasts.some(t => /Couldn’t link that folder/.test(t)), 'toasts: ' + p.toasts.join(' | '));
  const q = setup({ pickFails: 'AbortError' });
  q.R.open(); await tick(); await press(q.last(), 'Link a folder'); await tick();
  assert.deepEqual(q.toasts, []);
});
test('the folder hint does not send the visitor to a folder browsers refuse', async () => {
  const p = setup(); p.R.open(); await tick();
  const t = text(p.last());
  assert.ok(!/for example Documents\)/.test(t)); assert.match(t, /a new folder inside Documents/);
});
test('a PDF with text but no values points to a screenshot', async () => {
  const p = setup();
  p.win.pdfjsLib = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: () => Promise.resolve({ getTextContent: () => Promise.resolve({ items: [{ str: 'Sample W-2. To read a brief description of a box, move your mouse pointer over a box in the sample form. '.repeat(3), hasEOL: true }] }) }) }) }) };
  p.R.importFiles([file('w2.pdf', '%PDF-1.4 x')]); await tick(); await tick(); await tick();
  assert.match(text(p.last()), /numbers are in a picture.*screenshot/i);
});
