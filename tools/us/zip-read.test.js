/* Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { unzipEntry } = require('./zip-read.js');

function archive(name, text, method) {
  const raw = Buffer.from(text), data = method === 8 ? zlib.deflateRawSync(raw) : raw, n = Buffer.from(name);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(method, 8); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(n.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(method, 10); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(n.length, 28); central.writeUInt32LE(0, 42);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + n.length, 12); end.writeUInt32LE(30 + n.length + data.length, 16);
  return Buffer.concat([local, n, data, central, n, end]);
}

test('unzipEntry reads a deflated and a stored entry', () => {
  assert.equal(unzipEntry(archive('US.txt', 'hello\tworld\n'.repeat(50), 8), 'US.txt').toString(), 'hello\tworld\n'.repeat(50));
  assert.equal(unzipEntry(archive('US.txt', 'plain', 0), 'US.txt').toString(), 'plain');
});

test('unzipEntry refuses a missing entry and a file that is not an archive', () => {
  assert.throws(() => unzipEntry(archive('other.txt', 'x', 0), 'US.txt'), /no entry/);
  assert.throws(() => unzipEntry(Buffer.from('<html>blocked</html>'), 'US.txt'), /not a zip/);
});
