/* A rehearsal of real use against the real API on this machine: 100 made-up people (50 phones, 40 desktops, 10 tablets),
   each with a device and an ID, going through sign-up, the index, alerts, the tips board, business offers and leaving.
   Nothing here touches the live site: the server runs from api/server.js in a throwaway folder, outbound connections are
   refused (no-net.js), and a stand-in push service on this machine receives the alerts and decrypts them.
   node tools/sim/simulate.js [out.json]      (takes about three minutes: it waits out the per-minute limits twice) */
'use strict';
const { spawn } = require('child_process');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const E = require('../../api/engine.js');
const MATCH = require('../../site/assets/ror-offers.js');

const API_PORT = 38100 + Math.floor(Math.random() * 400), PUSH_PORT = API_PORT + 500;
const ADMIN_KEY = 'sim-' + crypto.randomBytes(9).toString('hex');
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'ror-sim-'));
const ORIGIN = 'https://staywith.tech';
const MINUTE_AND_A_BIT = 61000;
const b64u = b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const report = { checks: [], metrics: {}, notes: [] };
function check(area, name, ok, detail) { report.checks.push({ area, name, ok: !!ok, detail: ok ? undefined : detail }); }
function note(area, text, data) { report.notes.push({ area, text, data }); }

/* ---------- the stand-in push service ---------- */
const delivered = new Map();                  /* device → [{payload, bad, ttl, vapid}] */
const devices = new Map();                    /* device → {ecdh, auth, mode} */
function decrypt(dev, body) {                 /* RFC 8291 aes128gcm, the receiving side */
  const salt = body.subarray(0, 16), idLen = body[20], asPub = body.subarray(21, 21 + idLen), ct = body.subarray(21 + idLen);
  const uaPub = dev.ecdh.getPublicKey(), shared = dev.ecdh.computeSecret(asPub);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, dev.auth, Buffer.concat([Buffer.from('WebPush: info\0'), uaPub, asPub]), 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const d = crypto.createDecipheriv('aes-128-gcm', cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
  const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
  return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString('utf8'));
}
const pushService = http.createServer((req, res) => {
  const id = req.url.split('/').pop(), dev = devices.get(id), chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    if (!dev) { res.writeHead(404); return res.end(); }
    if (dev.mode === 'gone') { res.writeHead(410); return res.end(); }
    if (dev.mode === 'error') { res.writeHead(500); return res.end(); }
    let payload = null, bad = null;
    try { payload = decrypt(dev, Buffer.concat(chunks)); } catch (e) { bad = e.message; }
    const list = delivered.get(id) || [];
    list.push({ payload, bad, ttl: req.headers.ttl, vapid: /^vapid t=.+, k=.+/.test(req.headers.authorization || '') });
    delivered.set(id, list);
    res.writeHead(201); res.end();
  });
});
const countOf = () => new Map([...delivered].map(([k, v]) => [k, v.length]));
const gotSince = (p, before) => (delivered.get(p.device) || []).length > (before.get(p.device) || 0);

/* ---------- talking to the API as a browser would ---------- */
const stats = { total: 0, byCode: {}, slow: [], limitedByIp: {} };
function call(method, p, body, who, extra) {
  return new Promise(resolve => {
    const data = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const headers = Object.assign({ Origin: ORIGIN, 'X-Forwarded-For': who ? who.ip : '203.0.113.250', 'User-Agent': who ? who.ua : 'sim' }, extra || {});
    if (data != null) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(data); }
    const t0 = Date.now();
    const req = http.request({ host: '127.0.0.1', port: API_PORT, method, path: '/api' + p, headers }, res => {
      let s = ''; res.on('data', d => s += d);
      res.on('end', () => {
        const ms = Date.now() - t0; let j = null; try { j = JSON.parse(s); } catch (e) { /* not JSON */ }
        stats.total++; stats.byCode[res.statusCode] = (stats.byCode[res.statusCode] || 0) + 1;
        if (ms > 500) stats.slow.push({ p, ms });
        if (res.statusCode === 429 && who) stats.limitedByIp[who.ip] = (stats.limitedByIp[who.ip] || 0) + 1;
        resolve({ code: res.statusCode, j, ms });
      });
    });
    req.on('error', e => { stats.total++; stats.byCode.ERR = (stats.byCode.ERR || 0) + 1; resolve({ code: 0, j: null, err: e.code || e.message }); });
    if (data != null) req.write(data);
    req.end();
  });
}
const admin = { 'X-Admin-Key': ADMIN_KEY };

