/* ROR Labs — offers from businesses, for people who agreed to marketing alerts.
   The server sends every current offer with its filter. Whether an offer is for this person is decided HERE, against the
   answers and index kept on this device; that decision is never sent anywhere. Two bare counts go back per offer —
   shown and opened — once a day per browser, with nothing about who. */
(function (root) {
  'use strict';
  var KNOWN = ['idx', 'area', 'areaIdx', 'sex', 'age', 'income', 'states'];
  var MONTHS_IN_YEAR = 12;

  function inRange(value, pair) { return typeof value === 'number' && isFinite(value) && value >= pair[0] && value <= pair[1]; }
  /* what this device knows about its owner; null where it does not know (locked, or not answered yet) */
  function profileOf(answers, result) {
    var a = answers || {}, r = result || {};
    return {
      /* the overall index without the SNS steps when there were any (spec §6: offer conditions never see SNS) */
      idx: r.shared && typeof r.shared.idx === 'number' && isFinite(r.shared.idx) ? r.shared.idx : typeof r.idx === 'number' ? r.idx : null,
      areas: (r.shared && r.shared.mi) || r.mi || {},   /* M8 without the SNS steps, which stay on the device (api/engine.js r.shared) */
      sex: a.sex === 'm' || a.sex === 'f' ? a.sex : null,
      age: typeof a.age === 'number' ? a.age : null,
      income: typeof a.income === 'number' ? a.income * MONTHS_IN_YEAR : null,
      state: a.us && typeof a.us.st === 'string' ? a.us.st : null
    };
  }
  /* true when every condition holds. A condition about something the device does not know, or one this version
     does not understand, hides the offer: a filter is never loosened. */
  function matches(filter, me) {
    var f = filter || {};
    for (var key in f) if (Object.prototype.hasOwnProperty.call(f, key) && KNOWN.indexOf(key) < 0) return false;
    if (f.idx && !inRange(me.idx, f.idx)) return false;
    if (f.area || f.areaIdx) { if (!f.area || !f.areaIdx || !inRange(me.areas[f.area], f.areaIdx)) return false; }
    if (f.sex && me.sex !== f.sex) return false;
    if (f.age && !inRange(me.age, f.age)) return false;
    if (f.income && !inRange(me.income, f.income)) return false;
    if (f.states && f.states.indexOf(me.state) < 0) return false;
    return true;
  }

  if (typeof module !== 'undefined' && module.exports) { module.exports = { matches: matches, profileOf: profileOf }; return; }
  if (!root.RORLabs || !root.RORLabs._ || !root.RORAccount) return;

  var I = root.RORLabs._, state = I.state, ls = I.ls;
  var box = document.getElementById('offers');
  if (!box) return;
  var TEXT = { head: 'From businesses we work with', tag: 'Sponsored', go: 'See it', note: 'Chosen on your device. We don’t tell the business who you are.' };
  var items = null;

  function today() { return new Date().toISOString().slice(0, 10); }
  /* Count once a day per browser. The request carries the offer and the kind, nothing else, and it is not sent now:
     it waits a random while (or for the next visit), so it does not travel next to a request that names the account. */
  var MIN_WAIT_MS = 2 * 60000, MAX_WAIT_MS = 30 * 60000, sendTimer = null;
  function count(id, kind) {
    var seen = ls('ror-offer-seen') || {}, key = id + ':' + kind;
    if (seen[key] === today()) return;
    var fresh = {}; fresh[key] = today();
    Object.keys(seen).forEach(function (k) { if (seen[k] === today()) fresh[k] = seen[k]; });
    ls('ror-offer-seen', fresh);
    var q = ls('ror-offer-q') || [];
    q.push({ id: id, kind: kind, due: Date.now() + MIN_WAIT_MS + Math.floor(Math.random() * (MAX_WAIT_MS - MIN_WAIT_MS)) });
    ls('ror-offer-q', q.slice(-40));
    sendDue();
  }
  function sendDue() {
    var q = ls('ror-offer-q') || [], now = Date.now(), later = [];
    q.forEach(function (h) {
      if (h.due > now) return later.push(h);
      I.api('/offers/hit', { id: h.id, kind: h.kind }).catch(function () { /* a lost count is not worth a message */ });
    });
    ls('ror-offer-q', later.length ? later : null);
    clearTimeout(sendTimer);
    if (later.length) sendTimer = setTimeout(sendDue, Math.max(1000, Math.min.apply(null, later.map(function (h) { return h.due; })) - now));
  }
  function el(tag, cls, words) { var e = document.createElement(tag); if (cls) e.className = cls; if (words != null) e.textContent = words; return e; }
  var jumped = false;
  function draw() {
    box.textContent = '';
    var acc = root.RORAccount.account();
    var mine = acc && acc.mk === true && items ? items.filter(function (o) { return matches(o.filter, profileOf(state.s1, state.r2 || state.r1)); }) : [];
    box.hidden = !mine.length;
    if (!mine.length) return;
    var head = el('div', 'of-h'); head.appendChild(el('h2', '', TEXT.head)); head.appendChild(el('span', 'of-tag', TEXT.tag)); box.appendChild(head);
    mine.forEach(function (o) {
      var row = el('article', 'of-row'), words = el('div', 'of-w');
      words.appendChild(el('div', 'of-co', o.company)); words.appendChild(el('h3', '', o.title)); words.appendChild(el('p', '', o.body));
      var go = el('a', 'btn btn-navy', TEXT.go);
      if (/^https:\/\//.test(o.url)) go.href = o.url;
      go.target = '_blank'; go.rel = 'noopener noreferrer sponsored';
      go.addEventListener('click', function () { count(o.id, 'click'); });
      row.appendChild(words); row.appendChild(go); box.appendChild(row);
      count(o.id, 'shown');
    });
    box.appendChild(el('p', 'of-n', TEXT.note));
    /* an alert about an offer opens /#offers; the box is filled in after the page has loaded, so go to it now (once) */
    if (!jumped && root.location && root.location.hash === '#offers') { jumped = true; box.scrollIntoView({ block: 'start' }); }
  }
  function refresh() {
    var acc = root.RORAccount.account();
    if (!acc || acc.mk !== true) { items = null; return draw(); }
    /* the list is public and the request names no one */
    I.api('/offers', null, 'GET').then(function (r) { items = r && Array.isArray(r.items) ? r.items : []; draw(); }, function () { items = null; draw(); });
  }
  /* the answers on the device change what matches: draw again when a result is applied or the vault opens */
  document.addEventListener('ror:score', draw);
  root.ROROffers = { refresh: refresh, draw: draw };
  sendDue();
  refresh();
})(typeof window !== 'undefined' ? window : globalThis);
