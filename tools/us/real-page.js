'use strict';
/* A home page as it is served, read into a small document of our own, with the real browser core and the real page scripts
   run in it: what a visitor sees, not what the source says. Only what those scripts touch is here; no layout, no network.
   Not a test file. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const ROOT = path.join(__dirname, '../..');
const SITE = path.join(ROOT, 'site');
const { browserEngine } = require('../core-engine.js');
const MODEL = require('../../api/model.js');
const file = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
/* the readable core, put together as tools/build-core.js does */
const assemble = () => file('web-src/ror-core.js').replace('/*@ENGINE@*/', () => file('api/us/law-calc.js') + '\n' + browserEngine(file('api/engine.js')));

/* ---- a document ---- */
const VOID = new Set('area base br col embed hr img input link meta source track wbr circle path polyline line rect'.split(' '));
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
const decode = (s) => s.replace(/&(\w+);/g, (m, n) => (n in ENT ? ENT[n] : m));
const camel = (s) => s.replace(/-(\w)/g, (m, c) => c.toUpperCase());

class Text { constructor(t) { this.nodeType = 3; this.nodeValue = t; this.parentNode = null; } get textContent() { return this.nodeValue; } cloneNode() { return new Text(this.nodeValue); } }
class El {
  constructor(tag) {
    this.nodeType = 1; this.localName = tag.toLowerCase(); this.tagName = tag.toUpperCase(); this.attrs = {}; this.childNodes = []; this.parentNode = null; this.on = {};
    const style = this.style = { setProperty(k, v) { style[k] = v; } };
    this.offsetHeight = this.offsetTop = this.clientHeight = 0;
  }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  removeAttribute(k) { delete this.attrs[k]; }
  hasAttribute(k) { return k in this.attrs; }
  get id() { return this.attrs.id || ''; } set id(v) { this.attrs.id = v; }
  get className() { return this.attrs.class || ''; } set className(v) { this.attrs.class = v; }
  get hidden() { return 'hidden' in this.attrs; } set hidden(v) { if (v) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get value() { return this.typed !== undefined ? this.typed : this.attrs.value || ''; } set value(v) { this.typed = String(v); }
  get classList() {
    const el = this, has = (c) => el.className.split(/\s+/).includes(c), put = (c, on) => { const l = el.className.split(/\s+/).filter((x) => x && x !== c); el.className = (on ? l.concat(c) : l).join(' '); };
    return { contains: has, add: (c) => put(c, true), remove: (c) => put(c, false), toggle: (c, on) => { on = on === undefined ? !has(c) : on; put(c, on); return on; } };
  }
  get children() { return this.childNodes.filter((n) => n.nodeType === 1); }
  get firstChild() { return this.childNodes[0] || null; }
  get textContent() { return this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(t) { this.childNodes = []; if (t != null && t !== '') this.appendChild(new Text(String(t))); }
  set innerHTML(h) { this.childNodes = []; parseInto(this, String(h)); }
  appendChild(n) { if (n.parentNode) n.remove ? n.remove() : 0; n.parentNode = this; this.childNodes.push(n); return n; }
  insertBefore(n, ref) { const i = this.childNodes.indexOf(ref); n.parentNode = this; this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, n); return n; }
  remove() { const p = this.parentNode; if (p) p.childNodes = p.childNodes.filter((x) => x !== this); this.parentNode = null; }
  cloneNode(deep) { const c = new El(this.localName); Object.assign(c.attrs, this.attrs); if (deep) this.childNodes.forEach((n) => c.appendChild(n.cloneNode(true))); return c; }
  addEventListener(t, fn) { (this.on[t] = this.on[t] || []).push(fn); }
  removeEventListener() {}
  getBoundingClientRect() { return { width: 0, height: 0 }; }
  focus() {}
  scrollIntoView() {}
  matches(sel) { return sel.split(',').some((s) => fits(this, s.trim().split(/\s+/))); }
  closest(sel) { for (let e = this; e && e.nodeType === 1; e = e.parentNode) if (e.matches(sel)) return e; return null; }
  all() { return this.children.reduce((a, c) => a.concat(c, c.all()), []); }
  querySelectorAll(sel) { return this.all().filter((e) => e.matches(sel)); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
}
/* one step of a selector: tag, #id, .class, [attr], [attr="v"], :last-child, :not(...) */
function one(el, s) {
  let rest = s, ok = true;
  while (rest && ok) {
    let m;
    if ((m = /^:not\(([^)]*)\)/.exec(rest))) ok = !one(el, m[1]);
    else if ((m = /^:last-child/.exec(rest))) ok = !!el.parentNode && el.parentNode.children.slice(-1)[0] === el;
    else if ((m = /^\[([\w-]+)(?:="?([^"\]]*)"?)?\]/.exec(rest))) ok = el.hasAttribute(m[1]) && (m[2] === undefined || el.getAttribute(m[1]) === m[2]);
    else if ((m = /^#([\w-]+)/.exec(rest))) ok = el.id === m[1];
    else if ((m = /^\.([\w-]+)/.exec(rest))) ok = el.classList.contains(m[1]);
    else if ((m = /^[\w-]+/.exec(rest))) ok = el.localName === m[0].toLowerCase();
    else throw new Error('selector not known here: ' + s);
    rest = rest.slice(m[0].length);
  }
  return ok;
}
function fits(el, steps) {
  if (!one(el, steps[steps.length - 1])) return false;
  if (steps.length === 1) return true;
  for (let p = el.parentNode; p && p.nodeType === 1; p = p.parentNode) if (fits(p, steps.slice(0, -1))) return true;
  return false;
}
function parseInto(root, html) {
  const re = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([\w-]+)\s*>|<([\w-]+)((?:"[^"]*"|'[^']*'|[^>"'])*)>|[^<]+|</gi;
  let at = root, m;
  while ((m = re.exec(html))) {
    if (m[1]) { for (let e = at; e && e !== root; e = e.parentNode) if (e.localName === m[1].toLowerCase()) { at = e.parentNode; break; } }
    else if (m[2]) {
      const e = new El(m[2]), a = /([^\s=/"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g; let x;
      while ((x = a.exec(m[3]))) e.attrs[x[1]] = decode(x[2] !== undefined ? x[2] : x[3] !== undefined ? x[3] : x[4] || '');
      if (e.attrs.style) e.attrs.style.split(';').forEach((p) => { const i = p.indexOf(':'); if (i > 0) e.style[camel(p.slice(0, i).trim())] = p.slice(i + 1).trim(); });
      at.appendChild(e);
      if (/^(script|style)$/i.test(m[2])) { const end = html.toLowerCase().indexOf('</' + m[2].toLowerCase(), re.lastIndex); e.appendChild(new Text(html.slice(re.lastIndex, end))); re.lastIndex = end; at = e; }
      else if (!VOID.has(e.localName) && !/\/\s*$/.test(m[3])) at = e;
    } else if (m[0][1] !== '!') at.appendChild(new Text(decode(m[0])));
  }
}
function documentOf(html) {
  const doc = new El('#document'); parseInto(doc, html);
  const root = doc.querySelector('html');
  doc.documentElement = root; Object.defineProperty(root, 'lang', { get: () => root.getAttribute('lang') || '' });
  doc.head = doc.querySelector('head'); doc.body = doc.querySelector('body');
  doc.getElementById = (id) => doc.querySelector('#' + id);
  doc.createElement = (t) => Object.assign(new El(t), { ownerDocument: doc }); doc.createTextNode = (t) => new Text(t);
  doc.dispatchEvent = (e) => { (doc.on[e.type] || []).forEach((fn) => fn(e)); return true; };
  doc.createTreeWalker = (r) => { const list = []; (function go(n) { n.childNodes.forEach((c) => (c.nodeType === 3 ? list.push(c) : go(c))); })(r); let i = 0; return { nextNode: () => list[i++] || null }; };
  return doc;
}

/* The page of the visitor. page: a file of site/; at: the clock; store: what localStorage holds (values, not
   text); payload: the model's answer, null = none (then a saved one in store['ror-m'] is used, as on a real device).
   state: what the history entry holds. edit(html) may change the page first. Returns {doc, win, store, text(selector), fire(type, event)}: fire is an event of the window */
async function open({ page, at, store = {}, payload = MODEL.payload('us'), state = null, edit = (h) => h, scripts = ['ror-onboard.js'], fetch = () => null }) {
  const doc = documentOf(edit(fs.readFileSync(path.join(SITE, page), 'utf8')));
  const saved = {}; Object.keys(store).forEach((k) => { saved[k] = JSON.stringify(store[k]); });
  const wanted = [], none = () => {}, heard = {};
  doc.currentScript = { getAttribute: () => scripts.join('|') };
  const append = doc.head.appendChild.bind(doc.head);
  doc.head.appendChild = (n) => { if (n.localName === 'script') wanted.push(n); return append(n); };
  const box = {
    atob, btoa, TextEncoder, TextDecoder, Uint8Array, Promise, AbortController, clearTimeout, console, crypto: crypto.webcrypto, document: doc,
    setTimeout: (fn, ms) => (ms > 500 ? 0 : setTimeout(fn, ms)),   /* no reminder windows, no time limits */
    localStorage: { getItem: (k) => (k in saved ? saved[k] : null), setItem: (k, v) => { saved[k] = String(v); }, removeItem: (k) => { delete saved[k]; } },
    fetch: (url) => fetch(url) || (/\/model(\?set=us)?$/.test(url) && payload ? Promise.resolve({ ok: true, json: () => Promise.resolve(payload) }) : Promise.reject(new Error('offline'))),
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = (o || {}).detail; } },
    NodeFilter: { SHOW_TEXT: 4 }, location: { hash: '', search: '', pathname: '/' }, history: { state, pushState: none, replaceState: none, back: none }, navigator: {},
    addEventListener: (t, fn) => { (heard[t] = heard[t] || []).push(fn); }, removeEventListener: none, requestAnimationFrame: () => 0, matchMedia: () => ({ matches: true }), innerWidth: 1280, innerHeight: 800, clock: Date.parse(at),
  };
  box.window = box.self = box;
  vm.createContext(box);
  vm.runInContext('(function(at){var Real=Date;Date=class extends Real{constructor(...a){if(a.length)super(...a);else super(at);}static now(){return at;}};})(clock);delete this.clock;', box);
  vm.runInContext(assemble(), box);
  /* the core asks for the page scripts one after the other */
  for (let n = 0; n < scripts.length; n++) {
    for (let i = 0; i < 200 && wanted.length <= n; i++) await new Promise((r) => setTimeout(r, 5));
    if (!wanted[n]) throw new Error('the core did not ask for ' + scripts[n]);
    vm.runInContext(fs.readFileSync(path.join(SITE, 'assets', scripts[n]), 'utf8'), box, { filename: scripts[n] });
    const s = wanted[n]; if (s.onload) s.onload(); (s.on.load || []).forEach((fn) => fn());
    await new Promise((r) => setTimeout(r, 1));
  }
  return { doc, win: box, store: () => Object.fromEntries(Object.keys(saved).map((k) => [k, JSON.parse(saved[k])])), text: reader(doc), fire: (t, e) => (heard[t] || []).forEach((fn) => fn(e || {})) };
}
const reader = (doc) => (sel) => { const e = doc.querySelector(sel); if (!e) throw new Error('not on the page: ' + sel); return e.textContent.replace(/\s+/g, ' ').trim(); };
/* the page before any script ran */
const read = (page) => { const doc = documentOf(fs.readFileSync(path.join(SITE, page), 'utf8')); return { doc, text: reader(doc) }; };
/* a model of our own, locked the way api/model.js locks it: for a page that still has an older one */
function seal(bundle) {
  const t = crypto.randomBytes(16).toString('base64'), key = crypto.createHash('sha256').update(MODEL.SALT + t, 'utf8').digest(), iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv), ct = Buffer.concat([c.update(JSON.stringify(bundle), 'utf8'), c.final()]);
  return { v: 'test', t, d: Buffer.concat([iv, ct, c.getAuthTag()]).toString('base64') };
}
module.exports = { open, read, seal, documentOf, MODEL };
