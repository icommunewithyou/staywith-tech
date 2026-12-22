/* staywith.tech — mind & relationships from social media records, keeping the daily numbers in step across one person's
   devices (ported from rorlabs.ai, spec 7-1). English page.
   Off until the person turns it on in the consent screen with their passphrase. Each device locks only the numbers it
   made itself (rows, screen-time rows, the chosen-me and close-friend hashes, the account salt) with a key made from the
   ID and passphrase (PBKDF2-SHA256 250,000 rounds, AES-GCM 256) and puts them in its own slot on the server
   (api/sns-sync.js). It takes the other slots of the account, opens them here and keeps them apart ('mind-others'), so
   nothing ping-pongs between devices: they are merged only when the measures are made. The server cannot open a slot.

   What is kept here:
     ls 'ror-mind-dev'        16 random letters and digits: this device's slot number (never a name)
     sealed 'mind-sync'       [{raw, since, meAt, meHash, sig, skipped, full, gone}] the key, sealed under the vault key;
                              since = the server's time when this device turned it on, sent with each upload: after
                              "Delete from all devices" on any device the server answers 'off' to a device turned on before
                              it, which then forgets its sync state here (its own numbers stay)
     sealed 'mind-others'     [{dev, at, salt, rows, useRows}] the other devices' numbers, sealed under the vault key
   Merging: chat rows by (source, conversation, day), the fuller day wins (RORMind.upsert); screen time by (device, day),
   added up across devices; who-I-am and close friends from the side changed last. The first device's salt is the
   account salt: a later device with another salt takes it, drops what it made with its own and reads its files again.
   Every word goes on the page as text. The server is reached only through the page's own client (same origin). */
