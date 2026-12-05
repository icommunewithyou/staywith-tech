/* ROR Labs — "Pass it on": visitors leave one thing that lowered a risk for them; nothing is shown until the operator approves it.
   Stored per tip: a random id, the area, the text, the day and its status. Nothing about who wrote it (no address, no token).
   Addresses are counted in memory only, to hold one sender to a few tips a day and to slow guesses at the operator key. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const AREA = /^M[1-9]$/;
/* what a note is about: a way to lower a risk (needs an area), the site itself, or anything else */
const KINDS = ['risk', 'site', 'other'];
const MIN_LEN = 10;
const MAX_LEN = 280;
const PER_DAY = 3;
const DAY_MS = 24 * 3600000;
const MAX_PENDING = 200;
const MAX_APPROVED = 2000;
const SHOWN = 50;
const KEY_TRIES = 10;
const HOUR_MS = 3600000;
const MAX_TRACKED = 5000;
/* replying to a sender: when a signed-in sender asks for it, their account's lookup key (account.js) is kept with the tip.
   The key always comes from the server after it has checked the account; nothing the visitor types is used as a link. */
const WHO = /^[0-9a-f]{64}$/;
const PUSH_ID = /^[0-9a-f]{32}$/;
const MAX_MSG = 500;
const MAX_THREAD = 20;
const ANSWERS_PER_DAY = 10;

const LINK = /h(tt|xx)ps?:|www\.|[a-z0-9-]+\.(com|net|org|io|co|info|biz|us|ly|me|app|shop|xyz|site|online|store|link|tech|ai|tv|ru|cn|dev|cc|de|edu|kr|gl|gg|uk)\b|[a-z0-9-]{2,}\.[a-z]{2,}\/|\s\.\s*(com|net|org)\b|\w\s*([([]\s*dot\s*[)\]]|\bdot\b)\s*(com|net|org)\b/i;
const MAIL = /@|[([]\s*at\s*[)\]]/i;
const MESSENGER = /\b(telegram|whatsapp|snapchat|discord)\b/i;
const SPELLED = /\b(zero|oh|one|two|three|four|five|six|seven|eight|nine)\b/gi;
/* phone shapes only: 3-3-4, seven or more single digits in a row, or one unbroken run of nine or more */
const PHONE = /\(?\d{3}\)?[\s.-]*\d{3}[\s.-]*\d{4}|(\b\d\b[\s.-]*){7,}|\d{9,}/;
/* angle brackets, control characters and invisible or direction-changing characters */
const UNSAFE = /[<>]|\p{Cc}|\p{Cf}/u;
const MARKS = /\p{Mn}/gu;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function clean(text) { return text.replace(/\s+/g, ' ').trim(); }
function hasContact(text) {
  if (UNSAFE.test(text)) return true;
  const plain = text.normalize('NFKC').replace(MARKS, '');
  if (LINK.test(plain) || MAIL.test(plain) || MESSENGER.test(plain)) return true;
  return PHONE.test(plain.replace(SPELLED, '0'));
}
/* null when the tip can be stored, otherwise the reason */
function problem(kind, area, text) {
  if (!KINDS.includes(kind)) return 'kind';
  if (kind === 'risk' && (typeof area !== 'string' || !AREA.test(area))) return 'area';
  if (typeof text !== 'string') return 'text';
  if (text.length < MIN_LEN || text.length > MAX_LEN) return 'length';
  if (hasContact(text)) return 'contact';
  return null;
}
/* a message in a thread: plain words, no markup or hidden characters */
function messageText(text) {
  if (typeof text !== 'string') return null;
  const words = clean(text);
  return words.length >= 1 && words.length <= MAX_MSG && !UNSAFE.test(words) ? words : null;
}
function goodMessage(m) { return !!m && typeof m === 'object' && (m.from === 'us' || m.from === 'you') && messageText(m.text) === m.text && DAY.test(m.day || ''); }
/* the stored form of a tip; reply details are present only when the sender asked for replies */
function stored(i, status) {
  const item = { id: i.id, kind: i.kind, area: i.area, text: i.text, day: i.day, status: status || i.status };
  if (typeof i.who !== 'string' || !WHO.test(i.who)) return item;
  item.who = i.who;
  if (typeof i.push === 'string' && PUSH_ID.test(i.push)) item.push = i.push;
  const msgs = Array.isArray(i.msgs) ? i.msgs.filter(goodMessage).slice(0, MAX_THREAD).map(m => ({ from: m.from, text: m.text, day: m.day })) : [];
  if (msgs.length) item.msgs = msgs;
  return item;
}
/* shape only: what was accepted earlier stays, even if the wording rules are tightened later */
function wellFormed(item) {
  return !!item && typeof item === 'object' && typeof item.id === 'string' && KINDS.includes(item.kind) && (item.kind === 'risk' ? typeof item.area === 'string' && AREA.test(item.area) : item.area === '')
    && typeof item.text === 'string' && item.text.length <= MAX_LEN && DAY.test(item.day || '')
    && (item.status === 'pending' || item.status === 'approved');
}
function load(file, stamp) {
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch (e) {
    if (e.code !== 'ENOENT') console.log('suggest: starting empty, saved file not readable (' + e.message + ')');
    return [];
  }
  try {
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved && saved.items)) throw new Error('no items list');
    /* tips saved before kinds existed are risk tips */
    return saved.items.map(i => (i && typeof i === 'object' && i.kind === undefined ? Object.assign({}, i, { kind: 'risk' }) : i))
      .filter(wellFormed).map(i => stored(i));
  } catch (e) {
    /* keep the unreadable file for the operator instead of writing over it */
    const aside = file + '.bad-' + stamp;
    try { fs.renameSync(file, aside); console.log('suggest: saved file was not usable (' + e.message + '), set aside as ' + path.basename(aside)); }
    catch (e2) { console.log('suggest: saved file was not usable and could not be set aside (' + e2.message + ')'); }
    return [];
  }
}
/* one network, one sender: an IPv6 address is counted by its /64 */
function sender(ip) {
  const a = String(ip || '');
  if (a.indexOf(':') < 0 || a.indexOf('.') >= 0) return a;
  return a.split(':').slice(0, 4).join(':');
}
/* counts events per sender inside a time window; memory only, forgotten once the window has passed */
function counter(windowMs, now) {
  const seen = new Map();
  function recent(key) { const t = now(); return (seen.get(key) || []).filter(x => t - x < windowMs); }
  function prune() { for (const key of Array.from(seen.keys())) if (!recent(key).length) seen.delete(key); }
  return {
    count: (ip) => recent(sender(ip)).length,
    add: (ip) => { prune(); if (seen.size > MAX_TRACKED) seen.clear(); const key = sender(ip); seen.set(key, recent(key).concat(now())); },
    size: () => seen.size,
  };
}

