'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const FEED = require('../../api/feed.js');

const DAY_MS = 24 * 3600000;
const REGIONS = ['CA', 'NY', 'TX'];
const key = (n) => n.toString(16).padStart(64, '0');
const A = key(1), B = key(2), C = key(3), D = key(4), E = key(5);

function fresh(opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-'));
  const clock = { t: Date.UTC(2026, 11, 5, 12) };
  const f = FEED.init(dir, Object.assign({ now: () => clock.t, regions: REGIONS }, opts || {}));
  return { dir, clock, f };
}
const TIP = { key: A, name: 'Ann_1', kind: 'tip', area: 'M3', region: 'CA', text: 'I moved my commute thirty minutes earlier.', ip: '1.1.1.1', agree: true };
const tip = (over) => Object.assign({}, TIP, over || {});
const texts = (r) => r.items.map(p => p.text);
/* a post by `who` that others can act on; every poster has agreed */
function posted(f, over) { const r = f.post(tip(over)); assert.strictEqual(r.ok, true, JSON.stringify(r)); return r.post; }

test('a tip is stored and listed with its public fields only', () => {
  const { f } = fresh();
  const r = f.post(TIP);
  assert.strictEqual(r.ok, true);
  assert.match(r.post.id, /^[0-9a-f]{12}$/);
  const { items, next } = f.list({});
  assert.strictEqual(next, null);
  assert.deepStrictEqual(items, [{ id: r.post.id, kind: 'tip', area: 'M3', region: 'CA', name: 'Ann_1', day: '2026-12-05', text: TIP.text, helpful: 0, replies: [] }]);
});

test('talk needs no area; a tip does', () => {
  const { f } = fresh();
  assert.strictEqual(f.post(tip({ kind: 'talk', area: '' })).ok, true);
  assert.strictEqual(f.post(tip({ kind: 'talk', area: 'M8', text: 'Anyone else find winters harder here?' })).ok, true);
  assert.deepStrictEqual(f.post(tip({ area: '' })), { error: 'area' });
  assert.deepStrictEqual(f.post(tip({ area: 'M10' })), { error: 'area' });
  assert.deepStrictEqual(f.post(tip({ kind: 'talk', area: 'nope' })), { error: 'area' });
});

test('each refusal has its own reason', () => {
  const { f } = fresh();
  assert.deepStrictEqual(f.post(tip({ kind: 'poll' })), { error: 'kind' });
  assert.deepStrictEqual(f.post(tip({ region: 'ZZ' })), { error: 'region' });
  assert.deepStrictEqual(f.post(tip({ region: undefined })), { error: 'region' });
  assert.deepStrictEqual(f.post(tip({ text: 'too short' })), { error: 'short' });
  assert.deepStrictEqual(f.post(tip({ text: 42 })), { error: 'short' });
  assert.deepStrictEqual(f.post(tip({ text: 'a'.repeat(501) })), { error: 'long' });
  assert.strictEqual(f.post(tip({ text: 'a'.repeat(500) })).ok, true);
  assert.deepStrictEqual(f.post(tip({ text: 'Write to me at ann@example.com please' })), { error: 'contact' });
  assert.deepStrictEqual(f.post(tip({ text: 'Call me on 415 555 0100 any time' })), { error: 'contact' });
  assert.deepStrictEqual(f.post(tip({ text: 'Look <img src=x onerror=alert(1)> here' })), { error: 'unsafe' });
  assert.deepStrictEqual(f.post(tip({ text: 'Hidden‮characters in this text' })), { error: 'unsafe' });
  assert.deepStrictEqual(f.post(tip({ key: 'not-a-key' })), { error: 'account' });
  assert.strictEqual(f.stats().posts, 1);
});

test('line breaks and runs of spaces become single spaces', () => {
  const { f } = fresh();
  assert.strictEqual(f.post(tip({ text: '  First line\n\nsecond   line of it  ' })).post.text, 'First line second line of it');
});

