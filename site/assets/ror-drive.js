/* StayWith: driving records (2026-12-10).
   A drive is recorded by the Stay With app, not by the web: a web page cannot read speed once the screen is off. The app
   writes one line a second, a time and a speed, and nothing about where. This file turns those lines into counts, keeps
   the counts on this device (localStorage 'ror-drive') and sends nothing anywhere. On the web it only says so.
   The rule values: 11 and 7.5 km/h a second are the hard-acceleration and hard-deceleration values of the Korea
   Transportation Safety Authority's tachograph analysis (eTAS) as cited in published papers; they were written for
   commercial vehicles and are stricter than what U.S. insurers are reported to use for braking. The other values (5 km/h,
   130 km/h, the 3-second and 40 km/h limits) are this site's own. The counts are this site's own rule, not an insurer's. */
(function (root) {
  'use strict';
  var RULES = {
    ACCEL_KMH_S: 11,      /* speed rising faster than this in a second: hard acceleration */
    BRAKE_KMH_S: 7.5,     /* speed falling faster than this in a second: hard braking */
    START_KMH: 5,         /* a hard acceleration that begins at or under this speed is a hard start */
    SPEED_KMH: 130,       /* about 80 mph; the limit of the road is not known, because where you are is not read */
    GAP_MS: 3000,         /* two samples further apart than this are not compared */
    REPEAT_MS: 3000,      /* the same kind of event within this time of the last one is the same event */
    GLITCH_KMH_S: 40,     /* a change faster than this is a bad reading, not driving */
    NIGHT_FROM: 22, NIGHT_TO: 4,
    MAX_TRIPS: 200
  };
  var KMH = 3.6, MIN_MS = 60000, WEEK_MS = 7 * 86400000, EPS = 1e-6;   /* EPS: a change of exactly the rule value is not over it, whatever the arithmetic leaves behind */

  function finite(v) { return typeof v === 'number' && isFinite(v); }
  function localHour(t) { return new Date(t).getHours(); }
  function isNight(h) { return h >= RULES.NIGHT_FROM || h < RULES.NIGHT_TO; }
  function round1(v) { return Math.round(v * 10) / 10; }

  function clean(samples) {
    if (!Array.isArray(samples)) return [];
    return samples.filter(function (s) { return s && finite(s.t) && finite(s.v) && s.v >= 0; })
      .slice().sort(function (a, b) { return a.t - b.t; });
  }

  /* one drive's samples ({t: ms, v: m/s}) → its counts; null when there is nothing to read */
  function detect(samples, hourOf) {
    var s = clean(samples), hour = hourOf || localHour;
    if (s.length < 2) return null;
    var metres = 0, ms = 0, nightMs = 0, fastMs = 0, top = 0;
    var count = { accel: 0, brake: 0, start: 0 }, seen = { accel: -Infinity, brake: -Infinity, start: -Infinity };
    function mark(kind, t) { if (t - seen[kind] > RULES.REPEAT_MS) count[kind] += 1; seen[kind] = t; }
    for (var i = 1; i < s.length; i++) {
      var a = s[i - 1], b = s[i], dt = b.t - a.t;
      if (dt <= 0 || dt > RULES.GAP_MS) continue;
      var rate = (b.v - a.v) * KMH / (dt / 1000);
      if (Math.abs(rate) > RULES.GLITCH_KMH_S) continue;
      metres += (a.v + b.v) / 2 * (dt / 1000);
      ms += dt;
      if (isNight(hour(a.t))) nightMs += dt;
      if (b.v * KMH > RULES.SPEED_KMH) fastMs += dt;
      if (b.v * KMH > top) top = b.v * KMH;
      if (a.v * KMH > top) top = a.v * KMH;
      if (rate > RULES.ACCEL_KMH_S + EPS) mark(a.v * KMH <= RULES.START_KMH ? 'start' : 'accel', b.t);
      else if (rate < -RULES.BRAKE_KMH_S - EPS) mark('brake', b.t);
    }
    return {
      at: s[0].t, km: round1(metres / 1000), minutes: Math.round(ms / MIN_MS), nightMinutes: Math.round(nightMs / MIN_MS),
      hardAccel: count.accel, hardBrake: count.brake, hardStart: count.start,
      speedingMinutes: Math.round(fastMs / MIN_MS), topKmh: Math.round(top)
    };
  }

  /* the saved list with new drives added: newest first, no drive twice, at most MAX_TRIPS */
  function addTrips(stored, trips) {
    var have = {}, out = [];
    (Array.isArray(stored) ? stored : []).concat(Array.isArray(trips) ? trips : []).forEach(function (t) {
      if (!t || typeof t.id !== 'string' || have[t.id]) return;
      have[t.id] = true; out.push(t);
    });
    return out.sort(function (a, b) { return b.at - a.at; }).slice(0, RULES.MAX_TRIPS);
  }

  /* the last seven days added up; null when there was no drive */
  function weekStats(trips, now) {
    var w = (Array.isArray(trips) ? trips : []).filter(function (t) { return t && finite(t.at) && t.at <= now && now - t.at < WEEK_MS; });
    if (!w.length) return null;
    function sum(k) { return w.reduce(function (n, t) { return n + (finite(t[k]) ? t[k] : 0); }, 0); }
    return { drives: w.length, km: round1(sum('km')), hardAccel: sum('hardAccel'), hardBrake: sum('hardBrake'), hardStart: sum('hardStart'), speedingMinutes: sum('speedingMinutes') };
  }

  var API = { RULES: RULES, detect: detect, addTrips: addTrips, weekStats: weekStats };

  /* ---- the page part: only inside the app is there a recorder to talk to ---- */
  (function page() {
    var win = typeof window !== 'undefined' ? window : null;
    if (!win || !win.document) return;
    var doc = win.document, KEY = 'ror-drive', HITS_KEY = 'ror-drive-hits', MAX_HITS = 500, AUTO_MIN_KMH = 25, KM_TO_MI = 0.621371;
    var busy = false, pill = null, chip = null;
    var TXT = {
      start: 'Start a drive', end: 'End drive', autoOn: 'Auto-start: on', autoOff: 'Auto-start: off',
      noStart: 'The drive could not be started. Allow location for Stay With and try again.',
      noAuto: 'Automatic start needs location set to “Allow all the time” (iPhone: “Always”) and physical activity allowed for Stay With.',
      noSave: 'This drive could not be saved on this phone. It will be tried again.',
      saved: function (d) { return 'Drive saved: ' + Math.round(d.km * KM_TO_MI) + ' mi, ' + d.minutes + ' min'; }
    };
    var BTN_CSS = 'position:fixed;left:16px;z-index:55;border:0;border-radius:var(--radius-btn,10px);box-shadow:0 10px 30px rgba(0,0,0,.3);cursor:pointer;';
    var PILL_CSS = BTN_CSS + 'bottom:76px;padding:12px 18px;background:#141414;color:#fff;font:600 14px/1 inherit';
    var CHIP_CSS = BTN_CSS + 'bottom:124px;padding:8px 14px;background:#fff;color:#141414;font:600 12px/1 inherit';

    function rec() { var C = win.Capacitor; return (C && C.Plugins && C.Plugins.DriveRecorder) || null; }
    function toast(m) { var L = win.RORLabs; if (L && L._ && L._.toast) L._.toast(m); }
    function readList(key) { try { var v = JSON.parse(win.localStorage.getItem(key)); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
    function read() { return readList(KEY); }
    /* a hotspot passed on a drive: the app says which point and when, nothing else */
    function hitsOf(trip) {
      return (Array.isArray(trip.hits) ? trip.hits : []).filter(function (h) { return h && finite(h.id) && finite(h.t); })
        .map(function (h) { return { id: h.id, at: h.t }; });
    }

    /* finished drives wait in the app until this page has saved their counts; only then is the app told to drop them.
       A drive the app started by itself that never reached AUTO_MIN_KMH was a walk or a ride, and is not kept. */
    function collect() {
      var r = rec();
      if (!r) return Promise.resolve([]);
      return r.takeTrips().then(function (res) {
        var got = (res && Array.isArray(res.trips)) ? res.trips : [];
        if (!got.length) return [];
        var made = [], hits = [];
        got.forEach(function (t) {
          var d = detect(t.samples);
          if (!d || (t.auto && d.topKmh < AUTO_MIN_KMH)) return;
          var h = hitsOf(t);
          d.id = String(t.id); d.hotspots = h.length; if (t.auto) d.auto = true;
          made.push(d); hits = hits.concat(h);
        });
        try {
          win.localStorage.setItem(KEY, JSON.stringify(addTrips(read(), made)));
          if (hits.length) win.localStorage.setItem(HITS_KEY, JSON.stringify(readList(HITS_KEY).concat(hits).slice(-MAX_HITS)));
        } catch (e) { toast(TXT.noSave); return []; }
        return r.ack({ ids: got.map(function (t) { return String(t.id); }) }).then(function () { return made; });
      });
    }
    function paint(s) {
      var on = !!(s && s.recording), auto = !!(s && s.auto);
      if (pill) { pill.textContent = on ? TXT.end : TXT.start; pill.setAttribute('data-on', on ? '1' : ''); }
      if (chip) { chip.textContent = auto ? TXT.autoOn : TXT.autoOff; chip.setAttribute('data-on', auto ? '1' : ''); }
    }
    function refresh() { var r = rec(); if (!r) return Promise.resolve(); return r.status().then(paint); }
    function guarded(job, onFail) {
      if (busy) return;
      busy = true;
      job().then(refresh, function () { if (onFail) onFail(); return refresh(); })
        .then(function () { busy = false; }, function () { busy = false; });
    }
    function tap() {
      var r = rec(), on = pill.getAttribute('data-on') === '1';
      if (!r) return;
      guarded(function () {
        return on ? r.stop().then(collect).then(function (made) { if (made.length) toast(TXT.saved(made[0])); }) : r.start();
      }, function () { if (!on) toast(TXT.noStart); });
    }
    function tapAuto() {
      var r = rec(), want = chip.getAttribute('data-on') !== '1';
      if (!r) return;
      guarded(function () {
        return r.setAuto({ on: want }).then(function (res) { if (want && !(res && res.on)) toast(TXT.noAuto); });
      }, function () { if (want) toast(TXT.noAuto); });
    }
    function button(cls, css, fn) {
      var b = doc.createElement('button');
      b.type = 'button'; b.className = cls; b.style.cssText = css; b.onclick = fn;
      doc.body.appendChild(b);
      return b;
    }
    function mount() {
      if (!rec() || pill) return;
      pill = button('dr-pill', PILL_CSS, tap);
      chip = button('dr-auto', CHIP_CSS, tapAuto);
      paint(null);
      collect().then(refresh, refresh);
      doc.addEventListener('visibilitychange', function () { if (doc.visibilityState === 'visible') collect().then(refresh, refresh); });
    }

    API.available = function () { return !!rec(); };
    API.trips = read;
    API.week = function (now) { return weekStats(read(), now); };
    /* the hotspot points the app compares positions with while a drive is recorded: [id, lat, lon, radius in metres].
       An empty list turns the counting off. The weekly summary calls this when its hotspot switch changes. */
    API.setHotspots = function (points, radiusM) {
      var r = rec();
      if (!r || !r.setHotspots) return Promise.resolve();
      var list = (Array.isArray(points) ? points : []).filter(function (p) { return p && finite(p[0]) && finite(p[2]) && finite(p[3]); })
        .map(function (p) { return [p[0], p[2], p[3], finite(p[8]) ? p[8] : radiusM]; });
      return r.setHotspots({ points: list });
    };
    API.takeHits = function () { return readList(HITS_KEY); };
    API.clearHits = function () { try { win.localStorage.removeItem(HITS_KEY); } catch (e) { /* nothing was stored */ } };
    /* "delete everything": the saved counts, and whatever the app still holds */
    API.wipe = function () {
      try { win.localStorage.removeItem(KEY); win.localStorage.removeItem(HITS_KEY); } catch (e) { /* nothing was stored */ }
      var r = rec();
      return r && r.clear ? r.clear().then(refresh, function () { /* the app keeps nothing readable either way */ }) : Promise.resolve();
    };
    mount();
  })();

  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.RORDrive = API;
})(typeof self !== 'undefined' ? self : this);
