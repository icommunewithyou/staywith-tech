/* staywith.tech — Mind & relationships: the parsers for whole-file exports, added to window.RORMindParse
   (ror-mind-parse.js loads first). Meta (Instagram, Facebook, Threads) JSON, YouTube Takeout (comments, live chat,
   watch history), TikTok user_data.json, Snapchat chat_history.json, the X archive (posts and DMs) and blog RSS or
   Atom. Text in, messages out, in the same shape as the WhatsApp parser: {source, room, names, messages:[{t, who,
   text}]}. Nothing here touches the page, storage or the network.

   Files where every message is the person's own (YouTube comments and chat, blog posts, Threads posts, TikTok
   comments, X posts) carry me: ME and use ME as who, so no one is asked who they are. Snapchat marks the person's
   own messages (IsSender), and the X archive names the account, so those conversations carry me: ME too. Watch
   history is times only (parsed.watch) and does not reach the measures in v1. zipPlan() picks the few entries of an
   export ZIP worth opening (never photos or videos), one group per conversation. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./ror-mind-parse.js'));
  else root.RORMindParse = factory(root.RORMindParse || {});
})(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';

  var ME = '\u0001me';
  var MAX_ENTRY = 64 << 20;
  var MS = 1000;
  var US_PER_MS = 1000;
  var MINUTE_MS = 60000;
  var HOURS_12 = 12;
  var MAX_DEPTH = 8;

  var MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  /* minutes east of UTC; U.S. zone names as Google Takeout prints them */
  var ZONES = { Z: 0, UTC: 0, GMT: 0, EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480,
    PDT: -420, AKST: -540, AKDT: -480, HST: -600, HDT: -540 };
  var ZONE = '(Z(?![A-Za-z])|(?:UTC|GMT)?[+-]\\d{1,2}(?::?\\d{2})?|(?:UTC|GMT|AKST|AKDT|EST|EDT|CST|CDT|MST|MDT|PST|PDT|HST|HDT)(?![A-Za-z]))?';
  var MON = '(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?';
  var ISO_RE = new RegExp('(\\d{4})-(\\d{2})-(\\d{2})[T ](\\d{1,2}):(\\d{2})(?::(\\d{2})(?:[.,](\\d{1,9}))?)?\\s*' + ZONE);
  var MAIL_RE = new RegExp('(\\d{1,2})\\s+' + MON + '\\s+(\\d{4})\\s+(\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\s*' + ZONE, 'i');
  var EN_RE = new RegExp(MON + '\\s+(\\d{1,2}),\\s*(\\d{4}),?\\s+(?:at\\s+)?(\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\s*(AM|PM)?\\s*' + ZONE, 'i');
  /* X: "Wed Oct 10 20:19:24 +0000 2018" */
  var X_RE = new RegExp(MON + '\\s+(\\d{1,2})\\s+(\\d{1,2}):(\\d{2}):(\\d{2})\\s+([+-]\\d{4})\\s+(\\d{4})', 'i');

  var META_NOISE = /^(?:Liked a message|.{0,60} liked a message\.?|Reacted .{1,12} to your message|.{0,60} reacted .{1,12} to your message\.?|.{0,60} sent an attachment\.|.{0,60} sent a voice message\.|.{0,60} sent a photo\.|.{0,60} sent a video\.)$/;
  var FEED = /<rss[\s>]|<feed[\s>]/i;
  var ITEM_SPLIT = /<item[\s>]|<entry[\s>]/i;
  var BLOCK_TAG = /<\/?(?:p|div|br|li|ul|ol|h[1-6]|blockquote|tr|table|section|article)(?:\s[^>]*)?\/?>/gi;
  var ENTITIES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'", nbsp: ' ', emsp: ' ' };
  /* My Activity HTML: the grey caption under each item, not the person's words */
  var CAPTION = /^(?:Products:|Why is this here\?|Details:|Locations:)/;
  var RETWEET = /^RT @/;
  var YTD_PREFIX = /^[\s\uFEFF]*window\.YTD\.(\w+)\.part\d+\s*=\s*/;

  var Z_META_THREAD = /(?:^|\/)messages\/(?:inbox|e2ee_cutover|archived_threads)\/[^\/]+\/message_\d+\.json$/;
  var Z_THREADS = /(?:^|\/)threads\/[^\/]*(?:threads|posts|replies)[^\/]*\.json$/;
  var Z_TIKTOK = /(?:^|\/)user_data(?:_tiktok)?\.json$/;
  var Z_WATCH = /(?:^|\/)watch-history\.(?:json|html)$/;
  var Z_YT_PATH = /youtube/;
  var Z_YT_FILE = /(?:^|\/)(?:my-comments|comments?|my-live-chat-messages|live chats?)(?:\s*\(\d+\))?\.(?:html|csv)$/;
  var Z_USAGE = /(?:^|\/)screentime\/\d{4}-\d{2}\.json$/;
  var Z_SNAPCHAT = /(?:^|\/)chat_history\.json$/;
  var Z_X = /(?:^|\/)data\/(?:tweets?|direct-messages(?:-group)?|account)(?:-part\d+)?\.js$/;
  var Z_CHAT_TEXT = /^[^\/]+\.txt$|(?:^|\/)_chat\.txt$/;

  function str(x) { return typeof x === 'string' ? x : ''; }
  function byTime(list) { return list.sort(function (a, b) { return a.t - b.t; }); }
  function finite(t) { return typeof t === 'number' && isFinite(t); }

  function shape(source, room, messages, me) {
    var names = [], known = Object.create(null);   /* a sender called "constructor" is a name like any other */
    messages.forEach(function (m) { if (!known[m.who]) { known[m.who] = true; names.push(m.who); } });
    var out = { source: source, room: room || '', names: names, messages: messages };
    if (me) out.me = me;
    return out;
  }
  function addNames(first, rest) {
    var known = Object.create(null), out = [];
    first.concat(rest).forEach(function (n) { if (n && !known[n]) { known[n] = true; out.push(n); } });
    return out;
  }

  /* ---------------------------------------------------------------- time stamps */
  function zoneMinutes(z, fallback) {
    var zone = (z || fallback || '').toUpperCase();
    if (!zone) return null;
    if (ZONES[zone] !== undefined) return ZONES[zone];
    var m = /^(?:UTC|GMT)?([+-])(\d{1,2})(?::?(\d{2}))?$/.exec(zone);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : null;
  }
  function toTime(y, mo, d, h, mi, s, ms, zone, fallback) {
    if (mo < 0 || mo > 11 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return null;
    var off = zoneMinutes(zone, fallback);
    if (off === null) return new Date(y, mo, d, h, mi, s, ms).getTime();
    return Date.UTC(y, mo, d, h, mi, s, ms) - off * MINUTE_MS;
  }
  function half(h, ap) {
    var hour = Number(h);
    if (!ap) return hour;
    return hour % HOURS_12 + (ap.toUpperCase() === 'PM' ? HOURS_12 : 0);
  }
  var STAMPS = [
    [ISO_RE, function (m, z) { return toTime(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0), m[7] ? Math.round(Number('0.' + m[7]) * MS) : 0, m[8], z); }],
    [MAIL_RE, function (m, z) { return toTime(+m[3], MONTHS[m[2].toLowerCase()], +m[1], +m[4], +m[5], +(m[6] || 0), 0, m[7], z); }],
    [EN_RE, function (m, z) { return toTime(+m[3], MONTHS[m[1].toLowerCase()], +m[2], half(m[4], m[7]), +m[5], +(m[6] || 0), 0, m[8], z); }],
    [X_RE, function (m, z) { return toTime(+m[7], MONTHS[m[1].toLowerCase()], +m[2], +m[3], +m[4], +m[5], 0, m[6], z); }]
  ];
  /* the first date and time in s → epoch ms, or null. zone: used when s names none ('UTC'; default: local time) */
  function stamp(s, zone) {
    var text = str(s), best = null, at = Infinity;
    STAMPS.forEach(function (p) {
      var m = p[0].exec(text);
      if (m && m.index < at) { at = m.index; best = p[1](m, zone); }
    });
    return finite(best) ? best : null;
  }

  /* ---------------------------------------------------------------- text out of markup */
  function decode(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (all, e) {
      if (e.charAt(0) === '#') {
        var code = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return code > 0 && code < 0x110000 ? String.fromCodePoint ? String.fromCodePoint(code) : String.fromCharCode(code) : all;
      }
      var v = ENTITIES[e.toLowerCase()];
      return v === undefined ? all : v;
    });
  }
  /* markup → lines of plain text (block tags end a line) */
  function plainLines(html) {
    return decode(html.replace(BLOCK_TAG, '\n').replace(/<[^>]*>/g, ''))
      .split('\n').map(function (l) { return l.replace(/\s+/g, ' ').replace(/^ | $/g, ''); });
  }
  function plain(html) { return plainLines(html).filter(Boolean).join(' '); }

  /* ---------------------------------------------------------------- Meta */
  /* Meta writes UTF-8 bytes as latin-1 characters ("cafÃ©" for café, "ð\x9f\x98\x82" for an emoji): undo it, or keep
     the string as it is */
  function fixMeta(s) {
    if (typeof s !== 'string') return '';
    if (!/[\u0080-\u00ff]/.test(s) || /[^\u0000-\u00ff]/.test(s)) return s;
    try { return decodeURIComponent(escape(s)); } catch (e) { return s; }
  }

  /* Threads posts and replies: every item with a creation time and words is mine */
  function metaPosts(j, src) {
    var msgs = [];
    function walk(x, depth) {
      if (!x || typeof x !== 'object' || depth > MAX_DEPTH) return;
      if (Array.isArray(x)) { x.forEach(function (v) { walk(v, depth + 1); }); return; }
      var text = fixMeta(str(x.title) || str(x.text) || str(x.value));
      if (finite(x.creation_timestamp) && text) { msgs.push({ t: x.creation_timestamp * MS, who: ME, text: text }); return; }
      Object.keys(x).forEach(function (k) { walk(x[k], depth + 1); });
    }
    Object.keys(j).forEach(function (k) { if (/^text_post_app_/.test(k)) walk(j[k], 0); });
    return shape(src, '', byTime(msgs), ME);
  }

  /* one inbox thread (message_N.json) or a Threads posts file. source: 'instagram' (default) or 'facebook' */
  function parseMeta(json, source) {
    var src = source === 'facebook' ? 'facebook' : 'instagram';
    var j = json && typeof json === 'object' ? json : {};
    if (!Array.isArray(j.messages)) return metaPosts(j, src);
    var msgs = [];
    j.messages.forEach(function (m) {
      if (!m || m.is_unsent === true) return;
      var who = fixMeta(m.sender_name), text = fixMeta(m.content);
      if (!finite(m.timestamp_ms) || !who || !text || META_NOISE.test(text)) return;
      msgs.push({ t: m.timestamp_ms, who: who, text: text });
    });
    var out = shape(src, fixMeta(j.title), byTime(msgs));
    var people = (Array.isArray(j.participants) ? j.participants : []).map(function (p) { return fixMeta(p && p.name); });
    out.names = addNames(people, out.names);
    return out;
  }
  function mergeThread(a, b) {
    var out = shape(a.source, a.room || b.room, byTime(a.messages.concat(b.messages)));
    out.names = addNames(a.names, b.names);
    return out;
  }

  /* ---------------------------------------------------------------- YouTube */
  function csvRows(text) {
    var rows = [], row = [], field = '', quoted = false;
    for (var i = 0; i < text.length; i++) {
      var c = text.charAt(i);
      if (quoted) {
        if (c !== '"') field += c;
        else if (text.charAt(i + 1) === '"') { field += '"'; i++; } else quoted = false;
      } else if (c === '"') quoted = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text.charAt(i + 1) === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }
  /* Takeout CSV text cells hold JSON: {"text": …} or {"takeoutSegments":[{"text": …}]} */
  function segText(v) {
    var s = str(v).replace(/^\s+|\s+$/g, '');
    if (s.charAt(0) !== '{' && s.charAt(0) !== '[') return s;
    var out = [];
    function walk(x, depth) {
      if (!x || typeof x !== 'object' || depth > MAX_DEPTH) return;
      Object.keys(x).forEach(function (k) {
        if (k === 'text' && typeof x[k] === 'string') out.push(x[k]); else walk(x[k], depth + 1);
      });
    }
    try { walk(JSON.parse(s), 0); } catch (e) { return s; }
    return out.join('');
  }
  function csvEvents(text) {
    var rows = csvRows(text), head = rows[0] || [], tCol = -1, xCol = -1;
    head.forEach(function (h, i) {
      if (tCol < 0 && /timestamp|time/i.test(h)) tCol = i;
      if (/text|message/i.test(h)) xCol = i;
    });
    if (tCol < 0 || xCol < 0) return [];
    return rows.slice(1).map(function (r) { return { t: stamp(r[tCol]), text: segText(r[xCol]) }; });
  }
  /* the words are the lines after the one with the time, up to the grey caption */
  function wordsAfter(lines, from) {
    var out = [];
    for (var i = from; i < lines.length && !CAPTION.test(lines[i]); i++) out.push(lines[i]);
    return out.join('\n');
  }
  /* Takeout HTML: one <li> (or My Activity outer-cell) per item */
  function htmlEvents(html) {
    return html.split(/<li[\s>]|<div[^>]*class="[^"]*outer-cell[^"]*"[^>]*>/i).slice(1).map(function (block) {
      var lines = plainLines(block).filter(Boolean);
      for (var i = 0; i < lines.length; i++) {
        var t = stamp(lines[i]);
        if (t !== null) return { t: t, text: wordsAfter(lines, i + 1) };
      }
      return { t: null, text: '' };
    });
  }
  function jsonEvents(text) {
    var j = JSON.parse(text);
    return (Array.isArray(j) ? j : []).map(function (x) { return { t: stamp(x && x.time), text: '' }; });
  }

  /* files: [{name, text}] from one Takeout. Comments and live chat → messages (mine); watch history → watch [t] */
  function parseYouTube(files) {
    var msgs = [], watch = [];
    (files || []).forEach(function (f) {
      var name = str(f && f.name).replace(/^.*[\\\/]/, '').toLowerCase(), text = str(f && f.text), lead = text.replace(/^[\s\uFEFF]+/, '').charAt(0);
      var isJson = lead === '[' || lead === '{', isWatch = isJson || /watch/.test(name);
      var events = isJson ? jsonEvents(text) : lead === '<' ? htmlEvents(text) : csvEvents(text);
      events.forEach(function (e) {
        if (e.t === null) return;
        if (isWatch) watch.push(e.t);
        else if (e.text) msgs.push({ t: e.t, who: ME, text: e.text });
      });
    });
    var out = shape('youtube', '', byTime(msgs), ME);
    out.watch = watch.sort(function (a, b) { return a - b; });
    return out;
  }

  /* ---------------------------------------------------------------- TikTok */
  function norm(k) { return String(k).toLowerCase().replace(/[^a-z0-9]/g, ''); }
  /* the first value under a key named like `key` (case, spaces ignored) that passes ok */
  function deepFind(x, key, ok, depth) {
    if (!x || typeof x !== 'object' || (depth || 0) > MAX_DEPTH) return null;
    var keys = Object.keys(x);
    for (var i = 0; i < keys.length; i++) if (norm(keys[i]) === key && ok(x[keys[i]])) return x[keys[i]];
    for (i = 0; i < keys.length; i++) {
      var hit = deepFind(x[keys[i]], key, ok, (depth || 0) + 1);
      if (hit !== null) return hit;
    }
    return null;
  }
  function isText(v) { return typeof v === 'string' && v !== ''; }
  function isChats(v) {
    return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).some(function (k) { return Array.isArray(v[k]); });
  }
  function field(x, k) { return x ? str(x[k]) || str(x[k.toLowerCase()]) : ''; }

  /* user_data.json: comments (mine), each chat (mine where From is the account name), video browsing times */
  function parseTikTok(json) {
    var j = json && typeof json === 'object' ? json : {};
    var user = deepFind(j, 'username', isText), list = function (k) { return deepFind(j, k, Array.isArray) || []; };
    var comments = [];
    list('commentslist').forEach(function (c) {
      var t = stamp(field(c, 'Date'), 'UTC'), text = field(c, 'Comment');
      if (t !== null && text) comments.push({ t: t, who: ME, text: text });
    });
    var chats = [], all = deepFind(j, 'chathistory', isChats) || {};
    Object.keys(all).forEach(function (k) {
      if (!Array.isArray(all[k])) return;
      var msgs = [];
      all[k].forEach(function (m) {
        var t = stamp(field(m, 'Date'), 'UTC'), from = field(m, 'From'), text = field(m, 'Content');
        if (t !== null && from && text) msgs.push({ t: t, who: user && from === user ? ME : from, text: text });
      });
      if (msgs.length) chats.push(shape('tiktok', k.replace(/^chat history with\s*/i, '').replace(/:\s*$/, ''), byTime(msgs), user ? ME : null));
    });
    var out = shape('tiktok', '', byTime(comments), ME);
    out.chats = chats;
    out.watch = list('videolist').map(function (v) { return stamp(field(v, 'Date'), 'UTC'); })
      .filter(function (t) { return t !== null; }).sort(function (a, b) { return a - b; });
    return out;
  }

  /* ---------------------------------------------------------------- Snapchat */
  /* one saved chat message → {room, msg} or null. Only TEXT carries words: snaps, stickers, notes, shares and
     locations are skipped, not counted as empty messages. The older export split Sent / Received lists. */
  function snapMessage(m, key) {
    if (!m || typeof m !== 'object' || str(m['Media Type']).toUpperCase() !== 'TEXT') return null;
    var text = str(m.Content) || str(m.Text);
    var us = m['Created(microseconds)'];
    var t = finite(us) ? Math.floor(us / US_PER_MS) : stamp(m.Created, 'UTC');
    if (!text || t === null) return null;
    /* the older layout's list names say who sent; a friend's username that merely starts with "sent" does not */
    var legacy = OLD_LIST.test(key);
    var sent = m.IsSender === true || m.IsSender === 'true' || (m.IsSender === undefined && /^sent/i.test(key) && legacy);
    var other = str(m.From) || str(m.To) || key;
    var room = str(m['Conversation Title']) || (legacy ? str(m.To) || str(m.From) || key : key);
    return { room: room, msg: { t: t, who: sent ? ME : other, text: text } };
  }
  /* json/chat_history.json: {friend username: [messages]} → one conversation per friend or group title */
  var OLD_LIST = /^(?:sent|received)(?:[ _](?:saved[ _])?chat)?(?:[ _]history)?$/i;
  function parseSnapchat(json) {
    var j = json && typeof json === 'object' && !Array.isArray(json) ? json : {}, by = Object.create(null), order = [];
    Object.keys(j).forEach(function (key) {
      if (!Array.isArray(j[key])) return;
      j[key].forEach(function (m) {
        var hit = snapMessage(m, key);
        if (!hit) return;
        if (!by[hit.room]) { by[hit.room] = []; order.push(hit.room); }
        by[hit.room].push(hit.msg);
      });
    });
    return order.map(function (room) { return shape('snapchat', room, byTime(by[room]), ME); });
  }

  /* ---------------------------------------------------------------- X (Twitter) archive */
  /* "window.YTD.tweets.part0 = [...]" → {kind: 'tweets', data}. A file without the prefix is named by its file name. */
  function ytd(f) {
    var s = str(f && f.text), m = YTD_PREFIX.exec(s);
    var base = str(f && f.name).toLowerCase().replace(/^.*[\\\/]/, '').replace(/\.js(?:on)?$/, '').replace(/-part\d+$/, '');
    var data = JSON.parse((m ? s.slice(m[0].length) : s).replace(/;\s*$/, ''));
    return { kind: m ? m[1] : base.replace(/-/g, '_'), data: Array.isArray(data) ? data : [] };
  }
  function xAccount(list) {
    for (var i = 0; i < list.length; i++) {
      var a = list[i] && (list[i].account || list[i]);
      if (a && (typeof a.accountId === 'string' || finite(a.accountId))) return String(a.accountId);
    }
    return '';
  }
  /* own posts and replies; retweets are someone else's words */
  function xPosts(list) {
    var out = [];
    list.forEach(function (x) {
      var tw = x && (x.tweet || x), text = decode(str(tw && (tw.full_text || tw.text)));
      var t = stamp(tw && tw.created_at);
      if (t !== null && text && !RETWEET.test(text)) out.push({ t: t, who: ME, text: text });
    });
    return out;
  }
  /* one conversation per dmConversation; mine where senderId is the account */
  function xChats(list, account) {
    var out = [];
    list.forEach(function (x) {
      var c = x && (x.dmConversation || x), msgs = [];
      (c && Array.isArray(c.messages) ? c.messages : []).forEach(function (e) {
        var m = e && e.messageCreate, sender = m ? String(m.senderId || '') : '', text = m ? decode(str(m.text)) : '';
        var t = m ? stamp(m.createdAt) : null;
        if (t !== null && sender && text) msgs.push({ t: t, who: account && sender === account ? ME : sender, text: text });
      });
      if (msgs.length) out.push(shape('x', str(c.conversationId), byTime(msgs), account ? ME : null));
    });
    return out;
  }
  /* files: [{name, text}] of one archive (tweets*.js, direct-messages*.js, account.js) → posts first, then each DM */
  function parseX(files) {
    var parts = (files || []).map(ytd), account = '', posts = [], chats = [];
    parts.forEach(function (p) { if (p.kind === 'account' && !account) account = xAccount(p.data); });
    parts.forEach(function (p) {
      if (/^tweets?$/.test(p.kind)) posts = posts.concat(xPosts(p.data));
      else if (/^direct_messages/.test(p.kind)) chats = chats.concat(xChats(p.data, account));
    });
    return [shape('x', '', byTime(posts), ME)].concat(chats);
  }

  /* ---------------------------------------------------------------- blog */
  function tag(s, name) {
    var m = new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i').exec(s);
    return m ? m[1] : '';
  }
  function cleanText(x) {
    var s = x.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
    if (!/<[a-z\/!]/i.test(s)) s = decode(s);   /* entity-escaped HTML: unescape once, then drop the tags */
    return plain(s);
  }
  /* RSS 2.0 or Atom: every post is mine. room: the blog's address (kept only as part of a hash) */
  function parseBlog(xml) {
    var s = str(xml);
    if (!FEED.test(s)) return shape('blog', '', [], ME);
    var parts = s.split(ITEM_SPLIT), head = parts[0];
    var link = /<link[^>]*href="([^"]*)"/i.exec(head);
    var room = cleanText(tag(head, 'link')) || (link ? link[1] : '') || cleanText(tag(head, 'title'));
    var msgs = [];
    parts.slice(1).forEach(function (item) {
      var when = tag(item, 'pubDate') || tag(item, 'published') || tag(item, 'updated') || tag(item, 'dc:date');
      var body = tag(item, 'content:encoded') || tag(item, 'description') || tag(item, 'content') || tag(item, 'summary');
      var t = stamp(cleanText(when)), text = cleanText(body);
      if (t !== null && text) msgs.push({ t: t, who: ME, text: text });
    });
    return shape('blog', room, byTime(msgs), ME);
  }

  /* ---------------------------------------------------------------- whole files → conversations */
  function filled(list) { return list.filter(function (u) { return u && u.messages && u.messages.length > 0; }); }
  function eachJson(list, fn) {
    var out = [];
    list.forEach(function (f) { out = out.concat(fn(JSON.parse(f.text))); });
    return out;
  }

  /* src + [{name, text}] of one group (one file, one Meta thread split over message_N.json, or one X archive) →
     conversations with messages. Bad JSON throws. */
  function units(src, files) {
    var list = files || [], out = [];
    if (src === 'youtube') return filled([parseYouTube(list)]);
    if (src === 'blog') return filled(list.map(function (f) { return parseBlog(f.text); }));
    if (src === 'tiktok') return filled(eachJson(list, function (j) { var r = parseTikTok(j); return [r].concat(r.chats); }));
    if (src === 'snapchat') return filled(eachJson(list, parseSnapchat));
    if (src === 'x') return filled(parseX(list));
    if (src !== 'instagram' && src !== 'facebook') return [];
    var thread = null;
    list.forEach(function (f) {
      var r = parseMeta(JSON.parse(f.text), src);
      if (r.me) out.push(r); else thread = thread ? mergeThread(thread, r) : r;
    });
    return filled(thread ? [thread].concat(out) : out);
  }

  /* ---------------------------------------------------------------- export ZIPs */
  function zipMeta(zipName, entries, hint) {
    var base = str(zipName).toLowerCase().replace(/^.*[\\\/]/, '');
    if (/^facebook/.test(base)) return 'facebook';
    if (/^instagram/.test(base)) return 'instagram';
    for (var i = 0; i < entries.length; i++) {
      var n = str(entries[i] && entries[i].name).toLowerCase();
      if (/^your_facebook_activity\//.test(n)) return 'facebook';
      if (/^your_instagram_activity\//.test(n)) return 'instagram';
    }
    return hint === 'facebook' || hint === 'instagram' ? hint : null;
  }
  function entryKind(n, meta) {
    if (Z_META_THREAD.test(n)) return { src: meta, kind: 'whole', key: 'meta:' + n.replace(/\/message_\d+\.json$/, '') };
    if (Z_THREADS.test(n)) return { src: 'instagram', kind: 'whole', key: 'threads:' + n };
    if (Z_TIKTOK.test(n)) return { src: 'tiktok', kind: 'whole', key: 'tiktok:' + n };
    if (Z_SNAPCHAT.test(n)) return { src: 'snapchat', kind: 'whole', key: 'snapchat:' + n };
    if (Z_X.test(n)) return { src: 'x', kind: 'whole', key: 'x' };   /* one group: the DMs need account.js */
    if (Z_WATCH.test(n) || (Z_YT_PATH.test(n) && Z_YT_FILE.test(n))) return { src: 'youtube', kind: 'whole', key: 'youtube' };
    if (Z_USAGE.test(n)) return { src: 'screentime', kind: 'usage', key: 'usage:' + n };
    if (Z_CHAT_TEXT.test(n)) return { src: null, kind: 'text', key: 'text:' + n };
    return null;
  }
  /* entries from RORZip.list → {groups:[{src, kind: whole|usage|text, entries}], big}. Media is never picked.
     hint: the rorlabs/sns folder the ZIP came from. max: entries larger than this are skipped and counted in big. */
  function zipPlan(zipName, entries, hint, max) {
    var limit = max > 0 ? max : MAX_ENTRY, list = entries || [], meta = zipMeta(zipName, list, hint);
    var groups = [], at = Object.create(null), big = 0;   /* keys come from entry names */
    list.forEach(function (e) {
      var k = entryKind(str(e && e.name).toLowerCase(), meta);
      if (!k) return;
      if (e.size > limit) { big++; return; }
      if (at[k.key] === undefined) { at[k.key] = groups.length; groups.push({ src: k.src, kind: k.kind, entries: [] }); }
      groups[at[k.key]].entries.push(e);
    });
    return { groups: groups, big: big };
  }

  P.ME = ME;
  P.stamp = stamp;
  P.fixMeta = fixMeta;
  P.parseMeta = parseMeta;
  P.parseYouTube = parseYouTube;
  P.parseTikTok = parseTikTok;
  P.parseSnapchat = parseSnapchat;
  P.parseX = parseX;
  P.parseBlog = parseBlog;
  P.units = units;
  P.zipPlan = zipPlan;
  return P;
});
