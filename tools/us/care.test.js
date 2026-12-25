/* Run: node --test tools/us — the calm cards: their sources, pictures and what they may and may not say */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');
const C = require('../../site/assets/ror-care.js');

const SITE = path.join(__dirname, '../../site'), PAGES = ['index.html'], LANGS = ['en'];
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const code = read('assets/ror-care.js'), AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];

const ARTS = C.CARE.flatMap(c => c.art);

test('each of the nine areas has one card with every sentence it needs', () => {
  assert.deepEqual(C.CARE.map(c => c.area), AREAS);
  for (const c of C.CARE) for (const l of LANGS) {
    for (const k of ['todo', 'why', 'limit']) assert.ok(c[l][k], c.id + ' ' + l + ' ' + k);
    assert.equal(c.art.length, 4, c.id);
    for (const a of c.art) for (const k of ['artist', 'title', 'year', 'look', 'alt']) assert.ok(a[l][k], a.img + ' ' + l + ' ' + k);
  }
  assert.equal(new Set(ARTS.map(a => a.met)).size, 36, 'no painting is used twice');
  assert.equal(C.careFor('M0'), null);
});
test('pictures are served from this site, small, and with their true size', () => {
  for (const c of ARTS) {
    assert.match(c.img, /^\/assets\/care\/[a-z]+\.jpg$/);
    const b = fs.readFileSync(path.join(SITE, c.img)); assert.equal(b.readUInt16BE(0), 0xFFD8); assert.ok(b.length < 120 * 1024, c.img);
    let i = 2; while (!(b[i + 1] >= 0xC0 && b[i + 1] <= 0xC3)) i += 2 + b.readUInt16BE(i + 2);
    assert.deepEqual([b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)], [c.w, c.h], c.img);
  }
});
test('each card is in the source record with its study, its painting and the licence', () => {
  const rows = fs.readFileSync(path.join(__dirname, '../../docs/care-sources.md'), 'utf8').split('\n');
  for (const c of C.CARE) {
    const row = rows.find(r => r.startsWith('| ' + c.id + ' |'));
    assert.ok(row && row.includes(c.doi) && row.includes(c[LANGS[0]].todo) && row.includes('CC0'), c.id);
    for (const a of c.art) assert.ok(rows.some(r => r.startsWith('| ' + a.img.split('/').pop() + ' | ' + c.area + ' |') && r.includes(C.metUrl(a.met)) && r.includes('CC0')), a.img);
  }
});
test('no card promises a lower index or borrows the unproven claims made about the books', () => {
  const words = JSON.stringify([C.CARE, C.WORDS]);
  assert.ok(!/lower your index|ten years|25%|cure/i.test(words));
  assert.ok(!/—/.test(words));
  for (const l of LANGS) assert.ok(C.WORDS[l].noChange && C.WORDS[l].books);
});
test('the mind card sends people to the crisis line first, the driving card says not to look while driving', () => {
  for (const l of LANGS) { assert.match(C.careFor('M8')[l].safe, /988/); assert.match(C.careFor('M3')[l].safe, /while you drive/); }
});

