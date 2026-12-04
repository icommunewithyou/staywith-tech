/* ROR Labs — offers from businesses, sent by the operator to people who agreed to marketing alerts.
   An offer may carry a filter (index range, one risk area's index range, sex, age, yearly income, states). The filter
   travels to the browser with the offer and is applied THERE, against data that never leaves the device: the server does
   not learn who matched. What the server keeps per offer is its text, its filter, and three counts — alerts sent,
   times shown, times opened — with nothing about who. Counting is limited to once a day per network per offer. */
'use strict';
const crypto = require('crypto');
const path = require('path');
const { jsonStore } = require('./store.js');
const { counter, sender } = require('./suggest.js');

const AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
const LIMITS = { company: [2, 60], title: [5, 80], body: [10, 300] };
const MAX_URL = 300, MAX_DAYS = 90, DEFAULT_DAYS = 30, MAX_KEPT = 200, MAX_STATES = 60;
const MAX_INDEX = 1000, MIN_AGE = 18, MAX_AGE = 120, MAX_INCOME = 10000000;
const DAY_MS = 86400000;
/* a filtered offer's counts are shown to the operator only from this many on: a count of one or two behind a narrow
   filter would say something about a particular person */
const MIN_COUNT = 20;
const UNSAFE = /[<>]|\p{Cc}|\p{Cf}/u;
const fail = (error, code) => ({ error, code });

function cleanText(value, [min, max]) {
  if (typeof value !== 'string') return null;
  const text = value.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return text.length >= min && text.length <= max && !UNSAFE.test(text) ? text : null;
}
function cleanUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_URL || UNSAFE.test(value)) return null;
  /* no user name or password part: "https://trusted.example@evil.example/" reads as one host and goes to another */
  try { const u = new URL(value); return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && !u.password ? u.href : null; } catch (e) { return null; }
}
/* [min, max] with both ends inside the allowed span, or undefined when the pair is not usable */
function range(pair, low, high) {
  if (!Array.isArray(pair) || pair.length !== 2 || !pair.every(n => typeof n === 'number' && isFinite(n))) return undefined;
  const [min, max] = pair;
  return min >= low && max <= high && min <= max ? [min, max] : undefined;
}
/* returns the filter with known keys only, {} for "everyone who agreed", or null when any part is malformed */
function cleanFilter(raw) {
  if (raw == null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = {};
  const ranges = { idx: [0, MAX_INDEX], areaIdx: [0, MAX_INDEX], age: [MIN_AGE, MAX_AGE], income: [0, MAX_INCOME] };
  for (const key of Object.keys(ranges)) {
    if (raw[key] == null) continue;
    const r = range(raw[key], ranges[key][0], ranges[key][1]);
    if (!r) return null;
    out[key] = r;
  }
  if (raw.area != null) { if (!AREAS.includes(raw.area)) return null; out.area = raw.area; }
  if (!!out.area !== !!out.areaIdx) return null;                                   /* an area and its range come together */
  if (raw.sex != null) { if (raw.sex !== 'm' && raw.sex !== 'f') return null; out.sex = raw.sex; }
  if (raw.states != null) {
    if (!Array.isArray(raw.states) || !raw.states.length || raw.states.length > MAX_STATES || !raw.states.every(s => typeof s === 'string' && /^[A-Z]{2}$/.test(s))) return null;
    out.states = Array.from(new Set(raw.states));
  }
  /* keep the key order stable for whoever reads the stored file */
  const ordered = {};
  for (const key of ['idx', 'area', 'areaIdx', 'sex', 'age', 'income', 'states']) if (out[key] !== undefined) ordered[key] = out[key];
  return ordered;
}

function init(dataDir, opts) {
  const now = (opts && opts.now) || Date.now;
  const store = jsonStore(path.join(dataDir, 'offers.json'), 'offers');
  const counted = counter(DAY_MS, now);
  const active = (o) => o.until > now();

  function create(b) {
    b = b || {};
    const company = cleanText(b.company, LIMITS.company), title = cleanText(b.title, LIMITS.title), body = cleanText(b.body, LIMITS.body);
    if (!company || !title || !body) return fail('text', 400);
    const url = cleanUrl(b.url);
    if (!url) return fail('url', 400);
    const filter = cleanFilter(b.filter);
    if (!filter) return fail('filter', 400);
    const days = Number.isInteger(b.days) && b.days >= 1 && b.days <= MAX_DAYS ? b.days : DEFAULT_DAYS;
    const offer = { id: crypto.randomBytes(8).toString('hex'), company, title, body, url, filter, day: new Date(now()).toISOString().slice(0, 10), until: now() + days * DAY_MS, pushSent: 0, shown: 0, click: 0 };
    store.replace([offer].concat(store.all()).slice(0, MAX_KEPT));
    return { ok: true, id: offer.id, targeted: Object.keys(filter).length > 0 };
  }
  function list() {
    return { items: store.all().filter(active).map(o => ({ id: o.id, company: o.company, title: o.title, body: o.body, url: o.url, filter: o.filter })) };
  }
  function admin() {
    return store.all().map(o => {
      const targeted = Object.keys(o.filter || {}).length > 0;
      const shownTo = (n) => (targeted && (n || 0) < MIN_COUNT ? null : n || 0);
      return Object.assign({}, o, { active: active(o), targeted, shown: shownTo(o.shown), click: shownTo(o.click) });
    });
  }
  function remove(id) {
    if (!store.all().some(o => o.id === id)) return fail('not found', 404);
    store.replace(store.all().filter(o => o.id !== id));
    return { ok: true };
  }
  function bump(id, change) { store.replace(store.all().map(o => (o.id === id ? Object.assign({}, o, change(o)) : o))); }
  function hit(id, kind, ip) {
    if (kind !== 'shown' && kind !== 'click') return fail('kind', 400);
    const offer = store.all().find(o => o.id === id);
    if (!offer) return fail('not found', 404);
    const key = sender(ip) + '|' + id + '|' + kind;
    if (active(offer) && counted.count(key) === 0) { counted.add(key); bump(id, o => ({ [kind]: (o[kind] || 0) + 1 })); }
    return { ok: true };
  }
  function notePush(id, sent) { bump(id, o => ({ pushSent: (o.pushSent || 0) + sent })); }
  return { create, list, admin, remove, hit, notePush, flush: store.flush };
}
module.exports = { init, cleanFilter, MIN_COUNT };
