/* ROR Labs — visit counts with nobody in them (2026-12-07).
   The browser remembers two dates on its own device: the last day it was counted and the month it was first seen
   (site/assets/ror-visits.js). Once a day it says "a visit today", whether that is also its first visit this month, and
   that first month. This file only adds those to day and month totals. No ID, cookie, address or device detail is kept;
   the address is held in memory until the day ends so one address cannot fill the totals, and is never written down.
   The figures are estimates: a cleared browser, a private window or a second device counts as another person. */
'use strict';
const path = require('path');
const { mapStore } = require('./store.js');
const { sender } = require('./suggest.js');

const DAY_MS = 24 * 3600000;
/* one address is often many people (an office, a phone carrier), so the cap is for a crowd, not for one person */
const PER_ADDRESS_PER_DAY = 500;
/* addresses tracked in one day. When full, addresses not yet seen today are not counted until the next day; the list
   is never emptied early, so a flood of new addresses cannot lift the cap of the ones already full */
const MAX_ADDRESSES = 100000;
/* day totals are kept a little over a year; month totals are kept */
const KEEP_DAYS = 400;
const FIRST_MONTH = '2026-01';
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAYS_SHOWN = 30;

function dayIn(tz, t) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
}
function nextMonth(m) { const y = +m.slice(0, 4), n = +m.slice(5); return n === 12 ? (y + 1) + '-01' : y + '-' + String(n + 1).padStart(2, '0'); }
function daysInMonth(m) { return new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate(); }
const round2 = (x) => Math.round(x * 100) / 100;
const zero = () => ({ active: 0, fresh: 0, app: 0 });

function init(dataDir, opts) {
  const o = opts || {};
  const now = o.now || Date.now;
  const tz = o.tz || 'Asia/Seoul';
  const st = mapStore(path.join(dataDir, 'visits.json'), 'visits');
  const data = st.data;
  if (!data.days || typeof data.days !== 'object') data.days = {};
  if (!data.months || typeof data.months !== 'object') data.months = {};
  let capDay = '', perAddress = new Map();
  function allow(ip, today) {
    if (today !== capDay) { capDay = today; perAddress = new Map(); }
    const k = sender(ip), n = perAddress.get(k) || 0;
    if (n >= PER_ADDRESS_PER_DAY || (!n && perAddress.size >= MAX_ADDRESSES)) return false;
    perAddress.set(k, n + 1);
    return true;
  }

  function prune() {
    const oldest = dayIn(tz, now() - KEEP_DAYS * DAY_MS);
    for (const d of Object.keys(data.days)) if (d < oldest) delete data.days[d];
  }

  function note(b, ip) {
    if (!b || typeof b !== 'object' || b.day !== true) return { error: 'body', code: 400 };
    const today = dayIn(tz, now()), month = today.slice(0, 7);
    if (!allow(ip, today)) return { ok: true, counted: false };
    const isNew = b.fresh === true, app = b.app === true;
    const d = data.days[today] || (data.days[today] = zero());
    d.active++; if (isNew) d.fresh++; if (app) d.app++;
    if (b.month === true || isNew) {
      const m = data.months[month] || (data.months[month] = Object.assign(zero(), { since: {} }));
      m.active++; if (isNew) m.fresh++; if (app) m.app++;
      const since = typeof b.since === 'string' && MONTH.test(b.since) && b.since >= FIRST_MONTH && b.since <= month ? b.since : 'unknown';
      m.since[since] = (m.since[since] || 0) + 1;
    }
    prune();
    st.save();
    return { ok: true, counted: true };
  }

  /* one month: people seen, new people, the average day, and how many of the month's newcomers came back the next month */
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
    return { timezone: tz, today, months, days, capPerAddress: PER_ADDRESS_PER_DAY };
  }

  return { note, report, flush: () => st.flush() };
}

module.exports = { init, dayIn, PER_ADDRESS_PER_DAY };