test('consent is asked once, then remembered, also across a restart', () => {
  const { f, dir, clock } = fresh();
  assert.deepStrictEqual(f.post(tip({ agree: false })), { error: 'consent' });
  assert.deepStrictEqual(f.reply({ key: A, name: 'Ann_1', postId: 'x', text: 'hello', agree: undefined }), { error: 'consent' });
  assert.strictEqual(f.post(tip()).ok, true);
  assert.strictEqual(f.post(tip({ agree: false, text: 'A second thing that worked for me.' })).ok, true);
  f.flush();
  const again = FEED.init(dir, { now: () => clock.t, regions: REGIONS });
  assert.strictEqual(again.post(tip({ agree: false, text: 'A third thing that worked for me.' })).ok, true);
  assert.strictEqual(again.list({}).items.length, 3);
});

test('an account posts ten times a day, then again the next day', () => {
  const { f, clock } = fresh();
  for (let i = 0; i < 10; i++) assert.strictEqual(f.post(tip({ text: 'Thing number ' + i + ' that worked.', ip: '9.9.9.' + i })).ok, true);
  assert.deepStrictEqual(f.post(tip({ text: 'Thing number eleven that worked.', ip: '8.8.8.8' })), { error: 'rate' });
  clock.t += DAY_MS + 1;
  assert.strictEqual(f.post(tip({ text: 'Thing number eleven that worked.', ip: '8.8.8.8' })).ok, true);
});

test('deleting a post does not give the day\'s allowance back', () => {
  const { f } = fresh();
  for (let i = 0; i < 10; i++) { const p = posted(f, { text: 'Thing number ' + i + ' that worked.', ip: '9.9.9.' + i }); f.remove({ key: A, postId: p.id }); }
  assert.deepStrictEqual(f.post(tip({ text: 'Thing number eleven that worked.', ip: '8.8.8.8' })), { error: 'rate' });
});

test('one address posts twenty times a day across accounts', () => {
  const { f } = fresh();
  for (let i = 0; i < 20; i++) assert.strictEqual(f.post(tip({ key: key(100 + i), text: 'Thing number ' + i + ' that worked.' })).ok, true);
  assert.deepStrictEqual(f.post(tip({ key: key(200), text: 'One more thing that worked.' })), { error: 'rate' });
  assert.strictEqual(f.post(tip({ key: key(200), text: 'One more thing that worked.', ip: '2.2.2.2' })).ok, true);
});

test('a new account posts three times and replies ten times in its first day', () => {
  const { f } = fresh();
  const p = posted(f, { key: B, name: 'Bo' });
  for (let i = 0; i < 3; i++) assert.strictEqual(f.post(tip({ fresh: true, text: 'Thing number ' + i + ' that worked.' })).ok, true);
  assert.deepStrictEqual(f.post(tip({ fresh: true, text: 'Thing number four that worked.' })), { error: 'rate' });
  for (let i = 0; i < 10; i++) assert.strictEqual(f.reply({ key: A, name: 'Ann_1', postId: p.id, text: 'reply ' + i, fresh: true }).ok, true);
  assert.deepStrictEqual(f.reply({ key: A, name: 'Ann_1', postId: p.id, text: 'reply 11', fresh: true }), { error: 'rate' });
});

test('replies: stored under the post, oldest first, with their own refusals', () => {
  const { f, clock } = fresh();
  const p = posted(f);
  const r1 = f.reply({ key: B, name: 'Bo', postId: p.id, text: 'Same here.', agree: true });
  assert.strictEqual(r1.ok, true);
  assert.deepStrictEqual(r1.reply, { id: r1.reply.id, name: 'Bo', day: '2026-12-05', text: 'Same here.' });
  clock.t += 1000;
  f.reply({ key: A, name: 'Ann_1', postId: p.id, text: 'Glad it helps.' });
  assert.deepStrictEqual(f.list({}).items[0].replies.map(r => r.text), ['Same here.', 'Glad it helps.']);
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: 'nope', text: 'Hello' }), { error: 'none' });
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: p.id, text: '   ' }), { error: 'short' });
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: p.id, text: 'a'.repeat(301) }), { error: 'long' });
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: p.id, text: 'see www.example.com' }), { error: 'contact' });
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: p.id, text: '<b>bold</b>' }), { error: 'unsafe' });
});

