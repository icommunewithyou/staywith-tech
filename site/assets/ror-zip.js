/* staywith.tech — reading a ZIP on the device (window.RORZip). Used for social media exports (Mind & relationships):
   Meta, TikTok, Snapchat, X and Google Takeout send one ZIP with JSON or HTML next to photos and videos.

   Only the end of the file (EOCD → central directory) is read to list the entries. One entry is read by cutting its
   own bytes out with Blob.slice and inflating them with the browser's DecompressionStream('deflate-raw'), so the
   rest of the archive (the media) is never read. Sizes come from the central directory, so entries written with a
   data descriptor read the same. Stored (0) and deflate (8) only; ZIP64, encrypted entries and other methods are
   refused with an Error whose .code says why: notzip, zip64, encrypted, method, big, bad, nostream.
   Nothing here touches the page, storage or the network. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RORZip = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var EOCD_SIG = 0x06054b50;
  var CEN_SIG = 0x02014b50;
  var LOC_SIG = 0x04034b50;
  var Z64_LOCATOR_SIG = 0x07064b50;
  var EOCD_LEN = 22;
  var CEN_LEN = 46;
  var LOC_LEN = 30;
  var Z64_LOCATOR_LEN = 20;
  var MAX_COMMENT = 0xffff;
  var FULL16 = 0xffff;
  var FULL32 = 0xffffffff;
  var FLAG_ENCRYPTED = 0x1;
  var FLAG_UTF8 = 0x800;
  var STORED = 0;
  var DEFLATE = 8;
  var MAX_ENTRY = 64 << 20;   /* a single inflated entry; bigger ones are skipped */
  var MAX_CD = 32 << 20;      /* the central directory (hundreds of thousands of entries) */
  var FEED = 1 << 20;         /* compressed bytes handed to the inflater at a time */

  function fail(code, msg) {
    var e = new Error(msg || code);
    e.code = code;
    e.zip = true;   /* ours: other errors (the inflater's own) are reported as bad */
    return e;
  }

  function bytesOf(b) {
    if (b && typeof b.arrayBuffer === 'function') return b.arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { res(new Uint8Array(r.result)); };
      r.onerror = function () { rej(r.error); };
      r.readAsArrayBuffer(b);
    });
  }
  function range(blob, a, z) { return bytesOf(blob.slice(a, z)); }
  function u16(u8, at) { return u8[at] | (u8[at + 1] << 8); }
  function u32(u8, at) { return (u8[at] | (u8[at + 1] << 8) | (u8[at + 2] << 16) | (u8[at + 3] << 24)) >>> 0; }

  function latin1(u8) {
    var s = '';
    for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    return s;
  }
  function ascii(u8) {
    for (var i = 0; i < u8.length; i++) if (u8[i] > 0x7f) return false;
    return true;
  }
  /* entry names: UTF-8 when flag bit 11 says so. Many tools (macOS Archive Utility among them) write UTF-8 without
     the flag, so bytes that read as valid UTF-8 are taken as UTF-8; anything else falls back to latin-1. */
  function name(u8, utf8, tryUtf8) {
    if (utf8 || ascii(u8)) return new TextDecoder('utf-8').decode(u8);
    if (tryUtf8 !== false) {
      try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); } catch (e) { /* not UTF-8: latin-1 below */ }
    }
    return latin1(u8);
  }

  function findEocd(u8) {
    for (var i = u8.length - EOCD_LEN; i >= 0; i--) if (u32(u8, i) === EOCD_SIG) return i;
    return -1;
  }

  function readEntries(cd, count) {
    var out = [], at = 0;
    for (var n = 0; n < count; n++) {
      if (at + CEN_LEN > cd.length || u32(cd, at) !== CEN_SIG) throw fail('bad', 'central directory is broken');
      var flags = u16(cd, at + 8), nameLen = u16(cd, at + 28), extraLen = u16(cd, at + 30), commentLen = u16(cd, at + 32);
      var csize = u32(cd, at + 20), size = u32(cd, at + 24), offset = u32(cd, at + 42);
      var entryName = name(cd.subarray(at + CEN_LEN, at + CEN_LEN + nameLen), (flags & FLAG_UTF8) !== 0);
      if (!/\/$/.test(entryName)) {
        out.push({ name: entryName, size: size, csize: csize, offset: offset, method: u16(cd, at + 10),
          encrypted: (flags & FLAG_ENCRYPTED) !== 0, zip64: size === FULL32 || csize === FULL32 || offset === FULL32 });
      }
      at += CEN_LEN + nameLen + extraLen + commentLen;
    }
    return out;
  }

  /* blob → Promise<[{name, size, csize, offset, method, encrypted, zip64}]>, folders left out */
  function list(blob) {
    var size = blob.size, from = Math.max(0, size - EOCD_LEN - MAX_COMMENT - Z64_LOCATOR_LEN);
    return range(blob, from, size).then(function (tail) {
      var at = findEocd(tail);
      if (at < 0) throw fail('notzip', 'not a ZIP file');
      var count = u16(tail, at + 10), cdSize = u32(tail, at + 12), cdOffset = u32(tail, at + 16);
      var locator = at >= Z64_LOCATOR_LEN && u32(tail, at - Z64_LOCATOR_LEN) === Z64_LOCATOR_SIG;
      if (locator || count === FULL16 || cdSize === FULL32 || cdOffset === FULL32) throw fail('zip64', 'ZIP64 is not supported');
      if (cdSize > MAX_CD) throw fail('big', 'central directory is too large');
      if (cdOffset + cdSize > from + at) throw fail('bad', 'central directory out of range');
      return range(blob, cdOffset, cdOffset + cdSize).then(function (cd) { return readEntries(cd, count); });
    });
  }

  function join(parts, total) {
    var out = new Uint8Array(total), at = 0;
    for (var i = 0; i < parts.length; i++) { out.set(parts[i], at); at += parts[i].length; }
    return out;
  }

  /* compressed bytes [a, z) of blob → inflated bytes, stopping as soon as the output passes limit */
  function inflate(blob, a, z, limit) {
    if (typeof DecompressionStream !== 'function') return Promise.reject(fail('nostream', 'DecompressionStream is missing'));
    var ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter(), r = ds.readable.getReader();
    var parts = [], total = 0, stopped = false;
    function feed(pos) {
      if (stopped) return Promise.resolve();
      if (pos >= z) return w.close();
      var end = Math.min(z, pos + FEED);
      return range(blob, pos, end).then(function (u8) { return w.write(u8); }).then(function () { return feed(end); });
    }
    function pump() {
      return r.read().then(function (x) {
        if (x.done) return join(parts, total);
        total += x.value.length;
        if (total > limit) {
          stopped = true;
          r.cancel().catch(function () {});
          throw fail('bad', 'entry is larger than it says');
        }
        parts.push(x.value);
        return pump();
      });
    }
    var fed = feed(a).catch(function (e) { if (!stopped) { stopped = true; r.cancel(e).catch(function () {}); throw fail('bad', 'cannot inflate'); } });
    return Promise.all([pump().catch(function (e) { stopped = true; w.abort(e).catch(function () {}); throw e && e.zip ? e : fail('bad', 'cannot inflate'); }), fed])
      .then(function (both) { return both[0]; });
  }

  /* blob, entry from list() → Promise<Uint8Array>. opts.max: largest entry to inflate (default 64 MB) */
  function read(blob, entry, opts) {
    var max = opts && opts.max > 0 ? opts.max : MAX_ENTRY;
    if (!entry) return Promise.reject(fail('bad', 'no entry'));
    if (entry.zip64) return Promise.reject(fail('zip64', 'ZIP64 is not supported'));
    if (entry.encrypted) return Promise.reject(fail('encrypted', 'encrypted entries are not supported'));
    if (entry.method !== STORED && entry.method !== DEFLATE) return Promise.reject(fail('method', 'method ' + entry.method));
    if (entry.size > max || entry.csize > max) return Promise.reject(fail('big', 'entry is over the limit'));
    return range(blob, entry.offset, entry.offset + LOC_LEN).then(function (head) {
      if (head.length < LOC_LEN || u32(head, 0) !== LOC_SIG) throw fail('bad', 'local header is broken');
      var start = entry.offset + LOC_LEN + u16(head, 26) + u16(head, 28), end = start + entry.csize;
      if (end > blob.size) throw fail('bad', 'entry out of range');
      if (entry.method === STORED) {
        if (entry.csize !== entry.size) throw fail('bad', 'stored sizes differ');
        return range(blob, start, end);
      }
      return inflate(blob, start, end, entry.size);
    });
  }

  return { list: list, read: read, name: name, MAX_ENTRY: MAX_ENTRY };
});
