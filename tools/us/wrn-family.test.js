'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const wrn = require('../../api/wrn.js');

const GANGNAM = { sido: '서울특별시', sgg: '강남구', role: 'home' };
const warning = (kind) => ({ kind: kind, name: kind + '경보', areas: [{ sido: '서울특별시', parts: ['강남구'] }] });
const sub = (id, places, extra) => Object.assign({ id: id, places: places, topics: { risk: true }, lang: 'ko' }, extra || {});
const family = (targets) => ({
  alertSources: () => [{ key: 'k1', name: '엄마', pushIds: ['s1'] }],
  alertTargets: (key) => key === 'k1' ? targets : []
});

test("a warning at a family member's home reaches the others", () => {
  const items = wrn.planFamily([warning('호우')], [sub('s1', [GANGNAM]), sub('r1', [])], family(['r1']));
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].id, 'r1');
  assert.strictEqual(items[0].from, '엄마');
  assert.strictEqual(items[0].fam, true);
  assert.strictEqual(items[0].key, 'fam|호우경보|서울특별시|강남구|k1');
});

test('no home no alert', () => {
  const items = wrn.planFamily([warning('호우')], [sub('s1', [{ sido: '서울특별시', sgg: '강남구', role: 'work' }]), sub('r1', [])], family(['r1']));
  assert.strictEqual(items.length, 0);
});

test('gone device skipped', () => {
  assert.strictEqual(wrn.planFamily([warning('호우')], [sub('s1', [GANGNAM])], family(['r1'])).length, 0);
  assert.strictEqual(wrn.planFamily([warning('호우')], [sub('r1', [])], family(['r1'])).length, 0);
});

test("the sender's own alerts off does not matter", () => {
  const items = wrn.planFamily([warning('호우')], [sub('s1', [GANGNAM], { topics: { risk: false } }), sub('r1', [])], family(['r1']));
  assert.strictEqual(items.length, 1);
});