function init(dataDir, opts) {
  const now = (opts && opts.now) || Date.now;
  const file = path.join(dataDir, 'suggest.json');
  let items = load(file, now());
  let timer = null, writing = false, again = false;
  const sent = counter(DAY_MS, now);
  const wrongKey = counter(HOUR_MS, now);
  const answered = counter(DAY_MS, now);
  const today = () => new Date(now()).toISOString().slice(0, 10);
  const swap = (id, next) => { items = items.map(i => (i.id === id ? next : i)); persist(); };

  /* one write at a time; a change made meanwhile is written right after */
  function write() {
    if (writing) { again = true; return; }
    writing = true;
    const done = (err) => { if (err) console.log('suggest: could not save (' + err.message + ')'); writing = false; if (again) { again = false; write(); } };
    fs.writeFile(file + '.tmp', JSON.stringify({ items }), (err) => { if (err) return done(err); fs.rename(file + '.tmp', file, done); });
  }
  function persist() { clearTimeout(timer); timer = setTimeout(write, 300); if (timer.unref) timer.unref(); }
  /* written beside the file and moved into place, so a stop half way through never leaves a broken file */
  function flush() { clearTimeout(timer); fs.writeFileSync(file + '.tmpf', JSON.stringify({ items })); fs.renameSync(file + '.tmpf', file); }

  function submit(body, ip, link) {
    const kind = body && body.kind !== undefined ? body.kind : 'risk';
    const area = kind === 'risk' ? body && body.area : '';
    const text = body && typeof body.text === 'string' ? clean(body.text) : null;
    const why = problem(kind, area, text);
    if (why) return { error: why, code: 400 };
    const who = link && link.who !== undefined && link.who !== null ? link.who : null;
    if (who !== null && (typeof who !== 'string' || !WHO.test(who))) return { error: 'who', code: 400 };
    if (sent.count(ip) >= PER_DAY) return { error: 'rate', code: 429 };
    if (items.filter(i => i.status === 'pending').length >= MAX_PENDING) return { error: 'full', code: 429 };
    sent.add(ip);
    if (items.some(i => i.status === 'pending' && i.kind === kind && i.area === area && i.text === text && (i.who || null) === who)) return { ok: true };
    items = items.concat(stored({ id: crypto.randomBytes(8).toString('hex'), kind, area, text, day: today(), status: 'pending', who: who || undefined, push: link ? link.push : undefined }));
    persist();
    return { ok: true };
  }
  function approvedNewestFirst() { return items.filter(i => i.status === 'approved').reverse(); }
  function list() {
    return { items: approvedNewestFirst().slice(0, SHOWN).map(i => ({ kind: i.kind, area: i.area, text: i.text, month: i.day.slice(0, 7) })) };
  }
  function admin() {
    const row = i => ({ id: i.id, kind: i.kind, area: i.area, text: i.text, day: i.day, canReply: !!i.who, who: i.who || null, msgs: i.msgs || [] });
    return { pending: items.filter(i => i.status === 'pending').map(row), approved: approvedNewestFirst().map(row) };
  }
  function decide(body) {
    const id = body && body.id, action = body && body.action;
    if (typeof id !== 'string' || !['approve', 'reject', 'remove'].includes(action)) return { error: 'action', code: 400 };
    const item = items.find(i => i.id === id);
    if (!item || (action !== 'remove' && item.status !== 'pending')) return { error: 'not found', code: 404 };
    if (action === 'approve') {
      const kept = items.filter(i => i.id !== id);
      const approved = kept.filter(i => i.status === 'approved');
      const oldest = approved.length >= MAX_APPROVED ? approved[0].id : null;
      items = kept.filter(i => i.id !== oldest).concat(stored(item, 'approved'));
    } else {
      items = items.filter(i => i.id !== id);
    }
    persist();
    return { ok: true };
  }
  /* operator → sender. Returns the sender's alert address, if we have one, so the caller can send a notification */
  function message(body) {
    const words = messageText(body && body.text);
    if (!body || typeof body.id !== 'string' || words === null) return { error: 'text', code: 400 };
    const item = items.find(i => i.id === body.id);
    if (!item) return { error: 'not found', code: 404 };
    if (!item.who) return { error: 'no reply', code: 409 };
    const msgs = item.msgs || [];
    if (msgs.length >= MAX_THREAD) return { error: 'thread full', code: 409 };
    swap(item.id, stored(Object.assign({}, item, { msgs: msgs.concat({ from: 'us', text: words, day: today() }) })));
    return { ok: true, push: item.push || null };
  }
  /* sender → their own threads, once we have written to them; also notes where an alert can reach them */
  function inbox(who, pushId) {
    if (typeof who !== 'string' || !WHO.test(who)) return { error: 'who', code: 400 };
    const mine = items.filter(i => i.who === who);
    if (typeof pushId === 'string' && PUSH_ID.test(pushId) && mine.some(i => i.push !== pushId)) {
      items = items.map(i => (i.who === who ? stored(Object.assign({}, i, { push: pushId })) : i));
      persist();
    }
    return { threads: mine.filter(i => i.msgs && i.msgs.length).map(i => ({ ref: i.id, kind: i.kind, area: i.area, text: i.text, msgs: i.msgs })) };
  }
  function answer(who, body, ip) {
    const words = messageText(body && body.text);
    if (typeof who !== 'string' || !WHO.test(who) || !body || typeof body.ref !== 'string' || words === null) return { error: 'text', code: 400 };
    const item = items.find(i => i.id === body.ref && i.who === who && i.msgs && i.msgs.length);
    if (!item) return { error: 'not found', code: 404 };
    if (answered.count(ip) >= ANSWERS_PER_DAY) return { error: 'rate', code: 429 };
    /* half of a thread is kept for our side, so a sender cannot close it by filling it */
    if (item.msgs.length >= MAX_THREAD || item.msgs.filter(m => m.from === 'you').length >= MAX_THREAD / 2) return { error: 'thread full', code: 409 };
    answered.add(ip);
    swap(item.id, stored(Object.assign({}, item, { msgs: item.msgs.concat({ from: 'you', text: words, day: today() }) })));
    return { ok: true };
  }
  /* the account is deleted ("Delete everything"): the tip stays, but nothing links it to the sender any more */
  function forget(who) {
    if (typeof who !== 'string' || !WHO.test(who)) return { error: 'who', code: 400 };
    const cleared = items.filter(i => i.who === who).length;
    if (cleared) { items = items.map(i => (i.who === who ? stored(Object.assign({}, i, { who: undefined })) : i)); persist(); }
    return { ok: true, cleared };
  }
  /* alerts were turned off in a browser: stop keeping its alert address with any note */
  function dropPush(pushId) {
    const hit = items.filter(i => i.push && i.push === pushId).length;
    if (hit) { items = items.map(i => (i.push === pushId ? stored(Object.assign({}, i, { push: undefined })) : i)); persist(); }
    return hit;
  }
  return {
    submit, list, admin, decide, flush, message, inbox, answer, forget, dropPush,
    keyFail: (ip) => wrongKey.add(ip),
    keyBlocked: (ip) => wrongKey.count(ip) >= KEY_TRIES,
    tracked: () => sent.size(),
  };
}

module.exports = { init, counter, sender, hasContact, clean };
