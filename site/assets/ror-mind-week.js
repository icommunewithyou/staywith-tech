/* staywith.tech — the phone's weekly usage report (iPhone Screen Time, Android Digital Wellbeing), read from a screenshot.
   Ported from rorlabs.ai (2026-12-22) for U.S. phones in English. Pure logic on the text the on-device reader (ror-ocr.js)
   gives back: no page, no storage, no network. The phones do not let a site or an app read the report itself, so the
   person captures it, and checks the numbers before they are kept.

   RORMindWeek.read(text, today, second) → {apps:{instagram: minutes, …}, doubt:{instagram: true}, avg, change, per:'week'|'day', range:{from,to}|null}
       second  a second reading of the same picture, trusted for the times (optional; staywith.tech reads once, in English)
       doubt   apps whose time the person should check
       apps    the social apps found, with the minutes shown next to them (per: a week's total, or a day's average)
       avg     the whole phone's daily average in minutes, change  % against last week (+ more, − less), null when unread
   RORMindWeek.weeks(today, range) → the weeks to choose from, the likeliest first [{from, to, kind}]. Weeks start on Sunday.
   RORMindWeek.rows(week, per, apps, at) → one screen-time row per app and day, or null when the numbers cannot be right
   The rows carry dev 'week:<app>': RORMind.measures leaves such a day out where an app recorded the same day, and never
   reads their night 0 as "no night use" (a weekly report does not say).

   Times read: iPhone "4h 12m", "45m", "1h"; Android "2 hr, 15 min", "2 hrs 5 mins", "45 min", "1 hr", "1 hour 5 minutes".
   Ranges read: "Dec 14 – 20", "Dec 14 – Dec 20, 2026", "December 14–20", "Nov 30 – Dec 6", "Sun, Dec 14 – Sat, Dec 20",
   "12/14 – 12/20". A time the reader may have got wrong is marked doubt (or left blank), never given as certain. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RORMindWeek = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY_MIN = 1440, WEEK_DAYS = 7, OLD_DAYS = 60, EARLIER = 4, LOOK_AHEAD = 2, DEV = 'week:';
  /* the services staywith.tech counts (RORMind SNS_PACKAGES), matched on a line with its spaces taken out. Look-alike
     apps (YouTube Music, Kids, Studio, TV; TikTok Lite; Messenger Kids; WhatsApp Business) and web addresses
     ("instagram.com", "m.facebook.com") are not these apps. X is only a line that starts with the label X. */
  /* a name ends where a time or the word average starts (a digit read as l or | counts as a time) */
  var END = '(?=$|[^a-z.]|[lI|]\\d|daily|average|avg|perday|aday)';
  function named(word, not) { return new RegExp(word + END + (not ? '(?!' + not + ')' : ''), 'ig'); }
  var APPS = [
    { id: 'instagram', name: 'Instagram', re: named('instagram') },
    { id: 'threads', name: 'Threads', re: named('threads') },
    { id: 'messenger', name: 'Messenger', re: named('messenger') },   /* before Facebook: "Facebook Messenger" */
    { id: 'facebook', name: 'Facebook', re: named('facebook') },
    { id: 'whatsapp', name: 'WhatsApp', re: named('whatsapp') },
    { id: 'youtube', name: 'YouTube', re: named('youtube') },
    { id: 'tiktok', name: 'TikTok', re: named('tiktok') },
    { id: 'snapchat', name: 'Snapchat', re: named('snapchat') },
    { id: 'x', name: 'X (Twitter)', re: named('twitter'), label: /^[^A-Za-z0-9]*X(?:\(Twitter\))?(?![A-Za-z.])/ },
    { id: 'discord', name: 'Discord', re: named('discord') },
    { id: 'reddit', name: 'Reddit', re: named('reddit') },
    { id: 'telegram', name: 'Telegram', re: named('telegram') },
    { id: 'pinterest', name: 'Pinterest', re: named('pinterest') }
  ];
  /* lines are squeezed first ("2 hr, 15 min" → "2hr,15min"); two numbers side by side stay apart ("2h1 5m") */
  var HOURS = /(\d{1,3})h(?:ours?|rs?)?,?(?:(\d{1,2})m(?:in(?:ute)?s?)?)?(?![a-z])/i;
  var MINUTES = /(\d{1,4})m(?:in(?:ute)?s?)?(?![a-z])/i, SPLIT_MIN = /^,?(\d) (\d)m(?:in(?:ute)?s?)?(?![a-z])/i, MAX_MIN = 59;
  var LETTERS = /[a-z]/gi, WEEK_MIN = 10080, HOUR_WORD = /[\dlI|]h(?:ours?|rs?)?(?![a-z])/i;
  var HALF_READ = /[\dlI|] ?$/, MIN_LEFT = /^[\dlI|]|^,?m(?:in(?:ute)?s?)?(?![a-z])/i, STRAY = /[\d<>|()!?/]/;   /* STRAY beside a bare "12m": the hours were lost */
  var ONE_DAY = /^(?:today|yesterday)(?:,|$)/i;   /* the Day tab of Screen Time / today's dashboard, not a week */
  var SPLIT_RANGE = /[~∼〜\-–—]\s*$/;   /* "Dec 14 –" with the end of the week on the next line */
  var AVERAGE = /(?:daily)?average|avg\.?/i, PER_DAY = /daily|perday|aday|\/day/ig, LAST_WEEK = /lastweek/i;
  var MORE = /more|increase|higher|above|up|↑|▲/i, LESS = /less|decrease|lower|below|down|↓|▼/i;
  var MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';
  var RANGE = new RegExp(MONTH + '(\\d{1,2})(?!\\d)[~∼〜\\-–—]+(?:' + MONTH + ')?(\\d{1,2})(?!\\d)', 'i');
  var RANGE_NUM = /(?:^|[^\d/])(\d{1,2})\/(\d{1,2})(?!\d)[~∼〜\-–—]+(?:(\d{1,2})\/)?(\d{1,2})(?![\d/])/;
  var CLUTTER = /\b(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\b\.?,?|,?\s*\b20\d\d\b/gi;   /* weekdays and years beside a date */
  var MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

  /* ---------------------------------------------------------------- days */
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function keyOf(d) { return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); }
  function dateOf(key) { return new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)); }
  function plus(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function span(from, to) { return Math.round((Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) - Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) / 86400000) + 1; }
  function real(y, m, d) { var x = new Date(y, m - 1, d); return x.getMonth() === m - 1 && x.getDate() === d ? x : null; }
  function monthNo(word) { return MONTHS.indexOf(String(word).slice(0, 3).toLowerCase()) + 1; }

  /* ---------------------------------------------------------------- one line. A time is {v: minutes, sure} */
  function minutes(s) {
    s = s.replace(/(\d)rn(?![a-z])/gi, '$1m');   /* "m" read as "rn" */
    var m = HOURS.exec(s), t;
    if (m) {
      t = { v: +m[1] * 60 + (m[2] === undefined ? 0 : +m[2]), sure: true, noMin: m[2] === undefined };
      var split = t.noMin ? SPLIT_MIN.exec(s.slice(m.index + m[0].length)) : null;
      if (split && +(split[1] + split[2]) <= MAX_MIN) {   /* "2h 1 5m": the minutes came apart */
        t = { v: t.v + +(split[1] + split[2]), sure: false };
        m = { index: m.index, 0: m[0] + split[0] };
      }
    } else {
      m = MINUTES.exec(s);
      if (!m || HOUR_WORD.test(s)) return null;   /* "lh 5m": the hours are there but unread */
      t = { v: +m[1], sure: true, bare: true };
    }
    var before = s.slice(0, m.index), after = s.slice(m.index + m[0].length);
    t.left = before + after;
    /* a digit read as l or |, minutes left over, more than a week has */
    if (HALF_READ.test(before) || MIN_LEFT.test(after) || t.v > WEEK_MIN || (t.bare && STRAY.test(t.left))) t.sure = false;
    if (+m[2] > MAX_MIN) t.sure = false;
    return t;
  }
  /* a: the first reading, k: a second one. The second settles a doubtful time only when the hours agree and it has its minutes */
  function pick(a, k) {
    if (!a || !k) return a || k;
    if (a.v === k.v) return { v: k.v, sure: a.sure || k.sure, noMin: a.noMin && k.noMin, left: a.left };
    if (k.sure && !k.bare && !k.noMin && Math.floor(a.v / 60) === Math.floor(k.v / 60)) return { v: k.v, sure: !a.sure, left: a.left };
    return { v: a.v, sure: a.sure && !a.bare && !k.sure, noMin: a.noMin, left: a.left };
  }
  /* the first of APPS on the line: a name glued to another word ("YouTubeMusic", "TikTokLite", "MessengerKids",
     "WhatsAppBusiness" once the spaces are out) or inside a web address is another app */
  function appIn(line) {
    for (var i = 0; i < APPS.length; i++) {
      var a = APPS[i], m = a.label ? a.label.exec(line) : null;
      if (m) return { id: a.id, rest: line.slice(m[0].length), label: true };
      a.re.lastIndex = 0;
      while ((m = a.re.exec(line))) {
        if (m.index > 0 && line.charAt(m.index - 1) === '.') continue;   /* "m.facebook.com" */
        return { id: a.id, rest: line.slice(m.index + m[0].length) };
      }
    }
    return null;
  }
  function letters(s) { return (s.match(LETTERS) || []).length; }
  /* a time standing alone on one of the next lines; a line with other words belongs to something else (X is an app too).
     noise: letters let through beside the big average, where the reader often sees one that is not there */
  function below(lines, i, noise) {
    for (var j = i + 1; j <= i + LOOK_AHEAD && j < lines.length; j++) {
      if (appIn(lines[j].a)) return null;
      var a = minutes(lines[j].a), k = lines[j].k === null ? null : minutes(lines[j].k), t = pick(a, k);
      if (letters(t ? t.left : lines[j].a) > noise) return null;
      if (t) return wrapped(lines, j, t);
    }
    return null;
  }
  /* "2 hr," with "15 min" on a line of its own under it */
  function wrapped(lines, j, t) {
    var m = t.noMin && j + 1 < lines.length ? /^(\d{1,2})m(?:in(?:ute)?s?)?$/i.exec(lines[j + 1].a) : null;
    return m && +m[1] <= MAX_MIN ? { v: t.v + +m[1], sure: false } : t;
  }
  function timeAt(lines, i, rest, noise) {
    var a = minutes(rest), k = lines[i].k === null ? null : minutes(lines[i].k), t = pick(a, k);
    return t ? wrapped(lines, i, t) : letters(rest) > noise ? null : below(lines, i, noise);
  }

  function changeIn(line) {
    var p = LAST_WEEK.test(line) ? /(\d{1,3})%/.exec(line) : null;
    if (!p) return null;
    var words = line.replace(LAST_WEEK, ''), up = MORE.test(words), down = LESS.test(words);
    return up === down ? null : up ? +p[1] : -p[1];
  }
  /* → [first month, first day, last month or undefined, last day] */
  function rangeParts(raw) {
    var line = squeeze(raw.replace(CLUTTER, ' ')), m = RANGE.exec(line);
    if (m) return [monthNo(m[1]), +m[2], m[3] === undefined ? undefined : monthNo(m[3]), +m[4]];
    m = RANGE_NUM.exec(line);
    return m ? [+m[1], +m[2], m[3] === undefined ? undefined : +m[3], +m[4]] : null;
  }
  /* a line that is one date and nothing else ("Monday, December 21"): the Day tab of an earlier day */
  function oneDate(raw) { return new RegExp('^' + MONTH + '\\d{1,2}$', 'i').test(squeeze(raw.replace(CLUTTER, ' '))); }
  function rangeIn(raw, today) {
    var m = rangeParts(raw);
    if (!m) return null;
    var now = new Date(today), y = now.getFullYear(), from = real(y, m[0], m[1]);
    if (from && from > now) { y--; from = real(y, m[0], m[1]); }
    var month = m[2] === undefined ? m[0] : m[2], to = real(month < m[0] ? y + 1 : y, month, m[3]);
    if (!from || !to) return null;
    var n = span(from, to);
    return n >= 1 && n <= WEEK_DAYS && span(from, now) <= OLD_DAYS ? { from: keyOf(from), to: keyOf(to) } : null;
  }

  /* spaces out, but two numbers side by side stay two numbers */
  function squeeze(l) { return l.replace(/(\d)\s+(?=\d)/g, '$1\u0001').replace(/\s+/g, '').replace(/\u0001/g, ' '); }
  function rawLines(text) { return String(text || '').split(/\r?\n/).filter(function (l) { return /\S/.test(l); }); }
  /* the two readings side by side; when they do not have the same lines, the first alone */
  function paired(text, second) {
    var raw = rawLines(text), k = rawLines(second).map(squeeze);
    return raw.map(function (l, i) { return { a: squeeze(l), raw: l, k: k.length === raw.length ? k[i] : null }; });
  }

  function averageAt(lines, i) {
    var line = lines[i].a, a = AVERAGE.exec(line);
    if (!a) return null;
    var t = timeAt(lines, i, line.slice(a.index + a[0].length).replace(PER_DAY, ''), 1);
    if (t) return t;
    var head = line.slice(0, a.index).replace(PER_DAY, ''), b = minutes(head);   /* "4 hrs 12 mins daily average" */
    return b && letters(b.left) <= 1 ? b : null;
  }

  function read(text, today, second) {
    var lines = paired(text, second), out = { apps: {}, doubt: {}, avg: null, change: null, per: 'week', range: null };
    lines.forEach(function (pair, i) {
      var line = pair.a, app = appIn(line);
      if (app) {
        var rest = app.rest.replace(AVERAGE, '').replace(PER_DAY, ''), t = timeAt(lines, i, rest, 0);
        if (t === null) return;
        /* a lone "X" may be a close button or an icon: the time under it is shown to be checked */
        if (app.label && minutes(rest) === null) t = { v: t.v, sure: false };
        if (out.apps[app.id] !== undefined && out.apps[app.id] >= t.v) return;
        out.apps[app.id] = t.v;
        if (t.sure) delete out.doubt[app.id]; else out.doubt[app.id] = true;
        if (AVERAGE.test(app.rest) || /daily|perday|aday|\/day/i.test(app.rest)) out.per = 'day';
        return;
      }
      if (ONE_DAY.test(line) || oneDate(pair.raw)) out.day = true;
      if (out.range === null) out.range = rangeIn(pair.raw, today);
      if (out.range === null && SPLIT_RANGE.test(pair.raw) && i + 1 < lines.length) out.range = rangeIn(pair.raw + ' ' + lines[i + 1].raw, today);
      if (out.change === null) out.change = changeIn(line);
      var avg = out.avg === null ? averageAt(lines, i) : null;
      if (avg && avg.sure) out.avg = avg.v;
    });
    if (out.range !== null) delete out.day;   /* a week's dates on the picture: it is a week */
    return out;
  }

  /* ---------------------------------------------------------------- which week */
  function weeks(today, range) {
    var now = new Date(today), end = keyOf(now), sunday = plus(now, -now.getDay()), out = [];
    for (var k = 1; k <= EARLIER; k++) out.push({ from: keyOf(plus(sunday, -WEEK_DAYS * k)), to: keyOf(plus(sunday, -WEEK_DAYS * k + WEEK_DAYS - 1)), kind: k === 1 ? 'last' : 'past' });
    out.push({ from: keyOf(sunday), to: end, kind: 'now' });
    if (!range) return out;
    var r = { from: range.from, to: range.to > end ? end : range.to, kind: 'read' };
    var same = out.filter(function (w) { return w.from === r.from && w.to === r.to; })[0];
    return [same || r].concat(out.filter(function (w) { return w !== same; }));
  }

  /* ---------------------------------------------------------------- rows
     One row per app and day (dev 'week:instagram'), so a second screenshot of the same week adds the apps the first did
     not show, and the same app entered again replaces itself (at: when it was saved; the later one wins, on any device). */
  function daysIn(week) { return span(dateOf(week.from), dateOf(week.to)); }
  function perDay(week, per, v) { return Math.round((per === 'day' ? v : v / daysIn(week)) * 10) / 10; }
  function rows(week, per, apps, at) {
    var ids = Object.keys(apps || {}), sum = 0, first = dateOf(week.from), n = daysIn(week), out = [];
    if (!ids.length || !(n >= 1)) return null;
    for (var i = 0; i < ids.length; i++) {
      var v = apps[ids[i]];
      if (typeof v !== 'number' || !isFinite(v) || v < 0) return null;
      sum += v;
    }
    if (perDay(week, per, sum) > DAY_MIN) return null;
    ids.forEach(function (id) {
      for (var d = 0; d < n; d++) out.push({ src: 'screentime', dev: DEV + id, day: keyOf(plus(first, d)), min: perDay(week, per, apps[id]), night: 0, at: at });
    });
    return out;
  }
  /* what is kept already for a whole week: {app: minutes a day}, read on its last day (a week saved half-way is not whole) */
  function saved(kept, week) {
    var out = {};
    (kept || []).forEach(function (r) {
      if (r && r.src === 'screentime' && r.day === week.to && String(r.dev || '').indexOf(DEV) === 0) out[r.dev.slice(DEV.length)] = r.min;
    });
    return out;
  }
  function differs(week, per, apps, kept) {
    var had = saved(kept, week);
    return Object.keys(apps).some(function (id) { return had[id] !== undefined && had[id] !== perDay(week, per, apps[id]); });
  }
  /* the first whole week these numbers do not contradict: several weeks put in at once each find their own place */
  function likely(list, per, apps, kept) {
    for (var i = 0; i < list.length; i++) if (list[i].kind !== 'now' && !differs(list[i], per, apps, kept)) return i;
    return 0;
  }

  return { read: read, weeks: weeks, rows: rows, saved: saved, differs: differs, likely: likely, APPS: APPS.map(function (a) { return { id: a.id, name: a.name }; }) };
});
