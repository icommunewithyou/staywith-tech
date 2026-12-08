/* ROR Labs — phone ↔ PC place sync without accounts.
   The phone learns home/work on the device and publishes only U.S. county codes (no coordinates, no Korean address)
   under a random sync id. A PC claims that id once with a 6-digit code the phone shows; afterwards it reads the
   latest places by id. Nothing else is stored. */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { mapStore } = require('./store.js');

function init(dataDir, cleanPlaces) {
  const FILE = path.join(dataDir, 'places.json');
  const file = mapStore(FILE, 'places'), store = file.data;
  const persist = file.save;
  /* places saved before the cleaner took U.S. counties only (a Korean 시·도 / 시·군·구) are dropped once, at start */
  let cleaned = false;
  for (const r of Object.values(store)) { const kept = cleanPlaces(r && r.places); if (r && JSON.stringify(kept) !== JSON.stringify(r.places || [])) { r.places = kept; cleaned = true; } }
  if (cleaned) file.saveNow();
  const pending = new Map();                     /* code → {sid, exp} */
  const SID = /^[0-9a-f]{24}$/;
  function sweep() { const now = Date.now(); for (const [c, p] of pending) if (p.exp < now) pending.delete(c); }

  function pair(b) {                             /* phone: publish places, get a code for the PC */
    sweep();
    const sid = b && SID.test(b.sid || '') && store[b.sid] ? b.sid : crypto.randomBytes(12).toString('hex');
    store[sid] = { places: cleanPlaces(b && b.places), at: Date.now(), src: b && b.src === 'learned' ? 'learned' : 'manual' };
    persist();
    let code; do { code = String(crypto.randomInt(0, 1000000)).padStart(6, '0'); } while (pending.has(code));
    pending.set(code, { sid, exp: Date.now() + 10 * 60 * 1000 });
    return { ok: true, sid, code, expires_in: 600 };
  }
  /* a code is six digits: wrong guesses from one address are counted for an hour */
  const CLAIM_TRIES = 10, HOUR_MS = 3600000;
  const wrong = new Map();                       /* address → times of wrong codes within the hour */
  function missesOf(ip, now) { return (wrong.get(ip) || []).filter(t => now - t < HOUR_MS); }
  function claim(code, ip) {                     /* PC: turn the code into the sync id (one-time) */
    sweep();
    const now = Date.now();
    if (ip && missesOf(ip, now).length >= CLAIM_TRIES) return null;
    if (ip && !pending.has(String(code == null ? '' : code))) { if (wrong.size > 20000) for (const [a, t] of wrong) if (!t.length || now - t[t.length - 1] >= HOUR_MS) wrong.delete(a); wrong.set(ip, missesOf(ip, now).concat(now)); }
    /* the code is one-time however it was typed: a number and its text are the same code */
    const key = String(code == null ? '' : code);
    const p = pending.get(key); if (!p) return null;
    pending.delete(key);
    const rec = store[p.sid]; if (!rec) return null;
    return { sid: p.sid, places: rec.places, at: rec.at, src: rec.src };
  }
  function get(sid) { if (!SID.test(sid || '')) return null; const r = store[sid]; return r ? { places: r.places, at: r.at, src: r.src } : null; }
  function put(sid, b) { if (!SID.test(sid || '') || !store[sid]) return null; store[sid] = { places: cleanPlaces(b && b.places), at: Date.now(), src: b && b.src === 'learned' ? 'learned' : 'manual' }; persist(); return { ok: true, at: store[sid].at }; }
  function remove(sid) { const had = !!store[sid]; delete store[sid]; persist(); return { ok: true, removed: had }; }
  return { pair, claim, get, put, remove, flush: file.flush };
}
module.exports = { init };
