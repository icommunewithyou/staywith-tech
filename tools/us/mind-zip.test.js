/* ror-zip.js: reading an export ZIP on the device. Only the list at the end and the entries asked for are read;
   entries are cut out with Blob.slice and inflated with DecompressionStream('deflate-raw'). The ZIPs here are built
   from bytes in the test (stored and deflated entries, invented content). Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');

const Z = require('../../site/assets/ror-zip.js');

function u16(n) { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; }
function u32(n) { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; }

/* entries: {name, data, method: 0|8, utf8: bool, nameBytes, descriptor, encrypted, zip64} */
function makeZip(entries) {
  const locals = [], central = [];
  let offset = 0;
  entries.forEach((e) => {
    const data = Buffer.from(e.data);
    const body = e.method === 8 && !e.raw ? zlib.deflateRawSync(data) : data;
    const nameBytes = e.nameBytes || Buffer.from(e.name, 'utf8');
    const flags = (e.utf8 === false ? 0 : 0x800) | (e.descriptor ? 0x8 : 0) | (e.encrypted ? 0x1 : 0);
    const crc = zlib.crc32 ? zlib.crc32(data) : 0;
    const lsize = e.descriptor ? 0 : body.length, lusize = e.descriptor ? 0 : data.length, lcrc = e.descriptor ? 0 : crc;
    const local = Buffer.concat([u32(0x04034b50), u16(20), u16(flags), u16(e.method), u16(0), u16(0x5a21), u32(lcrc), u32(lsize), u32(lusize),
      u16(nameBytes.length), u16(e.extra ? e.extra.length : 0), nameBytes, e.extra || Buffer.alloc(0), body,
      e.descriptor ? Buffer.concat([u32(0x08074b50), u32(crc), u32(body.length), u32(data.length)]) : Buffer.alloc(0)]);
    e.at = { offset, end: offset + local.length };
    central.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(flags), u16(e.method), u16(0), u16(0x5a21), u32(crc),
      u32(e.zip64 ? 0xffffffff : body.length), u32(e.zip64 ? 0xffffffff : data.length), u16(nameBytes.length), u16(0), u16(0), u16(0), u16(0), u32(0),
      u32(offset), nameBytes]));
    locals.push(local);
    offset += local.length;
  });
  const cd = Buffer.concat(central);
  const eocd = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length), u32(cd.length), u32(offset), u16(0)]);
  return Buffer.concat([...locals, cd, eocd]);
}

/* a Blob stand-in that records every byte range it is asked for */
function spyBlob(buf, log) {
  const make = (a, z) => ({ size: z - a,
    slice(s, e) { const from = a + (s === undefined ? 0 : s), to = a + (e === undefined ? z - a : Math.min(e, z - a)); log.push([from, to]); return make(from, to); },
    arrayBuffer() { return Promise.resolve(buf.buffer.slice(buf.byteOffset + a, buf.byteOffset + z)); } });
  return make(0, buf.length);
}

const TEXT = '{"messages":[{"sender_name":"a","timestamp_ms":1,"content":"' + 'hello there '.repeat(400) + '"}]}';
const small = () => [
  { name: 'stored.txt', data: 'stored bytes caf\u00e9 \ud83d\ude0a', method: 0 },
  { name: 'messages/inbox/a_1/message_1.json', data: TEXT, method: 8 },
  { name: 'messages/inbox/a_1/photos/big.jpg', data: Buffer.alloc(30000, 7), method: 0 },
  { name: 'dd.json', data: '{"descriptor":true}', method: 8, descriptor: true }];

test('list reads the central directory: names, sizes, methods, offsets', async () => {
  const entries = small(), zip = makeZip(entries);
  const list = await Z.list(new Blob([zip]));
  assert.deepEqual(list.map((e) => [e.name, e.size, e.method]), [
    ['stored.txt', Buffer.byteLength('stored bytes caf\u00e9 \ud83d\ude0a'), 0], ['messages/inbox/a_1/message_1.json', Buffer.byteLength(TEXT), 8],
    ['messages/inbox/a_1/photos/big.jpg', 30000, 0], ['dd.json', 19, 8]]);
  assert.deepEqual(list.map((e) => e.offset), entries.map((e) => e.at.offset));
});

test('read gives back stored and deflated entries, and one written with a data descriptor', async () => {
  const blob = new Blob([makeZip(small())]);
  const list = await Z.list(blob);
  const dec = (u8) => Buffer.from(u8).toString('utf8');
  assert.equal(dec(await Z.read(blob, list[0])), 'stored bytes caf\u00e9 \ud83d\ude0a');
  assert.equal(dec(await Z.read(blob, list[1])), TEXT);
  assert.equal(dec(await Z.read(blob, list[3])), '{"descriptor":true}');
});

