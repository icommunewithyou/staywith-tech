/* staywith.tech — reminders for social media exports (Mind & relationships). Pure logic, no page, no storage, no network.

   RORMindRemind.due(lastBySource, consent, today, opt) -> [{src, days}]
     lastBySource  {src: epoch ms of the last import}  (page key ror-mind-last)
     consent       {sources:{whatsapp:true,…}}            (page key ror-mind-consent)
     today         epoch ms or Date
     opt           {takeout: epoch ms the person set up the Takeout schedule, native: true when the app collects screentime}
   A source is due when more than its cadence of days passed since the last import (day 30 is quiet, day 31 is due).
   A source switched on and never imported is due at once, with days = null. screentime is left out when opt.native.
   YouTube: from day 351 after opt.takeout (the schedule lasts a year) {src:'youtube', renew:true, days} is added.
   RORMindRemind.ics(consent, today, opt) -> string  RFC 5545 calendar, CRLF line ends, one repeating event per source.
   The same two functions are also set on window.RORMind as RORMind.due and RORMind.ics when that object exists. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.RORMindRemind = api;
    if (root.RORMind) { root.RORMind.due = api.due; root.RORMind.ics = api.ics; }
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY = 86400000;
  var RENEW_DAY = 351;
  var HOME = 'https://staywith.tech/';
  var LIST = [
    { id: 'whatsapp', every: 30, title: 'Export your WhatsApp chats' },
    { id: 'instagram', every: 30, title: 'Download your Instagram and Threads data' },
    { id: 'facebook', every: 30, title: 'Download your Facebook data' },
    { id: 'snapchat', every: 30, title: 'Download your Snapchat data' },
    { id: 'x', every: 30, title: 'Download your X archive' },
    { id: 'youtube', every: 60, title: 'Download your YouTube data' },
    { id: 'tiktok', every: 30, title: 'Download your TikTok data' },
    { id: 'blog', every: 30, title: 'Save your blog feed' },
    { id: 'screentime', every: 7, title: 'Screenshot your weekly screen time',
      what: 'Take a screenshot of your phone\'s weekly screen time and add it on staywith.tech. ' +
        'iPhone: Settings > Screen Time > See All App & Website Activity > Week. ' +
        'Android: Settings > Digital Wellbeing & parental controls. ' }
  ];

  function ms(t) { return t instanceof Date ? t.getTime() : t; }
  function finite(v) { return typeof v === 'number' && isFinite(v); }
  function on(consent, id) {
    var s = consent && consent.sources;
    return !!s && typeof s === 'object' && s[id] === true;
  }
  function skip(item, opt) { return item.id === 'screentime' && !!(opt && opt.native); }

  function due(lastBySource, consent, today, opt) {
    var now = ms(today), last = lastBySource || {}, out = [], renew = null;
    LIST.forEach(function (item) {
      if (!on(consent, item.id) || skip(item, opt)) return;
      var at = last[item.id];
      if (!finite(at)) { out.push({ src: item.id, days: null }); return; }
      var days = Math.max(0, Math.floor((now - at) / DAY));
      if (days > item.every) out.push({ src: item.id, days: days });
    });
    if (on(consent, 'youtube') && opt && finite(opt.takeout)) {
      var d = Math.max(0, Math.floor((now - opt.takeout) / DAY));
      if (d >= RENEW_DAY) renew = { src: 'youtube', renew: true, days: d };
    }
    if (renew) out.push(renew);
    return out;
  }

  /* ---------------------------------------------------------------- the calendar file */
  function two(n) { return (n < 10 ? '0' : '') + n; }
  function stamp(d, hh, mm) {
    return d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + 'T' + two(hh) + two(mm) + '00';
  }
  function escapeText(s) {
    return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  function octets(cp) { return cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4; }
  /* lines of at most 75 octets; a continuation starts with one space. Never cuts inside a character. */
  function fold(line) {
    var out = '', used = 0, limit = 75, i = 0, ch, cp, n;
    while (i < line.length) {
      cp = line.codePointAt(i);
      ch = String.fromCodePoint(cp);
      n = octets(cp);
      if (used + n > limit) { out += '\r\n '; used = 1; limit = 75; }
      out += ch; used += n; i += ch.length;
    }
    return out;
  }
  function eventLines(item, now, start) {
    var first = new Date(start.getFullYear(), start.getMonth(), start.getDate() + item.every);
    var made = new Date(now);
    var utc = made.getUTCFullYear() + two(made.getUTCMonth() + 1) + two(made.getUTCDate()) + 'T' +
      two(made.getUTCHours()) + two(made.getUTCMinutes()) + two(made.getUTCSeconds()) + 'Z';
    return [
      'BEGIN:VEVENT',
      'UID:ror-mind-' + item.id + '@staywith.tech',
      'DTSTAMP:' + utc,
      'DTSTART:' + stamp(first, 9, 0),
      'DTEND:' + stamp(first, 9, 15),
      'RRULE:FREQ=DAILY;INTERVAL=' + item.every,
      'SUMMARY:' + escapeText(item.title),
      'DESCRIPTION:' + escapeText((item.what || 'Put the exported file in your rorlabs/sns folder. ') + HOME),
      'URL:' + HOME,
      'END:VEVENT'
    ];
  }
  function ics(consent, today, opt) {
    var now = ms(today), start = new Date(now);
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//staywith.tech//SNS reminders//EN', 'CALSCALE:GREGORIAN'];
    LIST.forEach(function (item) {
      if (!on(consent, item.id) || skip(item, opt)) return;
      lines = lines.concat(eventLines(item, now, start));
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  return { due: due, ics: ics, fold: fold, escapeText: escapeText, LIST: LIST, RENEW_DAY: RENEW_DAY };
});
