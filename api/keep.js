/* ROR Labs — safekeeping: a copy of a person's answers that their browser locked with their passphrase (AES-256-GCM)
   before sending it. The server stores it as it comes and cannot open it: it holds no passphrase and no key.
   One file per account, named by the account's link key (never by the ID). Turned on by the person, dropped when
   they turn it off or delete the account. Who may write or read a copy is decided in account.js. */
'use strict';
const fs = require('fs');
const path = require('path');

const KEY_RE = /^[0-9a-f]{64}$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;
/* base64 characters of locked text one account may keep (about 384 KB of data); a request this size passes the web server in front, whose own limit is 1 MB */
const CT_MAX = 512 * 1024;
const SALT_MAX = 64, IV_MAX = 32;

function valid(b) {
  return !!(b && typeof b === 'object' && b.v === 1
    && typeof b.salt === 'string' && b.salt.length > 0 && b.salt.length <= SALT_MAX && B64_RE.test(b.salt)
    && typeof b.iv === 'string' && b.iv.length > 0 && b.iv.length <= IV_MAX && B64_RE.test(b.iv)
    && typeof b.ct === 'string' && b.ct.length > 0 && b.ct.length <= CT_MAX && B64_RE.test(b.ct));
}

function init(dataDir, opts) {
  const clock = (opts && opts.now) || Date.now;
  const dir = path.join(dataDir, 'keep');
  fs.mkdirSync(dir, { recursive: true });
  /* a stop in the middle of a write leaves a part-written file beside the copies: it is of no use to anyone */
  try { fs.readdirSync(dir).filter(name => /^[0-9a-f]{64}\.json\.tmp\d+$/.test(name)).forEach(name => fs.unlinkSync(path.join(dir, name))); }
  catch (e) { console.log('keep: could not clear part-written copies (' + e.message + ')'); }
  const fileOf = (key) => (typeof key === 'string' && KEY_RE.test(key) ? path.join(dir, key + '.json') : null);
  let round = 0;
  function put(key, blob) {
    const file = fileOf(key);
    if (!file) return { error: 'key' };
    if (!valid(blob)) return { error: 'blob' };
    const at = clock(), tmp = file + '.tmp' + (++round);
    try {
      /* written beside the file and moved into place: a stop half way through leaves the older copy whole */
      fs.writeFileSync(tmp, JSON.stringify({ v: 1, salt: blob.salt, iv: blob.iv, ct: blob.ct, at }), { mode: 0o600 });
      fs.renameSync(tmp, file);
    } catch (e) {
      console.log('keep: could not save (' + e.message + ')');
      try { fs.unlinkSync(tmp); } catch (e2) { /* nothing was written */ }
      return { error: 'save' };
    }
    return { ok: true, at };
  }
  function get(key) {
    const file = fileOf(key);
    if (!file) return null;
    let saved;
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch (e) { if (e.code !== 'ENOENT') console.log('keep: a saved copy could not be read (' + e.message + ')'); return null; }
    return valid(saved) ? { v: 1, salt: saved.salt, iv: saved.iv, ct: saved.ct, at: Number(saved.at) || 0 } : null;
  }
  function has(key) { const file = fileOf(key); return !!file && fs.existsSync(file); }
  function drop(key) {
    const file = fileOf(key);
    if (!file) return;
    try { fs.unlinkSync(file); } catch (e) { if (e.code !== 'ENOENT') console.log('keep: could not remove a copy (' + e.message + ')'); }
  }
  function count() { try { return fs.readdirSync(dir).filter(name => /^[0-9a-f]{64}\.json$/.test(name)).length; } catch (e) { return 0; } }
  return { put, get, has, drop, count };
}
module.exports = { init, valid, CT_MAX };
