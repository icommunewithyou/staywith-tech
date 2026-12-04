'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const OFFERS = require('../../api/offers.js');
const INQUIRY = require('../../api/inquiry.js');

function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'offers-'));
  const clock = { t: Date.UTC(2026, 11, 4, 12) };
  return { dir, clock, o: OFFERS.init(dir, { now: () => clock.t }), q: INQUIRY.init(dir, { now: () => clock.t }) };
}
const GOOD = { company: 'Harbor Mutual', title: 'A free home safety check', body: 'Book a thirty minute visit this month.', url: 'https://example.com/check' };

test('an offer is listed with its text, link and filter, and without its counts', () => {
  const { o } = fresh();
  const made = o.create(Object.assign({}, GOOD, { filter: { sex: 'f', age: [30, 49], states: ['MA', 'NH'] } }));
  assert.strictEqual(made.ok, true);
  const items = o.list().items;
  assert.strictEqual(items.length, 1);
  assert.deepStrictEqual(Object.keys(items[0]).sort(), ['body', 'company', 'filter', 'id', 'title', 'url']);
  assert.deepStrictEqual(items[0].filter, { sex: 'f', age: [30, 49], states: ['MA', 'NH'] });
});

test('every kind of filter is kept, and unknown keys are dropped', () => {
  const { o } = fresh();
  const filter = { idx: [80, 200], area: 'M3', areaIdx: [10, 40], sex: 'm', age: [18, 64], income: [30000, 90000], states: ['CA'], extra: 'x' };
  const made = o.create(Object.assign({}, GOOD, { filter }));
  assert.strictEqual(made.ok, true);
  assert.deepStrictEqual(o.list().items[0].filter, { idx: [80, 200], area: 'M3', areaIdx: [10, 40], sex: 'm', age: [18, 64], income: [30000, 90000], states: ['CA'] });
});

test('a malformed filter is refused rather than silently widened', () => {
  const { o } = fresh();
  const bad = [{ sex: 'x' }, { age: [50, 20] }, { age: [10, 30] }, { idx: ['a', 3] }, { area: 'M12' }, { areaIdx: [1, 5] }, { states: ['Mass'] }, { income: [-5, 10] }, { states: [] }];
  for (const filter of bad) assert.deepStrictEqual(o.create(Object.assign({}, GOOD, { filter })), { error: 'filter', code: 400 }, JSON.stringify(filter));
  assert.strictEqual(o.list().items.length, 0);
});

test('offer text and links are checked', () => {
  const { o } = fresh();
  assert.strictEqual(o.create(Object.assign({}, GOOD, { url: 'http://example.com' })).error, 'url');
  assert.strictEqual(o.create(Object.assign({}, GOOD, { url: 'javascript:alert(1)' })).error, 'url');
  assert.strictEqual(o.create(Object.assign({}, GOOD, { url: 'https://trusted.example@evil.example/' })).error, 'url', 'a link that hides its real host behind a user name');
  assert.strictEqual(o.create(Object.assign({}, GOOD, { title: '<b>Hi</b> there now' })).error, 'text');
  assert.strictEqual(o.create(Object.assign({}, GOOD, { company: '' })).error, 'text');
  assert.strictEqual(o.create(Object.assign({}, GOOD, { body: 'x'.repeat(301) })).error, 'text');
  assert.strictEqual(o.create(null).error, 'text');
});

test('an offer leaves the list when its days run out or the operator removes it', () => {
  const { o, clock } = fresh();
  const a = o.create(Object.assign({}, GOOD, { days: 2 }));
  const b = o.create(Object.assign({}, GOOD, { title: 'A second offer here' }));
  assert.strictEqual(o.list().items.length, 2);
  clock.t += 3 * 86400000;
  assert.deepStrictEqual(o.list().items.map(i => i.id), [b.id]);
  assert.deepStrictEqual(o.remove(b.id), { ok: true });
  assert.strictEqual(o.remove(b.id).code, 404);
  assert.strictEqual(o.list().items.length, 0);
  assert.strictEqual(o.admin().length, 1, 'the expired offer stays in the operator view with its counts');
  assert.strictEqual(o.admin()[0].id, a.id);
  assert.strictEqual(o.admin()[0].active, false);
});

test('shown and opened are counted once a day per address and per offer, without keeping who', () => {
  const { o, dir, clock } = fresh();
  const { id } = o.create(GOOD);
  assert.deepStrictEqual(o.hit(id, 'shown', '198.51.100.1'), { ok: true });
  o.hit(id, 'shown', '198.51.100.1');
  o.hit(id, 'shown', '198.51.100.2');
  o.hit(id, 'click', '198.51.100.1');
  let row = o.admin()[0];
  assert.strictEqual(row.shown, 2);
  assert.strictEqual(row.click, 1);
  clock.t += 86400000 + 1;
  o.hit(id, 'shown', '198.51.100.1');
  row = o.admin()[0];
  assert.strictEqual(row.shown, 3);
  assert.strictEqual(o.hit(id, 'other', '198.51.100.1').code, 400);
  assert.strictEqual(o.hit('nope', 'shown', '198.51.100.1').code, 404);
  o.flush();
  assert.ok(!fs.readFileSync(path.join(dir, 'offers.json'), 'utf8').includes('198.51.100'));
});

