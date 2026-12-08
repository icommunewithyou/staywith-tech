/* StayWith: the weekly goal and the streak.
   Stored on this device only: the Mondays (YYYY-MM-DD, in the site's zone) of the weeks in which the visitor did something,
   the best run, the badges earned, this week's goal, the goals of the last few weeks, and how many done items were deleted
   from the list this week (so deleting one does not empty the week). Nothing is sent anywhere.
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
  function empty() { return { weeks: [], best: 0, badges: [], goal: null, past: [], kept: null }; }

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
  /* this week's fills that are no longer on the list: done items deleted this week, or a fill a restore replaced */
  function cleanKept(k) {
    if (!k || typeof k !== 'object' || !isDay(k.wk) || !finite(k.n) || k.n < 1) return null;
    return { wk: k.wk, n: Math.floor(k.n) };
  }
  /* whatever storage or a backup file holds → a streak record */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object') return empty();
    return { weeks: cleanWeeks(raw.weeks), best: finite(raw.best) && raw.best > 0 ? Math.floor(raw.best) : 0,
      badges: cleanBadges(raw.badges), goal: cleanGoal(raw.goal), past: cleanPast(raw.past), kept: cleanKept(raw.kept) };
  }
  function copyOf(s) { return normalize(s); }
  function assign(s, patch) { return Object.assign({}, s, patch); }

  /* ---------------- counting */
  function doneIn(x, wk, zone) { return !!x && x.done === true && finite(x.doneAt) && x.doneAt > 0 && weekOf(x.doneAt, zone) === wk; }
  function filled(s, list, wk, zone) {
    if (s.goal && s.goal.wk === wk && s.goal.doneAt > 0) return true;
    if (s.kept && s.kept.wk === wk && s.kept.n > 0) return true;
    return (list || []).some(function (x) { return doneIn(x, wk, zone); });
  }
  /* items about to leave the list: those done this week are counted in kept, so the week they filled stays filled */
  function keepDone(s, removed, now, zone) {
    var st = normalize(s), wk = weekOf(now, zone);
    var n = (Array.isArray(removed) ? removed : []).filter(function (x) { return doneIn(x, wk, zone); }).length;
    if (!n) return st;
    return assign(st, { kept: { wk: wk, n: (st.kept && st.kept.wk === wk ? st.kept.n : 0) + n } });
  }
  /* the run of consecutive weeks that ends at wk, or at the week before it when wk is not filled yet */
  function count(s, wk) {
    var has = {}; s.weeks.forEach(function (w) { has[w] = true; });
    var at = has[wk] ? wk : addDays(wk, -7), n = 0;
    while (has[at]) { n++; at = addDays(at, -7); }
    return n;
  }
  /* opts.keep (a restore or a device link): this week may be added but never taken away; a week it keeps is counted in kept */
  function settle(s, list, now, zone, opts) {
    var cur = weekOf(now, zone), base = copyOf(s), goal = base.goal, past = base.past, keep = !!(opts && opts.keep);
    var kept = base.kept && base.kept.wk === cur ? base.kept : null;
    var weeks = base.weeks.filter(function (w) { return w <= cur; });
    if (goal && goal.wk < cur) { past = cleanPast(past.concat([{ wk: goal.wk, id: goal.id }])); goal = null; }
    else if (goal && goal.wk > cur) goal = null;
    var i = weeks.indexOf(cur);
    var tmp = assign(base, { weeks: weeks, goal: goal, past: past, kept: kept });
    var on = filled(tmp, list, cur, zone);
    if (on && i < 0) weeks = weeks.concat([cur]);
    else if (!on && i > -1 && keep) kept = { wk: cur, n: 1 };
    else if (!on && i > -1) weeks = weeks.filter(function (w) { return w !== cur; });
    weeks = weeks.slice(-MAX_WEEKS);
    var next = assign(tmp, { weeks: weeks, kept: kept }), run = count(next, cur);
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
  function offered(repeats, id) { return Array.isArray(repeats) && repeats.some(function (r) { return r && r.id === id; }); }
  /* a goal of this week stays; an open one whose id is no longer offered is picked again (a done one stays: its week is filled) */
  function ensureGoal(s, top, repeats, wk) {
    var st = normalize(s), mine = st.goal && st.goal.wk === wk ? st.goal : null;
    if (mine && (mine.doneAt > 0 || offered(repeats, mine.id))) return s;
    var id = pickGoal(st, top, repeats, wk);
    return id ? assign(st, { goal: { wk: wk, id: id, doneAt: 0, skipped: mine ? mine.skipped : [] } }) : s;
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
  function mergeKept(a, b) {
    if (!a || !b) return a || b;
    if (a.wk !== b.wk) return a.wk > b.wk ? a : b;
    return a.n >= b.n ? a : b;
  }
  function merge(a, b) {
    var x = normalize(a), y = normalize(b), goal;
    var past = cleanPast(y.past.concat(x.past));
    if (!x.goal || !y.goal) goal = x.goal || y.goal;
    else if (x.goal.wk === y.goal.wk) goal = y.goal.doneAt > 0 && !(x.goal.doneAt > 0) ? y.goal : x.goal;
    else goal = x.goal.wk > y.goal.wk ? x.goal : y.goal;
    return { weeks: cleanWeeks(x.weeks.concat(y.weeks)), best: Math.max(x.best, y.best), badges: cleanBadges(x.badges.concat(y.badges)),
      goal: goal, past: past, kept: mergeKept(x.kept, y.kept) };
  }

  var API = { ZONE: ZONE, BADGES: BADGES, REPEATS: REPEATS, weekOf: weekOf, normalize: normalize, filled: filled, keepDone: keepDone, count: count, settle: settle,
    pickGoal: pickGoal, ensureGoal: ensureGoal, swapGoal: swapGoal, markGoal: markGoal, merge: merge };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }

  /* ================= page part =================
     Runs after ror-onboard.js and ror-keep.js, and before ror-actions.js and ror-week.js. Keeps the record in localStorage['ror-streak'];
     the only way it leaves this device is inside backupData() (the backup file and the encrypted locked copy).
     This site is English only: the words below have no Korean copy. */
  var doc = root.document, R = root.RORLabs;
  if (!doc || !R || !R._) { root.RORStreak = API; return; }
  var I = R._, KEY = 'ror-streak';
  var WORDS = {
    run: function (n) { return n + '-week streak'; }, best: function (n) { return 'Longest: ' + n + (n === 1 ? ' week' : ' weeks'); },
    badge: function (b) { return b + '-week badge'; }, earned: function (b) { return b + ' weeks in a row! You earned the ' + b + '-week badge.'; },
    gone: 'You did this week’s goal'
  };

  function stored() { return normalize(I.ls(KEY)); }
  function list() { return (I.state && Array.isArray(I.state.list)) ? I.state.list : []; }
  function wkNow() { return weekOf(Date.now()); }
  /* writes only when the record really changed. A quiet save (a page load rolling the week over, a goal picked for the
     summary) does not wake the locked copy; the next change the visitor makes sends it all. */
  function save(s, quiet) {
    var next = normalize(s);
    if (JSON.stringify(next) === JSON.stringify(stored())) return;
    I.ls(KEY, next);
    if (!quiet && root.RORKeep && typeof root.RORKeep.changed === 'function') root.RORKeep.changed();
  }
  /* settle against the list, save, and cheer each badge reached for the first time.
     o.keep: a restore (this week is never taken away); o.quiet: no change by the visitor */
  function settleSave(s, items, o) {
    o = o || {};
    var r = settle(s, items || list(), Date.now(), undefined, { keep: !!o.keep });
    save(r.s, !!o.quiet);
    r.newBadges.forEach(function (b) { if (I.toast) I.toast(WORDS.earned(b)); });
    return r.s;
  }
  function repeatOf(id) { return REPEATS.filter(function (r) { return r.id === id; })[0] || null; }
  /* a goal done this week whose action is no longer offered: the card still shows, with no source, and "Not yet" picks again */
  function standIn(id) { return { id: id, area: '', ko: WORDS.gone, en: WORDS.gone, org: '', url: '' }; }

  function get() { return stored(); }
  /* a restore or a device link: the records are joined, and this week is never taken away */
  function adopt(raw) {
    if (raw === undefined || raw === null) return;
    settleSave(merge(stored(), normalize(raw)), null, { keep: true });
  }
  /* opts.removed: items deleted from the list (one done this week keeps the week filled);
     opts.keep: the list came from a restore; opts.quiet: the list was only read on page load */
  function onListChange(items, opts) {
    var o = opts || {}, s = o.removed ? keepDone(stored(), o.removed, Date.now()) : stored();
    settleSave(s, items, o);
  }
  /* this week's goal: settle first (last week's goal goes into past), then pick one if there is none yet */
  function goal(top) {
    var wk = wkNow(), s = settleSave(stored(), null, { quiet: true });
    s = ensureGoal(s, top, REPEATS, wk);
    save(s, true);
    var g = s.goal && s.goal.wk === wk ? s.goal : null, rep = g ? repeatOf(g.id) || (g.doneAt > 0 ? standIn(g.id) : null) : null;
    if (!rep) return null;
    return { repeat: rep, done: g.doneAt > 0, filled: filled(s, list(), wk), count: count(s, wk) };
  }
  function setGoal(done) {
    var s = settleSave(stored());
    if (s.goal && s.goal.wk === wkNow()) settleSave(markGoal(s, done, Date.now()));
  }
  /* with nothing left to swap to, swapGoal returns the record unchanged: the goal stays as it is */
  function swap(top) { settleSave(swapGoal(settleSave(stored()), top, REPEATS, wkNow())); }
  /* the line in the list window; the argument (Korean or not) is taken for the shared call in ror-actions.js and not used here */
  function line() {
    var s = settle(stored(), list(), Date.now()).s;
    return [WORDS.run(count(s, wkNow())), WORDS.best(s.best)].concat(s.badges.length ? [s.badges.map(WORDS.badge).join(', ')] : []).join(' · ');
  }

  root.RORStreak = Object.assign({}, API, { get: get, adopt: adopt, onListChange: onListChange, goal: goal,
    markGoal: setGoal, swapGoal: swap, line: line });
  settleSave(stored(), null, { quiet: true });
})(typeof window !== 'undefined' ? window : globalThis);
