/* ROR Labs API — two jobs, deliberately small.
   POST /api/compute  : no-store compute. Raw stage-2 inputs arrive, the engine runs in memory, the result goes back,
                        nothing is written to disk or logs (Secure Processing, business plan §4.4).
   POST /api/scores   : Risk Store. Accepts ONLY the whitelisted score payload (§4.5). Any raw field is rejected with 400.
   GET  /api/cohort   : k>=50 aggregate for a cohort key; below 50 nothing is given, not even n.
   GET  /api/cohort/groups : per country, size and index deciles of every life stage × state or county × job group of 50 or more.
   GET  /api/model    : the engine's calibration tables for on-device scoring, encrypted per response (model.js).
                        Nothing personal is sent to get it; the tables are no longer published as static files.
   DELETE /api/scores/:token : erase a token's record.
   /api/push/*        : Web Push + native app push (FCM/APNs, push-native.js) subscriptions and operator broadcasts — see README-push.md.
                        wrn.js polls 기상특보 every 10 min and alerts people in areas under a 경보 (max 2/day each).
   /api/places/*      : phone ↔ PC sync of home/work U.S. county codes via a one-time 6-digit code (places.js).
   /api/account/*     : ID + recovery (account.js); mail via Resend when RESEND_API_KEY is set (mail.js).
   /api/visits        : each page opening and once a day per browser, added to day and month totals; once a month the groups of
                        a browser that has a score (visit-groups.js). /api/visits/admin and /api/visits/admin/groups show them (visits.js). */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const E = require('./engine.js');
const PUSH = require('./push.js');
const PLACES = require('./places.js');
const MAIL = require('./mail.js');
const ACCOUNT = require('./account.js');
const MODEL = require('./model.js');
const { mapStore } = require('./store.js');
const { clientAddress } = require('./client-address.js');

const PORT = +process.env.PORT || 3000;
const DATA_DIR = process.env.DATA_DIR || '/data';
const FILE = path.join(DATA_DIR, 'scores.json');
const MAX_BODY_DEFAULT = 64 * 1024;
/* requests a minute from one address before it is asked to wait. One address is often many people (an office, a phone
   carrier), and one page load makes several requests, so this is set for a crowd; the costly routes have their own limits. */
const REQUESTS_PER_MINUTE = 600;
const TRACKED_ADDRESSES = 20000;
/* an oversized request is read this far so its sender can be told; beyond it the line is closed */
const DRAIN_LIMIT = 1024 * 1024;
/* anything that slips past a handler is written down instead of ending the process */
process.on('unhandledRejection', (e) => console.log('unhandled rejection: ' + (e && e.stack || e)));
/* after an exception nobody caught the state cannot be trusted: save what there is and leave, so the container starts clean */
process.on('uncaughtException', (e) => { console.log('uncaught exception: ' + (e && e.stack || e)); try { saveAll(); } catch (e2) { console.log('could not save on the way out (' + e2.message + ')'); } process.exit(1); });

fs.mkdirSync(DATA_DIR, { recursive: true });
/* county code → [name, state] for alert wording; alerts still work without the file, naming only the state */
function usCountyNames() { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'us', 'counties.json'), 'utf8')); } catch (e) { console.log('us county names not loaded: ' + e.message); return {}; } }
const push = PUSH.init(DATA_DIR, { subject: process.env.PUSH_SUBJECT || "https://staywith.tech", env: process.env });
/* the operator key (opkey.js): set or changed on the site's own page, else the PUSH_ADMIN_KEY setting, else none yet */
const opkey = require('./opkey.js').init(DATA_DIR, process.env.PUSH_ADMIN_KEY || '', { log: (line) => console.log(line) });
const places = PLACES.init(DATA_DIR, push.cleanPlaces);
/* families (family.js): small groups of accounts that share what each turned on */
const family = require('./family.js').init(DATA_DIR, { tz: process.env.VISITS_TZ || 'America/New_York', gradeOf: E.gradeOf, liveIds: () => new Set(push.list().map(x => x.id)) });
/* the weekly summary's memory (week.js): what was sent to each subscription, and the week the weekly push last went */
const week = require('./week.js').init(DATA_DIR, { tz: process.env.VISITS_TZ || 'America/New_York', firstHour: 11, versions: { engine: E.VERSION } });
/* 기상특보(경보) → push to people whose registered places are in the warned area; off without DATA_GO_KR_KEY */
const wrn = require('./wrn.js').init(DATA_DIR, push, process.env.DATA_GO_KR_KEY || '', undefined, family, week);
/* U.S. air-quality alerts (National Weather Service, no key) → push to people whose registered U.S. county is named; idle while nobody has one */
const US_COUNTIES = usCountyNames();
const usAlerts = require('./us-alerts.js').init(DATA_DIR, push, { userAgent: process.env.NWS_USER_AGENT || '', names: US_COUNTIES, family, week });
/* the Korean road-weather and building-check relays (roadwx.js, building.js) are not served here: staywith.tech takes no
   Korean address (2026-12-08) */
