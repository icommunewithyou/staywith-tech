/* Mind & relationships: Meta (Instagram, Facebook, Threads), YouTube, TikTok, Snapchat, X, blog and screen-time files,
   and which entries of an export ZIP are worth opening. Invented content only. Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const P = require('../../site/assets/ror-mind-parse2.js');
const M = require('../../site/assets/ror-mind.js');

const FIX = path.join(__dirname, 'fixtures', 'mind');
const read = (name) => fs.readFileSync(path.join(FIX, name), 'utf8');
const json = (name) => JSON.parse(read(name));
const file = (name, as) => ({ name: as || name, text: read(name) });
const U = (d, h, m) => Date.UTC(2026, 11, d, h, m);
const SALT = 'c2FsdHNhbHRzYWx0c2FsdA==';
const moji = (s) => Buffer.from(s, 'utf8').toString('latin1');
const days = (msgs) => new Set(msgs.map((m) => new Date(m.t).toDateString())).size;

/* ---------------------------------------------------------------- the shared module */
test('the new parsers extend RORMindParse; no KakaoTalk left', () => {
  const base = require('../../site/assets/ror-mind-parse.js');
  assert.equal(P, base, 'one namespace');
  ['parseMeta', 'parseYouTube', 'parseTikTok', 'parseSnapchat', 'parseX', 'parseBlog', 'units', 'zipPlan', 'fixMeta', 'stamp',
    'createWhatsAppParser', 'detect'].forEach((f) => assert.equal(typeof P[f], 'function', f));
  assert.equal(P.parseKakao, undefined);
  assert.equal(P.createKakaoParser, undefined);
  assert.equal(P.ME, '\u0001me');
});

/* ---------------------------------------------------------------- Meta */
test('display names that are also object words ("constructor", "__proto__") are names like any other', () => {
  const odd = ['constructor', '__proto__', 'toString', 'hasOwnProperty'];
  const j = { participants: odd.concat(['Sam Hill']).map((name) => ({ name })),
    messages: odd.concat(['Sam Hill']).map((who, i) => ({ sender_name: who, timestamp_ms: U(1, 10, i), content: 'hello ' + i })) };
  const r = P.parseMeta(j);
  assert.deepEqual(r.names.slice().sort(), odd.concat(['Sam Hill']).sort());
  assert.equal(r.messages.length, 5);
  assert.equal(Object.getPrototypeOf({}), Object.prototype, 'nothing leaked into Object.prototype');
  const second = { participants: [{ name: 'valueOf' }], messages: [{ sender_name: 'valueOf', timestamp_ms: U(2, 10, 0), content: 'see you again' }] };
  const merged = P.units('instagram', [{ text: JSON.stringify(j) }, { text: JSON.stringify(second) }]);
  assert.equal(merged.length, 1, 'one thread in two files');
  assert.deepEqual(merged[0].names.slice().sort(), odd.concat(['Sam Hill', 'valueOf']).sort());
  const rows = M.toRows(r, 'Sam Hill', SALT, []);
  assert.equal(rows.reduce((n, x) => n + x.them.n, 0), 4, 'every other name counts as a partner');
});

test('accents and emoji broken by a Meta export come back', () => {
  assert.equal(P.fixMeta('caf\u00c3\u00a9'), 'caf\u00e9');
  assert.equal(P.fixMeta(moji('see you \ud83d\ude0a')), 'see you \ud83d\ude0a');
  assert.equal(P.fixMeta('plain text'), 'plain text');
  assert.equal(P.fixMeta('already caf\u00e9 \ud83d\ude0a'), 'already caf\u00e9 \ud83d\ude0a', 'a string that is not latin-1 stays as it is');
  assert.equal(P.fixMeta('caf\u00e9'), 'caf\u00e9', 'bytes that are not UTF-8 stay as they are');
  assert.equal(P.fixMeta(null), '');
});

