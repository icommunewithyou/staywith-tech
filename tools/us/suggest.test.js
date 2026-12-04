'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const SUGGEST = require('../../api/suggest.js');

function fresh(now) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suggest-'));
  const clock = { t: now || Date.UTC(2026, 11, 4, 12) };
  const s = SUGGEST.init(dir, { now: () => clock.t });
  return { dir, clock, s };
}
const GOOD = { area: 'M3', text: 'I moved my commute thirty minutes earlier.' };

test('submit accepts a plain tip and keeps it out of the public list until approved', () => {
  const { s } = fresh();
  assert.deepStrictEqual(s.submit(GOOD, '1.1.1.1'), { ok: true });
  assert.deepStrictEqual(s.list(), { items: [] });
  const a = s.admin();
  assert.strictEqual(a.pending.length, 1);
  assert.strictEqual(a.pending[0].text, GOOD.text);
  assert.strictEqual(a.pending[0].day, '2026-12-04');
});

test('approved tips are listed newest first with area, text and month only', () => {
  const { s, clock } = fresh();
  s.submit(GOOD, '1.1.1.1');
  clock.t += 40 * 86400000;
  s.submit({ area: 'M4', text: 'One automatic transfer the day after payday.' }, '1.1.1.2');
  for (const p of s.admin().pending) assert.deepStrictEqual(s.decide({ id: p.id, action: 'approve' }), { ok: true });
  assert.deepStrictEqual(s.list(), { items: [
    { kind: 'risk', area: 'M4', text: 'One automatic transfer the day after payday.', month: '2027-01' },
    { kind: 'risk', area: 'M3', text: GOOD.text, month: '2026-12' },
  ] });
  assert.strictEqual(s.admin().pending.length, 0);
  assert.strictEqual(s.admin().approved.length, 2);
});

test('submit rejects a bad area, a non-string and a wrong length', () => {
  const { s } = fresh();
  assert.strictEqual(s.submit({ area: 'M0', text: GOOD.text }, 'a').error, 'area');
  assert.strictEqual(s.submit({ area: 'M10', text: GOOD.text }, 'a').error, 'area');
  assert.strictEqual(s.submit({ area: 'M1', text: 5 }, 'a').error, 'text');
  assert.strictEqual(s.submit(null, 'a').code, 400);
  assert.strictEqual(s.submit({ area: 'M1', text: '  short    ' }, 'a').error, 'length');
  assert.strictEqual(s.submit({ area: 'M1', text: 'x'.repeat(281) }, 'a').error, 'length');
  assert.strictEqual(s.submit({ area: 'M1', text: 'x'.repeat(280) }, 'a').ok, true);
  assert.strictEqual(s.admin().pending.length, 1);
});

test('submit collapses whitespace before storing', () => {
  const { s } = fresh();
  s.submit({ area: 'M1', text: '  I walk   after\n\ndinner  every day. ' }, 'a');
  assert.strictEqual(s.admin().pending[0].text, 'I walk after dinner every day.');
});

test('submit rejects links, e-mail addresses, phone numbers and markup', () => {
  const { s } = fresh();
  const bad = [
    'See https://example.com for the full list',
    'Visit www.example.com for more details',
    'Buy it at cheapalarms.com today friends',
    'Go to example . com for the details',
    'Write to me at someone@example.com please',
    'Write someone (at) example dot com now',
    'Call me on 206-555-0134 for the details',
    'Call two zero six 5 5 5 0 1 3 4 today',
    'Use <script>alert(1)</script> right now',
    'Zero\u0000width and control characters',
  ];
  for (const text of bad) assert.strictEqual(s.submit({ area: 'M6', text }, 'a' + text.length).error, 'contact', text);
  assert.strictEqual(s.admin().pending.length, 0);
  assert.strictEqual(s.submit({ area: 'M6', text: 'I check my 2 smoke alarms every 6 months.' }, 'b').ok, true);
  assert.strictEqual(s.submit({ area: 'M4', text: 'I saved $1,200 in 2026 by cancelling one plan.' }, 'c').ok, true);
});