test('a post takes fifty replies', () => {
  const { f } = fresh();
  const p = posted(f);
  for (let i = 0; i < 50; i++) assert.strictEqual(f.reply({ key: key(300 + i), name: 'n' + i, postId: p.id, text: 'reply ' + i, agree: true }).ok, true);
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: p.id, text: 'one more', agree: true }), { error: 'full' });
});

test('an account replies thirty times a day', () => {
  const { f } = fresh();
  const p1 = posted(f), p2 = posted(f, { text: 'Another thing that worked for me.' });
  for (let i = 0; i < 30; i++) assert.strictEqual(f.reply({ key: B, name: 'Bo', postId: i % 2 ? p1.id : p2.id, text: 'reply ' + i, agree: true }).ok, true);
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: p1.id, text: 'one more' }), { error: 'rate' });
});

test('helpful toggles, is refused on your own post, and only the count is public', () => {
  const { f } = fresh();
  const p = posted(f);
  assert.deepStrictEqual(f.helpful({ key: A, postId: p.id }), { error: 'own' });
  assert.deepStrictEqual(f.helpful({ key: B, postId: 'nope' }), { error: 'none' });
  assert.deepStrictEqual(f.helpful({ key: B, postId: p.id }), { ok: true, on: true, count: 1 });
  assert.deepStrictEqual(f.helpful({ key: C, postId: p.id }), { ok: true, on: true, count: 2 });
  assert.deepStrictEqual(f.helpful({ key: B, postId: p.id }), { ok: true, on: false, count: 1 });
  assert.strictEqual(f.list({}).items[0].helpful, 1);
});

test('three reports from established accounts hide a post everywhere', () => {
  const { f, dir, clock } = fresh();
  const p = posted(f);
  assert.deepStrictEqual(f.report({ key: A, postId: p.id }), { error: 'own' });
  assert.deepStrictEqual(f.report({ key: B, postId: 'nope' }), { error: 'none' });
  assert.deepStrictEqual(f.report({ key: B, postId: p.id }), { ok: true, hidden: false });
  assert.deepStrictEqual(f.report({ key: B, postId: p.id }), { ok: true, hidden: false });
  assert.deepStrictEqual(f.report({ key: C, postId: p.id, fresh: true }), { ok: true, hidden: false });
  assert.deepStrictEqual(f.report({ key: D, postId: p.id }), { ok: true, hidden: false });
  assert.strictEqual(f.list({}).items.length, 1);
  assert.deepStrictEqual(f.report({ key: E, postId: p.id }), { ok: true, hidden: true });
  assert.deepStrictEqual(f.list({}).items, []);
  assert.deepStrictEqual(f.helpful({ key: B, postId: p.id }), { error: 'none' });
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: p.id, text: 'hello', agree: true }), { error: 'none' });
  assert.deepStrictEqual(f.stats(), { posts: 1, hidden: 1, blocked: 0 });
  f.flush();
  const again = FEED.init(dir, { now: () => clock.t, regions: REGIONS });
  assert.deepStrictEqual(again.list({}).items, []);
  assert.strictEqual(again.admin().hidden.length, 1);
});

test('a reported reply is hidden on its own; the post stays', () => {
  const { f } = fresh();
  const p = posted(f);
  const r = f.reply({ key: B, name: 'Bo', postId: p.id, text: 'Something unkind.', agree: true }).reply;
  f.reply({ key: C, name: 'Cy', postId: p.id, text: 'Something kind.', agree: true });
  assert.deepStrictEqual(f.report({ key: B, postId: p.id, replyId: r.id }), { error: 'own' });
  assert.deepStrictEqual(f.report({ key: A, postId: p.id, replyId: 'nope' }), { error: 'none' });
  f.report({ key: A, postId: p.id, replyId: r.id });
  f.report({ key: C, postId: p.id, replyId: r.id });
  assert.deepStrictEqual(f.report({ key: D, postId: p.id, replyId: r.id }), { ok: true, hidden: true });
  assert.deepStrictEqual(f.list({}).items[0].replies.map(x => x.text), ['Something kind.']);
});

