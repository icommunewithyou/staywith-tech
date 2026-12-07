'use strict';
/* ror-family.js: what the family panel sends and what it shows. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const FILE = path.join(SITE, 'assets/ror-family.js');
const load = () => require(FILE);

test('the account card opens the family panel', () => {
  const account = read('assets/ror-account.js');
  assert.match(account, /RORFamily\.panel\(\)/);
  assert.match(account, /family:'가족'/);
  assert.match(account, /family:'Family'/);
  for (const page of ['index.html']) assert.match(read(page), /ror-family\.js\?v=/, page);
});

test('a score is sent only when kept on the server', () => {
  const { snapOf } = load();
  assert.strictEqual(snapOf({ synced: null, r1: { idx: 61.6, top: ['M1', 'M2', 'M3', 'M4'] } }), null);
  assert.deepStrictEqual(snapOf({ synced: { t: 1 }, r1: { idx: 61.6, top: ['M1', 'M2', 'M3', 'M4'] } }), { score: 62, top: ['M1', 'M2', 'M3'] });
  assert.deepStrictEqual(snapOf({ synced: { t: 1 }, r1: { idx: 10, top: ['M9'] }, r2: { idx: 40.2, top: ['M4', 'M5'] } }), { score: 40, top: ['M4', 'M5'] });
  assert.strictEqual(snapOf({ synced: { t: 1 } }), null);
});

test('sent again only when what the server keeps for me differs, or is from another day', () => {
  const { needsSnap } = load();
  const D = '2026-12-08', me = (items, kept) => Object.assign({ me: true, items }, kept || {});
  assert.strictEqual(needsSnap(me({ score: true }, { score: { idx: 62, day: D } }), { score: 62 }, D), false);
  assert.strictEqual(needsSnap(me({ score: true }, { score: { idx: 62, day: D } }), { score: 63 }, D), true);
  assert.strictEqual(needsSnap(me({ score: true }, { score: { idx: 62, day: '2026-12-07' } }), { score: 62 }, D), true);
  assert.strictEqual(needsSnap(me({ score: false }), { score: 63 }, D), false);
  assert.strictEqual(needsSnap(me({ score: true }), { score: 63 }, D), true);            /* nothing kept: after turning on, or rejoining */
  assert.strictEqual(needsSnap(me({ top: true }, { top: { mods: ['M1'], day: D } }), { top: ['M1'] }, D), false);
  assert.strictEqual(needsSnap(me({ top: true }, { top: { mods: ['M1'], day: D } }), { top: ['M2'] }, D), true);
  assert.strictEqual(needsSnap(me({ top: true }), { score: 5 }, D), false);
  assert.strictEqual(needsSnap(null, { score: 63 }, D), false);
  assert.strictEqual(needsSnap(me({ score: true }), null, D), false);
});

test('rows show only what came back, and what a member turned on', () => {
  const { rowsOf } = load();
  const view = { family: { max: 6, invites: 0, device: { on: false }, members: [
    { id: 'me1', me: true, creator: true, joined: 1, items: { alerts: true, score: false, top: true } },
    { id: 'mom', me: false, creator: false, joined: 2, items: { alerts: true, score: true, top: true },
      score: { idx: 62, band: 'watch', day: '2026-12-05' }, top: { mods: ['M3', 'M4', 'M1'], day: '2026-12-05' } },
    { id: 'bro', me: false, creator: false, joined: 3, items: { alerts: false, score: false, top: true }, top: { mods: ['M1'], day: '2026-12-05' } }
  ] } };
  const rows = rowsOf(view, { mom: '엄마' }, 'ko');
  const text = rows.map((r) => r.who + '|' + r.line).join('\n');
  assert.match(text, /엄마\|.*큰 위험: 교통, 돈, 건강/);
  assert.ok(!/bro\|.*지수/.test(text), 'no score line for a member without one');
  assert.ok(rows.some((r) => r.who === 'bro' && /큰 위험: 건강/.test(r.line)));
  assert.ok(!rows.some((r) => /지수/.test(r.line) && r.who === 'mom'), 'my score is off, so mom\'s is not shown');
  assert.ok(rows.some((r) => r.who === '엄마' && r.line === "엄마가 '종합 지수'를 켰어요. 켜면 서로 봐요." && r.offer === 'score'));
  const shown = rowsOf({ family: { members: [view.family.members[0], Object.assign({}, view.family.members[1], { items: { alerts: false, score: true, top: false } })] } }, {}, 'ko');
  assert.ok(shown.every((r) => !/큰 위험/.test(r.line)));
  const mine = JSON.parse(JSON.stringify(view)); mine.family.members[0].items.score = true;
  assert.ok(rowsOf(mine, { mom: '엄마' }, 'ko').some((r) => /지수 62 \(주의\) · 12월 5일/.test(r.line)));
  assert.deepStrictEqual(rowsOf({ family: null }, {}, 'ko'), []);
});

