/* ROR Labs — Group trends: the index of a group of people on the first page, chosen by life stage, state and job group.
   The server gives a group only when 50 people or more are in it (api/cohort-groups.js). The page asks once, naming the
   country only, and gets every open group; which one is looked at and the visitor's place in it stay on this device.
   Until a group is open the card says when it opens: beside the page's sample numbers at first, beside dashes once the
   visitor has chosen a group, so a sample is never taken for the group asked about.
   The pure functions are exported for node tests. */
(function (root) {
  'use strict';
  var MIN_GROUP = 50, DECILES = 9, MIDDLE = 4, RETRY_MS = 60 * 1000;
  var STAGES = ['15-24', '25-34', '35-44', '45-54', '55-64', '65-74', '75-84', '85+'];
  /* in the order of the answers to "What do you do for work?" (OCC_GROUP in the engine) */
  var OCCS = ['office', 'professional', 'it', 'sales', 'education', 'care', 'field', 'driving', 'self', 'public', 'creative', 'student', 'home', 'jobless', 'retired'];

  function number(v) { return typeof v === 'number' && isFinite(v); }
  function keyOf(c) { return [c.stage, c.region, c.occ].join('|'); }
  /* the chosen group, or null when it is not open */
  function groupOf(groups, choice) {
    var k = keyOf(choice), g = groups && Object.prototype.hasOwnProperty.call(groups, k) ? groups[k] : null;
    return g && number(g.n) && g.n >= MIN_GROUP && Array.isArray(g.q) && g.q.length === DECILES && g.q.every(number) ? g : null;
  }
  /* which tenth of the group an index falls in, counted from the nearer end. A lower index is safer. */
  function placeOf(index, q) {
    if (!number(index)) return null;
    var tenth = q.filter(function (v) { return v < index; }).length + 1, safe = tenth <= MIDDLE + 1;
    return { safe: safe, pct: (safe ? tenth : DECILES + 2 - tenth) * 10 };
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { groupOf: groupOf, placeOf: placeOf, STAGES: STAGES, OCCS: OCCS }; return; }

  var I = root.RORLabs && root.RORLabs._, E = root.ROREngine, doc = root.document;
  var at = function (id) { return doc.getElementById(id); };
  if (!I || !E || !doc || !at('grpRows')) return;
  var cells = at('grpRows').querySelectorAll('b'), note = at('grpNote'), selects = { stage: at('grpStage'), region: at('grpRegion'), occ: at('grpOcc') };
  var sample = Array.prototype.map.call(cells, function (c) { return c.textContent; }), sampleNote = note.textContent, NONE = ['–', '–', '–'];
  var T = {
    stage: function (b) { return /\+$/.test(b) ? 'Ages ' + parseInt(b, 10) + ' and over' : 'Ages ' + b.replace('-', '–'); },
    people: function (n) { return 'About ' + n.toLocaleString('en-US'); },
    index: function (v) { return String(Math.round(v)); },
    place: function (p) { return (p.safe ? 'safest ' : 'riskiest ') + p.pct + '%'; },
    unanswered: 'Answer the questions first',
    locked: 'Unlock to see it',
    open: 'Real totals from a group of 50 or more. Your tax and debt answers are left out of the comparison. The group you pick and where you rank stay on your device.',
    small: 'This group doesn’t have 50 people yet. You can see it once it does.',
    failed: 'We couldn’t load the group totals. Pick a group again in a minute.',
    sample: ' These are sample numbers.'
  };
  var groups = null, asked = null, failed = false, retryAt = 0, chosen = false;

  function fill(select, list) {
    list.forEach(function (o) { var e = doc.createElement('option'); e.value = o[0]; e.textContent = o[1]; select.appendChild(e); });
  }
  /* what the server keeps of this visitor (the engine decides what that is), so like is compared with like */
  function mine() {
    var s = I.state, r = s.r2 || s.r1;
    return s.s1 && r ? E.serverPayload('', s.s1, r) : null;
  }
  function show(values, words) {
    values.forEach(function (v, i) { cells[i].textContent = v; });
    note.textContent = words;
  }
  function draw() {
    var me = mine();
    if (!chosen) selects.stage.value = me ? me.cohort_key.age_band : '';
    ask(me ? me.cohort_key.country : 'US');
    var g = groupOf(groups, { stage: selects.stage.value, region: selects.region.value, occ: selects.occ.value });
    if (g) { var p = me && placeOf(me.index_total, g.q); return show([T.people(g.n), T.index(g.q[MIDDLE]), p ? T.place(p) : I.state.vault && I.state.locked ? T.locked : T.unanswered], T.open); }
    var words = failed ? T.failed : groups ? T.small : null;
    if (chosen) show(NONE, words || sampleNote.replace(T.sample, ''));
    else show(sample, words ? words + T.sample : sampleNote);
  }
  /* asked once per country; a request that fails is tried again on a later draw, a minute on at the earliest */
  function ask(country) {
    if (asked === country || Date.now() < retryAt) return;
    asked = country; groups = null; failed = false;
    I.api('/cohort/groups?country=' + encodeURIComponent(country), null, 'GET').then(function (r) {
      if (asked !== country) return;
      if (!r || !r.groups || typeof r.groups !== 'object') throw new Error('groups');
      groups = r.groups; draw();
    }).catch(function () { if (asked === country) { asked = null; failed = true; retryAt = Date.now() + RETRY_MS; draw(); } });
  }
  fill(selects.stage, STAGES.map(function (b) { return [b, T.stage(b)]; }));
  fill(selects.region, Object.keys(I.US_STATES).map(function (st) { return [st, I.US_STATES[st]]; }).sort(function (a, b) { return a[1] < b[1] ? -1 : 1; }));
  fill(selects.occ, OCCS.map(function (o, i) { return [o, I.T.q[2].o[i]]; }));
  Object.keys(selects).forEach(function (k) {
    selects[k].onchange = function () { chosen = true; note.setAttribute('aria-live', 'polite'); draw(); };
  });
  doc.addEventListener('ror:score', draw);
  draw();
})(typeof window !== 'undefined' ? window : globalThis);
