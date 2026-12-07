'use strict';
/* Families (2026-12-08): up to 6 accounts share a group. One account is in one family only. A member makes an invite
   code (8 characters, 72 hours, once); the server keeps only the code's sha256. The one who made the family removes
   members; when they leave, the one who joined first takes over; the last one out ends the family.
   Each member record already has room for what later parts keep: shared items, devices, and the last values. */
const crypto = require('crypto');
const path = require('path');
const { mapStore } = require('./store.js');

const MAX_MEMBERS = 6, MAX_INVITES = 3, INVITE_MS = 72 * 3600000, CODE_LEN = 8;
const CODE_CHARS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const HOUR_MS = 3600000, DAY_MS = 24 * HOUR_MS;
const ITEM_KEYS = ['alerts', 'score', 'top'], MAX_DEVICES = 5, SCORE_MAX = 100000, PUSH_ID = /^[0-9a-f]{32}$/i, MOD_ID = /^M[1-9]$/;
const MISS_PER_ADDRESS = 10, MISS_PER_ACCOUNT = 20, ADDRESS_MAX = 64, MISS_KEYS_MAX = 20000;

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const normCode = (code) => String(code || '').toUpperCase().replace(/[\s-]/g, '');
function newCode() { let s = ''; for (let i = 0; i < CODE_LEN; i++) s += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]; return s; }

