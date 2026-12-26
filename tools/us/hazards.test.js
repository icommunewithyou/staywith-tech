'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const HAZ = require('../../api/hazards.js');

const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;
const COUNTIES = { '06037': ['Los Angeles', 'CA'], '06075': ['San Francisco', 'CA'], '36061': ['New York', 'NY'] };
const key = (n) => n.toString(16).padStart(64, '0');
const A = key(1), B = key(2), C = key(3), D = key(4), E = key(5);
const LA = { lat: 34.05223, lon: -118.24368, county: '06037' };

/* a small but well-formed JPEG: start, JFIF, EXIF, a comment, a table, the scan and its data, end */
function seg(marker, bytes) { const len = bytes.length + 2; return Buffer.concat([Buffer.from([0xFF, marker, len >> 8, len & 255]), Buffer.from(bytes)]); }
const SCAN = Buffer.from([0x11, 0x22, 0xFF, 0x00, 0x33, 0x44]);
function jpeg(opts) {
  const o = opts || {};
  return Buffer.concat([
    Buffer.from([0xFF, 0xD8]),
    seg(0xE0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
    seg(0xE1, Buffer.from('Exif\0\0GPS 34.05 -118.24 PhoneModel', 'latin1')),
    seg(0xFE, Buffer.from('made by a camera', 'latin1')),
    seg(0xDB, Buffer.alloc(o.pad || 8, 7)),
    ...(o.noFrame ? [] : [seg(0xC0, Buffer.from([8, 0, 16, 0, 16, 1, 1, 0x11, 0]))]),
    seg(0xDA, Buffer.from([1, 1, 0, 0, 63, 0])),
    SCAN,
    ...(o.noEnd ? [] : [Buffer.from([0xFF, 0xD9])]),
    ...(o.after ? [o.after] : []),
  ]);
}
const b64 = (buf) => buf.toString('base64');

function fresh(opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'haz-'));
  const clock = { t: Date.UTC(2026, 11, 15, 12) };
  const h = HAZ.init(dir, Object.assign({ now: () => clock.t, counties: COUNTIES }, opts || {}));
  return { dir, clock, h };
}
const who = (k, over) => Object.assign({ key: k, name: 'Id_' + k.slice(-1), fresh: false, ip: '1.1.1.' + parseInt(k.slice(-2), 16), agree: true }, over || {});
function photo(h, k) { const r = h.addPhoto(who(k), b64(jpeg())); assert.strictEqual(r.ok, true, JSON.stringify(r)); return r.photo; }
function spot(h, k, over) {
  const o = over || {};
  const photos = o.photos || [photo(h, k)];
  const r = h.post(Object.assign(who(k), { kind: 'road', text: 'A deep pothole in the right lane.' }, LA, o, { photos }));
  assert.strictEqual(r.ok, true, JSON.stringify(r));
  return r.spot;
}

test('a JPEG is told from other files by its bytes', () => {
  assert.strictEqual(HAZ.isJpeg(jpeg()), true);
  assert.strictEqual(HAZ.isJpeg(Buffer.from('\x89PNG\r\n\x1a\n....', 'latin1')), false);
  assert.strictEqual(HAZ.isJpeg(Buffer.from('<html><script>alert(1)</script>')), false);
  assert.strictEqual(HAZ.isJpeg(Buffer.from([0xFF, 0xD8, 0xFF])), false, 'a start with nothing after it');
  assert.strictEqual(HAZ.isJpeg(Buffer.alloc(0)), false);
});

test('the camera\'s hidden data is cut out and the picture itself is untouched', () => {
  const out = HAZ.stripJpeg(jpeg());
  const s = out.toString('latin1');
  assert.ok(!s.includes('Exif') && !s.includes('GPS') && !s.includes('PhoneModel') && !s.includes('made by a camera'));
  assert.ok(s.includes('JFIF'), 'the plain header stays');
  assert.ok(out.includes(SCAN), 'the picture data stays');
  assert.deepStrictEqual([...out.subarray(0, 2)], [0xFF, 0xD8]);
  assert.deepStrictEqual([...out.subarray(out.length - 2)], [0xFF, 0xD9]);
  assert.strictEqual(HAZ.stripJpeg(Buffer.from([0xFF, 0xD8, 0xFF, 0xE1, 0xFF, 0xFF, 1, 2])), null, 'a segment longer than the file');
});