test('an account reports twenty things a day', () => {
  const { f } = fresh();
  const ids = [];
  for (let i = 0; i < 21; i++) ids.push(posted(f, { key: key(400 + i), ip: '7.7.' + i + '.1', text: 'Thing number ' + i + ' that worked.' }).id);
  for (let i = 0; i < 20; i++) assert.strictEqual(f.report({ key: B, postId: ids[i] }).ok, true);
  assert.deepStrictEqual(f.report({ key: B, postId: ids[20] }), { error: 'rate' });
  assert.deepStrictEqual(f.report({ key: B, postId: ids[0] }), { ok: true, hidden: false });
});

test('the operator restores a hidden post and reports no longer hide it', () => {
  const { f } = fresh();
  const p = posted(f);
  for (const k of [B, C, D]) f.report({ key: k, postId: p.id });
  const row = f.admin().hidden[0];
  assert.strictEqual(row.postId, p.id);
  assert.strictEqual(row.reports, 3);
  assert.strictEqual(row.key, A);
  assert.strictEqual(row.name, 'Ann_1');
  assert.deepStrictEqual(f.decide({ action: 'restore', postId: p.id }), { ok: true });
  assert.strictEqual(f.list({}).items.length, 1);
  for (const k of [B, C, D, E]) assert.deepStrictEqual(f.report({ key: k, postId: p.id }), { ok: true, hidden: false });
  assert.strictEqual(f.list({}).items.length, 1);
  assert.deepStrictEqual(f.decide({ action: 'restore', postId: 'nope' }), { error: 'none' });
  assert.deepStrictEqual(f.decide({ action: 'explode', postId: p.id }), { error: 'action' });
});

test('only the author removes a post or a reply; a post goes with its replies', () => {
  const { f } = fresh();
  const p = posted(f);
  const r = f.reply({ key: B, name: 'Bo', postId: p.id, text: 'Same here.', agree: true }).reply;
  assert.deepStrictEqual(f.remove({ key: B, postId: p.id }), { error: 'forbidden' });
  assert.deepStrictEqual(f.remove({ key: A, postId: p.id, replyId: r.id }), { error: 'forbidden' });
  assert.deepStrictEqual(f.remove({ key: A, postId: 'nope' }), { error: 'none' });
  assert.deepStrictEqual(f.remove({ key: B, postId: p.id, replyId: 'nope' }), { error: 'none' });
  assert.deepStrictEqual(f.remove({ key: B, postId: p.id, replyId: r.id }), { ok: true });
  assert.deepStrictEqual(f.list({}).items[0].replies, []);
  f.reply({ key: B, name: 'Bo', postId: p.id, text: 'Same here again.' });
  assert.deepStrictEqual(f.remove({ key: A, postId: p.id }), { ok: true });
  assert.deepStrictEqual(f.list({}).items, []);
  assert.strictEqual(f.stats().posts, 0);
});

test('filters by region, area and kind; unknown values mean all', () => {
  const { f, clock } = fresh();
  posted(f, { text: 'CA road tip, number one.' }); clock.t += 1000;
  posted(f, { region: 'NY', area: 'M4', text: 'NY money tip, number two.' }); clock.t += 1000;
  posted(f, { kind: 'talk', area: '', region: 'NY', text: 'NY talk, number three.' });
  assert.deepStrictEqual(texts(f.list({ region: 'NY' })), ['NY talk, number three.', 'NY money tip, number two.']);
  assert.deepStrictEqual(texts(f.list({ area: 'M4' })), ['NY money tip, number two.']);
  assert.deepStrictEqual(texts(f.list({ kind: 'talk' })), ['NY talk, number three.']);
  assert.deepStrictEqual(texts(f.list({ region: 'NY', kind: 'tip' })), ['NY money tip, number two.']);
  assert.strictEqual(f.list({ region: 'ZZ', area: 'nope', kind: 'poll', sort: 'odd' }).items.length, 3);
  assert.strictEqual(f.list().items.length, 3);
});

