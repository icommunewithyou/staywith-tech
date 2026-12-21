/* staywith.tech — Mind & relationships: chat export parsers. Text in, messages out. Nothing here touches the page,
   storage or the network, so the same file runs in the page (window.RORMindParse) and in the Node tests.

   A message is {t, who, text}. t is epoch ms built from the wall-clock time printed in the file (the device's local
   time zone), so new Date(t).getHours() is the hour the file shows. who and text exist only while parsing: the
   caller turns them into numbers and drops them.

   WhatsApp ("Export chat", without media) is the one chat-text export here. Android writes
   "12/31/23, 9:05 PM - Name: text"; iOS writes "[12/31/23, 9:05:12 PM] Name: text" with U+200E marks. Both may use
   a 24-hour clock, a four-digit year, a narrow no-break space before AM/PM, dots ("31.12.23") or ISO dates. Dates
   with slashes are read month first, as U.S. phones write them; a first number over 12 means day first, and from
   then on the whole file is read day first. Dotted dates are day first.

   Parsers are stateful (push / end) so a big export can be read chunk by chunk with the same result as one pass.
   detect() returns the source id or null. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RORMindParse = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DEFAULT_CHUNK = 1 << 20;
  var DETECT_HEAD = 2048;
  var MAX_NAME_LENGTH = 60;
  var MONTHS_IN_YEAR = 12;
  var HOURS_12 = 12;
  var CENTURY = 2000;

  var BOM = /^\uFEFF/;
  var LRM = '\u200E';
  var LEADING_MARKS = /^[\u200E\u200F\u202A-\u202E]+/;
  var MARKS_AND_SPACE = /^[\u200E\u200F\u202A-\u202E\s]+|[\u200E\u200F\u202A-\u202E\s]+$/g;

  /* a, separator, b, c (date parts), hour, minute, a/p, rest */
  var DATE = '(\\d{1,4})([\\/.\\-])(\\d{1,2})\\2(\\d{2,4}),?\\s';
  var TIME = '(\\d{1,2}):(\\d{2})(?::\\d{2})?(?:[\\s\\u202F\\u00A0]?([AaPp])\\.?\\s?[Mm]\\.?)?';
  var WA_ANDROID = new RegExp('^' + DATE + TIME + '\\s[-\\u2013]\\s(.*)$');
  var WA_IOS = new RegExp('^\\[' + DATE + TIME + '\\]\\s(.*)$');

  /* "Name changed the subject ...", "Name added Name": system lines that happen to hold a colon */
  var NAME_LOOKS_LIKE_SENTENCE = /["\u201C\u201D]|\s(?:changed|added|removed|joined|left|created|deleted|turned|pinned)\b/;
  var EDITED = /\s*<This message was edited>$/;

  /* whole-message placeholders and system notes that carry no words of the person */
  var PLACEHOLDERS = [
    /^<Media omitted>$/i, /(?:^|\s)(?:image|video|audio|sticker|GIF|document|Contact card|photo) omitted$/i,
    /^<attached: [^>]*>$/i, /\(file attached\)$/i, /^<View once [a-z ]+ omitted>$/i,
    /^This message was deleted\.?$/i, /^You deleted this message\.?$/i, /^Waiting for this message/i,
    /^null$/, /^POLL:/, /^Location: https?:\/\//i, /^live location shared$/i,
    /^Missed (?:group )?(?:voice|video) call/i, /^Messages and calls are end-to-end encrypted/i
  ];

  function fullYear(c) { var y = Number(c); return c.length <= 2 ? CENTURY + y : y; }

  /* [y, month 1-12, day] or null. order: 'mdy' or 'dmy', used when the numbers do not decide */
  function ymd(a, sep, b, c, order) {
    var x = Number(a), y = Number(b);
    if (a.length === 4) return valid(x, y, Number(c));
    var dayFirst = x > MONTHS_IN_YEAR || (y <= MONTHS_IN_YEAR && (order === 'dmy' || (!order && sep === '.')));
    return dayFirst ? valid(fullYear(c), y, x) : valid(fullYear(c), x, y);
  }
  function valid(y, m, d) { return m >= 1 && m <= MONTHS_IN_YEAR && d >= 1 && d <= 31 ? [y, m, d] : null; }

  function toEpoch(date, ap, h, mi) {
    var hour = Number(h);
    if (ap) hour = hour % HOURS_12 + (ap.toLowerCase() === 'p' ? HOURS_12 : 0);
    return new Date(date[0], date[1] - 1, date[2], hour, Number(mi)).getTime();
  }

  function isPlaceholder(text) {
    var t = text.replace(MARKS_AND_SPACE, '');
    if (t === '') return true;
    for (var i = 0; i < PLACEHOLDERS.length; i++) if (PLACEHOLDERS[i].test(t)) return true;
    return false;
  }

  /* "name: text" → {who, text}, or null when the rest is a system line */
  function splitSender(rest) {
    var idx = rest.indexOf(': ');
    if (idx <= 0) return null;
    var who = rest.slice(0, idx).replace(MARKS_AND_SPACE, '');
    if (!who || who.length > MAX_NAME_LENGTH || NAME_LOOKS_LIKE_SENTENCE.test(who)) return null;
    return { who: who, text: rest.slice(idx + 2) };
  }

  /* a dated line → event, or null when the line is not dated. st.order turns to 'dmy' once a day over 12 leads. */
  function datedLine(line, st) {
    var m = WA_IOS.exec(line) || WA_ANDROID.exec(line);
    if (!m) return null;
    if (m[1].length < 4 && m[2] === '/' && Number(m[1]) > MONTHS_IN_YEAR) st.order = 'dmy';
    var date = ymd(m[1], m[2], m[3], m[4], st.order);
    if (!date) return null;
    var sender = splitSender(m[8]);
    /* iOS starts system notes and attachments with a U+200E mark, even under a sender name */
    if (!sender || sender.text.charAt(0) === LRM) return { type: 'system' };
    return { type: 'msg', t: toEpoch(date, m[7], m[5], m[6]), who: sender.who, text: sender.text };
  }

  function cleanRoomName(fileName) {
    return String(fileName || '')
      .replace(/^.*[\\/]/, '')
      .replace(/\.(txt|zip)$/i, '')
      .replace(/^WhatsApp Chat(?: with| -)?\s*/i, '')
      .replace(/^\s+|\s+$/g, '');
  }

  function createParser(room, opts) {
    var onMessage = opts && typeof opts.onMessage === 'function' ? opts.onMessage : null;
    var order = opts && (opts.order === 'mdy' || opts.order === 'dmy') ? opts.order : null;
    var st = { seen: false, cur: null, carry: '', first: true, order: order };
    var messages = [];
    var names = [];
    var known = Object.create(null);

    function flush() {
      var cur = st.cur;
      st.cur = null;
      if (!cur) return;
      var text = cur.text.replace(/\s+$/, '').replace(EDITED, '');
      if (isPlaceholder(text)) return;
      var msg = { t: cur.t, who: cur.who, text: text };
      if (onMessage) onMessage(msg); else messages.push(msg);
      if (!known[cur.who]) { known[cur.who] = true; names.push(cur.who); }
    }

    function handle(raw) {
      var line = raw.replace(/\r$/, '').replace(LEADING_MARKS, '');
      var ev = datedLine(line, st);
      if (ev) {
        st.seen = true;
        flush();
        if (ev.type === 'msg') st.cur = { t: ev.t, who: ev.who, text: ev.text };
        return;
      }
      if (st.seen && st.cur) st.cur.text += '\n' + line;
    }

    return {
      push: function (chunk) {
        var s = st.carry + chunk;
        if (st.first && s.length) { s = s.replace(BOM, ''); st.first = false; }
        var lines = s.split('\n');
        st.carry = lines.pop();
        for (var i = 0; i < lines.length; i++) handle(lines[i]);
      },
      end: function () {
        if (st.carry !== '') handle(st.carry);
        st.carry = '';
        flush();
        return { source: 'whatsapp', room: room, names: names.slice(), messages: messages.slice() };
      }
    };
  }

  /* opts.onMessage(msg): each finished message is handed over and not stored, so end() returns messages: [].
     opts.order: 'mdy' or 'dmy' when the caller already knows how the file writes dates (see dateOrder). */
  function createWhatsAppParser(fileName, opts) {
    if (fileName && typeof fileName === 'object') { opts = fileName; fileName = ''; }
    return createParser(cleanRoomName(fileName), opts);
  }

  function parseWhatsApp(text, fileName, opts) {
    var p = createWhatsAppParser(fileName, opts);
    p.push(String(text));
    return p.end();
  }

  /* split on line boundaries; every piece but the last ends with a newline */
  function chunks(text, size) {
    var n = size > 0 ? size : DEFAULT_CHUNK;
    var out = [];
    var pos = 0;
    while (pos < text.length) {
      var nl = text.indexOf('\n', pos + n - 1);
      if (nl < 0) { out.push(text.slice(pos)); break; }
      out.push(text.slice(pos, nl + 1));
      pos = nl + 1;
    }
    return out;
  }

  function headLines(head) {
    return String(head || '').replace(BOM, '').slice(0, DETECT_HEAD).split(/\r?\n/);
  }

  /* 'dmy' or 'mdy' when some slash date in the text settles it, else null */
  function dateOrder(text) {
    var lines = String(text || '').split(/\r?\n/);
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(LEADING_MARKS, ''), m = WA_IOS.exec(line) || WA_ANDROID.exec(line);
      if (!m || m[2] !== '/' || m[1].length === 4) continue;
      if (Number(m[1]) > MONTHS_IN_YEAR) return 'dmy';
      if (Number(m[3]) > MONTHS_IN_YEAR) return 'mdy';
    }
    return null;
  }

  function detectText(lines) {
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(LEADING_MARKS, '');
      if (WA_ANDROID.test(line) || WA_IOS.test(line)) return 'whatsapp';
    }
    return null;
  }

  /* Export files whose name alone is enough; anything else must show its kind in the first 2KB. */
  var META_INBOX_NAME = /(?:^|[\\/])messages[\\/](?:inbox|e2ee_cutover|archived_threads)[\\/][^\\/]+[\\/]message_\d+\.json$/i;
  var TIKTOK_NAME = /(?:^|[\\/])user_data(?:_tiktok)?\.json$/i;
  var WATCH_NAME = /(?:^|[\\/])watch-history\.(?:json|html)$/i;
  var USAGE_NAME = /(?:^|[\\/])screentime[\\/]\d{4}-\d{2}\.json$/i;
  var SNAPCHAT_NAME = /(?:^|[\\/])chat_history\.json$/i;
  var X_NAME = /(?:^|[\\/])(?:tweets?|direct-messages(?:-group)?)(?:-part\d+)?\.js$/i;
  var FEED_HEAD = /<rss[\s>]|<feed[\s>]/i;
  var THREADS_HEAD = /"text_post_app_\w+"\s*:/;
  var META_HEAD = /"(?:sender_name|participants)"\s*:/;
  var TIKTOK_HEAD = /"(?:Video Browsing History|Direct Messages?|ProfileMap|Profile Information|Your Activity|Watch History|CommentsList)"\s*:/;
  var YOUTUBE_HEAD = /"header"\s*:\s*"YouTube|"products"\s*:\s*\[\s*"YouTube|(?:Comment|Live Chat) Create Timestamp|<title>[^<]*YouTube/i;
  var USAGE_HEAD = /"days"\s*:\s*\{\s*"\d{4}-\d{2}-\d{2}"/;
  var SNAPCHAT_HEAD = /"(?:IsSender|Media Type|Conversation Title)"\s*:/;
  var X_HEAD = /window\.YTD\.(?:tweets?|direct_messages(?:_group)?|account)\.part\d+\s*=/;

  /* which Meta service: the path says, else the folder the file sits in, else Instagram */
  function metaSource(n, hint) {
    if (/facebook|messenger/.test(n)) return 'facebook';
    if (/instagram/.test(n)) return 'instagram';
    return hint === 'facebook' || hint === 'instagram' ? hint : 'instagram';
  }

  function detectHead(n, h, hint) {
    if (FEED_HEAD.test(h)) return 'blog';
    if (USAGE_HEAD.test(h)) return 'screentime';
    if (X_HEAD.test(h)) return 'x';
    if (SNAPCHAT_HEAD.test(h)) return 'snapchat';
    if (THREADS_HEAD.test(h)) return 'instagram';
    if (META_HEAD.test(h)) return metaSource(n, hint);
    if (TIKTOK_HEAD.test(h)) return 'tiktok';
    if (YOUTUBE_HEAD.test(h)) return 'youtube';
    return null;
  }

  /* file name (a path is fine) + first 2KB → source id or null: whatsapp, instagram, facebook, youtube, tiktok,
     blog, screentime, snapchat, x. hint: the rorlabs/sns folder the file came from, used only to tell Instagram
     from Facebook. */
  function detect(name, head, hint) {
    var n = String(name || '').toLowerCase();
    var h = String(head || '').replace(BOM, '').slice(0, DETECT_HEAD);
    var byText = detectText(headLines(h));
    if (byText) return byText;
    if (/whatsapp/.test(n)) return 'whatsapp';
    if (META_INBOX_NAME.test(n)) return metaSource(n, hint);
    if (TIKTOK_NAME.test(n)) return 'tiktok';
    if (WATCH_NAME.test(n)) return 'youtube';
    if (USAGE_NAME.test(n)) return 'screentime';
    if (SNAPCHAT_NAME.test(n)) return 'snapchat';
    if (X_NAME.test(n)) return 'x';
    return detectHead(n, h, hint);
  }

  return {
    detect: detect,
    chunks: chunks,
    dateOrder: dateOrder,
    parseWhatsApp: parseWhatsApp,
    createWhatsAppParser: createWhatsAppParser
  };
});