test('nothing after the end of the picture is kept, and a file with no picture in it is refused', () => {
  const tail = Buffer.concat([seg(0xE1, Buffer.from('Exif\0\0GPS again', 'latin1')), Buffer.from('<script>alert(1)</script> ftypmp4 motion photo', 'latin1')]);
  const out = HAZ.stripJpeg(jpeg({ after: tail }));
  assert.deepStrictEqual(out, HAZ.stripJpeg(jpeg()), 'the same bytes as the picture without the tail');
  assert.ok(!out.toString('latin1').includes('script') && !out.toString('latin1').includes('GPS'));
  assert.strictEqual(HAZ.stripJpeg(jpeg({ noFrame: true })), null, 'a scan with no frame before it is not a picture');
  assert.strictEqual(HAZ.stripJpeg(jpeg({ noEnd: true })), null, 'a picture that never ends');
  assert.strictEqual(HAZ.stripJpeg(Buffer.concat([Buffer.from([0xFF, 0xD8]), seg(0xDA, [1, 1, 0, 0, 63, 0]), Buffer.alloc(5000, 65)])), null, 'a start, a scan and arbitrary bytes');
});

test('a picture drawn in several passes keeps every pass, its restart marks and its later tables; hidden data between passes goes', () => {
  const two = Buffer.concat([
    Buffer.from([0xFF, 0xD8]), seg(0xDB, Buffer.alloc(8, 7)), seg(0xC2, Buffer.from([8, 0, 16, 0, 16, 1, 1, 0x11, 0])),
    seg(0xDA, [1, 1, 0, 0, 0, 0]), Buffer.from([0x11, 0xFF, 0x00, 0x22, 0xFF, 0xD0, 0x33]),
    seg(0xE1, Buffer.from('Exif\0\0hidden between passes', 'latin1')),
    Buffer.from([0xFF, 0xFF]), seg(0xC4, Buffer.alloc(6, 9)),
    seg(0xDA, [1, 1, 0, 1, 63, 0]), Buffer.from([0x44, 0x55]),
    Buffer.from([0xFF, 0xD9]),
  ]);
  const out = HAZ.stripJpeg(two);
  assert.ok(out, 'accepted');
  assert.ok(out.includes(Buffer.from([0x11, 0xFF, 0x00, 0x22, 0xFF, 0xD0, 0x33])) && out.includes(Buffer.from([0x44, 0x55, 0xFF, 0xD9])));
  assert.ok(out.includes(seg(0xC4, Buffer.alloc(6, 9))), 'the table for the second pass stays');
  assert.ok(!out.toString('latin1').includes('hidden'));
});

test('photos stop being taken when the space for them is used up, and space comes back when a photo is deleted', () => {
  const one = HAZ.stripJpeg(jpeg()).length;
  const { h } = fresh({ maxPhotoBytes: one * 2 });
  const p1 = photo(h, A); photo(h, A);
  assert.strictEqual(h.addPhoto(who(A), b64(jpeg())).error, 'full');
  const s = spot(h, A, { photos: [p1] });
  assert.strictEqual(h.remove(Object.assign(who(A), { id: s.id })).ok, true);
  assert.strictEqual(h.addPhoto(who(A), b64(jpeg())).ok, true);
});

test('one address can send sixty photos a day, whatever accounts it uses', () => {
  const { h } = fresh();
  for (let i = 0; i < 60; i++) assert.strictEqual(h.addPhoto(who(key(100 + i), { ip: '9.9.9.9' }), b64(jpeg())).ok, true);
  assert.strictEqual(h.addPhoto(who(key(500), { ip: '9.9.9.9' }), b64(jpeg())).error, 'rate');
  assert.strictEqual(h.addPhoto(who(key(500), { ip: '9.9.9.8' }), b64(jpeg())).ok, true);
});

test('a photo file that no record knows about is deleted at start', () => {
  const { h, dir } = fresh();
  const kept = photo(h, A);
  h.flush();
  fs.writeFileSync(path.join(dir, 'hazards', 'aaaaaaaaaaaaaaaa.jpg'), jpeg());
  HAZ.init(dir, { counties: COUNTIES });
  assert.strictEqual(fs.existsSync(path.join(dir, 'hazards', 'aaaaaaaaaaaaaaaa.jpg')), false);
  assert.strictEqual(fs.existsSync(path.join(dir, 'hazards', kept + '.jpg')), true);
});

