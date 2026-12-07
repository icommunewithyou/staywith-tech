/* ROR Labs — counting visits with nobody in them (2026-12-07).
   This browser keeps two dates of its own in localStorage: the last day it was counted and the month it was first seen.
   A browser that sends Global Privacy Control or Do Not Track is not counted at all.
   Once a day it tells the server "a visit today", whether that is also its first visit this month, and that first month.
   Nothing else is read or sent: no ID, cookie, account or device detail. The server only adds to day and month totals
   (api/visits.js), so the operator can see monthly and daily visitors and how many newcomers come back. */
(function (root) {
  'use strict';
  var KEY = 'ror-visit';
  /* the site's own calendar: the server counts days in the same zone */
  var ZONE = 'America/New_York';
  var DAY = /^\d{4}-\d{2}-\d{2}$/, MONTH = /^\d{4}-\d{2}$/;

  function dayIn(zone, t) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(t));
  }

  /* what to send today, if anything, and what to remember afterwards */
  function decide(saved, today) {
    var ok = saved && typeof saved === 'object' && !Array.isArray(saved) && DAY.test(saved.last || '') && MONTH.test(saved.since || '');
    var month = today.slice(0, 7);
    if (ok && saved.last === today) return { ping: null, save: saved };
    var since = ok ? saved.since : month;
    return {
      ping: { day: true, month: !ok || saved.last.slice(0, 7) !== month, fresh: !ok, since: since },
      save: { last: today, since: since },
    };
  }

  function run(w) {
    /* a browser that asks not to be tracked (Global Privacy Control, Do Not Track) is not counted */
    var nav = w.navigator || {};
    if (nav.globalPrivacyControl === true || nav.doNotTrack === '1') return;
    var saved = null;
    try { saved = JSON.parse(w.localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
    var r = decide(saved, dayIn(ZONE, Date.now()));
    if (!r.ping) return;
    /* the app shell reaches the server at another origin (window.ROR_API_BASE); the web site is same-origin */
    var base = w.ROR_API_BASE || '';
    r.ping.app = !!base;
    w.fetch(base + '/api/visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r.ping), keepalive: true })
      /* remembered only once the server has it, so a visit while offline is counted on the next load */
      .then(function (res) { if (res.ok) { try { w.localStorage.setItem(KEY, JSON.stringify(r.save)); } catch (e) { /* storage is off: nothing to remember */ } } })
      .catch(function () { /* offline or blocked: tried again next time */ });
  }

  if (typeof module === 'object' && module.exports) module.exports = { decide: decide, dayIn: dayIn };
  /* some browsers throw on merely touching localStorage when it is switched off: then nothing is counted */
  else if (root && root.fetch) { try { if (root.localStorage) run(root); } catch (e) { /* storage is off */ } }
})(typeof window !== 'undefined' ? window : null);