/* ---------- the server ---------- */
let child = null, serverLog = '';
async function startServer() {
  child = spawn(process.execPath, ['--require', path.join(__dirname, 'no-net.js'), path.join(__dirname, '../../api/server.js')],
    { env: Object.assign({}, process.env, { PORT: String(API_PORT), DATA_DIR: DATA, SIM_PUSH_PORT: String(PUSH_PORT), PUSH_ADMIN_KEY: ADMIN_KEY, RESEND_API_KEY: '', DATA_GO_KR_KEY: '', JUSO_KEY: '' }), stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', d => { serverLog += d; }); child.stderr.on('data', d => { serverLog += d; });
  for (let i = 0; i < 60; i++) { await sleep(120); const r = await call('GET', '/health'); if (r.code === 200) return r.j; }
  throw new Error('server did not start: ' + serverLog.slice(-400));
}
function stopServer() { return new Promise(r => { child.once('exit', r); child.kill(); }); }

/* ---------- the people ---------- */
const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  android: 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  androidTab: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  win: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
};
const COUNTIES = [['25025', 'MA'], ['06037', 'CA'], ['36061', 'NY'], ['48201', 'TX'], ['17031', 'IL'], ['12086', 'FL'], ['53033', 'WA'], ['04013', 'AZ']];
function seeded(n) { let x = (n + 1) * 2654435761 % 4294967296; return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; }; }
function people() {
  const list = [];
  for (let i = 0; i < 100; i++) {
    const rnd = seeded(i);
    const kind = i < 50 ? 'phone' : i < 90 ? 'desktop' : 'tablet';
    const n = kind === 'phone' ? i : kind === 'desktop' ? i - 50 : i - 90;
    let sys, ip, canPush;
    if (kind === 'phone') {
      sys = n % 2 ? 'android' : 'iphone';
      ip = '100.64.' + (n % 5) + '.1';                          /* phones share a handful of carrier addresses */
      canPush = sys === 'android' ? rnd() < 0.7 : n % 10 === 0;  /* an iPhone gets web push only once the site is on its home screen */
    } else if (kind === 'desktop') {
      sys = n % 4 === 3 ? 'mac' : 'win';
      ip = n < 12 ? '198.51.100.7' : '198.51.' + (100 + n % 3) + '.' + (20 + n);   /* twelve sit in one office */
      canPush = rnd() < 0.5;
    } else {
      sys = n < 6 ? 'ipad' : 'androidTab';
      ip = '192.0.2.' + (10 + n);
      canPush = sys === 'androidTab';
    }
    const county = COUNTIES[i % COUNTIES.length];
    list.push({
      n: i, kind, sys, ua: UA[sys], ip, canPush,
      id: 'sim_' + kind[0] + String(n + 1).padStart(2, '0'),
      token: b64u(crypto.randomBytes(24)), score: crypto.randomUUID(),
      marketing: rnd() < 0.8, keepsOnServer: rnd() < 0.7, tips: rnd() < 0.3, leaves: i % 20 === 19,
      s1: { age: 22 + Math.floor(rnd() * 50), sex: rnd() < 0.5 ? 'f' : 'm', occ: Math.floor(rnd() * 3), house: 1 + Math.floor(rnd() * 3), income: 2500 + Math.floor(rnd() * 9000), health: Math.floor(rnd() * 3), housing: Math.floor(rnd() * 2), country: 'US', fx: 1, us: { fips: county[0], st: county[1], name: 'County' } },
      county, device: 'dev' + String(i).padStart(3, '0'), pushMode: 'ok'
    });
  }
  return list;
}
function subOf(p) {
  if (!devices.has(p.device)) { const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys(); devices.set(p.device, { ecdh, auth: crypto.randomBytes(16), mode: p.pushMode }); }
  const d = devices.get(p.device);
  return { endpoint: 'https://fcm.googleapis.com/push/' + p.device, keys: { p256dh: b64u(d.ecdh.getPublicKey()), auth: b64u(d.auth) } };
}
const fakeRec = () => ({ salt: crypto.randomBytes(16).toString('base64'), seals: [0, 1, 2, 3, 4].map(() => ({ iv: crypto.randomBytes(12).toString('base64'), ct: crypto.randomBytes(48).toString('base64') })) });
function realRec(pass, answers) {
  const salt = crypto.randomBytes(16);
  return { salt: salt.toString('base64'), seals: answers.map((a, i) => {
    const key = crypto.pbkdf2Sync(Buffer.from(a + '\n' + i, 'utf8'), salt, 250000, 32, 'sha256'), iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', key, iv);
    return { iv: iv.toString('base64'), ct: Buffer.concat([c.update(pass, 'utf8'), c.final(), c.getAuthTag()]).toString('base64') };
  }) };
}

