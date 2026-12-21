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

/* one account on several devices */
const MAX_DEVICES = 5;
const DEVICE_KINDS = ['computer', 'phone', 'tablet'];
const LINK_MS = 10 * 60000;
const LINK_WRONG = 5;
const LINK_WRONG_PER_ADDRESS = 10;
const HOUR_MS = 3600000;
const CODE_RE = /^\d{6}$/;
const LOCK_RE = /^[0-9a-f]{64}$/;
const KEY_MAX = 128, ADDRESS_MAX = 64, MISS_KEYS_MAX = 20000;
/* safekeeping: the proof a browser makes from the passphrase (PBKDF2, 64 hex), and how often it may be tried or a copy rewritten */
const PROOF_RE = /^[0-9a-f]{64}$/;
/* wrong proofs an hour: from one address for one ID, for one ID from everywhere; every try from one address; rewrites of a copy */
const KEEP_WRONG_PER_PAIR = 5, KEEP_WRONG_PER_ID = 30, KEEP_TRIES_PER_ADDRESS = 20, KEEP_WRITES_PER_HOUR = 120;
/* SNS sync (sns-sync.js): uploads and removals of slots one account may make in an hour */
const SYNC_WRITES_PER_HOUR = 60;
const day = (t) => new Date(t).toISOString().slice(0, 10);