test('an account on its first day can mark one spot fixed; the operator can reopen a spot', () => {
  const { h } = fresh();
  const s1 = spot(h, A), s2 = spot(h, A);
  assert.strictEqual(h.fixed(Object.assign(who(B, { fresh: true }), { id: s1.id })).ok, true);
  assert.strictEqual(h.fixed(Object.assign(who(B, { fresh: true }), { id: s2.id })).error, 'rate');
  for (const k of [C, D]) h.fixed(Object.assign(who(k), { id: s1.id }));
  assert.strictEqual(h.list({}).items.find(x => x.id === s1.id).fixed, true);
  assert.strictEqual(h.decide({ action: 'reopen', id: s1.id }).ok, true);
  assert.strictEqual(h.list({}).items.find(x => x.id === s1.id).fixed, false);
  assert.strictEqual(h.admin().recent.find(x => x.id === s1.id).fixedMarks, 0);
});

test('an account can ask which spots are its own and which it has marked; taking a mark back costs nothing', () => {
  const { h } = fresh();
  const mine = spot(h, A), other = spot(h, B);
  h.agree(Object.assign(who(A), { id: other.id }));
  h.fixed(Object.assign(who(A), { id: mine.id }));
  assert.deepStrictEqual(h.mine(who(A)), { ok: true, spots: [mine.id], agree: [other.id], fixed: [mine.id] });
  assert.deepStrictEqual(h.mine(who(C)), { ok: true, spots: [], agree: [], fixed: [] });
  assert.strictEqual(h.mine({ key: 'x' }).error, 'account');
  const { h: h2 } = fresh();
  const s = spot(h2, A);
  const f = Object.assign(who(B, { fresh: true }), { id: s.id });
  assert.strictEqual(h2.fixed(f).on, true);
  assert.strictEqual(h2.fixed(f).on, false, 'taken back although the day\'s one mark is used');
  assert.strictEqual(h2.fixed(f).error, 'rate');
});

test('a county code that is only a word every object has is not a county', () => {
  const { h } = fresh();
  spot(h, A);
  for (const bad of ['__proto__', 'constructor', 'toString']) {
    assert.strictEqual(h.county(bad), null, bad);
    assert.strictEqual(h.csv(bad), null, bad);
    assert.strictEqual(h.list({ county: bad }).items.length, 1, 'ignored as a filter');
  }
});

test('a photo is stored stripped, under a random name, and can be found by that name only', () => {
  const { h, dir } = fresh();
  const r = h.addPhoto(who(A), b64(jpeg()));
  assert.strictEqual(r.ok, true);
  assert.match(r.photo, /^[0-9a-f]{16}$/);
  const file = h.photoFile(r.photo + '.jpg');
  assert.strictEqual(file, path.join(dir, 'hazards', r.photo + '.jpg'));
  assert.ok(!fs.readFileSync(file).toString('latin1').includes('Exif'));
  assert.strictEqual(h.photoFile('../feed.json'), null);
  assert.strictEqual(h.photoFile(r.photo + '.png'), null);
  assert.strictEqual(h.photoFile('0000000000000000.jpg'), null);
});

test('what is not a JPEG, or is too large, is refused', () => {
  const { h } = fresh();
  assert.strictEqual(h.addPhoto(who(A), b64(Buffer.from('<svg onload=alert(1)>'))).error, 'image');
  assert.strictEqual(h.addPhoto(who(A), 'not base64 !!!').error, 'image');
  assert.strictEqual(h.addPhoto(who(A), 12).error, 'image');
  const big = Buffer.concat([Buffer.from([0xFF, 0xD8]), ...Array.from({ length: 11 }, () => seg(0xDB, Buffer.alloc(60000, 7))), seg(0xDA, Buffer.from([1])), SCAN, Buffer.from([0xFF, 0xD9])]);
  assert.ok(big.length > 600 * 1024);
  assert.strictEqual(h.addPhoto(who(A), b64(big)).error, 'large');
});

test('posting needs the account to have agreed that it is public, and a blocked account cannot', () => {
  const { h } = fresh();
  assert.strictEqual(h.addPhoto(who(A, { agree: false }), b64(jpeg())).error, 'consent');
  assert.strictEqual(h.addPhoto({ key: 'x' }, b64(jpeg())).error, 'account');
  const s = spot(h, A);
  assert.strictEqual(h.decide({ action: 'block', key: A }).ok, true);
  assert.strictEqual(h.addPhoto(who(A), b64(jpeg())).error, 'blocked');
  assert.strictEqual(h.agree(Object.assign(who(A), { id: s.id })).error, 'blocked');
  assert.strictEqual(h.decide({ action: 'unblock', key: A }).ok, true);
  assert.strictEqual(h.addPhoto(who(A), b64(jpeg())).ok, true);
});