/* one person's first visit, in the order the page makes its requests */
async function firstVisit(p, out) {
  const step = async (name, promise, want) => { const r = await promise; if (!want(r)) out.fail.push({ who: p.id, kind: p.kind, step: name, code: r.code, body: r.j, err: r.err }); return r; };
  await step('page data (model)', call('GET', '/model?set=us', null, p), r => r.code === 200 && r.j);
  await step('tips list', call('GET', '/suggest', null, p), r => r.code === 200);
  await step('id check', call('POST', '/account/check', { id: p.id }, p), r => r.code === 200 && r.j.available === true);
  const reg = await step('register', call('POST', '/account/register', { id: p.id, token: p.token, terms: true, marketing: p.marketing }, p), r => r.code === 200 && r.j.ok);
  p.registered = reg.code === 200;
  p.result = E.stage1(p.s1);
  if (p.keepsOnServer) { const s = await step('keep index', call('POST', '/scores', E.serverPayload(p.score, p.s1, p.result), p), r => r.code === 200 && r.j.ok); p.synced = s.code === 200; }
  await step('recovery seal', call('PUT', '/account/recovery', { id: p.id, token: p.token, rec: p.rec || fakeRec() }, p), r => r.code === 200);
  if (p.canPush) {
    const k = await step('alert key', call('GET', '/push/key', null, p), r => r.code === 200 && typeof r.j.key === 'string');
    if (k.code === 200) {
      const sub = subOf(p);
      const s = await step('alert subscribe', call('POST', '/push/subscribe', { sub, token: p.score, places: [{ role: 'home', us: p.county[0], st: p.county[1] }], topics: { risk: true, news: p.marketing }, lang: 'en' }, p), r => r.code === 200 && r.j.ok);
      p.subscribed = s.code === 200;
      if (p.subscribed) {
        await step('test alert', call('POST', '/push/test', { endpoint: sub.endpoint, lang: 'en' }, p), r => p.pushMode !== 'ok' || (r.code === 200 && r.j.result === 'sent'));
        if (p.marketing) { const l = await step('link alerts to consent', call('PUT', '/account/marketing', { id: p.id, token: p.token, on: true, endpoint: sub.endpoint }, p), r => r.code === 200); p.linked = l.code === 200; }
      }
    }
  }
  if (p.marketing) await step('offers list', call('GET', '/offers', null, p), r => r.code === 200 && Array.isArray(r.j.items));
  if (p.tips) { const t = await step('leave a tip', call('POST', '/suggest', { kind: 'risk', area: 'M' + (1 + p.n % 9), text: 'Sim tip number ' + p.n + ': check your smoke alarm batteries twice a year.', account: { id: p.id, token: p.token }, reply: true }, p), r => r.code === 200); p.tipped = t.code === 200; }
}
async function inBatches(list, size, fn) { for (let i = 0; i < list.length; i += size) await Promise.all(list.slice(i, i + size).map(fn)); }