const mail = MAIL.init();
const account = ACCOUNT.init(DATA_DIR, mail);
/* safekeeping: locked copies people chose to leave here (keep.js). The request that carries one may be larger than the others. */
const KEEP = require('./keep.js');
const keep = KEEP.init(DATA_DIR);
const KEEP_BODY = KEEP.CT_MAX + 16 * 1024;
const KEEP_STATUS = { auth: 403, proof: 403, token: 403, off: 409, stale: 409, rate: 429, blob: 400, key: 400, save: 500 };
/* SNS sync (sns-sync.js): one locked slot per device of an account, as large as a safekept copy */
const SNS_SYNC = require('./sns-sync.js');
const snsSync = SNS_SYNC.init(DATA_DIR);
const SYNC_STATUS = { auth: 403, rate: 429, dev: 400, blob: 400, key: 400, since: 400, big: 413, full: 409, off: 410, save: 500 };   /* off: every device was turned off after this one turned sync on */
/* "Pass it on": tips visitors leave, shown only after the operator approves them (suggest.js) */
const suggest = require('./suggest.js').init(DATA_DIR);
/* where a feed post can be from: the fifty states, the District and the five territories (the same places sign-up takes) */
const FEED_REGIONS = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' ');
/* the community feed (feed.js). An account is "fresh" for its first day: smaller allowance, and its reports do not count toward hiding */
const FEED_FRESH_DEFAULT_MS = 24 * 3600000;
/* a setting that is not a number of milliseconds is ignored, or every account would count as established */
const FEED_FRESH_SET = Number(process.env.FEED_FRESH_MS);
const FEED_FRESH_MS = process.env.FEED_FRESH_MS !== undefined && process.env.FEED_FRESH_MS !== '' && Number.isFinite(FEED_FRESH_SET) && FEED_FRESH_SET >= 0 ? FEED_FRESH_SET : FEED_FRESH_DEFAULT_MS;
const feed = require('./feed.js').init(DATA_DIR, { regions: FEED_REGIONS });
const FEED_STATUS = { rate: 429, full: 429, account: 403, consent: 403, blocked: 403, forbidden: 403, own: 403, none: 404 };
const signups = require('./signups.js').create(Date.now);
const NEW_PUSH_PER_DAY = 30;   /* new push subscriptions from one address a day; refreshing a stored one is not counted */
const pushSubs = require('./suggest.js').counter(24 * 3600000, Date.now);
/* the operator hears when reports hide something, at most once an hour; the note carries no text and no ID */
const OPERATOR_EMAIL = process.env.OPERATOR_EMAIL || '';
const ALERT_GAP_MS = 3600000;
let lastFeedAlert = 0;
function feedAlert() {
  if (!OPERATOR_EMAIL || !mail.configured || Date.now() - lastFeedAlert < ALERT_GAP_MS) return;
  lastFeedAlert = Date.now();
  mail.send(OPERATOR_EMAIL, 'Feed: something was hidden by reports', 'Reports have hidden a post or a reply in the feed. Open the feed operator page to look at it.')
    .then(r => { if (!r.sent) console.log('feed: operator note not sent'); }, e => console.log('feed: operator note not sent (' + e.message + ')'));
}
/* who is writing in the feed: the account once its token checks out, with the ID as registered */
function feedMember(b) {
  const a = b && b.account;
  const m = a && typeof a === 'object' && typeof a.id === 'string' && typeof a.token === 'string' ? account.member(a.id, a.token) : null;
  return m ? { key: m.key, name: m.name, fresh: Date.now() - m.since < FEED_FRESH_MS } : null;
}
function feedAnswer(res, r) { return json(res, r.error ? (FEED_STATUS[r.error] || 400) : 200, r); }
/* hazard spots (hazards.js): dangerous places people post, public to read. The one request that carries a photo may be larger. */
const hazards = require('./hazards.js').init(DATA_DIR, { counties: US_COUNTIES });
const HAZARD_STATUS = { rate: 429, account: 403, consent: 403, blocked: 403, forbidden: 403, own: 403, none: 404, large: 413, save: 500, full: 507 };
const HAZARD_PHOTO_BODY = 900 * 1024;
const HAZARD_WRITES = ['/api/hazards', '/api/hazards/photo', '/api/hazards/agree', '/api/hazards/fixed', '/api/hazards/flag', '/api/hazards/delete', '/api/hazards/mine'];
const HAZARD_SWEEP_MS = 15 * 60 * 1000;
function hazardAnswer(res, r) { return json(res, r.error ? (HAZARD_STATUS[r.error] || 400) : 200, r); }
/* nothing hides a flagged spot, so the operator hears of the first flag on one, at most once an hour; the note carries no text and no ID */
let lastHazardAlert = 0;
function hazardAlert() {
  if (!OPERATOR_EMAIL || !mail.configured || Date.now() - lastHazardAlert < ALERT_GAP_MS) return;
  const before = lastHazardAlert;
  lastHazardAlert = Date.now();
  /* a note that did not go out does not use up the hour */
  const failed = (why) => { lastHazardAlert = before; console.log('hazards: operator note not sent' + why); };
  mail.send(OPERATOR_EMAIL, 'Hazard spots: something was flagged', 'A hazard spot was flagged. It is still shown. Open the hazard operator page to look at it.')
    .then(r => { if (!r.sent) failed(''); }, e => failed(' (' + e.message + ')'));
}
/* a stored photo, as an image and nothing else: no sniffing, no script, no frame */
function sendPhoto(res, file) {
  fs.readFile(file, (err, bytes) => {
    if (err) return json(res, 404, { error: 'none' });
    res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': bytes.length, 'Cache-Control': 'public, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cross-Origin-Resource-Policy': 'same-site' });
    res.end(bytes);
  });
}
/* offers from businesses for people who agreed to marketing (offers.js), and enquiries from businesses (inquiry.js) */
const OFFERS_MIN_COUNT = require('./offers.js').MIN_COUNT;
const offers = require('./offers.js').init(DATA_DIR);
const inquiry = require('./inquiry.js').init(DATA_DIR);
/* visit counts with nobody in them: day and month totals only (visits.js) */
/* visitors by group use the engine's score bands and each country's weights, and can also group the saved scores */
const visits = require('./visits.js').init(DATA_DIR, { tz: process.env.VISITS_TZ || 'America/New_York', gradeOf: E.gradeOf, weightsOf: (country) => E.weights(country), places: { US: require('./visit-groups.js').usPlaces(US_COUNTIES) }, scores: () => Object.values(store) });
/* who is writing, when a signed-in browser names its account: the account's lookup key if its token checks out */
function senderOf(b) {
  const a = b && b.account;
  if (!a || typeof a !== 'object') return { named: false, key: null };
  return { named: true, key: typeof a.id === 'string' && typeof a.token === 'string' ? account.keyFor(a.id, a.token) : null };
}
/* where an alert can reach this browser, when it sends its push address along */
function pushIdOf(b) { return b && typeof b.endpoint === 'string' && b.endpoint.length < 1024 ? push.idOf(b.endpoint) : undefined; }
/* a stop request: write everything that is still waiting to disk, then leave */
function saveAll() { for (const [name, part] of [['scores', scores], ['accounts', account], ['push', push], ['places', places], ['suggest', suggest], ['feed', feed], ['hazards', hazards], ['family', family], ['week', week], ['offers', offers], ['inquiry', inquiry], ['visits', visits]]) { try { part.flush(); } catch (e) { console.log(name + ': could not save on stop (' + e.message + ')'); } } }
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { saveAll(); setTimeout(() => process.exit(0), 200); });
const LINK_ROUTES = { '/api/account/link/start': 'linkStart', '/api/account/link/check': 'linkCheck', '/api/account/link/claim': 'linkClaim', '/api/account/devices': 'devices', '/api/account/devices/remove': 'deviceRemove' };
const LINK_STATUS = { auth: 403, code: 403, proof: 403, token: 403, rate: 429, full: 409 };
const FAMILY_STATUS = { auth: 403, code: 403, rate: 429, full: 409, already: 409, invites: 409, devices: 409, creator: 403 };
/* route → how to call the family module with the signed-in member (me), the body (b) and the address */
const FAMILY_ROUTES = {
  view: (me, b) => family.view(me, pushIdOf(b)), create: (me) => family.create(me), invite: (me) => family.invite(me),
  peek: (me, b, ip) => family.peek(me, b.code, ip), join: (me, b, ip) => family.join(me, b.code, ip),
  leave: (me) => family.leave(me), remove: (me, b) => family.remove(me, b.member), items: (me, b) => family.setItems(me, b.items),
  snap: (me, b) => family.setSnap(me, b.snap), device: (me, b) => family.setDevice(me, pushIdOf(b), b.on === true)
};
function isAdmin(req) { return opkey.check(req.headers['x-admin-key']); }
const scores = mapStore(FILE, 'scores'), store = scores.data;
/* age-group figures for the future projection: groups of 50 or more only, one answer per country per hour */
const cohortAges = require('./cohort-ages.js').cachedAges(() => Object.values(store));
const cohortGroups = require('./cohort-groups.js').cachedGroups(() => Object.values(store), placesOfLabel);
const persist = scores.save;

