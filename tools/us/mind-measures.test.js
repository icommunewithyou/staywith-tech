/* Mind & relationships: daily numbers per conversation and the six mind measures. Invented data only.
   Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const M = require('../../site/assets/ror-mind.js');
const P = require('../../site/assets/ror-mind-parse.js');

const FIX = path.join(__dirname, 'fixtures', 'mind');
const SALT = 'test-salt';
const ME = 'Sam Hill';
const TODAY = new Date(2026, 11, 21, 12, 0).getTime();
const MIN = 60000;
const HOUR = 60 * MIN;
const clone = (x) => JSON.parse(JSON.stringify(x));

/* local wall-clock time `back` days before TODAY */
function at(back, h, m) { return new Date(2026, 11, 21 - back, h || 0, m || 0).getTime(); }
function key(back) {
  const d = new Date(2026, 11, 21 - back);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

/* `mine` of my messages spread from `span - 1` days ago to today, each one a minute after a partner's message */
function chat(opts) {
  const o = Object.assign({ span: 61, mine: 301, partner: 'Casey Rivers', text: 'nice weather today', theirs: 'yes it is',
    hour: 10, source: 'whatsapp' }, opts);
  const messages = [];
  for (let i = 0; i < o.mine; i++) {
    const back = o.mine === 1 ? 0 : (o.span - 1) - Math.round(i * (o.span - 1) / (o.mine - 1));
    const t = at(back, o.hour) + (i % 100) * 2 * MIN;
    messages.push({ t: t, who: o.partner, text: o.theirs });
    messages.push({ t: t + MIN, who: ME, text: typeof o.text === 'function' ? o.text(i, back) : o.text });
  }
  return { source: o.source, room: '', names: [o.partner, ME], messages: messages };
}

function usage(days) {
  const out = { device: 'phone-1', days: {} };
  days.forEach((d) => { out.days[key(d.back)] = d.pkgs; });
  return out;
}

const MEASURES = ['use', 'night', 'harsh', 'burden', 'care', 'width'];

test('sha256 matches known vectors and node crypto on non-ASCII text', () => {
  assert.strictEqual(M.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.strictEqual(M.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  const long = 'caf\u00e9 \u2615 \ud83d\ude0a '.repeat(40);
  assert.strictEqual(M.sha256(long), crypto.createHash('sha256').update(long, 'utf8').digest('hex'));
});

test('names hash to 16 hex chars and depend on the salt', () => {
  assert.match(M.nameHash(SALT, ME), /^[0-9a-f]{16}$/);
  assert.notStrictEqual(M.nameHash(SALT, ME), M.nameHash('other', ME));
  assert.strictEqual(M.nameHash(SALT, ME),
    crypto.createHash('sha256').update(SALT + '\u0000' + ME, 'utf8').digest('hex').slice(0, 16));
});

test('fingerprint is stable, order-free in names, and the builder gives the same one', () => {
  const parsed = P.parseWhatsApp(fs.readFileSync(path.join(FIX, 'whatsapp-android.txt'), 'utf8'));
  const fp = M.fingerprint(parsed, SALT);
  assert.match(fp, /^[0-9a-f]{16}$/);
  const swapped = Object.assign({}, parsed, { names: parsed.names.slice().reverse() });
  assert.strictEqual(M.fingerprint(swapped, SALT), fp);
  assert.notStrictEqual(M.fingerprint(parsed, 'other'), fp);
  const rows = M.toRows(parsed, ME, SALT, []);
  rows.forEach((r) => assert.strictEqual(r.conv, fp));
});

test('messages without a chosen me count nothing as mine', () => {
  const parsed = P.parseWhatsApp(fs.readFileSync(path.join(FIX, 'whatsapp-android.txt'), 'utf8'));
  [null, undefined, ''].forEach((none) => {
    const rows = M.toRows(parsed, none, SALT, []);
    assert.ok(rows.length > 0);
    rows.forEach((r) => {
      assert.strictEqual(r.meSet, false);
      assert.strictEqual(r.me.n, 0);
      assert.strictEqual(r.me.w + r.me.i + r.me.we + r.me.q + r.me.harsh + r.me.neg + r.me.night + r.me.chars, 0);
      assert.strictEqual(r.init, 0);
      assert.deepStrictEqual(r.replySec, []);
      assert.deepStrictEqual(r.partners, {});
    });
    assert.strictEqual(rows.reduce((s, r) => s + r.them.n, 0), parsed.messages.length);
  });
  const big = M.toRows(chat({ span: 120, mine: 400 }), null, SALT, []);
  const m = M.measures(big, [], TODAY);
  MEASURES.forEach((k) => {
    assert.strictEqual(m[k].enough, false, k);
    assert.strictEqual(m[k].why, "You haven't picked which name is you", k);
    assert.strictEqual(m[k].now, null, k);
  });
});

test('re-importing an overlapping export does not double count', () => {
  const full = chat({ span: 20, mine: 40 });
  const early = Object.assign({}, full, { messages: full.messages.filter((x) => x.t < at(5)) });
  const a = M.toRows(early, ME, SALT, []);
  const b = M.toRows(full, ME, SALT, []);
  assert.strictEqual(a[0].conv, b[0].conv);
  const aCopy = clone(a);
  const once = M.upsert([], a);
  const twice = M.upsert(once, a);
  assert.strictEqual(twice.length, once.length);
  const merged = M.upsert(twice, b);
  assert.strictEqual(merged.length, b.length);
  assert.strictEqual(merged.reduce((s, r) => s + r.me.n, 0), 40);
  assert.deepStrictEqual(a, aCopy, 'input rows unchanged');
  assert.strictEqual(once.length, a.length, 'upsert result is a new array');
  assert.notStrictEqual(once, a);
  /* the bigger day wins, whichever side it comes from */
  const stale = M.upsert(merged, a);
  assert.strictEqual(stale.reduce((s, r) => s + r.me.n, 0), 40);
});

/* re-exports that get a new conversation id: the new rows take the id already kept when they match it day by day */
const total = (rows) => rows.reduce((s, r) => s + r.me.n + r.them.n, 0);
const convs = (rows) => Array.from(new Set(rows.map((r) => r.conv)));
const keep = (old, rows) => M.upsert(old, M.adoptConv(old, rows));

test('a group chat exported again after a new member spoke is not counted twice', () => {
  const full = chat({ span: 20, mine: 40 });
  const before = Object.assign({}, full, { messages: full.messages.filter((x) => x.t < at(5)) });
  const joined = full.messages.concat([0, 1, 2, 3, 4].map((b) => ({ t: at(b, 22), who: 'Jordan Lee', text: 'hi all' })))
    .sort((x, y) => x.t - y.t);
  const after = Object.assign({}, full, { names: [ME, 'Casey Rivers', 'Jordan Lee'], messages: joined });
  const a = M.toRows(before, ME, SALT, []), b = M.toRows(after, ME, SALT, []);
  assert.notStrictEqual(a[0].conv, b[0].conv, 'a new member changes the id');
  const kept = keep(a, b);
  assert.deepStrictEqual(convs(kept), [a[0].conv]);
  assert.strictEqual(kept.reduce((s, r) => s + r.me.n, 0), 40);
  assert.strictEqual(total(kept), total(b));
  const bCopy = clone(b);
  M.adoptConv(a, b);
  assert.deepStrictEqual(b, bCopy, 'input rows unchanged');
});

test('an export that keeps a shorter span (WhatsApp keeps only recent messages) is not counted twice, in either order', () => {
  const full = chat({ span: 30, mine: 60 });
  const cut = at(12, 10, 1);   /* part of that day is left out */
  const shorter = Object.assign({}, full, { messages: full.messages.filter((x) => x.t >= cut) });
  const a = M.toRows(full, ME, SALT, []), b = M.toRows(shorter, ME, SALT, []);
  assert.notStrictEqual(a[0].conv, b[0].conv, 'a later first message changes the id');
  [[a, b], [b, a]].forEach(([first, second]) => {
    const kept = keep(first, second);
    assert.deepStrictEqual(convs(kept), [first[0].conv]);
    assert.strictEqual(kept.reduce((s, r) => s + r.me.n, 0), 60);
    assert.strictEqual(total(kept), total(a));
  });
});

test('two different chats with the same people are kept apart', () => {
  const one = chat({ span: 10, mine: 20 });
  const other = chat({ span: 25, mine: 15, theirs: 'another chat' });
  other.messages = other.messages.filter((x) => x.t < at(10));   /* days the first chat does not have */
  const a = M.toRows(one, ME, SALT, []), b = M.toRows(other, ME, SALT, []);
  assert.notStrictEqual(a[0].conv, b[0].conv);
  assert.strictEqual(convs(keep(a, b)).length, 2, 'no shared days');
  /* shared days, but the counts differ day by day */
  const busy = chat({ span: 10, mine: 30, theirs: 'same day, other chat' });
  busy.messages[0].t -= HOUR;   /* a different first message */
  const c = M.toRows(busy, ME, SALT, []);
  assert.notStrictEqual(a[0].conv, c[0].conv);
  assert.strictEqual(convs(keep(a, c)).length, 2, 'days differ');
  /* another source never lends its id */
  const d = M.toRows(Object.assign({}, one, { source: 'snapchat' }), ME, SALT, []);
  assert.deepStrictEqual(M.adoptConv(a, d), d);
});

test('a conversation id like "constructor" or "__proto__" is adopted like any other', () => {
  const a = M.toRows(chat({ span: 10, mine: 20 }), ME, SALT, []).map((r) => Object.assign({}, r, { conv: '__proto__' }));
  const b = M.toRows(chat({ span: 10, mine: 20 }), ME, SALT, []).map((r) => Object.assign({}, r, { conv: 'constructor' }));
  assert.deepStrictEqual(convs(M.adoptConv(a, b)), ['__proto__']);
  assert.strictEqual(Object.getPrototypeOf({}), Object.prototype, 'nothing leaked into Object.prototype');
});

test('a screen-time row checked later replaces an earlier one, larger or smaller', () => {
  const day = key(1), r1 = { src: 'screentime', dev: 'week:instagram', day, min: 90, night: 0, at: 100 }, r2 = Object.assign({}, r1, { min: 30, at: 200 });
  [[r1, r2], [r2, r1]].forEach(([x, y]) => assert.deepStrictEqual(M.upsert([x], [y]), [r2]));
  assert.strictEqual(M.WEEK_DEV, 'week:');
});

test("the other person's text never reaches a row", () => {
  const parsed = chat({ span: 10, mine: 20, partner: 'Pat Secret', theirs: 'elephant watermelon password', text: 'I love our kitten?' });
  const json = JSON.stringify(M.toRows(parsed, ME, SALT, []));
  ['Pat Secret', ME, 'elephant', 'watermelon', 'password', 'kitten'].forEach((w) => assert.ok(json.indexOf(w) < 0, w));
});

test('a row holds my counts, their size, first moves, reply seconds and exchanges', () => {
  const parsed = { source: 'whatsapp', room: '', names: ['Casey Rivers', ME, 'Jamie Fox'], messages: [
    { t: at(1, 9, 0), who: ME, text: 'Can we meet today?' },        /* first move, night no */
    { t: at(1, 9, 30), who: 'Casey Rivers', text: 'Sounds good' }, /* exchange me→Casey */
    { t: at(1, 9, 40), who: 'Jamie Fox', text: 'Me too' },
    { t: at(1, 10, 0), who: ME, text: 'I am so tired, shit' },      /* reply 30 min, exchange Jamie→me */
    { t: at(1, 23, 30), who: ME, text: 'night' },                  /* 13.5 h quiet: first move, night */
    { t: at(0, 0, 10), who: 'Casey Rivers', text: 'ok' },          /* exchange me→Casey on day 0 */
  ] };
  const rows = M.toRows(parsed, ME, SALT, []);
  assert.strictEqual(rows.length, 2);
  const [d1, d0] = rows;
  assert.strictEqual(d1.day, key(1));
  assert.strictEqual(d1.src, 'whatsapp');
  assert.deepStrictEqual(d1.me, { n: 3, w: 10, i: 1, we: 1, q: 1, harsh: 1, neg: 1, night: 1, chars: 42 });
  assert.deepStrictEqual(d1.them, { n: 2, chars: 17 });
  assert.strictEqual(d1.init, 2);
  assert.deepStrictEqual(d1.replySec, [1800]);
  const ba = M.nameHash(SALT, 'Casey Rivers');
  const seo = M.nameHash(SALT, 'Jamie Fox');
  assert.deepStrictEqual(d1.partners, { [ba]: 1, [seo]: 1 });
  assert.deepStrictEqual(d0.partners, { [ba]: 1 });
  assert.strictEqual(d0.me.n, 0);
});

test('the streaming builder gives the same rows as toRows', () => {
  const parsed = chat({ span: 30, mine: 50 });
  const b = M.createRowBuilder({ source: 'whatsapp', room: '', meName: ME, salt: SALT, friends: [] });
  parsed.messages.forEach((x) => b.add(x));
  assert.deepStrictEqual(b.end(), M.toRows(parsed, ME, SALT, []));
});

test('enough needs more than 60 days and more than 300 own messages', () => {
  const conv = (span, mine) => M.measures(M.toRows(chat({ span: span, mine: mine }), ME, SALT, []), [], TODAY);
  const short = conv(60, 301);
  assert.strictEqual(short.harsh.enough, false);
  assert.strictEqual(short.harsh.why, 'Your record covers less than 60 days');
  const few = conv(61, 300);
  assert.strictEqual(few.burden.enough, false);
  assert.strictEqual(few.burden.why, 'Fewer than 300 messages from you');
  const ok = conv(61, 301);
  MEASURES.forEach((k) => {
    assert.strictEqual(ok[k].enough, true, k);
    assert.strictEqual(ok[k].why, '', k);
  });

  const days = (n) => Array.from({ length: n }, (_, i) => ({ back: i, pkgs: { 'com.snapchat.android': { min: 30, night: 5 } } }));
  const u14 = M.measures([], M.usageRows(usage(days(14))), TODAY);
  assert.strictEqual(u14.use.enough, false);
  assert.strictEqual(u14.use.why, 'Screen time covers less than 14 days');
  const u15 = M.measures([], M.usageRows(usage(days(15))), TODAY);
  assert.strictEqual(u15.use.enough, true);
  assert.strictEqual(u15.night.enough, true);
  assert.strictEqual(u15.use.now, 30);
  assert.strictEqual(u15.harsh.enough, false, 'screen time says nothing about words');
});

test("a friend's chat is left out of harsh", () => {
  const rude = chat({ partner: 'Robin Friend', text: 'what the fuck are you doing' });
  const polite = chat({ partner: 'Casey Rivers', text: 'nice weather today' });
  const friends = [M.nameHash(SALT, 'Robin Friend')];
  const rows = M.toRows(rude, ME, SALT, friends).concat(M.toRows(polite, ME, SALT, friends));
  rows.filter((r) => r.conv === M.fingerprint(rude, SALT)).forEach((r) => assert.strictEqual(r.me.harsh, null));
  const m = M.measures(rows, [], TODAY);
  assert.strictEqual(m.harsh.now, 0);
  assert.strictEqual(m.harsh.base, 0);
  const all = M.toRows(rude, ME, SALT, []).concat(M.toRows(polite, ME, SALT, []));
  assert.ok(M.measures(all, [], TODAY).harsh.now > 0);
});

test('doubling night use gives change 1', () => {
  /* 100 SNS minutes a day; 150 older days at 4 night minutes, last 30 at 10: night share 0.05 over 180 days, 0.1 lately */
  const days = Array.from({ length: 180 }, (_, i) => ({ back: i, pkgs: {
    'com.instagram.android': { min: 60, night: i < 30 ? 6 : 2 },
    'com.whatsapp': { min: 40, night: i < 30 ? 4 : 2 },
    'com.example.game': { min: 500, night: 300 },
  } }));
  const m = M.measures([], M.usageRows(usage(days)), TODAY);
  assert.strictEqual(m.night.now, 0.1);
  assert.strictEqual(m.night.base, 0.05);
  assert.strictEqual(m.night.change, 1);
  assert.strictEqual(m.use.now, 100);
  assert.strictEqual(m.use.change, 0);

  /* ten messages a day; older days 2 at night, last 30 days 5 at night → base share 0.25, now 0.5 */
  const messages = [];
  for (let back = 179; back >= 0; back--) {
    const late = back < 30 ? 5 : 2;
    for (let k = 0; k < 10; k++) {
      const t = k < 10 - late ? at(back, 12, k) : at(back, 23, k);
      messages.push({ t: t, who: ME, text: 'hi' });
    }
  }
  messages.unshift({ t: at(179, 11), who: 'Casey Rivers', text: 'hi' });
  const mm = M.measures(M.toRows({ source: 'whatsapp', room: '', names: ['Casey Rivers', ME], messages: messages }, ME, SALT, []), [], TODAY);
  assert.ok(mm.night.enough);
  assert.strictEqual(mm.night.now, 0.5);
  assert.strictEqual(mm.night.base, 0.25);
  assert.strictEqual(mm.night.change, 1);
});

test('usageRows adds up the SNS apps per day and ignores the rest', () => {
  const rows = M.usageRows(usage([{ back: 0, pkgs: {
    'com.snapchat.android': { min: 20, night: 5 }, 'com.google.android.youtube': { min: 30, night: 0 },
    'com.example.game': { min: 99, night: 99 } } }, { back: 1, pkgs: { 'com.example.game': { min: 9, night: 1 } } }]));
  assert.deepStrictEqual(rows.find((r) => r.day === key(0)), { src: 'screentime', dev: 'phone-1', day: key(0), min: 50, night: 5 });
  assert.deepStrictEqual(rows.find((r) => r.day === key(1)), { src: 'screentime', dev: 'phone-1', day: key(1), min: 0, night: 0 });
  assert.deepStrictEqual(M.usageRows(null), []);
  assert.deepStrictEqual(M.usageRows({ device: 'x', days: { 'not-a-day': {} } }), []);
});

test('care has five parts and width counts partners with 3 or more exchanges', () => {
  const rows = [].concat(
    M.toRows(chat({ partner: 'Casey Rivers', text: 'what should we do?' }), ME, SALT, []),
    M.toRows(chat({ partner: 'Jamie Fox', span: 180, mine: 360 }), ME, SALT, []));
  const m = M.measures(rows, [], TODAY);
  assert.deepStrictEqual(Object.keys(m.care.now).sort(), ['balance', 'init', 'q', 'reply', 'we']);
  assert.strictEqual(m.care.now.reply, 60);
  assert.ok(m.care.now.q > 0 && m.care.now.q < 1);
  assert.ok(m.care.now.balance > 0 && m.care.now.balance <= 1);
  assert.strictEqual(typeof m.care.change, 'number');
  assert.strictEqual(m.width.now, 2);
  /* Jamie spans all six blocks, Casey only the last three */
  assert.strictEqual(m.width.base, (6 + 3) / 6);
  assert.strictEqual(m.width.change, 2 / 1.5 - 1);
});

test('forEngine keeps change and enough, plus level for use and night', () => {
  const m = M.measures(M.toRows(chat({}), ME, SALT, []), [], TODAY);
  const e = M.forEngine(m);
  assert.deepStrictEqual(Object.keys(e).sort(), MEASURES.slice().sort());
  /* from messages: no level, since messages per day and minutes per day are different units */
  assert.deepStrictEqual(e.use, { change: m.use.change, enough: true, level: null });
  assert.deepStrictEqual(e.night, { change: m.night.change, enough: true, level: null });
  assert.deepStrictEqual(e.harsh, { change: m.harsh.change, enough: true });
  assert.deepStrictEqual(e.care, { change: m.care.change, enough: true });
});

test('prune drops days older than 186', () => {
  const rows = [185, 186, 187, 300].map((b) => ({ src: 'whatsapp', conv: 'c', day: key(b), me: { n: 1 } }));
  const copy = clone(rows);
  const kept = M.prune(rows, TODAY);
  assert.deepStrictEqual(kept.map((r) => r.day), [key(185), key(186)]);
  assert.deepStrictEqual(rows, copy);
});

/* `perDay` partner→me pairs a day, from endBack + len − 1 days ago to endBack days ago */
function steady(endBack, len, perDay) {
  const messages = [];
  for (let back = endBack + len - 1; back >= endBack; back--) {
    for (let k = 0; k < (perDay || 4); k++) {
      messages.push({ t: at(back, 10, 2 * k), who: 'Casey Rivers', text: 'yes it is' });
      messages.push({ t: at(back, 10, 2 * k + 1), who: ME, text: 'nice weather today' });
    }
  }
  return { source: 'whatsapp', room: '', names: ['Casey Rivers', ME], messages: messages };
}

test('an export that stopped more than 30 days ago has no now and no change', () => {
  const m = M.measures(M.toRows(steady(35, 120), ME, SALT, []), [], TODAY);
  ['use', 'night', 'harsh', 'burden', 'care', 'width'].forEach((k) => {
    assert.strictEqual(m[k].now, null, k);
    assert.strictEqual(m[k].change, null, k);
    assert.strictEqual(m[k].why, 'Nothing in the last 30 days', k);
  });
  assert.strictEqual(m.use.enough, true);
});

test('a steady export ending 10 days ago reads as no change', () => {
  const m = M.measures(M.toRows(steady(10, 120), ME, SALT, []), [], TODAY);
  assert.strictEqual(m.use.now, 4);
  assert.ok(Math.abs(m.use.change) < 1e-9, String(m.use.change));
  assert.strictEqual(m.width.change, 0);
  assert.strictEqual(m.use.why, '');
});

test('90 days of steady history read as no change for use and width', () => {
  const m = M.measures(M.toRows(steady(0, 90), ME, SALT, []), [], TODAY);
  assert.ok(m.use.enough);
  assert.ok(Math.abs(m.use.change) < 1e-9, String(m.use.change));
  assert.strictEqual(m.width.now, 1);
  assert.strictEqual(m.width.base, 1);
  assert.strictEqual(m.width.change, 0);
});

test('reply times are seconds and a 20 s to 70 s slowdown is a mild change', () => {
  const p = steady(0, 180, 2);
  p.messages = p.messages.map((x, i) => {
    if (x.who !== ME) return x;
    const back = Math.round((TODAY - x.t) / (24 * HOUR));
    return Object.assign({}, x, { t: p.messages[i - 1].t + (back < 30 ? 70 : 20) * 1000 });
  });
  const m = M.measures(M.toRows(p, ME, SALT, []), [], TODAY);
  assert.strictEqual(m.care.now.reply, 70);
  assert.strictEqual(m.care.base.reply, 20);
  assert.ok(m.care.change < 0 && m.care.change > -0.3, String(m.care.change));
});

test('forEngine gives screen-time levels: minutes a day and the night share', () => {
  const days = Array.from({ length: 30 }, (_, i) => ({ back: i, pkgs: { 'com.snapchat.android': { min: 80, night: 20 } } }));
  const e = M.forEngine(M.measures([], M.usageRows(usage(days)), TODAY));
  assert.strictEqual(e.use.level, 80);
  assert.strictEqual(e.night.level, 0.25);
  assert.strictEqual(e.use.enough, true);
});

test('upsert picks the same row whichever order the two come in', () => {
  const base = M.toRows(steady(0, 1, 2), ME, SALT, [])[0];
  const a = Object.assign({}, base, { me: Object.assign({}, base.me, { q: 1 }) });
  const b = Object.assign({}, base, { me: Object.assign({}, base.me, { q: 0 }) });
  assert.deepStrictEqual(M.upsert([a], [b]), M.upsert([b], [a]));
  const more = Object.assign({}, base, { them: { n: base.them.n, chars: base.them.chars + 5 } });
  assert.deepStrictEqual(M.upsert([more], [base]), [more]);
  assert.deepStrictEqual(M.upsert([base], [more]), [more]);
});

test('an empty salt is refused', () => {
  const parsed = steady(0, 1);
  ['', null, undefined, 5].forEach((bad) => {
    assert.throws(() => M.fingerprint(parsed, bad), Error);
    assert.throws(() => M.toRows(parsed, ME, bad, []), Error);
    assert.throws(() => M.createRowBuilder({ source: 'whatsapp', meName: ME, salt: bad }), Error);
  });
});

/* own posts (Threads, TikTok comments) sit under a people source but are no conversation */
function posts(days, perDay) {
  const b = M.createRowBuilder({ source: 'instagram', meName: '\u0001me', salt: SALT, conv: 'own-posts', solo: true });
  for (let d = days - 1; d >= 0; d--) for (let i = 0; i < perDay; i++) b.add({ t: at(d, 21, i * 10), who: '\u0001me', text: 'what should we do today?' });
  return b.end();
}

test('own posts are solo rows and leave care and width as they were', () => {
  const dm = M.toRows(chat({ source: 'instagram', span: 170, mine: 340 }), ME, SALT, []);
  const before = M.measures(dm, [], TODAY);
  const own = posts(25, 1);
  assert.ok(own.length === 25 && own.every((r) => r.solo === true));
  assert.ok(dm.every((r) => !('solo' in r)), 'conversation rows keep their shape');
  const after = M.measures(dm.concat(own), [], TODAY);
  assert.strictEqual(before.care.change, 0);
  assert.deepStrictEqual(after.care, before.care);
  assert.deepStrictEqual(after.width, before.width);
});

test('own posts alone can count for use and burden but never for care and width', () => {
  const m = M.measures(posts(100, 4), [], TODAY);
  assert.strictEqual(m.use.enough, true);
  assert.strictEqual(m.burden.enough, true);
  assert.strictEqual(m.care.enough, false);
  assert.strictEqual(m.width.enough, false);
  assert.strictEqual(m.care.change, null);
});
