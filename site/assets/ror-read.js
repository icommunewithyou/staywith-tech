/* StayWith — reading a U.S. record into Stage 2 values.
   Pure functions: text in (from a file, a paste or a picture), values out. Nothing here touches the page, storage or the network,
   so the same file runs in the browser (window.RORRead) and in the Node tests.
   Every value comes back with the words it was read from, so the visitor can check it before it is used.
   The reader never decides a health answer: for chronic conditions it only lists the words it found. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make();
  else root.RORRead = make();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  var CREDIT_MIN = 300, CREDIT_MAX = 850;
  var MONEY_MAX = 1e9;            /* a larger figure is a misread, not a balance */
  var FROM_SIDE = 40;             /* characters shown either side of a value */
  var KEYWORD_REACH = 60;         /* how far after "FICO Score" a score may sit */
  var DATE_REACH = 40;            /* how far from "accident" its date may sit */
  var LABEL_REACH = 120;          /* how far after a label ("Wages, tips…") its amount may sit when other words come between */
  var CRASH_YEARS = 3;

  /* fields a record can fill, with the name shown on the confirm screen */
  var fields = { credit: 'Credit score', annualIncome: 'Annual income ($)', deposits: 'Checking & savings ($)', invest: 'Investments ($)', derivCoin: 'Options, futures & crypto ($)',
    accidents: 'Crashes in the past 3 years', carCover: 'Auto insurance', coverage: 'Health coverage', chronic2: 'Chronic conditions being treated' };

  /* ids already saved in visitors' records are kept; url is an official page or null (then: "use your provider's app or website") */
  var sources = [
    { id: 'tax_income', g: 'public', name: 'IRS · your employer', doc: 'Form W-2, or a Wage & Income or Tax Return transcript', how: 'IRS online account → Tax Records → transcripts (PDF). Or the W-2 your employer gave you.', url: 'https://www.irs.gov/payments/online-account-for-individuals', types: ['pdf', 'png', 'jpg'], fills: ['annualIncome'] },
    { id: 'health_ins', g: 'public', name: 'Health insurer · HealthCare.gov · Medicare', doc: 'Coverage confirmation, member card, or claims (Explanation of Benefits)', how: 'Your plan’s member site → coverage or claims → save as PDF, or copy the page.', url: 'https://www.healthcare.gov/', types: ['pdf', 'csv', 'png', 'jpg'], fills: ['coverage', 'chronic2'] },
    { id: 'patient_portal', g: 'public', name: 'Doctor or hospital patient portal', doc: 'Health summary or problem list', how: 'Patient portal → health summary → download or print to PDF.', url: null, types: ['pdf', 'png', 'jpg'], fills: ['chronic2'] },
    { id: 'driving', g: 'public', name: 'State DMV', doc: 'Your driving record', how: 'Your state’s motor vehicle site → driver record (PDF).', url: 'https://www.usa.gov/motor-vehicle-services', types: ['pdf', 'png', 'jpg'], fills: ['accidents'] },
    { id: 'pension', g: 'public', name: 'Social Security', doc: 'Social Security Statement', how: 'my Social Security account → Statement (PDF). Kept for your records; no Stage 2 answer is read from it.', url: 'https://www.ssa.gov/myaccount/', types: ['pdf'], fills: [] },
    { id: 'employment', g: 'public', name: 'State unemployment office', doc: 'Coverage or claim record', how: 'Kept for your records. Whether you are covered is answered on the Stage 2 form.', url: 'https://www.dol.gov/general/topic/unemployment-insurance', types: ['pdf'], fills: [] },
    { id: 'property', g: 'public', name: 'Property records', doc: 'Title or deed', how: 'Kept for your records; no Stage 2 answer is read from it.', url: null, types: ['pdf'], fills: [] },
    { id: 'bureau', g: 'finance', name: 'Bank, card issuer or credit bureau', doc: 'The screen or statement that shows your credit score', how: 'Open the credit score page in your bank, card or bureau app → screenshot it, or copy the text.', url: null, types: ['pdf', 'png', 'jpg'], fills: ['credit'] },
    { id: 'bank', g: 'finance', name: 'Bank', doc: 'Statement or balance page', how: 'Bank site or app → statements (PDF) or export transactions (CSV).', url: null, types: ['pdf', 'csv', 'png', 'jpg'], fills: ['deposits'] },
    { id: 'broker', g: 'finance', name: 'Brokerage', doc: 'Positions or account value', how: 'Brokerage site → positions → export (CSV), or the statement (PDF).', url: null, types: ['csv', 'pdf', 'png', 'jpg'], fills: ['invest'] },
    { id: 'crypto', g: 'finance', name: 'Crypto exchange', doc: 'Holdings', how: 'Exchange → portfolio → export (CSV), or a screenshot of the total.', url: null, types: ['csv', 'png', 'jpg'], fills: ['derivCoin'] },
    { id: 'insurance', g: 'finance', name: 'Auto insurer', doc: 'Policy declarations page', how: 'Insurer site or app → documents → declarations page (PDF).', url: null, types: ['pdf', 'png', 'jpg'], fills: ['carCover'] },
    { id: 'card', g: 'finance', name: 'Credit card', doc: 'Monthly statement', how: 'Kept for your records; no Stage 2 answer is read from it.', url: null, types: ['pdf', 'csv'], fills: [] },
    { id: 'carhistory', g: 'finance', name: 'Vehicle history', doc: 'Vehicle history report', how: 'Kept for your records. It describes the car, not the driver, so no Stage 2 answer is read from it.', url: null, types: ['pdf'], fills: [] },
    { id: 'nav', g: 'private', name: 'Navigation app', doc: 'Driving score', how: 'Kept for your records; no Stage 2 answer is read from it.', url: null, types: ['png', 'jpg', 'pdf'], fills: [] },
    { id: 'health_app', g: 'private', name: 'Samsung Health · Apple Health', doc: 'Health records export', how: 'Health app → export. Only a list of conditions is looked for.', url: null, types: ['csv', 'xml', 'pdf'], fills: ['chronic2'] },
    { id: 'screentime', g: 'private', name: 'Screen Time · Digital Wellbeing', doc: 'Daily average screen time', how: 'Kept for your records; no Stage 2 answer is read from it.', url: null, types: ['png', 'jpg'], fills: [] },
    { id: 'telecom', g: 'private', name: 'Phone carrier', doc: 'Bill and device info', how: 'Kept for your records; no Stage 2 answer is read from it.', url: null, types: ['pdf'], fills: [] },
    { id: 'sns', g: 'private', name: 'Social media export', doc: 'Exported files · screen time', how: 'Add files you export from WhatsApp, Instagram and Threads, Facebook, Snapchat, X, YouTube, TikTok or your blog, and screenshots of your phone’s weekly screen time, under My social media in the Mind & relationships area. Besides chats, your own posts and comments are read too, but only on this device: words are counted and only daily numbers are kept.', url: null, types: ['txt', 'json', 'zip'], fills: [] }
  ];

  /* The twenty conditions AHRQ MEPS Statistical Brief #498 (February 2017) counts, in its order.
     https://meps.ahrq.gov/data_files/publications/st498/stat498.shtml — "Definitions: Multiple chronic conditions".
     The names are the brief's. The other spellings in each pattern are ours: everyday words for the same condition. */
  var CHRONIC = [
    ['hypertension', /hypertension|high blood pressure/i], ['congestive heart failure', /heart failure/i], ['coronary artery disease', /coronary artery disease/i],
    ['cardiac arrhythmias', /arrhythmia|atrial fibrillation/i], ['hyperlipidemia', /hyperlipidemia|high cholesterol/i], ['stroke', /\bstroke\b/i], ['arthritis', /arthritis/i], ['asthma', /\basthma\b/i],
    ['autism spectrum disorder', /\bautism\b/i], ['cancer', /\bcancer\b/i], ['chronic kidney disease', /chronic kidney disease/i], ['chronic obstructive pulmonary disease', /\bCOPD\b|chronic obstructive/i],
    ['dementia', /dementia|alzheimer/i], ['depression', /\bdepressi(?:on|ve)\b/i], ['diabetes', /\bdiabetes\b/i], ['hepatitis', /\bhepatitis\b/i], ['HIV', /\bHIV\b|human immunodeficiency/],
    ['osteoporosis', /osteoporosis/i], ['schizophrenia', /schizophrenia/i], ['substance abuse disorders', /substance (?:use|abuse)|alcohol (?:use|abuse) disorder/i]
  ];
  var chronicList = CHRONIC.map(function (c) { return c[0]; });
  var HEALTH_SOURCES = { health_ins: 1, patient_portal: 1, health_app: 1 };

  function sourceOf(id) { for (var i = 0; i < sources.length; i++) if (sources[i].id === id) return sources[i]; return null; }
  function snippet(t, at, len) { return t.slice(Math.max(0, at - FROM_SIDE), at + len + FROM_SIDE).replace(/\s+/g, ' ').trim(); }

  /* an amount that directly follows a label: "$12,345.67" → 12346. Negative or bracketed amounts, and anything that is not an amount, give null. */
  var AMOUNT = /^[\s:=.·|]*([(\-−–])?\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(\))?/;
  function toMoney(sign, digits, close) {
    if (sign || close) return null;
    var n = parseFloat(String(digits).replace(/,/g, ''));
    return isFinite(n) && n >= 0 && n <= MONEY_MAX ? Math.round(n) : null;
  }
  function cellMoney(c) {
    if (typeof c === 'number') return isFinite(c) && c >= 0 && c <= MONEY_MAX ? c : null;
    if (c == null) return null;
    var m = /^\s*([(\-−–])?\s*\$?\s*(\d[\d,]*(?:\.\d+)?)\s*(\))?\s*$/.exec(String(c));
    if (!m || m[1] || m[3]) return null;
    var n = parseFloat(m[2].replace(/,/g, ''));
    return isFinite(n) && n <= MONEY_MAX ? n : null;
  }
  var MONEY_TOKEN = /([(\-−–])?\s*(\$)?\s*(\d[\d,]*(?:\.\d+)?)\s*(\))?/g;
  var ANY_DATE = /\b\d{4}-\d{1,2}-\d{1,2}\b|\b\d{1,2}[\/\-]\d{1,2}(?:[\/\-]\d{2,4})?\b/g;
  function blank(x) { return x.replace(/[^\n]/g, ' '); }
  /* written the way money is written: a dollar sign, grouped thousands or cents. "2" (a form box number) is not. */
  function moneyShaped(dollar, digits) { return !!dollar || /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(digits) || /\.\d{2}$/.test(digits); }
  /* the first place the label is followed by a usable amount.
     Right after the label a plain number is accepted too ("Wages: 62400"), unless it is short or words follow it ("2 Federal income tax").
     Further on (other words or a date in between) only a figure written as money is taken, and it is marked for the visitor to confirm. */
  function afterLabel(t, re) {
    var g = new RegExp(re.source, 'gi'), m;
    while ((m = g.exec(t))) {
      if (m[0].length === 0) { g.lastIndex++; continue; }
      var end = m.index + m[0].length, seg = t.slice(end, end + LABEL_REACH).replace(ANY_DATE, blank);
      var a = AMOUNT.exec(seg);
      if (a) {
        if (a[1] || a[3]) continue;                                              /* a negative figure right after the label: nothing is read from here */
        var shaped = moneyShaped(a[0].indexOf('$') > -1, a[2]), wordsNext = /^\s*[A-Za-z]/.test(seg.slice(a[0].length));
        if (shaped || (a[2].length >= 3 && !wordsNext)) { var v = toMoney(a[1], a[2], a[3]); if (v != null) return { value: v, from: snippet(t, end, a[0].length) }; }
      }
      var k = new RegExp(MONEY_TOKEN.source, 'g'), d;
      while ((d = k.exec(seg))) {
        if (d[0].length === 0) { k.lastIndex++; continue; }
        if (!moneyShaped(d[2], d[3])) continue;
        var w = toMoney(d[1], d[3], d[4]);
        if (w != null) return { value: w, from: snippet(t, end + d.index, d[0].length), check: 'guess' };
        break;                                                                    /* the first money figure is negative or absurd: do not reach past it */
      }
    }
    return null;
  }

  function readCredit(t) {
    var g = /FICO|VantageScore|credit\s+score/gi, m;
    while ((m = g.exec(t))) {
      var from = m.index + m[0].length, seg = t.slice(from, from + KEYWORD_REACH), n = /\b(\d{3})\b/g, d, cands = [];
      while ((d = n.exec(seg))) {
        var v = +d[1], before = seg.slice(0, d.index), after = seg.slice(d.index + 3);
        var isRange = /\d{3}\s*(?:-|–|—|to)\s*$/i.test(before) || /^\s*(?:-|–|—|to)\s*\d{3}\b/i.test(after);   /* "300-850" is the scale, not a score */
        var isPart = /\($/.test(before) || /^\)/.test(after) || /^[\-. \t]\d{3,4}\b/.test(after) || /\d{3}[\-. \t]$/.test(before);   /* "(800) 555-0100", "123 456": part of a longer number */
        if (!isRange && !isPart && v >= CREDIT_MIN && v <= CREDIT_MAX) cands.push({ v: v, at: d.index, said: /(?::|\bis|\n)\s*$/i.test(before) });
      }
      if (!cands.length) continue;
      var pick = cands[0], i;
      for (i = 0; i < cands.length; i++) if (cands[i].said) { pick = cands[i]; break; }   /* "…: 720" or "… is 720" over a number that merely comes first */
      var r = { value: pick.v, from: snippet(t, from + pick.at, 3) };
      if (cands.length > 1) r.check = 'guess';
      return r;
    }
    return null;
  }

  var DATE = /\b(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\b|\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g;
  function datesIn(s) {
    var out = [], g = new RegExp(DATE.source, 'g'), m;
    while ((m = g.exec(s))) {
      var y = +(m[3] || m[4]), mo = +(m[1] || m[5]), d = +(m[2] || m[6]);
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) out.push({ at: m.index, len: m[0].length, time: Date.UTC(y, mo - 1, d) });
    }
    return out;
  }
  function readCrashes(t, today) {
    var now = today.getTime(), since = Date.UTC(today.getUTCFullYear() - CRASH_YEARS, today.getUTCMonth(), today.getUTCDate());
    var g = /accident|collision|crash/gi, m, count = 0, dated = 0, first = null, seen = {};
    while ((m = g.exec(t))) {
      var ls = t.lastIndexOf('\n', m.index) + 1, le = t.indexOf('\n', m.index); if (le < 0) le = t.length;
      var a = Math.max(ls, m.index - DATE_REACH), b = Math.min(le, m.index + m[0].length + DATE_REACH);
      if (/\bno\s+$/i.test(t.slice(a, m.index))) continue;                       /* "no accidents" is not an accident */
      var ds = datesIn(t.slice(a, b)), key = m.index - a, near = null;
      ds.forEach(function (d) { var gap = Math.abs(d.at - key); if (!near || gap < near.gap) near = { gap: gap, time: d.time }; });
      if (!near) continue;
      if (seen[ls + ':' + near.time]) continue;                                  /* "Accident/Collision" on one dated line is one crash */
      seen[ls + ':' + near.time] = 1;
      dated++;
      if (near.time >= since && near.time <= now) { count++; if (!first) first = snippet(t, m.index, m[0].length); }
    }
    if (count) return { value: count, from: first };
    var none = /\bno\s+(?:accidents?|collisions?|crashes?)\b/i.exec(t);
    if (none) return { value: 0, from: snippet(t, none.index, none[0].length) };
    if (dated) return { value: 0, from: '' };                                    /* every dated crash is older than three years */
    return null;
  }

  function readCoverage(t, age) {
    if (age == null || !isFinite(age)) return null;                              /* the choices depend on age: no guess without it */
    var care = /\bmedicare\b/i.exec(t), caid = /\bmedicaid\b/i.exec(t) || /\bCHIP\b/.exec(t), member = /member\s+id|group\s+(?:number|no\b)/i.exec(t);
    var hit = null, code = null;
    if (age >= 65) {
      if (care && caid) { code = 5; hit = caid; }
      else if (care) { var plus = /medicare\s+advantage|medigap|medicare\s+supplement/i.exec(t); code = plus ? 4 : 3; hit = plus || care; }
    } else if (caid) { code = 1; hit = caid; }
    else if (member && !care) { code = 0; hit = member; }
    return code == null ? null : { value: code, from: snippet(t, hit.index, hit[0].length), check: 'guess' };
  }

  function readAutoPolicy(t, today) {
    if (!/\bauto(?:mobile)?\b|\bvehicle\b/i.test(t)) return null;
    var m = /policy\s+period:?\s*/i.exec(t); if (!m) return null;
    var ds = datesIn(t.slice(m.index, m.index + m[0].length + 60)), now = today.getTime();
    if (ds.length < 2 || !(ds[0].time <= now && now <= ds[1].time)) return null;
    return { value: 0, from: snippet(t, m.index, m[0].length + 24), check: 'guess' };
  }

  function readSheet(rows, sid) {
    var out = {}, bal = -1, mv = -1, dt = -1, h = -1, i, j;
    for (i = 0; i < rows.length && h < 0; i++) {
      var r = rows[i] || [];
      for (j = 0; j < r.length; j++) { var c = String(r[j] == null ? '' : r[j]); if (/market\s*value|current\s*value|value\s*\(usd\)/i.test(c)) mv = j; else if (/balance/i.test(c)) bal = j; else if (dt < 0 && /\bdate\b/i.test(c)) dt = j; }
      if (bal > -1 || mv > -1) h = i; else dt = -1;
    }
    if (h < 0) return out;
    function isTotal(row) { for (var q = 0; q < row.length; q++) if (typeof row[q] === 'string' && /\btotal\b/i.test(row[q])) return true; return false; }
    function when(cell) { if (typeof cell === 'number' && isFinite(cell)) return cell; var ds = datesIn(String(cell == null ? '' : cell)); return ds.length ? ds[0].time : null; }
    var sum = 0, any = false, total = null, dated = [], last = null;
    for (i = h + 1; i < rows.length; i++) {
      var row = rows[i] || [];
      if (mv > -1) { var v = cellMoney(row[mv]); if (v != null) { if (isTotal(row)) total = v; else { sum += v; any = true; } } }   /* a total row repeats the positions above it */
      if (bal > -1) { var b = cellMoney(row[bal]); if (b != null) { last = b; var tm = dt > -1 ? when(row[dt]) : null; if (tm != null) dated.push({ time: tm, value: b, label: String(row[dt]) }); } }
    }
    if (mv > -1 && (any || total != null)) out[sid === 'crypto' ? 'derivCoin' : 'invest'] = any ? { value: Math.round(sum), from: String(rows[h][mv]) + ' · total of the column' } : { value: Math.round(total), from: String(rows[h][mv]) + ' · total row' };
    if (bal > -1 && last != null && sid !== 'broker' && sid !== 'crypto') {
      if (dated.length) {
        /* banks list newest first or oldest first: take the latest date, and among rows of that date the one at the newer end of the list */
        var newestFirst = dated[0].time >= dated[dated.length - 1].time, latest = null;
        dated.forEach(function (x) { if (!latest || x.time > latest.time || (x.time === latest.time && !newestFirst)) latest = x; });
        out.deposits = { value: Math.round(latest.value), from: String(rows[h][bal]) + ' · ' + latest.label };
      } else out.deposits = { value: Math.round(last), from: String(rows[h][bal]) + ' · last row', check: 'guess' };   /* no dates to say which row is the latest */
    }
    return out;
  }

  function readHints(t) {
    var words = [];
    CHRONIC.forEach(function (c) { if (c[1].test(t)) words.push(c[0]); });
    return words.length ? [{ kind: 'chronic', words: words }] : [];
  }

  /* text, spreadsheet rows (or null), the source id (or null: read whatever can be read), and
     opts {today: Date, age: number|null, how: 'file'|'paste'|'image'} → {found: [{field, value, from, check}], hints: [{kind, words}]} */
  function read(text, rows, sourceId, opts) {
    var t = typeof text === 'string' ? text : '', o = opts || {}, today = o.today instanceof Date ? o.today : new Date();
    var src = sourceOf(sourceId), sid = src ? src.id : null, got = {};
    var allow = src && src.fills.length ? src.fills : null;                      /* a source that fills nothing is read like an unknown one */
    function put(field, r) { if (r && got[field] == null && (!allow || allow.indexOf(field) > -1)) got[field] = r; }

    if (rows && rows.length) { var sh = readSheet(rows, sid), k; for (k in sh) put(k, sh[k]); }
    if (t) {
      put('credit', readCredit(t));
      var wages = afterLabel(t, /wages,?\s*tips,?\s*(?:and\s*)?other\s*comp(?:ensation)?\.?/);
      if (wages) put('annualIncome', wages);
      else { var agi = afterLabel(t, /adjusted\s+gross\s+income/); if (agi) { agi.check = 'guess'; put('annualIncome', agi); } }
      if (sid === 'crypto') put('derivCoin', afterLabel(t, /total\s+(?:balance|portfolio\s+value)|portfolio\s+balance/));
      else {
        if (sid !== 'broker') put('deposits', afterLabel(t, /(?:ending|closing|available|current)\s+balance/));
        put('invest', afterLabel(t, /total\s+(?:account|portfolio|market)\s+value|net\s+account\s+value/));
      }
      if (!sid || sid === 'driving') put('accidents', readCrashes(t, today));
      if (sid === 'health_ins') put('coverage', readCoverage(t, o.age == null ? null : +o.age));
      if (sid === 'insurance') put('carCover', readAutoPolicy(t, today));
    }
    var found = Object.keys(got).map(function (f) { var r = got[f]; return { field: f, value: r.value, from: r.from || '', check: r.check || (o.how === 'image' ? 'image' : null) }; });
    return { found: found, hints: t && (!sid || HEALTH_SOURCES[sid]) ? readHints(t) : [] };
  }

  var GUESS = [
    [/\bw-?2\b|wage and tax statement|wage (?:and|&) income|tax return transcript|form 1040|adjusted gross income/, 'tax_income'],
    [/fico|vantagescore|credit score|credit report|credit file|experian|equifax|transunion/, 'bureau'],
    [/driving record|driver record|motor vehicle record|\bmvr\b/, 'driving'],
    [/explanation of benefits|\beob\b|medicare summary notice|medicaid|member id/, 'health_ins'],
    [/active problems|problem list|health summary|after visit summary/, 'patient_portal'],
    [/auto policy|declarations|policy period/, 'insurance'],
    [/bitcoin|\bbtc\b|crypto/, 'crypto'],
    [/market value|positions|holdings|brokerage/, 'broker'],
    [/ending balance|available balance|bank statement|checking|savings/, 'bank']
  ];
  function guess(name, text) {
    var s = (String(name || '') + ' ' + String(text || '').slice(0, 4000)).toLowerCase();
    for (var i = 0; i < GUESS.length; i++) if (GUESS[i][0].test(s)) return GUESS[i][1];
    return null;
  }

  return { sources: sources, fields: fields, chronicList: chronicList, read: read, guess: guess };
});