async function main() {
  await new Promise(r => pushService.listen(PUSH_PORT, '127.0.0.1', r));
  const health = await startServer();
  check('start', 'server starts with an empty data folder', health && health.ok, health);
  const P = people();
  P.filter(p => p.canPush).slice(0, 4).forEach((p, i) => { p.pushMode = i < 2 ? 'gone' : 'error'; });
  /* five people get a real recovery seal so e-mail recovery can be tried */
  const ANSWERS = ['boston', 'rex', 'maplestreet', 'ford', 'mscarter'];
  P.slice(0, 5).forEach(p => { p.pass = 'sim pass ' + p.n; p.rec = realRec(p.pass, ANSWERS); });
  const anyone = { ip: '203.0.113.50', ua: UA.win };

  /* ===== A. everyone arrives within about a minute, as after an announcement ===== */
  const visit = { fail: [] }, tA = Date.now();
  await inBatches(P, 10, p => firstVisit(p, visit));
  report.metrics.firstVisitSeconds = (Date.now() - tA) / 1000;
  const byStep = {};
  visit.fail.forEach(f => {
    const k = f.step + ' → ' + (f.code || f.err) + (f.body && f.body.error ? ' ' + f.body.error : '');
    byStep[k] = byStep[k] || { n: 0, kinds: {}, who: [] };
    byStep[k].n++; byStep[k].kinds[f.kind] = (byStep[k].kinds[f.kind] || 0) + 1; if (byStep[k].who.length < 4) byStep[k].who.push(f.who);
  });
  report.metrics.firstVisitFailures = byStep;
  report.metrics.limitedByIp = Object.assign({}, stats.limitedByIp);
  check('first visit', 'all 100 people get through sign-up and their first screens', visit.fail.length === 0, { failedSteps: visit.fail.length, byStep });
  check('first visit', 'every sign-up is stored', P.filter(p => p.registered).length === 100, ['phone', 'desktop', 'tablet'].map(k => k + ' ' + P.filter(p => p.kind === k && p.registered).length + '/' + P.filter(p => p.kind === k).length));

  await sleep(MINUTE_AND_A_BIT);                                  /* let the per-minute limits clear before the next act */

  /* ===== B. the operator's numbers ===== */
  const agreedNow = () => P.filter(p => p.registered && p.marketing).length;
  const reachNow = () => P.filter(p => p.registered && p.marketing && p.linked && !p.dropped).length;
  let r = await call('GET', '/offers/admin', null, null, admin);
  check('operator', 'operator page opens with the key', r.code === 200, r);
  check('operator', 'agreed count matches the people who ticked the box', r.j && r.j.agreed === agreedNow(), { got: r.j && r.j.agreed, expected: agreedNow() });
  check('operator', 'reachable count matches agreed people with alerts on', r.j && r.j.reachable === reachNow(), { got: r.j && r.j.reachable, expected: reachNow() });
  r = await call('GET', '/push/stats', null, null, admin);
  check('operator', 'alert statistics count every subscribed browser that is still there', r.code === 200 && r.j.subscriptions === P.filter(p => p.subscribed && p.pushMode !== 'gone').length, { got: r.j && r.j.subscriptions, subscribed: P.filter(p => p.subscribed).length, gone: P.filter(p => p.subscribed && p.pushMode === 'gone').length });
  report.metrics.pushStats = r.j;

  /* ===== C. an offer for everyone, with an alert ===== */
  const GOOD = { company: 'Harbor Mutual', title: 'A free home safety check', body: 'Book a thirty minute visit this month.', url: 'https://example.com/check' };
  let before = countOf(); const tC = Date.now();
  r = await call('POST', '/offers/create', Object.assign({}, GOOD, { push: true }), null, admin);
  report.metrics.offerAlertSeconds = (Date.now() - tC) / 1000;
  const reachOk = P.filter(p => p.registered && p.marketing && p.linked && p.pushMode === 'ok');
  check('offer alert', 'offer with an alert is published', r.code === 200 && r.j.alert, r);
  check('offer alert', 'alert goes to every agreed browser that still works', r.j && r.j.alert && r.j.alert.sent === reachOk.length, { alert: r.j && r.j.alert, expected: reachOk.length });
  const got = reachOk.filter(p => gotSince(p, before) && delivered.get(p.device).slice(-1)[0].payload && delivered.get(p.device).slice(-1)[0].payload.tag === 'offer');
  check('offer alert', 'each of those devices can decrypt the alert, and it opens the offers box', got.length === reachOk.length && got.every(p => { const m = delivered.get(p.device).slice(-1)[0]; return m.payload.u === '/#offers' && m.payload.t === 'Harbor Mutual' && m.vapid; }), { got: got.length, expected: reachOk.length, sample: got[0] && delivered.get(got[0].device).slice(-1)[0] });
  const wrongly = P.filter(p => !(p.marketing && p.linked) && (delivered.get(p.device) || []).some(m => m.payload && m.payload.tag === 'offer'));
  check('offer alert', 'nobody who did not agree receives the business alert', wrongly.length === 0, wrongly.map(p => p.id));
  const offerId = r.j && r.j.id;
  P.filter(p => p.pushMode === 'gone' && p.linked).forEach(p => { p.dropped = true; });
  r = await call('GET', '/offers/admin', null, null, admin);
  check('offer alert', 'a browser the push service reports gone no longer counts as reachable', r.j && r.j.reachable === reachNow(), { reachable: r.j && r.j.reachable, expected: reachNow() });
  r = await call('POST', '/offers/create', Object.assign({}, GOOD, { title: 'Heart check for women in their 30s and 40s', filter: { sex: 'f', age: [30, 49] }, push: true }), null, admin);
  check('offer alert', 'an alert with a filter is refused', r.code === 400 && r.j.error === 'push', r);
  r = await call('POST', '/offers/create', Object.assign({}, GOOD, { title: 'Heart check for women in their 30s and 40s', filter: { sex: 'f', age: [30, 49] } }), null, admin);
  const filteredId = r.j && r.j.id;

  /* ===== D. people see offers on the site; counts ===== */
  const viewers = P.filter(p => p.registered && p.marketing);
  let matchedFiltered = 0;
  await inBatches(viewers, 10, async p => {
    const l = await call('GET', '/offers', null, p); if (l.code !== 200) return;
    const me = MATCH.profileOf(p.s1, p.result);
    for (const o of l.j.items) {
      if (!MATCH.matches(o.filter, me)) continue;
      if (o.id === filteredId) matchedFiltered++;
      await call('POST', '/offers/hit', { id: o.id, kind: 'shown' }, p);
    }
  });
  r = await call('GET', '/offers/admin', null, null, admin);
  const rowAll = r.j.offers.find(o => o.id === offerId), rowF = r.j.offers.find(o => o.id === filteredId);
  report.metrics.offerCounts = { membersWhoSawIt: viewers.length, theirDistinctAddresses: new Set(viewers.map(p => p.ip)).size, shownCountedByServer: rowAll && rowAll.shown, filteredMatchedOnDevices: matchedFiltered, filteredShownToOperator: rowF && rowF.shown };
  check('offer counts', 'the shown count equals the number of members who saw the offer', rowAll && rowAll.shown === viewers.length, report.metrics.offerCounts);
  check('offer counts', 'a filtered offer seen by fewer than 20 stays hidden from the operator', rowF && (matchedFiltered >= 20 || rowF.shown === null), report.metrics.offerCounts);

  /* ===== E. second visits ===== */
  const second = [];
  await inBatches(P.filter(p => p.registered), 10, async p => {
    const s = await call('POST', '/account/status', { id: p.id, token: p.token }, p);
    if (!(s.code === 200 && s.j.recovery === true && s.j.marketing === p.marketing)) second.push({ who: p.id, code: s.code, body: s.j });
    if (p.n % 7 === 0 && p.marketing) { const off = await call('PUT', '/account/marketing', { id: p.id, token: p.token, on: false }, p); if (off.code !== 200) second.push({ who: p.id, step: 'marketing off', code: off.code }); else { p.marketing = false; p.withdrew = true; } }
  });
  check('second visit', 'every account reports its recovery seal and its marketing choice', second.length === 0, second.slice(0, 6));
  r = await call('GET', '/offers/admin', null, null, admin);
  check('second visit', 'withdrawing consent lowers the agreed count at once', r.j.agreed === agreedNow(), { agreed: r.j.agreed, expected: agreedNow() });
  before = countOf();
  r = await call('POST', '/offers/create', Object.assign({}, GOOD, { title: 'A second offer for everyone', push: true }), null, admin);
  const stillGot = P.filter(p => p.withdrew && gotSince(p, before));
  check('second visit', 'someone who withdrew consent gets no further business alert', stillGot.length === 0, stillGot.map(p => p.id));
  /* the page's own "news" topic is a second switch for the same thing: does it follow the account's choice? */
  before = countOf();
  r = await call('POST', '/push/broadcast', { topic: 'news', title: 'News for members', body: 'A broadcast on the news topic.' }, null, admin);
  const newsToWithdrawn = P.filter(p => p.withdrew && gotSince(p, before));
  report.metrics.newsBroadcast = r.j;
  check('second visit', 'a "news" broadcast does not reach someone who withdrew marketing consent', newsToWithdrawn.length === 0, { reached: newsToWithdrawn.map(p => p.id), note: 'the alert subscription keeps its own news flag, set when alerts were turned on' });
  before = countOf();
  r = await call('POST', '/push/broadcast', { topic: 'risk', title: 'Air quality', body: 'A broadcast on the risk topic.' }, null, admin);
  report.metrics.riskBroadcast = r.j;
  check('alerts', 'a risk broadcast reaches every working subscribed browser', r.code === 200 && r.j.sent === P.filter(p => p.subscribed && p.pushMode === 'ok').length, { result: r.j, working: P.filter(p => p.subscribed && p.pushMode === 'ok').length });

  /* ===== F. phone ↔ desktop place sync ===== */
  let pairs = 0;
  for (let i = 0; i < 10; i++) {
    const phone = P[i], pc = P[62 + i];
    const a = await call('POST', '/places/pair', { places: [{ role: 'home', us: phone.county[0], st: phone.county[1] }] }, phone);
    const c = a.code === 200 ? await call('POST', '/places/claim', { code: a.j.code }, pc) : { code: 0 };
    const again = a.code === 200 ? await call('POST', '/places/claim', { code: a.j.code }, pc) : { code: 0 };
    if (a.code === 200 && c.code === 200 && c.j.places.length === 1 && again.code === 404) pairs++;
  }
  check('places', 'a phone can hand its places to a desktop once with a code', pairs === 10, { pairs });

  /* ===== G. the tips board and replies ===== */
  r = await call('GET', '/suggest/admin', null, null, admin);
  const tipsSent = P.filter(p => p.tipped).length;
  check('tips', 'the operator sees every tip that was accepted', r.code === 200 && r.j.pending.length === tipsSent, { pending: r.j && r.j.pending && r.j.pending.length, tipsSent });
  if (r.j && r.j.pending && r.j.pending.length) {
    const first = r.j.pending[0], sender = P.find(p => p.id === first.from);
    check('tips', 'the operator sees who sent a tip by ID', /^sim_/.test(first.from || ''), first);
    const d = await call('POST', '/suggest/decide', { id: first.id, action: 'approve' }, null, admin);
    check('tips', 'approving a tip works', d.code === 200, d);
    const m = await call('POST', '/suggest/message', { id: first.id, text: 'Thank you. Which alarm brand do you use?' }, null, admin);
    check('tips', 'the operator can write back', m.code === 200, m);
    report.metrics.tipReplyAlert = m.j && m.j.alert;
    if (sender) { const inbox = await call('POST', '/suggest/inbox', { account: { id: sender.id, token: sender.token } }, sender); check('tips', 'the sender finds the reply on the site', inbox.code === 200 && JSON.stringify(inbox.j).includes('alarm brand'), inbox.j); }
    const pub = await call('GET', '/suggest', null, P[0]);
    check('tips', 'an approved tip shows on the public board without the sender', pub.code === 200 && JSON.stringify(pub.j).includes('smoke alarm') && !JSON.stringify(pub.j).includes('sim_'), pub.j);
  }

  /* ===== H. business enquiries ===== */
  const ASK = { company: 'Harbor Mutual', name: 'Dana Reyes', email: 'dana@example.com', message: 'We would like to offer home safety checks to your members.' };
  r = await call('POST', '/inquiry', ASK, { ip: '203.0.113.9', ua: UA.win });
  check('enquiry', 'a business can send an enquiry', r.code === 200, r);
  const many = []; for (let i = 0; i < 4; i++) many.push((await call('POST', '/inquiry', ASK, { ip: '203.0.113.10', ua: UA.win })).code);
  check('enquiry', 'one address is held to three enquiries a day', many.join() === '200,200,200,429', many);

  /* ===== I. things that go wrong ===== */
  const newToken = () => b64u(crypto.randomBytes(24));
  r = await call('POST', '/account/register', { id: P[0].id, token: newToken(), terms: true }, P[1]);
  check('edge', 'an ID already taken is refused', r.code === 409, r);
  r = await call('POST', '/account/register', { id: P[0].id.toUpperCase(), token: newToken(), terms: true }, P[1]);
  check('edge', 'the same ID in capitals is the same ID', r.code === 409, r);
  r = await call('POST', '/account/register', { id: P[0].id, token: P[0].token, terms: true }, P[0]);
  check('edge', 'the same browser registering again is not an error', r.code === 200, r);
  r = await call('POST', '/account/status', { id: P[0].id, token: P[1].token }, P[1]);
  check('edge', 'another person’s token opens nothing', r.code === 403, r);
  r = await call('POST', '/account/register', { id: 'no terms', token: newToken(), terms: true }, P[1]);
  check('edge', 'an ID with a space is refused', r.code === 400, r);
  r = await call('POST', '/account/register', '{not json', P[1]);
  check('edge', 'broken JSON gets a clear refusal', r.code === 400, r);
  r = await call('POST', '/suggest', { kind: 'risk', area: 'M1', text: 'x'.repeat(70000) }, P[2]);
  report.metrics.oversizedAnswer = { code: r.code, err: r.err, body: r.j };
  check('edge', 'an oversized request gets an answer the page can show', r.code === 400 || r.code === 413, report.metrics.oversizedAnswer);
  r = await call('POST', '/push/subscribe', { sub: { endpoint: 'https://example.com/x', keys: {} } }, P[2]);
  check('edge', 'a malformed alert subscription is refused', r.code === 400, r);
  r = await call('POST', '/scores', Object.assign(E.serverPayload(P[0].score, P[0].s1, P[0].result), { income: 5000 }), P[0]);
  check('edge', 'a score upload carrying a personal field is rejected', r.code === 400, r);
  r = await call('GET', '/offers/admin', null, P[5]);
  check('edge', 'the operator page refuses a visitor without the key', r.code === 403, r);
  r = await call('DELETE', '/scores/' + crypto.randomUUID(), null, P[6]);
  check('edge', 'deleting an unknown index is harmless', r.code === 200 && r.j.deleted === false, r);
  r = await call('POST', '/push/unsubscribe', { endpoint: subOf(P.find(p => p.subscribed && p.pushMode === 'ok' && !p.marketing) || P[1]).endpoint }, anyone);
  note('alerts', 'Anyone who knows a browser’s push address can unsubscribe it; the address is a long secret only that browser and the server hold.', { code: r.code });

  /* e-mail recovery (no mail service configured in the rehearsal) */
  r = await call('POST', '/account/recover-pass', { id: P[0].id, answers: ['wrong', '', '', '', ''], email: 'someone@example.com', lang: 'en' }, P[0]);
  check('recovery', 'wrong answers open nothing', r.code === 400 && r.j.error === 'answers', r);
  r = await call('POST', '/account/recover-pass', { id: P[0].id, answers: ['', 'Rex', '', '', ''], email: 'someone@example.com', lang: 'en' }, P[0]);
  check('recovery', 'one right answer is accepted', r.code === 200 && r.j.ok, r);
  report.metrics.recoveryMail = r.j; report.metrics.recoveryMs = r.ms;
  const tries = []; for (let i = 0; i < 5; i++) tries.push((await call('POST', '/account/recover-pass', { id: P[1].id, answers: ['a', 'b', 'c', 'd', 'e'], email: 'someone@example.com', lang: 'en' }, P[1])).ms);
  const sixth = await call('POST', '/account/recover-pass', { id: P[1].id, answers: ['a', 'b', 'c', 'd', 'e'], email: 'someone@example.com', lang: 'en' }, P[1]);
  check('recovery', 'guessing is cut off after five tries an hour', sixth.code === 429, { sixth: sixth.code });
  report.metrics.recoveryWrongTryMs = tries;
  /* while one recovery is being checked the whole server waits: measure what a bystander feels */
  const slowOne = call('POST', '/account/recover-pass', { id: P[2].id, answers: ['a', 'b', 'c', 'd', 'e'], email: 'someone@example.com', lang: 'en' }, P[2]);
  await sleep(20); const bystander = await call('GET', '/health', null, anyone); await slowOne;
  report.metrics.bystanderDuringRecoveryMs = bystander.ms;

  /* turning alerts off, and leaving */
  const offP = P.find(p => p.linked && p.marketing && p.pushMode === 'ok');
  if (offP) {
    r = await call('POST', '/push/unsubscribe', { endpoint: subOf(offP).endpoint }, offP);
    const st = await call('POST', '/account/status', { id: offP.id, token: offP.token }, offP);
    offP.subscribed = false; offP.linked = false;
    check('leaving', 'turning alerts off keeps the marketing choice and unlinks the browser', r.code === 200 && r.j.removed === true && st.j.marketing === true, { r: r.j, st: st.j });
  }
  let left = 0; const leavers = P.filter(p => p.leaves && p.registered);
  for (const p of leavers) {
    const d = await call('POST', '/account/delete', { id: p.id, token: p.token }, p);
    const s = p.synced ? await call('DELETE', '/scores/' + p.score, null, p) : { code: 200 };
    const again = await call('POST', '/account/check', { id: p.id }, p);
    if (d.code === 200 && s.code === 200 && again.j && again.j.available === true) left++;
  }
  check('leaving', 'deleting an account frees the ID and removes the stored index', left === leavers.length, { left, of: leavers.length });
  before = countOf();
  r = await call('POST', '/push/broadcast', { topic: 'risk', title: 'After leaving', body: 'Sent after some accounts were deleted.' }, null, admin);
  const ghosts = leavers.filter(p => p.subscribed && gotSince(p, before));
  report.metrics.alertsToDeletedAccounts = { leaversWithAlerts: leavers.filter(p => p.subscribed).length, stillReached: ghosts.length };
  note('leaving', 'The API keeps a browser’s alert subscription after its account is deleted; whether the page also unsubscribes is checked in the browser test.', report.metrics.alertsToDeletedAccounts);

  /* ===== J. the busy-address problem, measured on its own ===== */
  await sleep(MINUTE_AND_A_BIT);
  const office = { ip: '198.51.100.77', ua: UA.win }, codes = [];
  for (let i = 0; i < 30; i++) codes.push((await call('GET', '/model?set=us', null, office)).code);
  report.metrics.pageDataFromOneAddress = { asked: 30, served: codes.filter(c => c === 200).length, refused: codes.filter(c => c === 429).length };
  check('shared address', 'thirty people behind one address can all load the page data within a minute', codes.every(c => c === 200), report.metrics.pageDataFromOneAddress);

  /* ===== K. restart: is everything still there? ===== */
  await sleep(700);
  const snap = async () => ({ health: (await call('GET', '/health')).j, stored: Object.keys(JSON.parse(fs.readFileSync(path.join(DATA, 'scores.json'), 'utf8'))).length, admin: (await call('GET', '/offers/admin', null, null, admin)).j, push: (await call('GET', '/push/stats', null, null, admin)).j, tips: (await call('GET', '/suggest/admin', null, null, admin)).j });
  const was = await snap();
  await sleep(700); await stopServer(); await startServer();
  const now = await snap();
  check('restart', 'stored indexes survive a restart', now.stored > 0 && now.stored === was.stored, { before: was.stored, after: now.stored });
  check('restart', 'accounts and consent survive a restart', now.admin.agreed === was.admin.agreed && now.admin.reachable === was.admin.reachable, { before: [was.admin.agreed, was.admin.reachable], after: [now.admin.agreed, now.admin.reachable] });
  check('restart', 'alert subscriptions survive a restart', now.push.subscriptions === was.push.subscriptions, { before: was.push.subscriptions, after: now.push.subscriptions });
  check('restart', 'offers, their counts and enquiries survive a restart', JSON.stringify(now.admin.offers.map(o => [o.id, o.shown, o.pushSent])) === JSON.stringify(was.admin.offers.map(o => [o.id, o.shown, o.pushSent])) && now.admin.inquiries.length === was.admin.inquiries.length, { before: was.admin.offers.map(o => [o.shown, o.pushSent]), after: now.admin.offers.map(o => [o.shown, o.pushSent]), enquiries: [was.admin.inquiries.length, now.admin.inquiries.length] });
  check('restart', 'tips survive a restart', now.tips.pending.length === was.tips.pending.length && now.tips.approved.length === was.tips.approved.length, { before: [was.tips.pending.length, was.tips.approved.length], after: [now.tips.pending.length, now.tips.approved.length] });
  r = await call('POST', '/account/status', { id: P[0].id, token: P[0].token }, P[0]);
  check('restart', 'a member can still sign in after a restart', r.code === 200, r);
  /* a write followed at once by a hard stop: how much can be lost */
  const late = { id: 'sim_late', token: newToken() };
  await call('POST', '/account/register', { id: late.id, token: late.token, terms: true }, anyone);
  await stopServer(); await startServer();
  r = await call('POST', '/account/status', { id: late.id, token: late.token }, anyone);
  report.metrics.signUpThenHardStop = r.code === 200 ? 'kept' : 'lost';
  note('restart', 'A sign-up followed within 0.3 s by a hard stop (a crash; on Windows every stop is a hard stop) is ' + report.metrics.signUpThenHardStop + '. A normal stop on the server gives pending writes one second.', null);

  report.metrics.requests = stats.total; report.metrics.byCode = stats.byCode; report.metrics.slow = stats.slow.slice(0, 20);
  report.metrics.blockedOutbound = (serverLog.match(/SIM-BLOCKED-OUTBOUND \S+/g) || []).reduce((m, l) => { const h = l.split(' ')[1]; m[h] = (m[h] || 0) + 1; return m; }, {});
  report.metrics.serverLogTail = serverLog.split('\n').filter(l => l && !l.startsWith('SIM-')).slice(-12);
  report.metrics.dataFiles = fs.readdirSync(DATA).map(f => f + ' ' + fs.statSync(path.join(DATA, f)).size);
  report.metrics.people = { phone: 50, desktop: 40, tablet: 10, withAlerts: P.filter(p => p.canPush).length, agreedAtSignUp: P.filter(p => p.marketing || p.withdrew).length, byDevice: ['iphone', 'android', 'ipad', 'androidTab', 'win', 'mac'].map(s => s + ' ' + P.filter(p => p.sys === s).length) };
  await stopServer(); pushService.close();
  fs.rmSync(DATA, { recursive: true, force: true });
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(report, null, 1));
  const bad = report.checks.filter(c => !c.ok);
  console.log(report.checks.map(c => (c.ok ? 'ok   ' : 'FAIL ') + '[' + c.area + '] ' + c.name).join('\n'));
  console.log('\n' + (report.checks.length - bad.length) + ' of ' + report.checks.length + ' checks passed');
}
main().catch(e => { console.log('SIM ERROR', e.stack, serverLog.slice(-800)); try { child.kill(); } catch (x) { /* already gone */ } process.exit(1); });