test('an Instagram inbox thread: words fixed, oldest first, t straight from timestamp_ms', () => {
  const r = P.parseMeta(json('meta-inbox.json'));
  assert.equal(r.source, 'instagram');
  assert.equal(r.room, 'Casey Rivers');
  assert.deepEqual(r.names, ['Casey Rivers', 'Sam Hill']);
  assert.deepEqual(r.messages.map((m) => m.text), ['Did you eat lunch?', 'hi', 'Thanks! Let\u2019s meet at the caf\u00e9 again \ud83d\ude0a']);
  assert.deepEqual(r.messages.map((m) => m.who), ['Casey Rivers', 'Sam Hill', 'Sam Hill']);
  assert.deepEqual(r.messages.map((m) => m.t), [U(1, 3, 5), U(1, 3, 10), U(2, 14, 30)]);
  assert.equal(r.me, undefined, 'who is me is asked, as for a chat');
  assert.equal(P.parseMeta(json('meta-inbox.json'), 'facebook').source, 'facebook');
});

test('Meta reactions and attachment notes are not words', () => {
  const r = P.parseMeta({ participants: [], messages: [
    { sender_name: 'Sam Hill', timestamp_ms: 1, content: 'Sam Hill sent an attachment.' },
    { sender_name: 'Sam Hill', timestamp_ms: 2, content: 'Reacted \u2764 to your message' },
    { sender_name: 'Sam Hill', timestamp_ms: 3, content: 'Casey liked a message' },
    { sender_name: 'Sam Hill', timestamp_ms: 4, content: 'real words', is_unsent: false },
    { sender_name: 'Sam Hill', timestamp_ms: 5, content: 'gone', is_unsent: true }] });
  assert.deepEqual(r.messages.map((m) => m.text), ['real words']);
});

test('Threads posts are all mine', () => {
  const r = P.parseMeta(json('threads.json'));
  assert.equal(r.source, 'instagram');
  assert.equal(r.me, P.ME);
  assert.deepEqual(r.names, [P.ME]);
  assert.equal(r.messages.length, 3);
  assert.ok(r.messages.every((m) => m.who === P.ME));
  assert.equal(r.messages[0].text, 'A quiet day today');
  assert.equal(r.messages[1].text, 'Went for a long walk \u2600\ufe0f');
  assert.equal(r.messages[0].t, U(3, 12, 0));
});

test('a thread split over message_1 and message_2 is one conversation', () => {
  const a = json('meta-inbox.json');
  const older = { participants: a.participants, title: a.title,
    messages: [{ sender_name: 'Casey Rivers', timestamp_ms: U(1, 2, 0), content: 'long time no see' }] };
  const out = P.units('instagram', [{ name: 'inbox/casey_123/message_1.json', text: JSON.stringify(a) },
    { name: 'inbox/casey_123/message_2.json', text: JSON.stringify(older) }]);
  assert.equal(out.length, 1);
  assert.equal(out[0].messages.length, 4);
  assert.equal(out[0].messages[0].text, 'long time no see');
  assert.deepEqual(out[0].names, ['Casey Rivers', 'Sam Hill']);
});

/* ---------------------------------------------------------------- YouTube */
test('YouTube comments are all mine; watch history is kept apart as times only', () => {
  const r = P.parseYouTube([file('youtube-comments.html', 'my-comments.html'), file('youtube-watch.json', 'watch-history.json')]);
  assert.equal(r.source, 'youtube');
  assert.equal(r.me, P.ME);
  assert.equal(r.messages.length, 3);
  assert.ok(r.messages.every((m) => m.who === P.ME));
  assert.deepEqual(r.messages.map((m) => m.t), [U(1, 3, 4) + 5000, U(2, 15, 30), U(3, 23, 59)]);
  assert.equal(r.messages[0].text, 'Looks delicious & I will try it');
  assert.deepEqual(r.watch, [Date.UTC(2026, 11, 1, 2, 50, 0, 123), U(2, 15, 0), U(3, 23, 40), U(4, 10, 0)]);
  assert.ok(r.watch.every((t) => typeof t === 'number'), 'times only');
});

test('YouTube My Activity HTML in English: U.S. time zones, no caption words', () => {
  const r = P.parseYouTube([file('youtube-activity.html', 'MyActivity.html')]);
  assert.deepEqual(r.messages.map((m) => m.text), ['Great video, thanks!', 'We should go there']);
  assert.deepEqual(r.messages.map((m) => m.t), [Date.UTC(2026, 11, 2, 2, 5, 12), U(2, 15, 30)]);
});

