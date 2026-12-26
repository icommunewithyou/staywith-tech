/* Run: node --test tools/us — staywith.tech takes no Korean address and ships none (2026-12-08).
   The Korean site (rorlabs.ai) keeps its 시·도 / 시·군·구; this site neither stores one sent to it nor sends the list. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const { spawn } = require('node:child_process');
const PUSH = require('../../api/push.js');
const PLACES = require('../../api/places.js');
const { browserEngine } = require('../core-engine.js');

const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'no-kr-'));
/* every 시·도 name the Korean site has used, old and new, and a few 시·군·구 */
const KR_NAMES = /서울특별시|부산광역시|대구광역시|인천광역시|광주광역시|대전광역시|울산광역시|세종특별자치시|경기도|강원특별자치도|강원도|충청북도|충청남도|전북특별자치도|전라북도|전라남도|경상북도|경상남도|제주특별자치도|전남광주통합특별시|종로구|서초구|강남구|수원시|제주시/;
const SEOUL = { role: 'home', sido: '서울특별시', sgg: '강남구' };
const KINGS = { role: 'work', us: '36047', st: 'NY' };

/* ---- the server ---- */
test('a push subscription keeps U.S. counties only: a Korean district is dropped', () => {
  const push = PUSH.init(tmp(), { env: {} });
  assert.deepEqual(push.cleanPlaces([SEOUL, KINGS, { role: 'trip', sido: '경기도' }]), [KINGS]);
  push.subscribe({ sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: { p256dh: 'p', auth: 'a' } }, places: [SEOUL, KINGS], topics: { risk: true } });
  assert.deepEqual(push.list()[0].places, [KINGS]);
});

test('a Korean district already saved with a push subscription is dropped when the server starts', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'push.json'), JSON.stringify({
    a: { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: { p256dh: 'p', auth: 'a' } }, native: null, token: null, places: [SEOUL, KINGS], topics: { risk: true }, lang: 'en' },
    b: { sub: { endpoint: 'https://fcm.googleapis.com/fcm/send/b', keys: { p256dh: 'p', auth: 'a' } }, native: null, token: null, places: [SEOUL], topics: { risk: true }, lang: 'en' },
  }));
  const push = PUSH.init(dir, { env: {} });
  const byId = Object.fromEntries(push.list().map((r) => [r.id, r.places]));
  assert.deepEqual(byId, { a: [KINGS], b: [] });
  assert.ok(!KR_NAMES.test(fs.readFileSync(path.join(dir, 'push.json'), 'utf8')), 'written back without the Korean district');
});

test('phone-to-PC place sync keeps U.S. counties only, also for what was saved before', () => {
  const push = PUSH.init(tmp(), { env: {} });
  const places = PLACES.init(tmp(), push.cleanPlaces);
  const paired = places.pair({ places: [SEOUL, KINGS] });
  assert.deepEqual(places.claim(paired.code).places, [KINGS]);
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'places.json'), JSON.stringify({ ['a'.repeat(24)]: { places: [SEOUL, KINGS], at: 1, src: 'manual' } }));
  const again = PLACES.init(dir, push.cleanPlaces);
  assert.deepEqual(again.get('a'.repeat(24)).places, [KINGS]);
  assert.ok(!KR_NAMES.test(fs.readFileSync(path.join(dir, 'places.json'), 'utf8')), 'written back without the Korean district');
});

/* ---- the server's routes ---- */
const PORT = 41000 + Math.floor(Math.random() * 900);
let child, dir;
function call(method, pathname, body) {
  const data = body === undefined ? null : JSON.stringify(body);
  const headers = { 'X-Forwarded-For': '198.51.100.77', Origin: 'https://staywith.tech' };
  if (data) headers['Content-Type'] = 'application/json';
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: pathname, method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { let j = null; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { j = null; } resolve({ status: res.statusCode, data: j }); });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}
const score = (token, region) => ({ token, stage: 1, index_total: 90, index_modules: { M1: 10 }, index_band_95: [80, 100], factors: [], cohort_key: { country: 'US', age_band: '40s', region, occ: 'office' } });

