/* Run: node --test tools/us — an air-quality alert at a family member's home reaches the family (api/us-alerts.js) */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const A = require('../../api/us-alerts.js');

const NOW = Date.parse('2026-12-08T15:00:00Z');
const KINGS = { role: 'home', us: '36047', st: 'NY' };
const NAMES = { '36047': ['Kings', 'NY'], '06037': ['Los Angeles', 'CA'] };
const alert = (counties) => ({ event: 'Air Quality Alert', counties, ends: null });
const sub = (id, places, extra) => Object.assign({ id, places, topics: { risk: true }, lang: 'en' }, extra || {});
/* a stand-in for family.js: k1 (mom) sends from device s1, and r1 is the other member's device */
const family = (targets, sources) => ({
  alertSources: () => sources || [{ key: 'k1', name: 'mom', pushIds: ['s1'] }],
  alertTargets: (key) => (targets[key] || [])
});
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'us-alerts-fam-'));
const fakePush = (subs, sent) => ({ list: () => subs, deliver: async (id, data) => { sent.push({ id, data }); return 'sent'; } });
const okFetch = (body) => async () => ({ ok: true, status: 200, json: async () => body });
const nws = (same) => ({ features: [{ properties: { status: 'Actual', messageType: 'Alert', event: 'Air Quality Alert', ends: null, geocode: { SAME: same } } }] });