test('one address can leave three tips in 24 hours', () => {
  const { s, clock } = fresh();
  for (let i = 0; i < 3; i++) assert.strictEqual(s.submit(GOOD, '9.9.9.9').ok, true);
  const r = s.submit(GOOD, '9.9.9.9');
  assert.strictEqual(r.error, 'rate');
  assert.strictEqual(r.code, 429);
  assert.strictEqual(s.submit(GOOD, '9.9.9.8').ok, true);
  clock.t += 24 * 3600000 + 1;
  assert.strictEqual(s.submit(GOOD, '9.9.9.9').ok, true);
});

test('a rejected submission does not use up the daily allowance', () => {
  const { s } = fresh();
  for (let i = 0; i < 5; i++) s.submit({ area: 'M1', text: 'short' }, '7.7.7.7');
  assert.strictEqual(s.submit(GOOD, '7.7.7.7').ok, true);
});

test('no more than 200 tips wait for review', () => {
  const { s } = fresh();
  for (let i = 0; i < 200; i++) assert.strictEqual(s.submit({ area: 'M3', text: 'Waiting tip number ' + i + ' here.' }, 'ip' + i).ok, true);
  const r = s.submit(GOOD, 'another');
  assert.strictEqual(r.error, 'full');
  assert.strictEqual(r.code, 429);
});

test('decide rejects, removes, and reports unknown ids and actions', () => {
  const { s } = fresh();
  s.submit(GOOD, 'a'); s.submit({ area: 'M4', text: 'A second tip about saving money.' }, 'b');
  const [p1, p2] = s.admin().pending;
  assert.deepStrictEqual(s.decide({ id: p1.id, action: 'reject' }), { ok: true });
  assert.strictEqual(s.admin().pending.length, 1);
  s.decide({ id: p2.id, action: 'approve' });
  assert.strictEqual(s.list().items.length, 1);
  assert.deepStrictEqual(s.decide({ id: p2.id, action: 'remove' }), { ok: true });
  assert.strictEqual(s.list().items.length, 0);
  assert.strictEqual(s.decide({ id: 'nope', action: 'approve' }).code, 404);
  assert.strictEqual(s.decide({ id: p2.id, action: 'approve' }).code, 404);
  assert.strictEqual(s.decide({ id: 'x', action: 'publish' }).code, 400);
  assert.strictEqual(s.decide(null).code, 400);
});

test('the public list shows at most the 50 newest approved tips', () => {
  const { s } = fresh();
  for (let i = 0; i < 60; i++) s.submit({ area: 'M1', text: 'Tip number ' + i + ' for the list.' }, 'ip' + i);
  for (const p of s.admin().pending) s.decide({ id: p.id, action: 'approve' });
  const items = s.list().items;
  assert.strictEqual(items.length, 50);
  assert.strictEqual(items[0].text, 'Tip number 59 for the list.');
});

test('the file holds only id, kind, area, text, day and status, and survives a restart', () => {
  const { s, dir } = fresh();
  s.submit(GOOD, '203.0.113.7');
  s.decide({ id: s.admin().pending[0].id, action: 'approve' });
  s.flush();
  const raw = fs.readFileSync(path.join(dir, 'suggest.json'), 'utf8');
  assert.ok(!raw.includes('203.0.113.7'));
  const saved = JSON.parse(raw);
  assert.deepStrictEqual(Object.keys(saved.items[0]).sort(), ['area', 'day', 'id', 'kind', 'status', 'text']);
  const again = SUGGEST.init(dir, { now: () => Date.UTC(2026, 11, 5) });
  assert.strictEqual(again.list().items.length, 1);
});

