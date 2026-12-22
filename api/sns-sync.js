/* ROR Labs — SNS sync: each device of an account leaves its own daily SNS numbers here, locked in the browser with
   a key made from the passphrase (AES-256-GCM), and the other devices of the account take them and merge (spec 7-1).
   The server stores each slot as it comes and cannot open it. One file per account, named by the account's link key
   (never by the ID), holding one slot per device: { slots: { <dev>: { at, blob } }, offAt? }. At most 5 devices an
   account; a slot not uploaded for 90 days is removed. Who may write or read is decided in account.js (syncKey).
   "Delete from all devices" ("모든 기기에서 지우기" on rorlabs.ai) drops every slot and keeps offAt, the time it happened, for 90 days: a device that turned sync
   on before it (its `since`, sent with each upload) is told 'off' and forgets its sync state, so the other devices
   cannot quietly put their numbers back. A device turned on after it uploads as usual. */
'use strict';
const fs = require('fs');
const path = require('path');
const KEEP = require('./keep.js');

const KEY_RE = /^[0-9a-f]{64}$/;
/* a device number the browser made for itself: random letters and digits, never a name */
const DEV_RE = /^[A-Za-z0-9]{16}$/;
/* base64 characters of one locked slot, the same as safekeeping's copy */
const CT_MAX = KEEP.CT_MAX;
const SLOTS_MAX = 5;
const STALE_MS = 90 * 24 * 3600000;
/* how long "turned off on every device" is remembered, and how far ahead of the server's clock a device's `since` may be */
const OFF_KEEP_MS = STALE_MS;
const AHEAD_MS = 24 * 3600000;

/* an fs message names the file, and the file is named by the account key: only the error's code is written down */
const reason = (e) => (e && e.code) || 'unreadable';
const validDev = (dev) => typeof dev === 'string' && DEV_RE.test(dev);
const validSince = (since, now) => typeof since === 'number' && Number.isFinite(since) && since >= 0 && since <= now + AHEAD_MS;
const stamp = (x) => (typeof x === 'number' && Number.isFinite(x) && x > 0 ? x : 0);