(function (root, factory) {
  var node = typeof module === 'object' && module.exports;
  var lib = factory(root, node ? require('./ror-mind.js') : root.RORMind);
  if (node) module.exports = lib;
  else root.RORMindSync = lib.attach(root) || lib;
})(typeof self !== 'undefined' ? self : this, function (root, Mind) {
  'use strict';
  var ROUNDS = 250000, KEY_SALT = 'ror-sns-sync-v1:', LABEL = 'sns-sync-v1';
  /* the server takes this many base64 characters in a slot */
  var CT_MAX = 512 * 1024, GCM_TAG = 16, IV_BYTES = 12;
  var WAIT_MS = 4000, MIN_PASS = 10, DEV_LEN = 16, MAX_SLOTS = 5;
  var MAX_COUNT = 1e6, MAX_REPLY = 5000, MAX_PARTNERS = 2000, MAX_ME = 1000, MAX_FRIENDS = 5000, MAX_DEV = 64;
  var USAGE = 'screentime', SRCS = ['whatsapp', 'instagram', 'facebook', 'snapchat', 'x', 'youtube', 'tiktok', 'blog'];
  var HASH_RE = /^[0-9a-f]{16}$/, DAY_RE = /^\d{4}-\d{2}-\d{2}$/, SALT_RE = /^[A-Za-z0-9+\/]{4,64}={0,2}$/, DEV_RE = /^[A-Za-z0-9]{16}$/;
  var B64_RE = /^[A-Za-z0-9+\/]+={0,2}$/, DEV_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  var ROW_KEYS = ['src', 'conv', 'day', 'meSet', 'me', 'them', 'init', 'replySec', 'partners', 'solo'];
  var ME_KEYS = ['n', 'w', 'i', 'we', 'q', 'harsh', 'neg', 'night', 'chars'], USE_KEYS = ['src', 'dev', 'day', 'min', 'night', 'at'];

  /* ------------------------------------------------------------------ small pure helpers */
  function C() { return root && root.crypto && root.crypto.subtle ? root.crypto : typeof crypto !== 'undefined' && crypto.subtle ? crypto : require('crypto').webcrypto; }
  function utf8(s) { return new TextEncoder().encode(s); }
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, Array.prototype.slice.call(u8.subarray(i, i + 0x8000))); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function isObj(x) { return !!x && typeof x === 'object' && !Array.isArray(x); }
  /* a count pulled from another device is a number this size at most; a time is any moment since 1970 */
  function count(x) { return typeof x === 'number' && isFinite(x) && x >= 0 && x <= MAX_COUNT; }
  function stamp(x) { return typeof x === 'number' && isFinite(x) && x >= 0; }
  /* a real calendar day, not only its shape (no 2026-02-30) */
  function realDay(d) {
    if (typeof d !== 'string' || !DAY_RE.test(d)) return false;
    var y = +d.slice(0, 4), m = +d.slice(5, 7), n = +d.slice(8, 10), t = new Date(Date.UTC(y, m - 1, n));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === n;
  }
  function onlyKeys(o, keys) { for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k) && keys.indexOf(k) < 0) return false; return true; }
  function list(x) { return Array.isArray(x) ? x : []; }
  function normId(id) { var s = String(id || ''); return (s.normalize ? s.normalize('NFC') : s).trim().toLowerCase(); }
  function isUse(r) { return !!r && r.src === USAGE; }
  function notUse(r) { return !!r && r.src !== USAGE; }

  /* ------------------------------------------------------------------ what may be in a blob: numbers and hashes only */
  function cleanMeNums(m) {
    if (!isObj(m) || !onlyKeys(m, ME_KEYS)) return null;
    var out = {};
    for (var i = 0; i < ME_KEYS.length; i++) {
      var k = ME_KEYS[i];
      if (k === 'harsh' && m[k] === null) { out[k] = null; continue; }
      if (!count(m[k])) return null;
      out[k] = m[k];
    }
    return out;
  }
  function cleanPartners(p) {
    if (!isObj(p)) return null;
    var out = {}, n = 0;
    for (var h in p) {
      if (!Object.prototype.hasOwnProperty.call(p, h)) continue;
      if (!HASH_RE.test(h) || !count(p[h]) || ++n > MAX_PARTNERS) return null;
      out[h] = p[h];
    }
    return out;
  }
  /* a chat row as RORMind makes it, field by field; anything else (an older shape, a stray field) is not taken */
  function cleanRow(r) {
    if (!isObj(r) || !onlyKeys(r, ROW_KEYS)) return null;
    if (SRCS.indexOf(r.src) < 0 || typeof r.conv !== 'string' || !HASH_RE.test(r.conv) || !realDay(r.day)) return null;
    if (typeof r.meSet !== 'boolean' || !count(r.init) || !isObj(r.them) || !onlyKeys(r.them, ['n', 'chars']) || !count(r.them.n) || !count(r.them.chars)) return null;
    if (!Array.isArray(r.replySec) || r.replySec.length > MAX_REPLY || !r.replySec.every(count)) return null;
    var me = cleanMeNums(r.me), partners = cleanPartners(r.partners);
    if (!me || !partners || (r.solo !== undefined && r.solo !== true)) return null;
    var row = { src: r.src, conv: r.conv, day: r.day, meSet: r.meSet, me: me, them: { n: r.them.n, chars: r.them.chars },
      init: r.init, replySec: r.replySec.slice(), partners: partners };
    if (r.solo === true) row.solo = true;
    return row;
  }
  /* a screen-time row; one with no device of its own takes the slot's device number */
  function cleanUse(r, slotDev) {
    if (!isObj(r) || !onlyKeys(r, USE_KEYS) || r.src !== USAGE || !realDay(r.day) || !count(r.min) || !count(r.night)) return null;
    if (r.dev !== undefined && (typeof r.dev !== 'string' || r.dev.length > MAX_DEV)) return null;
    if (r.at !== undefined && !stamp(r.at)) return null;
    var row = { src: USAGE, dev: r.dev ? r.dev : (slotDev || ''), day: r.day, min: r.min, night: r.night };
    if (r.at !== undefined) row.at = r.at;   /* when the person checked it (weekly report): the later one wins */
    return row;
  }
  function cleanMe(x) { return isObj(x) && typeof x.conv === 'string' && HASH_RE.test(x.conv) && SRCS.indexOf(x.src) > -1 && typeof x.me === 'string' && HASH_RE.test(x.me) ? { conv: x.conv, src: x.src, me: x.me } : null; }
  function cleanFriend(h) { return typeof h === 'string' && HASH_RE.test(h) ? h : null; }
  function cleanAll(xs, fn, max) { var out = []; list(xs).forEach(function (x) { var c = fn(x); if (c !== null && (!max || out.length < max)) out.push(c); }); return out; }

  /* ------------------------------------------------------------------ the key */
  function keyFrom(id, pass) {
    var c = C(), typed = String(pass || '');
    if (typed.normalize) typed = typed.normalize('NFC');
    return c.subtle.importKey('raw', utf8(typed), 'PBKDF2', false, ['deriveKey']).then(function (material) {
      return c.subtle.deriveKey({ name: 'PBKDF2', salt: utf8(KEY_SALT + normId(id)), iterations: ROUNDS, hash: 'SHA-256' },
        material, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    });
  }

  /* ------------------------------------------------------------------ the blob */
  function ctLength(text) { return 4 * Math.ceil((utf8(text).length + GCM_TAG) / 3); }
  /* the plain content, cut to fit a slot: the oldest days go first */
  function plainText(rows, useRows, me, friends, salt, extra) {
    var x = extra || {};
    var body = { v: 1, at: stamp(x.at) ? x.at : Date.now(), since: stamp(x.since) ? x.since : 0, meAt: stamp(x.meAt) ? x.meAt : 0,
      dev: typeof x.dev === 'string' && DEV_RE.test(x.dev) ? x.dev : null,
      salt: typeof salt === 'string' && SALT_RE.test(salt) ? salt : null,
      rows: cleanAll(rows, cleanRow), useRows: cleanAll(useRows, function (r) { return cleanUse(r, null); }),
      me: cleanAll(me, cleanMe, MAX_ME), friends: cleanAll(friends, cleanFriend, MAX_FRIENDS) };
    var text = JSON.stringify(body);
    if (ctLength(text) <= CT_MAX) return text;
    var seen = {}, days = [];
    body.rows.concat(body.useRows).forEach(function (r) { if (!seen[r.day]) { seen[r.day] = true; days.push(r.day); } });
    days.sort().reverse();
    var full = { rows: body.rows, useRows: body.useRows };
    function keep(n) {
      var from = n > 0 ? days[n - 1] : '9999';
      body.rows = full.rows.filter(function (r) { return r.day >= from; });
      body.useRows = full.useRows.filter(function (r) { return r.day >= from; });
      return JSON.stringify(body);
    }
    var lo = 0, hi = days.length - 1;
    while (lo < hi) { var mid = Math.ceil((lo + hi) / 2); if (ctLength(keep(mid)) <= CT_MAX) lo = mid; else hi = mid - 1; }
    return keep(lo);
  }
  function lock(text, key) {
    var c = C(), iv = c.getRandomValues(new Uint8Array(IV_BYTES));
    return c.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, utf8(text)).then(function (ct) {
      return { v: 1, salt: b64(utf8(LABEL)), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
    });
  }
  function pack(rows, useRows, me, friends, salt, key, extra) { return lock(plainText(rows, useRows, me, friends, salt, extra), key); }
  /* rejects with {skip:true} when the key does not open it, {bad:true} when what is inside is not a blob of ours */
  function unpack(blob, key) {
    if (!isObj(blob) || blob.v !== 1 || typeof blob.iv !== 'string' || typeof blob.ct !== 'string' || !B64_RE.test(blob.iv) || !B64_RE.test(blob.ct)) return Promise.reject({ bad: true });
    return C().subtle.decrypt({ name: 'AES-GCM', iv: unb64(blob.iv) }, key, unb64(blob.ct)).then(function (pt) {
      var o;
      try { o = JSON.parse(new TextDecoder().decode(pt)); } catch (e) { throw { bad: true }; }
      if (!isObj(o) || o.v !== 1) throw { bad: true };
      return { rows: cleanAll(o.rows, cleanRow), useRows: cleanAll(o.useRows, function (r) { return cleanUse(r, null); }),
        me: cleanAll(o.me, cleanMe, MAX_ME), friends: cleanAll(o.friends, cleanFriend, MAX_FRIENDS),
        salt: typeof o.salt === 'string' && SALT_RE.test(o.salt) ? o.salt : null,
        at: stamp(o.at) ? o.at : 0, since: stamp(o.since) ? o.since : 0, meAt: stamp(o.meAt) ? o.meAt : 0,
        dev: typeof o.dev === 'string' && DEV_RE.test(o.dev) ? o.dev : null };
    }, function (e) { if (e && (e.bad || e.skip)) throw e; throw { skip: true }; });
  }

  /* ------------------------------------------------------------------ merging (pure) */
  function bySlot(a, b) { return a.dev < b.dev ? -1 : a.dev > b.dev ? 1 : (a.at || 0) - (b.at || 0); }
  /* mine: {rows, useRows, me, friends, meAt, salt}; others: [{dev, at, rows, useRows, me, friends, meAt, salt}] */
  function merge(mine, others) {
    var m = mine || {}, salt = typeof m.salt === 'string' ? m.salt : null;
    var rows = Mind.upsert([], list(m.rows).filter(isObj)), use = Mind.upsert([], list(m.useRows).filter(isObj));
    var slots = list(others).filter(function (o) { return isObj(o) && typeof o.dev === 'string'; }).slice().sort(bySlot);
    var sides = [];
    slots.forEach(function (o) {
      var same = !salt || o.salt === salt;
      if (same) { var got = cleanAll(o.rows, cleanRow); rows = Mind.upsert(rows, Mind.adoptConv(rows, got)); }   /* a re-export kept under another id elsewhere */
      use = Mind.upsert(use, cleanAll(o.useRows, function (r) { return cleanUse(r, o.dev); }));
      if (same && (o.me || o.friends)) sides.push({ me: o.me, friends: o.friends, meAt: stamp(o.meAt) ? o.meAt : 0, mine: false });
    });
    sides.push({ me: m.me, friends: m.friends, meAt: stamp(m.meAt) ? m.meAt : 0, mine: true });
    /* the side changed last wins; on a tie this device's own choice stays */
    sides.sort(function (a, b) { return a.meAt - b.meAt || (a.mine ? 1 : 0) - (b.mine ? 1 : 0); });
    var byConv = {}, order = [];
    sides.forEach(function (s) { cleanAll(s.me, cleanMe).forEach(function (x) { if (!byConv[x.conv]) order.push(x.conv); byConv[x.conv] = x; }); });
    var last = sides[sides.length - 1];
    return { rows: rows, useRows: use, me: order.map(function (k) { return byConv[k]; }).slice(-MAX_ME), friends: cleanAll(last.friends, cleanFriend, MAX_FRIENDS), meAt: last.meAt };
  }

  var lib = { keyFrom: keyFrom, pack: pack, unpack: unpack, merge: merge, plainText: plainText, cleanRow: cleanRow,
    ROUNDS: ROUNDS, CT_MAX: CT_MAX, WAIT_MS: WAIT_MS, MIN_PASS: MIN_PASS, attach: attach };

  /* ------------------------------------------------------------------ on the page */
  function attach(win) {
    var R = win.RORLabs, M = win.RORMind, doc = win.document;
    if (!R || !R._ || !M || !M.upsert || !M.card || !R._.sealed || !(win.crypto && win.crypto.subtle)) return null;
    var I = R._, state = I.state, ls = I.ls, sealed = I.sealed;
    var SALT_KEY = 'ror-mind-salt', SEEN_KEY = 'ror-mind-seen', CONSENT_KEY = 'ror-mind-consent', DEV_KEY = 'ror-mind-dev';
    var T = {
      title: 'Keep in step with my other devices',
      lead: 'Match the daily counts with your other devices signed in with the same ID. The numbers are locked on this device with your passphrase before they are sent, and we can\'t open them. No messages or names are sent. Up to 5 devices.',
      pass: 'Passphrase', onBtn: 'Turn on', againBtn: 'Turn on again with the same passphrase', offBtn: 'Turn off', offAll: 'Delete from all devices',
      onNow: 'On. Your counts are being matched with your other devices.',
      turnedOn: 'Keeping in step with your other devices is on.', turnedOff: 'Turned off. This device\'s counts were deleted from our server.', turnedOffAll: 'Turned off. Every device\'s counts were deleted from our server.',
      mismatch: 'Your other devices use a different passphrase. Turn this on again with the same passphrase.',
      again: 'Reading this device\'s records again.',
      full: 'Only 5 devices can keep in step. This one couldn\'t be added. Turn it off on another device first.',
      gone: 'This device is no longer connected to this account.',
      needAccount: 'You can turn this on once you sign up with an ID.', notYet: 'This account isn\'t on our server yet. Please try again once you\'re online.',
      needOpen: 'Please unlock your information first.', needSource: 'Turn on at least one service first.',
      passNeed: 'Please enter your passphrase.', passBad: 'That isn\'t this device\'s passphrase.',
      passShort: 'To keep devices in step, your passphrase needs at least 10 characters. Please change it first.',
      rate: 'Too many tries. Please try again in an hour.', netErr: 'Couldn\'t reach our server. Please try again in a moment.',
      offElsewhere: 'Another device turned off keeping in step for all your devices, so it\'s off here too.'
    };
    var rec = null, loaded = false, busy = Promise.resolve(), timer = null, wait = WAIT_MS, started = false, sentThisVisit = false;
    /* bumped on every vault lock: a read or turn-on that began before the lock never puts the key back in memory after it */
    var epoch = 0;

    function now() { return Date.now(); }
    function haveKey() { return !!(state.vault && state.key && !state.locked); }
    function acct() { var A = win.RORAccount; return A && A.account ? A.account() : null; }
    function sourcesOn() { var c = ls(CONSENT_KEY); return c && isObj(c.sources) ? c.sources : {}; }
    function anyOn() { var s = sourcesOn(); return Object.keys(s).some(function (k) { return s[k] === true; }); }
    function queue(fn) { var p = busy.then(fn, fn); busy = p.then(function () {}, function () {}); return p; }
    function done(x) { return Promise.resolve(x); }
    function hashOf(me, friends) { return M.sha256(JSON.stringify([me || [], friends || []])); }
    function digest(text) { return C().subtle.digest('SHA-256', utf8(text)).then(function (d) { return b64(new Uint8Array(d)); }); }
    function devId() {
      var d = ls(DEV_KEY);
      if (typeof d === 'string' && DEV_RE.test(d)) return d;
      var u = new Uint8Array(DEV_LEN), out = '';
      win.crypto.getRandomValues(u);
      for (var i = 0; i < u.length; i++) out += DEV_CHARS.charAt(u[i] % DEV_CHARS.length);
      ls(DEV_KEY, out);
      return out;
    }

    /* ---- the sealed record: the key and what this device remembers about the slots ---- */
    function load() {
      if (!haveKey()) { rec = null; return done(null); }
      var e = epoch;
      return sealed.read('mind-sync').then(function (l) {
        if (e !== epoch || !haveKey()) return null;   /* locked while reading */
        rec = l[0] && typeof l[0].raw === 'string' ? l[0] : null; loaded = true; return rec;
      });
    }
    function save(change) {
      if (!haveKey() || !rec) return done();
      var next = {};
      [rec, change].forEach(function (o) { for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) next[k] = o[k]; });
      rec = next;
      return sealed.set('mind-sync', [next]);
    }
    /* removes the key and the other devices' numbers. Only with the vault key open, so the sealed record and the slot
       number always go together (callers check first). keepDev: a turn-on that failed keeps its number, so a slot that
       may have reached the server is the one used next time, never a stray sixth. */
    function forget(keepDev) {
      if (!haveKey()) return done();
      clearTimeout(timer); timer = null; rec = null; loaded = true;
      return Promise.all([sealed.set('mind-sync', []), sealed.set('mind-others', [])]).then(function () {
        ['ror-sealed-mind-sync', 'ror-sealed-mind-others', 'ror-mind-sync', 'ror-mind-others'].forEach(function (k) { ls(k, null); });
        if (!keepDev) ls(DEV_KEY, null);
      });
    }
    /* every device was turned off after this one turned it on ("Delete from all devices" on another device): off here too */
    function stopped() {
      return forget().then(function () {
        if (I.toast) I.toast(T.offElsewhere);
        return M.update ? M.update() : null;
      }).then(function () { return { error: 'off' }; });
    }
    function offSince(r, offAt) { return stamp(offAt) && offAt > 0 && (r.since || 0) < offAt; }
    function keyOf(r) { return C().subtle.importKey('raw', unb64(r.raw), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }
    function call(path, body, method) { return I.api(path, body, method || 'POST', true); }

    /* ---- the numbers this device made, for the sources that are on ---- */
    function mine() {
      return Promise.all([sealed.read('mind'), sealed.read('mind-me'), sealed.read('mind-friends')]).then(function (l) {
        var on = sourcesOn(), rows = l[0].filter(function (r) { return r && on[r.src] === true; });
        return { rows: rows.filter(notUse), useRows: rows.filter(isUse), me: l[1].filter(function (x) { return x && on[x.src] === true; }), friends: l[2] };
      });
    }

    /* ---- up: this device's slot ---- */
    function sendNow() {
      timer = null;
      var acc = acct();
      if (!haveKey() || !acc || !acc.registered) return done({ skip: true });
      return load().then(function (r) {
        if (!r) return { off: true };
        if (!anyOn()) return offNow(false).then(function () { return { off: true }; }, function () { return { error: 'net' }; });
        return mine().then(function (d) {
          var salt = ls(SALT_KEY), meHash = hashOf(d.me, d.friends), meAt = r.meHash === meHash ? (r.meAt || 0) : now();
          return digest(JSON.stringify([d, salt, meAt, r.since])).then(function (sig) {
            /* once a visit the slot goes up even unchanged, so a device in use is not taken for one left for 90 days */
            if (sentThisVisit && sig === r.sig) return { same: true };
            return keyOf(r).then(function (k) { return pack(d.rows, d.useRows, d.me, d.friends, salt, k, { since: r.since, meAt: meAt, dev: devId() }); })
              .then(function (blob) { return call('/account/sns-sync', { id: acc.id, token: acc.token, dev: devId(), blob: blob, since: r.since || 0 }, 'PUT'); })
              .then(function (res) {
                if (res && res.error === 'off') return stopped();
                if (res && res.ok) { sentThisVisit = true; return save({ sig: sig, meHash: meHash, meAt: meAt, full: false, gone: false }).then(function () { return { ok: true, at: res.at }; }); }
                var why = res && res.error || 'net';
                if (why === 'full' || why === 'auth') return save(why === 'full' ? { full: true } : { gone: true }).then(function () { return { error: why }; });
                return { error: why };   /* too many writes or too large: tried again on a later change or visit */
              }, function () { return { error: 'net' }; });
          });
        });
      });
    }
    function send() { return queue(sendNow); }
    /* after a change: once things are quiet for a few seconds */
    function push() {
      if (loaded && !rec) return;
      clearTimeout(timer);
      timer = setTimeout(function () { timer = null; send(); }, wait);
    }

    /* ---- down: the other slots ---- */
    function pullNow() {
      var acc = acct();
      if (!haveKey() || !acc || !acc.registered) return done({ skip: true });
      return load().then(function (r) {
        if (!r) return { off: true };
        if (!anyOn()) return offNow(false).then(function () { return { off: true }; }, function () { return { error: 'net' }; });
        return call('/account/sns-sync/pull', { id: acc.id, token: acc.token, dev: devId() }).then(function (res) {
          if (res && res.ok && offSince(r, res.offAt)) return stopped();
          if (res && res.ok && Array.isArray(res.slots)) return keyOf(r).then(function (k) { return openSlots(k, res.slots); }).then(function (o) { return settle(r, o.got, o.skipped); });
          var why = res && res.error || 'shape';
          return why === 'auth' ? save({ gone: true }).then(function () { return { error: why }; }) : { error: why };
        }, function () { return { error: 'net' }; });   /* the server could not answer: nothing here changes */
      });
    }
    function pull() { return queue(pullNow); }
    /* the slots that open with this key; one whose own number (inside the lock) is not the one it is served under is
       not taken: the server could otherwise hand this device its own numbers, or one slot twice */
    function openSlots(k, slots) {
      var got = [], skipped = 0, me = devId();
      return slots.slice(0, MAX_SLOTS).reduce(function (p, s) {
        return p.then(function () {
          if (!isObj(s) || typeof s.dev !== 'string' || !DEV_RE.test(s.dev) || s.dev === me) return;
          return unpack(s.blob, k).then(function (u) { if (u.dev !== s.dev) return; u.at = stamp(s.at) ? s.at : u.at; got.push(u); },
            function (e) { if (e && e.skip) skipped++; });
        });
      }, done()).then(function () { return { got: got, skipped: skipped }; });
    }
    /* the account salt: the one of the device that turned this on first */
    function accountSalt(r, got) {
      var my = ls(SALT_KEY), cands = got.filter(function (g) { return g.salt; }).map(function (g) { return { salt: g.salt, since: g.since, dev: g.dev }; });
      if (my) cands.push({ salt: my, since: r.since || 0, dev: devId() });
      cands.sort(function (a, b) { return a.since - b.since || (a.dev < b.dev ? -1 : a.dev > b.dev ? 1 : 0); });
      return cands.length ? cands[0].salt : my;
    }
    function settle(r, got, skipped) {
      var my = ls(SALT_KEY), salt = accountSalt(r, got), adopt = !!salt && salt !== my;
      var same = got.filter(function (g) { return g.salt === salt; });
      var step = adopt ? adoptSalt(salt, same) : takeMe(r, same), today = M.dayKey(now());
      function past(x) { return x.day <= today; }   /* a day after today on this device's clock is not kept */
      return step.then(function () {
        return sealed.set('mind-others', got.map(function (g) { return { dev: g.dev, at: g.at, salt: g.salt, rows: g.salt === salt ? g.rows.filter(past) : [], useRows: g.useRows.filter(past) }; }));
      }).then(function () { return save({ skipped: skipped }); }).then(function () {
        if (adopt && I.toast) I.toast(T.again);
        if (adopt && M.refresh) M.refresh().then(null, function () {});
        return M.update ? M.update() : null;
      }).then(function () { return { ok: true, opened: got.length, skipped: skipped, adopted: adopt }; });
    }
    /* a later device: rows, files read and picks made with its own salt cannot be merged; its files are read again */
    function adoptSalt(salt, same) {
      ls(SALT_KEY, salt); ls(SEEN_KEY, null);
      var picks = merge({ me: [], friends: [], meAt: 0, salt: salt }, same);
      return Promise.all([sealed.update('mind', function (rows) { return rows.filter(isUse); }),
        sealed.set('mind-me', picks.me), sealed.set('mind-friends', picks.friends)])
        .then(function () { return save({ meAt: picks.meAt, meHash: hashOf(picks.me, picks.friends) }); });
    }
    /* who I am and close friends: the side changed last */
    function takeMe(r, same) {
      if (!same.length) return done();
      return Promise.all([sealed.read('mind-me'), sealed.read('mind-friends')]).then(function (l) {
        var h = hashOf(l[0], l[1]), mineAt = h === r.meHash ? (r.meAt || 0) : now();
        var out = merge({ me: l[0], friends: l[1], meAt: mineAt, salt: ls(SALT_KEY) }, same), nh = hashOf(out.me, out.friends);
        if (nh === h) return;
        return Promise.all([sealed.set('mind-me', out.me), sealed.set('mind-friends', out.friends)])
          .then(function () { return save({ meAt: out.meAt, meHash: nh }); });
      });
    }
    /* the measures: this device's rows with the other devices' */
    function merged(rows) {
      if (!haveKey()) return done(rows);
      return (loaded ? done(rec) : load()).then(function (r) {
        if (!r) return rows;
        return sealed.read('mind-others').then(function (others) {
          if (!others.length) return rows;
          var out = merge({ rows: rows.filter(notUse), useRows: rows.filter(isUse), salt: ls(SALT_KEY) }, others);
          return M.prune(out.rows.concat(out.useRows), now());
        });
      });
    }

    /* ---- on and off ---- */
    function refusal(why) { return { words: why === 'full' ? T.full : why === 'auth' ? T.gone : why === 'rate' ? T.rate : T.netErr }; }
    function on(pass) {
      var acc = acct();
      if (!acc || !acc.id) return Promise.reject({ words: T.needAccount });
      if (!acc.registered) return Promise.reject({ words: T.notYet });
      if (!haveKey()) return Promise.reject({ words: T.needOpen });
      if (!anyOn()) return Promise.reject({ words: T.needSource });
      if (!pass) return Promise.reject({ words: T.passNeed });
      if (String(pass).length < MIN_PASS) return Promise.reject({ words: T.passShort });
      return keyFrom(acc.id, pass).then(function (k) { return queue(function () { return turnOn(acc, pass, k); }); });
    }
    /* Which passphrase may turn this on: one whose key opens at least one slot already there (it is the account's sync
       passphrase, even if this device's own vault passphrase has since changed), or, with no slot yet, this device's own.
       With slots there and none opening, nothing is uploaded: a device never leaves a slot the others cannot open. */
    function turnOn(acc, pass, k) {
      var prev = null, since = now(), e = epoch;
      return load().then(function (p) {
        prev = p;
        return call('/account/sns-sync/pull', { id: acc.id, token: acc.token, dev: devId() }).then(null, function () { return { error: 'net' }; });
      }).then(function (res) {
        if (!res || !res.ok || !Array.isArray(res.slots)) throw refusal(res && res.error);
        /* since: kept from before unless every device was turned off after it; else the server's time now */
        since = prev && stamp(prev.since) && prev.since > 0 && !offSince(prev, res.offAt) ? prev.since : stamp(res.now) && res.now > 0 ? res.now : now();
        return openSlots(k, res.slots);
      }).then(function (o) {
        if (!o.got.length && o.skipped > 0) throw { words: T.mismatch };
        var checked = o.got.length ? done() : Promise.resolve().then(function () { return win.RORAccount.prove(pass); }).then(null, function () { throw { words: T.passBad }; });
        return checked.then(function () { return C().subtle.exportKey('raw', k); }).then(function (raw) {
          if (e !== epoch || !haveKey()) throw { words: T.needOpen };   /* locked while turning on */
          sentThisVisit = false;
          rec = { on: true, raw: b64(new Uint8Array(raw)), since: since, meAt: prev && prev.meAt || 0, meHash: prev && prev.meHash || '', sig: '', skipped: 0 };
          return sealed.set('mind-sync', [rec]).then(function () { return settle(rec, o.got, o.skipped); }).then(sendNow)
            .then(function (s) { if (!s.ok) throw refusal(s.error); return true; })
            .then(null, function (err) { return rollback(prev, e).then(function () { throw err && err.words ? err : refusal(); }); });
        });
      });
    }
    /* a turn-on that failed half way: what was on before stays on, with the same slot number */
    function rollback(prev, e) {
      if (e !== epoch) return done();   /* locked meanwhile: the key stays out of memory; the sealed record is as it was */
      if (!prev) return forget(true);
      rec = prev;
      return sealed.set('mind-sync', [prev]);
    }
    /* without the vault key nothing is removed (the sealed record cannot be): it waits until the answers are open */
    function offNow(all) {
      if (!haveKey()) return Promise.reject({ words: T.needOpen });
      var acc = acct(), dev = ls(DEV_KEY);
      if (!acc || !acc.registered || (!all && !(typeof dev === 'string' && DEV_RE.test(dev)))) return forget().then(function () { return true; });
      var body = { id: acc.id, token: acc.token, dev: typeof dev === 'string' && DEV_RE.test(dev) ? dev : undefined };
      if (all) body.all = true;
      return call('/account/sns-sync/off', body).then(function (res) {
        /* a device taken off the account can no longer reach its slot (the server drops it in 90 days): only this switch goes off */
        if (res && res.error && res.error !== 'auth') throw refusal(res.error);
        return forget().then(function () { return true; });
      }, function () { throw { words: T.netErr }; });
    }
    function off(all) { return queue(function () { return offNow(all === true); }); }

    /* ---- screens: the switch in the consent screen, and a line on the card ---- */
    function el(tag, cls, words) { var e = doc.createElement(tag); if (cls) e.className = cls; if (words != null) e.textContent = String(words); return e; }
    function button(parent, cls, words, act, fn) { var b = el('button', cls, words); b.type = 'button'; b.setAttribute('data-act', act); b.onclick = fn; parent.appendChild(b); return b; }
    function wipe(n) { while (n.firstChild) n.removeChild(n.firstChild); }
    function note(box) {
      if (!rec) return;
      var w = rec.skipped > 0 ? T.mismatch : rec.full ? T.full : rec.gone ? T.gone : null;
      if (w) box.appendChild(el('p', 'ob-note warn', w));
    }
    function row(parent) {
      var box = el('div', 'mc-row');
      parent.appendChild(box);
      function draw() {
        wipe(box);
        box.appendChild(el('b', '', T.title));
        box.appendChild(el('small', '', T.lead));
        var acc = acct();
        if (!acc || !acc.id) { box.appendChild(el('small', '', T.needAccount)); return; }
        if (!anyOn()) { box.appendChild(el('small', '', T.needSource)); return; }
        if (rec) box.appendChild(el('small', '', T.onNow));
        note(box);
        var err = el('div', 'ob-note warn', ''), acts = el('div', 'mc-acts');
        err.hidden = true; err.setAttribute('role', 'alert');
        function tell(p, words) { err.hidden = true; return p.then(function () { if (I.toast) I.toast(words); draw(); }, function (e) { err.textContent = e && e.words ? e.words : T.netErr; err.hidden = false; }); }
        if (!rec || rec.skipped > 0) {
          var pass = I.passField ? I.passField(T.pass, 'eye') : el('input', 'ob-num');
          if (!I.passField) { pass.type = 'password'; pass.setAttribute('aria-label', T.pass); }
          pass.autocomplete = 'current-password';
          box.appendChild(pass.box || pass);
          button(acts, 'ob-b pri sm', rec ? T.againBtn : T.onBtn, 'sync-on', function () {
            if (!pass.value) { err.textContent = T.passNeed; err.hidden = false; return done(); }
            var typed = pass.value; pass.value = '';
            return tell(on(typed), T.turnedOn);
          });
        }
        if (rec) {
          button(acts, 'ob-b gh sm', T.offBtn, 'sync-off', function () { return tell(off(false), T.turnedOff); });
          button(acts, 'ob-b gh sm', T.offAll, 'sync-off-all', function () { return tell(off(true), T.turnedOffAll); });
        }
        box.appendChild(err); box.appendChild(acts);
      }
      draw();
      load().then(draw, function () {});
      return box;
    }

    /* ---- when: on opening (once the vault is open), and after every change ---- */
    function start() {
      if (started || !haveKey()) return;
      started = true;
      load().then(function (r) { if (r) return pull().then(function () { return send(); }); }).then(null, function () {});
    }
    doc.addEventListener('ror:score', start);
    /* the vault was locked (ror-onboard.js vaultLock): the key read from the sealed record leaves memory */
    doc.addEventListener('ror:lock', function () { epoch++; clearTimeout(timer); timer = null; rec = null; loaded = false; started = false; sentThisVisit = false; });
    start();

    /* for tests: settles once a waiting upload has started and everything queued is done */
    function idle() { return new Promise(function (res) { (function check() { if (timer) setTimeout(check, 10); else busy.then(res, res); })(); }); }
    var api = { on: on, off: off, push: push, send: send, pull: pull, merged: merged, row: row, note: note,
      isOn: function () { return !!rec; }, idle: idle, _wait: function (ms) { wait = ms; }, words: T };
    for (var k in lib) if (Object.prototype.hasOwnProperty.call(lib, k) && k !== 'attach') api[k] = lib[k];
    return api;
  }

  return lib;
});
