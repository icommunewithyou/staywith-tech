/* ROR Labs — the community feed: signed-up people post a short tip or talk under their account ID, others reply,
   mark it helpful or report it. Stored per post: a random id, kind, area, region, the ID as shown, the account's link key,
   the time and the text. No address is stored; addresses are counted in memory only, to hold one network to a few posts a day.
   Everything public leaves through shown(): never a key, a report, or a time finer than the day. */
'use strict';
const path = require('path');
const crypto = require('crypto');
const { mapStore } = require('./store.js');
const SUGGEST = require('./suggest.js');

const KINDS = ['tip', 'talk'];
const AREA = /^M[1-9]$/;
const WHO = /^[0-9a-f]{64}$/;
const ID = /^[0-9a-f]{12}$/;
/* markup, control characters and invisible format characters; the zero-width joiner stays, because emoji are built with it */
const UNSAFE = /[<>]|\p{Cc}|(?!‍)\p{Cf}/u;
const JOINER = String.fromCharCode(0x200D);
const POST_MIN = 10;
const POST_MAX = 500;
const REPLY_MIN = 1;
const REPLY_MAX = 300;
const REPLIES_PER_POST = 50;
const MAX_POSTS = 5000;
const DAY_MS = 24 * 3600000;
/* per account per day; a "fresh" account (its first day) gets the smaller allowance */
const PER_DAY = { post: 10, reply: 30, report: 20, helpful: 100 };
const FRESH_PER_DAY = { post: 3, reply: 10, report: 20, helpful: 20 };
const ACTS = Object.keys(PER_DAY);
const POSTS_PER_IP = 20;
const REPORTS_TO_HIDE = 3;
const PAGE = 20;
const RECENT_FOR_OPERATOR = 100;
const MAX_CURSOR = 200;
const MAX_NAME = 40;

const isList = Array.isArray;
const keys = (list) => (isList(list) ? list.filter(k => typeof k === 'string' && WHO.test(k)) : []);
function goodReports(list) {
  return isList(list) ? list.filter(r => r && typeof r === 'object' && typeof r.who === 'string' && WHO.test(r.who)).map(r => ({ who: r.who, fresh: r.fresh === true })) : [];
}
/* shape only: what was accepted earlier stays, even if the wording rules are tightened later */
function goodReply(r) {
  if (!r || typeof r !== 'object' || typeof r.id !== 'string' || !ID.test(r.id) || typeof r.who !== 'string' || !WHO.test(r.who)) return null;
  if (typeof r.name !== 'string' || typeof r.text !== 'string' || !Number.isFinite(r.t)) return null;
  return { id: r.id, who: r.who, name: r.name.slice(0, MAX_NAME), t: r.t, text: r.text.slice(0, REPLY_MAX), reports: goodReports(r.reports), hidden: r.hidden === true, cleared: r.cleared === true };
}
function goodPost(p, regions) {
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !ID.test(p.id) || typeof p.who !== 'string' || !WHO.test(p.who)) return null;
  if (!KINDS.includes(p.kind) || !(p.area === '' || (typeof p.area === 'string' && AREA.test(p.area))) || !regions.includes(p.region)) return null;
  if (typeof p.name !== 'string' || typeof p.text !== 'string' || !Number.isFinite(p.t)) return null;
  return {
    id: p.id, kind: p.kind, area: p.area, region: p.region, who: p.who, name: p.name.slice(0, MAX_NAME), t: p.t, text: p.text.slice(0, POST_MAX),
    helpful: keys(p.helpful), reports: goodReports(p.reports), hidden: p.hidden === true, cleared: p.cleared === true,
    replies: (isList(p.replies) ? p.replies : []).map(goodReply).filter(Boolean).slice(0, REPLIES_PER_POST),
  };
}
const plainMap = (m) => (m && typeof m === 'object' && !isList(m) ? m : {});
const day = (t) => new Date(t).toISOString().slice(0, 10);
const newId = () => crypto.randomBytes(6).toString('hex');
const counted = (item) => item.reports.filter(r => !r.fresh).length;
const shownReply = (r) => ({ id: r.id, name: r.name, day: day(r.t), text: r.text });
function shown(p) {
  return { id: p.id, kind: p.kind, area: p.area, region: p.region, name: p.name, day: day(p.t), text: p.text, helpful: p.helpful.length, replies: p.replies.filter(r => !r.hidden).map(shownReply) };
}
/* order: more helpful first (when asked), then newer, then id; a cursor is the position of a page's last post */
function position(p, sort) { return [sort === 'helpful' ? p.helpful.length : 0, p.t, p.id]; }
function compare(a, b) { return (b[0] - a[0]) || (b[1] - a[1]) || (a[2] < b[2] ? 1 : a[2] > b[2] ? -1 : 0); }
function readCursor(after) {
  if (typeof after !== 'string' || !after || after.length > MAX_CURSOR) return null;
  try {
    const pos = JSON.parse(Buffer.from(after, 'base64url').toString('utf8'));
    return isList(pos) && pos.length === 3 && Number.isFinite(pos[0]) && Number.isFinite(pos[1]) && typeof pos[2] === 'string' ? pos : null;
  } catch (e) { return null; }
}
const writeCursor = (pos) => Buffer.from(JSON.stringify(pos)).toString('base64url');