function init(dataDir, mail, opts) {
  const now = (opts && opts.now) || Date.now;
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
      if (deviceOf(store[k], b.token) < 0) return { error: 'taken' };
      if (b.rec && !store[k].rec) { store[k].rec = copyRec(b.rec); persist(); }
      /* a choice made on the second try counts; saying nothing leaves the first one */
      if (typeof b.marketing === 'boolean' && b.marketing !== !!(store[k].mk && store[k].mk.on)) { store[k].mk = { on: b.marketing, at: now(), push: b.marketing ? pushOf(b) : null }; persist(); }
      return { ok: true };
    }
    if (reserved(id)) return { error: 'reserved' };
    const at = now();
    store[k] = { id_enc: seal(id), rec: b.rec ? copyRec(b.rec) : null, token_hash: h(b.token), at, uid: crypto.randomBytes(16).toString('hex') };
    store[k].tos = at;
    if (b.marketing === true) store[k].mk = { on: true, at, push: pushOf(b) };
    /* a sign-up is written before the answer goes out: the ID must not be lost to a sudden stop */
    file.saveNow(); return { ok: true };
  }
  /* every device of an account has a token of its own. An account with one device keeps no list: its device is the token it signed up with,
     and nothing is noted about when it is used. The list, with kind and days, starts when a second device joins. */
  function linked(r) { return Array.isArray(r.devices) && r.devices.length > 0; }
  function devicesOf(r) { return linked(r) ? r.devices : [{ th: r.token_hash, kind: '', at: r.at || 0, seen: 0 }]; }
  function deviceOf(r, token) { if (!validToken(token)) return -1; const th = h(token); return devicesOf(r).findIndex(d => d.th === th); }
  /* the day a device was last used is kept, not the time; written only when the day changes */
  function touch(r, n) {
    if (!linked(r)) return;
    const list = devicesOf(r);
    if (day(list[n].seen || 0) === day(now())) return;
    r.devices = list.map((d, i) => (i === n ? Object.assign({}, d, { seen: now() }) : d));
    persist();
  }
  function auth(id, token) {
    const r = store[h(normId(id))];
    const n = r ? deviceOf(r, token) : -1;
    if (n < 0) return null;
    touch(r, n);
    return r;
  }
  function update(b) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    if (b.rec) { if (!validRec(b.rec)) return { error: 'rec' }; r.rec = copyRec(b.rec); }
    r.upd = now(); persist(); return { ok: true };
  }
  /* marketing alerts from businesses: only an explicit yes turns it on, and the account holder can change it at any time */
  /* the browser to alert is named by its push id (worked out by the server from the subscription), and only while the choice is on */
  function pushOf(b) { return typeof b.pushId === 'string' && /^[0-9a-f]{32}$/.test(b.pushId) ? b.pushId : null; }
  function marketing(b) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    const on = b.on === true;
    r.mk = { on, at: now(), push: on ? (pushOf(b) || (r.mk && r.mk.push) || null) : null };
    persist(); return { ok: true, marketing: on };
  }
  function marketingPush() { return Array.from(new Set(Object.values(store).filter(r => r.mk && r.mk.on && r.mk.push).map(r => r.mk.push))); }
  function dropPush(pushId) { let changed = false; Object.values(store).forEach(r => { if (r.mk && r.mk.push === pushId) { r.mk.push = null; changed = true; } }); if (changed) persist(); }
  function status(b) { b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' }; return { ok: true, recovery: !!r.rec, marketing: !!(r.mk && r.mk.on), marketingAt: r.mk ? r.mk.at : null, termsAt: r.tos || null, devices: devicesOf(r).length, keep: !!r.keep, keepAt: r.keep ? r.keep.at : null }; }
  const links = new Map();
  function remove(b) { b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' }; const k = h(normId(b.id)); delete store[k]; links.delete(k); /* a waiting code ends with its account */ file.saveNow(); return { ok: true }; }

  const attempts = new Map();                                                     /* idHash → timestamps within the last hour */
  /* the list is kept small by dropping only what has aged out: emptying it would hand everyone their tries back */
  function prune(t) { for (const [key, times] of attempts) if (!times.length || t - times[times.length - 1] >= 3600000) attempts.delete(key); }
  function over(k, max) { const at = now(); if (attempts.size > 20000) prune(at); const a = (attempts.get(k) || []).filter(t => at - t < 3600000); a.push(at); attempts.set(k, a); return a.length > max; }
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
  /* ---- another device: a signed-in device makes a code; the new device reads the passphrase check, then joins ---- */
  /* links (account → { code, check, lock, exp, wrong, by, kind }, memory only) is declared above remove(), which clears it */
  const linkMisses = new Map();                                                   /* address → times of wrong codes within the hour */
  function kindOf(k) { return DEVICE_KINDS.includes(k) ? k : ''; }
  function validCheck(c) { return !!(c && typeof c === 'object' && ['salt', 'iv', 'ct'].every(f => typeof c[f] === 'string' && c[f].length > 0) && c.salt.length <= 64 && c.iv.length <= 32 && c.ct.length <= 256); }
  /* an address is counted under its first characters: a made-up long one neither fills the memory nor gets a count of its own */
  const addressKey = (ip) => String(ip || '').slice(0, ADDRESS_MAX);
  function missesOf(ip) { const t = now(); return (linkMisses.get(addressKey(ip)) || []).filter(x => t - x < HOUR_MS); }
  function miss(ip) {
    if (!ip) return;
    if (linkMisses.size > MISS_KEYS_MAX) for (const [key, times] of linkMisses) if (!times.length || now() - times[times.length - 1] >= HOUR_MS) linkMisses.delete(key);
    /* still full of fresh entries: the oldest go first */
    if (linkMisses.size > MISS_KEYS_MAX) { let over = linkMisses.size - MISS_KEYS_MAX; for (const key of linkMisses.keys()) { if (over-- <= 0) break; linkMisses.delete(key); } }
    linkMisses.set(addressKey(ip), missesOf(ip).concat(now()));
  }
  /* a wrong code or a wrong key: counted against the address and against the code, which is thrown away at the limit */
  function wrongTry(k, l, ip) { miss(ip); if (l) { l.wrong += 1; if (l.wrong >= LINK_WRONG || l.exp <= now()) links.delete(k); } }
  const sha256 = (text) => crypto.createHash('sha256').update(text).digest();
  function linkStart(b) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    if (!validCheck(b.check) || typeof b.lock !== 'string' || !LOCK_RE.test(b.lock)) return { error: 'check' };
    if (devicesOf(r).length >= MAX_DEVICES) return { error: 'full' };
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    for (const [key, l] of links) if (l.exp <= now()) links.delete(key);
    links.set(h(normId(b.id)), { code, check: { salt: b.check.salt, iv: b.check.iv, ct: b.check.ct }, lock: b.lock, exp: now() + LINK_MS, wrong: 0, by: h(b.token), kind: kindOf(b.kind) });
    return { ok: true, code, expires_in: LINK_MS / 1000 };
  }
  /* the waiting code of an account, when this is it; a wrong one is counted against the code and against the address */
  function linkFor(b, ip) {
    if (ip && missesOf(ip).length >= LINK_WRONG_PER_ADDRESS) return { error: 'rate' };
    const k = h(normId(String((b && b.id) || ''))), l = links.get(k);
    const typed = b && typeof b.code === 'string' && CODE_RE.test(b.code) ? b.code : '';
    if (l && l.exp > now() && typed && crypto.timingSafeEqual(Buffer.from(typed), Buffer.from(l.code))) return { k, l };
    wrongTry(k, l, ip);
    return { error: 'code' };
  }
  function linkCheck(b, ip) { const f = linkFor(b, ip); return f.error ? f : { ok: true, check: f.l.check }; }
  function linkClaim(b, ip) {
    const f = linkFor(b, ip); if (f.error) return f;
    const r = store[f.k]; if (!r) { links.delete(f.k); return { error: 'code' }; }
    /* the check hides a secret that only the passphrase opens; the lock is its hash. Without the secret the code alone joins nothing. */
    const key = typeof b.key === 'string' && b.key.length > 0 && b.key.length <= KEY_MAX ? b.key : '';
    if (!key || !crypto.timingSafeEqual(sha256(key), Buffer.from(f.l.lock, 'hex'))) { wrongTry(f.k, f.l, ip); return { error: 'proof' }; }
    if (!validToken(b.token) || deviceOf(r, b.token) >= 0) return { error: 'token' };
    if (devicesOf(r).length >= MAX_DEVICES) return { error: 'full' };
    /* the device that made the code said what kind it is; it was in use a moment ago */
    const maker = (d) => (d.th === f.l.by ? Object.assign({}, d, { kind: d.kind || f.l.kind, seen: now() }) : d);
    r.devices = devicesOf(r).map(maker).concat({ th: h(b.token), kind: kindOf(b.kind), at: now(), seen: now() });
    links.delete(f.k);
    file.saveNow();
    return { ok: true, rec: r.rec ? copyRec(r.rec) : null, marketing: !!(r.mk && r.mk.on) };
  }
  /* a device is named by a short id made from its token hash: a place in the list would shift when another device is removed */
  const deviceId = (d) => h('device:' + d.th).slice(0, 12);
  function devices(b) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    const mine = deviceOf(r, b.token);
    return { ok: true, max: MAX_DEVICES, devices: devicesOf(r).map((d, n) => ({ n, d: deviceId(d), kind: d.kind || '', added: day(d.at || 0), seen: d.seen ? day(d.seen) : null, current: n === mine })) };
  }
  function deviceRemove(b) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    const list = devicesOf(r);
    const at = typeof b.d === 'string' ? list.findIndex(d => deviceId(d) === b.d) : -1;
    if (at < 0) return { error: 'none' };
    if (list.length === 1) return { error: 'last' };
    if (at === deviceOf(r, b.token)) return { error: 'self' };
    const left = list.filter((d, n) => n !== at);
    /* a code that is waiting goes too: a removed device must not have left a door open */
    links.delete(h(normId(b.id)));
    r.token_hash = left[0].th;
    if (left.length > 1) r.devices = left; else delete r.devices;
    file.saveNow();
    return { ok: true };
  }
  /* ---- safekeeping: a locked copy on the server, opened on a new device with the ID and the passphrase ----
     The passphrase never comes here. The browser sends a proof (PBKDF2-SHA256 250k over the passphrase, salted with the ID);
     only its keyed hash is kept. The copy itself lives in keep.js under the key these functions hand back. */
  const proofHash = (proof) => h('keep:' + proof);
  /* tries of the last hour. A try that is told to wait is not written down, so waiting is never made longer by asking again. */
  function triesOf(key) { const since = now() - HOUR_MS; return (attempts.get(key) || []).filter(t => t > since); }
  function noteTry(key) { if (attempts.size > 20000) prune(Date.now()); attempts.set(key, triesOf(key).concat(now())); }
  /* putCopy(key) stores the copy and says how it went: safekeeping changes only after the copy is safely stored.
     A copy that comes without a proof must be locked like the one the proof was given for (same salt), or the
     proof would open a door to a copy its passphrase cannot unlock. */
  function keepSet(b, putCopy) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    const k = h(normId(b.id));
    const salt = b.blob && typeof b.blob.salt === 'string' ? b.blob.salt : null;
    if (b.proof != null) {
      if (typeof b.proof !== 'string' || !PROOF_RE.test(b.proof)) return { error: 'proof' };
    } else if (!r.keep) return { error: 'off' };
    else if ((r.keep.salt || null) !== salt) return { error: 'stale' };
    if (over('keepw:' + k, KEEP_WRITES_PER_HOUR)) return { error: 'rate' };
    const key = linkOf(k, r);
    const put = typeof putCopy === 'function' ? putCopy(key) : { ok: true, at: now() };
    if (!put || put.error) return { error: (put && put.error) || 'save' };
    if (b.proof != null) { r.keep = { ph: proofHash(b.proof), at: now(), salt }; file.saveNow(); }
    return { ok: true, key, at: put.at };
  }
  function keepOff(b) {
    b = b || {}; const r = auth(b.id, b.token); if (!r) return { error: 'auth' };
    if (r.keep) { delete r.keep; file.saveNow(); }
    return { ok: true, key: linkOf(h(normId(b.id)), r) };
  }
  /* hasCopy(key) says whether a copy is stored: without one nothing is opened.
     The right proof hands back the copy's key and changes nothing. A device joins the account only when it asks to
     (join), which it does after it has unlocked the copy: a copy that will not open costs the account no device.
     Joining again with the same token changes nothing, so an answer lost on the way can be asked for again.
     Every refusal of a proof reads the same, so the answer does not tell which IDs keep a copy. */
  function keepOpen(b, ip, hasCopy) {
    b = b || {};
    const k = h(normId(String(b.id || '')));
    const from = ip ? addressKey(ip) : '';
    const byAddress = 'keepip:' + from, byPair = 'keepid:' + k + ':' + from, byId = 'keep:' + k;
    if ((from && triesOf(byAddress).length >= KEEP_TRIES_PER_ADDRESS) || triesOf(byPair).length >= KEEP_WRONG_PER_PAIR || triesOf(byId).length >= KEEP_WRONG_PER_ID) return { error: 'rate' };
    if (from) noteTry(byAddress);
    const r = store[k];
    const proof = typeof b.proof === 'string' && PROOF_RE.test(b.proof) ? b.proof : '';
    const key = r ? linkOf(k, r) : null;
    const right = !!(r && r.keep && proof && crypto.timingSafeEqual(Buffer.from(proofHash(proof), 'hex'), Buffer.from(r.keep.ph, 'hex')));
    if (!right || typeof hasCopy !== 'function' || !hasCopy(key)) { noteTry(byPair); noteTry(byId); return { error: 'proof' }; }
    const answer = { ok: true, key, rec: r.rec ? copyRec(r.rec) : null, marketing: !!(r.mk && r.mk.on) };
    if (b.join !== true) return answer;
    if (!validToken(b.token)) return { error: 'token' };
    if (deviceOf(r, b.token) >= 0) return answer;
    /* the phone this replaces is often gone for good, so a full account makes room: the device unused the longest goes */
    let list = devicesOf(r).map(d => Object.assign({}, d));
    if (list.length >= MAX_DEVICES) {
      const last = (d) => d.seen || d.at || 0;
      const oldest = list.reduce((a, d) => (last(d) < last(a) ? d : a), list[0]);
      list = list.filter(d => d !== oldest);
      if (r.mk && r.mk.push) r.mk = Object.assign({}, r.mk, { push: null });
    }
    r.devices = list.concat({ th: h(b.token), kind: kindOf(b.kind), at: now(), seen: now() });
    r.token_hash = r.devices[0].th;
    links.delete(k);
    file.saveNow();
    return answer;
  }
  /* ---- SNS sync: the account key for sns-sync.js, handed to the server only (never in an answer) ----
     Who is asking is settled first; a write (upload or removal) is then counted against the account's hourly limit. */
  function syncKey(b, write) {
    b = b || {};
    const r = typeof b.id === 'string' && typeof b.token === 'string' ? auth(b.id, b.token) : null;
    if (!r) return { error: 'auth' };
    const k = h(normId(b.id));
    if (write === true && over('syncw:' + k, SYNC_WRITES_PER_HOUR)) return { error: 'rate' };
    return { ok: true, key: linkOf(k, r) };
  }
  function deviceCounts() { const c = { one: 0, two: 0, more: 0 }; Object.values(store).forEach(r => { const n = devicesOf(r).length; c[n === 1 ? 'one' : n === 2 ? 'two' : 'more'] += 1; }); return c; }
  function stats() { return { accounts: Object.keys(store).length, marketing: Object.values(store).filter(r => r.mk && r.mk.on).length, mail: mail.configured, devices: deviceCounts(), keep: Object.values(store).filter(r => r.keep).length }; }
  return { check, register, update, marketing, marketingPush, dropPush, status, remove, recoverPass, stats, keyFor, idOf, member, linkStart, linkCheck, linkClaim, devices, deviceRemove, keepSet, keepOff, keepOpen, syncKey, flush: file.flush };
}
module.exports = { init, ID_RE, EMAIL_RE };