test('YouTube comments and live chat in the newer CSV form', () => {
  const csv = 'Comment ID,Channel ID,Comment Create Timestamp,Price,Parent Comment ID,Post ID,Video ID,Comment Text\n' +
    'c1,ch,2026-12-01T03:04:05.000+00:00,0,,,v1,"{""text"":""Nice video, thanks""}"\n' +
    'c2,ch,2026-12-02T15:30:00+00:00,0,,,v2,"{""takeoutSegments"":[{""text"":""two lines\\n""},{""text"":""comment""}]}"\n';
  const chat = 'Live Chat ID,Channel ID,Live Chat Create Timestamp,Price,Video ID,Live Chat Text\n' +
    'l1,ch,2026-12-03T12:00:00Z,0,v3,"{""text"":""hello everyone""}"\n';
  const r = P.parseYouTube([{ name: 'comments.csv', text: csv }, { name: 'live chats.csv', text: chat }]);
  assert.deepEqual(r.messages.map((m) => m.text), ['Nice video, thanks', 'two lines\ncomment', 'hello everyone']);
  assert.deepEqual(r.messages.map((m) => m.t), [U(1, 3, 4) + 5000, U(2, 15, 30), U(3, 12, 0)]);
  assert.deepEqual(r.watch, []);
});

test('time stamps: ISO, mail dates, Takeout English, X, with or without a zone', () => {
  const T = Date.UTC(2026, 11, 1, 17, 4, 5);
  assert.equal(P.stamp('2026-12-01T17:04:05Z'), T);
  assert.equal(P.stamp('2026-12-01 12:04:05 EST'), T);
  assert.equal(P.stamp('2026-12-01T12:04:05-05:00'), T);
  assert.equal(P.stamp('Tue, 01 Dec 2026 12:04:05 -0500'), T);
  assert.equal(P.stamp('Dec 1, 2026, 12:04:05\u202fPM EST'), T);
  assert.equal(P.stamp('Dec 1, 2026, 9:04:05 AM PST'), T);
  assert.equal(P.stamp('Dec 1, 2026, 10:04:05 AM MST'), T);
  assert.equal(P.stamp('Dec 1, 2026, 11:04:05 AM CST'), T);
  assert.equal(P.stamp('Dec 1, 2026, 7:04:05 AM HST'), T);
  assert.equal(P.stamp('Dec 1, 2026, 8:04:05 AM AKST'), T);
  assert.equal(P.stamp('Jul 4, 2026, 12:00:00 PM EDT'), Date.UTC(2026, 6, 4, 16, 0, 0));
  assert.equal(P.stamp('Jul 4, 2026, 9:00:00 AM PDT'), Date.UTC(2026, 6, 4, 16, 0, 0));
  assert.equal(P.stamp('Dec 1, 2026, 5:04:05 PM GMT'), T);
  assert.equal(P.stamp('Dec 1, 2026 at 12:04 PM GMT-05:00'), Date.UTC(2026, 11, 1, 17, 4, 0));
  assert.equal(P.stamp('Tue Dec 01 17:04:05 +0000 2026'), T, 'X created_at');
  assert.equal(P.stamp('2026-12-01 12:04:05'), new Date(2026, 11, 1, 12, 4, 5).getTime(), 'no zone: local');
  assert.equal(P.stamp('2026-12-01 12:04:05', 'UTC'), Date.UTC(2026, 11, 1, 12, 4, 5));
  assert.equal(P.stamp('2026-12-01 12:04:05 ESTIMATED'), new Date(2026, 11, 1, 12, 4, 5).getTime(), 'a word is no zone');
  assert.equal(P.stamp('yesterday'), null);
  assert.equal(P.stamp('2026-13-45 99:00:00'), null);
});