function init(dataDir, opts) {
  const o = opts || {};
  const now = o.now || Date.now;
  const regions = o.regions || [];
  const hasContact = o.hasContact || SUGGEST.hasContact;
  const clean = o.clean || SUGGEST.clean;
  const maxPosts = o.maxPosts || MAX_POSTS;
  const store = mapStore(path.join(dataDir, 'feed.json'), 'feed');
  const data = store.data;
  data.posts = (isList(data.posts) ? data.posts : []).map(p => goodPost(p, regions)).filter(Boolean);
  data.blocked = plainMap(data.blocked);
  /* key -> { t: when they agreed that posts are public, name: the ID last used } */
  data.agreed = plainMap(data.agreed);
  /* key -> { post: [times], reply: [times], report: [times] } within the last day; kept apart from the posts so deleting one gives nothing back */
  data.acts = plainMap(data.acts);
  const fromIp = SUGGEST.counter(DAY_MS, now);

  const valid = (key) => typeof key === 'string' && WHO.test(key);
  const setPosts = (next) => { data.posts = next; store.save(); };
  const swapPost = (id, change) => setPosts(data.posts.map(p => (p.id === id ? change(p) : p)));
  const swapReply = (postId, replyId, change) => swapPost(postId, p => Object.assign({}, p, { replies: p.replies.map(r => (r.id === replyId ? change(r) : r)) }));
  const findPost = (id) => (typeof id === 'string' ? data.posts.find(p => p.id === id) : undefined);
  const findReply = (post, id) => (post && typeof id === 'string' ? post.replies.find(r => r.id === id) : undefined);

  function recent(key, what) { const a = data.acts[key]; const t = now(); return a && isList(a[what]) ? a[what].filter(x => t - x < DAY_MS) : []; }
  function used(key, what, isFresh) { return recent(key, what).length >= (isFresh ? FRESH_PER_DAY : PER_DAY)[what]; }
  const recentActs = (key) => { const a = {}; for (const what of ACTS) a[what] = recent(key, what); return a; };
  /* nothing older than a day is kept, for any account: one that did nothing since has no entry left */
  function prune() {
    const kept = {};
    for (const key of Object.keys(data.acts)) {
      if (!valid(key)) continue;
      const a = recentActs(key);
      if (ACTS.some(what => a[what].length)) kept[key] = a;
    }
    data.acts = kept;
  }
  function note(key, what) {
    prune();
    const a = recentActs(key);
    data.acts[key] = Object.assign(a, { [what]: a[what].concat(now()) });
    store.save();
  }
  prune();
  const isBlocked = (key) => data.blocked[key] !== undefined;
  /* who may write: a known account that has agreed and is not blocked; returns the reason when not */
  function gate(m) {
    if (!m || !valid(m.key)) return 'account';
    const name = typeof m.name === 'string' ? m.name.slice(0, MAX_NAME) : '';
    if (m.agree === true && !data.agreed[m.key]) { data.agreed[m.key] = { t: now(), name }; store.save(); }
    if (!data.agreed[m.key]) return 'consent';
    if (data.agreed[m.key].name !== name) { data.agreed[m.key] = { t: data.agreed[m.key].t, name }; store.save(); }
    return isBlocked(m.key) ? 'blocked' : null;
  }
  /* the cleaned words, or the reason they cannot be stored */
  function words(text, min, max) {
    if (typeof text !== 'string') return { error: 'short' };
    const w = clean(text);
    if (w.length < min) return { error: 'short' };
    if (w.length > max) return { error: 'long' };
    if (UNSAFE.test(w)) return { error: 'unsafe' };
    /* the contact check has its own, stricter view of invisible characters; the joiner is left out of what it sees */
    return hasContact(w.split(JOINER).join('')) ? { error: 'contact' } : { text: w };
  }

  function post(m) {
    const why = gate(m);
    if (why) return { error: why };
    if (!KINDS.includes(m.kind)) return { error: 'kind' };
    const area = m.area === undefined || m.area === null ? '' : m.area;
    if (typeof area !== 'string' || !(AREA.test(area) || (area === '' && m.kind === 'talk'))) return { error: 'area' };
    if (!regions.includes(m.region)) return { error: 'region' };
    const w = words(m.text, POST_MIN, POST_MAX);
    if (w.error) return w;
    if (used(m.key, 'post', m.fresh === true) || fromIp.count(m.ip) >= POSTS_PER_IP) return { error: 'rate' };
    const made = { id: newId(), kind: m.kind, area, region: m.region, who: m.key, name: data.agreed[m.key].name, t: now(), text: w.text, helpful: [], reports: [], hidden: false, cleared: false, replies: [] };
    fromIp.add(m.ip);
    note(m.key, 'post');
    const all = data.posts.concat(made);
    setPosts(all.slice(Math.max(0, all.length - maxPosts)));
    return { ok: true, post: shown(made) };
  }
  function reply(m) {
    const why = gate(m);
    if (why) return { error: why };
    const parent = findPost(m.postId);
    if (!parent || parent.hidden) return { error: 'none' };
    const w = words(m.text, REPLY_MIN, REPLY_MAX);
    if (w.error) return w;
    if (used(m.key, 'reply', m.fresh === true)) return { error: 'rate' };
    if (parent.replies.length >= REPLIES_PER_POST) return { error: 'full' };
    const made = { id: newId(), who: m.key, name: data.agreed[m.key].name, t: now(), text: w.text, reports: [], hidden: false, cleared: false };
    note(m.key, 'reply');
    swapPost(parent.id, p => Object.assign({}, p, { replies: p.replies.concat(made) }));
    return { ok: true, reply: shownReply(made) };
  }
  function helpful(m) {
    const p = m && valid(m.key) ? findPost(m.postId) : undefined;
    if (!p || p.hidden) return { error: 'none' };
    if (isBlocked(m.key)) return { error: 'blocked' };
    if (p.who === m.key) return { error: 'own' };
    const on = !p.helpful.includes(m.key);
    if (used(m.key, 'helpful', m.fresh === true)) return { error: 'rate' };
    note(m.key, 'helpful');
    const next = on ? p.helpful.concat(m.key) : p.helpful.filter(k => k !== m.key);
    swapPost(p.id, x => Object.assign({}, x, { helpful: next }));
    return { ok: true, on, count: next.length };
  }
  function report(m) {
    const p = m && valid(m.key) ? findPost(m.postId) : undefined;
    if (!p || p.hidden) return { error: 'none' };
    if (isBlocked(m.key)) return { error: 'blocked' };
    const onReply = m.replyId !== undefined && m.replyId !== null;
    const target = onReply ? findReply(p, m.replyId) : p;
    if (!target || target.hidden) return { error: 'none' };
    if (target.who === m.key) return { error: 'own' };
    if (target.reports.some(r => r.who === m.key)) return { ok: true, hidden: false };
    if (used(m.key, 'report', false)) return { error: 'rate' };
    const reports = target.reports.concat({ who: m.key, fresh: m.fresh === true });
    const next = Object.assign({}, target, { reports });
    const hide = !target.cleared && counted(next) >= REPORTS_TO_HIDE;
    const changed = Object.assign(next, { hidden: hide });
    note(m.key, 'report');
    if (onReply) swapReply(p.id, target.id, () => changed); else swapPost(p.id, () => changed);
    return { ok: true, hidden: hide };
  }
  function dropPost(id) { setPosts(data.posts.filter(p => p.id !== id)); }
  function dropReply(postId, replyId) { swapPost(postId, p => Object.assign({}, p, { replies: p.replies.filter(r => r.id !== replyId) })); }
  function remove(m) {
    const p = m && valid(m.key) ? findPost(m.postId) : undefined;
    if (!p) return { error: 'none' };
    if (m.replyId === undefined || m.replyId === null) {
      if (p.who !== m.key) return { error: 'forbidden' };
      dropPost(p.id);
      return { ok: true };
    }
    const r = findReply(p, m.replyId);
    if (!r) return { error: 'none' };
    if (r.who !== m.key) return { error: 'forbidden' };
    dropReply(p.id, r.id);
    return { ok: true };
  }
  function list(q) {
    const f = q || {};
    const region = regions.includes(f.region) ? f.region : null;
    const area = typeof f.area === 'string' && AREA.test(f.area) ? f.area : null;
    const kind = KINDS.includes(f.kind) ? f.kind : null;
    const sort = f.sort === 'helpful' ? 'helpful' : 'new';
    const from = readCursor(f.after);
    const ranked = data.posts
      .filter(p => !p.hidden && (!region || p.region === region) && (!area || p.area === area) && (!kind || p.kind === kind))
      .map(p => ({ p, pos: position(p, sort) }))
      .filter(x => !from || compare(from, x.pos) < 0)
      .sort((a, b) => compare(a.pos, b.pos));
    const page = ranked.slice(0, PAGE);
    return { items: page.map(x => shown(x.p)), next: ranked.length > PAGE ? writeCursor(page[page.length - 1].pos) : null };
  }
  /* the operator's view: this is the only place a key leaves the store, so an account can be blocked */
  function admin() {
    const replyRow = (p, r) => ({ postId: p.id, replyId: r.id, name: r.name, key: r.who, day: day(r.t), text: r.text, reports: r.reports.length, hidden: r.hidden, cleared: r.cleared });
    const postRow = (p) => ({ postId: p.id, replyId: null, kind: p.kind, area: p.area, region: p.region, name: p.name, key: p.who, day: day(p.t), text: p.text, reports: p.reports.length, helpful: p.helpful.length, hidden: p.hidden, cleared: p.cleared });
    const newest = data.posts.slice().reverse();
    const hidden = [];
    for (const p of newest) {
      if (p.hidden) hidden.push(postRow(p));
      for (const r of p.replies) if (r.hidden) hidden.push(replyRow(p, r));
    }
    return {
      hidden,
      recent: newest.filter(p => !p.hidden).slice(0, RECENT_FOR_OPERATOR).map(p => Object.assign(postRow(p), { replies: p.replies.map(r => replyRow(p, r)) })),
      blocked: Object.keys(data.blocked).map(key => ({ key, name: data.blocked[key] })),
    };
  }
  function without(key) {
    return data.posts.filter(p => p.who !== key).map(p => Object.assign({}, p, {
      replies: p.replies.filter(r => r.who !== key).map(r => Object.assign({}, r, { reports: r.reports.filter(x => x.who !== key) })),
      helpful: p.helpful.filter(k => k !== key),
      reports: p.reports.filter(x => x.who !== key),
    }));
  }
  function block(key) { data.blocked[key] = (data.agreed[key] && data.agreed[key].name) || ''; store.save(); }
  function decide(m) {
    const action = m && m.action;
    if (!['remove', 'restore', 'block', 'unblock', 'purge'].includes(action)) return { error: 'action' };
    if (action === 'block' || action === 'unblock' || action === 'purge') {
      if (!valid(m.key)) return { error: 'none' };
      if (action === 'unblock') { delete data.blocked[m.key]; store.save(); return { ok: true }; }
      block(m.key);
      if (action === 'purge') setPosts(data.posts.filter(p => p.who !== m.key).map(p => Object.assign({}, p, { replies: p.replies.filter(r => r.who !== m.key) })));
      return { ok: true };
    }
    const p = findPost(m.postId);
    const onReply = m.replyId !== undefined && m.replyId !== null;
    const target = onReply ? findReply(p, m.replyId) : p;
    if (!target) return { error: 'none' };
    if (action === 'remove') { if (onReply) dropReply(p.id, target.id); else dropPost(p.id); return { ok: true }; }
    /* looked at and put back: later reports are still kept, but they no longer hide it */
    const restored = (x) => Object.assign({}, x, { hidden: false, cleared: true, reports: [] });
    if (onReply) swapReply(p.id, target.id, restored); else swapPost(p.id, restored);
    return { ok: true };
  }
  /* the account is deleted: everything it wrote or marked goes, and so does every note that it ever agreed or was blocked */
  function forget(key) {
    if (!valid(key)) return { error: 'account' };
    delete data.agreed[key]; delete data.acts[key]; delete data.blocked[key];
    setPosts(without(key));
    return { ok: true };
  }
  function stats() {
    return { posts: data.posts.length, hidden: data.posts.filter(p => p.hidden).length, blocked: Object.keys(data.blocked).length };
  }
  return { post, reply, helpful, report, remove, list, admin, decide, forget, stats, flush: store.saveNow };
}

module.exports = { init };