test('the message names the district', () => {
  const p = { w: warning('호우'), place: GANGNAM, from: '엄마', lang: 'ko' };
  const ko = wrn.familyMessage(p);
  assert.ok(ko.b.includes('가족 엄마의 집(서울 강남구)'));
  assert.strictEqual(ko.t, '호우경보 · 가족 엄마');
  const en = wrn.familyMessage(Object.assign({}, p, { lang: 'en' }));
  assert.ok(en.b.includes('family member'));
  assert.ok(en.b.includes('home ('));
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrn-fam-'));
  const calls = [];
  const push = { list: () => [], deliver: async (id, data) => { calls.push({ id, data }); return 'sent'; } };
  return { w: wrn.init(dir, push, '', () => {}), calls };
}
const item = (kind) => ({ id: 'r1', lang: 'ko', key: 'fam|' + kind + '|x', w: warning(kind), place: GANGNAM, from: '엄마', fam: true });

test('three a day per device, once per warning', async () => {
  const a = setup();
  const res = await a.w.deliverFamily(['호우', '대설', '강풍', '태풍'].map(item), false);
  assert.strictEqual(a.calls.length, 3);
  assert.strictEqual(res.sent, 3);
  assert.strictEqual(res.cap, 1);
  const b = setup();
  const res2 = await b.w.deliverFamily([item('호우'), item('호우')], false);
  assert.strictEqual(b.calls.length, 1);
  assert.strictEqual(res2.dup, 1);
});

/* ---- final review fixes ---- */
const two = () => ({
  alertSources: () => [{ key: 'k1', name: '엄마', pushIds: ['s1'] }, { key: 'k2', name: '아빠', pushIds: ['s2'] }],
  alertTargets: (key) => (key === 'k1' || key === 'k2' ? ['r1'] : [])
});

test("a family push never replaces an own-place push, nor another member's", async () => {
  const items = wrn.planFamily([warning('호우')], [sub('s1', [GANGNAM]), sub('s2', [GANGNAM]), sub('r1', [])], two());
  assert.strictEqual(items.length, 2);
  const a = setup();
  await a.w.deliverFamily(items, false);
  const tags = a.calls.map(c => c.data.tag);
  assert.strictEqual(tags.length, 2);
  for (const t of tags) assert.match(t, /^wrn-fam-호우-[0-9a-f]{8}$/);
  assert.notStrictEqual(tags[0], tags[1]);
  assert.ok(!JSON.stringify(items).includes('"src":"k1"'), 'the account key itself is not the tag');
  /* the own-place tag stays 'wrn-' + kind */
  assert.strictEqual(wrn.ownTag({ w: warning('호우') }), 'wrn-호우');
  assert.ok(!tags.includes(wrn.ownTag({ w: warning('호우') })));
});

const GAPYEONG = { sido: '경기도', sgg: '가평군', role: 'home' };
const zoneWarning = { kind: '호우', name: '호우경보', areas: [{ sido: '경기도', parts: ['경기북부'] }] };

test('a zone that cannot be mapped is said to cover parts only', () => {
  const items = wrn.planFamily([zoneWarning], [sub('s1', [GAPYEONG]), sub('r1', [])], family(['r1']));
  assert.strictEqual(items.length, 1);
  assert.strictEqual(items[0].exact, false);
  const exact = wrn.planFamily([warning('호우')], [sub('s1', [GANGNAM]), sub('r1', [])], family(['r1']));
  assert.strictEqual(exact[0].exact, true);
  const ko = wrn.familyMessage(items[0]);
  assert.strictEqual(ko.b.split('. ')[0], '가족 엄마의 집(경기 가평군)이 있는 경기 일부 지역에 호우경보가 발효 중이에요');
  const en = wrn.familyMessage(Object.assign({}, items[0], { lang: 'en' }));
  assert.match(en.b, /in parts of 경기/);
});

test('Korean family and own-place text is unchanged', () => {
  const p = { w: warning('호우'), place: GANGNAM, from: '엄마', lang: 'ko', exact: true };
  assert.deepStrictEqual(wrn.familyMessage(p), { t: '호우경보 · 가족 엄마', b: '가족 엄마의 집(서울 강남구)에 호우경보가 발효 중이에요. 하천·계곡·지하차도에 가까이 가지 마세요. 침수 우려가 있는 곳의 차량은 옮겨 두세요.' });
  assert.deepStrictEqual(wrn.message(p), { t: '호우경보 · 서울 강남구', b: '등록한 집 지역에 호우경보가 발효 중이에요. 하천·계곡·지하차도에 가까이 가지 마세요. 침수 우려가 있는 곳의 차량은 옮겨 두세요.' });
  assert.deepStrictEqual(wrn.message(Object.assign({}, p, { exact: false })).t, '호우경보 · 서울 강남구 일부');
});

test('English pushes name the warning in English', () => {
  const p = { w: warning('호우'), place: GANGNAM, from: '엄마', lang: 'en', exact: true };
  const fam = wrn.familyMessage(p), own = wrn.message(p);
  assert.strictEqual(fam.t, 'Heavy rain warning · family 엄마');
  assert.match(fam.b, /^A heavy rain warning is in effect at your family member 엄마's home \(서울 강남구\)\. /);
  assert.strictEqual(own.t, 'Heavy rain warning · 서울 강남구');
  assert.match(own.b, /^A heavy rain warning is in effect where your home is\. /);
  for (const k of ['호우', '대설', '강풍', '풍랑', '태풍', '폭염', '한파', '건조', '황사', '폭풍해일', '지진해일']) assert.ok(!/[가-힣]/.test(wrn.message({ w: warning(k), place: { sido: '서울특별시', role: 'home' }, lang: 'en', exact: true }).t.split(' · ')[0]), k);
  assert.match(wrn.message({ w: warning('안개'), place: GANGNAM, lang: 'en', exact: true }).t, /^안개 warning/);   /* a kind not in the list keeps its name */
});

test('a home known only by its province is not named twice', () => {
  const home = { sido: '경기도', sgg: null, role: 'home' };
  const items = wrn.planFamily([zoneWarning], [sub('s1', [home]), sub('r1', [])], family(['r1']));
  assert.strictEqual(items[0].exact, false);
  assert.strictEqual(wrn.familyMessage(items[0]).b.split('. ')[0], '가족 엄마의 집이 있는 경기 일부 지역에 호우경보가 발효 중이에요');
  assert.strictEqual(wrn.familyMessage(Object.assign({}, items[0], { lang: 'en' })).b.split('. ')[0], "A heavy rain warning is in effect in parts of 경기, where your family member 엄마's home is");
});

/* ---- staywith.tech: a Korean push opens the Korean site, an English one this site ---- */
test('a Korean family push links to rorlabs.ai/ko/, an English one to this site', async () => {
  const a = setup();
  await a.w.deliverFamily([item('호우'), Object.assign(item('대설'), { lang: 'en' })], false);
  assert.deepStrictEqual(a.calls.map(c => c.data.u), ['https://rorlabs.ai/ko/', '/']);
});

/* ---- weekly summary: what was sent is remembered, and only what was sent ---- */
function withWeek(result) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wrn-week-'));
  const records = [];
  const week = { record: (id, e) => records.push({ id, e }) };
  const push = { list: () => [], deliver: async () => result };
  return { w: wrn.init(dir, push, '', () => {}, undefined, week), records };
}
const ownItem = (kind) => ({ id: 'r1', lang: 'ko', key: 'own|' + kind, w: warning(kind), place: GANGNAM, exact: true });

test('a sent own warning and a sent family warning are each recorded once', async () => {
  const a = withWeek('sent');
  await a.w.deliverPlan([ownItem('호우')], false);
  await a.w.deliverFamily([item('대설')], false);
  assert.strictEqual(a.records.length, 2);
  const [own, fam] = a.records.map(r => r.e);
  assert.strictEqual(own.fam, false);
  assert.strictEqual(own.k, '호우경보');
  assert.strictEqual(own.a, '서울 강남구');
  assert.strictEqual(own.t, wrn.message(ownItem('호우')).t);
  assert.strictEqual(fam.fam, true);
  assert.strictEqual(fam.k, '대설경보');
  assert.strictEqual(fam.a, '엄마');
  assert.strictEqual(fam.t, wrn.familyMessage(item('대설')).t);
});

test('a failed delivery records nothing', async () => {
  const a = withWeek('removed');
  await a.w.deliverPlan([ownItem('호우')], false);
  await a.w.deliverFamily([item('대설')], false);
  assert.strictEqual(a.records.length, 0);
});