/* ---------------------------------------------------------------- TikTok */
test('TikTok: comments mine, chats mine by the account name, watch history apart', () => {
  const r = P.parseTikTok(json('tiktok-user_data.json'));
  assert.equal(r.source, 'tiktok');
  assert.equal(r.me, P.ME);
  assert.deepEqual(r.messages.map((m) => m.text), ['So cute', 'Where is this?']);
  assert.ok(r.messages.every((m) => m.who === P.ME));
  assert.equal(r.messages[0].t, U(1, 13, 2), 'TikTok dates are UTC');
  assert.equal(r.watch.length, 3);
  assert.equal(r.chats.length, 1);
  const c = r.chats[0];
  assert.equal(c.source, 'tiktok');
  assert.equal(c.me, P.ME);
  assert.equal(c.room, 'casey.rivers');
  assert.deepEqual(c.messages.map((m) => m.who), ['casey.rivers', P.ME, 'casey.rivers']);
  assert.deepEqual(c.names, ['casey.rivers', P.ME]);
});

test('TikTok without an account name: who is me is asked', () => {
  const j = json('tiktok-user_data.json');
  delete j.Profile;
  const c = P.parseTikTok(j).chats[0];
  assert.equal(c.me, undefined);
  assert.deepEqual(c.names, ['casey.rivers', 'sam_hill']);
});

/* ---------------------------------------------------------------- Snapchat */
test('Snapchat: one conversation per friend or group, mine by IsSender, text only', () => {
  const out = P.parseSnapchat(json('snapchat-chat_history.json'));
  assert.equal(out.length, 2);
  const [a, g] = out;
  assert.equal(a.source, 'snapchat');
  assert.equal(a.me, P.ME);
  assert.equal(a.room, 'casey.rivers');
  assert.deepEqual(a.messages.map((m) => [m.who, m.text]), [['casey.rivers', 'are we still on for tonight?'],
    [P.ME, 'yes! see you at 8'], ['casey.rivers', 'home safe']], 'snaps and stickers are skipped');
  assert.deepEqual(a.messages.map((m) => m.t), [U(1, 18, 0), U(1, 18, 2), U(2, 4, 10)]);
  assert.equal(g.room, 'Book club');
  assert.deepEqual(g.names, ['jamie.fox', P.ME]);
});

test('Snapchat: the time string is used when microseconds are missing; the older Sent/Received form reads too', () => {
  const j = json('snapchat-chat_history.json');
  j['casey.rivers'].forEach((m) => { delete m['Created(microseconds)']; });
  assert.deepEqual(P.parseSnapchat(j)[0].messages.map((m) => m.t), [U(1, 18, 0), U(1, 18, 2), U(2, 4, 10)]);
  const old = P.parseSnapchat({
    'Received Saved Chat History': [{ From: 'casey.rivers', 'Media Type': 'TEXT', Created: '2026-12-01 18:00:00 UTC', Text: 'hey' }],
    'Sent Saved Chat History': [{ To: 'casey.rivers', 'Media Type': 'TEXT', Created: '2026-12-01 18:01:00 UTC', Text: 'hi!' },
      { To: 'casey.rivers', 'Media Type': 'MEDIA', Created: '2026-12-01 18:02:00 UTC', Text: '' }] });
  assert.equal(old.length, 1);
  assert.deepEqual(old[0].messages.map((m) => [m.who, m.text]), [['casey.rivers', 'hey'], [P.ME, 'hi!']]);
  assert.deepEqual(P.parseSnapchat([]), []);
});

test('Snapchat: a friend whose username starts with "sent" is still someone else; odd keys do not break reading', () => {
  const msg = (m) => Object.assign({ 'Media Type': 'TEXT', Created: '2026-12-01 18:00:00 UTC', IsSender: false }, m);
  const out = P.parseSnapchat({
    sentosa_01: [msg({ From: 'sentosa_01', Content: 'hello there' }), msg({ From: 'sentosa_01', Content: 'mine', IsSender: true, Created: '2026-12-01 18:01:00 UTC' })],
    constructor: [msg({ From: 'constructor', Content: 'hi' })],
    __proto__x: [msg({ From: '__proto__', Content: 'yo' })] });
  const sent = out.find((u) => u.room === 'sentosa_01');
  assert.deepEqual(sent.messages.map((m) => m.who), ['sentosa_01', P.ME]);
  assert.deepEqual(out.find((u) => u.room === 'constructor').names, ['constructor']);
  assert.deepEqual(out.find((u) => u.room === '__proto__x').names, ['__proto__']);
  assert.equal(Object.prototype.polluted, undefined);
});

