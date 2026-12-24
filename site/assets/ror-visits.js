/* ROR Labs — counting visits with nobody in them (2026-12-07).
   This browser keeps three small things of its own in localStorage: the last day it was counted, the month it was first
   seen, and how many days it came this month. Every time a page opens it tells the server "one visit"; the first time
   each day it also says it is a new day, whether that is its first visit this month, which day of the month this is for
   it, and that first month.
   A browser that asks not to be tracked (Global Privacy Control, Do Not Track) keeps nothing and only says "one visit":
   it is counted as a visit, never as a person.
   Once a month, a browser whose score is kept on the server also says which groups it falls in: its country, 시·도 and
   시·군·구 (or U.S. state and county code, never the ZIP code), age in years and the index values the score already sends,
   without its token. The server keeps only how many fell in each
   group (api/visit-groups.js). A browser that asks not to be tracked never does this.
   Nothing else is read or sent: no ID, cookie, account or device detail. The server only adds to day and month totals
   (api/visits.js). */
(function (root) {
  'use strict';
  var KEY = 'ror-visit';
  /* the site's own calendar: the server counts days in the same zone */
  var ZONE = 'America/New_York';
  var DAY = /^\d{4}-\d{2}-\d{2}$/, MONTH = /^\d{4}-\d{2}$/;
  /* the page's own scripts are given a moment to work out the score before the groups are read */
  var GROUP_WAIT_MS = 3000;

  function dayIn(zone, t) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  }

  function optedOut(nav) {
    return !!nav && (nav.globalPrivacyControl === true || nav.doNotTrack === '1');
  }

  /* what to send for this opening, and what to remember afterwards */
  function decide(saved, today) {
    var ok = saved && typeof saved === 'object' && !Array.isArray(saved) && DAY.test(saved.last || '') && MONTH.test(saved.since || '');
    var month = today.slice(0, 7);
    if (ok && saved.last === today) return { ping: { visit: true, day: false, month: false, fresh: false, since: saved.since }, save: saved };
    var since = ok ? saved.since : month;
    var sameMonth = ok && saved.last.slice(0, 7) === month;
    /* days counted so far this month; a value saved before days were counted is taken as one */
    var before = sameMonth ? (typeof saved.n === 'number' && saved.n >= 1 && saved.n <= 31 ? Math.floor(saved.n) : 1) : 0;
    var n = Math.min(31, before + 1);
    var save = { last: today, since: since, n: n };
    /* the month the groups were said is kept for the rest of that month only */
    if (sameMonth && MONTH.test(saved.gm || '')) save.gm = saved.gm;
    return { ping: { visit: true, day: true, month: !sameMonth, fresh: !ok, since: since, nth: n }, save: save };
  }

  /* the groups may have been said while the visit's answer was on its way: what is saved then keeps that month, so
     they are never sent twice in it */
  function keepSaid(now, save) {
    if (now && typeof now === 'object' && MONTH.test(now.gm || '') && now.gm === save.last.slice(0, 7) && save.gm !== now.gm) return Object.assign({}, save, { gm: now.gm });
    return save;
  }

  /* the app shell reaches the server at another origin (window.ROR_API_BASE); the web site is same-origin */
  function send(w, ping) {
    ping.app = !!w.ROR_API_BASE;
    return w.fetch((w.ROR_API_BASE || '') + '/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ping), keepalive: true })
      .then(function (res) { return res.ok ? res.json() : null; });
  }

  function read(w) { try { return JSON.parse(w.localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }

  /* the groups this browser falls in, from the score the page has worked out. Only when that score is already kept on
     the server (the visitor agreed to it; state.synced), so nothing leaves the device that the visitor had not agreed to
     send. No score, or not kept: nothing to say. */
  function groupOf(w) {
    var R = w.RORLabs, st = R && R._ && R._.state;
    var r = st && (st.r2 || st.r1), s1 = st && st.s1;
    if (!r || !s1 || !st.synced || typeof r.idx !== 'number' || !r.mi) return null;
    var age = Math.floor(+s1.age);
    if (!(age > 0)) return null;
    /* a U.S. answer: its state and county code, found from the ZIP code on this device (the ZIP code itself is never
       sent); any other answer goes without a place: staywith.tech takes no Korean address (2026-12-08) */
    var us = s1.us && typeof s1.us === 'object' ? s1.us : null;
    /* the SNS part of M8 stays on the device: r.shared holds the area indices without SNS steps (api/engine.js,
       2026-12-21); the overall index is the device's own, unless answers about filing, a Marketplace plan or gasoline are
       in it: then r.shared.out is the one without them (2026-12-24) */
    var mi = r.shared && r.shared.mi ? r.shared.mi : r.mi;
    var total = (r.shared && r.shared.out) || r;
    var g = { country: s1.country || 'KR', region: us ? String(us.st || '') : '', age: age, idx: total.idx, mi: mi };
    if (us && us.fips) g.district = String(us.fips);
    return g;
  }

  /* once a month. The month is written down before sending, so a page closing mid-way can lose one but never count
     one twice. Tried a moment after the page loads, and again when it is left (a score worked out or unlocked meanwhile). */
  function tellGroup(w) {
    var saved = read(w), month = dayIn(ZONE, Date.now()).slice(0, 7);
    if (!saved || saved.last.slice(0, 7) !== month || saved.gm === month) return;
    var g = groupOf(w);
    if (!g) return;
    saved.gm = month;
    try { w.localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { return; }
    send(w, { group: g }).catch(function () { /* lost for this month */ });
  }
  function laterGroups(w) {
    var go = function () { try { tellGroup(w); } catch (e) { /* the page changed under us */ } };
    if (w.document && w.document.readyState === 'complete') w.setTimeout(go, GROUP_WAIT_MS);
    else w.addEventListener('load', function () { w.setTimeout(go, GROUP_WAIT_MS); });
    w.addEventListener('pagehide', go);
    if (w.document) w.document.addEventListener('visibilitychange', function () { if (w.document.visibilityState === 'hidden') go(); });
  }

  function run(w) {
    if (optedOut(w.navigator)) { send(w, { visit: true, optout: true }).catch(function () { /* offline or blocked */ }); return; }
    var saved = read(w);
    var r = decide(saved, dayIn(ZONE, Date.now()));
    send(w, r.ping)
      /* remembered only once the server has it, so a day opened while offline is counted on the next opening;
         nothing is remembered when the server took this as a do-not-track visit */
      .then(function (d) {
        if (!d || d.optout || r.save === saved) return;
        try { w.localStorage.setItem(KEY, JSON.stringify(keepSaid(read(w), r.save))); } catch (e) { /* storage is off */ }
      })
      .catch(function () { /* offline or blocked: tried again next time */ });
    laterGroups(w);
  }

  if (typeof module === 'object' && module.exports) module.exports = { decide: decide, dayIn: dayIn, optedOut: optedOut, groupOf: groupOf, keepSaid: keepSaid };
  /* some browsers throw on merely touching localStorage when it is switched off: then only visits of that kind are lost */
  else if (root && root.fetch) { try { if (optedOut(root.navigator) || root.localStorage) run(root); } catch (e) { /* storage is off */ } }
})(typeof window !== 'undefined' ? window : null);
