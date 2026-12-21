/* Mind & relationships: WhatsApp export parsers (U.S. and other English exports). Text in, messages out.
   Invented content only. Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const P = require('../../site/assets/ror-mind-parse.js');

const FIX = path.join(__dirname, 'fixtures', 'mind');
const read = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');
const stamp = (t) => {
  const d = new Date(t);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join('-');
};
const MULTI = 'Nice to see you\nthis continues\nsecond line here';

const CASES = [
  { file: 'whatsapp-android.txt', count: 5 },
  { file: 'whatsapp-ios.txt', count: 5 },
];

test('the API: no KakaoTalk parsers any more', () => {
  assert.deepStrictEqual(Object.keys(P).filter((k) => /kakao/i.test(k)), []);
  ['detect', 'chunks', 'parseWhatsApp', 'createWhatsAppParser', 'dateOrder'].forEach((f) => assert.strictEqual(typeof P[f], 'function', f));
});

CASES.forEach((c) => {
  test(c.file + ': count, times, names, multi-line, system lines dropped', () => {
    const r = P.parseWhatsApp(read(c.file));
    assert.strictEqual(r.source, 'whatsapp');
    assert.strictEqual(r.room, '');
    assert.deepStrictEqual(r.names, ['Casey Rivers', 'Sam Hill']);
    assert.strictEqual(r.messages.length, c.count);
    assert.strictEqual(stamp(r.messages[0].t), '2026-12-1-12-5');
    assert.strictEqual(stamp(r.messages[r.messages.length - 1].t), '2026-12-2-9-5');
    assert.strictEqual(r.messages[0].who, 'Casey Rivers');
    assert.strictEqual(r.messages[0].text, 'Did you eat lunch?');
    assert.strictEqual(r.messages[r.messages.length - 1].text, 'good morning', 'the edited note is dropped');
    const multi = r.messages.filter((m) => m.text.indexOf('continues') >= 0);
    assert.strictEqual(multi.length, 1);
    assert.strictEqual(multi[0].text, MULTI);
    const texts = r.messages.map((m) => m.text).join('|');
    ['encrypted', 'added', 'omitted', 'deleted', 'left', 'Jamie', 'Study group'].forEach((bad) => assert.ok(texts.indexOf(bad) < 0, bad));
  });

  test(c.file + ': 12:30 AM is half past midnight and counts as night', () => {
    const r = P.parseWhatsApp(read(c.file));
    const m = r.messages.filter((x) => x.text === 'still up')[0];
    assert.strictEqual(new Date(m.t).getHours(), 0);
    assert.strictEqual(new Date(m.t).getMinutes(), 30);
    assert.strictEqual(new Date(r.messages[0].t).getHours(), 12);   // 12:05 PM
    assert.strictEqual(new Date(r.messages.filter((x) => x.text === 'hi')[0].t).getHours(), 15);   // 3:24 PM
  });

  test(c.file + ': CRLF and a leading BOM parse the same', () => {
    const lf = read(c.file);
    const crlf = '\uFEFF' + lf.replace(/\n/g, '\r\n');
    assert.deepStrictEqual(P.parseWhatsApp(crlf), P.parseWhatsApp(lf));
  });

  test(c.file + ': pushing arbitrary pieces gives the same messages', () => {
    const text = read(c.file);
    const p = P.createWhatsAppParser();
    for (let i = 0; i < text.length; i += 7) p.push(text.slice(i, i + 7));
    assert.deepStrictEqual(p.end(), P.parseWhatsApp(text));
  });
});

test('the room comes from the file name when given', () => {
  assert.strictEqual(P.parseWhatsApp(read('whatsapp-android.txt'), 'WhatsApp Chat with Sam Hill.txt').room, 'Sam Hill');
  assert.strictEqual(P.parseWhatsApp(read('whatsapp-android.txt'), 'WhatsApp Chat - Study group.zip').room, 'Study group');
  assert.strictEqual(P.parseWhatsApp(read('whatsapp-android.txt'), 'sns/whatsapp/WhatsApp Chat - Book club.txt').room, 'Book club');
});

test('a system line whose text has a colon is not a message', () => {
  const r = P.parseWhatsApp('12/1/26, 3:24 PM - Casey Rivers changed the subject from "Plans: old" to "Plans: new"\n' +
    '12/1/26, 3:25 PM - Sam Hill: hi\n');
  assert.strictEqual(r.messages.length, 1);
  assert.deepStrictEqual(r.names, ['Sam Hill']);
});

test('other placeholders are dropped too', () => {
  const lines = ['<attached: 00000012-PHOTO-2026-12-01-15-24-10.jpg>', 'IMG-20261201-WA0001.jpg (file attached)', 'null',
    'POLL:\nLunch?\nOPTION: Tacos (1 vote)', 'Location: https://maps.google.com/?q=1,2', 'Missed voice call',
    'You deleted this message', 'notes.pdf \u2022 3 pages document omitted', 'Contact card omitted', 'GIF omitted', 'sticker omitted'];
  const text = lines.map((l, i) => '12/1/26, 3:' + (10 + i) + ' PM - Sam Hill: ' + l).join('\n') + '\n12/1/26, 4:00 PM - Sam Hill: real words\n';
  const r = P.parseWhatsApp(text);
  assert.deepStrictEqual(r.messages.map((m) => m.text), ['real words']);
});

test('parser yields in chunks', () => {
  const body = read('whatsapp-android.txt');
  let text = '';
  while (text.length < 3.2 * 1024 * 1024) text += body;
  const parts = P.chunks(text);
  assert.ok(parts.length >= 3, 'chunks: ' + parts.length);
  assert.strictEqual(parts.join(''), text);
  parts.forEach((part, i) => { if (i < parts.length - 1) assert.strictEqual(part.slice(-1), '\n'); });
  const once = P.parseWhatsApp(text);
  const p = P.createWhatsAppParser();
  parts.forEach((part) => p.push(part));
  const viaChunks = p.end();
  assert.ok(once.messages.length > 1000);
  assert.strictEqual(viaChunks.messages.length, once.messages.length);
  assert.deepStrictEqual(viaChunks.names, once.names);
  assert.strictEqual(viaChunks.messages[once.messages.length - 1].t, once.messages[once.messages.length - 1].t);
});

test('chunks splits on line boundaries for a small size', () => {
  const parts = P.chunks('abc\ndef\nghi', 4);
  assert.deepStrictEqual(parts, ['abc\n', 'def\n', 'ghi']);
  assert.deepStrictEqual(P.chunks(''), []);
});

test('detect reads the file name and the first 2KB', () => {
  const head = (f) => read(f).slice(0, 2048);
  assert.strictEqual(P.detect('c.txt', head('whatsapp-android.txt')), 'whatsapp');
  assert.strictEqual(P.detect('d.txt', head('whatsapp-ios.txt')), 'whatsapp');
  assert.strictEqual(P.detect('d.txt', '\uFEFF' + head('whatsapp-android.txt')), 'whatsapp');
  assert.strictEqual(P.detect('WhatsApp Chat - Study group.txt', ''), 'whatsapp');
  assert.strictEqual(P.detect('instagram-me-2026/messages/inbox/x/message_1.json', '{'), 'instagram');
  assert.strictEqual(P.detect('your_facebook_activity/messages/inbox/x/message_1.json', ''), 'facebook');
  assert.strictEqual(P.detect('watch-history.json', '['), 'youtube');
  assert.strictEqual(P.detect('user_data_tiktok.json', '{'), 'tiktok');
  assert.strictEqual(P.detect('feed.xml', '<?xml?><rss version="2.0">'), 'blog');
  assert.strictEqual(P.detect('sns/screentime/2026-12.json', ''), 'screentime');
  assert.strictEqual(P.detect('json/chat_history.json', ''), 'snapchat');
  assert.strictEqual(P.detect('data/tweets.js', ''), 'x');
  assert.strictEqual(P.detect('KakaoTalk_20261201.txt', 'Talk_2026.12.1 21:03-1.txt'), null, 'KakaoTalk is not read here');
  assert.strictEqual(P.detect('screentime.csv', 'app,min'), null, 'a name alone is not enough');
  assert.strictEqual(P.detect('notes.txt', 'shopping list'), null);
});

test('onMessage hands each message over and stores none', () => {
  CASES.forEach((c) => {
    const text = read(c.file);
    const got = [];
    const onMessage = (m) => got.push(m);
    const p = P.createWhatsAppParser('', { onMessage });
    for (let i = 0; i < text.length; i += 11) p.push(text.slice(i, i + 11));
    const r = p.end();
    const whole = P.parseWhatsApp(text);
    assert.deepStrictEqual(got, whole.messages, c.file);
    assert.deepStrictEqual(r.messages, []);
    assert.deepStrictEqual(r.names, whole.names);
    assert.strictEqual(r.room, whole.room);
  });
});

test('separators and times inside message text stay intact', () => {
  const wa = P.parseWhatsApp('12/1/26, 3:24 PM - Sam Hill: time: 3:24 PM - meet: here\n');
  assert.strictEqual(wa.messages[0].who, 'Sam Hill');
  assert.strictEqual(wa.messages[0].text, 'time: 3:24 PM - meet: here');
});

test('24-hour clocks, four-digit years, lower-case and dotted am/pm', () => {
  const r = P.parseWhatsApp('12/1/2026, 15:24 - Sam Hill: a\n[12/2/2026, 00:30:10] Casey Rivers: b\n' +
    '12/3/26, 9:05 pm - Sam Hill: c\n12/4/26, 12:15 a.m. - Sam Hill: d\n12/5/26 7:00 AM - Sam Hill: e\n');
  assert.deepStrictEqual(r.messages.map((m) => stamp(m.t)), ['2026-12-1-15-24', '2026-12-2-0-30', '2026-12-3-21-5',
    '2026-12-4-0-15', '2026-12-5-7-0']);
});

test('slash dates are month first, unless a first number over 12 says day first', () => {
  const us = P.parseWhatsApp('3/4/26, 10:00 AM - Sam Hill: march\n');
  assert.strictEqual(stamp(us.messages[0].t), '2026-3-4-10-0');
  const uk = P.parseWhatsApp('31/12/2026, 21:05 - Sam Hill: a\n01/01/2027, 09:00 - Sam Hill: b\n02/01/2027, 09:00 - Sam Hill: c\n');
  assert.deepStrictEqual(uk.messages.map((m) => stamp(m.t)), ['2026-12-31-21-5', '2027-1-1-9-0', '2027-1-2-9-0'],
    'once a day over 12 leads, the file is read day first');
  const told = P.parseWhatsApp('02/01/2027, 09:00 - Sam Hill: c\n', '', { order: 'dmy' });
  assert.strictEqual(stamp(told.messages[0].t), '2027-1-2-9-0');
  assert.strictEqual(P.dateOrder('31/12/2026, 21:05 - Sam Hill: a\n'), 'dmy');
  assert.strictEqual(P.dateOrder('12/31/26, 9:05 PM - Sam Hill: a\n'), 'mdy');
  assert.strictEqual(P.dateOrder('1/2/26, 9:05 PM - Sam Hill: a\n'), null);
});

test('dotted and ISO dates', () => {
  const r = P.parseWhatsApp('31.12.26, 21:05 - Sam Hill: a\n2026-12-31, 21:06 - Sam Hill: b\n[31.12.26, 21:07:00] Sam Hill: c\n');
  assert.deepStrictEqual(r.messages.map((m) => stamp(m.t)), ['2026-12-31-21-5', '2026-12-31-21-6', '2026-12-31-21-7']);
});

test('a line before the first dated line is not a message', () => {
  const r = P.parseWhatsApp('some header\n12/1/26, 3:24 PM - Sam Hill: hi\n');
  assert.deepStrictEqual(r.messages.map((m) => m.text), ['hi']);
});