test('every word is text', () => {
  const src = fs.readFileSync(FILE, 'utf8');
  assert.ok(!/innerHTML/.test(src));
  assert.ok(!/<script/i.test(src));
  assert.ok(src.split('\n').length < 450);
});

test('score and top offers stay locked until the score is kept on the server', () => {
  const { canTurnOn } = load();
  assert.strictEqual(canTurnOn('alerts', null), true);
  assert.strictEqual(canTurnOn('score', null), false);
  assert.strictEqual(canTurnOn('top', null), false);
  assert.strictEqual(canTurnOn('score', { t: 1 }), true);
  assert.strictEqual(canTurnOn('top', { t: 1 }), true);
});

test('the offer sentence takes the right particles for each name and item', () => {
  const { rowsOf } = load();
  const view = (id, items) => ({ family: { members: [{ id: 'me1', me: true, items: {} }, { id, me: false, items }] } });
  const line = (id, k) => rowsOf(view(id, { [k]: true }), {}, 'ko')[0].line;
  assert.strictEqual(line('엄마', 'score'), "엄마가 '종합 지수'를 켰어요. 켜면 서로 봐요.");
  assert.strictEqual(line('동생', 'alerts'), "동생이 '동네 특보·재난 알림'을 켰어요. 켜면 서로 봐요.");
  assert.strictEqual(line('mom', 'top'), "mom님이 '큰 위험 3가지'를 켰어요. 켜면 서로 봐요.");
  assert.strictEqual(rowsOf(view('mom', { score: true }), {}, 'en')[0].line, "mom turned on 'overall index'. Turn it on too to see each other's.");
});

test('counts, invite time and the join question read naturally', () => {
  const { WORDS } = load();
  assert.strictEqual(WORDS.en.count(1), '1 person');
  assert.strictEqual(WORDS.en.count(3), '3 people');
  assert.strictEqual(WORDS.ko.count(3), '3명');
  assert.strictEqual(WORDS.ko.joinAsk('', 2), '이 가족(2명)에 들어갈까요?');
  assert.strictEqual(WORDS.en.joinAsk('', 1), 'Join this family (1 person)?');
  assert.strictEqual(WORDS.ko.joinAsk('엄마', 2), '엄마님의 가족(2명)에 들어갈까요?');
  const d = new Date(2026, 11, 11, 15, 0);
  assert.strictEqual(WORDS.ko.until(d), '12월 11일 오후 3시까지, 한 번만 쓸 수 있어요.');
  assert.strictEqual(WORDS.en.until(d), 'Works once, until Dec 11, 3 PM.');
  assert.ok(WORDS.ko.joinNote && WORDS.en.joinNote);
  for (const k of ['none', 'off', 'other', 'net']) assert.ok(WORDS.ko.err[k] && WORDS.en.err[k], k);
});

test('privacy lists the family row', () => {
  const html = read('privacy.html');
  const row = (html.match(/<tr><td>Family groups.*?<\/tr>/s) || [''])[0];
  assert.ok(row, 'a Family groups row in the table');
  assert.match(row, /county/);
  assert.match(row, /deleted at once/);
  const notices = html.match(/<p class="eff">.*?<\/p>/gs) || [];
  assert.ok(notices.some(n => /family/i.test(n) && /December 8, 2026/.test(n)), 'a dated notice about families');
});

/* ---- the page itself, against a small stand-in: what sendSnap asks the server and when ---- */
const vm = require('vm');
function page(opts) {
  const stored = Object.assign({}, opts.stored), calls = [], timers = [];
  let viewNow = opts.view, waiting = [];
  const I = {
    state: opts.state,
    api: (p, body) => {
      calls.push({ p, body });
      if (p === '/family/view') return new Promise(r => waiting.push(() => r(JSON.parse(JSON.stringify(viewNow)))));
      return Promise.resolve({ ok: true });
    }
  };
  I.ls = function (k, v) { if (arguments.length > 1) { if (v === null) delete stored[k]; else stored[k] = v; return; } return stored[k]; };
  const root = { RORLabs: { _: I }, RORAccount: { account: () => ({ id: 'me1', token: 'tok' }) }, document: { documentElement: { lang: 'ko' } }, navigator: {}, setTimeout: (f) => timers.push(f) };
  vm.runInNewContext(fs.readFileSync(FILE, 'utf8'), { window: root });
  const answer = async () => { await new Promise(r => setImmediate(r)); const w = waiting; waiting = []; w.forEach(f => f()); await new Promise(r => setImmediate(r)); };
  return { root, stored, calls, answer, setView: (v) => { viewNow = v; }, snaps: () => JSON.parse(JSON.stringify(calls.filter(c => c.p === '/family/snap').map(c => c.body.snap))) };
}
const pad = (n) => (n < 10 ? '0' : '') + n;
const today = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const meRow = (kept) => ({ family: { members: [Object.assign({ id: 'me1', me: true, items: { alerts: false, score: true, top: false } }, kept)] } });
const synced = { synced: { t: 1 }, r1: { idx: 61.6, top: ['M1'] } };