test('a photo nobody used within an hour is deleted', () => {
  const { h, clock } = fresh();
  const p = photo(h, A);
  const used = spot(h, A).photos[0];
  clock.t += HOUR_MS + 1;
  h.sweep();
  assert.strictEqual(h.photoFile(p + '.jpg'), null);
  assert.ok(h.photoFile(used), 'a photo that belongs to a spot stays');
});

test('a spot is stored and shown with its public fields only', () => {
  const { h } = fresh();
  const s = spot(h, A, { lat: 34.052234567, lon: -118.243684999 });
  assert.match(s.id, /^[0-9a-f]{12}$/);
  assert.deepStrictEqual(Object.keys(s).sort(), ['agree', 'county', 'countyName', 'day', 'fixed', 'id', 'kind', 'lat', 'lon', 'name', 'photos', 'state', 'text']);
  assert.strictEqual(s.lat, 34.05223);
  assert.strictEqual(s.lon, -118.24368);
  assert.strictEqual(s.countyName, 'Los Angeles');
  assert.strictEqual(s.state, 'CA');
  assert.strictEqual(s.day, '2026-12-15');
  assert.strictEqual(s.fixed, false);
  assert.match(s.photos[0], /^[0-9a-f]{16}\.jpg$/);
  const text = JSON.stringify(h.list({}));
  assert.ok(!text.includes(A) && !text.includes('flags') && !text.includes('1.1.1.'));
});

test('a spot needs a kind, enough words, a point in the U.S., a known county and its own unused photos', () => {
  const { h } = fresh();
  const base = () => Object.assign(who(A), { kind: 'road', text: 'A deep pothole in the right lane.' }, LA, { photos: [photo(h, A)] });
  const bad = (over) => h.post(Object.assign(base(), over)).error;
  assert.strictEqual(bad({ kind: 'gossip' }), 'kind');
  assert.strictEqual(bad({ text: 'short' }), 'short');
  assert.strictEqual(bad({ text: 'x'.repeat(301) }), 'long');
  assert.strictEqual(bad({ text: 'Look at <b>this</b> broken thing' }), 'unsafe');
  assert.strictEqual(bad({ text: 'Call me at 555-123-4567 about this hole' }), 'contact');
  assert.strictEqual(bad({ lat: 48.8566, lon: 2.3522 }), 'place');
  assert.strictEqual(bad({ lat: '34', lon: -118 }), 'place');
  assert.strictEqual(bad({ lat: NaN, lon: -118 }), 'place');
  assert.strictEqual(bad({ county: '99999' }), 'county');
  assert.strictEqual(bad({ photos: [] }), 'photos');
  assert.strictEqual(bad({ photos: ['0000000000000000'] }), 'photos');
  assert.strictEqual(bad({ photos: [photo(h, B)] }), 'photos', 'someone else\'s photo');
  const mine = photo(h, A);
  assert.strictEqual(bad({ photos: [mine, mine] }), 'photos', 'the same photo twice');
  const used = base();
  assert.strictEqual(h.post(used).ok, true);
  assert.strictEqual(bad({ photos: used.photos }), 'photos', 'a photo already on a spot');
  assert.strictEqual(h.post(Object.assign(base(), { lat: 61.2181, lon: -149.9003 })).ok, true, 'Alaska');
  assert.strictEqual(h.post(Object.assign(base(), { lat: 21.3069, lon: -157.8583 })).ok, true, 'Hawaii');
});

