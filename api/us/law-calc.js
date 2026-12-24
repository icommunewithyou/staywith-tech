/* ROR Labs — the next 12 months of U.S. rules against a year earlier, for one person: the table (api/us/law-data.js) turned
   into dollars per item. Pure functions: the table comes in as T and nothing passed in is changed. Pay, prices and use stay
   as answered, so only the rules make the difference (docs/specs/2026-12-24-us-law-index-design.md).
   A missing or impossible answer is never guessed: its item goes to `missing`. The one assumption is the filing status:
   until it is answered, the person's own pay is taxed on the single schedule and the result says `single: true`. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else (root.__rorParts = root.__rorParts || {}).RORUSLawCalc = factory;   /* inside the browser core bundle: nothing is published */
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* the second-stage answers read only here. They stay on the device: the engine takes them out of what it sends */
  var FIELDS = ['filing', 'spouseIncome', 'market', 'taxSize', 'gasMonth'];
  var MONTHS = 12, FIRST = '2026-01', DEFAULT_MONTH = '2027-01';   /* the table starts in 2025-01: FIRST has a year before it */
  var MAX = { age: 130, occ: 14, monthly: 1e9, year: 1e10, size: 20, gallons: 1000 };   /* above these an answer is a slip of the keyboard */
  var OWN = 8, PUBLIC = 9, SELF = { 8: 1, 10: 1 }, NOT_WORKING = { 11: 1, 12: 1, 13: 1, 14: 1 };
  var EMPLOYER = { none: 3, self: 2, gov: 1 };         /* workClass answer of the second stage */
  var FILE = ['s', 'j', 'h'];                          /* filing: single or separately · jointly · head of household */
  var MEDICARE = 65, NO_COVER = 2, WITH_PUBLIC = 5, NO_CAR = 2;   /* coverage and carCover answers of the second stage */
  var SS = { rate: .062, self: .124, medicare: .029, net: .9235 };   /* 26 U.S.C. 1401, 1402(a)(12), 3101(a) */
  var MISSING = 'missing', CENT = .005;

  /* ---- months and the table ---- */
  function addMonths(ym, n) {
    var i = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n, m = i % 12 + 1;
    return Math.floor(i / 12) + (m < 10 ? '-0' : '-') + m;
  }
  function monthOf(asOf) { return typeof asOf === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(asOf) && asOf >= FIRST ? asOf : DEFAULT_MONTH; }
  /* the step in force in a month; one that is not confirmed is passed over */
  function stepAt(steps, ym) { var s = null; (steps || []).forEach(function (x) { if (x.status !== 'pending' && x.from <= ym && (!s || x.from > s.from)) s = x; }); return s; }
  function at(steps, ym) { var s = stepAt(steps, ym); return s ? s.v : null; }
  /* cost(ym) = a year's cost under the rules of that month */
  function overYear(asOf, cost) {
    var usd = 0, day = '', i, now;
    for (i = 0; i < MONTHS; i++) { now = addMonths(asOf, i); usd += (cost(now) - cost(addMonths(now, -MONTHS))) / MONTHS; }
    for (i = MONTHS - 1; i > -MONTHS && !day; i--) { now = addMonths(asOf, i); if (Math.abs(cost(now) - cost(addMonths(now, -1))) > CENT) day = now; }
    return { usd: usd, day: day };
  }

  /* ---- answers: a usable value or null ---- */
  function num(v, max) { return typeof v === 'number' && v >= 0 && v <= max ? v : null; }
  function code(v, max) { return num(v, max) !== null && v % 1 === 0 ? v : null; }
  function read(who) {
    var a = who.a || {}, f = code(a.filing, 2), occ = code(who.occ, MAX.occ), m = num(who.monthly, MAX.monthly);
    var r = { age: num(who.age, MAX.age), occ: occ, pay: m === null ? null : m * MONTHS, st: typeof who.st === 'string' && /^[A-Z]{2}$/.test(who.st) ? who.st : null,
      filing: FILE[f === null ? 0 : f], asked: f === null, spouse: f === 1 ? num(a.spouseIncome, MAX.year) : 0,
      market: code(a.market, 1), size: num(a.taxSize, MAX.size) >= 1 ? code(a.taxSize, MAX.size) : null, gallons: num(a.gasMonth, MAX.gallons),
      cover: code(a.coverage, 5), car: code(a.carCover, 2) };
    /* the employer given in the second stage is newer than the work of the first; self-employed and public work stay as they were
       (the engine does the same for the Money area) */
    var wc = code(a.workClass, 3), said = wc !== null && occ !== OWN && occ !== PUBLIC;
    r.known = occ !== null || wc !== null; r.works = wc !== null ? wc !== EMPLOYER.none : occ !== null && !NOT_WORKING[occ];
    r.self = said ? wc === EMPLOYER.self : !!SELF[occ]; r.gov = said ? wc === EMPLOYER.gov : occ === PUBLIC;
    r.house = r.pay === null || r.spouse === null ? null : r.pay + r.spouse;
    return r;
  }

  /* ---- taxes ---- */
  function byBracket(br, x) {                          /* br: [[from, rate], …] */
    var t = 0; for (var i = 0; i < br.length; i++) { var to = i + 1 < br.length ? br[i + 1][0] : Infinity; if (x > br[i][0]) t += (Math.min(x, to) - br[i][0]) * br[i][1]; } return t;
  }
  function social(r, base) {                           /* Social Security tax on pay */
    if (!r.self) return SS.rate * Math.min(r.pay, base);
    return SS.self * Math.min(r.pay * SS.net, base);
  }
  /* the person's part of a return: all of it alone, by income when it is a joint one */
  function own(r, tax) { return r.house > 0 ? tax * r.pay / r.house : 0; }
  function federal(T, r, ym) {
    var v = at(T.series.fedTax, ym), f = r.filing, x = r.house - v.std[f];
    if (r.self) x -= (social(r, at(T.series.ssBase, ym)) + SS.medicare * SS.net * r.pay) / 2;
    if (r.age >= MEDICARE) {
      x -= v.add65[f];
      if (v.senior) x -= Math.max(0, v.senior.v - v.senior.rate * Math.max(0, r.house - v.senior.from[f]));
    }
    return own(r, byBracket(v.br[f], Math.max(0, x)));
  }
  /* a head of household has no schedule of its own in the state tables: the single one is used */
  function stateTax(v, r) {
    if (!v) return 0; var f = r.filing === 'j' ? 'j' : 's', credit = v.credit ? v.credit[f] : 0, p = v.out && v.out[f];
    /* out: the part of the deduction that shrinks to nothing as income rises, [amount, income it starts at, over how much income] */
    var gone = p ? p[0] * Math.min(1, Math.max(0, r.house - p[1]) / p[2]) : 0;
    return own(r, Math.max(0, byBracket(v.br[f], Math.max(0, r.house - v.std[f] + gone)) - credit));
  }

  /* ---- words for the change ---- */
  function money(v, cents) { return '$' + (cents ? v.toFixed(2) : String(Math.round(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function percent(v) { return String(Math.round(v * 1e6) / 1e4) + '%'; }
  function pair(a, b, say) { return a === null ? say(b) + ' (new)' : b === null ? say(a) + ' (ends)' : say(a) + ' → ' + say(b); }
  /* the rules around the change: the last month before it and its first one */
  function around(steps, day) { return [at(steps, addMonths(day, -1)), at(steps, day)]; }

  /* ---- items: {usd, day, change}, null when there is none for this person, MISSING when an answer is needed ---- */
  function onPay(r) { return !r.works ? (r.known ? null : MISSING) : r.pay === null ? MISSING : r.pay > 0 ? r : null; }
  function done(d, words) { d.change = d.day ? words(d.day) : ''; return d; }

  function fedtax(T, r, asOf) {
    var p = onPay(r); if (p !== r) return p; if (r.house === null) return MISSING;
    return done(overYear(asOf, function (ym) { return federal(T, r, ym); }), function (day) {
      var v = around(T.series.fedTax, day); return 'Standard deduction ' + pair(v[0].std[r.filing], v[1].std[r.filing], money) + ', and wider tax brackets';
    });
  }
  function ssbase(T, r, asOf) {
    var p = onPay(r); if (p !== r) return p;
    return done(overYear(asOf, function (ym) { return social(r, at(T.series.ssBase, ym)); }), function (day) {
      var v = around(T.series.ssBase, day); return 'Taxed on pay up to ' + pair(v[0], v[1], money);
    });
  }
  function premium(v, r) { var t = v[r.filing === 'j' ? 'j' : 's'], x = r.house || 0, p = t[0][1]; t.forEach(function (b) { if (x > b[0]) p = b[1]; }); return p; }
  function partb(T, r, asOf) {
    if (r.age === null || r.age < MEDICARE || r.cover === NO_COVER || r.cover === WITH_PUBLIC) return null;   /* Medicaid pays the premium for most people who have both */
    if (r.house === null) return MISSING;
    return done(overYear(asOf, function (ym) { return premium(at(T.series.partB, ym), r) * MONTHS; }), function (day) {
      var v = around(T.series.partB, day); return pair(premium(v[0], r), premium(v[1], r), function (x) { return money(x, true); }) + ' a month';
    });
  }
  /* cap: the pay a rate is taken on; null for none */
  function program(p, r, ym) { var s = stepAt(p.steps, ym); return s ? s.v * Math.min(r.pay, s.cap || Infinity) : 0; }
  function stateOf(T, r) { return r.st === null ? null : T.states[r.st] || {}; }
  function statepay(T, r, asOf) {
    var p = onPay(r), S = stateOf(T, r); if (p !== r) return p; if (r.gov) return null; if (!S) return MISSING;
    var list = (S.pay || []).filter(function (x) { return !r.self || x.self; }); if (!list.length) return null;
    return done(overYear(asOf, function (ym) { return list.reduce(function (t, x) { return t + program(x, r, ym); }, 0); }), function () {
      return list.map(function (x) {
        /* each program with its own last change, when it is part of the amount */
        var d = overYear(asOf, function (ym) { return program(x, r, ym); }); if (!d.day || Math.abs(d.usd) < CENT) return '';
        var a = stepAt(x.steps, addMonths(d.day, -1)), b = stepAt(x.steps, d.day); if (a === b || !b) return '';
        if (a && a.v === b.v) return a.cap && b.cap ? x.name + ', on pay up to ' + pair(a.cap, b.cap, money) : '';
        return x.name + ' ' + pair(a && a.v ? a.v : null, b.v ? b.v : null, percent);
      }).filter(Boolean).join(' · ');
    });
  }
  function statetax(T, r, asOf) {
    var p = onPay(r), S = stateOf(T, r); if (p !== r) return p; if (!S) return MISSING; if (!S.tax) return null; if (r.house === null) return MISSING;
    return done(overYear(asOf, function (ym) { return stateTax(at(S.tax, ym), r); }), function (day) {
      var v = around(S.tax, day); return v[1].say || (v[0] && v[0].rate ? 'Rate ' + v[0].rate + ' → ' + v[1].rate : '');
    });
  }
  /* the same figure in every month looked at: nothing to work out, so nothing is asked */
  function still(steps, asOf) { var a = at(steps, addMonths(asOf, -MONTHS)), i; for (i = 1 - MONTHS; i < MONTHS; i++) if (at(steps, addMonths(asOf, i)) !== a) return false; return true; }
  function gas(T, r, asOf) {
    var S = stateOf(T, r); if (r.car === NO_CAR || (S && !S.gas) || (S && still(S.gas, asOf))) return null; if (!S || r.gallons === null) return MISSING;
    return done(overYear(asOf, function (ym) { return r.gallons * MONTHS * at(S.gas, ym); }), function (day) {
      var v = around(S.gas, day); return pair(v[0], v[1], function (x) { return Math.round(x * 1e4) / 100 + '¢'; }) + ' a gallon';
    });
  }
  /* the part of income a household pays for the benchmark plan: a percentage between two, by income over the poverty line.
     Outside the table there is no credit, so no share either: null */
  function shareOf(v, r) {
    var k = r.house / (v.fpl.base + v.fpl.add * (r.size - 1));
    for (var i = 0; i < v.pct.length; i++) { var b = v.pct[i], top = b[1] === null ? Infinity : b[1]; if (k >= b[0] && (k < top || (k === top && i === v.pct.length - 1))) return (b[2] + (b[1] === null ? 0 : (b[3] - b[2]) * (k - b[0]) / (b[1] - b[0]))) / 100; }
    return null;
  }
  function aca(T, r, asOf) {
    if (r.market === 0 || (r.age !== null && r.age >= MEDICARE)) return null;
    if (r.market === null || r.size === null || r.house === null || r.age === null) return MISSING;
    /* a year with the credit against one without: that depends on the plan's price, which is not asked */
    var ends = [], i; for (i = -MONTHS; i < MONTHS; i++) ends.push(shareOf(at(T.series.aca, addMonths(asOf, i)), r));
    if (ends.some(function (x) { return x === null; })) return null;
    return done(overYear(asOf, function (ym) { return own(r, r.house * shareOf(at(T.series.aca, ym), r)); }), function (day) {
      var v = around(T.series.aca, day); return 'Your share for a benchmark plan ' + pair(shareOf(v[0], r), shareOf(v[1], r), function (x) { return (x * 100).toFixed(2) + '%'; }) + ' of income';
    });
  }
  var ITEMS = { fedtax: fedtax, ssbase: ssbase, partb: partb, statepay: statepay, statetax: statetax, gas: gas, aca: aca };

  /* who: {age, occ, monthly ($ before tax), st ('CA'), a: the second-stage answers}, asOf: 'YYYY-MM' */
  function compute(T, who, asOf) {
    var month = monthOf(asOf), r = read(who), out = { asOf: month, sum: 0, items: [], missing: [], single: r.asked };
    T.items.forEach(function (it) {
      var d = ITEMS[it.id] ? ITEMS[it.id](T, r, month) : null, usd;
      if (d === MISSING) { out.missing.push(it.id); return; }
      usd = d ? Math.round(d.usd) : 0; if (!usd) return;
      out.items.push({ id: it.id, usd: usd, day: d.day, change: d.change }); out.sum += usd;
    });
    return out;
  }
  return { FIELDS: FIELDS, compute: compute, addMonths: addMonths };
});
