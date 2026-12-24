/* ROR Labs — the part of the Legal area screen that lists each U.S. rule change (section(), called by ror-risk.js).
   Everything here stays on the page: nothing is stored, sent or logged by this file, and everything is written as text. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.RORLawUI = factory(root.document);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var SOON_SEEN = 3;                                   /* the changes to come that are not folded */
  var SAY = {
    head: 'What rule changes cost you over the next 12 months', none: 'With the answers we have, no rule change costs you more or less over the next 12 months.',
    how: 'We compare each month’s rules with the rules of the same month a year earlier. Your pay and spending stay the same in both.',
    below: 'You save more than you pay, so this adds nothing to your index.', over: 'This is a large amount, so only part of it fits in the index.',
    single: 'We used your own income and the limits for a single filer. If you file jointly or as head of household, add that in Stage 2.',
    always: 'Always in this area: court judgments, plus fines and forfeits collected by state and local governments. The fines include some paid by companies.',
    soon: 'On the way, not in your index yet', maybe: 'Only if it applies to you', more: function (n) { return 'Show ' + n + ' more'; },
    gaps: 'Not confirmed for your state yet, so not fully counted: ',
    ask: 'Answer to see', go: 'Answer in Stage 2', zip: 'Add your ZIP code in Stage 1', gone: 'This date has passed. We add it once it is final.',
    end: 'An estimate, not tax advice. Rules last checked on ', item: 'Rule change'
  };
  var STATE_ITEMS = ['statepay', 'statetax', 'gas'], BY_FILING = ['fedtax', 'statetax', 'partb', 'aca'];
  /* what an item that is missing waits for */
  var ANSWER = { fedtax: 'your work, pay, and your spouse’s income if you file jointly', ssbase: 'your work and pay', partb: 'your income, and your spouse’s if you file jointly', statepay: 'your work and pay',
    statetax: 'your work, pay, and your spouse’s income if you file jointly', gas: 'how many gallons of gas you buy a month', aca: 'whether you have a Marketplace plan with a tax credit, and how many people are on your tax return' };

  function money(v) { return '$' + String(Math.abs(Math.round(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function signed(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + money(v); }
  function monthName(ym) { return MONTH[+String(ym).slice(5, 7) - 1] + ' ' + String(ym).slice(0, 4); }
  /* '2026-12-24' → 'December 24, 2026' */
  function dayName(d) { return MONTH[+String(d).slice(5, 7) - 1] + ' ' + (+String(d).slice(8, 10)) + ', ' + String(d).slice(0, 4); }
  function hasPlace(s1) { return !!(s1 && s1.us && s1.us.st); }
  /* {zip: names that wait for a state, form: [{name, words}] that wait for a second-stage answer} */
  function waiting(law, items, s1) {
    var out = { zip: [], form: [] };
    law.missing.forEach(function (id) {
      var name = (items[id] || { name: SAY.item }).name;
      if (STATE_ITEMS.indexOf(id) >= 0 && !hasPlace(s1)) out.zip.push(name); else out.form.push({ name: name, words: ANSWER[id] || '' });
    });
    return out;
  }
  /* '2027-07' is over once a later month has begun; a year alone once a later year has */
  function over(when, asOf) { var w = String(when || ''); return /^\d{4}-\d\d/.test(w) ? w.slice(0, 7) < asOf : /^\d{4}$/.test(w) ? w < asOf.slice(0, 4) : false; }
  function whenName(w) { return /^\d{4}-\d\d-\d\d$/.test(w) ? dayName(w) : /^\d{4}-\d\d$/.test(w) ? monthName(w) : String(w || ''); }

  function styles(doc) {
    if (doc.getElementById('lw-css')) return;
    var st = doc.createElement('style'); st.id = 'lw-css';
    st.textContent = '.lw-sec{overflow-wrap:anywhere;line-height:1.5}.lw-sec h4.rk-h{line-height:1.4}.lw-sum{font-size:26px;font-weight:800;letter-spacing:-.03em;line-height:1.2;margin:0 0 6px;font-variant-numeric:tabular-nums}.lw-p{font-size:14px;color:var(--muted,#5C5C66);margin:8px 0 0}' +
      '.lw-sec ul{list-style:none;margin:8px 0 0;padding:0}.lw-sec li{padding:9px 0;border-top:1px solid var(--line,#E4E4EA)}.lw-sec li b{font-size:14px;font-weight:700}.lw-sec small{display:block;font-size:12px;color:var(--muted,#5C5C66)}' +
      '.lw-list li{display:grid;grid-template-columns:1fr auto;gap:2px 12px}.lw-list .v{font-size:15px;font-weight:800;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}.lw-list .c{grid-column:1/-1;font-size:14px}.lw-list small{grid-column:1/-1}' +
      '.lw-more{margin-top:14px;border-top:1px solid var(--line,#E4E4EA);border-bottom:1px solid var(--line,#E4E4EA)}.lw-more summary{font-size:15px;font-weight:800;padding:11px 0;min-height:44px;cursor:pointer}.lw-more ul{margin:0}.lw-soon+.lw-more{margin-top:0}.lw-more+.lw-more{margin-top:0;border-top:0}.lw-ask+.ob-b{margin-top:10px}';
    doc.head.appendChild(st);
  }

  /* r: the result on the page, info: lawInfo() of the core. h: {el, s1, openForm(), openPlace()}. false, and nothing drawn,
     without either: an older saved model has no rules */
  function section(body, r, info, h) {
    var law = r && r.law; if (!law || !info || !info.items) return false;
    styles(body.ownerDocument);
    var box = h.el('div', 'lw-sec');
    function put(to, tag, cls, words) { var n = h.el(tag, cls); if (words) n.textContent = words; to.appendChild(n); return n; }
    function folded(words) { var d = put(box, 'details', 'lw-more'); put(d, 'summary', '', words); return put(d, 'ul', 'lw-soon'); }
    function named(ul, list, more) { list.forEach(function (s) { var li = put(ul, 'li', ''); put(li, 'b', '', s.name); put(li, 'small', '', more(s)); }); }
    function button(words, act) { var b = put(box, 'button', 'ob-b pri', words); b.type = 'button'; b.onclick = act; }

    put(box, 'h4', 'rk-h', SAY.head);
    if (!law.items.length) put(box, 'p', 'lw-p', SAY.none);
    else {
      put(box, 'p', 'lw-sum', signed(law.sum)); put(box, 'p', 'lw-p', SAY.how);
      if (law.sum < 0) put(box, 'p', 'lw-p', SAY.below);
      if (law.over) put(box, 'p', 'lw-p', SAY.over);
      var ul = put(box, 'ul', 'lw-list');
      law.items.forEach(function (i) {
        var it = info.items[i.id] || { name: SAY.item }, li = put(ul, 'li', '');
        put(li, 'b', '', it.name); put(li, 'span', 'v', signed(i.usd));
        if (i.change) put(li, 'span', 'c', i.change);
        put(li, 'small', '', [i.day && 'From ' + monthName(i.day), it.law].filter(Boolean).join(' · '));
        if (it.note) put(li, 'small', '', it.note);
      });
    }
    if (law.single && law.items.some(function (i) { return BY_FILING.indexOf(i.id) >= 0; })) put(box, 'p', 'lw-p', SAY.single);
    put(box, 'p', 'lw-p', SAY.always);

    var gaps = (info.gaps && hasPlace(h.s1) && info.gaps[h.s1.us.st]) || [];
    if (gaps.length) put(box, 'p', 'lw-p', SAY.gaps + gaps.map(function (id) { return (info.items[id] || { name: SAY.item }).name; }).join(', ') + '.');

    var w = waiting(law, info.items, h.s1);
    if (w.zip.length || w.form.length) put(box, 'h4', 'rk-h', SAY.ask);
    if (w.zip.length) { named(put(box, 'ul', 'lw-ask'), w.zip.map(function (n) { return { name: n }; }), function () { return SAY.zip; }); if (h.openPlace) button(SAY.zip, h.openPlace); }
    if (w.form.length) { named(put(box, 'ul', 'lw-ask'), w.form, function (s) { return 'Add ' + s.words + '.'; }); if (h.openForm) button(SAY.go, h.openForm); }

    var soon = info.soon || [], say = function (s) { return over(s.when, law.asOf) ? s.state + ' ' + SAY.gone : [s.state, whenName(s.when)].filter(Boolean).join(' · '); };
    if (soon.length) {
      put(box, 'h4', 'rk-h', SAY.soon); named(put(box, 'ul', 'lw-soon'), soon.slice(0, SOON_SEEN), say);
      if (soon.length > SOON_SEEN) named(folded(SAY.more(soon.length - SOON_SEEN)), soon.slice(SOON_SEEN), say);
    }
    if (info.maybe && info.maybe.length) named(folded(SAY.maybe), info.maybe, function (s) { return s.who; });
    put(box, 'p', 'lw-p', SAY.end + dayName(info.read) + '.');
    body.appendChild(box);
    return true;
  }
  return { section: section, waiting: waiting, over: over, signed: signed, SAY: SAY };
});
