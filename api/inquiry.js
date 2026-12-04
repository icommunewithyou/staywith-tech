/* ROR Labs — enquiries from businesses: a company, a contact name, an e-mail address to answer to, and a message.
   Kept until the operator removes them. Three a day per network; nothing about the sender's address is written down. */
'use strict';
const crypto = require('crypto');
const path = require('path');
const { jsonStore } = require('./store.js');
const { counter } = require('./suggest.js');

const LIMITS = { company: [2, 80], name: [2, 60], message: [10, 1000] };
const MAX_EMAIL = 120, PER_DAY = 3, MAX_KEPT = 500, DAY_MS = 86400000;
const EMAIL_RE = /^[^\s@<>]{1,64}@[^\s@<>]{1,100}\.[^\s@<>]{2,}$/;
const UNSAFE = /[<>]|\p{Cc}|\p{Cf}/u;
const fail = (error, code) => ({ error, code });

function cleanText(value, [min, max]) {
  if (typeof value !== 'string') return null;
  const text = value.normalize('NFKC').replace(/\s+/g, ' ').trim();
  return text.length >= min && text.length <= max && !UNSAFE.test(text) ? text : null;
}

function init(dataDir, opts) {
  const now = (opts && opts.now) || Date.now;
  const store = jsonStore(path.join(dataDir, 'inquiries.json'), 'inquiry');
  const sent = counter(DAY_MS, now);

  function submit(b, ip) {
    b = b || {};
    const company = cleanText(b.company, LIMITS.company), name = cleanText(b.name, LIMITS.name), message = cleanText(b.message, LIMITS.message);
    if (!company || !name || !message) return fail('text', 400);
    const email = typeof b.email === 'string' ? b.email.trim() : '';
    if (email.length > MAX_EMAIL || !EMAIL_RE.test(email)) return fail('email', 400);
    if (sent.count(ip) >= PER_DAY) return fail('rate', 429);
    if (store.all().length >= MAX_KEPT) return fail('full', 429);
    sent.add(ip);
    store.replace([{ id: crypto.randomBytes(8).toString('hex'), company, name, email, message, day: new Date(now()).toISOString().slice(0, 10) }].concat(store.all()));
    return { ok: true };
  }
  function admin() { return store.all().slice(); }
  function remove(id) {
    if (!store.all().some(q => q.id === id)) return fail('not found', 404);
    store.replace(store.all().filter(q => q.id !== id));
    return { ok: true };
  }
  return { submit, admin, remove, flush: store.flush };
}
module.exports = { init };