test('offers survive a restart with their counts', () => {
  const { o, dir, clock } = fresh();
  const { id } = o.create(GOOD);
  o.hit(id, 'click', '198.51.100.9');
  o.notePush(id, 7);
  o.flush();
  const again = OFFERS.init(dir, { now: () => clock.t });
  assert.strictEqual(again.admin()[0].click, 1);
  assert.strictEqual(again.admin()[0].pushSent, 7);
});

const ASK = { company: 'Harbor Mutual', name: 'Dana Reyes', email: 'dana@example.com', message: 'We would like to offer home safety checks to your members.' };

test('a business enquiry is kept for the operator and can be removed', () => {
  const { q } = fresh();
  assert.deepStrictEqual(q.submit(ASK, '198.51.100.1'), { ok: true });
  const rows = q.admin();
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(rows[0].email, 'dana@example.com');
  assert.strictEqual(rows[0].day, '2026-12-04');
  assert.deepStrictEqual(q.remove(rows[0].id), { ok: true });
  assert.strictEqual(q.admin().length, 0);
});

test('an enquiry needs a real-looking address and plain text, and one address can send three a day', () => {
  const { q } = fresh();
  assert.strictEqual(q.submit(Object.assign({}, ASK, { email: 'not-an-address' }), '198.51.100.1').error, 'email');
  assert.strictEqual(q.submit(Object.assign({}, ASK, { message: 'short' }), '198.51.100.1').error, 'text');
  assert.strictEqual(q.submit(Object.assign({}, ASK, { company: '<script>' }), '198.51.100.1').error, 'text');
  assert.strictEqual(q.submit(null, '198.51.100.1').error, 'text');
  for (let i = 0; i < 3; i++) assert.strictEqual(q.submit(ASK, '198.51.100.7').ok, true);
  assert.deepStrictEqual(q.submit(ASK, '198.51.100.7'), { error: 'rate', code: 429 });
});

test('an offer that has ended is no longer counted', () => {
  const { o, clock } = fresh();
  const { id } = o.create(Object.assign({}, GOOD, { days: 1 }));
  clock.t += 2 * 86400000;
  assert.deepStrictEqual(o.hit(id, 'shown', '198.51.100.1'), { ok: true });
  assert.strictEqual(o.admin()[0].shown, 0);
});

test('counts of a filtered offer stay hidden from the operator until enough browsers are in them', () => {
  const { o } = fresh();
  const { id } = o.create(Object.assign({}, GOOD, { filter: { sex: 'f' } }));
  const open = o.create(GOOD).id;
  for (let i = 0; i < OFFERS.MIN_COUNT - 1; i++) { o.hit(id, 'shown', '198.51.100.' + i); o.hit(open, 'shown', '198.51.100.' + i); }
  const hidden = o.admin().find(x => x.id === id);
  assert.strictEqual(hidden.shown, null);
  assert.strictEqual(hidden.click, null);
  assert.strictEqual(o.admin().find(x => x.id === open).shown, OFFERS.MIN_COUNT - 1, 'an offer for everyone is counted from the first');
  o.hit(id, 'shown', '203.0.113.200');
  assert.strictEqual(o.admin().find(x => x.id === id).shown, OFFERS.MIN_COUNT);
  assert.strictEqual(o.admin().find(x => x.id === id).click, null);
});

test('an IPv6 network is counted once, whatever the rest of the address', () => {
  const { o } = fresh();
  const { id } = o.create(GOOD);
  o.hit(id, 'shown', '2001:db8:1:2:aaaa::1');
  o.hit(id, 'shown', '2001:db8:1:2:bbbb::2');
  assert.strictEqual(o.admin()[0].shown, 1);
});

test('a filter with a number that is not finite is refused', () => {
  const { o } = fresh();
  assert.strictEqual(o.create(Object.assign({}, GOOD, { filter: { idx: [0, Infinity] } })).error, 'filter');
  assert.strictEqual(o.create(Object.assign({}, GOOD, { filter: { age: [NaN, 40] } })).error, 'filter');
});

test('a save in progress cannot undo what flush just wrote', async () => {
  const { o, dir, clock } = fresh();
  o.create(GOOD);
  await new Promise(r => setTimeout(r, 310));          /* the delayed write has started */
  o.create(Object.assign({}, GOOD, { title: 'The newest offer of all' }));
  o.flush();
  await new Promise(r => setTimeout(r, 200));          /* let any late rename land */
  assert.strictEqual(OFFERS.init(dir, { now: () => clock.t }).admin().length, 2);
});