/* ---------------------------------------------------------------- X */
const X_FILES = () => [file('x-account.js', 'data/account.js'), file('x-tweets.js', 'data/tweets.js'),
  file('x-tweets-part1.js', 'data/tweets-part1.js'), file('x-direct-messages.js', 'data/direct-messages.js'),
  file('x-direct-messages-group.js', 'data/direct-messages-group.js')];

test('X: own posts (no retweets) and each DM conversation, mine by the account id', () => {
  const out = P.parseX(X_FILES());
  assert.equal(out.length, 3);
  const [posts, dm, group] = out;
  assert.equal(posts.source, 'x');
  assert.equal(posts.me, P.ME);
  assert.deepEqual(posts.names, [P.ME]);
  assert.deepEqual(posts.messages.map((m) => m.text), ['Coffee first, then we plan the week', 'cannot sleep again & tired',
    '@casey_test thanks for the tip!']);
  assert.deepEqual(posts.messages.map((m) => m.t), [U(1, 14, 0), U(2, 3, 30), U(3, 16, 45)]);
  assert.equal(dm.me, P.ME);
  assert.equal(dm.room, '1001-2002');
  assert.deepEqual(dm.messages.map((m) => [m.who, m.text]), [['2002', 'how was the trip?'], [P.ME, 'so good, we loved it']]);
  assert.deepEqual(group.messages.map((m) => m.who), ['3003', P.ME], 'join events are not messages');
});

test('X without account.js: DMs wait for a chosen me; posts are still mine', () => {
  const out = P.parseX(X_FILES().filter((f) => !/account/.test(f.name)));
  assert.equal(out[0].me, P.ME);
  assert.equal(out[1].me, undefined);
  assert.deepEqual(out[1].names, ['2002', '1001']);
});

test('X files without the window.YTD prefix are named by their file name', () => {
  const bare = (f) => ({ name: f.name, text: f.text.replace(/^window\.YTD\.\w+\.part\d+ = /, '') });
  const out = P.parseX(X_FILES().map(bare));
  assert.equal(out.length, 3);
  assert.equal(out[1].me, P.ME);
  assert.throws(() => P.parseX([{ name: 'data/tweets.js', text: 'window.YTD.tweets.part0 = [{bad' }]));
});

/* ---------------------------------------------------------------- blog */
test('a blog RSS: every post mine, words without markup, times from the feed', () => {
  const r = P.parseBlog(read('blog-rss.xml'));
  assert.equal(r.source, 'blog');
  assert.equal(r.me, P.ME);
  assert.equal(r.room, 'https://blog.example.test/sam');
  assert.equal(r.messages.length, 3);
  assert.ok(r.messages.every((m) => m.who === P.ME));
  assert.equal(r.messages[0].text, 'Today was a quiet day. Tomorrow I will walk & rest.');
  assert.equal(r.messages[1].text, 'Had dinner with a friend');
  assert.deepEqual(r.messages.map((m) => m.t), [U(1, 12, 30), U(2, 14, 45), U(2, 23, 0)]);
});

test('an Atom feed reads the same way; something that is not a feed gives nothing', () => {
  const atom = '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Sam</title><link href="https://b.example.test/"/>' +
    '<entry><title>Post</title><published>2026-12-01T07:30:00-05:00</published><content type="html">&lt;p&gt;A good day&lt;/p&gt;</content></entry></feed>';
  const r = P.parseBlog(atom);
  assert.equal(r.messages.length, 1);
  assert.equal(r.messages[0].text, 'A good day');
  assert.equal(r.messages[0].t, U(1, 12, 30));
  assert.equal(P.parseBlog('shopping list').messages.length, 0);
});

/* ---------------------------------------------------------------- own posts count as mine and nothing else */
test('own posts become rows with me set and no partners', () => {
  const r = P.parseBlog(read('blog-rss.xml'));
  const rows = M.toRows(r, r.me, SALT);
  assert.equal(rows.length, days(r.messages));
  assert.ok(rows.every((x) => x.src === 'blog' && x.meSet === true && x.them.n === 0));
  assert.equal(rows.reduce((n, x) => n + x.me.n, 0), 3);
  assert.ok(rows.every((x) => Object.keys(x.partners).length === 0));
});

