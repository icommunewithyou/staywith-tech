/* ROR Labs — native push delivery for the Android / iOS app, no dependencies.
   Android → FCM HTTP v1 (service-account JSON, RS256 JWT → OAuth2 access token → messages:send)
   iOS     → APNs HTTP/2 (token auth: .p8 key, ES256 JWT)
   Both are optional: when the files/env are missing, send() resolves 'unconfigured' and nothing else breaks.
   Env:  FCM_SERVICE_ACCOUNT (path, default <DATA_DIR>/fcm-service-account.json)
         APNS_KEY_FILE (path, default <DATA_DIR>/apns-key.p8), APNS_KEY_ID, APNS_TEAM_ID, APNS_BUNDLE_ID (default ai.rorlabs.app), APNS_SANDBOX=1 for dev builds */
'use strict';
const crypto = require('crypto');
const https = require('https');
const http2 = require('http2');
const fs = require('fs');
const path = require('path');

function b64u(buf) { return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }

function init(dataDir, env) {
  env = env || process.env;
  /* ---- FCM ---- */
  let sa = null;
  const saFile = env.FCM_SERVICE_ACCOUNT || path.join(dataDir, 'fcm-service-account.json');
  try { sa = JSON.parse(fs.readFileSync(saFile, 'utf8')); if (!sa.client_email || !sa.private_key || !sa.project_id) sa = null; } catch (e) { sa = null; }
  let fcmTok = { v: null, exp: 0 };

  function fcmJwt() {
    const now = Math.floor(Date.now() / 1000);
    const h = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const p = b64u(JSON.stringify({ iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
    const sig = crypto.sign('sha256', Buffer.from(h + '.' + p), sa.private_key);
    return h + '.' + p + '.' + b64u(sig);
  }
  function request(opts, body) {
    return new Promise(resolve => {
      const req = https.request(opts, res => { const ch = []; res.on('data', c => ch.push(c)); res.on('end', () => resolve({ code: res.statusCode || 0, body: Buffer.concat(ch).toString('utf8') })); });
      req.on('error', () => resolve({ code: 0, body: '' }));
      req.setTimeout(10000, () => { req.destroy(); resolve({ code: 0, body: '' }); });
      req.end(body);
    });
  }
  async function fcmAccessToken() {
    if (fcmTok.v && Date.now() < fcmTok.exp) return fcmTok.v;
    const body = 'grant_type=' + encodeURIComponent('urn:ietf:params:oauth:grant-type:jwt-bearer') + '&assertion=' + fcmJwt();
    const r = await request({ method: 'POST', hostname: 'oauth2.googleapis.com', path: '/token', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) } }, body);
    if (r.code !== 200) return null;
    try { const j = JSON.parse(r.body); fcmTok = { v: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 3600) - 120) * 1000 }; return fcmTok.v; } catch (e) { return null; }
  }
  async function sendFcm(token, data) {
    const at = await fcmAccessToken(); if (!at) return 'failed';
    const msg = { message: { token, notification: { title: data.t, body: data.b }, data: { u: String(data.u || '/'), tag: String(data.tag || ''), topic: String(data.topic || '') }, android: { priority: 'high', notification: { tag: data.tag || 'ror', channel_id: 'ror', icon: 'ic_stat_ror', color: '#3F39FC' } } } };
    const body = JSON.stringify(msg);
    const r = await request({ method: 'POST', hostname: 'fcm.googleapis.com', path: '/v1/projects/' + sa.project_id + '/messages:send', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body), 'Authorization': 'Bearer ' + at } }, body);
    if (r.code === 200) return 'sent';
    if (r.code === 404 || /UNREGISTERED|NOT_FOUND/.test(r.body)) return 'removed';
    return 'failed';
  }

  /* ---- APNs ---- */
  const apnsKeyFile = env.APNS_KEY_FILE || path.join(dataDir, 'apns-key.p8');
  let apnsKey = null;
  try { apnsKey = fs.readFileSync(apnsKeyFile, 'utf8'); } catch (e) { apnsKey = null; }
  const APNS = apnsKey && env.APNS_KEY_ID && env.APNS_TEAM_ID ? { keyId: env.APNS_KEY_ID, teamId: env.APNS_TEAM_ID, bundle: env.APNS_BUNDLE_ID || 'ai.rorlabs.app', host: env.APNS_SANDBOX === '1' ? 'api.sandbox.push.apple.com' : 'api.push.apple.com' } : null;
  let apnsTok = { v: null, at: 0 };
  function apnsJwt() {
    if (apnsTok.v && Date.now() - apnsTok.at < 50 * 60 * 1000) return apnsTok.v;
    const h = b64u(JSON.stringify({ alg: 'ES256', kid: APNS.keyId }));
    const p = b64u(JSON.stringify({ iss: APNS.teamId, iat: Math.floor(Date.now() / 1000) }));
    const sig = crypto.sign('sha256', Buffer.from(h + '.' + p), { key: apnsKey, dsaEncoding: 'ieee-p1363' });
    apnsTok = { v: h + '.' + p + '.' + b64u(sig), at: Date.now() };
    return apnsTok.v;
  }
  function sendApns(token, data) {
    return new Promise(resolve => {
      let client;
      try { client = http2.connect('https://' + APNS.host); } catch (e) { return resolve('failed'); }
      const done = v => { try { client.close(); } catch (e) {} resolve(v); };
      client.on('error', () => done('failed'));
      const body = JSON.stringify({ aps: { alert: { title: data.t, body: data.b }, sound: 'default', 'thread-id': data.tag || 'ror' }, u: data.u || '/', tag: data.tag || '', topic: data.topic || '' });
      const req = client.request({ ':method': 'POST', ':path': '/3/device/' + token, 'authorization': 'bearer ' + apnsJwt(), 'apns-topic': APNS.bundle, 'apns-push-type': 'alert', 'apns-priority': '10', 'apns-expiration': String(Math.floor(Date.now() / 1000) + 86400), 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) });
      let code = 0, out = '';
      req.on('response', h => { code = h[':status'] || 0; });
      req.on('data', c => { out += c; });
      req.on('end', () => done(code === 200 ? 'sent' : (code === 410 || /BadDeviceToken|Unregistered/.test(out)) ? 'removed' : 'failed'));
      req.on('error', () => done('failed'));
      req.setTimeout(10000, () => { req.close(); done('failed'); });
      req.end(body);
    });
  }

  /* send(platform, token, {t,b,u,tag,topic}) → 'sent' | 'failed' | 'removed' | 'unconfigured' */
  async function send(platform, token, data) {
    if (platform === 'android') return sa ? sendFcm(token, data) : 'unconfigured';
    if (platform === 'ios') return APNS ? sendApns(token, data) : 'unconfigured';
    return 'failed';
  }
  return { send, configured: { android: !!sa, ios: !!APNS }, _fcmJwt: sa ? fcmJwt : null, _apnsJwt: APNS ? apnsJwt : null };
}

module.exports = { init };