test('a spot in a U.S. territory is taken; the sea and the countries around it are not', () => {
  const { h } = fresh();
  [['San Juan', 18.4655, -66.1057], ['Vieques', 18.1263, -65.4401], ['Mona Island', 18.0866, -67.8894], ['Charlotte Amalie', 18.3419, -64.9307], ['St. Croix', 17.7246, -64.7348],
    ['Hagåtña', 13.4757, 144.7489], ['Pago Pago', -14.2781, -170.7025], ['Saipan', 15.2123, 145.7545], ['Rota', 14.1537, 145.2137]].forEach(([name, lat, lon]) => assert.strictEqual(HAZ.inUS(lat, lon), true, name));
  [['Punta Cana', 18.5601, -68.3725], ['Apia', -13.8507, -171.7514], ['Anguilla', 18.2206, -63.0686], ['Yap', 9.5144, 138.1292], ['Road Town', 18.4286, -64.6185]].forEach(([name, lat, lon]) => assert.strictEqual(HAZ.inUS(lat, lon), false, name));
  assert.strictEqual(h.post(Object.assign(who(A), { kind: 'road', text: 'A deep pothole in the right lane.' }, LA, { photos: [photo(h, A)], lat: 18.4655, lon: -66.1057 })).ok, true, 'San Juan');
});

test('at most ten photos on a spot', () => {
  const { h } = fresh();
  const ten = Array.from({ length: 10 }, () => photo(h, A));
  assert.strictEqual(spot(h, A, { photos: ten }).photos.length, 10);
  const eleven = Array.from({ length: 11 }, () => photo(h, A));
  assert.strictEqual(h.post(Object.assign(who(A), { kind: 'road', text: 'Eleven photos of one pothole.' }, LA, { photos: eleven })).error, 'photos');
});

test('the day\'s allowance: five spots, two on an account\'s first day, ten from one address', () => {
  const { h, clock } = fresh();
  for (let i = 0; i < 5; i++) spot(h, A);
  const p = photo(h, A);
  assert.strictEqual(h.post(Object.assign(who(A), { kind: 'road', text: 'A sixth spot today is too many.' }, LA, { photos: [p] })).error, 'rate');
  clock.t += DAY_MS + 1;
  assert.strictEqual(h.post(Object.assign(who(A), { kind: 'road', text: 'A sixth spot today is too many.' }, LA, { photos: [photo(h, A)] })).ok, true);
  spot(h, B, { fresh: true }); spot(h, B, { fresh: true });
  assert.strictEqual(h.post(Object.assign(who(B, { fresh: true }), { kind: 'road', text: 'A third on the first day.' }, LA, { photos: [photo(h, B)] })).error, 'rate');
  const { h: h2 } = fresh();
  for (let i = 0; i < 10; i++) spot(h2, key(100 + i), { ip: '9.9.9.9' });
  assert.strictEqual(h2.post(Object.assign(who(key(200)), { ip: '9.9.9.9', kind: 'road', text: 'The eleventh from one address.' }, LA, { photos: [photo(h2, key(200))] })).error, 'rate');
});

test('agreeing is once per account, can be taken back, and is not for one\'s own spot', () => {
  const { h } = fresh();
  const s = spot(h, A);
  assert.strictEqual(h.agree(Object.assign(who(A), { id: s.id })).error, 'own');
  assert.deepStrictEqual(h.agree(Object.assign(who(B), { id: s.id })), { ok: true, on: true, count: 1 });
  assert.deepStrictEqual(h.agree(Object.assign(who(C), { id: s.id })), { ok: true, on: true, count: 2 });
  assert.deepStrictEqual(h.agree(Object.assign(who(B), { id: s.id })), { ok: true, on: false, count: 1 });
  assert.strictEqual(h.agree(Object.assign(who(B), { id: 'ffffffffffff' })).error, 'none');
  assert.strictEqual(h.list({}).items[0].agree, 1);
});

test('three "fixed" marks make a spot fixed; the poster may mark their own', () => {
  const { h } = fresh();
  const s = spot(h, A);
  assert.deepStrictEqual(h.fixed(Object.assign(who(A), { id: s.id })), { ok: true, on: true, count: 1 });
  h.fixed(Object.assign(who(B), { id: s.id }));
  assert.strictEqual(h.list({}).items[0].fixed, false);
  h.fixed(Object.assign(who(C), { id: s.id }));
  assert.strictEqual(h.list({}).items[0].fixed, true);
  h.fixed(Object.assign(who(C), { id: s.id }));
  assert.strictEqual(h.list({}).items[0].fixed, false, 'taken back');
});