test('a fixed conversation id keeps a later, overlapping feed from counting twice', () => {
  const r = P.parseBlog(read('blog-rss.xml'));
  const later = { source: 'blog', room: r.room, names: r.names, messages: r.messages.slice(1) };
  const conv = M.nameHash(SALT, 'blog|' + r.room);
  const b1 = M.createRowBuilder({ source: 'blog', meName: P.ME, salt: SALT, conv });
  r.messages.forEach(b1.add);
  const b2 = M.createRowBuilder({ source: 'blog', meName: P.ME, salt: SALT, conv });
  later.messages.forEach(b2.add);
  const all = M.upsert(b1.end(), b2.end());
  assert.equal(all.length, days(r.messages));
  assert.ok(all.every((x) => x.conv === conv));
});

/* ---------------------------------------------------------------- what kind of file is it */
test('detect: exact export names decide alone, otherwise the content must say', () => {
  assert.equal(P.detect('my-blog-notes.txt', 'to do today'), null);
  assert.equal(P.detect('feed.xml', '<?xml?><rss version="2.0">'), 'blog');
  assert.equal(P.detect('blog.xml', '<?xml version="1.0"?><notes/>'), null);
  assert.equal(P.detect('a.xml', '<feed xmlns="http://www.w3.org/2005/Atom">'), 'blog');
  assert.equal(P.detect('instagram-me/your_instagram_activity/messages/inbox/casey_1/message_1.json', ''), 'instagram');
  assert.equal(P.detect('your_facebook_activity/messages/inbox/casey_1/message_2.json', ''), 'facebook');
  assert.equal(P.detect('message_1.json', read('meta-inbox.json').slice(0, 2048)), 'instagram');
  assert.equal(P.detect('message_1.json', read('meta-inbox.json').slice(0, 2048), 'facebook'), 'facebook', 'the folder says which Meta service');
  assert.equal(P.detect('message_1.json', '{}'), null);
  assert.equal(P.detect('threads_and_replies.json', read('threads.json').slice(0, 2048)), 'instagram');
  assert.equal(P.detect('user_data.json', ''), 'tiktok');
  assert.equal(P.detect('user_data_tiktok.json', ''), 'tiktok');
  assert.equal(P.detect('export.json', read('tiktok-user_data.json').slice(0, 2048)), 'tiktok');
  assert.equal(P.detect('watch-history.json', ''), 'youtube');
  assert.equal(P.detect('history.json', read('youtube-watch.json').slice(0, 2048)), 'youtube');
  assert.equal(P.detect('a.html', read('youtube-comments.html').slice(0, 2048)), 'youtube');
  assert.equal(P.detect('comments.csv', 'Comment ID,Channel ID,Comment Create Timestamp,Price'), 'youtube');
  assert.equal(P.detect('chat_history.json', ''), 'snapchat');
  assert.equal(P.detect('mydata/json/chat_history.json', ''), 'snapchat');
  assert.equal(P.detect('chats.json', read('snapchat-chat_history.json').slice(0, 2048)), 'snapchat');
  assert.equal(P.detect('data/tweets.js', ''), 'x');
  assert.equal(P.detect('tweets-part1.js', ''), 'x');
  assert.equal(P.detect('direct-messages-group.js', ''), 'x');
  assert.equal(P.detect('account.js', read('x-account.js').slice(0, 2048)), 'x');
  assert.equal(P.detect('archive.js', read('x-tweets.js').slice(0, 2048)), 'x');
  assert.equal(P.detect('account.js', 'var a = 1;'), null);
  assert.equal(P.detect('instagram.txt', 'hello'), null);
  assert.equal(P.detect('tiktok-notes.txt', 'hello'), null);
  assert.equal(P.detect('youtube.txt', 'hello'), null);
  assert.equal(P.detect('snapchat.txt', 'hello'), null);
  assert.equal(P.detect('screentime/2026-12.json', ''), 'screentime');
  assert.equal(P.detect('2026-12.json', ''), null);
  assert.equal(P.detect('screentime-2026-12.json', read('screentime-2026-12.json')), 'screentime');
  assert.equal(P.detect('screentime.csv', 'app,min'), null);
});