function init(dataDir, opts) {
  const clock = (opts && opts.now) || Date.now;
  const dir = path.join(dataDir, 'sns-sync');
  fs.mkdirSync(dir, { recursive: true });
  /* a stop in the middle of a write leaves a part-written file beside the slots: it is of no use to anyone */
  try { fs.readdirSync(dir).filter(name => /^[0-9a-f]{64}\.json\.tmp\d+$/.test(name)).forEach(name => fs.unlinkSync(path.join(dir, name))); }
  catch (e) { console.log('sns-sync: could not clear part-written files (' + reason(e) + ')'); }
  const fileOf = (key) => (typeof key === 'string' && KEY_RE.test(key) ? path.join(dir, key + '.json') : null);
  const fresh = (slot, now) => !!slot && now - slot.at < STALE_MS;
  let round = 0;

  /* what the file holds as saved, {slots, offAt}: nothing in it when there is no file or it is really damaged (not
     JSON), null when it could not be read this time (too many open files, a busy disk). null is never taken for "no
     slots": that would let the next write or prune throw away slots that are still there. */
  function load(file) {
    let text;
    try { text = fs.readFileSync(file, 'utf8'); }
    catch (e) {
      if (e.code === 'ENOENT') return { slots: {}, offAt: 0 };
      console.log('sns-sync: a saved file could not be read (' + reason(e) + ')');
      return null;
    }
    let saved;
    try { saved = JSON.parse(text); }
    catch (e) { console.log('sns-sync: a saved file was damaged and counts as empty'); return { slots: {}, offAt: 0 }; }
    return { slots: saved && saved.slots && typeof saved.slots === 'object' ? saved.slots : {}, offAt: stamp(saved && saved.offAt) };
  }
  /* the slots of one account that are still fresh and whole, and offAt while it is remembered; null when the file could not be read */
  function read(file, now) {
    const saved = load(file);
    if (!saved) return null;
    const slots = Object.keys(saved.slots).reduce((out, dev) => {
      const s = saved.slots[dev];
      const at = s && Number(s.at);
      return validDev(dev) && Number.isFinite(at) && KEEP.valid(s.blob) && fresh({ at }, now) ? Object.assign(out, { [dev]: { at, blob: copy(s.blob) } }) : out;
    }, {});
    return { slots, offAt: saved.offAt && now - saved.offAt < OFF_KEEP_MS ? saved.offAt : 0 };
  }
  function copy(b) { return { v: 1, salt: b.salt, iv: b.iv, ct: b.ct }; }
  /* written beside the file and moved into place: a stop half way through leaves the older slots whole. No slot and no offAt left, no file. */
  function write(file, slots, offAt) {
    if (!Object.keys(slots).length && !offAt) return remove(file);
    const tmp = file + '.tmp' + (++round);
    try {
      fs.writeFileSync(tmp, JSON.stringify(offAt ? { slots, offAt } : { slots }), { mode: 0o600 });
      fs.renameSync(tmp, file);
      return true;
    } catch (e) {
      console.log('sns-sync: could not save (' + reason(e) + ')');
      try { fs.unlinkSync(tmp); } catch (e2) { /* nothing was written */ }
      return false;
    }
  }
  function remove(file) {
    try { fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') { console.log('sns-sync: could not remove a file (' + reason(e) + ')'); return false; } }
    return true;
  }

  /* since: when this device turned sync on (the server's time it was told then); before offAt it is answered 'off' */
  function put(key, dev, blob, since) {
    const file = fileOf(key);
    if (!file) return { error: 'key' };
    if (!validDev(dev)) return { error: 'dev' };
    if (blob && typeof blob === 'object' && typeof blob.ct === 'string' && blob.ct.length > CT_MAX) return { error: 'big' };
    if (!KEEP.valid(blob)) return { error: 'blob' };
    const at = clock();
    if (!validSince(since, at)) return { error: 'since' };
    const saved = read(file, at);
    if (!saved) return { error: 'save' };
    if (saved.offAt && since < saved.offAt) return { error: 'off' };
    const slots = saved.slots;
    if (!slots[dev] && Object.keys(slots).length >= SLOTS_MAX) return { error: 'full' };
    if (!write(file, Object.assign({}, slots, { [dev]: { at, blob: copy(blob) } }), saved.offAt)) return { error: 'save' };
    return { ok: true, at };
  }
  /* every other device's slot of this account, the newest first; null when the file could not be read */
  function pull(key, dev) {
    const file = fileOf(key);
    if (!file) return [];
    const saved = read(file, clock());
    if (!saved) return null;
    const slots = saved.slots;
    return Object.keys(slots).filter(d => d !== dev)
      .map(d => ({ dev: d, at: slots[d].at, blob: slots[d].blob }))
      .sort((a, b) => b.at - a.at);
  }
  /* when every device was turned off (0 when not, or not for 90 days); null when the file could not be read */
  function offAt(key) {
    const file = fileOf(key);
    if (!file) return 0;
    const saved = read(file, clock());
    return saved ? saved.offAt : null;
  }
  /* with a device number, that device's slot; without one, every slot of the account, and offAt is set to now.
     A slot that is not there is already gone. */
  function drop(key, dev) {
    const file = fileOf(key);
    if (!file) return { error: 'key' };
    if (dev === undefined || dev === null) return write(file, {}, clock()) ? { ok: true } : { error: 'save' };
    if (!validDev(dev)) return { error: 'dev' };
    const saved = read(file, clock());
    if (!saved) return { error: 'save' };
    const slots = saved.slots;
    if (!slots[dev]) return { ok: true };
    const left = Object.keys(slots).filter(d => d !== dev).reduce((out, d) => Object.assign(out, { [d]: slots[d] }), {});
    return write(file, left, saved.offAt) ? { ok: true } : { error: 'save' };
  }
  /* the account was deleted: nothing of it stays, offAt included */
  function erase(key) {
    const file = fileOf(key);
    if (!file) return { error: 'key' };
    return remove(file) ? { ok: true } : { error: 'save' };
  }
  /* slots not uploaded for 90 days go; a file left with none goes too. Untouched files are not rewritten. */
  function prune() {
    const now = clock();
    let names;
    try { names = fs.readdirSync(dir).filter(name => /^[0-9a-f]{64}\.json$/.test(name)); }
    catch (e) { console.log('sns-sync: could not list slots (' + reason(e) + ')'); return; }
    names.forEach((name) => {
      const file = path.join(dir, name);
      /* a file that could not be read is left as it is, for the next round */
      const raw = load(file);
      if (!raw) return;
      const kept = read(file, now);
      if (!kept) return;
      /* rewritten only when a slot or an old offAt went; a file with nothing left (or a damaged one) is removed */
      const n = Object.keys(kept.slots).length;
      if ((!n && !kept.offAt) || n !== Object.keys(raw.slots).length || kept.offAt !== raw.offAt) write(file, kept.slots, kept.offAt);
    });
  }
  function count() { try { return fs.readdirSync(dir).filter(name => /^[0-9a-f]{64}\.json$/.test(name)).length; } catch (e) { return 0; } }

  prune();
  return { put, pull, offAt, drop, erase, prune, count };
}
module.exports = { init, validDev, CT_MAX, SLOTS_MAX, STALE_MS, OFF_KEEP_MS };