test('sorted newest first, or most helpful first then newest', () => {
  const { f, clock } = fresh();
  const one = posted(f, { text: 'The oldest of the three tips.' }); clock.t += 1000;
  const two = posted(f, { text: 'The middle one of three tips.' }); clock.t += 1000;
  posted(f, { text: 'The newest of the three tips.' });
  f.helpful({ key: B, postId: one.id }); f.helpful({ key: C, postId: one.id }); f.helpful({ key: B, postId: two.id });
  assert.deepStrictEqual(texts(f.list({})), ['The newest of the three tips.', 'The middle one of three tips.', 'The oldest of the three tips.']);
  assert.deepStrictEqual(texts(f.list({ sort: 'helpful' })), ['The oldest of the three tips.', 'The middle one of three tips.', 'The newest of the three tips.']);
});

test('pages of twenty without repeats or gaps, in both orders', () => {
  const { f, clock } = fresh();
  const all = [];
  for (let i = 0; i < 45; i++) { all.push(posted(f, { key: key(500 + i), ip: '6.' + i + '.1.1', text: 'Thing number ' + i + ' that worked.' }).id); if (i % 3) clock.t += 1000; }
  for (let i = 0; i < 45; i += 4) f.helpful({ key: B, postId: all[i] });
  for (const sort of ['new', 'helpful']) {
    const seen = [];
    let after, pages = 0;
    do { const r = f.list({ sort, after }); seen.push(...r.items.map(p => p.id)); after = r.next; pages++; assert.ok(pages < 10); } while (after);
    assert.strictEqual(pages, 3);
    assert.strictEqual(seen.length, 45);
    assert.strictEqual(new Set(seen).size, 45);
  }
});

test('paging survives posts being added, removed and re-ranked; a broken cursor starts over', () => {
  const { f, clock } = fresh();
  const all = [];
  for (let i = 0; i < 30; i++) { all.push(posted(f, { key: key(600 + i), ip: '5.' + i + '.1.1', text: 'Thing number ' + i + ' that worked.' }).id); clock.t += 1000; }
  const first = f.list({ sort: 'helpful' });
  f.remove({ key: key(600 + 5), postId: all[5] });
  f.helpful({ key: B, postId: all[2] });
  posted(f, { key: key(700), ip: '4.4.4.4', text: 'A late thing that worked for me.' });
  const second = f.list({ sort: 'helpful', after: first.next });
  assert.strictEqual(second.next, null);
  assert.ok(second.items.length <= 20);
  assert.ok(!second.items.some(p => p.id === all[5]));
  for (const bad of ['', 'zzz', '%%%', 'eyJ4IjoxfQ', 12, {}, 'a'.repeat(5000)]) assert.strictEqual(f.list({ after: bad }).items.length, 20);
});

test('the oldest post is dropped when the store is full', () => {
  const { f, clock } = fresh({ maxPosts: 3 });
  const first = posted(f, { text: 'The first of four tips here.' });
  for (const k of [B, C, D]) f.report({ key: k, postId: first.id });
  for (let i = 0; i < 3; i++) { clock.t += 1000; posted(f, { text: 'Thing number ' + i + ' that worked.' }); }
  assert.deepStrictEqual(f.stats(), { posts: 3, hidden: 0, blocked: 0 });
  assert.strictEqual(f.list({}).items.length, 3);
});

test('forgetting an account removes its posts with their replies, and its replies, marks and reports elsewhere', () => {
  const { f, dir, clock } = fresh();
  const mine = posted(f);
  f.reply({ key: B, name: 'Bo', postId: mine.id, text: 'A reply by someone else.', agree: true });
  const theirs = posted(f, { key: B, name: 'Bo', text: 'A tip by someone else here.', ip: '2.2.2.2' });
  f.reply({ key: A, name: 'Ann_1', postId: theirs.id, text: 'My reply on their post.' });
  f.reply({ key: C, name: 'Cy', postId: theirs.id, text: 'A third person replies.', agree: true });
  f.helpful({ key: A, postId: theirs.id });
  f.report({ key: A, postId: theirs.id }); f.report({ key: C, postId: theirs.id });
  assert.deepStrictEqual(f.forget(A), { ok: true });
  const left = f.list({}).items;
  assert.deepStrictEqual(left.map(p => p.id), [theirs.id]);
  assert.strictEqual(left[0].helpful, 0);
  assert.deepStrictEqual(left[0].replies.map(r => r.text), ['A third person replies.']);
  assert.deepStrictEqual(f.report({ key: D, postId: theirs.id }), { ok: true, hidden: false });
  assert.deepStrictEqual(f.post(tip({ agree: false })), { error: 'consent' });
  f.flush();
  assert.ok(!fs.readFileSync(path.join(dir, 'feed.json'), 'utf8').includes(A));
  assert.strictEqual(FEED.init(dir, { now: () => clock.t, regions: REGIONS }).list({}).items.length, 1);
});