test.before(async () => {
  dir = tmp();
  /* a score saved before this change with a Korean 시·도 in its group */
  fs.writeFileSync(path.join(dir, 'scores.json'), JSON.stringify(Object.fromEntries(Array.from({ length: 50 }, (_, i) => ['11111111-1111-4111-8111-1111111111' + String(i).padStart(2, '0'), { stage: 1, index_total: 90, ck: 'KR|40s|서울특별시|office' }]))));
  const env = Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: dir, PUSH_ADMIN_KEY: 'test-only-key', OPERATOR_EMAIL: '', RESEND_API_KEY: '', JUSO_KEY: '', DATA_GO_KR_KEY: '' });
  child = spawn(process.execPath, [path.join(ROOT, 'api', 'server.js')], { env, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { if ((await call('GET', '/api/health')).status === 200) return; } catch (e) { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('server did not start');
});
test.after(() => { if (child) child.kill(); });

test('a score is kept with a U.S. state or no region, never a Korean 시·도', async () => {
  assert.equal((await call('POST', '/api/scores', score('22222222-2222-4222-8222-222222222222', 'WA'))).status, 200);
  assert.equal((await call('POST', '/api/scores', score('33333333-3333-4333-8333-333333333333', ''))).status, 200);
  const kr = await call('POST', '/api/scores', score('44444444-4444-4444-8444-444444444444', '서울특별시'));
  assert.deepEqual([kr.status, kr.data], [400, { error: 'rejected', field: 'cohort:region' }]);
  assert.equal((await call('POST', '/api/scores', score('55555555-5555-4555-8555-555555555555', 'Seoul'))).status, 400);
  assert.equal((await call('POST', '/api/scores', score('77777777-7777-4777-8777-777777777777', 'ZZ'))).status, 400, 'a state, not any two letters');
});

test('a score saved before with a Korean 시·도 keeps its group without the 시·도', async () => {
  assert.equal((await call('GET', '/api/cohort?country=KR&age_band=40s&region=%EC%84%9C%EC%9A%B8%ED%8A%B9%EB%B3%84%EC%8B%9C&occ=office')).data.k_anonymous, false);
  assert.equal((await call('GET', '/api/cohort?country=KR&age_band=40s&region=&occ=office')).data.n, 50);
  await call('POST', '/api/scores', score('66666666-6666-4666-8666-666666666666', 'WA'));   /* the store is written again */
  await new Promise((r) => setTimeout(r, 1500));
  assert.ok(!KR_NAMES.test(fs.readFileSync(path.join(dir, 'scores.json'), 'utf8')));
});

test('the Korean road-weather and building-check routes are not on this site', async () => {
  assert.equal((await call('GET', '/api/road-weather?sido=%EC%84%9C%EC%9A%B8%ED%8A%B9%EB%B3%84%EC%8B%9C&sgg=%EC%A2%85%EB%A1%9C%EA%B5%AC')).status, 404);
  assert.equal((await call('GET', '/api/building/search?q=%EC%84%9C%EC%9A%B8%EC%8B%9C%EC%B2%AD')).status, 404);
  assert.equal((await call('GET', '/api/building/info?adm=1111010100&bun=1&ji=0')).status, 404);
});

/* ---- what the site sends to browsers ---- */
test('no page or script of the site names a Korean 시·도 or 시·군·구', () => {
  const files = fs.readdirSync(path.join(ROOT, 'site')).filter((f) => /\.(html|js|json)$/.test(f)).map((f) => 'site/' + f)
    .concat(fs.readdirSync(path.join(ROOT, 'site/assets')).filter((f) => /\.js$/.test(f) && f !== 'ror-core.js').map((f) => 'site/assets/' + f));
  const hits = files.filter((f) => KR_NAMES.test(read(f)));
  assert.deepEqual(hits, []);
});

test('no script reads the Korean region list or sends a 시·도', () => {
  for (const f of ['ror-feed', 'ror-risk', 'ror-onboard', 'ror-places', 'ror-visits', 'ror-family']) {
    const src = read('site/assets/' + f + '.js');
    assert.ok(!/KR_REGIONS|regionList\(|SHORT_SIDO|road-weather/.test(src), f);
  }
});

test('the on-device engine is built without the Korean region list, and scores U.S. answers the same', () => {
  const full = read('api/engine.js');
  const lean = browserEngine(full);
  assert.ok(!KR_NAMES.test(lean.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(sido === |\(k === )'[^']*'/g, '')), 'only the few comparisons of the Korean scoring path name a 시·도');
  assert.ok(!/종로구|서초구|제주시|수원시/.test(lean));
  const run = (src) => { const self = { __rorCore: 1 }; vm.runInNewContext(src, { self }); return self.__rorFactory(() => null); };
  const E = run(lean), F = run(full);
  assert.deepEqual(Object.keys(E.KR_REGIONS), []);
  const us = { age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, country: 'US', fx: 1 };
  assert.deepEqual(JSON.parse(JSON.stringify(E.stage1(us))), JSON.parse(JSON.stringify(F.stage1(us))));
  assert.throws(() => browserEngine('var x = 1;'), /KR-REGIONS/);
});

test('the core build takes the engine through browserEngine', () => {
  /* the obfuscated file keeps its strings encoded, so the build itself is what is checked */
  assert.match(read('tools/build-core.js'), /browserEngine\(read\('api\/engine\.js'\)\)/);
  assert.ok(!/종로구|서초구|제주시|수원시/.test(read('site/assets/ror-core.js')));
});

test('a score the browser uploads carries no 시·도 in its group, even from an answer saved with one', () => {
  const self = { __rorCore: 1 };
  vm.runInNewContext(browserEngine(read('api/engine.js')), { self });
  const E = self.__rorFactory(() => null);
  const s1 = { age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, country: 'US', fx: 1, sido: '서울특별시', sgg: '강남구' };
  const pay = E.serverPayload('11111111-1111-4111-8111-111111111111', s1, E.stage1(s1));
  assert.equal(pay.cohort_key.region, '');
  assert.ok(!KR_NAMES.test(JSON.stringify(pay)));
});

/* ---- the policy ---- */
test('the privacy policy no longer speaks of a Korean address', () => {
  for (const f of ['site/privacy.html', 'tools/legal/privacy.html']) {
    const t = read(f);
    assert.ok(!/Korean address|시·도/.test(t), f);
  }
});