test('home county alert reaches the family', () => {
  const items = A.planFamily([alert(['36047'])], [sub('s1', [KINGS]), sub('r1', [])], family({ k1: ['r1'] }), NOW);
  assert.equal(items.length, 1);
  assert.equal(items[0].id, 'r1');
  assert.equal(items[0].from, 'mom');
  assert.equal(items[0].fam, true);
  assert.equal(items[0].key, 'fam|Air Quality Alert|36047|2026-12-08|k1');
  assert.deepEqual(items[0].place, KINGS);
  const m = A.familyMessage(items[0], NAMES);
  assert.equal(m.t, 'Air Quality Alert · family mom');
  assert.match(m.b, /^An air quality alert is in effect at your family member mom's home \(Kings, NY\)\. Limit time/);
});

test('work county does not', () => {
  const work = { role: 'work', us: '36047', st: 'NY' };
  assert.equal(A.planFamily([alert(['36047'])], [sub('s1', [work]), sub('r1', [])], family({ k1: ['r1'] }), NOW).length, 0);
  const korean = { role: 'home', sido: '서울특별시', sgg: '강남구' };
  assert.equal(A.planFamily([alert(['36047'])], [sub('s1', [korean]), sub('r1', [])], family({ k1: ['r1'] }), NOW).length, 0);
});

test('a left member gets nothing, and a gone receiver device is skipped', () => {
  /* family.js gives no targets to someone who left (or turned alerts off) */
  assert.equal(A.planFamily([alert(['36047'])], [sub('s1', [KINGS]), sub('r1', [])], family({}), NOW).length, 0);
  /* r1 unsubscribed: not in push.list() */
  assert.equal(A.planFamily([alert(['36047'])], [sub('s1', [KINGS])], family({ k1: ['r1'] }), NOW).length, 0);
  /* the sender's device is gone: no home to match */
  assert.equal(A.planFamily([alert(['36047'])], [sub('r1', [])], family({ k1: ['r1'] }), NOW).length, 0);
});

test("the sender's own alerts off does not matter, and the county name falls back to the state", () => {
  const items = A.planFamily([alert(['36047'])], [sub('s1', [KINGS], { topics: { risk: false } }), sub('r1', [])], family({ k1: ['r1'] }), NOW);
  assert.equal(items.length, 1);
  assert.match(A.familyMessage(items[0], {}).b, /mom's home \(NY\)\./);
});

test('three a day', async () => {
  const sent = [], svc = A.init(tmp(), fakePush([], sent), { timers: false, log: () => {} });
  const item = (n) => ({ id: 'r1', key: 'fam|Air Quality Alert|' + n + '|2026-12-08|k1', alert: alert([n]), place: { role: 'home', us: n, st: 'NY' }, from: 'mom', src: 'abcd1234', fam: true });
  const res = await svc.deliverFamily(['36047', '36061', '36081', '36005'].map(item), false);
  assert.deepEqual(res, { matched: 4, sent: 3, dup: 0, cap: 1, failed: 0 });
  assert.equal(sent.length, 3);
  const again = await svc.deliverFamily([item('36047')], false);
  assert.equal(again.dup, 1);
});

test("a family push has its own tag per sender, never the receiver's own 'us-air'", async () => {
  const two = family({ k1: ['r1'], k2: ['r1'] }, [{ key: 'k1', name: 'mom', pushIds: ['s1'] }, { key: 'k2', name: 'dad', pushIds: ['s2'] }]);
  const items = A.planFamily([alert(['36047'])], [sub('s1', [KINGS]), sub('s2', [KINGS]), sub('r1', [])], two, NOW);
  assert.equal(items.length, 2);
  const sent = [], svc = A.init(tmp(), fakePush([], sent), { timers: false, log: () => {} });
  await svc.deliverFamily(items, false);
  const tags = sent.map(s => s.data.tag);
  for (const t of tags) assert.match(t, /^us-air-fam-[0-9a-f]{8}$/);
  assert.notEqual(tags[0], tags[1]);
  assert.ok(!tags.includes('us-air'));
  assert.ok(!JSON.stringify(tags).includes('k1'), 'the account key itself is not the tag');
  assert.equal(sent[0].data.topic, 'risk');
  assert.equal(sent[0].data.u, '/');
});

test('poll sends own alerts first, then the family ones, with separate counts that survive the next poll', async () => {
  const dir = tmp(), sent = [];
  const subs = [sub('s1', [KINGS]), sub('r1', [KINGS])];
  const svc = A.init(dir, fakePush(subs, sent), { fetch: okFetch(nws(['036047'])), timers: false, log: () => {}, names: NAMES,
    family: family({ k1: ['r1'] }) });
  assert.deepEqual(await svc.poll(), { matched: 2, sent: 2, dup: 0, cap: 0, failed: 0 });
  assert.deepEqual(sent.map(s => s.id + ' ' + s.data.tag.replace(/[0-9a-f]{8}$/, 'H')), ['s1 us-air', 'r1 us-air', 'r1 us-air-fam-H']);
  await svc.poll();
  assert.equal(sent.length, 3, 'nothing sent twice');
  await new Promise(r => setTimeout(r, 150));
  const state = JSON.parse(fs.readFileSync(path.join(dir, 'us-alerts-state.json'), 'utf8'));
  assert.deepEqual(Object.keys(state).sort(), ['fam:r1', 'r1', 's1']);
  assert.equal(state.r1.n, 1);
  assert.equal(state['fam:r1'].n, 1);
});

test('poll asks the weather service when only a family home is in the U.S.', async () => {
  let asked = 0;
  const sent = [], subs = [sub('s1', [KINGS], { topics: { risk: false } }), sub('r1', [])];
  const svc = A.init(tmp(), fakePush(subs, sent), { fetch: async () => { asked++; return { ok: true, status: 200, json: async () => nws(['036047']) }; }, timers: false, log: () => {}, family: family({ k1: ['r1'] }) });
  await svc.poll();
  assert.equal(asked, 1);
  assert.deepEqual(sent.map(s => s.id), ['r1']);
});

test('a family failure is logged and does not undo the own alerts', async () => {
  const logs = [], sent = [];
  const broken = { alertSources: () => { throw new Error('family broke'); }, alertTargets: () => [] };
  const svc = A.init(tmp(), fakePush([sub('s1', [KINGS])], sent), { fetch: okFetch(nws(['036047'])), timers: false, log: (m) => logs.push(m), family: broken });
  await svc.poll();
  assert.equal(sent.length, 1);
  assert.ok(logs.some(l => /family broke/.test(l)));
});

test('sent marks older than 3 days are dropped at the next poll, own and family, even with nothing new to send', async () => {
  const dir = tmp(), file = path.join(dir, 'us-alerts-state.json'), old = Date.now() - 4 * 864e5, fresh = Date.now() - 3600e3;
  fs.writeFileSync(file, JSON.stringify({
    r1: { day: '2026-12-04', n: 1, sent: { 'Air Quality Alert|36047|2026-12-04': old, 'Air Quality Alert|36047|2026-12-08': fresh } },
    'fam:r1': { day: '2026-12-04', n: 1, sent: { 'fam|Air Quality Alert|36047|2026-12-04|k1': old } }
  }));
  const svc = A.init(dir, fakePush([sub('r1', [KINGS])], []), { fetch: okFetch({ features: [] }), timers: false, log: () => {} });
  await svc.poll();
  await new Promise(r => setTimeout(r, 150));
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(Object.keys(state['fam:r1'].sent), []);
  assert.ok(!JSON.stringify(state).includes('k1'), 'the account key is gone');
  assert.deepEqual(Object.keys(state.r1.sent), ['Air Quality Alert|36047|2026-12-08']);
  assert.equal(state.r1.n, 1);
});