const ALLOWED = ['token', 'stage', 'index_total', 'index_modules', 'index_band_95', 'factors', 'cohort_key', 'data_completeness', 'source_mode', 'versions'];
const FORBIDDEN = /income|asset|salary|health|address|birth|loan|repay|visit|chronic|credit|name|email|phone|age$|sex|sido|sgg|dep|stock|invest|deriv|coin/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function validateScore(p) {
  if (!p || typeof p !== 'object') return 'body';
  if (!UUID.test(p.token || '')) return 'token';
  for (const k of Object.keys(p)) if (!ALLOWED.includes(k)) return 'field:' + k;
  /* the index has no ceiling by design (a bad tail is expressible); 5000 = 50 months of pay is the sanity bound */
  if (typeof p.index_total !== 'number' || p.index_total < 0 || p.index_total > 5000) return 'index_total';
  if (!p.index_modules || typeof p.index_modules !== 'object') return 'index_modules';
  for (const k of Object.keys(p.index_modules)) { if (!/^M[1-9]$/.test(k) || typeof p.index_modules[k] !== 'number') return 'index_modules:' + k; }
  if (!Array.isArray(p.index_band_95) || p.index_band_95.length !== 2) return 'index_band_95';
  if (!Array.isArray(p.factors) || p.factors.length > 5) return 'factors';
  for (const f of p.factors) { if (!/^M[1-9]$/.test(f.aru || '') || typeof f.share_bucket !== 'string' || f.share_bucket.length > 8) return 'factor'; for (const k of Object.keys(f)) if (FORBIDDEN.test(k) && k !== 'aru') return 'factor:' + k; }
  const c = p.cohort_key || {};
  for (const k of Object.keys(c)) { if (!['country', 'age_band', 'region', 'occ'].includes(k)) return 'cohort:' + k; if (typeof c[k] !== 'string' || c[k].length > 40) return 'cohort:' + k; }
  if (c.region !== undefined && !regionOk(c.region)) return 'cohort:region';
  return null;
}
/* a score's group region is a U.S. state, D.C. or a territory, or nothing: staywith.tech takes no Korean address (2026-12-08) */
const STATES = new Set(FEED_REGIONS);
/* or a known U.S. county code, from who also ticked the box for the county (2026-12-26) */
const COUNTY = /^\d{5}$/;
const isCounty = (r) => COUNTY.test(r) && Object.prototype.hasOwnProperty.call(US_COUNTIES, r);
const regionOk = (r) => r === '' || STATES.has(r) || isCounty(r);
/* the places a kept label counts in: its state, or its county and the state that is in */
function placesOfLabel(r) { return STATES.has(r) ? [r] : isCounty(r) ? [US_COUNTIES[r][1], r] : []; }
/* a score kept before that with a Korean 시·도 in its group keeps the group without it (written back once, at start) */
function dropKoreanRegions() {
  let changed = false;
  for (const r of Object.values(store)) {
    const p = typeof (r && r.ck) === 'string' ? r.ck.split('|') : null;
    if (p && p.length === 4 && !regionOk(p[2]) && !COUNTY.test(p[2])) { p[2] = ''; r.ck = p.join('|'); changed = true; }
  }
  if (changed) scores.saveNow();
}
dropKoreanRegions();
function cohortKey(c) { c = c || {}; return [c.country || '', c.age_band || '', c.region || '', c.occ || ''].join('|'); }
function cohortStats(key) {
  const vals = Object.values(store).filter(r => r.ck === key && typeof r.index_total === 'number').map(r => r.index_total).sort((a, b) => a - b);
  const n = vals.length;
  if (n < 50) return { n: null, median: null, k_anonymous: false };
  return { n, median: vals[Math.floor(n / 2)], k_anonymous: true };
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(obj));
}
function readBody(req, limit) {
  const MAX_BODY = limit || MAX_BODY_DEFAULT;
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    if (+req.headers['content-length'] > MAX_BODY) { req.resume(); return reject(new Error('too large')); }
    /* past the limit the rest is read and thrown away, so the sender gets an answer instead of a dropped line */
    let over = false;
    req.on('data', c => { size += c.length; if (size > MAX_BODY) { over = true; chunks.length = 0; if (size > DRAIN_LIMIT) { reject(new Error('too large')); req.destroy(); } } else if (!over) chunks.push(c); });
    req.on('end', () => { if (over) return reject(new Error('too large')); try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null); } catch (e) { reject(new Error('bad json')); } });
    req.on('error', reject);
  });
}