test('a corrupt or oddly shaped file starts as an empty board', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suggest-'));
  fs.writeFileSync(path.join(dir, 'suggest.json'), '{not json');
  assert.deepStrictEqual(SUGGEST.init(dir).list(), { items: [] });
  fs.writeFileSync(path.join(dir, 'suggest.json'), JSON.stringify({ items: [{ id: 'a', kind: 'risk', area: 'M1', text: '<b>x</b>', day: '2026-12-01', status: 'approved' }, 7, null, { id: 'c', kind: 'site', area: 'M1', text: 'A site note must not carry an area.', day: '2026-12-01', status: 'approved' }, { id: 'b', kind: 'risk', area: 'M2', text: 'A fine tip that was saved before.', day: '2026-12-01', status: 'approved' }] }));
  assert.deepStrictEqual(SUGGEST.init(dir).list().items.map(i => i.text), ['A fine tip that was saved before.', '<b>x</b>']);
});

test('ten wrong keys from one address block it for an hour', () => {
  const { s, clock } = fresh();
  for (let i = 0; i < 10; i++) { assert.strictEqual(s.keyBlocked('5.5.5.5'), false); s.keyFail('5.5.5.5'); }
  assert.strictEqual(s.keyBlocked('5.5.5.5'), true);
  assert.strictEqual(s.keyBlocked('5.5.5.6'), false);
  clock.t += 3600000 + 1;
  assert.strictEqual(s.keyBlocked('5.5.5.5'), false);
});

test('honest tips with sentence starts, years and small numbers are accepted', () => {
  const { s } = fresh();
  const fine = [
    'I sat out the rain. Common sense helped a lot.',
    'I track my credit. Net worth tracking helps me.',
    'Since 12 15 2026 I check the stove at 10 30 daily.',
    'I checked my alarms in 2019 2020 2021 and 2022.',
    'We talk it over at dinner.Then we decide together.',
    'I keep the U.S. emergency number, e.g. 911, on the fridge.',
  ];
  fine.forEach((text, i) => assert.strictEqual(s.submit({ area: 'M1', text }, 'ok' + i).ok, true, text));
});

test('disguised links, addresses and numbers are rejected', () => {
  const { s } = fresh();
  const bad = [
    'Call five five five oh one two three four now',
    'Visit example (dot) com for the details',
    'Visit example [dot] com for the details',
    'Short link t.co/abc has the whole list',
    'Everything is listed on example.dev today',
    'Write to me at someone\uff20example\uff0ecom please',
    'Go to hxxp://example for the full list',
    'Message me on telegram: handle_xyz today',
    'Reversed \u2066text order\u2069 is not allowed',
    'Soft\u00adhyphen hidden characters here',
    'Call 206 555 0134 for the details',
    'Call (206) 555-0134 for the details',
  ];
  bad.forEach((text, i) => assert.strictEqual(s.submit({ area: 'M6', text }, 'bad' + i).error, 'contact', text));
});

test('IPv6 senders are counted by their /64 network', () => {
  const { s } = fresh();
  for (let i = 0; i < 3; i++) assert.strictEqual(s.submit(GOOD, '2001:db8:1:2:aaaa::' + i).ok, true);
  assert.strictEqual(s.submit(GOOD, '2001:db8:1:2:ffff::9').error, 'rate');
  assert.strictEqual(s.submit(GOOD, '2001:db8:1:3::9').ok, true);
  for (let i = 0; i < 10; i++) s.keyFail('2001:db8:9:9::' + i);
  assert.strictEqual(s.keyBlocked('2001:db8:9:9:1234::1'), true);
});

test('the same tip sent twice while waiting is stored once', () => {
  const { s } = fresh();
  assert.strictEqual(s.submit(GOOD, 'a').ok, true);
  assert.strictEqual(s.submit(GOOD, 'b').ok, true);
  assert.strictEqual(s.admin().pending.length, 1);
});

test('an unreadable saved file is set aside, not overwritten', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suggest-'));
  fs.writeFileSync(path.join(dir, 'suggest.json'), '{not json');
  const s = SUGGEST.init(dir);
  s.submit(GOOD, 'a'); s.flush();
  const kept = fs.readdirSync(dir).filter(n => n.startsWith('suggest.json.bad-'));
  assert.strictEqual(kept.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(dir, kept[0]), 'utf8'), '{not json');
});