test('the screen-time fixture reads into rows', () => {
  const rows = M.usageRows(json('screentime-2026-12.json'));
  assert.equal(rows.length, 3);
  assert.equal(rows[0].min, 50);
  assert.equal(rows[1].min, 45);
  assert.equal(rows[2].night, 30);
});

/* ---------------------------------------------------------------- export ZIPs: what to open */
const E = (name, size) => ({ name, size: size || 100, offset: 0, method: 8 });
test('zipPlan opens only the inbox JSON, one group per thread, never the media', () => {
  const entries = [E('your_instagram_activity/messages/inbox/casey_1/message_1.json'), E('your_instagram_activity/messages/inbox/casey_1/message_2.json'),
    E('your_instagram_activity/messages/inbox/casey_1/photos/1.jpg', 5e6), E('your_instagram_activity/messages/inbox/sam_2/message_1.json'),
    E('your_instagram_activity/messages/inbox/sam_2/videos/2.mp4', 9e7), E('your_instagram_activity/threads/threads_and_replies.json'),
    E('media/posts/202612/a.jpg'), E('personal_information/personal_information/personal_information.json'), E('index.html')];
  const plan = P.zipPlan('instagram-sam-2026-12-21.zip', entries);
  assert.deepEqual(plan.groups.map((g) => [g.src, g.kind, g.entries.map((e) => e.name.split('/').slice(-2).join('/'))]), [
    ['instagram', 'whole', ['casey_1/message_1.json', 'casey_1/message_2.json']],
    ['instagram', 'whole', ['sam_2/message_1.json']],
    ['instagram', 'whole', ['threads/threads_and_replies.json']]]);
  assert.equal(plan.big, 0);
  const opened = [].concat(...plan.groups.map((g) => g.entries.map((e) => e.name)));
  assert.ok(!opened.some((n) => /\.(jpg|mp4|html)$/.test(n)));
});

test('zipPlan: which Meta service, TikTok, YouTube Takeout, chats and screen time', () => {
  const fb = P.zipPlan('facebook-sam-2026.zip', [E('your_facebook_activity/messages/inbox/a_1/message_1.json')]);
  assert.equal(fb.groups[0].src, 'facebook');
  const old = P.zipPlan('export.zip', [E('messages/inbox/a_1/message_1.json')], 'facebook');
  assert.equal(old.groups[0].src, 'facebook', 'the folder decides when the ZIP does not say');
  const none = P.zipPlan('export.zip', [E('messages/inbox/a_1/message_1.json')]);
  assert.equal(none.groups[0].src, null);
  const tk = P.zipPlan('TikTok_Data.zip', [E('user_data_tiktok.json'), E('Posts/1.mp4')]);
  assert.deepEqual(tk.groups.map((g) => [g.src, g.entries.length]), [['tiktok', 1]]);
  const yt = P.zipPlan('takeout-2026.zip', [E('Takeout/YouTube and YouTube Music/comments/comments.csv'),
    E('Takeout/YouTube and YouTube Music/history/watch-history.json'), E('Takeout/YouTube and YouTube Music/videos/v.mp4'),
    E('Takeout/YouTube and YouTube Music/live chats/live chats.csv'), E('Takeout/archive_browser.html')]);
  assert.deepEqual(yt.groups.map((g) => [g.src, g.entries.length]), [['youtube', 3]]);
  const wa = P.zipPlan('WhatsApp Chat - Study group.zip', [E('_chat.txt'), E('00000012-PHOTO-2026-12-01.jpg')]);
  assert.deepEqual(wa.groups.map((g) => [g.kind, g.entries[0].name]), [['text', '_chat.txt']]);
  const st = P.zipPlan('staywith.zip', [E('sns/screentime/2026-12.json'), E('sns/screentime/2026-11.json')]);
  assert.deepEqual(st.groups.map((g) => [g.src, g.kind]), [['screentime', 'usage'], ['screentime', 'usage']]);
});