/* light rate limit per ip */
const hits = new Map();
function limited(ip) { const now = Date.now(); if (hits.size > TRACKED_ADDRESSES) for (const [a, t] of hits) if (!t.length || now - t[t.length - 1] >= 60000) hits.delete(a); const h = hits.get(ip) || []; const recent = h.filter(t => now - t < 60000); recent.push(now); hits.set(ip, recent); return recent.length > REQUESTS_PER_MINUTE; }
/* the operator routes for alerts share the wrong-key limit of the other operator routes */
function operator(req, res, ip) {
  if (suggest.keyBlocked(ip)) { json(res, 429, { error: 'rate' }); return false; }
  if (!isAdmin(req)) { const hasKey = opkey.state().configured; if (hasKey) suggest.keyFail(ip); json(res, 403, { error: hasKey ? 'forbidden' : 'admin key not configured' }); return false; }
  return true;
}

/* CORS: only the app shells (Capacitor local origins) call the API cross-origin; the web site is same-origin */
const CORS_ORIGINS = new Set(["https://localhost", "capacitor://localhost", "http://localhost"]);
const server = http.createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url, "http://x"); } catch (e) { return json(res, 400, { error: 'bad request' }); }
  const origin = req.headers.origin;
  if (origin && CORS_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Admin-Key");
    res.setHeader("Access-Control-Max-Age", "86400");
  }
  if (req.method === "OPTIONS") { res.writeHead(origin && CORS_ORIGINS.has(origin) ? 204 : 403); return res.end(); }
  const ip = clientAddress(req.headers['x-forwarded-for'], req.socket.remoteAddress);
  if (limited(ip)) return json(res, 429, { error: 'rate' });
  try {
    /* the operator key: anyone may ask whether one is set; setting it takes the server's setup code, changing it the current key.
       A wrong code or a wrong current key counts against the address like a wrong key on the operator pages. */
    if (req.method === 'GET' && url.pathname === '/api/operator/state') return json(res, 200, opkey.state());
    if (req.method === 'POST' && (url.pathname === '/api/operator/setup' || url.pathname === '/api/operator/change')) {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      if (suggest.keyBlocked(ip)) return json(res, 429, { error: 'rate' });
      const b = await readBody(req) || {};
      /* asked again after the wait for the body: from here to the count below nothing else runs, so a burst of wrong
         tries sent at once is counted like tries sent one by one */
      if (suggest.keyBlocked(ip)) return json(res, 429, { error: 'rate' });
      const r = url.pathname === '/api/operator/setup' ? opkey.setup(b.code, b.key) : opkey.change(req.headers['x-admin-key'], b.key);
      if (r.error === 'code' || r.error === 'forbidden') suggest.keyFail(ip);
      return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r);
    }
    if (req.method === 'GET' && url.pathname === '/api/health') return json(res, 200, { ok: true, engine: E.VERSION, model: MODEL.version() });   /* no record count: how many people use the site is not public */

    if (req.method === 'GET' && url.pathname === '/api/model') {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      if (MODEL.limited(ip)) return json(res, 429, { error: 'rate' });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex, nofollow' });
      return res.end(JSON.stringify(MODEL.payload(MODEL.setFor(url.searchParams.get('set')))));
    }

    if (req.method === 'POST' && url.pathname === '/api/compute') {
      const b = await readBody(req);
      if (!b || !b.s1) return json(res, 400, { error: 's1' });
      let result;
      if (b.stage === 2 && b.s2) result = E.stage2(b.s1, b.s2); else result = E.stage1(b.s1);
      /* raw inputs are dropped here; nothing about this request is logged or stored */
      return json(res, 200, { result, mode: 'secure', stored: false });
    }

    if (req.method === 'POST' && url.pathname === '/api/scores') {
      const b = await readBody(req);
      const err = validateScore(b);
      if (err) return json(res, 400, { error: 'rejected', field: err });
      const rec = { stage: b.stage, index_total: b.index_total, index_modules: b.index_modules, index_band_95: b.index_band_95, factors: b.factors, ck: cohortKey(b.cohort_key), data_completeness: b.data_completeness, source_mode: b.source_mode, versions: b.versions, updated_at: new Date().toISOString() };
      store[b.token] = rec; persist();
      return json(res, 200, { ok: true, cohort: cohortStats(rec.ck) });
    }

    const del = req.method === 'DELETE' && url.pathname.match(/^\/api\/scores\/([0-9a-f-]{36})$/i);
    if (del) { const had = !!store[del[1]]; delete store[del[1]]; persist(); if (had) { cohortAges.forget(); cohortGroups.forget(); } return json(res, 200, { ok: true, deleted: had }); }

    if (req.method === 'GET' && url.pathname === '/api/cohort') {
      const key = cohortKey({ country: url.searchParams.get('country') || '', age_band: url.searchParams.get('age_band') || '', region: url.searchParams.get('region') || '', occ: url.searchParams.get('occ') || '' });
      return json(res, 200, cohortStats(key));
    }
    /* ---- offers from businesses. The list is the same for everyone and asks for no account, so fetching it says nothing
       about who is asking; the browser of someone who agreed applies each filter itself and shows what fits. ---- */
    if (req.method === 'GET' && url.pathname === '/api/cohort/ages') return json(res, 200, cohortAges(url.searchParams.get('country') || ''));
    if (req.method === 'GET' && url.pathname === '/api/cohort/groups') return json(res, 200, cohortGroups(url.searchParams.get('country') || ''));
    if (req.method === 'GET' && url.pathname === '/api/offers') return json(res, 200, offers.list());
    /* shown / opened: a bare count, nothing about who */
    if (req.method === 'POST' && url.pathname === '/api/offers/hit') {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      const b = await readBody(req) || {};
      const r = offers.hit(String(b.id || ''), b.kind, ip);
      return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r);
    }
    /* every page opening: "one visit", and once a day per browser "a new day"; counted into totals, nothing about who.
       A request carrying Sec-GPC: 1 or DNT: 1 is counted as a visit only, never as a person. */
    if (req.method === 'POST' && url.pathname === '/api/visits') {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      const optout = req.headers['sec-gpc'] === '1' || req.headers['dnt'] === '1';
      const r = visits.note(await readBody(req, 1024), ip, { optout });
      return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r);
    }
    if (url.pathname === '/api/visits/admin/groups') {
      if (!operator(req, res, ip)) return;
      if (req.method !== 'GET') return json(res, 404, { error: 'not found' });
      try { return json(res, 200, visits.groups(visits.query(url.searchParams))); }
      catch (e) { return json(res, 400, { error: 'query', why: String(e.message).slice(0, 80) }); }
    }
    if (url.pathname === '/api/visits/admin') {
      if (!operator(req, res, ip)) return;
      if (req.method === 'GET') return json(res, 200, visits.report());
      return json(res, 404, { error: 'not found' });
    }
    if (req.method === 'POST' && url.pathname === '/api/inquiry') {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      const r = inquiry.submit(await readBody(req), ip);
      return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r);
    }
    if (['/api/offers/admin', '/api/offers/create', '/api/offers/remove', '/api/inquiry/remove'].includes(url.pathname)) {
      if (suggest.keyBlocked(ip)) return json(res, 429, { error: 'rate' });
      if (!isAdmin(req)) { suggest.keyFail(ip); return json(res, 403, { error: 'forbidden' }); }
      if (req.method === 'GET' && url.pathname === '/api/offers/admin') return json(res, 200, { accounts: account.stats().accounts, devices: account.stats().devices, agreed: account.stats().marketing, keeping: account.stats().keep, reachable: account.marketingPush().length, minCount: OFFERS_MIN_COUNT, offers: offers.admin(), inquiries: inquiry.admin() });
      if (req.method === 'POST' && url.pathname === '/api/offers/create') {
        const b = await readBody(req) || {};
        /* an alert cannot be narrowed by the server, which does not know who matches a filter: alerts go with offers for everyone only */
        const wantsAlert = b.push === true;
        if (wantsAlert && b.filter && typeof b.filter === 'object' && Object.keys(b.filter).length) return json(res, 400, { error: 'push' });
        const r = offers.create(b);
        if (r.error) return json(res, r.code, { error: r.error });
        if (!wantsAlert) return json(res, 200, r);
        const ids = account.marketingPush(); let sent = 0;
        const made = offers.admin().find(o => o.id === r.id);
        for (const id of ids) {
          try { const out = await push.deliver(id, { t: made.company, b: made.title, u: '/#offers', tag: 'offer' }, 86400); if (out === 'sent') sent++; else if (out === 'removed' || out === 'missing') account.dropPush(id); }
          catch (e) { console.log('offers: alert not sent (' + e.message + ')'); }
        }
        offers.notePush(r.id, sent);
        return json(res, 200, Object.assign({}, r, { alert: { matched: ids.length, sent } }));
      }
      if (req.method === 'POST' && url.pathname === '/api/offers/remove') { const b = await readBody(req) || {}; const r = offers.remove(String(b.id || '')); return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r); }
      if (req.method === 'POST' && url.pathname === '/api/inquiry/remove') { const b = await readBody(req) || {}; const r = inquiry.remove(String(b.id || '')); return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r); }
      return json(res, 404, { error: 'not found' });
    }
    /* ---- "Pass it on": anyone on the site may leave a tip; the operator key approves, rejects or removes ---- */
    if (req.method === 'GET' && url.pathname === '/api/suggest') return json(res, 200, suggest.list());
    if (req.method === 'POST' && url.pathname === '/api/suggest') {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      const b = await readBody(req);
      const from = senderOf(b);
      if (from.named && !from.key) return json(res, 403, { error: 'account' });
      const r = suggest.submit(b, ip, from.key ? { who: from.key, push: pushIdOf(b) } : undefined);
      return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r);
    }
    /* a signed-in sender who asked for replies: their threads and their answers */
    if (req.method === 'POST' && ['/api/suggest/inbox', '/api/suggest/answer'].includes(url.pathname)) {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      const b = await readBody(req);
      const from = senderOf(b);
      if (!from.key) return json(res, 403, { error: 'account' });
      const r = url.pathname === '/api/suggest/inbox' ? suggest.inbox(from.key, pushIdOf(b)) : suggest.answer(from.key, b, ip);
      return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r);
    }
    if (['/api/suggest/admin', '/api/suggest/decide', '/api/suggest/message'].includes(url.pathname)) {
      if (suggest.keyBlocked(ip)) return json(res, 429, { error: 'rate' });
      if (!isAdmin(req)) { suggest.keyFail(ip); return json(res, 403, { error: 'forbidden' }); }
      if (req.method === 'GET' && url.pathname === '/api/suggest/admin') {
        /* the operator sees the sender's ID, not the stored key */
        const a = suggest.admin(), named = i => ({ id: i.id, kind: i.kind, area: i.area, text: i.text, day: i.day, canReply: i.canReply, from: i.who ? account.idOf(i.who) : null, msgs: i.msgs });
        return json(res, 200, { pending: a.pending.map(named), approved: a.approved.map(named) });
      }
      if (req.method === 'POST' && url.pathname === '/api/suggest/message') {
        const r = suggest.message(await readBody(req));
        if (r.error) return json(res, r.code, { error: r.error });
        /* tell the sender's browser, if they have alerts on; the message waits on the site either way */
        let alert = 'none';
        if (r.push) { try { alert = await push.deliver(r.push, { t: 'ROR Labs', b: 'There’s a reply to what you left in Pass it on.', u: '/#ideas', tag: 'idea' }, 86400); } catch (e) { console.log('suggest: alert not sent (' + e.message + ')'); alert = 'failed'; } }
        return json(res, 200, { ok: true, alert });
      }
      if (req.method === 'POST' && url.pathname === '/api/suggest/decide') { const r = suggest.decide(await readBody(req)); return json(res, r.error ? r.code : 200, r.error ? { error: r.error } : r); }
    }
    /* ---- the community feed: anyone reads; a signed-up account posts, replies, marks and reports; the operator key moderates ---- */
    if (req.method === 'GET' && url.pathname === '/api/feed') {
      const q = url.searchParams;
      return json(res, 200, feed.list({ region: q.get('region'), area: q.get('area'), kind: q.get('kind'), sort: q.get('sort'), after: q.get('after') }));
    }
    if (req.method === 'POST' && ['/api/feed', '/api/feed/reply', '/api/feed/helpful', '/api/feed/report', '/api/feed/delete'].includes(url.pathname)) {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      const b = await readBody(req);
      const who = feedMember(b);
      if (!who) return json(res, 403, { error: 'account' });
      const m = { key: who.key, name: who.name, fresh: who.fresh, ip, agree: b.agree === true, postId: b.postId, replyId: b.replyId, text: b.text };
      if (url.pathname === '/api/feed') return feedAnswer(res, feed.post(Object.assign(m, { kind: b.kind, area: b.area, region: b.region })));
      if (url.pathname === '/api/feed/reply') return feedAnswer(res, feed.reply(m));
      if (url.pathname === '/api/feed/helpful') return feedAnswer(res, feed.helpful(m));
      if (url.pathname === '/api/feed/delete') return feedAnswer(res, feed.remove(m));
      const r = feed.report(m);
      if (r.hidden) feedAlert();
      /* the reporter is not told whether theirs was the report that hid it */
      return feedAnswer(res, r.error ? r : { ok: true });
    }
    if (url.pathname === '/api/feed/admin' || url.pathname === '/api/feed/decide') {
      if (!operator(req, res, ip)) return;
      if (req.method === 'GET' && url.pathname === '/api/feed/admin') return json(res, 200, Object.assign(feed.admin(), { stats: feed.stats() }));
      if (req.method === 'POST' && url.pathname === '/api/feed/decide') return feedAnswer(res, feed.decide(await readBody(req)));
    }
    /* ---- hazard spots: anyone reads; a signed-up account posts, agrees, marks fixed, flags ---- */
    if (req.method === 'GET' && url.pathname.startsWith('/api/hazards')) {
      const q = url.searchParams;
      if (url.pathname === '/api/hazards') return json(res, 200, hazards.list({ state: q.get('state'), county: q.get('county'), kind: q.get('kind'), open: q.get('open'), sort: q.get('sort'), after: q.get('after') }));
      if (url.pathname === '/api/hazards/rank') return json(res, 200, hazards.rank({ state: q.get('state') }));
      const photo = url.pathname.match(/^\/api\/hazards\/photo\/([0-9a-f]{16}\.jpg)$/);
      if (photo) { const file = hazards.photoFile(photo[1]); return file ? sendPhoto(res, file) : json(res, 404, { error: 'none' }); }
      if (url.pathname.startsWith('/api/hazards/photo/')) return json(res, 404, { error: 'none' });
      const sheet = url.pathname.match(/^\/api\/hazards\/county\/([0-9]{5})\.csv$/);
      if (sheet) {
        const csv = hazards.csv(sheet[1]);
        if (csv === null) return json(res, 404, { error: 'none' });
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="hazards-' + sheet[1] + '.csv"', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        return res.end('\uFEFF' + csv);
      }
      const one = url.pathname.match(/^\/api\/hazards\/county\/([^/]+)$/);
      if (one) { const c = hazards.county(one[1]); return c ? json(res, 200, c) : json(res, 404, { error: 'none' }); }
    }
    if (req.method === 'POST' && HAZARD_WRITES.includes(url.pathname)) {
      if (!MODEL.allowed(req)) return json(res, 403, { error: 'origin' });
      const isPhoto = url.pathname === '/api/hazards/photo';
      const b = await readBody(req, isPhoto ? HAZARD_PHOTO_BODY : undefined);
      const who = feedMember(b);
      if (!who) return json(res, 403, { error: 'account' });
      const m = { key: who.key, name: who.name, fresh: who.fresh, ip, agree: b.agree === true, id: b.id };
      if (isPhoto) return hazardAnswer(res, hazards.addPhoto(m, b.image));
      if (url.pathname === '/api/hazards') return hazardAnswer(res, hazards.post(Object.assign(m, { kind: b.kind, text: b.text, lat: b.lat, lon: b.lon, county: b.county, photos: b.photos })));
      if (url.pathname === '/api/hazards/agree') return hazardAnswer(res, hazards.agree(m));
      if (url.pathname === '/api/hazards/fixed') return hazardAnswer(res, hazards.fixed(m));
      if (url.pathname === '/api/hazards/delete') return hazardAnswer(res, hazards.remove(m));
      if (url.pathname === '/api/hazards/mine') return hazardAnswer(res, hazards.mine(m));
      const r = hazards.flag(m);
      if (r.first) hazardAlert();
      /* the flagger is not told whether theirs was the first */
      return hazardAnswer(res, r.error ? r : { ok: true });
    }
    if (url.pathname === '/api/hazards/admin' || url.pathname === '/api/hazards/decide') {
      if (!operator(req, res, ip)) return;
      if (req.method === 'GET' && url.pathname === '/api/hazards/admin') return json(res, 200, Object.assign(hazards.admin(), { stats: hazards.stats() }));
      if (req.method === 'POST' && url.pathname === '/api/hazards/decide') return hazardAnswer(res, hazards.decide(await readBody(req)));
    }
    /* ---- accounts: ID for the feed + recovery. ID encrypted at rest, no e-mail stored; passphrase only inside the answer-sealed blob ---- */
    if (req.method === 'POST' && url.pathname === '/api/account/check') { const b = await readBody(req); return json(res, 200, account.check(b && b.id)); }
    if (req.method === 'POST' && url.pathname === '/api/account/register') { const b = await readBody(req); /* a new ID (not the same browser asking again) counts toward the sign-ups from this browser and this address (signups.js) */
      const isNew = !!b && account.check(b.id).available === true;
      const wait = isNew ? signups.refusal(ip, b.dev) : null;
      if (wait) return json(res, 429, { error: wait });
      const r = account.register(Object.assign({}, b, { pushId: pushIdOf(b) }));
      if (isNew && !r.error) signups.add(ip, b.dev);
      return json(res, r.error ? (r.error === 'taken' ? 409 : 400) : 200, r);
    }
    if (req.method === 'PUT' && url.pathname === '/api/account/recovery') { const b = await readBody(req); const r = account.update(b); return json(res, r.error ? (r.error === 'auth' ? 403 : 400) : 200, r); }
    if (req.method === 'PUT' && url.pathname === '/api/account/marketing') { const b = await readBody(req); const r = account.marketing(Object.assign({}, b, { pushId: pushIdOf(b) })); return json(res, r.error ? 403 : 200, r); }
    if (req.method === 'POST' && url.pathname === '/api/account/status') { const b = await readBody(req); const r = account.status(b); return json(res, r.error ? 403 : 200, r); }
    if (req.method === 'POST' && url.pathname === '/api/account/delete') { const b = await readBody(req); const key = b && typeof b.id === 'string' && typeof b.token === 'string' ? account.keyFor(b.id, b.token) : null; const r = account.remove(b); if (!r.error && key) { suggest.forget(key); feed.forget(key); hazards.forget(key); keep.drop(key); snsSync.erase(key); family.forget(key); } return json(res, r.error ? 403 : 200, r); }
    /* one account on several devices: a signed-in device makes a code, the new device reads the passphrase check and joins */
    /* safekeeping: who is asking is settled first, then the copy is checked for shape and stored, and only then is the account changed. The account's key never leaves the server. */
    if (req.method === 'PUT' && url.pathname === '/api/account/keep') {
      const b = await readBody(req, KEEP_BODY) || {};
      const r = account.keepSet(b, (key) => keep.put(key, b.blob));
      return r.error ? json(res, KEEP_STATUS[r.error] || 400, { error: r.error }) : json(res, 200, { ok: true, at: r.at });
    }
    if (req.method === 'POST' && url.pathname === '/api/account/keep/off') {
      const r = account.keepOff(await readBody(req));
      if (r.error) return json(res, KEEP_STATUS[r.error] || 400, { error: r.error });
      keep.drop(r.key);
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && url.pathname === '/api/account/keep/open') {
      /* a copy that cannot be read counts as no copy: nothing is opened and no device joins */
      let blob = null;
      const r = account.keepOpen(await readBody(req), ip, (key) => !!(blob = keep.get(key)));
      if (r.error) return json(res, KEEP_STATUS[r.error] || 400, { error: r.error });
      return json(res, 200, { ok: true, blob: blob, rec: r.rec, marketing: r.marketing });
    }
    /* SNS sync: who is asking is settled first, then the device number and the slot are checked, then stored. The account's key never leaves the server. */
    if (req.method === 'PUT' && url.pathname === '/api/account/sns-sync') {
      const b = await readBody(req, KEEP_BODY) || {};
      const who = account.syncKey(b, true);
      if (who.error) return json(res, SYNC_STATUS[who.error] || 400, { error: who.error });
      const r = snsSync.put(who.key, b.dev, b.blob, b.since);
      return r.error ? json(res, SYNC_STATUS[r.error] || 400, { error: r.error }) : json(res, 200, { ok: true, at: r.at });
    }
    if (req.method === 'POST' && url.pathname === '/api/account/sns-sync/pull') {
      const b = await readBody(req) || {};
      const who = account.syncKey(b);
      if (who.error) return json(res, SYNC_STATUS[who.error] || 400, { error: who.error });
      if (!SNS_SYNC.validDev(b.dev)) return json(res, 400, { error: 'dev' });
      /* slots that could not be read this time are not answered as "none" */
      const slots = snsSync.pull(who.key, b.dev), offAt = snsSync.offAt(who.key);
      /* now: the server's time, which a device turning sync on keeps as its `since`; offAt: when every device was turned off */
      if (!slots || offAt === null) return json(res, 500, { error: 'save' });
      return json(res, 200, offAt ? { ok: true, slots, now: Date.now(), offAt } : { ok: true, slots, now: Date.now() });
    }
    if (req.method === 'POST' && url.pathname === '/api/account/sns-sync/off') {
      const b = await readBody(req) || {};
      const who = account.syncKey(b, true);
      if (who.error) return json(res, SYNC_STATUS[who.error] || 400, { error: who.error });
      if (b.all !== true && !SNS_SYNC.validDev(b.dev)) return json(res, 400, { error: 'dev' });
      const r = b.all === true ? snsSync.drop(who.key) : snsSync.drop(who.key, b.dev);
      return r.error ? json(res, SYNC_STATUS[r.error] || 400, { error: r.error }) : json(res, 200, { ok: true });
    }
    const fr = req.method === 'POST' && url.pathname.startsWith('/api/family/') && Object.prototype.hasOwnProperty.call(FAMILY_ROUTES, url.pathname.slice(12)) ? FAMILY_ROUTES[url.pathname.slice(12)] : null;
    if (fr) {
      const b = await readBody(req) || {};
      const m = typeof b.id === 'string' && typeof b.token === 'string' ? account.member(b.id, b.token) : null;
      if (!m) return json(res, 403, { error: 'auth' });
      const r = fr({ key: m.key, name: m.name }, b, ip);
      return json(res, r.error ? (FAMILY_STATUS[r.error] || 400) : 200, r);
    }
    if (req.method === 'POST' && LINK_ROUTES[url.pathname]) { const b = await readBody(req); const r = account[LINK_ROUTES[url.pathname]](b, ip); if (!r.error && LINK_ROUTES[url.pathname] === 'deviceRemove') { const key = account.keyFor(b.id, b.token); if (key) family.dropDevices(key); } return json(res, r.error ? (LINK_STATUS[r.error] || 400) : 200, r); }
    if (req.method === 'POST' && url.pathname === '/api/account/recover-pass') { const b = await readBody(req); const r = await account.recoverPass(b && b.id, b && b.answers, b && b.email, b && b.lang, ip); return json(res, r.error ? (r.error === 'rate' ? 429 : 400) : 200, r); }
    /* ---- phone ↔ PC place sync: district names only, under a random sync id (no accounts) ---- */
    if (req.method === 'POST' && url.pathname === '/api/places/pair') { const b = await readBody(req); return json(res, 200, places.pair(b || {})); }
    if (req.method === 'POST' && url.pathname === '/api/places/claim') { const b = await readBody(req); const r = places.claim(b && b.code, ip); return r ? json(res, 200, r) : json(res, 404, { error: 'code' }); }
    const pm = url.pathname.match(/^\/api\/places\/([0-9a-f]{24})$/);
    if (pm) {
      if (req.method === 'GET') { const r = places.get(pm[1]); return r ? json(res, 200, r) : json(res, 404, { error: 'sid' }); }
      if (req.method === 'PUT') { const b = await readBody(req); const r = places.put(pm[1], b || {}); return r ? json(res, 200, r) : json(res, 404, { error: 'sid' }); }
      if (req.method === 'DELETE') return json(res, 200, places.remove(pm[1]));
    }
    /* ---- web push: the only channel that reaches a user who is not on the site ---- */
    if (req.method === 'GET' && url.pathname === '/api/push/key') return json(res, 200, { key: push.publicKey });
    if (req.method === 'POST' && url.pathname === '/api/push/subscribe') {
      const b = (await readBody(req)) || {}, fresh = push.isNew(b);
      if (fresh && pushSubs.count(ip) >= NEW_PUSH_PER_DAY) return json(res, 429, { error: 'rate' });
      const r = push.subscribe(b);
      if (fresh && !r.error) pushSubs.add(ip);
      return json(res, r.error === 'full' ? 503 : r.error ? 400 : 200, r);
    }
    if (req.method === 'POST' && url.pathname === '/api/push/week') { const b = await readBody(req); if (!b || typeof b.endpoint !== 'string' || !b.endpoint || b.endpoint.length > 1024) return json(res, 400, { error: 'endpoint' }); return json(res, 200, { items: week.recent(push.idOf(b.endpoint), 7) }); }
    if (req.method === 'POST' && url.pathname === '/api/push/unsubscribe') { const b = await readBody(req); if (!b || typeof b.endpoint !== 'string') return json(res, 400, { error: 'endpoint' }); suggest.dropPush(push.idOf(b.endpoint)); account.dropPush(push.idOf(b.endpoint)); week.drop(push.idOf(b.endpoint)); return json(res, 200, push.unsubscribe(b.endpoint)); }
    if (req.method === 'POST' && url.pathname === '/api/push/test') {
      const b = await readBody(req); if (!b || typeof b.endpoint !== 'string') return json(res, 400, { error: 'endpoint' });
      const r = await push.deliver(push.idOf(b.endpoint), { t: 'ROR Labs', b: b.lang === 'en' ? 'Alerts are on. This is a test.' : '알림이 켜졌어요. 테스트 알림입니다.', u: '/', tag: 'test' }, 600);
      return json(res, r === 'sent' ? 200 : 502, { result: r });
    }
    if (url.pathname === '/api/push/wrn' || url.pathname === '/api/push/wrn-dry') {
      if (!operator(req, res, ip)) return;
      if (req.method === 'GET' && url.pathname === '/api/push/wrn') return json(res, 200, wrn.status());
      if (req.method === 'POST' && url.pathname === '/api/push/wrn-dry') { const b = await readBody(req); if (!b || typeof b.text !== 'string') return json(res, 400, { error: 'text' }); return json(res, 200, await wrn.dryRun(b.text.slice(0, 4000))); }
    }
    if (url.pathname === '/api/push/us-alerts' || url.pathname === '/api/push/us-alerts-dry') {
      if (!operator(req, res, ip)) return;
      if (req.method === 'GET' && url.pathname === '/api/push/us-alerts') return json(res, 200, usAlerts.status());
      if (req.method === 'POST' && url.pathname === '/api/push/us-alerts-dry') { const b = await readBody(req); if (!b || !Array.isArray(b.features)) return json(res, 400, { error: 'features' }); return json(res, 200, await usAlerts.dryRun(b)); }
    }
    if (url.pathname === '/api/push/broadcast' || url.pathname === '/api/push/stats') {
      if (!operator(req, res, ip)) return;
      if (req.method === 'GET' && url.pathname === '/api/push/stats') return json(res, 200, push.stats());
      if (req.method === 'POST' && url.pathname === '/api/push/broadcast') {
        const b = await readBody(req); if (!b || typeof b.title !== 'string' || typeof b.body !== 'string') return json(res, 400, { error: 'title/body' });
        return json(res, 200, await push.broadcast({ topic: b.topic, title: b.title.slice(0, 80), body: b.body.slice(0, 300), url: typeof b.url === 'string' && b.url.startsWith('/') ? b.url : '/', tag: b.tag, ttl: b.ttl }));
      }
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) {
    if (e.message === 'too large') return json(res, 413, { error: 'too large' });
    if (e.message === 'bad json') return json(res, 400, { error: 'bad request' });
    /* the sender went away mid-request: nothing to answer, nothing worth a log line */
    if (e.code === 'ECONNRESET' || e.message === 'aborted') return res.destroy();
    /* our own fault, not the sender's: say so and leave a trace (the path only, never what was sent) */
    console.log('error on ' + req.method + ' ' + url.pathname + ': ' + (e && e.stack || e));
    return json(res, 500, { error: 'server' });
  }
});
/* the weekly push: every 10 minutes, first look a minute after start; one bad run is logged and the next one tries again */
const WEEK_EVERY_MS = 10 * 60 * 1000, WEEK_FIRST_MS = 60 * 1000, WEEK_TTL_S = 6 * 3600;
async function weeklyPush() {
  try {
    week.prune(new Set(push.list().map(s => s.id)));
    if (!week.due(Date.now())) return;
    const r = await week.run(push.list(), (id, msg) => push.deliver(id, msg, WEEK_TTL_S));
    if (!r) return;   /* a run was still going */
    const sent = r.sent, failed = r.failed;
    if (sent || failed) console.log('week: ' + JSON.stringify({ sent, failed }));
  } catch (e) { console.log('week push failed: ' + (e && e.message || e)); }
}
/* photos that were uploaded and never put on a spot are deleted after an hour */
setInterval(() => { try { hazards.sweep(); } catch (e) { console.log('hazards: sweep failed (' + (e && e.message || e) + ')'); } }, HAZARD_SWEEP_MS).unref();
/* SNS sync slots not uploaded for 90 days go: sns-sync.js prunes when it starts, after that once a day */
const SYNC_PRUNE_EVERY_MS = 24 * 3600000;
setInterval(() => { try { snsSync.prune(); } catch (e) { console.log('sns-sync prune failed: ' + (e && e.message || e)); } }, SYNC_PRUNE_EVERY_MS).unref();
setTimeout(weeklyPush, WEEK_FIRST_MS).unref();
setInterval(weeklyPush, WEEK_EVERY_MS).unref();
server.listen(PORT, () => console.log('ror api on ' + PORT + ' · engine ' + E.VERSION));