test('addresses are forgotten once their window has passed', () => {
  const { s, clock } = fresh();
  s.submit(GOOD, '10.0.0.1');
  assert.strictEqual(s.tracked(), 1);
  clock.t += 24 * 3600000 + 1;
  s.submit({ area: 'M2', text: 'A second and different tip here.' }, '10.0.0.2');
  assert.strictEqual(s.tracked(), 1);
});

test('a note about the site or something else needs no area and is listed with its kind', () => {
  const { s } = fresh();
  assert.strictEqual(s.submit({ kind: 'site', text: 'The range on the result page is hard to read.' }, 'a').ok, true);
  assert.strictEqual(s.submit({ kind: 'other', area: 'M3', text: 'Please add a Spanish version some day.' }, 'b').ok, true);
  assert.strictEqual(s.submit({ kind: 'risk', area: 'M3', text: GOOD.text }, 'c').ok, true);
  assert.deepStrictEqual(s.admin().pending.map(p => [p.kind, p.area]), [['site', ''], ['other', ''], ['risk', 'M3']]);
  for (const p of s.admin().pending) s.decide({ id: p.id, action: 'approve' });
  assert.deepStrictEqual(s.list().items.map(i => [i.kind, i.area]), [['risk', 'M3'], ['other', ''], ['site', '']]);
});

test('kind decides whether an area is required, and unknown kinds are refused', () => {
  const { s } = fresh();
  assert.strictEqual(s.submit({ kind: 'risk', text: GOOD.text }, 'a').error, 'area');
  assert.strictEqual(s.submit({ kind: 'feedback', area: 'M1', text: GOOD.text }, 'a').error, 'kind');
  assert.strictEqual(s.submit({ kind: 7, area: 'M1', text: GOOD.text }, 'a').error, 'kind');
  assert.strictEqual(s.submit({ area: 'M1', text: GOOD.text }, 'a').ok, true);
  assert.strictEqual(s.admin().pending[0].kind, 'risk');
});

test('tips saved before kinds existed are read as risk tips', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'suggest-'));
  fs.writeFileSync(path.join(dir, 'suggest.json'), JSON.stringify({ items: [{ id: 'a', area: 'M2', text: 'A tip saved by the first version.', day: '2026-12-01', status: 'approved' }] }));
  assert.deepStrictEqual(SUGGEST.init(dir).list().items, [{ kind: 'risk', area: 'M2', text: 'A tip saved by the first version.', month: '2026-12' }]);
});

/* the server hands the module an account's lookup key (64 hex), never anything typed by the visitor */
const WHO = 'a1'.repeat(32);
const OTHER = 'b2'.repeat(32);
function withReply() {
  const f = fresh();
  f.s.submit({ kind: 'risk', area: 'M3', text: GOOD.text }, 'a', { who: WHO });
  f.id = f.s.admin().pending[0].id;
  return f;
}

test('a tip left by a signed-in sender can be answered, and the public list never shows who', () => {
  const { s, id } = withReply();
  s.submit({ kind: 'site', text: 'A note left without any way to reply.' }, 'b');
  const rows = s.admin().pending;
  assert.deepStrictEqual(rows.map(r => r.canReply), [true, false]);
  assert.deepStrictEqual(rows.map(r => r.who), [WHO, null]);
  s.decide({ id, action: 'approve' });
  assert.ok(!JSON.stringify(s.list()).includes(WHO));
  assert.deepStrictEqual(Object.keys(s.list().items[0]).sort(), ['area', 'kind', 'month', 'text']);
  assert.strictEqual(s.admin().approved[0].canReply, true);
});

test('a reply ID must look like the site\'s account key refused', () => {
  const { s } = fresh();
  assert.strictEqual(s.submit({ area: 'M3', text: GOOD.text }, 'a', { who: 'me@example.com' }).error, 'who');
  assert.strictEqual(s.submit({ area: 'M3', text: GOOD.text }, 'a', { who: 42 }).error, 'who');
  assert.strictEqual(s.admin().pending.length, 0);
});

