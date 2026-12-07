/* ROR Labs — visit counts with nobody in them (2026-12-07).
   The browser keeps on its own device the last day it was counted, the month it was first seen and how many days it came
   this month (site/assets/ror-visits.js). Every time a page opens it says "one visit"; the first time each day it also
   says it is a new day, whether that is also its first visit this month, which day of the month this is for it, and that
   first month. A browser that asks not to be tracked (Global Privacy Control, Do Not Track; by its own flag or the
   Sec-GPC / DNT request header) keeps nothing and only adds one visit, never a person.
   This file only adds to day and month totals. No ID, cookie, address or device detail is kept; the address is held in
   memory until the day ends so one address cannot fill the totals, and is never written down.
   The figures are estimates: a cleared browser, a private window or a second device counts as another person. */
'use strict';
const path = require('path');
const { mapStore } = require('./store.js');
const { sender } = require('./suggest.js');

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

  let capDay = '', perAddress = new Map();
  /* kind 'day' (a person's day) or 'visit' (one opening), each with its own daily cap per address */
  function allow(ip, today, kind) {
    if (today !== capDay) { capDay = today; perAddress = new Map(); }
    const k = sender(ip), seen = perAddress.get(k);
    if (!seen && perAddress.size >= MAX_ADDRESSES) return false;
    const c = seen || { day: 0, visit: 0 };
    if (c[kind] >= (kind === 'day' ? PER_ADDRESS_PER_DAY : VISITS_PER_ADDRESS_PER_DAY)) return false;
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
    if (!b || typeof b !== 'object' || (b.visit !== true && b.day !== true)) return { error: 'body', code: 400 };
    const today = dayIn(tz, now()), month = today.slice(0, 7);
    if (!allow(ip, today, 'visit')) return { ok: true, counted: false };
    const d = data.days[today] || (data.days[today] = newDay());
    const m = data.months[month] || (data.months[month] = newMonth());
    const optout = b.optout === true || !!(signals && signals.optout);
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

  return { note, report, flush: () => st.flush() };
}

module.exports = { init, dayIn, PER_ADDRESS_PER_DAY, VISITS_PER_ADDRESS_PER_DAY };
