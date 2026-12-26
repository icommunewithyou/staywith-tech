/* ROR Labs — hazard spots: signed-up people post a dangerous place (photos, the point, a kind, a few words); others say
   they have seen it too, or that it has been fixed. Everything shown is public and needs no sign-in to read.
   Stored per spot: a random id, kind, words, the point (5 decimals), the county code, photo names, the ID as shown, the
   account's link key, the time, and who agreed, marked it fixed or flagged it. This is the one place the server keeps a
   location: it is the hazard's, and the poster is told it is public.
   Everything public leaves through shown(): never a key, a flag, or a time finer than the day.
   A flag never hides a spot (the owner's decision, 2026-12-15): the operator is told and decides. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { mapStore } = require('./store.js');
const SUGGEST = require('./suggest.js');

const KINDS = ['road', 'sidewalk', 'crossing', 'lighting', 'building', 'water', 'fire', 'other'];
const WHO = /^[0-9a-f]{64}$/;
const ID = /^[0-9a-f]{12}$/;
const PHOTO = /^[0-9a-f]{16}$/;
const PHOTO_FILE = /^([0-9a-f]{16})\.jpg$/;
const COUNTY = /^[0-9]{5}$/;
/* markup, control characters and invisible format characters; the zero-width joiner stays, because emoji are built with it */
const UNSAFE = /[<>]|\p{Cc}|(?!‍)\p{Cf}/u;
const JOINER = String.fromCharCode(0x200D);
const TEXT_MIN = 10;
const TEXT_MAX = 300;
const PHOTOS_MAX = 10;
const PHOTO_BYTES = 600 * 1024;
const PENDING_MS = 3600000;
const DAY_MS = 24 * 3600000;
const FIXED_AT = 3;
const RANK_FROM = 3;
const RANK_ROWS = 20;
const PAGE = 20;
const MAX_SPOTS = 20000;
/* all stored photos together; past this no new photo is taken until some are deleted */
const MAX_PHOTO_BYTES = 4 * 1024 * 1024 * 1024;
const PHOTOS_PER_IP = 60;
const MAX_NAME = 40;
const MAX_CURSOR = 200;
const RECENT_FOR_OPERATOR = 100;
const DECIMALS = 1e5;
/* per account per day; a "fresh" account (its first day) gets the smaller allowance */
const PER_DAY = { spot: 5, photo: 50, agree: 100, fixed: 20, flag: 20 };
const FRESH_PER_DAY = { spot: 2, photo: 20, agree: 20, fixed: 1, flag: 20 };
const ACTS = Object.keys(PER_DAY);
const SPOTS_PER_IP = 10;
/* [south, north, west, east]: the lower 48 and D.C., Alaska (both sides of the date line), Hawaii,
   then Puerto Rico, the U.S. Virgin Islands, Guam, the Northern Mariana Islands and American Samoa */
const US_BOXES = [[24.4, 49.4, -125, -66.9], [51, 71.6, -180, -129.9], [51, 55.5, 172, 180], [18.8, 22.4, -160.4, -154.7],
  [17.8, 18.6, -68, -65.2], [17.6, 18.42, -65.2, -64.5], [13.2, 13.7, 144.6, 145], [14, 20.6, 144.8, 146.1], [-14.6, -11, -171.2, -168.1]];
const SITE = 'https://staywith.tech';
const CSV_HEAD = 'id,day,kind,text,lat,lon,county,state,agree,fixed,photos';
const FORMULA_START = /^[=+\-@\t\r]/;

const isList = Array.isArray;
const keys = (list) => (isList(list) ? list.filter(k => typeof k === 'string' && WHO.test(k)) : []);
const plainMap = (m) => (m && typeof m === 'object' && !isList(m) ? m : {});
const day = (t) => new Date(t).toISOString().slice(0, 10);
const round5 = (n) => Math.round(n * DECIMALS) / DECIMALS;
const inUS = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && US_BOXES.some(b => lat >= b[0] && lat <= b[1] && lon >= b[2] && lon <= b[3]);

