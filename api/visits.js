/* ROR Labs — visit counts with nobody in them (2026-12-07).
   The browser keeps on its own device the last day it was counted, the month it was first seen and how many days it came
   this month (site/assets/ror-visits.js). Every time a page opens it says "one visit"; the first time each day it also
   says it is a new day, whether that is also its first visit this month, which day of the month this is for it, and that
   first month. A browser that asks not to be tracked (Global Privacy Control, Do Not Track; by its own flag or the
   Sec-GPC / DNT request header) keeps nothing and only adds one visit, never a person.
   This file only adds to day and month totals. No ID, cookie, address or device detail is kept; the address is held in
   memory until the day ends so one address cannot fill the totals, and is never written down.
   A browser whose score is kept on the server also says once a month which groups it falls in (visit-groups.js): only
   the count of each combination of groups is kept (with the age in years and the index as a whole number), never the
   nine type indices. Each month's groups have a file of their own (visit-groups/YYYY-MM.json): a busy month rewrites
   only its own file, and past months are read only when the operator asks for them.
   The figures are estimates: a cleared browser, a private window or a second device counts as another person. */
'use strict';
const fs = require('fs');
const path = require('path');
const { mapStore } = require('./store.js');
const { sender } = require('./suggest.js');
const GROUPS = require('./visit-groups.js');

const DAY_MS = 24 * 3600000;
/* one address is often many people (an office, a phone carrier), so the caps are for a crowd, not for one person */
const PER_ADDRESS_PER_DAY = 500;
const VISITS_PER_ADDRESS_PER_DAY = 3000;
/* addresses tracked in one day. When full, addresses not yet seen today are not counted until the next day; the list
   is never emptied early, so a flood of new addresses cannot lift the cap of the ones already full */
const MAX_ADDRESSES = 100000;
/* day totals are kept a little over a year; month totals are kept */
const KEEP_DAYS = 400;
const FIRST_MONTH = '2026-01';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAYS_SHOWN = 30;
/* how many came on how many days of a month, in these groups */
const SPREAD = [[1, 1], [2, 3], [4, 7], [8, 14], [15, 31]];
/* combinations of groups kept in one month; past that, a group is not counted (the month says how many were not) */
const MAX_GROUP_KINDS = 200000;
/* the operator's range parameters, and every parameter that is not a dimension */
const RANGES = [['age', 'ageFrom', 'ageTo'], ['s', 'scoreFrom', 'scoreTo']];
const QUERY_WORDS = new Set(['source', 'month', 'year', 'from', 'to', 'ageFrom', 'ageTo', 'scoreFrom', 'scoreTo']);
/* where each month's groups are kept, next to visits.json */
const GROUP_DIR = 'visit-groups';
const GROUP_FILE = /^(\d{4}-(?:0[1-9]|1[0-2]))\.json$/;
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function dayIn(tz, t) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}
function nextMonth(m) { const y = +m.slice(0, 4), n = +m.slice(5); return n === 12 ? (y + 1) + '-01' : y + '-' + String(n + 1).padStart(2, '0'); }
function daysInMonth(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate(); }
const round2 = (x) => Math.round(x * 100) / 100;
const newDay = () => ({ active: 0, fresh: 0, app: 0, visits: 0, optout: 0 });
const newMonth = () => ({ active: 0, fresh: 0, app: 0, since: {}, visits: 0, optout: 0, visitDays: 0, nth: {} });
const dayOfMonth = (n) => Number.isInteger(n) && n >= 1 && n <= 31;

/* totals saved before days and visits were counted (the first day, 2026-12-07): every counted day had at least one
   visit, and everyone counted in a month had at least one day in it */
function carryOver(data) {
  for (const d of Object.values(data.days)) if (typeof d.visits !== 'number') { d.visits = d.active || 0; d.optout = 0; }
  for (const [k, m] of Object.entries(data.months)) {
    if (typeof m.visits === 'number') continue;
    m.visitDays = Object.keys(data.days).filter(d => d.startsWith(k)).reduce((s, d) => s + (data.days[d].active || 0), 0);
    m.visits = m.visitDays; m.optout = 0; m.nth = { 1: m.active || 0 };
  }
}

