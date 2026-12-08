/* StayWith: the weekly goal and the streak.
   Stored on this device only: the Mondays (YYYY-MM-DD, in the site's zone) of the weeks in which the visitor did something,
   the best run, the badges earned, this week's goal and the goals of the last few weeks. Nothing is sent anywhere.
   This part is pure: plain data in, new data out; nothing it is given is changed. */
(function (root) {
  'use strict';
  var ZONE = 'America/New_York';
  var BADGES = [4, 12, 26, 52];
  var MAX_WEEKS = 60, MAX_PAST = 8, RECENT_WEEKS = 4, DAY_MS = 86400000;
  var AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
  /* the repeatable actions; ids start with "r-"; filled in with US sources */
  var REPEATS = [
    { id: 'r-smoke-test', area: 'M5', en: 'Press the test button on every smoke alarm', org: 'U.S. Fire Administration', url: 'https://www.usfa.fema.gov/prevention/home-fires/prepare-for-fire/smoke-alarms/' },
    { id: 'r-escape-drill', area: 'M5', en: 'Walk your household through your home fire escape plan', org: 'Ready.gov', url: 'https://www.ready.gov/home-fires' },
    { id: 'r-move150', area: 'M1', en: 'Get moving: aim for 30 minutes of activity on most days this week', org: 'CDC', url: 'https://www.cdc.gov/physical-activity-basics/guidelines/adults.html' },
    { id: 'r-sleep-hours', area: 'M1', en: 'Go to bed and get up at the same time every day this week', org: 'CDC', url: 'https://www.cdc.gov/sleep/about/index.html' },
    { id: 'r-balance', area: 'M2', en: 'Do some leg-strengthening and balance exercises', org: 'CDC', url: 'https://www.cdc.gov/falls/prevention/index.html' },
    { id: 'r-phone-down', area: 'M3', en: 'Drive this week without using your phone', org: 'CDC', url: 'https://www.cdc.gov/distracted-driving/about/index.html' },
    { id: 'r-savings-check', area: 'M4', en: 'Check your savings balance', org: 'Consumer Financial Protection Bureau', url: 'https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/' },
    { id: 'r-install-updates', area: 'M6', en: 'Install any pending updates on your phone and computer', org: 'CISA', url: 'https://www.cisa.gov/secure-our-world/update-software' },
    { id: 'r-unique-password', area: 'M6', en: 'Give one more account its own strong password', org: 'CISA', url: 'https://www.cisa.gov/secure-our-world/use-strong-passwords' },
    { id: 'r-kit-expired', area: 'M7', en: 'Replace expired items in your emergency kit', org: 'Ready.gov', url: 'https://www.ready.gov/kit' },
    { id: 'r-practice-plan', area: 'M7', en: 'Practice your emergency plan with your household', org: 'Ready.gov', url: 'https://www.ready.gov/plan' },
    { id: 'r-talk-it-out', area: 'M8', en: 'Talk with someone you trust about how you are feeling', org: 'CDC', url: 'https://www.cdc.gov/mental-health/living-with/index.html' },
    { id: 'r-save-papers', area: 'M9', en: 'Save a copy of one important document in a safe place', org: 'Ready.gov', url: 'https://www.ready.gov/financial-preparedness' }
  ];
  var DAY = /^\d{4}-\d{2}-\d{2}$/;

  function finite(v) { return typeof v === 'number' && isFinite(v); }
  function isDay(v) { return typeof v === 'string' && DAY.test(v); }
  function isId(v) { return typeof v === 'string' && v.length > 0; }
  function empty() { return { weeks: [], best: 0, badges: [], goal: null, past: [] }; }

  /* ---------------- dates */
  function dayIn(zone, t) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  }
  function utcOf(day) { var p = day.split('-'); return Date.UTC(+p[0], +p[1] - 1, +p[2]); }
  function addDays(day, n) { return new Date(utcOf(day) + n * DAY_MS).toISOString().slice(0, 10); }
  /* the Monday of the week that holds t, in the zone */
  function weekOf(t, zone) {
    var day = dayIn(zone || ZONE, t);
    return addDays(day, -((new Date(utcOf(day)).getUTCDay() + 6) % 7));
  }

  /* ---------------- shape */
  function uniqSorted(list) {
    return list.filter(function (x, i) { return list.indexOf(x) === i; }).sort();
  }
  function cleanWeeks(v) { return Array.isArray(v) ? uniqSorted(v.filter(isDay)).slice(-MAX_WEEKS) : []; }
  function cleanBadges(v) {
    return Array.isArray(v) ? uniqSorted(v.filter(function (b) { return BADGES.indexOf(b) > -1; })).sort(function (a, b) { return a - b; }) : [];
  }
  function cleanPast(v) {
    if (!Array.isArray(v)) return [];
    var seen = {}, out = [];
    v.forEach(function (p) {
      if (p && typeof p === 'object' && isDay(p.wk) && isId(p.id) && !seen[p.wk]) { seen[p.wk] = true; out.push({ wk: p.wk, id: p.id }); }
    });
    return out.sort(function (a, b) { return a.wk < b.wk ? -1 : a.wk > b.wk ? 1 : 0; }).slice(-MAX_PAST);
  }
  function cleanGoal(g) {
    if (!g || typeof g !== 'object' || !isDay(g.wk) || !isId(g.id)) return null;
    return { wk: g.wk, id: g.id, doneAt: finite(g.doneAt) && g.doneAt > 0 ? g.doneAt : 0,
      skipped: Array.isArray(g.skipped) ? g.skipped.filter(isId) : [] };
  }
  /* whatever storage or a backup file holds → a streak record */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return empty();
    return { weeks: cleanWeeks(raw.weeks), best: finite(raw.best) && raw.best > 0 ? Math.floor(raw.best) : 0,
      badges: cleanBadges(raw.badges), goal: cleanGoal(raw.goal), past: cleanPast(raw.past) };
  }
  function copyOf(s) { return normalize(s); }
  function assign(s, patch) { return Object.assign({}, s, patch); }

  /* ---------------- counting */
  function filled(s, list, wk, zone) {
    if (s.goal && s.goal.wk === wk && s.goal.doneAt > 0) return true;
    return (list || []).some(function (x) { return x && x.done === true && finite(x.doneAt) && x.doneAt > 0 && weekOf(x.doneAt, zone) === wk; });
  }
  /* the run of consecutive weeks that ends at wk, or at the week before it when wk is not filled yet */
  function count(s, wk) {
    var has = {}; s.weeks.forEach(function (w) { has[w] = true; });
    var at = has[wk] ? wk : addDays(wk, -7), n = 0;
    while (has[at]) { n++; at = addDays(at, -7); }
    return n;
  }
  function settle(s, list, now, zone) {
    var cur = weekOf(now, zone), base = copyOf(s), goal = base.goal, past = base.past;
    var weeks = base.weeks.filter(function (w) { return w <= cur; });
    if (goal && goal.wk < cur) { past = cleanPast(past.concat([{ wk: goal.wk, id: goal.id }])); goal = null; }
    else if (goal && goal.wk > cur) goal = null;
    var i = weeks.indexOf(cur);
    var tmp = assign(base, { weeks: weeks, goal: goal, past: past });
    var on = filled(tmp, list, cur, zone);
    if (on && i < 0) weeks = weeks.concat([cur]);
    else if (!on && i > -1) weeks = weeks.filter(function (w) { return w !== cur; });
    weeks = weeks.slice(-MAX_WEEKS);
    var next = assign(tmp, { weeks: weeks }), run = count(next, cur);
    var fresh = BADGES.filter(function (b) { return b <= run && base.badges.indexOf(b) < 0; });
    return { s: assign(next, { best: Math.max(base.best, run), badges: cleanBadges(base.badges.concat(fresh)) }), newBadges: fresh };
  }

  /* ---------------- the goal */
  function orderedAreas(top) {
    var first = (Array.isArray(top) ? top : []).filter(function (k) { return AREAS.indexOf(k) > -1; });
    return uniq(first.concat(AREAS));
  }
  function uniq(list) { return list.filter(function (x, i) { return list.indexOf(x) === i; }); }
  function repeatsInOrder(top, repeats) {
    var list = Array.isArray(repeats) ? repeats.filter(function (r) { return r && isId(r.id); }) : [], out = [];
    orderedAreas(top).forEach(function (k) { list.forEach(function (r) { if (r.area === k) out.push(r); }); });
    list.forEach(function (r) { if (out.indexOf(r) < 0) out.push(r); });
    return out;
  }
  function lastUsed(past, id) {
    var at = '';
    past.forEach(function (p) { if (p.id === id && p.wk > at) at = p.wk; });
    return at;
  }
  function pickGoal(s, top, repeats, wk) {
    var st = normalize(s), skipped = st.goal && st.goal.wk === wk ? st.goal.skipped : [];
    var current = st.goal && st.goal.wk === wk ? st.goal.id : '';
    var pool = repeatsInOrder(top, repeats).filter(function (r) { return skipped.indexOf(r.id) < 0; });
    var since = addDays(wk, -7 * RECENT_WEEKS);
    var fresh = pool.filter(function (r) { var at = lastUsed(st.past, r.id); return !(at >= since && at < wk); });
    if (fresh.length) return fresh[0].id;
    var best = null, bestAt = '';
    pool.forEach(function (r) {
      if (r.id === current) return;
      var at = lastUsed(st.past, r.id);
      if (!best || at < bestAt) { best = r; bestAt = at; }
    });
    return best ? best.id : null;
  }
  function ensureGoal(s, top, repeats, wk) {
    var st = normalize(s);
    if (st.goal && st.goal.wk === wk) return s;
    var id = pickGoal(st, top, repeats, wk);
    return id ? assign(st, { goal: { wk: wk, id: id, doneAt: 0, skipped: [] } }) : s;
  }
  function swapGoal(s, top, repeats, wk) {
    var st = normalize(s);
    if (!st.goal || st.goal.wk !== wk) return s;
    var skipped = st.goal.skipped.concat([st.goal.id]);
    var id = pickGoal(assign(st, { goal: assign(st.goal, { skipped: skipped }) }), top, repeats, wk);
    if (!id || id === st.goal.id) return s;
    return assign(st, { goal: { wk: wk, id: id, doneAt: 0, skipped: skipped } });
  }
  function markGoal(s, done, now) {
    var st = normalize(s);
    if (!st.goal) return s;
    return assign(st, { goal: assign(st.goal, { doneAt: done ? now : 0 }) });
  }

  /* ---------------- two copies of the record (this device and a backup file) */
  function merge(a, b) {
    var x = normalize(a), y = normalize(b), goal;
    var past = cleanPast(y.past.concat(x.past));
    if (!x.goal || !y.goal) goal = x.goal || y.goal;
    else if (x.goal.wk === y.goal.wk) goal = y.goal.doneAt > 0 && !(x.goal.doneAt > 0) ? y.goal : x.goal;
    else goal = x.goal.wk > y.goal.wk ? x.goal : y.goal;
    return { weeks: cleanWeeks(x.weeks.concat(y.weeks)), best: Math.max(x.best, y.best), badges: cleanBadges(x.badges.concat(y.badges)),
      goal: goal, past: past };
  }

  var API = { ZONE: ZONE, BADGES: BADGES, REPEATS: REPEATS, weekOf: weekOf, normalize: normalize, filled: filled, count: count, settle: settle,
    pickGoal: pickGoal, ensureGoal: ensureGoal, swapGoal: swapGoal, markGoal: markGoal, merge: merge };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
})(typeof window !== 'undefined' ? window : globalThis);
