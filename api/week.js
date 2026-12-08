'use strict';
/* The weekly summary's memory (2026-12-08): per push subscription id, the warnings sent in the last 14 days
   (at most 40) and the ISO week the weekly push last went out. Nothing here holds a place's coordinates:
   an entry is {at, k, a, fam, t} (warning name, place name, family or not, the title as sent). */
const path = require('path');
const { mapStore } = require('./store.js');

const DAY_MS = 86400000, KEEP_MS = 14 * DAY_MS, KEEP_MAX = 40, RECENT_DAYS = 7;
const FIRST_HOUR = 8, LAST_HOUR = 21;
const WEEKDAYS = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

const formatters = new Map();
function localParts(ms, tz) {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short', hour: 'numeric', hourCycle: 'h23' });
    formatters.set(tz, f);
  }
  const p = {};
  for (const x of f.formatToParts(new Date(ms))) p[x.type] = x.value;
  return { y: +p.year, m: +p.month, d: +p.day, wd: WEEKDAYS[p.weekday], h: +p.hour % 24 };
}

/* ISO week of a calendar date: the week belongs to the year of its Thursday */
function isoOf(utcDay) {
  const dayNo = new Date(utcDay).getUTCDay() || 7;
  const thursday = new Date(utcDay + (4 - dayNo) * DAY_MS);
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday - Date.UTC(year, 0, 1)) / DAY_MS + 1) / 7);
  return year + '-W' + String(week).padStart(2, '0');
}
function isoWeek(ms, tz) { const p = localParts(ms, tz); return isoOf(Date.UTC(p.y, p.m - 1, p.d)); }
/* a calendar step back, not 168 hours, so a clock change cannot slide a day into the wrong week */
function lastIsoWeek(ms, tz) { const p = localParts(ms, tz); return isoOf(Date.UTC(p.y, p.m - 1, p.d) - 7 * DAY_MS); }

function message(item, lang) {
  const ko = lang === 'ko', parts = [];
  if (item.n > 0) parts.push(ko ? '우리 동네 특보 ' + item.n + '건' : item.n + (item.n === 1 ? ' warning near you' : ' warnings near you'));
  if (item.f > 0) parts.push(ko ? '가족 특보 ' + item.f + '건' : item.f + (item.f === 1 ? ' family warning' : ' family warnings'));
  if (item.changed) parts.push(ko ? '계산 기준이 새로워졌어요' : 'The risk calculation was updated');
  return { t: ko ? '지난주 요약' : 'Last week', b: parts.join(' · '), u: ko ? '/ko/#week' : '/#week', tag: 'week', topic: 'week' };
}

function init(dataDir, opts) {
  opts = opts || {};
  const clock = opts.now || Date.now, tz = opts.tz || 'UTC', versions = opts.versions || {};
  const file = mapStore(path.join(dataDir, 'week.json'), 'week'), data = file.data;
  if (!data.subs || typeof data.subs !== 'object' || Array.isArray(data.subs)) data.subs = {};
  const subs = data.subs;
  const slot = (id) => subs[id] || (subs[id] = { list: [], sentWk: null });

  /* a changed engine or model version is remembered with the time it was first seen */
  const same = (a, b) => a.engine === b.engine && a.model === b.model;
  const saved = data.ver && typeof data.ver === 'object' ? data.ver : null;
  if (!saved) { data.ver = { engine: versions.engine, model: versions.model }; file.save(); }
  else if (!same(saved, versions)) { data.ver = { engine: versions.engine, model: versions.model, changedAt: clock() }; file.save(); }
  const changedAt = () => (data.ver && data.ver.changedAt) || null;

  function record(id, e) {
    const now = clock(), s = slot(id);
    s.list = s.list.filter(x => now - x.at < KEEP_MS).concat({ at: now, k: e.k, a: e.a, fam: !!e.fam, t: e.t }).slice(-KEEP_MAX);
    file.save();
  }
  function recent(id, days) {
    const s = subs[id], since = clock() - (days || RECENT_DAYS) * DAY_MS;
    return s ? s.list.filter(x => x.at >= since).reverse().map(x => ({ ...x })) : [];
  }
  function drop(id) { if (subs[id]) { delete subs[id]; file.save(); } }
  function prune(liveIds) {
    let changed = false;
    for (const id of Object.keys(subs)) if (!liveIds.has(id)) { delete subs[id]; changed = true; }
    if (changed) file.save();
  }
  function due(ms) { const h = localParts(ms, tz).h; return h >= FIRST_HOUR && h < LAST_HOUR; }

  function plan(list) {
    const now = clock(), cur = isoWeek(now, tz), last = lastIsoWeek(now, tz);
    const changed = changedAt() !== null && isoWeek(changedAt(), tz) === last;
    const out = [];
    for (const sub of list) {
      if (!sub.topics || !sub.topics.week) continue;
      const s = subs[sub.id];
      if (s && s.sentWk === cur) continue;
      let n = 0, f = 0;
      if (s) for (const x of s.list) if (isoWeek(x.at, tz) === last) { if (x.fam) f++; else n++; }
      if (n + f > 0 || changed) out.push({ id: sub.id, lang: sub.lang, n, f, changed });
    }
    return out;
  }
  function markSent(id) { slot(id).sentWk = isoWeek(clock(), tz); file.saveNow(); }

  return { record, recent, drop, prune, due, plan, markSent, isoWeek, message, flush: () => file.flush(), get changedAt() { return changedAt(); } };
}

module.exports = { init, isoWeek, message };
