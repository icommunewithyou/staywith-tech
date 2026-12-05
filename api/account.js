/* ROR Labs — accounts: an ID for the feed plus recovery, without the server ever learning the passphrase in normal use.
   No e-mail is stored (privacy policy): the address is typed at recovery time, used once for sending, and dropped.
   Stored per account: ID encrypted at rest (AES-256-GCM, server key), a keyed-hash lookup (HMAC with a server pepper),
   an account token hash for authorised updates, and the recovery seal the client made:
   the passphrase encrypted five times, once per security answer (key = PBKDF2-SHA256 250k over the normalised answer
   plus its question index). Any ONE correct answer opens its seal (product decision). The server holds no answers.
   E-mail recovery: the user submits ID, answers and the address to send to; the server tries each answer against its
   seal in memory, mails the passphrase to that address and discards both. Attempts are limited to 5 per hour per ID. */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const { mapStore, readOrCreateJson } = require('./store.js');
const pbkdf2 = promisify(crypto.pbkdf2);
/* recovery tries from one address in an hour, whatever IDs they name */
const RECOVER_PER_ADDRESS = 20;

const ID_RE = /^[가-힣A-Za-z0-9_]{2,20}$/;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const normAns = s => String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, '');
const normId = s => String(s || '').normalize('NFC').trim().toLowerCase();
const normEmail = s => String(s || '').trim();
/* IDs are shown to other people in the feed, so none may pass for the operator */
const RESERVED_IDS = ['admin', 'administrator', 'staff', 'moderator', 'operator', 'support', 'official', '운영자', '관리자', '운영진'];
const RESERVED_PARTS = ['rorlabs', 'ror_labs', 'staywith', '운영자', '관리자'];
function reserved(id) { const n = normId(id); return RESERVED_IDS.includes(n) || RESERVED_PARTS.some(part => n.includes(part)); }

