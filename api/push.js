/* ROR Labs — Web Push (RFC 8030/8291/8292) with no dependencies.
   What the server keeps per subscription: the push endpoint + its two keys, the score token, the user's places as
   a U.S. county code + state only (never coordinates, a ZIP code or a Korean address), the opted-in topics, and the UI language.
   Topics: 'risk' = risk-change alerts for the user's places, 'news' = participation / offers (explicit opt-in). */
'use strict';
const crypto = require('crypto');
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { mapStore, readOrCreateJson } = require('./store.js');

function b64u(buf) { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function ub64u(s) { s = String(s || '').replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Buffer.from(s, 'base64'); }

function init(dataDir, opts) {
  opts = opts || {};
  const native = require("./push-native.js").init(dataDir, opts.env);
  const VFILE = path.join(dataDir, 'vapid.json');
  const PFILE = path.join(dataDir, 'push.json');
  const SEND_TIMEOUT_MS = Number.isInteger(opts.sendTimeoutMs) && opts.sendTimeoutMs > 0 ? opts.sendTimeoutMs : 10000;
  const SUBJECT = opts.subject || 'https://staywith.tech';

  /* ---- VAPID key pair, generated once and kept next to the data ---- */
  const vapid = readOrCreateJson(VFILE, () => { const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys(); return { pub: b64u(ecdh.getPublicKey()), priv: b64u(ecdh.getPrivateKey()) }; });
  if (typeof vapid.pub !== 'string' || typeof vapid.priv !== 'string') throw new Error('vapid.json is there but is not usable; not replacing it');
  const pubRaw = ub64u(vapid.pub);
  const privKey = crypto.createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: b64u(pubRaw.subarray(1, 33)), y: b64u(pubRaw.subarray(33, 65)), d: b64u(ub64u(vapid.priv)) } });

  /* ---- subscription store ---- */
  const file = mapStore(PFILE, 'push'), subs = file.data;
  const persist = file.save;
  function idOf(endpoint) { return crypto.createHash('sha256').update(String(endpoint)).digest('hex').slice(0, 32); }

  /* a place is a U.S. county only: 5-digit county code + state abbreviation (never a ZIP code or coordinates).
     staywith.tech takes no Korean address (2026-12-08): a 시·도 / 시·군·구 sent here is dropped, and one saved before is
     dropped when the server starts. */
  const US_COUNTY = /^[0-9]{5}$/, US_STATE = /^[A-Z]{2}$/;
  const isUsCounty = (v) => typeof v === 'string' && US_COUNTY.test(v) && v.slice(2) !== '000';
  function cleanPlaces(list) {
    if (!Array.isArray(list)) return [];
    return list.slice(0, 5).map(p => {
      if (!p || typeof p !== 'object') return null;
      const role = ['home', 'work', 'trip'].includes(p.role) ? p.role : 'other';
      return isUsCounty(p.us) ? { role, us: p.us, st: typeof p.st === 'string' && US_STATE.test(p.st) ? p.st : null } : null;
    }).filter(Boolean);
  }
  function dropKoreanPlaces() {
    let changed = false;
    for (const r of Object.values(subs)) {
      const kept = cleanPlaces(r.places);
      if (JSON.stringify(kept) !== JSON.stringify(r.places || [])) { r.places = kept; changed = true; }
    }
    if (changed) file.saveNow();
  }
  dropKoreanPlaces();
  /* only the browsers' own push services: the server posts to every stored endpoint, so an address of anyone's choosing
     (an inside address, a slow server) must never get in. Chrome/Samsung/Opera → FCM, Firefox → Mozilla, Safari → Apple, Edge → WNS */
  const PUSH_HOST = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/;
  function pushEndpoint(e) {
    if (typeof e !== 'string' || e.length >= 1024) return false;
    let u; try { u = new URL(e); } catch (err) { return false; }
    return u.protocol === 'https:' && u.port === '' && !u.username && !u.password && PUSH_HOST.test(u.hostname);
  }
  function validSub(s) { return s && pushEndpoint(s.endpoint) && s.keys && typeof s.keys.p256dh === 'string' && s.keys.p256dh.length <= 200 && typeof s.keys.auth === 'string' && s.keys.auth.length <= 100; }
  const MAX_SUBS = Number.isInteger(opts.maxSubs) && opts.maxSubs > 0 ? opts.maxSubs : 100000;   /* a ceiling, so endless sign-ups cannot grow push.json without end */
  function endpointOf(b) { return b && b.native ? (validNative(b.native) ? 'native:' + b.native.platform + ':' + b.native.token : null) : (b && validSub(b.sub) ? b.sub.endpoint : null); }
  /* true when this subscription is not stored yet (the caller counts new ones per address) */
  function isNew(b) { const e = endpointOf(b); return !!e && !subs[idOf(e)]; }

  function validNative(n) { return n && (n.platform === "android" || n.platform === "ios") && typeof n.token === "string" && n.token.length >= 16 && n.token.length <= 4096 && /^[A-Za-z0-9:_-]+$/.test(n.token); }
  function subscribe(b) {
    const isNative = !!b.native;
    if (isNative ? !validNative(b.native) : !validSub(b.sub)) return { error: "sub" };
    /* native records are addressed by the same endpoint-style string the app stores: native:<platform>:<token> */
    const endpoint = isNative ? "native:" + b.native.platform + ":" + b.native.token : b.sub.endpoint;
    const id = idOf(endpoint);
    if (!subs[id] && Object.keys(subs).length >= MAX_SUBS) return { error: "full" };
    subs[id] = {
      sub: isNative ? null : { endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth } },
      native: isNative ? { platform: b.native.platform, token: b.native.token } : null,
      token: typeof b.token === 'string' && b.token.length <= 40 ? b.token : null,
      places: cleanPlaces(b.places),
      topics: { risk: b.topics ? !!b.topics.risk : true, news: b.topics ? !!b.topics.news : false, week: b.topics ? !!b.topics.week : false },
      lang: b.lang === 'ko' ? 'ko' : 'en',
      at: Date.now()
    };
    persist();
    return { ok: true, id };
  }
  function unsubscribe(endpoint) { const id = idOf(endpoint); const had = !!subs[id]; delete subs[id]; persist(); return { ok: true, removed: had }; }

  /* ---- aes128gcm content encryption (RFC 8291) ---- */
  function encrypt(sub, payload) {
    const ua = ub64u(sub.keys.p256dh), auth = ub64u(sub.keys.auth);
    const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
    const asPub = ecdh.getPublicKey();
    const shared = ecdh.computeSecret(ua);
    const info = Buffer.concat([Buffer.from('WebPush: info\0'), ua, asPub]);
    const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, auth, info, 32));
    const salt = crypto.randomBytes(16);
    const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
    const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
    const c = crypto.createCipheriv('aes-128-gcm', cek, nonce);
    const ct = Buffer.concat([c.update(Buffer.concat([payload, Buffer.from([2])])), c.final(), c.getAuthTag()]);
    const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
    return Buffer.concat([salt, rs, Buffer.from([asPub.length]), asPub, ct]);
  }

  /* ---- VAPID header (RFC 8292) ---- */
  function vapidAuth(endpoint) {
    const aud = new URL(endpoint).origin;
    const now = Math.floor(Date.now() / 1000);
    const h = b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
    const p = b64u(JSON.stringify({ aud, exp: now + 12 * 3600, sub: SUBJECT }));
    const sig = crypto.sign('sha256', Buffer.from(h + '.' + p), { key: privKey, dsaEncoding: 'ieee-p1363' });
    return 'vapid t=' + h + '.' + p + '.' + b64u(sig) + ', k=' + vapid.pub;
  }

  function send(sub, data, ttl) {
    return new Promise(resolve => {
      let u; try { u = new URL(sub.endpoint); } catch (e) { return resolve(0); }
      let body;
      try { body = encrypt(sub, Buffer.from(JSON.stringify(data))); } catch (e) { return resolve(0); }
      const req = (u.protocol === 'http:' ? http : https).request({
        method: 'POST', hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search,
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Encoding': 'aes128gcm', 'Content-Length': body.length, 'TTL': String(ttl || 86400), 'Urgency': 'normal', 'Authorization': vapidAuth(sub.endpoint) }
      }, res => { res.resume(); res.on('end', () => resolve(res.statusCode || 0)); });
      req.on('error', () => resolve(0));
      req.setTimeout(SEND_TIMEOUT_MS, () => {
        /* -1: connected but no answer in time, so the push service may have accepted it. Still connecting (DNS or TCP hang): 0, nothing was sent, retry */
        const connected = !!req.socket && !req.socket.connecting;
        req.destroy(); resolve(connected ? -1 : 0);
      });
      req.end(body);
    });
  }

  /* send to one stored subscription; drops it when the push service says it is gone */
  async function deliver(id, data, ttl) {
    const rec = subs[id]; if (!rec) return "missing";
    if (rec.native) { const r = await native.send(rec.native.platform, rec.native.token, data); if (r === "removed") { delete subs[id]; persist(); } return r; }
    const code = await send(rec.sub, data, ttl);
    if (code === 404 || code === 410) { delete subs[id]; persist(); return 'removed'; }
    if (code === -1) return 'timeout';
    return code >= 200 && code < 300 ? 'sent' : 'failed';
  }

  /* topic + place targeted broadcast. sido/sgg narrow to users who registered such a place. */
  async function broadcast(q) {
    const topic = q.topic === 'news' ? 'news' : 'risk';
    const ids = Object.keys(subs).filter(id => {
      const r = subs[id]; if (!r.topics || !r.topics[topic]) return false;
      if (!q.sido) return true;
      return r.places.some(p => p.sido === q.sido && (!q.sgg || p.sgg === q.sgg));
    });
    const out = { matched: ids.length, sent: 0, failed: 0, removed: 0 };
    const data = { t: q.title, b: q.body, u: q.url || '/', tag: q.tag || topic, topic };
    for (const id of ids) { const r = await deliver(id, data, q.ttl); if (r === 'sent') out.sent++; else if (r === 'removed') out.removed++; else out.failed++; }
    return out;
  }

  function stats() {
    const bySido = {}; let risk = 0, news = 0, android = 0, ios = 0, web = 0;
    Object.values(subs).forEach(r => { if (r.native) { if (r.native.platform === "android") android++; else ios++; } else web++; if (r.topics.risk) risk++; if (r.topics.news) news++; r.places.forEach(p => { const k = p.us ? 'US-' + (p.st || '??') : p.sido; bySido[k] = (bySido[k] || 0) + 1; }); });
    return { subscriptions: Object.keys(subs).length, web, android, ios, native_configured: native.configured, risk, news, places_by_sido: bySido };
  }

  /* read-only view for server-side alerting (wrn.js): id, places, topics, language — no endpoints or keys */
  function list() { return Object.keys(subs).map(id => ({ id: id, places: subs[id].places || [], topics: subs[id].topics || {}, lang: subs[id].lang })); }

  return { publicKey: vapid.pub, subscribe, isNew, unsubscribe, deliver, broadcast, stats, idOf, cleanPlaces, list, flush: file.flush };
}

module.exports = { init };
