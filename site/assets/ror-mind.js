/* staywith.tech — Mind & relationships: daily numbers and the six mind measures. Pure part: messages in, numbers out.
   Nothing here touches the page, storage or the network, so the same code runs in the page (window.RORMind) and in
   the Node tests. The screen part (Task A5) is attached to the same object later.

   A Row is one conversation on one local day. It holds counts only: no message text, no names. People are kept as
   SHA-256(salt + '\u0000' + name), first 16 hex chars. The row builder reads each message once, as the parser hands
   it over, and keeps nothing of it but counters, hashes and the timing state it needs (last speaker, last time,
   the first unanswered partner message).

   Measures: now = 30 local days, base = 180 (the 30 included). Conversation windows end on the last recorded day
   (never after today) and rates divide by the days the record covers; past 30 days stale, now and change are null.
   Screen-time windows end today. A conversation source counts only when, inside the 180 days before today, its days
   with my messages span more than 60 days and number more than 300 messages; screen time needs more than 14 days. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./ror-mind-words.js'));
  else root.RORMind = factory(root.RORMindWords);
})(typeof self !== 'undefined' ? self : this, function (Words) {
  'use strict';

  var MINUTE = 60000;
  var DAY_MS = 86400000;
  var QUIET_MS = 6 * 60 * MINUTE;     /* a first move: I write after more than 6 hours of silence */
  var REPLY_MAX_MS = 12 * 60 * MINUTE; /* a reply time counts only under 12 hours */
  var SECOND = 1000;
  var REPLY_SMOOTH_SEC = 60;           /* care compares (base + 60 s) / (now + 60 s) */
  var NIGHT_FROM = 23;
  var NIGHT_TO = 5;
  var NOW_DAYS = 30;
  var BASE_DAYS = 180;
  var BLOCKS = BASE_DAYS / NOW_DAYS;
  var KEEP_DAYS = 186;
  var MIN_SPAN_DAYS = 60;
  var MIN_OWN = 300;
  var MIN_USE_DAYS = 14;
  var WEEK_DEV = 'week:';   /* + the app: a row from a weekly report screenshot (ror-mind-week.js), one per app and day */
  var WIDTH_MIN = 3;
  var HASH_LEN = 16;
  var USAGE_SRC = 'screentime';
  var NOT_PEOPLE = ['blog', 'youtube'];   /* posts and watching: left out of care and width */
  /* Android packages counted as social apps in screen time (Meta, WhatsApp, YouTube, TikTok and the U.S. regulars) */
  var SNS_PACKAGES = ['com.facebook.katana', 'com.facebook.orca', 'com.instagram.android', 'com.instagram.barcelona',
    'com.whatsapp', 'com.google.android.youtube', 'com.zhiliaoapp.musically', 'com.ss.android.ugc.trill',
    'com.snapchat.android', 'com.twitter.android', 'com.discord', 'com.reddit.frontpage', 'org.telegram.messenger',
    'com.pinterest'];
  var DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  var CARE_KEYS = ['we', 'q', 'init', 'reply', 'balance'];
  var WHY = {
    short: 'Your record covers less than 60 days',
    few: 'Fewer than 300 messages from you',
    noMe: "You haven't picked which name is you",
    useShort: 'Screen time covers less than 14 days',
    stale: 'Nothing in the last 30 days',
    none: 'No records yet',
    noNight: "A weekly screen time screenshot doesn't show late-night use"
  };
  var WHY_ORDER = [WHY.short, WHY.few, WHY.noMe];

  /* ---- SHA-256 (synchronous, UTF-8) ---- */
  var K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  var H0 = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];

  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
        var lo = str.charCodeAt(i + 1);
        if (lo >= 0xdc00 && lo < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (lo - 0xdc00); i++; }
      }
      if (c >= 0xd800 && c < 0xe000) c = 0xfffd;   /* lone surrogate */
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
      else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }

  function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

  function compress(H, b, off, w) {
    var i;
    for (i = 0; i < 16; i++) w[i] = (b[off + 4 * i] << 24) | (b[off + 4 * i + 1] << 16) | (b[off + 4 * i + 2] << 8) | b[off + 4 * i + 3];
    for (i = 16; i < 64; i++) {
      var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (i = 0; i < 64; i++) {
      var t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      var t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    var v = [a, bb, c, d, e, f, g, h];
    for (i = 0; i < 8; i++) H[i] = (H[i] + v[i]) | 0;
  }

  function sha256(text) {
    var b = utf8(String(text));
    var bits = b.length * 8;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var hi = Math.floor(bits / 0x100000000);
    b.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (bits >>> 24) & 255, (bits >>> 16) & 255, (bits >>> 8) & 255, bits & 255);
    var H = H0.slice(), w = new Array(64), hex = '';
    for (var off = 0; off < b.length; off += 64) compress(H, b, off, w);
    for (var i = 0; i < 8; i++) hex += ('0000000' + (H[i] >>> 0).toString(16)).slice(-8);
    return hex;
  }

  function requireSalt(salt) {
    if (typeof salt !== 'string' || !salt) throw new Error('RORMind: salt must be a non-empty string');
    return salt;
  }

  function nameHash(salt, name) { return sha256(requireSalt(salt) + '\u0000' + String(name)).slice(0, HASH_LEN); }

  function convId(hashes, firstT) {
    return sha256(hashes.slice().sort().join(',') + '|' + (firstT === null ? '' : firstT)).slice(0, HASH_LEN);
  }

  /* sorted name hashes + the first message time */
  function fingerprint(parsed, salt) {
    requireSalt(salt);
    var p = parsed || {}, seen = {}, hashes = [];
    (p.names || []).forEach(function (n) {
      var h = nameHash(salt, n);
      if (!seen[h]) { seen[h] = true; hashes.push(h); }
    });
    var first = p.messages && p.messages.length ? p.messages[0].t : null;
    return convId(hashes, first);
  }

  /* ---- dates (local) ---- */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dayKey(t) {
    var d = new Date(t);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function addDays(today, n) {
    var d = new Date(today);
    return dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime());
  }
  function dayNumber(key) {
    return Math.round(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / DAY_MS);
  }
  function isNight(t) { var h = new Date(t).getHours(); return h >= NIGHT_FROM || h < NIGHT_TO; }

  /* ---- rows ---- */
  function emptyRow(day) {
    return { day: day, me: { n: 0, w: 0, i: 0, we: 0, q: 0, harsh: 0, neg: 0, night: 0, chars: 0 },
      them: { n: 0, chars: 0 }, init: 0, replySec: [], partners: {} };
  }

  function bump(map, k) { map[k] = (map[k] || 0) + 1; }

  function toSet(list) {
    var s = {};
    (list || []).forEach(function (h) { s[h] = true; });
    return s;
  }

  function addMine(st, row, t, text) {
    var m = row.me;
    m.n++; m.w += Words.words(text); m.i += Words.countI(text); m.we += Words.countWe(text);
    m.neg += Words.countNeg(text); m.chars += text.length;
    if (Words.isQuestion(text)) m.q++;
    if (Words.isHarsh(text)) m.harsh++;
    if (isNight(t)) m.night++;
    if (st.lastT === null || t - st.lastT > QUIET_MS) row.init++;
    if (st.waitFrom !== null && t - st.waitFrom < REPLY_MAX_MS && t >= st.waitFrom) {
      row.replySec.push(Math.round((t - st.waitFrom) / SECOND));
    }
    st.waitFrom = null;
    if (st.lastWho !== null && st.lastWho !== st.meHash) bump(row.partners, st.lastWho);
  }

  function addTheirs(st, row, t, who, text) {
    row.them.n++;
    row.them.chars += text.length;
    if (st.meHash === null) return;
    if (st.lastWho === st.meHash) bump(row.partners, who);
    if (st.waitFrom === null || t - st.waitFrom >= REPLY_MAX_MS) st.waitFrom = t;
  }

  function finishRow(r, src, conv, meSet, friendChat, solo) {
    var me = { n: r.me.n, w: r.me.w, i: r.me.i, we: r.me.we, q: r.me.q, harsh: friendChat ? null : r.me.harsh,
      neg: r.me.neg, night: r.me.night, chars: r.me.chars };
    var partners = {};
    for (var h in r.partners) if (Object.prototype.hasOwnProperty.call(r.partners, h)) partners[h] = r.partners[h];
    var row = { src: src, conv: conv, day: r.day, meSet: meSet, me: me, them: { n: r.them.n, chars: r.them.chars },
      init: r.init, replySec: r.replySec.slice(), partners: partners };
    if (solo) row.solo = true;
    return row;
  }

  /* opts: {source, room, meName, salt, friends, conv, solo}. room is not kept (a 1:1 room is the other person's name).
     conv: a fixed conversation id (own posts: a later, shorter export must land on the same rows).
     solo: own posts with no one to talk to (Threads, TikTok comments): rows carry solo: true, care and width skip them. */
  function createRowBuilder(opts) {
    var o = opts || {};
    var src = String(o.source || '');
    var salt = requireSalt(o.salt);
    var hasMe = o.meName !== null && o.meName !== undefined && o.meName !== '';
    var st = { meHash: hasMe ? nameHash(salt, o.meName) : null, lastWho: null, lastT: null, waitFrom: null };
    var friends = toSet(o.friends);
    var days = {}, seen = {}, hashes = [], firstT = null;

    function add(msg) {
      if (!msg || typeof msg.t !== 'number' || !isFinite(msg.t)) return;
      var who = nameHash(salt, msg.who === undefined || msg.who === null ? '' : msg.who);
      var text = typeof msg.text === 'string' ? msg.text : '';
      var day = dayKey(msg.t);
      var row = days[day] || (days[day] = emptyRow(day));
      if (!seen[who]) { seen[who] = true; hashes.push(who); }
      if (firstT === null) firstT = msg.t;
      if (st.meHash !== null && who === st.meHash) addMine(st, row, msg.t, text);
      else addTheirs(st, row, msg.t, who, text);
      st.lastWho = who;
      st.lastT = msg.t;
    }

    function end() {
      var conv = o.conv ? String(o.conv) : convId(hashes, firstT);
      var others = hashes.filter(function (h) { return h !== st.meHash; });
      var friendChat = st.meHash !== null && others.length > 0 && others.every(function (h) { return friends[h] === true; });
      return Object.keys(days).sort().map(function (d) { return finishRow(days[d], src, conv, st.meHash !== null, friendChat, o.solo === true); });
    }

    return { add: add, end: end };
  }

  function toRows(parsed, meName, salt, friends) {
    var p = parsed || {};
    var b = createRowBuilder({ source: p.source, room: p.room, meName: meName, salt: salt, friends: friends });
    (p.messages || []).forEach(b.add);
    return b.end();
  }

  function rowKey(r) { return r.src + '\u0001' + (r.conv !== undefined ? r.conv : r.dev) + '\u0001' + r.day; }

  /* the fuller day wins: more of my messages, then theirs, then characters, then the larger JSON (order-free). A row the
     person checked (at: when) is replaced by one checked later, larger or smaller */
  function weights(r) {
    var them = r.them || { n: 0, chars: 0 };
    return r.me ? [r.me.n, them.n, (r.me.chars || 0) + (them.chars || 0)] : [num(r.at), num(r.min), num(r.night)];
  }
  function outweighs(a, b) {
    var wa = weights(a), wb = weights(b);
    for (var i = 0; i < wa.length; i++) if (wa[i] !== wb[i]) return wa[i] > wb[i];
    return JSON.stringify(a) >= JSON.stringify(b);
  }

  function upsert(rows, incoming) {
    var out = (rows || []).slice(), at = {};
    out.forEach(function (r, i) { at[rowKey(r)] = i; });
    (incoming || []).forEach(function (r) {
      if (!r || typeof r.day !== 'string') return;
      var k = rowKey(r);
      if (at[k] === undefined) { at[k] = out.length; out.push(r); } else if (outweighs(r, out[at[k]])) out[at[k]] = r;
    });
    return out;
  }

  /* A re-export of the same conversation can get a new id: a group chat exported again after a new member spoke (the
     names differ), or an export that starts later (WhatsApp keeps only its most recent messages), so the first message
     differs. Before new rows are kept, each conversation in them takes the id of a conversation of the same source
     already kept when at least 3 of its days are already there and at least 80% of those shared days have the same
     counts (my messages, their messages, their characters) with the same people talked with. A day cut by the export's
     edge differs and is allowed for; two different chats rarely match day after day.
     Returns new rows (the inputs are not changed). */
  var REUSE_MIN_DAYS = 3;
  var REUSE_SHARE = 0.8;
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function convKey(r) { return r.src + '\u0001' + r.conv; }
  function isChat(r) { return r && r.me && r.them && typeof r.day === 'string' && typeof r.conv === 'string'; }
  function people(r) { return Object.keys(r.partners || {}).sort().join(','); }
  function sameDay(a, b) { return a.me.n === b.me.n && a.them.n === b.them.n && a.them.chars === b.them.chars && people(a) === people(b); }
  function byConv(rows) {
    var out = Object.create(null);
    (rows || []).forEach(function (r) {
      if (!isChat(r)) return;
      var k = convKey(r), g = out[k] || (out[k] = { src: r.src, conv: r.conv, days: Object.create(null) });
      g.days[r.day] = r;
    });
    return out;
  }
  function matchScore(newer, kept) {
    var shared = 0, same = 0;
    for (var d in newer.days) {
      if (!has(newer.days, d) || !has(kept.days, d)) continue;
      shared++;
      if (sameDay(newer.days[d], kept.days[d])) same++;
    }
    return shared >= REUSE_MIN_DAYS && same / shared >= REUSE_SHARE ? same : 0;
  }
  function adoptConv(rows, incoming) {
    var have = byConv(rows), fresh = byConv(incoming), to = Object.create(null);
    Object.keys(fresh).forEach(function (k) {
      if (has(have, k)) return;   /* the id is already kept: upsert matches it by day */
      var g = fresh[k], best = null, bestScore = 0;
      Object.keys(have).sort().forEach(function (h) {
        if (have[h].src !== g.src) return;
        var score = matchScore(g, have[h]);
        if (score > bestScore) { best = have[h].conv; bestScore = score; }
      });
      if (best !== null) to[k] = best;
    });
    return (incoming || []).map(function (r) {
      if (!isChat(r) || !has(to, convKey(r))) return r;
      var c = {};
      for (var f in r) if (has(r, f)) c[f] = r[f];
      c.conv = to[convKey(r)];
      return c;
    });
  }

  function prune(rows, today) {
    var cutoff = addDays(today, -KEEP_DAYS);
    return (rows || []).filter(function (r) { return r && typeof r.day === 'string' && r.day >= cutoff; });
  }

  function num(x) { return typeof x === 'number' && isFinite(x) && x > 0 ? x : 0; }

  /* screentime/YYYY-MM.json → one row per day with the SNS apps added up */
  function usageRows(json) {
    if (!json || typeof json !== 'object' || !json.days || typeof json.days !== 'object') return [];
    var dev = String(json.device || '');
    return Object.keys(json.days).filter(function (d) { return DAY_RE.test(d); }).sort().map(function (d) {
      var pkgs = json.days[d] || {}, min = 0, night = 0;
      SNS_PACKAGES.forEach(function (p) {
        if (pkgs[p] && typeof pkgs[p] === 'object') { min += num(pkgs[p].min); night += num(pkgs[p].night); }
      });
      return { src: USAGE_SRC, dev: dev, day: d, min: min, night: night };
    });
  }

  /* ---- measures ---- */
  function inWin(day, w) { return typeof day === 'string' && day >= w.from && day <= w.to; }
  function ratio(a, b) { return b > 0 ? a / b : null; }
  function change(now, base) { return now === null || base === null || base === 0 ? null : now / base - 1; }
  function median(list) {
    if (!list.length) return null;
    var s = list.slice().sort(function (a, b) { return a - b; }), mid = s.length >> 1;
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }
  function isPeople(src) { return NOT_PEOPLE.indexOf(src) < 0; }
  function isTalk(r) { return isPeople(r.src) && r.solo !== true; }

  function sourceStatus(rows, base) {
    var by = {};
    rows.forEach(function (r) {
      if (!r || !r.me || r.src === USAGE_SRC || !inWin(r.day, base)) return;
      var s = by[r.src] || (by[r.src] = { meSet: false, n: 0, first: null, last: null });
      if (!r.meSet) return;
      s.meSet = true;
      if (!(r.me.n > 0)) return;
      s.n += r.me.n;
      if (s.first === null || r.day < s.first) s.first = r.day;
      if (s.last === null || r.day > s.last) s.last = r.day;
    });
    Object.keys(by).forEach(function (k) {
      var s = by[k];
      if (!s.meSet) s.why = WHY.noMe;
      else if (s.first === null || dayNumber(s.last) - dayNumber(s.first) + 1 <= MIN_SPAN_DAYS) s.why = WHY.short;
      else if (s.n <= MIN_OWN) s.why = WHY.few;
      else s.why = '';
    });
    return by;
  }

  function pickWhy(status, keep) {
    var whys = Object.keys(status).filter(keep).map(function (k) { return status[k].why; });
    for (var i = 0; i < WHY_ORDER.length; i++) if (whys.indexOf(WHY_ORDER[i]) >= 0) return WHY_ORDER[i];
    return WHY.none;
  }

  function totals(rows, w) {
    var t = { n: 0, w: 0, i: 0, we: 0, q: 0, neg: 0, night: 0, chars: 0, them: 0, harsh: 0, hn: 0, init: 0, days: 0, reply: [] };
    rows.forEach(function (r) {
      if (!inWin(r.day, w)) return;
      var m = r.me;
      t.n += m.n; t.w += m.w; t.i += m.i; t.we += m.we; t.q += m.q; t.neg += m.neg; t.night += m.night;
      t.chars += m.chars; t.them += r.them.chars; t.init += r.init; t.days++;
      if (m.harsh !== null) { t.harsh += m.harsh; t.hn += m.n; }
      t.reply = t.reply.concat(r.replySec);
    });
    return t;
  }

  function careOf(t) {
    var all = t.chars + t.them;
    return { we: ratio(t.we, t.w), q: ratio(t.q, t.n), init: ratio(t.init, t.days), reply: median(t.reply),
      balance: all > 0 ? 1 - Math.abs(t.chars / all - 0.5) * 2 : null };
  }

  function careChange(now, base) {
    var parts = CARE_KEYS.map(function (k) {
      var a = now[k], b = base[k];
      if (a === null || b === null) return null;
      if (k === 'reply') return (b + REPLY_SMOOTH_SEC) / (a + REPLY_SMOOTH_SEC);   /* faster replies = more care */
      return b > 0 ? a / b : null;
    }).filter(function (x) { return x !== null; });
    if (!parts.length) return null;
    return parts.reduce(function (s, x) { return s + x; }, 0) / parts.length - 1;
  }

  function widthIn(rows, w) {
    var sum = {}, n = 0;
    rows.forEach(function (r) {
      if (!inWin(r.day, w)) return;
      for (var h in r.partners) if (Object.prototype.hasOwnProperty.call(r.partners, h)) sum[h] = (sum[h] || 0) + r.partners[h];
    });
    for (var k in sum) if (sum[k] >= WIDTH_MIN) n++;
    return n;
  }

  /* screen time over a window: SNS minutes a day (mean over the days with a record) and the night share of them, over the
     days whose night use is known */
  function usageIn(days, w) {
    var night = 0, known = 0, min = 0, n = 0;
    Object.keys(days).forEach(function (d) {
      if (!inWin(d, w)) return;
      min += days[d].min; n++;
      if (days[d].app) { night += days[d].night; known += days[d].min; }
    });
    return { min: n ? min / n : null, share: ratio(night, known) };
  }

  /* days an app recorded add up across devices. A day taken from a weekly report screenshot (dev WEEK_DEV…) counts only
     where no app recorded anything, so one phone's day is never counted twice. */
  function usageDays(useRows, base) {
    var days = {}, inBase = (useRows || []).filter(function (r) { return r && inWin(r.day, base); });
    function isWeek(r) { return String(r.dev || '').indexOf(WEEK_DEV) === 0; }
    inBase.filter(function (r) { return !isWeek(r); }).forEach(function (r) {
      var d = days[r.day] || (days[r.day] = { min: 0, night: 0, app: true });
      d.min += num(r.min); d.night += num(r.night);
    });
    inBase.filter(isWeek).forEach(function (r) {
      var d = days[r.day] || (days[r.day] = { min: 0, night: 0, app: false });
      if (!d.app) d.min += num(r.min);
    });
    return days;
  }

  function keyTime(key) { return new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)).getTime(); }

  function windowsAt(t) {
    var to = dayKey(t);
    return { now: { from: addDays(t, -(NOW_DAYS - 1)), to: to }, base: { from: addDays(t, -(BASE_DAYS - 1)), to: to } };
  }

  function dayRange(rows) {
    var first = null, last = null;
    rows.forEach(function (r) {
      if (first === null || r.day < first) first = r.day;
      if (last === null || r.day > last) last = r.day;
    });
    return { first: first, last: last };
  }

  /* days of the window the record covers: from its first day (clipped) to the window's end */
  function covered(w, first) {
    var from = first > w.from ? first : w.from;
    return Math.max(0, dayNumber(w.to) - dayNumber(from) + 1);
  }

  /* mean over the 30-day blocks that start on or after the record's first day (at least the latest one) */
  function widthBase(rows, endT, first) {
    var s = 0, n = 0;
    for (var k = 0; k < BLOCKS; k++) {
      var w = { from: addDays(endT, -(NOW_DAYS * k + NOW_DAYS - 1)), to: addDays(endT, -NOW_DAYS * k) };
      if (k > 0 && w.from < first) break;
      s += widthIn(rows, w);
      n++;
    }
    return s / n;
  }

  function measure(now, base, ch, enough, why) {
    return { now: now, base: base, change: ch, enough: enough, why: enough ? '' : why };
  }

  /* Conversation measures read windows anchored at the last recorded day (never after today), so days the export
     does not cover never read as change. Screen time keeps windows ending today. */
  function measures(rows, useRows, today) {
    var all = rows || [], todayW = windowsAt(today), todayKey = todayW.now.to;
    var status = sourceStatus(all, todayW.base);
    /* own posts count toward use, night, harsh and burden (and their source's gate); care and width read only
       conversations, gated by the conversations alone */
    var talk = all.filter(function (r) { return r && isTalk(r); }), talkStatus = sourceStatus(talk, todayW.base);
    function ready(st, r) { return r && r.me && r.meSet && r.src !== USAGE_SRC && st[r.src] && st[r.src].why === '' && r.day <= todayKey; }
    var mine = all.filter(function (r) { return ready(status, r); });
    var people = talk.filter(function (r) { return ready(talkStatus, r); });
    var anyOk = mine.length > 0, peopleOk = people.length > 0;
    var range = dayRange(mine);
    var endT = anyOk ? keyTime(range.last) : today, cw = windowsAt(endT);
    var stale = anyOk && dayNumber(todayKey) - dayNumber(range.last) > NOW_DAYS;
    var tN = totals(mine, cw.now), tB = totals(mine, cw.base);
    var pN = totals(people, cw.now), pB = totals(people, cw.base);
    var useDays = usageDays(useRows, todayW.base), useOk = Object.keys(useDays).length > MIN_USE_DAYS;
    var convWhy = pickWhy(status, function () { return true; });
    var nightOk = Object.keys(useDays).filter(function (d) { return useDays[d].app; }).length > MIN_USE_DAYS;
    var useWhy = (useRows || []).length > 0 && !anyOk ? WHY.useShort : convWhy;
    var peopleWhy = pickWhy(talkStatus, isPeople);

    function conv(now, base, ch, enough, why) {
      if (enough && stale) return { now: null, base: base, change: null, enough: true, why: WHY.stale };
      return measure(now, base, ch, enough, why);
    }
    function pair(fn) { return anyOk ? [fn(tN, cw.now), fn(tB, cw.base)] : [null, null]; }
    function simple(p, enough, why) { return conv(p[0], p[1], change(p[0], p[1]), enough, why); }

    var useM, nightM, from = null, uN = usageIn(useDays, todayW.now), uB = usageIn(useDays, todayW.base);
    if (useOk) {
      useM = measure(uN.min, uB.min, change(uN.min, uB.min), true, '');
      from = USAGE_SRC;
    } else {
      useM = simple(pair(function (t, w) { return ratio(t.n, covered(w, range.first)); }), anyOk, useWhy);
      if (anyOk) from = 'messages';
    }
    useM.from = from;
    if (nightOk) {
      nightM = measure(uN.share, uB.share, change(uN.share, uB.share), true, '');
      nightM.from = USAGE_SRC;
    } else {
      nightM = simple(pair(function (t) { return ratio(t.night, t.n); }), anyOk, useOk ? WHY.noNight : useWhy);
      nightM.from = anyOk ? 'messages' : null;
    }

    var careN = peopleOk ? careOf(pN) : null, careB = peopleOk ? careOf(pB) : null;
    var widthN = peopleOk ? widthIn(people, cw.now) : null;
    var widthB = peopleOk ? widthBase(people, endT, dayRange(people).first) : null;

    return {
      use: useM,
      night: nightM,
      harsh: simple(pair(function (t) { return ratio(t.harsh, t.hn); }), anyOk, convWhy),
      burden: simple(pair(function (t) { return ratio(t.i + t.neg, t.w); }), anyOk, convWhy),
      care: conv(careN, careB, careN && careB ? careChange(careN, careB) : null, peopleOk, peopleWhy),
      width: conv(widthN, widthB, change(widthN, widthB), peopleOk, peopleWhy)
    };
  }

  /* level only where it has one unit: SNS minutes a day and the night share of those minutes, from screen time */
  function forEngine(m) {
    var out = {};
    ['use', 'night', 'harsh', 'burden', 'care', 'width'].forEach(function (k) {
      var x = (m && m[k]) || {};
      out[k] = { change: x.change === undefined ? null : x.change, enough: x.enough === true };
      if (k === 'use' || k === 'night') out[k].level = x.from === USAGE_SRC && typeof x.now === 'number' ? x.now : null;
    });
    return out;
  }

  return {
    sha256: sha256,
    nameHash: nameHash,
    fingerprint: fingerprint,
    dayKey: dayKey,
    createRowBuilder: createRowBuilder,
    toRows: toRows,
    upsert: upsert,
    adoptConv: adoptConv,
    prune: prune,
    WEEK_DEV: WEEK_DEV,
    usageRows: usageRows,
    measures: measures,
    forEngine: forEngine
  };
});
