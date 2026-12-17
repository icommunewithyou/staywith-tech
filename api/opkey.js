/* The operator key: the one secret that opens the operator pages.

   Where the key comes from, in this order:
     1. <DATA_DIR>/operator-key.json — set or changed on the site's own page; only a salted scrypt hash is kept.
     2. the server setting PUSH_ADMIN_KEY — as before this file existed.
     3. neither: there is no key. A one-time setup code is written to <DATA_DIR>/operator-setup-code.txt, which only
        someone who can sign in to the server can read; that code and a new key set the key once.

   A key file that cannot be read locks the pages: it never falls back to the setting or reopens setup, because a
   damaged file must not hand the pages to whoever comes first. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY_FILE = 'operator-key.json';
const CODE_FILE = 'operator-setup-code.txt';
const OWNER_ONLY = 0o600;
const KEY_MIN = 12, KEY_MAX = 128;
const VISIBLE_ASCII = /^[\x21-\x7e]+$/;
const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   /* no I, O, 0, 1: they are misread */
const CODE_LENGTH = 20;
const SALT_BYTES = 16, HASH_BYTES = 32;
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const refused = (error, code) => ({ error, code });
function goodKey(key) { return typeof key === 'string' && key.length >= KEY_MIN && key.length <= KEY_MAX && VISIBLE_ASCII.test(key); }
function newCode() { let s = ''; for (let i = 0; i < CODE_LENGTH; i++) s += CODE_LETTERS[crypto.randomInt(0, CODE_LETTERS.length)]; return s; }
function scrypt(key, salt) { return crypto.scryptSync(Buffer.from(key, 'utf8'), salt, HASH_BYTES, SCRYPT); }
/* written beside the file and moved into place, so a crash leaves the old file or the new one, never half of one;
   the mode is set again because a left-over temporary file keeps the mode it was made with */
function writeOwnerOnly(file, text) {
  const tmp = file + '.tmp', fd = fs.openSync(tmp, 'w', OWNER_ONLY);
  try { fs.fchmodSync(fd, OWNER_ONLY); fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
/* the saved hash, or null when the file is not a key file this code wrote */
function parseSaved(raw) {
  const d = JSON.parse(raw);
  if (!d || d.v !== 1 || typeof d.salt !== 'string' || typeof d.hash !== 'string') return null;
  const salt = Buffer.from(d.salt, 'base64'), hash = Buffer.from(d.hash, 'base64');
  return salt.length >= SALT_BYTES && hash.length === HASH_BYTES ? { salt, hash } : null;
}

/**
 * @param {string} dataDir folder the key file and the setup code live in
 * @param {string} envKey  the key from the server settings, '' when there is none
 * @param {{ log?: (line: string) => void }} [opts]
 */
function init(dataDir, envKey, opts) {
  const log = (opts && opts.log) || (() => {});
  const keyFile = path.join(dataDir, KEY_FILE), codeFile = path.join(dataDir, CODE_FILE);
  /* comparing through a keyed digest made for this run: equal length for timingSafeEqual, and nothing reusable kept */
  const runSecret = crypto.randomBytes(32);
  const mark = (text) => crypto.createHmac('sha256', runSecret).update(String(text), 'utf8').digest();
  const same = (a, b) => crypto.timingSafeEqual(mark(a), mark(b));

  let saved = null, locked = false, lastGood = null, setupCode = '';
  if (fs.existsSync(keyFile)) {
    try { saved = parseSaved(fs.readFileSync(keyFile, 'utf8')); } catch (e) { saved = null; }
    if (!saved) { locked = true; log('operator key file could not be read: the operator pages stay locked'); }
  }
  const fromSettings = typeof envKey === 'string' ? envKey : '';
  const hasKey = () => !!saved || locked || !!fromSettings;

  if (!hasKey()) {
    try { setupCode = fs.readFileSync(codeFile, 'utf8').trim(); } catch (e) { setupCode = ''; }
    if (!new RegExp('^[' + CODE_LETTERS + ']{' + CODE_LENGTH + '}$').test(setupCode)) {
      setupCode = newCode();
      try { writeOwnerOnly(codeFile, setupCode + '\n'); } catch (e) { setupCode = ''; log('operator setup code could not be written (' + e.message + ')'); }
    }
  }

  function check(key) {
    if (typeof key !== 'string' || !key || key.length > KEY_MAX * 4 || locked) return false;
    if (saved) {
      if (lastGood && crypto.timingSafeEqual(lastGood, mark(key))) return true;
      if (!crypto.timingSafeEqual(saved.hash, scrypt(key, saved.salt))) return false;
      lastGood = mark(key);
      return true;
    }
    return !!fromSettings && same(key, fromSettings);
  }
  /* true once the new key is on disk and in use */
  function save(key) {
    const salt = crypto.randomBytes(SALT_BYTES), hash = scrypt(key, salt);
    try { writeOwnerOnly(keyFile, JSON.stringify({ v: 1, salt: salt.toString('base64'), hash: hash.toString('base64') })); }
    catch (e) { log('operator key could not be saved (' + e.message + ')'); return false; }
    saved = { salt, hash }; lastGood = mark(key);
    return true;
  }
  function setup(code, key) {
    if (hasKey()) return refused('configured', 409);
    if (!setupCode) return refused('nocode', 503);
    if (typeof code !== 'string' || !same(code.trim().toUpperCase(), setupCode)) return refused('code', 403);
    if (!goodKey(key)) return refused('key', 400);
    if (!save(key)) return refused('save', 500);
    setupCode = '';
    try { fs.unlinkSync(codeFile); } catch (e) { log('used operator setup code could not be removed (' + e.message + ')'); }
    log('operator key set');
    return { ok: true };
  }
  function change(current, key) {
    if (!check(current)) return refused('forbidden', 403);
    if (!goodKey(key)) return refused('key', 400);
    if (key === current) return refused('same', 400);
    if (!save(key)) return refused('save', 500);
    log('operator key changed');
    return { ok: true };
  }
  return { state: () => (locked ? { configured: true, locked: true } : { configured: hasKey() }), check, setup, change };
}

module.exports = { init, goodKey };
