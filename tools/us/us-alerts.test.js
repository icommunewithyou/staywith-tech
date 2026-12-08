/* Run: node --test tools/us — U.S. air-quality alerts (api/us-alerts.js) and U.S. places in subscriptions (api/push.js) */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const A = require('../../api/us-alerts.js');
const PUSH = require('../../api/push.js');

const NOW = Date.parse('2026-11-28T12:00:00Z');
const feature = (over) => ({ properties: { status: 'Actual', messageType: 'Alert', event: 'Air Quality Alert', ends: '2026-11-29T03:00:00Z', geocode: { SAME: ['006037', '006059'] }, ...over } });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'us-alerts-'));
const sub = (id, places, risk) => ({ id, places, topics: { risk: risk !== false }, lang: 'en' });
const fakePush = (subs, sent) => ({ list: () => subs, deliver: async (id, data) => { sent.push({ id, data }); return 'sent'; } });
const okFetch = (body, calls) => async (url, init) => { calls.push({ url, init }); return { ok: true, status: 200, json: async () => body }; };

test('parse keeps real air-quality alerts still in effect and turns SAME codes into county codes', () => {
  const out = A.parse({ features: [feature({}), feature({ event: 'Flood Warning' }), feature({ messageType: 'Cancel' }), feature({ status: 'Test' }),
    feature({ ends: '2026-11-28T11:00:00Z' }), feature({ geocode: { SAME: ['6037', 6037, 'abcdef'] } }), feature({ ends: null, expires: '2026-11-28T18:00:00Z', geocode: { SAME: ['036061', '036061'] } }), null, {}] }, NOW);
  assert.deepEqual(out, [{ event: 'Air Quality Alert', counties: ['06037', '06059'], ends: '2026-11-29T03:00:00.000Z' }, { event: 'Air Quality Alert', counties: ['36061'], ends: '2026-11-28T18:00:00.000Z' }]);
  assert.deepEqual(A.parse(null, NOW), []);
  assert.deepEqual(A.parse({ features: 'x' }, NOW), []);
});

test('plan matches subscribers by their U.S. county and the risk topic, once per county a day', () => {
  const alerts = A.parse({ features: [feature({}), feature({})] }, NOW);
  const subs = [sub('a', [{ role: 'home', us: '06037', st: 'CA' }]), sub('b', [{ role: 'home', us: '36061', st: 'NY' }]), sub('c', [{ role: 'home', us: '06037', st: 'CA' }], false),
    sub('d', [{ role: 'home', sido: '서울특별시', sgg: '강남구' }]), sub('e', [{ role: 'home', us: '06037', st: 'CA' }, { role: 'work', us: '06059', st: 'CA' }])];
  const out = A.plan(alerts, subs, NOW);
  assert.deepEqual(out.map(o => o.id + ' ' + o.key), ['a Air Quality Alert|06037|2026-11-28', 'e Air Quality Alert|06037|2026-11-28', 'e Air Quality Alert|06059|2026-11-28']);
});

test('message names the county when it is known', () => {
  const item = { place: { role: 'work', us: '06037', st: 'CA' }, alert: { event: 'Air Quality Alert' } };
  assert.equal(A.message(item, { '06037': ['Los Angeles', 'CA'] }).t, 'Air Quality Alert · Los Angeles, CA');
  assert.match(A.message(item, {}).t, /· CA$/);
  assert.match(A.message(item, {}).b, /where your work is/);
});

test('poll sends once, then treats the same alert as already sent, and stops at two a day', async () => {
  const sent = [], calls = [], places = ['06037', '06059', '06065'].map(us => ({ role: 'other', us, st: 'CA' }));
  const body = { features: [feature({ ends: null, geocode: { SAME: ['006037', '006059', '006065'] } })] };
  const svc = A.init(tmp(), fakePush([sub('a', places)], sent), { fetch: okFetch(body, calls), timers: false, log: () => {} });
  assert.deepEqual(await svc.poll(), { matched: 3, sent: 2, dup: 0, cap: 1, failed: 0 });
  assert.deepEqual(await svc.poll(), { matched: 3, sent: 0, dup: 2, cap: 1, failed: 0 });
  assert.equal(sent.length, 2);
  assert.equal(sent[0].data.topic, 'risk');
  assert.match(calls[0].url, /^https:\/\/api\.weather\.gov\/alerts\/active\?status=actual&event=Air%20Quality%20Alert$/);
  assert.equal(calls[0].init.headers['User-Agent'], 'air-quality-alerts/1.0');
});

test('poll asks the weather service nothing while no subscriber has a U.S. county', async () => {
  const calls = [], svc = A.init(tmp(), fakePush([sub('k', [{ role: 'home', sido: '서울특별시', sgg: null }])], []), { fetch: okFetch({ features: [] }, calls), timers: false, log: () => {} });
  assert.equal(await svc.poll(), null);
  assert.equal(calls.length, 0);
});