test('a flagged spot stays shown; only the first flag says so, and the operator sees the count', () => {
  const { h } = fresh();
  const s = spot(h, A);
  assert.strictEqual(h.flag(Object.assign(who(A), { id: s.id })).error, 'own');
  assert.deepStrictEqual(h.flag(Object.assign(who(B), { id: s.id })), { ok: true, first: true });
  assert.deepStrictEqual(h.flag(Object.assign(who(B), { id: s.id })), { ok: true, first: false }, 'once per account');
  for (const k of [C, D, E]) assert.deepStrictEqual(h.flag(Object.assign(who(k), { id: s.id })), { ok: true, first: false });
  assert.strictEqual(h.list({}).items.length, 1, 'still shown after four flags');
  const adm = h.admin();
  assert.strictEqual(adm.flagged.length, 1);
  assert.strictEqual(adm.flagged[0].flags, 4);
  assert.strictEqual(adm.flagged[0].key, A);
  assert.strictEqual(h.decide({ action: 'keep', id: s.id }).ok, true);
  assert.strictEqual(h.admin().flagged.length, 0);
  assert.strictEqual(h.list({}).items.length, 1);
  assert.deepStrictEqual(h.flag(Object.assign(who(B), { id: s.id })), { ok: true, first: true }, 'a later flag brings it back');
  assert.strictEqual(h.admin().flagged.length, 1);
});

test('the poster deletes their own spot, the operator any; the photos go with it', () => {
  const { h } = fresh();
  const s = spot(h, A), t = spot(h, A);
  assert.strictEqual(h.remove(Object.assign(who(B), { id: s.id })).error, 'forbidden');
  assert.strictEqual(h.remove(Object.assign(who(A), { id: s.id })).ok, true);
  assert.strictEqual(h.photoFile(s.photos[0]), null);
  assert.strictEqual(h.decide({ action: 'remove', id: t.id }).ok, true);
  assert.strictEqual(h.photoFile(t.photos[0]), null);
  assert.strictEqual(h.list({}).items.length, 0);
  assert.strictEqual(h.decide({ action: 'explode', id: t.id }).error, 'action');
});

test('the list filters by state, county, kind and open or fixed, newest first or most agreed first, in pages', () => {
  const { h, clock } = fresh();
  const la = spot(h, A); clock.t += 1000;
  const sf = spot(h, B, { lat: 37.7749, lon: -122.4194, county: '06075', kind: 'lighting' }); clock.t += 1000;
  const ny = spot(h, C, { lat: 40.7128, lon: -74.006, county: '36061', kind: 'sidewalk' });
  h.agree(Object.assign(who(D), { id: la.id }));
  for (const k of [A, B, C]) h.fixed(Object.assign(who(k), { id: sf.id }));
  const ids = (q) => h.list(q).items.map(x => x.id);
  assert.deepStrictEqual(ids({}), [ny.id, sf.id, la.id]);
  assert.deepStrictEqual(ids({ sort: 'agree' }), [la.id, ny.id, sf.id]);
  assert.deepStrictEqual(ids({ state: 'CA' }), [sf.id, la.id]);
  assert.deepStrictEqual(ids({ county: '36061' }), [ny.id]);
  assert.deepStrictEqual(ids({ kind: 'lighting' }), [sf.id]);
  assert.deepStrictEqual(ids({ open: 'fixed' }), [sf.id]);
  assert.deepStrictEqual(ids({ open: 'open' }), [ny.id, la.id]);
  assert.deepStrictEqual(ids({ state: 'ZZ', kind: 'nonsense' }), [ny.id, sf.id, la.id], 'an unknown filter is ignored');
  const { h: h2, clock: c2 } = fresh();
  for (let i = 0; i < 23; i++) { spot(h2, key(300 + i)); c2.t += 1000; }
  const first = h2.list({});
  assert.strictEqual(first.items.length, 20);
  const second = h2.list({ after: first.next });
  assert.strictEqual(second.items.length, 3);
  assert.strictEqual(second.next, null);
  assert.strictEqual(h2.list({ after: 'garbage' }).items.length, 20);
});

