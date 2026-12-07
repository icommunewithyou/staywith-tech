/* ROR Labs — counting visits with nobody in them (2026-12-07).
   This browser keeps three small things of its own in localStorage: the last day it was counted, the month it was first
   seen, and how many days it came this month. Every time a page opens it tells the server "one visit"; the first time
   each day it also says it is a new day, whether that is its first visit this month, which day of the month this is for
   it, and that first month.
   A browser that asks not to be tracked (Global Privacy Control, Do Not Track) keeps nothing and only says "one visit":
   it is counted as a visit, never as a person.
   Nothing else is read or sent: no ID, cookie, account or device detail. The server only adds to day and month totals
   (api/visits.js). */
(function (root) {
  'use strict';
  var KEY = 'ror-visit';
  /* the site's own calendar: the server counts days in the same zone */
  var ZONE = 'America/New_York';
  var DAY = /^\d{4}-\d{2}-\d{2}$/, MONTH = /^\d{4}-\d{2}$/;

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
    return {
      ping: { visit: true, day: true, month: !sameMonth, fresh: !ok, since: since, nth: n },
      save: { last: today, since: since, n: n },
    };
  }

  /* the app shell reaches the server at another origin (window.ROR_API_BASE); the web site is same-origin */
  function send(w, ping) {
    ping.app = !!w.ROR_API_BASE;
    return w.fetch((w.ROR_API_BASE || '') + '/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ping), keepalive: true })
      .then(function (res) { return res.ok ? res.json() : null; });
  }

  function run(w) {
    if (optedOut(w.navigator)) { send(w, { visit: true, optout: true }).catch(function () { /* offline or blocked */ }); return; }
    var saved = null;
    try { saved = JSON.parse(w.localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
    var r = decide(saved, dayIn(ZONE, Date.now()));
    send(w, r.ping)
      /* remembered only once the server has it, so a day opened while offline is counted on the next opening;
         nothing is remembered when the server took this as a do-not-track visit */
      .then(function (d) { if (d && !d.optout && r.save !== saved) { try { w.localStorage.setItem(KEY, JSON.stringify(r.save)); } catch (e) { /* storage is off */ } } })
      .catch(function () { /* offline or blocked: tried again next time */ });
  }

  if (typeof module === 'object' && module.exports) module.exports = { decide: decide, dayIn: dayIn, optedOut: optedOut };
  /* some browsers throw on merely touching localStorage when it is switched off: then only visits of that kind are lost */
  else if (root && root.fetch) { try { if (optedOut(root.navigator) || root.localStorage) run(root); } catch (e) { /* storage is off */ } }
})(typeof window !== 'undefined' ? window : null);