test('a failed request is reported in the status and sends nothing', async () => {
  const sent = [], logs = [];
  const svc = A.init(tmp(), fakePush([sub('a', [{ role: 'home', us: '06037', st: 'CA' }])], sent), { fetch: async () => ({ ok: false, status: 503 }), timers: false, log: (m) => logs.push(m) });
  assert.equal(await svc.poll(), null);
  assert.equal(svc.status().lastError, 'NWS HTTP 503');
  assert.equal(sent.length, 0);
  assert.equal(logs.length, 1);
});

test('dryRun reports who would be alerted without sending or saving', async () => {
  const sent = [], dir = tmp();
  const svc = A.init(dir, fakePush([sub('a', [{ role: 'home', us: '06037', st: 'CA' }])], sent), { fetch: okFetch({}, []), timers: false, names: { '06037': ['Los Angeles', 'CA'] } });
  const out = await svc.dryRun({ features: [feature({ ends: null })] });
  assert.equal(out.wouldSend.sent, 1);
  assert.equal(out.sample[0].t, 'Air Quality Alert · Los Angeles, CA');
  assert.equal(sent.length, 0);
  assert.equal(fs.existsSync(path.join(dir, 'us-alerts-state.json')), false);
});

test('a subscription keeps a U.S. county as a 5-digit code and state, and still keeps Korean districts', () => {
  const push = PUSH.init(tmp(), { env: {} });
  assert.deepEqual(push.cleanPlaces([{ role: 'home', us: '06037', st: 'CA', zip: '90012', lat: 34 }, { role: 'work', sido: '서울특별시', sgg: '강남구' }, { role: 'x', us: '6037' }, { us: '06037', st: 'California' }, { us: '06000', st: 'CA' }, null]),
    [{ role: 'home', us: '06037', st: 'CA' }, { role: 'work', sido: '서울특별시', sgg: '강남구' }, { role: 'other', us: '06037', st: null }]);
});

test('the state of someone who unsubscribed is dropped at the next poll', async () => {
  const dir = tmp(), file = path.join(dir, 'us-alerts-state.json'), subs = [sub('a', [{ role: 'home', us: '06037', st: 'CA' }])];
  fs.writeFileSync(file, JSON.stringify({ gone: { day: '2026-11-27', n: 1, sent: {} }, a: { day: '2026-11-27', n: 0, sent: {} } }));
  const svc = A.init(dir, fakePush(subs, []), { fetch: okFetch({ features: [] }, []), timers: false, log: () => {} });
  await svc.poll();
  await new Promise(r => setTimeout(r, 150));
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))), ['a']);
});

/* ---- weekly summary: what was sent is remembered for the summary and the Monday push, and only what was sent ---- */
function withWeek(result) {
  const records = [], sent = [];
  const week = { record: (id, e) => records.push({ id, e }) };
  const push = { list: () => [], deliver: async (id, data) => { sent.push({ id, data }); return result; } };
  return { svc: A.init(tmp(), push, { timers: false, log: () => {}, names: { '36047': ['Kings', 'NY'], '17031': ['Cook', 'IL'] }, week }), records, sent };
}
const ownItem = { id: 'r1', key: 'Air Quality Alert|36047|2026-12-08', alert: { event: 'Air Quality Alert', counties: ['36047'] }, place: { role: 'home', us: '36047', st: 'NY' } };
const famItem = { id: 'r1', key: 'fam|Air Quality Alert|17031|2026-12-08|k1', alert: { event: 'Air Quality Alert', counties: ['17031'] }, place: { role: 'home', us: '17031', st: 'IL' }, from: 'mom', src: 'abcd1234', fam: true };

test('a sent air-quality alert adds one record {k, a, fam, t}, a sent family alert one more', async () => {
  const a = withWeek('sent');
  await a.svc.deliverPlan([ownItem], false);
  assert.equal(a.records.length, 1);
  assert.deepEqual(a.records[0], { id: 'r1', e: { k: 'Air Quality Alert', a: 'Kings, NY', fam: false, t: 'Air Quality Alert · Kings, NY' } });
  assert.equal(a.records[0].e.t, a.sent[0].data.t, 'the title as sent');
  await a.svc.deliverFamily([famItem], false);
  assert.equal(a.records.length, 2);
  assert.deepEqual(a.records[1].e, { k: 'Air Quality Alert', a: 'Cook, IL', fam: true, t: 'Air Quality Alert · family mom' });
  await a.svc.deliverPlan([ownItem], false);
  assert.equal(a.records.length, 2, 'a duplicate is not sent, so not recorded');
});

test('a failed delivery adds no record, and a dry run none either', async () => {
  const a = withWeek('removed');
  await a.svc.deliverPlan([ownItem], false);
  await a.svc.deliverFamily([famItem], false);
  assert.equal(a.records.length, 0);
  const b = withWeek('sent');
  await b.svc.deliverPlan([ownItem], true);
  assert.equal(b.records.length, 0);
});

test('a record names the state when the county name is unknown', async () => {
  const a = withWeek('sent');
  await a.svc.deliverPlan([{ ...ownItem, place: { role: 'home', us: '06037', st: 'CA' }, key: 'x' }], false);
  assert.equal(a.records[0].e.a, 'CA');
});