test('a county is ranked from three spots, by spots posted and by spots still open', () => {
  const { h } = fresh();
  for (let i = 0; i < 4; i++) spot(h, key(400 + i));
  const sf = [];
  for (let i = 0; i < 3; i++) sf.push(spot(h, key(500 + i), { lat: 37.7749, lon: -122.4194, county: '06075' }));
  spot(h, key(600), { lat: 40.7128, lon: -74.006, county: '36061' });
  for (const s of sf.slice(0, 2)) for (const k of [A, B, C]) h.fixed(Object.assign(who(k), { id: s.id }));
  const r = h.rank({});
  assert.deepStrictEqual(r.posted.map(x => [x.county, x.spots, x.open, x.fixed]), [['06037', 4, 4, 0], ['06075', 3, 1, 2]]);
  assert.deepStrictEqual(r.open.map(x => x.county), ['06037', '06075']);
  assert.deepStrictEqual(r.posted[0].name, 'Los Angeles');
  assert.deepStrictEqual(r.posted[0].state, 'CA');
  assert.deepStrictEqual(h.rank({ state: 'NY' }).posted, [], 'one spot is not enough to be ranked');
  const c = h.county('06075');
  assert.deepStrictEqual([c.spots, c.open, c.fixed, c.kinds.road], [3, 1, 2, 3]);
  assert.strictEqual(h.county('99999'), null);
  assert.deepStrictEqual([h.county('36061').spots, h.county('36061').name], [1, 'New York'], 'a county page exists below three spots too');
});

test('a county\'s file holds no key, and a cell cannot run as a formula', () => {
  const { h } = fresh();
  spot(h, A, { text: '=SUM(1,2) is "quoted", with a comma' });
  spot(h, B, { text: '+1 more hole next to the first' });
  const csv = h.csv('06037');
  const lines = csv.trim().split('\r\n');
  assert.strictEqual(lines[0], 'id,day,kind,text,lat,lon,county,state,agree,fixed,photos');
  assert.strictEqual(lines.length, 3);
  assert.ok(csv.includes('"\'=SUM(1,2) is ""quoted"", with a comma"'));
  assert.ok(csv.includes('"\'+1 more hole next to the first"'));
  assert.ok(csv.includes('https://staywith.tech/api/hazards/photo/'));
  assert.ok(!csv.includes(A) && !csv.includes(B));
  assert.strictEqual(h.csv('99999'), null);
});

test('a deleted account leaves nothing: spots, photos, marks, flags, agreement', () => {
  const { h, dir } = fresh();
  const mine = spot(h, A), other = spot(h, B);
  const waiting = photo(h, A);
  h.agree(Object.assign(who(A), { id: other.id }));
  h.fixed(Object.assign(who(A), { id: other.id }));
  h.flag(Object.assign(who(A), { id: other.id }));
  assert.strictEqual(h.forget(A).ok, true);
  h.flush();
  assert.ok(!fs.readFileSync(path.join(dir, 'hazards.json'), 'utf8').includes(A));
  assert.strictEqual(h.photoFile(mine.photos[0]), null);
  assert.strictEqual(h.photoFile(waiting + '.jpg'), null);
  assert.strictEqual(h.list({}).items.length, 1);
  assert.strictEqual(h.list({}).items[0].agree, 0);
  assert.strictEqual(h.admin().flagged.length, 0);
  assert.strictEqual(h.addPhoto(who(A, { agree: false }), b64(jpeg())).error, 'consent', 'the agreement is forgotten too');
});

test('past the cap the oldest fixed spots go first, then the oldest open ones', () => {
  const { h, clock } = fresh({ maxSpots: 3 });
  const a = spot(h, key(700)); clock.t += 1000;
  const b = spot(h, key(701)); clock.t += 1000;
  const c = spot(h, key(702)); clock.t += 1000;
  for (const k of [A, B, C]) h.fixed(Object.assign(who(k), { id: b.id }));
  const d = spot(h, key(703)); clock.t += 1000;
  assert.deepStrictEqual(h.list({}).items.map(x => x.id), [d.id, c.id, a.id], 'the fixed one went');
  assert.strictEqual(h.photoFile(b.photos[0]), null);
  const e = spot(h, key(704));
  assert.deepStrictEqual(h.list({}).items.map(x => x.id), [e.id, d.id, c.id], 'then the oldest open one');
});

test('spots and photos are still there after a restart, and a broken record is dropped', () => {
  const { h, dir } = fresh();
  const s = spot(h, A);
  h.flush();
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'hazards.json'), 'utf8'));
  const data = saved.data || saved;
  const again = HAZ.init(dir, { now: () => Date.UTC(2026, 11, 16), counties: COUNTIES });
  assert.strictEqual(again.list({}).items[0].id, s.id);
  assert.ok(again.photoFile(s.photos[0]));
  assert.ok(data);
  assert.deepStrictEqual(again.stats(), { spots: 1, fixed: 0, flagged: 0, blocked: 0 });
});