function init(dataDir, mail) {
  const KFILE = path.join(dataDir, 'server-key.json'), AFILE = path.join(dataDir, 'accounts.json');
  const keys = readOrCreateJson(KFILE, () => ({ enc: crypto.randomBytes(32).toString('hex'), pepper: crypto.randomBytes(32).toString('hex') }));
  if (typeof keys.enc !== 'string' || typeof keys.pepper !== 'string') throw new Error('server-key.json is there but is not usable; not replacing it');
  const ENC = Buffer.from(keys.enc, 'hex'), PEPPER = keys.pepper;
  const file = mapStore(AFILE, 'accounts'), store = file.data;
  const persist = file.save;
  const h = s => crypto.createHmac('sha256', PEPPER).update(String(s)).digest('hex');
  function seal(s) { const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', ENC, iv); const ct = Buffer.concat([c.update(String(s), 'utf8'), c.final(), c.getAuthTag()]); return iv.toString('base64') + '.' + ct.toString('base64'); }
  function unseal(s) { const [iv, ct] = String(s).split('.').map(x => Buffer.from(x, 'base64')); const d = crypto.createDecipheriv('aes-256-gcm', ENC, iv); d.setAuthTag(ct.subarray(ct.length - 16)); return Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]).toString('utf8'); }
  function validRec(r) { return !!(r && typeof r.salt === 'string' && r.salt.length <= 64 && Array.isArray(r.seals) && r.seals.length === 5 && r.seals.every(x => x && typeof x.iv === 'string' && x.iv.length <= 32 && typeof x.ct === 'string' && x.ct.length <= 512)); }
  function copyRec(r) { return { salt: r.salt, seals: r.seals.map(x => ({ iv: x.iv, ct: x.ct })) }; }
  function validToken(t) { return typeof t === 'string' && /^[A-Za-z0-9_-]{20,64}$/.test(t); }

  function check(id) { id = String(id || ''); if (!ID_RE.test(id)) return { ok: false, reason: 'format' }; return { ok: true, available: !store[h(normId(id))] && !reserved(id) }; }
  function register(b) {
    b = b || {}; const id = String(b.id || '');
    if (!ID_RE.test(id)) return { error: 'id' };
    if (b.rec != null && !validRec(b.rec)) return { error: 'rec' };                /* the recovery seal may be added later (update) */
    if (!validToken(b.token)) return { error: 'token' };
    if (b.terms !== true) return { error: 'terms' };                                /* accepting the Terms and the Privacy Policy is a condition of an account */
    const k = h(normId(id));
    if (store[k]) {
      /* the same browser asking again (its first answer was lost, or it now has the recovery seal): not a second account */
      if (store[k].token_hash !== h(b.token)) return { error: 'taken' };
      if (b.rec && !store[k].rec) { store[k].rec = copyRec(b.rec); persist(); }
      /* a choice made on the second try counts; saying nothing leaves the first one */
      if (typeof b.marketing === 'boolean' && b.marketing !== !!(store[k].mk && store[k].mk.on)) { store[k].mk = { on: b.marketing, at: Date.now(), push: b.marketing ? pushOf(b) : null }; persist(); }
      return { ok: true };
    }
    if (reserved(id)) return { error: 'reserved' };
    const now = Date.now();
    store[k] = { id_enc: seal(id), rec: b.rec ? copyRec(b.rec) : null, token_hash: h(b.token), at: now, uid: crypto.randomBytes(16).toString('hex') };
    store[k].tos = now;
    if (b.marketing === true) store[k].mk = { on: true, at: now, push: pushOf(b) };
    /* a sign-up is written before the answer goes out: the ID must not be lost to a sudden stop */
    file.saveNow(); return { ok: true };
  }
  function auth(id, token) { const r = store[h(normId(id))]; return r && validToken(token) && r.token_hash === h(token) ? r : null; }
  function update(b) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    if (b.rec) { if (!validRec(b.rec)) return { error: 'rec' }; r.rec = copyRec(b.rec); }
    r.upd = Date.now(); persist(); return { ok: true };
  }
  /* marketing alerts from businesses: only an explicit yes turns it on, and the account holder can change it at any time */
  /* the browser to alert is named by its push id (worked out by the server from the subscription), and only while the choice is on */
  function pushOf(b) { return typeof b.pushId === 'string' && /^[0-9a-f]{32}$/.test(b.pushId) ? b.pushId : null; }
  function marketing(b) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    const on = b.on === true;
    r.mk = { on, at: Date.now(), push: on ? (pushOf(b) || (r.mk && r.mk.push) || null) : null };
    persist(); return { ok: true, marketing: on };
  }
  function marketingPush() { return Array.from(new Set(Object.values(store).filter(r => r.mk && r.mk.on && r.mk.push).map(r => r.mk.push))); }
  function dropPush(pushId) { let changed = false; Object.values(store).forEach(r => { if (r.mk && r.mk.push === pushId) { r.mk.push = null; changed = true; } }); if (changed) persist(); }
  function status(b) { b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' }; return { ok: true, recovery: !!r.rec, marketing: !!(r.mk && r.mk.on), marketingAt: r.mk ? r.mk.at : null, termsAt: r.tos || null }; }
  function remove(b) { b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' }; delete store[h(normId(b.id))]; file.saveNow(); return { ok: true }; }

  const attempts = new Map();                                                     /* idHash → timestamps within the last hour */
  /* the list is kept small by dropping only what has aged out: emptying it would hand everyone their tries back */
  function prune(now) { for (const [key, times] of attempts) if (!times.length || now - times[times.length - 1] >= 3600000) attempts.delete(key); }
  function over(k, max) { const now = Date.now(); if (attempts.size > 20000) prune(now); const a = (attempts.get(k) || []).filter(t => now - t < 3600000); a.push(now); attempts.set(k, a); return a.length > max; }
  async function recoverPass(id, answers, email, lang, ip) {
    const e = normEmail(email); if (!EMAIL_RE.test(e)) return { error: 'email' };
    const k = h(normId(String(id || '')));
    /* both are counted every time, so being held back on one never hides tries from the other */
    const byAddress = !!ip && over('ip:' + ip, RECOVER_PER_ADDRESS), byId = over(k, 5);
    if (byAddress || byId) return { error: 'rate' };
    const r = store[k];
    if (!r || !r.rec || !Array.isArray(answers) || answers.length !== 5) return { error: 'answers' };
    let pass = null;
    const salt = Buffer.from(r.rec.salt, 'base64');
    for (let i = 0; i < 5 && pass == null; i++) {
      const a = normAns(answers[i]); if (!a) continue;
      try {
        /* off the main thread: a wrong answer costs a quarter of a second, and nobody else should wait for it */
        const key = await pbkdf2(Buffer.from(a + '\n' + i, 'utf8'), salt, 250000, 32, 'sha256');
        const ct = Buffer.from(r.rec.seals[i].ct, 'base64');
        const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(r.rec.seals[i].iv, 'base64')); d.setAuthTag(ct.subarray(ct.length - 16));
        pass = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]).toString('utf8');
      } catch (e) { /* wrong answer for this seal; try the next */ }
    }
    if (pass == null) return { error: 'answers' };
    const res = await mail.send(e, lang === 'en' ? 'Your ROR Labs passphrase' : 'ROR Labs 비밀구절 안내', lang === 'en' ? 'Your passphrase: ' + pass + '\n\nChange it after signing in.' : '비밀구절: ' + pass + '\n\n열고 나서 새 비밀구절로 바꿔 주세요. 본인이 요청한 것이 아니라면 이 메일은 무시하세요.');
    pass = null;
    return { ok: true, sent: res.sent, configured: res.configured };
  }
  /* for other parts of the server: the lookup key of an account once its token checks out, and the ID behind a key */
  /* the key belongs to this registration, not to the ID's spelling: a later account with the same ID gets a different one */
  function linkOf(k, r) { return h('link:' + k + ':' + (r.uid || r.at || '')); }
  function keyFor(id, token) { const r = auth(id, token); return r ? linkOf(h(normId(id)), r) : null; }
  function idOf(key) {
    const k = Object.keys(store).find(x => linkOf(x, store[x]) === key);
    if (!k) return null;
    try { return unseal(store[k].id_enc); } catch (e) { return null; }
  }
  /* for the feed: the account behind an ID and token, with the ID as it was registered and when */
  function member(id, token) {
    const r = auth(id, token);
    if (!r) return null;
    try { return { key: linkOf(h(normId(id)), r), name: unseal(r.id_enc), since: r.at || 0 }; } catch (e) { return null; }
  }
  function stats() { return { accounts: Object.keys(store).length, marketing: Object.values(store).filter(r => r.mk && r.mk.on).length, mail: mail.configured }; }
  return { check, register, update, marketing, marketingPush, dropPush, status, remove, recoverPass, stats, keyFor, idOf, member, flush: file.flush };
}
module.exports = { init, ID_RE, EMAIL_RE };