function init(dataDir, opts) {
  const o = opts || {};
  const now = o.now || Date.now;
  const tz = o.tz || 'Asia/Seoul';
  const st = mapStore(path.join(dataDir, 'visits.json'), 'visits');
  const data = st.data;
  if (!data.days || typeof data.days !== 'object') data.days = {};
  if (!data.months || typeof data.months !== 'object') data.months = {};
  carryOver(data);
  /* the engine's bands and weights (server.js); without them group pings are refused */
  /* o.places: { country: { regions, districts } } (visit-groups.js koreaPlaces, usPlaces) */
  function placesOf(places) {
    const regions = {}, districts = {};
    Object.keys(places || {}).forEach(c => { regions[c] = places[c].regions; districts[c] = places[c].districts; });
    return { regions, districts };
  }
  const G = typeof o.gradeOf === 'function' && typeof o.weightsOf === 'function' ? GROUPS.make(Object.assign({ gradeOf: o.gradeOf, weightsOf: o.weightsOf }, placesOf(o.places))) : null;
  const scores = typeof o.scores === 'function' ? o.scores : () => [];

  /* one store per month, opened when first written or asked for. A file exists only once a group was counted in it. */
  const groupDir = path.join(dataDir, GROUP_DIR);
  const groupStores = new Map();
  function groupStore(month, create) {
    if (groupStores.has(month)) return groupStores.get(month);
    const file = path.join(groupDir, month + '.json');
    if (!create && !fs.existsSync(file)) return null;
    if (create) fs.mkdirSync(groupDir, { recursive: true });
    const s = mapStore(file, 'visit groups ' + month), d = s.data;
    if (!d.groups || typeof d.groups !== 'object' || Array.isArray(d.groups)) d.groups = {};
    if (typeof d.kinds !== 'number') d.kinds = Object.keys(d.groups).length;
    if (typeof d.over !== 'number') d.over = 0;
    groupStores.set(month, s);
    return s;
  }
  function groupMonths() {
    let names = [];
    try { names = fs.readdirSync(groupDir); } catch (e) { if (e.code !== 'ENOENT') console.log('visit groups: could not list (' + e.message + ')'); }
    const months = new Set(names.map(f => (GROUP_FILE.exec(f) || [])[1]).filter(Boolean));
    for (const [k, s] of groupStores) if (s.data.kinds > 0) months.add(k);
    return Array.from(months).sort();
  }
  /* groups kept inside the visit totals before they had files of their own (the first day, 2026-12-07): added to the
     month's file, which is written at once, and only then taken out of the totals, which are written at once too */
  function moveGroupsOut() {
    for (const [k, m] of Object.entries(data.months)) {
      if (!m.groups || typeof m.groups !== 'object') continue;
      const s = groupStore(k, true), d = s.data;
      for (const key of Object.keys(m.groups)) {
        if (typeof m.groups[key] !== 'number') continue;
        if (!own(d.groups, key)) d.kinds++;
        d.groups[key] = (d.groups[key] || 0) + m.groups[key];
      }
      d.over += m.groupsOver || 0;
      s.saveNow();
      if (!fs.existsSync(path.join(groupDir, k + '.json'))) { console.log('visit groups: could not move ' + k + ' out; left in the totals'); continue; }
      delete m.groups; delete m.groupKinds; delete m.groupsOver;
      st.saveNow();
    }
  }
  moveGroupsOut();

  let capDay = '', perAddress = new Map();
  /* kind 'day' (a person's day), 'group' (a person's groups) or 'visit' (one opening), each with its own daily cap per address */
  function allow(ip, today, kind) {
    if (today !== capDay) { capDay = today; perAddress = new Map(); }
    const k = sender(ip), seen = perAddress.get(k);
    if (!seen && perAddress.size >= MAX_ADDRESSES) return false;
    const c = seen || { day: 0, visit: 0, group: 0 };
    if (c[kind] >= (kind === 'visit' ? VISITS_PER_ADDRESS_PER_DAY : PER_ADDRESS_PER_DAY)) return false;
    c[kind]++; perAddress.set(k, c);
    return true;
  }

  function prune() {
    const oldest = dayIn(tz, now() - KEEP_DAYS * DAY_MS);
    for (const d of Object.keys(data.days)) if (d < oldest) delete data.days[d];
  }

  /* signals: what the request itself says, { optout: true } when it carried Sec-GPC: 1 or DNT: 1 */
  function note(b, ip, signals) {
    /* a page from before visits were counted sends { day: true, ... } without "visit" */
    if (!b || typeof b !== 'object' || (b.visit !== true && b.day !== true && b.group === undefined)) return { error: 'body', code: 400 };
    const optout = b.optout === true || !!(signals && signals.optout);
    if (b.group !== undefined) return noteGroup(b.group, ip, optout);
    const today = dayIn(tz, now()), month = today.slice(0, 7);
    if (!allow(ip, today, 'visit')) return { ok: true, counted: false };
    const d = data.days[today] || (data.days[today] = newDay());
    const m = data.months[month] || (data.months[month] = newMonth());
    if (optout) {
      d.optout++; m.optout++;
      prune(); st.save();
      return { ok: true, counted: true, optout: true };
    }
    d.visits++; m.visits++;
    let counted = true;
    if (b.day === true) {
      counted = allow(ip, today, 'day');
      if (counted) countDay(b, d, m, month);
    }
    prune(); st.save();
    return { ok: true, counted };
  }

  /* a person's groups for this month: one more in that combination. Not a visit of its own. */
  function noteGroup(raw, ip, optout) {
    if (optout) return { ok: true, counted: false, optout: true };
    const g = G && G.group(raw);
    if (!g) return { error: 'group', code: 400 };
    const today = dayIn(tz, now()), month = today.slice(0, 7);
    if (!allow(ip, today, 'group')) return { ok: true, counted: false };
    let s;
    try { s = groupStore(month, true); } catch (e) { console.log('visit groups: could not open ' + month + ' (' + e.message + ')'); return { ok: true, counted: false }; }
    const d = s.data, key = G.keyOf(g);
    if (!own(d.groups, key)) {
      if (d.kinds >= MAX_GROUP_KINDS) { d.over++; s.save(); return { ok: true, counted: false }; }
      d.kinds++;
    }
    d.groups[key] = (d.groups[key] || 0) + 1;
    s.save();
    return { ok: true, counted: true };
  }

  /* how many fell in the groups asked for: q = { source: 'visitors' | 'scores', from, to (months, both included; for
     visitors, the latest month with groups when left out; for saved scores, every score when left out), filter:
     { dim: value }, ranges: { age: [from, to], s: [from, to] } }.
     Visitors over several months are the months added together: someone who came in three of them counts three times.
     A saved score belongs to the month it was last saved. */
  function groups(q) {
    const o2 = q || {};
    if (!G) throw new Error('groups: no engine');
    const months = groupMonths();
    let from = o2.from || null, to = o2.to || null;
    for (const m of [from, to]) if (m !== null && !MONTH.test(m)) throw new Error('month: ' + m);
    if ((from === null) !== (to === null)) { from = from || to; to = from; }
    if (from !== null && from > to) throw new Error('period: the start is after the end');
    let rows, over = 0;
    if (o2.source === 'visitors') {
      if (from === null) { from = to = months[months.length - 1] || dayIn(tz, now()).slice(0, 7); }
      const sum = new Map();
      for (const k of months) {
        if (k < from || k > to) continue;
        const s = groupStore(k, false);
        if (!s) continue;
        const gs = s.data.groups;
        for (const key of Object.keys(gs)) sum.set(key, (sum.get(key) || 0) + gs[key]);
        over += s.data.over;
      }
      rows = Array.from(sum, ([key, n]) => ({ g: G.fromKey(key), n }));
    } else if (o2.source === 'scores') {
      /* a saved score holds only the 10-year age band, so an age cannot be asked of it */
      if (o2.ranges && o2.ranges.age) throw new Error('age: saved scores hold only the age band');
      rows = [];
      for (const rec of scores()) {
        const m = typeof rec.updated_at === 'string' ? rec.updated_at.slice(0, 7) : '';
        if (from !== null && !(m >= from && m <= to)) continue;
        const g = G.fromScore(rec); if (g) rows.push({ g, n: 1 });
      }
    } else throw new Error('source');
    return GROUPS.hideSmall(Object.assign({ source: o2.source, from, to, months, notCounted: over }, G.count(rows, o2.filter, o2.ranges)), o2.filter);
  }

  /* the operator page's question as URL parameters: source; the period as month=YYYY-MM, year=YYYY or from/to months;
     a value per dimension; ageFrom/ageTo and scoreFrom/scoreTo (one end alone asks for that number exactly) */
  function query(params) {
    const filter = {}, ranges = {};
    const num = (k) => { const v = params.get(k); if (v === null || v === '') return null; if (!/^\d{1,6}$/.test(v)) throw new Error('number: ' + k); return +v; };
    for (const [k, v] of params) if (!QUERY_WORDS.has(k) && v !== '') filter[k] = v;
    for (const [dim, from, to] of RANGES) {
      const a = num(from), b = num(to);
      if (a !== null || b !== null) ranges[dim] = [a !== null ? a : b, b !== null ? b : a];
    }
    const year = params.get('year') || '', month = params.get('month') || '';
    let from = params.get('from') || null, to = params.get('to') || null;
    if (month) from = to = month;
    else if (year) { if (!/^\d{4}$/.test(year)) throw new Error('year'); from = year + '-01'; to = year + '-12'; }
    return { source: params.get('source') || 'visitors', from, to, filter, ranges };
  }

  function countDay(b, d, m, month) {
    const isNew = b.fresh === true, app = b.app === true;
    d.active++; if (isNew) d.fresh++; if (app) d.app++;
    m.visitDays++;
    const nth = dayOfMonth(b.nth) ? b.nth : (b.month === true || isNew ? 1 : 0);
    if (nth) m.nth[nth] = (m.nth[nth] || 0) + 1;
    if (b.month === true || isNew) {
      m.active++; if (isNew) m.fresh++; if (app) m.app++;
      const since = typeof b.since === 'string' && MONTH.test(b.since) && b.since >= FIRST_MONTH && b.since <= month ? b.since : 'unknown';
      m.since[since] = (m.since[since] || 0) + 1;
    }
  }

  /* how many came on 1 day, 2–3 days, …: from "how many reached their n-th day" */
  function spread(m) {
    const atLeast = (n) => m.nth[n] || 0;
    return SPREAD.map(([from, to]) => ({ from, to, n: Math.max(0, atLeast(from) - atLeast(to + 1)) }));
  }

  /* one month: people seen, new people, days and visits per person, the average day, and how many of the month's
     newcomers came back the next month */
  function monthReport(k, today, first) {
    const m = data.months[k], current = today.slice(0, 7);
    const days = Object.keys(data.days).filter(d => d.startsWith(k)).sort();
    const dayTotal = days.reduce((s, d) => s + data.days[d].active, 0);
    /* the first month counted starts on its first day with visits; every later month on the 1st */
    const start = k === first && days.length ? +days[0].slice(8) : 1;
    const end = k === current ? +today.slice(8) : daysInMonth(k);
    const avgDaily = days.length ? round2(dayTotal / Math.max(1, end - start + 1)) : null;
    const cohort = m.since[k] || 0;
    const later = data.months[nextMonth(k)];
    /* a past month's newcomers seen again in the month after it (so far, while that month is still running) */
    const returnedNextMonth = k < current ? (later ? later.since[k] || 0 : 0) : null;
    return {
      month: k, active: m.active, fresh: m.fresh, app: m.app, avgDaily,
      stickiness: avgDaily !== null && m.active ? round2(avgDaily / m.active) : null,
      visits: m.visits, optout: m.optout, visitDays: m.visitDays,
      daysPerVisitor: m.active ? round2(m.visitDays / m.active) : null,
      visitsPerVisitor: m.active ? round2(m.visits / m.active) : null,
      daysSpread: spread(m), nth: Object.assign({}, m.nth),
      cohort, returnedNextMonth,
      retention: returnedNextMonth !== null && cohort ? round2(returnedNextMonth / cohort) : null,
      complete: k < current, since: Object.assign({}, m.since),
    };
  }

  function report() {
    const today = dayIn(tz, now());
    const keys = Object.keys(data.months).sort();
    const months = keys.map(k => monthReport(k, today, keys[0]));
    const days = Object.keys(data.days).sort().reverse().slice(0, DAYS_SHOWN).map(d => Object.assign({ day: d }, data.days[d]));
    return { timezone: tz, today, months, days, capPerAddress: PER_ADDRESS_PER_DAY, visitCapPerAddress: VISITS_PER_ADDRESS_PER_DAY };
  }

  return { note, report, groups, query, flush: () => { st.flush(); for (const s of groupStores.values()) s.flush(); } };
}

module.exports = { init, dayIn, PER_ADDRESS_PER_DAY, VISITS_PER_ADDRESS_PER_DAY };