/* where the picture data after a scan header stops: at the first marker that is not a stuffed FF, a restart mark or fill */
function scanEnd(buf, from) {
  let at = from;
  while (at + 1 < buf.length) {
    if (buf[at] !== 0xFF) { at += 1; continue; }
    const next = buf[at + 1];
    if (next === 0x00 || (next >= 0xD0 && next <= 0xD7)) { at += 2; continue; }
    if (next === 0xFF) { at += 1; continue; }
    return at;
  }
  return -1;
}
/* A JPEG walked from its start to its end mark. Kept: the plain header (APP0), the colour-transform note (APP14), what the
   picture is made of, and every scan with its data. Dropped: every other application segment (EXIF with its GPS and phone
   model, XMP, thumbnails), comments, and everything after the end mark (a second picture, a video, anything else).
   Returns null when the bytes are not one whole picture: no frame before the scan, no scan, or no end. */
function stripJpeg(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4 || buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  const kept = [buf.subarray(0, 2)];
  let at = 2, hasFrame = false, hasScan = false;
  while (at + 2 <= buf.length) {
    if (buf[at] !== 0xFF) return null;
    const marker = buf[at + 1];
    if (marker === 0xFF) { at += 1; continue; }
    if (marker === 0xD9) return hasScan ? Buffer.concat(kept.concat(Buffer.from([0xFF, 0xD9]))) : null;
    if (at + 4 > buf.length) return null;
    const len = buf.readUInt16BE(at + 2);
    if (len < 2 || at + 2 + len > buf.length) return null;
    const isApp = marker >= 0xE0 && marker <= 0xEF;
    const isFrame = marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC;
    const drop = marker === 0xFE || (isApp && marker !== 0xE0 && marker !== 0xEE);
    if (isFrame) hasFrame = true;
    if (marker === 0xDA) {
      if (!hasFrame) return null;
      const end = scanEnd(buf, at + 2 + len);
      if (end < 0) return null;
      kept.push(buf.subarray(at, end));
      hasScan = true;
      at = end;
      continue;
    }
    if (!drop) kept.push(buf.subarray(at, at + 2 + len));
    at += 2 + len;
  }
  return null;
}
const isJpeg = (buf) => stripJpeg(buf) !== null;
/* a cell a spreadsheet will not run, quoted so commas, quotes and line breaks stay inside it */
function csvCell(value) {
  const s = String(value);
  return '"' + (FORMULA_START.test(s) ? "'" + s : s).replace(/"/g, '""') + '"';
}

function goodSpot(s, counties) {
  if (!s || typeof s !== 'object' || typeof s.id !== 'string' || !ID.test(s.id) || typeof s.who !== 'string' || !WHO.test(s.who)) return null;
  if (!KINDS.includes(s.kind) || typeof s.text !== 'string' || typeof s.name !== 'string' || !Number.isFinite(s.t)) return null;
  if (!inUS(s.lat, s.lon) || typeof s.county !== 'string' || !counties[s.county]) return null;
  const photos = isList(s.photos) ? s.photos.filter(p => typeof p === 'string' && PHOTO.test(p)).slice(0, PHOTOS_MAX) : [];
  if (!photos.length) return null;
  return { id: s.id, kind: s.kind, text: s.text.slice(0, TEXT_MAX), lat: s.lat, lon: s.lon, county: s.county, photos, who: s.who, name: s.name.slice(0, MAX_NAME), t: s.t, agree: keys(s.agree), fixed: keys(s.fixed), flags: keys(s.flags) };
}
const isFixed = (s) => s.fixed.length >= FIXED_AT;
/* order: more agreed first (when asked), then newer, then id; a cursor is the position of a page's last spot */
function position(s, sort) { return [sort === 'agree' ? s.agree.length : 0, s.t, s.id]; }
function compare(a, b) { return (b[0] - a[0]) || (b[1] - a[1]) || (a[2] < b[2] ? 1 : a[2] > b[2] ? -1 : 0); }
function readCursor(after) {
  if (typeof after !== 'string' || !after || after.length > MAX_CURSOR) return null;
  try {
    const pos = JSON.parse(Buffer.from(after, 'base64url').toString('utf8'));
    return isList(pos) && pos.length === 3 && Number.isFinite(pos[0]) && Number.isFinite(pos[1]) && typeof pos[2] === 'string' ? pos : null;
  } catch (e) { return null; }
}
const writeCursor = (pos) => Buffer.from(JSON.stringify(pos)).toString('base64url');

function init(dataDir, opts) {
  const o = opts || {};
  const now = o.now || Date.now;
  const counties = o.counties || {};
  const hasContact = o.hasContact || SUGGEST.hasContact;
  const clean = o.clean || SUGGEST.clean;
  const maxSpots = o.maxSpots || MAX_SPOTS;
  const maxPhotoBytes = o.maxPhotoBytes || MAX_PHOTO_BYTES;
  const known = (fips) => typeof fips === 'string' && COUNTY.test(fips) && Object.prototype.hasOwnProperty.call(counties, fips);
  const site = o.site || SITE;
  const photoDir = path.join(dataDir, 'hazards');
  fs.mkdirSync(photoDir, { recursive: true });
  const store = mapStore(path.join(dataDir, 'hazards.json'), 'hazards');
  const data = store.data;
  const stored = isList(data.spots) ? data.spots : [];
  data.spots = stored.map(s => (s && known(s.county) ? goodSpot(s, counties) : null)).filter(Boolean);
  if (data.spots.length !== stored.length) console.log('hazards: ' + (stored.length - data.spots.length) + ' stored spot(s) could not be read and were dropped');
  /* photo id -> { who, t }: uploaded, not yet on a spot */
  data.pending = plainMap(data.pending);
  data.blocked = plainMap(data.blocked);
  /* key -> { t: when they agreed that what they post here is public, name: the ID last used } */
  data.agreed = plainMap(data.agreed);
  /* key -> { spot: [times], photo: [times], ... } within the last day; kept apart from the spots so deleting one gives nothing back */
  data.acts = plainMap(data.acts);
  const fromIp = SUGGEST.counter(DAY_MS, now);
  const photosFromIp = SUGGEST.counter(DAY_MS, now);

  const valid = (key) => typeof key === 'string' && WHO.test(key);
  const setSpots = (next) => { data.spots = next; store.save(); };
  const swap = (id, change) => setSpots(data.spots.map(s => (s.id === id ? change(s) : s)));
  const find = (id) => (typeof id === 'string' ? data.spots.find(s => s.id === id) : undefined);
  const fileOf = (photoId) => path.join(photoDir, photoId + '.jpg');
  /* photo id -> bytes on disk, so the space used is known without reading the folder again */
  const sizes = new Map();
  let photoBytes = 0;
  function dropFiles(photoIds) {
    for (const p of photoIds) {
      try { fs.unlinkSync(fileOf(p)); } catch (e) { if (e.code !== 'ENOENT') { console.log('hazards: could not delete a photo (' + e.message + ')'); continue; } }
      photoBytes -= sizes.get(p) || 0; sizes.delete(p);
    }
  }
  /* at start: a file no spot and no waiting upload names (a crash between writing and saving, a dropped record) is deleted */
  function reconcile() {
    const wanted = new Set(data.spots.flatMap(s => s.photos).concat(Object.keys(data.pending)));
    let names = [];
    try { names = fs.readdirSync(photoDir); } catch (e) { console.log('hazards: could not read the photo folder (' + e.message + ')'); }
    for (const name of names) {
      const m = PHOTO_FILE.exec(name);
      const file = path.join(photoDir, name);
      try {
        if (!m || !wanted.has(m[1])) { fs.unlinkSync(file); continue; }
        const bytes = fs.statSync(file).size; sizes.set(m[1], bytes); photoBytes += bytes;
      } catch (e) { console.log('hazards: could not check a photo (' + e.message + ')'); }
    }
  }
  reconcile();

  function recent(key, what) { const a = data.acts[key]; const t = now(); return a && isList(a[what]) ? a[what].filter(x => t - x < DAY_MS) : []; }
  function used(key, what, isFresh) { return recent(key, what).length >= (isFresh ? FRESH_PER_DAY : PER_DAY)[what]; }
  const recentActs = (key) => { const a = {}; for (const what of ACTS) a[what] = recent(key, what); return a; };
  /* nothing older than a day is kept, for any account */
  function prune() {
    const kept = {};
    for (const key of Object.keys(data.acts)) {
      if (!valid(key)) continue;
      const a = recentActs(key);
      if (ACTS.some(what => a[what].length)) kept[key] = a;
    }
    data.acts = kept;
  }
  function note(key, what) {
    prune();
    const a = recentActs(key);
    data.acts[key] = Object.assign(a, { [what]: a[what].concat(now()) });
    store.save();
  }
  prune();
  const isBlocked = (key) => data.blocked[key] !== undefined;
  /* who may post: a known account that has agreed and is not blocked; returns the reason when not */
  function gate(m) {
    if (!m || !valid(m.key)) return 'account';
    const name = typeof m.name === 'string' ? m.name.slice(0, MAX_NAME) : '';
    if (m.agree === true && !data.agreed[m.key]) { data.agreed[m.key] = { t: now(), name }; store.save(); }
    if (!data.agreed[m.key]) return 'consent';
    if (data.agreed[m.key].name !== name) { data.agreed[m.key] = { t: data.agreed[m.key].t, name }; store.save(); }
    return isBlocked(m.key) ? 'blocked' : null;
  }
  function words(text) {
    if (typeof text !== 'string') return { error: 'short' };
    const w = clean(text);
    if (w.length < TEXT_MIN) return { error: 'short' };
    if (w.length > TEXT_MAX) return { error: 'long' };
    if (UNSAFE.test(w)) return { error: 'unsafe' };
    return hasContact(w.split(JOINER).join('')) ? { error: 'contact' } : { text: w };
  }
  function shown(s) {
    const c = counties[s.county];
    return { id: s.id, kind: s.kind, text: s.text, lat: s.lat, lon: s.lon, county: s.county, countyName: c[0], state: c[1], name: s.name, day: day(s.t), agree: s.agree.length, fixed: isFixed(s), photos: s.photos.map(p => p + '.jpg') };
  }

  /* one photo, as base64: checked by its bytes, stripped of hidden data, kept until a spot names it (or an hour passes) */
  function addPhoto(m, base64) {
    const why = gate(m);
    if (why) return { error: why };
    if (typeof base64 !== 'string' || !base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return { error: 'image' };
    const raw = Buffer.from(base64, 'base64');
    if (raw.length > PHOTO_BYTES) return { error: 'large' };
    const clear = stripJpeg(raw);
    if (!clear) return { error: 'image' };
    if (used(m.key, 'photo', m.fresh === true) || photosFromIp.count(m.ip) >= PHOTOS_PER_IP) return { error: 'rate' };
    if (photoBytes + clear.length > maxPhotoBytes) return { error: 'full' };
    const id = crypto.randomBytes(8).toString('hex');
    try { fs.writeFileSync(fileOf(id), clear, { mode: 0o600 }); }
    catch (e) { console.log('hazards: could not store a photo (' + e.message + ')'); return { error: 'save' }; }
    sizes.set(id, clear.length); photoBytes += clear.length;
    data.pending[id] = { who: m.key, t: now() };
    photosFromIp.add(m.ip);
    note(m.key, 'photo');
    return { ok: true, photo: id };
  }
  function sweep() {
    const t = now();
    const old = Object.keys(data.pending).filter(id => !data.pending[id] || t - data.pending[id].t > PENDING_MS);
    if (!old.length) return;
    dropFiles(old.filter(id => PHOTO.test(id)));
    for (const id of old) delete data.pending[id];
    store.save();
  }
  function photoFile(name) {
    const m = typeof name === 'string' ? PHOTO_FILE.exec(name) : null;
    if (!m) return null;
    const file = fileOf(m[1]);
    return fs.existsSync(file) ? file : null;
  }
  /* past the cap: the oldest fixed spots go first, then the oldest open ones */
  function capped(all) {
    if (all.length <= maxSpots) return all;
    const order = all.slice().sort((a, b) => (isFixed(b) - isFixed(a)) || (a.t - b.t));
    const gone = order.slice(0, all.length - maxSpots);
    const goneIds = new Set(gone.map(s => s.id));
    dropFiles(gone.flatMap(s => s.photos));
    return all.filter(s => !goneIds.has(s.id));
  }

  function post(m) {
    const why = gate(m);
    if (why) return { error: why };
    if (!KINDS.includes(m.kind)) return { error: 'kind' };
    const w = words(m.text);
    if (w.error) return w;
    if (typeof m.lat !== 'number' || typeof m.lon !== 'number' || !inUS(m.lat, m.lon)) return { error: 'place' };
    if (!known(m.county)) return { error: 'county' };
    const photos = isList(m.photos) ? m.photos : [];
    const mine = (p) => typeof p === 'string' && PHOTO.test(p) && data.pending[p] && data.pending[p].who === m.key;
    if (!photos.length || photos.length > PHOTOS_MAX || new Set(photos).size !== photos.length || !photos.every(mine)) return { error: 'photos' };
    if (used(m.key, 'spot', m.fresh === true) || fromIp.count(m.ip) >= SPOTS_PER_IP) return { error: 'rate' };
    const made = { id: crypto.randomBytes(6).toString('hex'), kind: m.kind, text: w.text, lat: round5(m.lat), lon: round5(m.lon), county: m.county, photos: photos.slice(), who: m.key, name: data.agreed[m.key].name, t: now(), agree: [], fixed: [], flags: [] };
    for (const p of photos) delete data.pending[p];
    fromIp.add(m.ip);
    note(m.key, 'spot');
    setSpots(capped(data.spots.concat(made)));
    return { ok: true, spot: shown(made) };
  }
  /* a mark that is on or off per account: "I've seen this too" and "It's been fixed" */
  function mark(m, field, what, ownAllowed) {
    const s = m && valid(m.key) ? find(m.id) : undefined;
    if (!s) return { error: 'none' };
    if (isBlocked(m.key)) return { error: 'blocked' };
    if (!ownAllowed && s.who === m.key) return { error: 'own' };
    const on = !s[field].includes(m.key);
    /* taking a mark back is always allowed and costs nothing */
    if (on && used(m.key, what, m.fresh === true)) return { error: 'rate' };
    const next = on ? s[field].concat(m.key) : s[field].filter(k => k !== m.key);
    if (on) note(m.key, what);
    swap(s.id, x => Object.assign({}, x, { [field]: next }));
    return { ok: true, on, count: next.length };
  }
  const agree = (m) => mark(m, 'agree', 'agree', false);
  const fixed = (m) => mark(m, 'fixed', 'fixed', true);
  /* the spot stays shown; `first` is true when the operator has nothing on it yet */
  function flag(m) {
    const s = m && valid(m.key) ? find(m.id) : undefined;
    if (!s) return { error: 'none' };
    if (isBlocked(m.key)) return { error: 'blocked' };
    if (s.who === m.key) return { error: 'own' };
    if (s.flags.includes(m.key)) return { ok: true, first: false };
    if (used(m.key, 'flag', false)) return { error: 'rate' };
    note(m.key, 'flag');
    swap(s.id, x => Object.assign({}, x, { flags: x.flags.concat(m.key) }));
    return { ok: true, first: s.flags.length === 0 };
  }
  function drop(s) { dropFiles(s.photos); setSpots(data.spots.filter(x => x.id !== s.id)); }
  function remove(m) {
    const s = m && valid(m.key) ? find(m.id) : undefined;
    if (!s) return { error: 'none' };
    if (s.who !== m.key) return { error: 'forbidden' };
    drop(s);
    return { ok: true };
  }

  /* what this account has here, so its own page can show Delete on its spots and which marks are already on */
  function mine(m) {
    if (!m || !valid(m.key)) return { error: 'account' };
    const ids = (keep) => data.spots.filter(keep).map(s => s.id);
    return { ok: true, spots: ids(s => s.who === m.key), agree: ids(s => s.agree.includes(m.key)), fixed: ids(s => s.fixed.includes(m.key)) };
  }

  const stateOf = (s) => counties[s.county][1];
  function list(q) {
    const f = q || {};
    const county = known(f.county) ? f.county : null;
    const state = typeof f.state === 'string' && Object.values(counties).some(c => c[1] === f.state) ? f.state : null;
    const kind = KINDS.includes(f.kind) ? f.kind : null;
    const open = f.open === 'open' || f.open === 'fixed' ? f.open : null;
    const sort = f.sort === 'agree' ? 'agree' : 'new';
    const from = readCursor(f.after);
    const ranked = data.spots
      .filter(s => (!county || s.county === county) && (!state || stateOf(s) === state) && (!kind || s.kind === kind) && (!open || (open === 'fixed') === isFixed(s)))
      .map(s => ({ s, pos: position(s, sort) }))
      .filter(x => !from || compare(from, x.pos) < 0)
      .sort((a, b) => compare(a.pos, b.pos));
    const page = ranked.slice(0, PAGE);
    return { items: page.map(x => shown(x.s)), next: ranked.length > PAGE ? writeCursor(page[page.length - 1].pos) : null };
  }
  function totals(spots) {
    const fixedCount = spots.filter(isFixed).length;
    const kinds = {};
    for (const s of spots) kinds[s.kind] = (kinds[s.kind] || 0) + 1;
    return { spots: spots.length, open: spots.length - fixedCount, fixed: fixedCount, kinds };
  }
  function countyRow(fips, spots) {
    const t = totals(spots);
    return { county: fips, name: counties[fips][0], state: counties[fips][1], spots: t.spots, open: t.open, fixed: t.fixed, kinds: t.kinds };
  }
  /* counties with enough spots to be counted against each other; a count of posts, not a measure of danger */
  function rank(q) {
    const state = q && typeof q.state === 'string' ? q.state : null;
    const by = new Map();
    for (const s of data.spots) { if (state && stateOf(s) !== state) continue; const group = by.get(s.county); if (group) group.push(s); else by.set(s.county, [s]); }
    const rows = Array.from(by.entries()).filter(e => e[1].length >= RANK_FROM).map(e => { const r = countyRow(e[0], e[1]); return { county: r.county, name: r.name, state: r.state, spots: r.spots, open: r.open, fixed: r.fixed }; });
    const tie = (a, b) => (a.county < b.county ? -1 : 1);
    return {
      posted: rows.slice().sort((a, b) => (b.spots - a.spots) || tie(a, b)).slice(0, RANK_ROWS),
      open: rows.filter(r => r.open > 0).sort((a, b) => (b.open - a.open) || tie(a, b)).slice(0, RANK_ROWS),
    };
  }
  function county(fips) {
    if (!known(fips)) return null;
    return countyRow(fips, data.spots.filter(s => s.county === fips));
  }
  function csv(fips) {
    if (!known(fips)) return null;
    const rows = data.spots.filter(s => s.county === fips).sort((a, b) => b.t - a.t).map(s => [
      s.id, day(s.t), s.kind, csvCell(s.text), s.lat, s.lon, s.county, stateOf(s), s.agree.length, isFixed(s) ? 'yes' : 'no',
      csvCell(s.photos.map(p => site + '/api/hazards/photo/' + p + '.jpg').join(' ')),
    ].join(','));
    return [CSV_HEAD].concat(rows).join('\r\n') + '\r\n';
  }

  /* the operator's view: this is the only place a key or a flag count leaves the store */
  function admin() {
    const row = (s) => Object.assign(shown(s), { key: s.who, flags: s.flags.length, fixedMarks: s.fixed.length });
    const newest = data.spots.slice().reverse();
    return {
      flagged: newest.filter(s => s.flags.length).sort((a, b) => b.flags.length - a.flags.length).map(row),
      recent: newest.slice(0, RECENT_FOR_OPERATOR).map(row),
      blocked: Object.keys(data.blocked).map(key => ({ key, name: data.blocked[key] })),
    };
  }
  function decide(m) {
    const action = m && m.action;
    if (!['remove', 'keep', 'reopen', 'block', 'unblock'].includes(action)) return { error: 'action' };
    if (action === 'block' || action === 'unblock') {
      if (!valid(m.key)) return { error: 'none' };
      if (action === 'unblock') delete data.blocked[m.key]; else data.blocked[m.key] = (data.agreed[m.key] && data.agreed[m.key].name) || '';
      store.save();
      return { ok: true };
    }
    const s = find(m.id);
    if (!s) return { error: 'none' };
    /* looked at and kept: the flags so far are cleared, later ones bring it back */
    if (action === 'keep') swap(s.id, x => Object.assign({}, x, { flags: [] }));
    /* marked fixed when it is not: the marks are cleared and it counts as open again */
    else if (action === 'reopen') swap(s.id, x => Object.assign({}, x, { fixed: [] }));
    else drop(s);
    return { ok: true };
  }
  /* the account is deleted: its spots and their photos, its marks and flags, and every note that it agreed or was blocked */
  function forget(key) {
    if (!valid(key)) return { error: 'account' };
    delete data.agreed[key]; delete data.acts[key]; delete data.blocked[key];
    const waiting = Object.keys(data.pending).filter(id => data.pending[id] && data.pending[id].who === key);
    dropFiles(waiting.filter(id => PHOTO.test(id)));
    for (const id of waiting) delete data.pending[id];
    dropFiles(data.spots.filter(s => s.who === key).flatMap(s => s.photos));
    const without = (list) => list.filter(k => k !== key);
    setSpots(data.spots.filter(s => s.who !== key).map(s => Object.assign({}, s, { agree: without(s.agree), fixed: without(s.fixed), flags: without(s.flags) })));
    return { ok: true };
  }
  function stats() {
    return { spots: data.spots.length, fixed: data.spots.filter(isFixed).length, flagged: data.spots.filter(s => s.flags.length).length, blocked: Object.keys(data.blocked).length };
  }
  return { addPhoto, photoFile, sweep, post, agree, fixed, flag, remove, mine, list, rank, county, csv, admin, decide, forget, stats, flush: store.saveNow };
}

module.exports = { init, isJpeg, stripJpeg, inUS, csvCell, KINDS };
