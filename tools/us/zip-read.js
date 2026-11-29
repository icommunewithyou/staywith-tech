/* ROR Labs — reads one file out of a .zip archive held in memory (Node has no built-in unzip). */
'use strict';
const zlib = require('node:zlib');

const END_SIG = 0x06054b50, CENTRAL_SIG = 0x02014b50, LOCAL_SIG = 0x04034b50;
const END_MIN = 22, END_SEARCH = 65557, STORED = 0, DEFLATED = 8;
const MAX_ENTRY_BYTES = 50 * 1024 * 1024;   /* a public lookup file is a few MB: refuse anything that unpacks far larger */

/**
 * @param {Buffer} buf  the whole archive
 * @param {string} name entry to read, e.g. 'US.txt'
 * @returns {Buffer} the entry's bytes
 */
function unzipEntry(buf, name) {
  let end = -1;
  for (let i = buf.length - END_MIN; i >= Math.max(0, buf.length - END_SEARCH); i--) if (buf.readUInt32LE(i) === END_SIG) { end = i; break; }
  if (end < 0) throw new Error('unzipEntry: not a zip archive');
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  for (let k = 0; k < count; k++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== CENTRAL_SIG) throw new Error('unzipEntry: damaged archive');
    const method = buf.readUInt16LE(p + 10), packed = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    if (buf.toString('utf8', p + 46, p + 46 + nameLen) === name) return readEntry(buf, local, method, packed, size);
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('unzipEntry: no entry named ' + name);
}

function readEntry(buf, local, method, packed, size) {
  if (size > MAX_ENTRY_BYTES) throw new Error('unzipEntry: entry is larger than expected');
  if (local + 30 > buf.length || buf.readUInt32LE(local) !== LOCAL_SIG) throw new Error('unzipEntry: damaged archive');
  const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28), data = buf.subarray(start, start + packed);
  if (data.length !== packed) throw new Error('unzipEntry: archive is cut short');
  if (method === STORED) return Buffer.from(data);
  if (method !== DEFLATED) throw new Error('unzipEntry: unsupported compression ' + method);
  return zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES });
}

module.exports = { unzipEntry };