test('the operator can message a tip that has a reply ID, and only that one', () => {
  const { s, id } = withReply();
  s.submit({ kind: 'site', text: 'A note left without any way to reply.' }, 'b');
  const plain = s.admin().pending[1].id;
  assert.deepStrictEqual(s.message({ id, text: '  Which road was that on?  ' }), { ok: true, push: null });
  assert.strictEqual(s.message({ id: plain, text: 'Hello there, are you around?' }).code, 409);
  assert.strictEqual(s.message({ id: 'nope', text: 'Hello there, are you around?' }).code, 404);
  assert.strictEqual(s.message({ id, text: '' }).code, 400);
  assert.strictEqual(s.message({ id, text: 'x'.repeat(501) }).code, 400);
  assert.strictEqual(s.message({ id, text: 'Hidden \u0007 bell character' }).code, 400);
  assert.deepStrictEqual(s.admin().pending[0].msgs, [{ from: 'us', text: 'Which road was that on?', day: '2026-12-04' }]);
});

test('the sender reads the thread with their ID and can answer; nobody else can', () => {
  const { s, id } = withReply();
  s.message({ id, text: 'Which road was that on?' });
  const mine = s.inbox(WHO);
  assert.strictEqual(mine.threads.length, 1);
  assert.deepStrictEqual(mine.threads[0], { ref: id, kind: 'risk', area: 'M3', text: GOOD.text, msgs: [{ from: 'us', text: 'Which road was that on?', day: '2026-12-04' }] });
  assert.deepStrictEqual(s.inbox(OTHER), { threads: [] });
  assert.strictEqual(s.inbox('bad').code, 400);
  assert.deepStrictEqual(s.answer(WHO, { ref: id, text: 'The interstate north of town.' }, 'a'), { ok: true });
  assert.strictEqual(s.answer(OTHER, { ref: id, text: 'Not my thread at all, sorry.' }, 'z').code, 404);
  assert.strictEqual(s.answer(WHO, { ref: id, text: '<b>markup</b> is refused' }, 'a').code, 400);
  assert.deepStrictEqual(s.admin().pending[0].msgs.map(m => m.from), ['us', 'you']);
});

test('threads without a message from us are not shown in the inbox, and cannot be answered', () => {
  const { s, id } = withReply();
  assert.deepStrictEqual(s.inbox(WHO), { threads: [] });
  assert.strictEqual(s.answer(WHO, { ref: id, text: 'Talking before being asked.' }, 'a').code, 404);
});

test('a thread holds at most 20 messages and a sender answers at most 10 times a day', () => {
  const { s, id } = withReply();
  s.message({ id, text: 'First question for you.' });
  for (let i = 0; i < 10; i++) assert.strictEqual(s.answer(WHO, { ref: id, text: 'Answer number ' + i }, 'a').ok, true);
  assert.strictEqual(s.answer(WHO, { ref: id, text: 'One answer too many today.' }, 'a').code, 429);
  for (let i = 0; i < 9; i++) assert.strictEqual(s.message({ id, text: 'Follow-up ' + i }).ok, true);
  assert.strictEqual(s.message({ id, text: 'This would be message 21.' }).code, 409);
});

test('the alert address given with a tip or an inbox check is returned when we message', () => {
  const { s, id } = withReply();
  assert.strictEqual(s.message({ id, text: 'First question for you.' }).push, null);
  s.inbox(WHO, 'a'.repeat(32));
  assert.strictEqual(s.message({ id, text: 'Second question for you.' }).push, 'a'.repeat(32));
  const f = fresh();
  f.s.submit({ area: 'M3', text: GOOD.text }, 'a', { who: WHO, push: 'b'.repeat(32) });
  assert.strictEqual(f.s.message({ id: f.s.admin().pending[0].id, text: 'A question for you.' }).push, 'b'.repeat(32));
  assert.ok(!JSON.stringify(f.s.admin()).includes('b'.repeat(32)));
  assert.strictEqual(fresh().s.submit({ area: 'M3', text: GOOD.text }, 'a', { who: WHO, push: 'not-an-id' }).ok, true);
});