test('zip reader inflates only the entries asked for', async () => {
  const entries = small(), zip = makeZip(entries), log = [];
  const blob = spyBlob(zip, log);
  const list = await Z.list(blob);
  const cdStart = entries[entries.length - 1].at.end;
  assert.ok(log.every(([a]) => a >= Math.max(0, zip.length - 65557)), 'list reads only the end of the file');
  assert.ok(log.length <= 3);
  log.length = 0;
  const out = await Z.read(blob, list[1]);
  assert.equal(Buffer.from(out).toString('utf8'), TEXT);
  const own = entries[1].at;
  assert.ok(log.length > 0);
  log.forEach(([a, z]) => assert.ok(a >= own.offset && z <= own.end, 'slice ' + a + '-' + z + ' stays inside ' + own.offset + '-' + own.end));
  assert.ok(log.every(([, z]) => z <= cdStart));
});

test('file names: UTF-8 when flagged or when the bytes are valid UTF-8, else latin-1', async () => {
  const unflagged = Buffer.from('Caf\u00e9 chat.txt', 'utf8');
  const legacy = Buffer.from([0x43, 0x61, 0x66, 0xe9, 0x2e, 0x74, 0x78, 0x74]);   /* Caf\u00e9.txt in latin-1 */
  const zip = makeZip([{ name: 'WhatsApp Chat - Caf\u00e9.txt', data: 'a', method: 0 }, { name: 'x', nameBytes: unflagged, data: 'b', method: 0, utf8: false },
    { name: 'y', nameBytes: legacy, data: 'b', method: 0, utf8: false },
    { name: 'plain.txt', data: 'c', method: 0, utf8: false }]);
  const list = await Z.list(new Blob([zip]));
  assert.deepEqual(list.map((e) => e.name), ['WhatsApp Chat - Caf\u00e9.txt', 'Caf\u00e9 chat.txt', 'Caf\u00e9.txt', 'plain.txt']);
  assert.equal(Z.name(unflagged, false, false), 'Caf\u00c3\u00a9 chat.txt', 'told not to try UTF-8: latin-1');
});

test('folders are not listed as entries', async () => {
  const list = await Z.list(new Blob([makeZip([{ name: 'messages/', data: '', method: 0 }, { name: 'messages/a.json', data: '{}', method: 0 }])]));
  assert.deepEqual(list.map((e) => e.name), ['messages/a.json']);
});

test('encrypted entries and ZIP64 archives are refused with a clear code', async () => {
  const enc = new Blob([makeZip([{ name: 'a.json', data: '{}', method: 0, encrypted: true }])]);
  const list = await Z.list(enc);
  assert.equal(list[0].encrypted, true);
  await assert.rejects(Z.read(enc, list[0]), (e) => e.code === 'encrypted');

  const z64 = makeZip([{ name: 'a.json', data: '{}', method: 0 }]);
  z64.writeUInt32LE(0xffffffff, z64.length - 6);   /* EOCD: central directory offset saturated */
  await assert.rejects(Z.list(new Blob([z64])), (e) => e.code === 'zip64');

  const e64 = new Blob([makeZip([{ name: 'a.json', data: '{}', method: 0, zip64: true }])]);
  const l64 = await Z.list(e64);
  await assert.rejects(Z.read(e64, l64[0]), (e) => e.code === 'zip64');
});

test('something that is not a ZIP, or a method we do not know, is refused', async () => {
  await assert.rejects(Z.list(new Blob([Buffer.from('Just some text. This is not a ZIP file.')])), (e) => e.code === 'notzip');
  const odd = makeZip([{ name: 'a.json', data: '{}', method: 0 }]);
  const cdAt = odd.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02]));
  odd.writeUInt16LE(12, cdAt + 10);   /* bzip2 */
  const blob = new Blob([odd]);
  await assert.rejects(Z.read(blob, (await Z.list(blob))[0]), (e) => e.code === 'method');
});

test('an entry over the limit is not inflated, and output past the stated size stops', async () => {
  const blob = new Blob([makeZip(small())]);
  const list = await Z.list(blob);
  await assert.rejects(Z.read(blob, list[1], { max: 100 }), (e) => e.code === 'big');
  assert.equal(Z.MAX_ENTRY, 64 << 20);
  const lying = Object.assign({}, list[1], { size: 50 });
  await assert.rejects(Z.read(blob, lying), (e) => e.code === 'bad');
});

test('broken deflate data is refused as bad, never with the inflater error', async () => {
  const blob = new Blob([makeZip([{ name: 'a.json', data: Buffer.from([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]), method: 8, raw: true }])]);
  await assert.rejects(Z.read(blob, (await Z.list(blob))[0]), (e) => e.code === 'bad');
});

test('a central directory over 32 MB is refused', async () => {
  const zip = makeZip([{ name: 'a.json', data: '{}', method: 0 }]);
  zip.writeUInt32LE(40 << 20, zip.length - 10);   /* EOCD: central directory size */
  await assert.rejects(Z.list(new Blob([zip])), (e) => e.code === 'big');
});