test('the operator removes, blocks, unblocks and purges', () => {
  const { f } = fresh();
  const p = posted(f);
  const r = f.reply({ key: B, name: 'Bo', postId: p.id, text: 'Same here.', agree: true }).reply;
  const other = posted(f, { key: C, name: 'Cy', text: 'A tip by a third person.', ip: '3.3.3.3' });
  f.reply({ key: A, name: 'Ann_1', postId: other.id, text: 'My reply on their post.' });
  assert.deepStrictEqual(f.decide({ action: 'remove', postId: p.id, replyId: r.id }), { ok: true });
  assert.deepStrictEqual(f.list({}).items.find(x => x.id === p.id).replies, []);
  assert.deepStrictEqual(f.decide({ action: 'block', key: B }), { ok: true });
  assert.deepStrictEqual(f.post(tip({ key: B, name: 'Bo', text: 'I am blocked from posting.' })), { error: 'blocked' });
  assert.deepStrictEqual(f.reply({ key: B, name: 'Bo', postId: p.id, text: 'blocked' }), { error: 'blocked' });
  assert.deepStrictEqual(f.admin().blocked, [{ key: B, name: 'Bo' }]);
  assert.deepStrictEqual(f.decide({ action: 'unblock', key: B }), { ok: true });
  assert.strictEqual(f.reply({ key: B, name: 'Bo', postId: p.id, text: 'back again' }).ok, true);
  assert.deepStrictEqual(f.decide({ action: 'block', key: 'nope' }), { error: 'none' });
  assert.deepStrictEqual(f.decide({ action: 'purge', key: A }), { ok: true });
  const left = f.list({}).items;
  assert.deepStrictEqual(left.map(x => x.id), [other.id]);
  assert.deepStrictEqual(left[0].replies, []);
  assert.deepStrictEqual(f.post(tip({ text: 'I am purged and blocked now.' })), { error: 'blocked' });
  assert.deepStrictEqual(f.stats(), { posts: 1, hidden: 0, blocked: 1 });
  assert.deepStrictEqual(f.decide({ action: 'remove', postId: other.id }), { ok: true });
  assert.deepStrictEqual(f.list({}).items, []);
});

test('the operator list shows hidden items, recent posts and report counts', () => {
  const { f } = fresh();
  const p = posted(f);
  const r = f.reply({ key: B, name: 'Bo', postId: p.id, text: 'Something unkind.', agree: true }).reply;
  for (const k of [C, D, E]) f.report({ key: k, postId: p.id, replyId: r.id });
  f.report({ key: C, postId: p.id });
  const a = f.admin();
  assert.deepStrictEqual(a.hidden.map(x => [x.postId, x.replyId, x.name, x.key, x.reports, x.text]), [[p.id, r.id, 'Bo', B, 3, 'Something unkind.']]);
  assert.strictEqual(a.recent.length, 1);
  assert.strictEqual(a.recent[0].postId, p.id);
  assert.strictEqual(a.recent[0].reports, 1);
  assert.strictEqual(a.recent[0].replies.length, 1);
  assert.deepStrictEqual(a.blocked, []);
});

test('nothing public carries keys, reports or addresses', () => {
  const { f } = fresh();
  const p = posted(f);
  f.reply({ key: B, name: 'Bo', postId: p.id, text: 'Same here.', agree: true });
  f.helpful({ key: B, postId: p.id }); f.report({ key: C, postId: p.id });
  const out = JSON.stringify([f.list({}), f.list({ sort: 'helpful' })]);
  for (const secret of [A, B, C, '1.1.1.1', 'who', 'reports', 'hidden', 'cleared', '"t"']) assert.ok(!out.includes(secret), secret);
});