function node(tag, cls, html) { return { tag, className: cls || '', innerHTML: html || '', children: [], attrs: {}, set textContent(v) { this.innerHTML = String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'); this.children = []; }, appendChild(c) { this.children.push(c); return c; }, setAttribute(k, v) { this.attrs[k] = v; } }; }
const text = (n) => (n.innerHTML + ' ' + n.children.map(text).join(' ')).replace(/<[^>]*>/g, ' ');
const all = (n, tag) => (n.tag === tag ? [n] : []).concat(...n.children.map(c => all(c, tag)));
function load(lang, src) {
  const added = [], script = src || code, win = { document: { documentElement: { lang } }, RORLabs: { _: { el: node } }, RORActions: { addItem: x => added.push(x) } };
  win.window = win; vm.runInNewContext(script, win); return { care: win.RORCare, added };
}
test('the card shows the picture, the action and safe links, and adds one item to the list', () => {
  for (const l of LANGS) for (const c of C.CARE) {
    const p = load(l), b = p.care.block(c.area), img = all(b, 'img')[0], now = C.artAt(c, Date.now());
    assert.equal(img.src, now.img); assert.equal(img.loading, 'lazy'); assert.ok(img.alt.includes(now[l].title) && img.alt.includes(now[l].alt));
    assert.ok(all(b, 'a').length === 4 && all(b, 'a').every(a => /^https:\/\/(doi\.org|www\.metmuseum\.org)\//.test(a.href) && a.rel === 'noopener'));
    assert.ok(text(b).includes(c[l].todo) && text(b).includes(C.WORDS[l].noChange));
    all(b, 'button')[1].onclick();
    assert.deepEqual(JSON.parse(JSON.stringify(p.added)), [{ id: c.id, kind: 'check', title: c[l].todo, area: c.area }]);
    img.onerror(); const see = all(b, 'div').find(d => d.className === 'rc-see'); assert.ok(text(see).includes(C.WORDS[l].fail) && !text(see).includes(now[l].look) && text(b).includes(c[l].todo));
    all(b, 'button')[0].onclick(); assert.equal(all(b, 'img').length, 1, 'the next painting shows after a failed one');
  }
  assert.equal(load(LANGS[0]).care.block('M0'), null);
});
test('the area window draws the card right after the official checks, and each page loads the script', () => {
  const risk = read('assets/ror-risk.js'), a = risk.indexOf('RORActions.areaBlock(k)'), b = risk.indexOf('RORCare.block(k)');
  assert.ok(a > 0 && b > a && b < risk.indexOf('L.srcT', a));
  for (const f of PAGES) assert.match(read(f), /ror-actions\.js\?v=(\w+)\|.*\/assets\/ror-care\.js\?v=\1\|\/assets\/ror-risk\.js\?v=\1/, f);
});
test('a new painting comes every Monday and all four come round', () => {
  const mon = new Date(2026, 11, 28, 0, 0, 1).getTime(), day = 86400000, c = C.careFor('M8');
  assert.equal(C.weekNo(mon + 6 * day), C.weekNo(mon)); assert.equal(C.weekNo(mon - 2000), C.weekNo(mon) - 1);
  assert.equal(new Set([0, 1, 2, 3].map(i => C.artAt(c, mon + i * 7 * day).img)).size, 4);
  assert.equal(C.artAt(c, mon + 28 * day), C.artAt(c, mon));
});
test('Monday is Monday in every time zone, also when the clocks change', () => {
  const src = 'const C=require(' + JSON.stringify(path.join(SITE, 'assets/ror-care.js')) + ');let bad=0;for(let i=0;i<800;i++){const a=new Date(2026,0,1+i,0,0,5),b=new Date(2026,0,1+i,23,59,55),p=new Date(2026,0,i,12);' +
    'if(C.weekNo(a)!==C.weekNo(b)||(C.weekNo(a)-C.weekNo(p))!==(a.getDay()===1?1:0))bad++}console.log(bad+" "+new Date(2026,6,1).getTimezoneOffset())';
  for (const [TZ, off] of [['Asia/Seoul', -540], ['America/New_York', 240], ['Pacific/Honolulu', 600], ['UTC', 0]])
    assert.equal(execFileSync(process.execPath, ['-e', src], { env: { ...process.env, TZ } }).toString().trim(), '0 ' + off, TZ);
});
test('the button shows the other paintings one by one and its link follows', () => {
  for (const l of LANGS) {
    const b = load(l).care.block('M4'), next = all(b, 'button')[0], seen = [];
    for (let i = 0; i < 4; i++) {
      const img = all(b, 'img'); assert.equal(img.length, 1); seen.push(img[0].src);
      const a = C.careFor('M4').art.find(x => x.img === img[0].src);
      assert.ok(text(b).includes(a[l].look) && text(b).includes((i + 1) + '/4') && all(b, 'span')[0].innerHTML.includes(a[l].title) && all(b, 'a').some(x => x.href === C.metUrl(a.met)));
      next.onclick();
    }
    assert.equal(new Set(seen).size, 4); assert.equal(all(b, 'img')[0].src, seen[0]);
  }
});
test('every text on the card is escaped', () => {
  const bad = '<img src=x onerror=1>', src = code.replace(/(artist|title|year|look|alt|week|other|next|more|fail|rotate|todo|why|limit|safe|head|lead|noChange|books): '(?:[^'\\]|\\.)*'/g, "$1: '" + bad + "'");
  const flat = (n) => n.innerHTML + n.children.map(flat).join('');
  for (const l of LANGS) { const h = flat(load(l, src).care.block('M8')); assert.ok(h.includes('&lt;img') && !h.includes('<img')); }
});
test('a card goes into the real list once and, when done, counts for this week', () => {
  const A = require('../../site/assets/ror-actions.js'), S = require('../../site/assets/ror-streak.js'), now = Date.UTC(2026, 11, 25, 3);
  for (const c of C.CARE) {
    const item = { id: c.id, kind: 'check', title: c[LANGS[0]].todo, area: c.area }, one = A.add([], item);
    assert.ok(one.added && !A.add(one.list, item).added);
    const list = A.normalize(JSON.parse(JSON.stringify(A.setDone(one.list, c.id, true, now))));
    assert.equal(list[0].area, c.area); assert.equal(list[0].kind, 'check');
    assert.equal(S.settle(S.normalize(null), list, now).s.weeks.length, 1, c.id);
  }
});