test('forget removes the sender link, the alert address and the messages but keeps the tip', () => {
  const { s, id } = withReply();
  s.message({ id, text: 'Which road was that on?' });
  s.decide({ id, action: 'approve' });
  assert.deepStrictEqual(s.forget(WHO), { ok: true, cleared: 1 });
  assert.deepStrictEqual(s.inbox(WHO), { threads: [] });
  assert.strictEqual(s.admin().approved[0].canReply, false);
  assert.strictEqual(s.list().items.length, 1);
  s.flush();
  assert.strictEqual(s.forget('bad').code, 400);
});

test('reply details survive approval and a restart, and odd saved values are dropped', () => {
  const { s, id, dir } = withReply();
  s.message({ id, text: 'Which road was that on?' });
  s.decide({ id, action: 'approve' });
  s.flush();
  const again = SUGGEST.init(dir, { now: () => Date.UTC(2026, 11, 5) });
  assert.strictEqual(again.inbox(WHO).threads[0].msgs.length, 1);
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'suggest.json'), 'utf8'));
  saved.items[0].msgs = [{ from: 'them', text: 7 }, { from: 'us', text: 'Kept message', day: '2026-12-04' }];
  fs.writeFileSync(path.join(dir, 'suggest.json'), JSON.stringify(saved));
  const odd = SUGGEST.init(dir);
  assert.deepStrictEqual(odd.admin().approved[0].msgs, [{ from: 'us', text: 'Kept message', day: '2026-12-04' }]);
  saved.items[0].who = '<script>';
  fs.writeFileSync(path.join(dir, 'suggest.json'), JSON.stringify(saved));
  const unlinked = SUGGEST.init(dir).admin().approved[0];
  assert.strictEqual(unlinked.canReply, false);
  assert.deepStrictEqual(unlinked.msgs, []);
});

test('a body cannot name its own sender: only the link the server passes counts', () => {
  const { s } = fresh();
  s.submit({ area: 'M3', text: GOOD.text, who: WHO }, 'a');
  assert.strictEqual(s.admin().pending[0].canReply, false);
});

test('turning alerts off removes the alert address from the sender\'s notes', () => {
  const { s, id } = withReply();
  s.inbox(WHO, 'c'.repeat(32));
  assert.strictEqual(s.dropPush('c'.repeat(32)), 1);
  assert.strictEqual(s.message({ id, text: 'A question for you.' }).push, null);
  assert.strictEqual(s.dropPush('c'.repeat(32)), 0);
});

test('a sender cannot fill a thread: half of it is kept for our messages', () => {
  const { s, id, clock } = withReply();
  s.message({ id, text: 'First question for you.' });
  for (let i = 0; i < 10; i++) s.answer(WHO, { ref: id, text: 'Answer number ' + i }, 'a');
  clock.t += 24 * 3600000 + 1;
  assert.strictEqual(s.answer(WHO, { ref: id, text: 'An eleventh answer overall.' }, 'a').code, 409);
  assert.strictEqual(s.message({ id, text: 'We can still write.' }).ok, true);
});

test('an account link does not pass to whoever registers the same ID later', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acct-'));
  const A = require('../../api/account.js').init(dir, { send: async () => ({}) });
  const rec = { salt: 'c2FsdA==', seals: [0, 1, 2, 3, 4].map(() => ({ iv: 'aXY=', ct: 'Y3Q=' })) };
  const t1 = 'tok_' + 'a'.repeat(28), t2 = 'tok_' + 'b'.repeat(28);
  assert.deepStrictEqual(A.register({ id: 'Same_Name', rec, token: t1, terms: true }), { ok: true });
  const first = A.keyFor('same_name', t1);
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.strictEqual(A.keyFor('Same_Name', t2), null);
  assert.strictEqual(A.idOf(first), 'Same_Name');
  A.remove({ id: 'Same_Name', token: t1 });
  assert.strictEqual(A.idOf(first), null);
  A.register({ id: 'Same_Name', rec, token: t2, terms: true });
  const second = A.keyFor('Same_Name', t2);
  assert.notStrictEqual(second, first);
  assert.strictEqual(A.idOf(first), null);
  assert.strictEqual(A.idOf(second), 'Same_Name');
});
