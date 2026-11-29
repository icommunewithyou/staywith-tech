/* ROR Labs — phone ↔ PC place sync without accounts.
   The phone learns home/work on the device and publishes only district names (시·도 / 시·군·구, no coordinates)
   under a random sync id. A PC claims that id once with a 6-digit code the phone shows; afterwards it reads the
   latest places by id. Nothing else is stored. */
'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function init(dataDir, cleanPlaces) {
  const FILE = path.join(dataDir, 'places.json');
  let store = {};
  try { store = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { store = {}; }
  let saveT = null;
  function persist() { clearTimeout(saveT); saveT = setTimeout(() => { fs.writeFile(FILE + '.tmp', JSON.stringify(store), () => fs.rename(FILE + '.tmp', FILE, () => {})); }, 300); }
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
  function claim(code) {                         /* PC: turn the code into the sync id (one-time) */
    sweep();
    const p = pending.get(String(code || '')); if (!p) return null;
    pending.delete(code);
    const rec = store[p.sid]; if (!rec) return null;
    return { sid: p.sid, places: rec.places, at: rec.at, src: rec.src };
  }
  function get(sid) { if (!SID.test(sid || '')) return null; const r = store[sid]; return r ? { places: r.places, at: r.at, src: r.src } : null; }
  function put(sid, b) { if (!SID.test(sid || '') || !store[sid]) return null; store[sid] = { places: cleanPlaces(b && b.places), at: Date.now(), src: b && b.src === 'learned' ? 'learned' : 'manual' }; persist(); return { ok: true, at: store[sid].at }; }
  function remove(sid) { const had = !!store[sid]; delete store[sid]; persist(); return { ok: true, removed: had }; }
  return { pair, claim, get, put, remove };
}
module.exports = { init };