test('a saved file that cannot be read is set aside, and odd entries in a readable one are dropped', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-'));
  fs.writeFileSync(path.join(dir, 'feed.json'), '{not json');
  const f = FEED.init(dir, { regions: REGIONS });
  assert.deepStrictEqual(f.list({}).items, []);
  assert.ok(fs.readdirSync(dir).some(n => n.startsWith('feed.json.bad-')));
  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'feed-'));
  fs.writeFileSync(path.join(dir2, 'feed.json'), JSON.stringify({ posts: [null, 7, { id: 'x' }, { id: 'aaaaaaaaaaaa', kind: 'tip', area: 'M1', region: 'CA', name: 'Ann', who: A, t: 1, text: '<script>alert(1)</script>', helpful: 'no', reports: null, replies: [null, { id: 'bbbbbbbbbbbb', who: B, name: 'Bo', t: 2, text: 'fine' }] }], blocked: [], agreed: 'x' }));
  const g = FEED.init(dir2, { regions: REGIONS });
  const items = g.list({}).items;
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].text, '<script>alert(1)</script>');
  assert.strictEqual(items[0].helpful, 0);
  assert.deepStrictEqual(items[0].replies.map(r => r.text), ['fine']);
  assert.deepStrictEqual(g.admin().blocked, []);
});

/* ---- from the review */
test('a blocked account can no longer mark or report; it still removes its own post', () => {
  const { f } = fresh();
  const p = posted(f), mine = posted(f, { key: B, name: 'Bo' });
  assert.strictEqual(f.decide({ action: 'block', key: B }).ok, true);
  assert.deepStrictEqual(f.helpful({ key: B, postId: p.id }), { error: 'blocked' });
  assert.deepStrictEqual(f.report({ key: B, postId: p.id }), { error: 'blocked' });
  assert.strictEqual(f.report({ key: C, postId: p.id }).ok, true);
  assert.strictEqual(f.report({ key: D, postId: p.id }).ok, true);
  assert.strictEqual(f.list({}).items.length, 2, 'two counted reports do not hide');
  assert.deepStrictEqual(f.remove({ key: B, postId: mine.id }), { ok: true });
});

test('an account marks a hundred posts a day (twenty in its first day), then again the next day', () => {
  const { f, clock } = fresh({ maxPosts: 500 });
  const ids = [];
  for (let i = 0; i < 101; i++) ids.push(posted(f, { key: key(100 + i), name: 'P' + i, ip: '9.9.' + i + '.1' }).id);
  for (let i = 0; i < 100; i++) assert.strictEqual(f.helpful({ key: B, postId: ids[i] }).ok, true, 'mark ' + i);
  assert.deepStrictEqual(f.helpful({ key: B, postId: ids[100] }), { error: 'rate' });
  for (let i = 0; i < 20; i++) assert.strictEqual(f.helpful({ key: C, fresh: true, postId: ids[i] }).ok, true);
  assert.deepStrictEqual(f.helpful({ key: C, fresh: true, postId: ids[20] }), { error: 'rate' });
  clock.t += DAY_MS + 1;
  assert.strictEqual(f.helpful({ key: B, postId: ids[100] }).ok, true);
});

test('times of what an account did are not kept past a day, also for accounts that never come back', () => {
  const { f, clock, dir } = fresh();
  const p = posted(f);
  f.report({ key: B, postId: p.id });
  clock.t += DAY_MS + 1;
  posted(f, { key: C, name: 'Cy', ip: '3.3.3.3' });
  f.flush();
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'feed.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(saved.acts), [C]);
  const again = FEED.init(dir, { now: () => clock.t + DAY_MS + 1, regions: REGIONS });
  again.flush();
  assert.deepStrictEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(dir, 'feed.json'), 'utf8')).acts), []);
});

test('emoji joined with a zero-width joiner are accepted; other invisible characters are not', () => {
  const { f } = fresh();
  assert.strictEqual(f.post(tip({ text: 'Walking with the family helps \u{1F468}\u200D\u{1F469}\u200D\u{1F467}' })).ok, true);
  assert.deepStrictEqual(f.post(tip({ text: 'This one hides a \u202E reversed part' })), { error: 'unsafe' });
  assert.deepStrictEqual(f.post(tip({ text: 'This one hides a \u200B zero width space' })), { error: 'unsafe' });
});