function init(dataDir, opts) {
  opts = opts || {};
  const clock = opts.now || Date.now;
  const localDay = new Intl.DateTimeFormat('en-CA', { timeZone: opts.tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' });
  const gradeOf = opts.gradeOf || (() => null), liveIds = opts.liveIds || (() => null);
  const file = mapStore(path.join(dataDir, 'family.json'), 'family'), data = file.data;
  if (!data.families || typeof data.families !== 'object') data.families = {};
  const families = data.families;
  const familyOf = new Map();                                                     /* account key → family id */
  for (const [fid, fam] of Object.entries(families)) for (const m of fam.members) familyOf.set(m.key, fid);

  const newMember = (me) => ({ key: me.key, name: me.name, joined: clock(), items: { alerts: false, score: false, top: false }, devices: [], snap: { score: null, top: null } });
  const mine = (key) => { const fid = familyOf.get(key); return fid ? { fid, fam: families[fid] } : null; };
  const liveInvites = (fam) => { const t = clock(); fam.invites = fam.invites.filter(i => i.exp > t); return fam.invites; };

  /* ---- wrong codes: memory only; by address within the hour, by account within the day ---- */
  const addressMisses = new Map(), accountMisses = new Map();
  const addressKey = (ip) => String(ip || '').slice(0, ADDRESS_MAX);
  const recent = (map, key, span) => { const t = clock(); return (map.get(key) || []).filter(x => t - x < span); };
  function trim(map) {
    if (map.size <= MISS_KEYS_MAX) return;
    let over = map.size - MISS_KEYS_MAX;
    for (const key of map.keys()) { if (over-- <= 0) break; map.delete(key); }
  }
  function miss(map, key, span) { const times = recent(map, key, span).concat(clock()); map.delete(key); map.set(key, times); trim(map); }
  const limited = (me, ip) => recent(addressMisses, addressKey(ip), HOUR_MS).length >= MISS_PER_ADDRESS || recent(accountMisses, me.key, DAY_MS).length >= MISS_PER_ACCOUNT;
  function wrong(me, ip) { miss(addressMisses, addressKey(ip), HOUR_MS); miss(accountMisses, me.key, DAY_MS); return { error: 'code' }; }

  function create(me) {
    if (familyOf.has(me.key)) return { error: 'already' };
    const fid = crypto.randomBytes(12).toString('hex');
    families[fid] = { at: clock(), by: me.key, members: [newMember(me)], invites: [] };
    familyOf.set(me.key, fid); file.save();
    return { ok: true };
  }

  function invite(me) {
    const f = mine(me.key); if (!f) return { error: 'none' };
    if (f.fam.members.length >= MAX_MEMBERS) return { error: 'full' };
    if (liveInvites(f.fam).length >= MAX_INVITES) return { error: 'invites' };
    const code = newCode(), exp = clock() + INVITE_MS;
    f.fam.invites.push({ hash: sha256(code), by: me.key, exp });
    file.save();
    return { ok: true, code, exp };
  }

  /* the family and invite a typed code belongs to, or a count against the caller */
  function look(me, code, ip) {
    if (limited(me, ip)) return { error: 'rate' };
    const hash = sha256(normCode(code));
    for (const [fid, fam] of Object.entries(families)) {
      const inv = liveInvites(fam).find(i => i.hash === hash);
      if (inv) {
        if (familyOf.has(me.key)) return { error: 'already' };
        if (fam.members.length >= MAX_MEMBERS) return { error: 'full' };
        return { fid, fam, inv };
      }
    }
    return wrong(me, ip);
  }

  function peek(me, code, ip) {
    const r = look(me, code, ip); if (r.error) return r;
    const maker = r.fam.members.find(m => m.key === r.inv.by);
    return { ok: true, by: maker ? maker.name : '', size: r.fam.members.length };
  }

  function join(me, code, ip) {
    const r = look(me, code, ip); if (r.error) return r;
    r.fam.invites = r.fam.invites.filter(i => i !== r.inv);
    r.fam.members.push(newMember(me));
    familyOf.set(me.key, r.fid); file.save();
    return { ok: true, size: r.fam.members.length };
  }

  /* takes a member out with the invites they made (their own code must not let them back in);
     the family goes when empty, and the earliest-joined member leads when its creator went */
  function drop(fid, key) {
    const fam = families[fid];
    fam.members = fam.members.filter(m => m.key !== key);
    fam.invites = fam.invites.filter(i => i.by !== key);
    familyOf.delete(key);
    if (!fam.members.length) delete families[fid];
    else if (fam.by === key) fam.by = fam.members.reduce((a, b) => (b.joined < a.joined ? b : a)).key;
    file.save();
  }

  function leave(me) { const f = mine(me.key); if (!f) return { error: 'none' }; drop(f.fid, me.key); return { ok: true }; }

  function remove(me, otherName) {
    const f = mine(me.key); if (!f) return { error: 'none' };
    if (f.fam.by !== me.key) return { error: 'creator' };
    const other = f.fam.members.find(m => m.name === otherName && m.key !== me.key);
    if (!other) return { error: 'member' };
    drop(f.fid, other.key);
    return { ok: true };
  }

  /* account deletion: written at once, as account.remove is */
  function forget(key) { const f = mine(key); if (f) { drop(f.fid, key); file.saveNow(); } }

  /* ---- items, values, alert devices ---- */
  /* the day a value was worked out: the device's own date when it is within a day of the server's UTC date, otherwise
     today in the site's time zone (a value sent at 07:00 in Korea belongs to that day there, not to UTC's yesterday) */
  const DAY_FORM = /^\d{4}-\d{2}-\d{2}$/;
  function day(given) {
    const t = clock();
    if (typeof given === 'string' && DAY_FORM.test(given)) {
      const at = Date.parse(given + 'T00:00:00Z'), utc = Date.parse(new Date(t).toISOString().slice(0, 10) + 'T00:00:00Z');
      if (!isNaN(at) && new Date(at).toISOString().slice(0, 10) === given && Math.abs(at - utc) <= DAY_MS) return given;
    }
    return localDay.format(new Date(t));
  }
  const liveSet = () => { const ids = liveIds(); return ids ? new Set(ids) : null; };    /* null: every device counts */
  const liveOf = (m, live) => (live ? m.devices.filter(d => live.has(d)) : m.devices.slice());
  const self = (key) => { const f = mine(key); return f && { ...f, me: f.fam.members.find(m => m.key === key) }; };

  function setItems(me, want) {
    const f = self(me.key); if (!f) return { error: 'none' };
    const keys = want && typeof want === 'object' ? Object.keys(want) : [];
    if (!keys.length || keys.some(k => !ITEM_KEYS.includes(k) || typeof want[k] !== 'boolean')) return { error: 'items' };
    for (const k of keys) {
      f.me.items[k] = want[k];
      if (!want[k] && k !== 'alerts') f.me.snap[k] = null;
      if (!want[k] && k === 'alerts') f.me.devices = [];
    }
    file.save();
    return { ok: true, items: { ...f.me.items } };
  }

  const goodScore = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= SCORE_MAX;
  const goodTop = (v) => Array.isArray(v) && v.length >= 1 && v.length <= 3 && v.every(x => typeof x === 'string' && MOD_ID.test(x)) && new Set(v).size === v.length;

  function setSnap(me, vals) {
    const f = self(me.key); if (!f) return { error: 'none' };
    const hasScore = !!vals && vals.score !== undefined, hasTop = !!vals && vals.top !== undefined;
    if (!hasScore && !hasTop) return { error: 'snap' };
    if ((hasScore && !goodScore(vals.score)) || (hasTop && !goodTop(vals.top))) return { error: 'snap' };
    if ((hasScore && !f.me.items.score) || (hasTop && !f.me.items.top)) return { error: 'off' };
    const on = day(vals.day);
    if (hasScore) f.me.snap.score = { idx: vals.score, band: gradeOf(vals.score), day: on };
    if (hasTop) f.me.snap.top = { mods: vals.top.slice(), day: on };
    file.save();
    return { ok: true };
  }

  function setDevice(me, pushId, on) {
    const f = self(me.key); if (!f) return { error: 'none' };
    if (typeof pushId !== 'string' || !PUSH_ID.test(pushId)) return { error: 'device' };
    const list = f.me.devices;
    if (!on) { f.me.devices = list.filter(d => d !== pushId); file.save(); return { ok: true }; }
    if (!f.me.items.alerts) return { error: 'off' };
    if (!list.includes(pushId)) {
      if (list.length >= MAX_DEVICES) return { error: 'devices' };
      list.push(pushId); file.save();
    }
    return { ok: true };
  }

  /* what one person sees: another's value only when both turned that item on */
  function row(viewer, m) {
    const out = { id: m.name, me: m === viewer, creator: false, joined: m.joined, items: { ...m.items } };
    for (const k of ['score', 'top']) if (viewer.items[k] && m.items[k] && m.snap[k]) out[k] = { ...m.snap[k] };
    return out;
  }

  function view(me, pushId) {
    const f = self(me.key); if (!f) return { family: null };
    const live = liveSet();
    let changed = false;
    if (live) for (const m of f.fam.members) { const kept = liveOf(m, live); if (kept.length !== m.devices.length) { m.devices = kept; changed = true; } }
    if (changed) file.save();
    const members = f.fam.members.map(m => ({ ...row(f.me, m), creator: m.key === f.fam.by }));
    return { family: { members, invites: liveInvites(f.fam).length, max: MAX_MEMBERS, device: { on: !!pushId && f.me.devices.includes(pushId) } } };
  }

  /* a device taken off the account: which push id was its is not known here, so all of that member's family alert devices go;
     the alerts item stays on, and the member turns this on again on the devices they keep */
  function dropDevices(key) { const f = self(key); if (!f || !f.me.devices.length) return; f.me.devices = []; file.save(); }

  const alertPeers = (fam) => fam.members.filter(m => m.items.alerts);

  function alertSources() {
    const live = liveSet(), out = [];
    for (const fam of Object.values(families)) {
      const peers = alertPeers(fam);
      if (peers.length >= 2) for (const m of peers) out.push({ key: m.key, name: m.name, pushIds: liveOf(m, live) });
    }
    return out;
  }

  function alertTargets(key) {
    const f = self(key); if (!f || !f.me.items.alerts) return [];                   /* both sides must have alerts on */
    const live = liveSet(), ids = new Set();
    for (const m of alertPeers(f.fam)) if (m.key !== key) for (const d of liveOf(m, live)) ids.add(d);
    return [...ids];
  }

  return { create, invite, peek, join, leave, remove, forget, setItems, setSnap, setDevice, dropDevices, view, alertSources, alertTargets, flush: () => file.flush() };
}

module.exports = { init, MAX_MEMBERS, MAX_INVITES, INVITE_MS, CODE_LEN, CODE_CHARS };