test('zipPlan: a Snapchat download opens chat_history.json only', () => {
  const plan = P.zipPlan('mydata~1766000000000.zip', [E('index.html'), E('json/chat_history.json'), E('json/account.json'),
    E('html/chat_history.html'), E('chat_media/2026-12-01_b~abc.jpg', 3e6), E('memories/2026-12-01_xyz-main.mp4', 2e7)]);
  assert.deepEqual(plan.groups.map((g) => [g.src, g.kind, g.entries.map((e) => e.name)]), [['snapchat', 'whole', ['json/chat_history.json']]]);
});

test('zipPlan: an X archive is one group with posts, DMs and the account, never media', () => {
  const plan = P.zipPlan('twitter-2026-12-21-abc.zip', [E('Your archive.html'), E('data/account.js'), E('data/tweets.js'),
    E('data/tweets-part1.js'), E('data/tweet-headers.js'), E('data/direct-messages.js'), E('data/direct-messages-group.js'),
    E('data/direct-message-headers.js'), E('data/tweets_media/1-a.jpg', 4e6), E('data/like.js'), E('assets/js/ondemand.js')]);
  assert.equal(plan.groups.length, 1);
  assert.equal(plan.groups[0].src, 'x');
  assert.equal(plan.groups[0].kind, 'whole');
  assert.deepEqual(plan.groups[0].entries.map((e) => e.name), ['data/account.js', 'data/tweets.js', 'data/tweets-part1.js',
    'data/direct-messages.js', 'data/direct-messages-group.js']);
});

test('zipPlan skips an entry bigger than the limit and says so', () => {
  const plan = P.zipPlan('instagram-sam.zip', [E('messages/inbox/a_1/message_1.json', 70 << 20), E('messages/inbox/b_1/message_1.json', 10)], null, 64 << 20);
  assert.equal(plan.groups.length, 1);
  assert.equal(plan.big, 1);
});

test('units: own posts are flagged mine, chats wait for a chosen me, empty files give nothing', () => {
  const tk = P.units('tiktok', [file('tiktok-user_data.json', 'user_data.json')]);
  assert.equal(tk.length, 2);
  assert.ok(tk.every((u) => u.me === P.ME));
  const yt = P.units('youtube', [file('youtube-watch.json', 'watch-history.json')]);
  assert.equal(yt.length, 0, 'watch history alone does not feed the measures in v1');
  assert.equal(P.units('blog', [{ name: 'a.xml', text: '<notes/>' }]).length, 0);
  const ig = P.units('instagram', [file('meta-inbox.json', 'message_1.json')]);
  assert.equal(ig.length, 1);
  assert.equal(ig[0].me, undefined);
  assert.throws(() => P.units('instagram', [{ name: 'message_1.json', text: '{bad' }]));
  assert.deepEqual(P.units('kakao', [{ name: 'a.txt', text: 'x' }]), []);
});

test('units: Snapchat and X carry me, so the page never asks who the person is', () => {
  const sc = P.units('snapchat', [file('snapchat-chat_history.json', 'json/chat_history.json')]);
  assert.equal(sc.length, 2);
  assert.ok(sc.every((u) => u.me === P.ME && u.source === 'snapchat'));
  const x = P.units('x', X_FILES());
  assert.equal(x.length, 3);
  assert.ok(x.every((u) => u.me === P.ME && u.source === 'x'));
  assert.deepEqual(x[0].names, [P.ME], 'posts: the page counts them as solo own posts');
  assert.throws(() => P.units('snapchat', [{ name: 'chat_history.json', text: '{bad' }]));
  assert.deepEqual(P.units('x', [file('x-account.js', 'data/account.js')]), [], 'the account alone holds no words');
});

test('Snapchat and X rows hold counts only', () => {
  const x = P.units('x', X_FILES());
  const rows = M.toRows(x[1], P.ME, SALT, []);
  const text = JSON.stringify(rows);
  ['trip', 'loved', '2002', '1001'].forEach((w) => assert.ok(text.indexOf(w) < 0, w));
  assert.equal(rows.reduce((n, r) => n + r.me.n, 0), 1);
  assert.equal(rows[0].me.we, 1);
});