test('without a family on this device, nothing is asked on page load', async () => {
  const p = page({ state: synced, view: meRow({}) });
  assert.strictEqual(await p.root.RORFamily.sendSnap(), false);
  assert.strictEqual(p.calls.length, 0);
});

test("the score goes when the server's copy differs, with the device's date", async () => {
  const p = page({ state: synced, stored: { 'ror-family-in': true }, view: meRow({}) });
  const sent = p.root.RORFamily.sendSnap();
  await p.answer();
  assert.strictEqual(await sent, true);
  assert.deepStrictEqual(p.snaps(), [{ day: today(), score: 62 }]);
  p.setView(meRow({ score: { idx: 62, day: today() } }));
  const again = p.root.RORFamily.sendSnap();
  await p.answer();
  assert.strictEqual(await again, false);
  assert.strictEqual(p.snaps().length, 1);
});

test('a family gone on the server clears the flag', async () => {
  const p = page({ state: synced, stored: { 'ror-family-in': true }, view: { family: null } });
  const sent = p.root.RORFamily.sendSnap();
  await p.answer();
  assert.strictEqual(await sent, false);
  assert.strictEqual(p.stored['ror-family-in'], undefined);
});

test('a send asked for while one is running runs once more afterwards', async () => {
  const p = page({ state: synced, stored: { 'ror-family-in': true }, view: meRow({ score: { idx: 62, day: today() } }) });
  const first = p.root.RORFamily.sendSnap();
  assert.strictEqual(await p.root.RORFamily.sendSnap(), false);
  assert.strictEqual(await p.root.RORFamily.sendSnap(), false);
  p.root.RORLabs._.state.r1 = { idx: 70, top: ['M1'] };      /* a new score came while the first was running */
  await p.answer();
  await first;
  await p.answer();
  assert.strictEqual(p.calls.filter(c => c.p === '/family/view').length, 2, 'one more view, not two');
  assert.deepStrictEqual(p.snaps(), [{ day: today(), score: 70 }]);
});

test('the words fixed in review', () => {
  const { WORDS } = load();
  assert.strictEqual(WORDS.ko.err.off, '그 항목이 꺼져 있어요. 먼저 켜 주세요.');
  assert.strictEqual(WORDS.en.err.off, 'That item is off. Turn it on first.');
  assert.ok(WORDS.en.needPush.includes('My places and travel alerts'));
  assert.ok(read('assets/ror-places.js').includes("title:'My places and travel alerts'"), 'the section the words name');
  assert.strictEqual(WORDS.en.made, 'Family created.');
  const src = fs.readFileSync(FILE, 'utf8');
  assert.match(src, /setAttribute\('aria-pressed'/);
  assert.match(src, /setAttribute\('aria-label', label \+ ' ' \+/);
  assert.match(src, /if \(!a\) return Promise\.resolve\(\{ error: 'auth' \}\);/);
  assert.ok(!/ror-family-sent/.test(src), 'no local copy of what was sent is trusted');
});

test('deleting everything forgets the family keys on this device', () => {
  const onboard = read('assets/ror-onboard.js');
  const list = (onboard.match(/\[([^\]]*)\]\.forEach\(function\(k\)\{ls\(k,null\);\}\)/) || ['', ''])[1];
  for (const k of load().KEYS.concat('ror-family-sent')) assert.ok(list.includes("'" + k + "'"), k);
});

test('privacy: invite codes, nicknames, and a device taken off the account stops getting family alerts', () => {
  const row = (read('privacy.html').match(/<tr><td>Family groups.*?<\/tr>/s) || [''])[0];
  assert.match(row, /hash/);
  assert.match(row, /72 hours/);
  assert.match(row, /Nicknames .*stay on your device/);
  assert.match(row, /Removing a device from your account/);
});

/* ---- staywith.tech: the home a U.S. member's family is warned about is the county their ZIP code found ---- */
test('the home shown is the U.S. county on this site', () => {
  const { homeOf } = load();
  assert.strictEqual(homeOf({ s1: { us: { fips: '36047', name: 'Kings', st: 'NY' } } }, null, false), 'Kings, NY');
  assert.strictEqual(homeOf({ s1: { us: { fips: '36047', st: 'NY' } } }, null, false), 'NY');
  assert.strictEqual(homeOf({ s1: { us: { fips: '36047', name: 'Kings', st: 'NY' } } }, { home: { sido: '서울특별시', sgg: '강남구' } }, true), '서울특별시 강남구');
  assert.strictEqual(homeOf({ s1: { sido: '서울특별시' } }, { home: { sido: '서울특별시', sgg: '강남구' } }, false), null);   /* never registered for alerts on the English page */
  assert.strictEqual(homeOf({ s1: null }, null, false), null);
});
