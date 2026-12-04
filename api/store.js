/* ROR Labs — a small JSON file store: read once at start, written a moment after each change, and on flush().
   A file that cannot be read is set aside (never overwritten) and the store starts empty. */
'use strict';
const fs = require('fs');
const path = require('path');

const WRITE_DELAY_MS = 300;

function jsonStore(file, label) {
  let items = [];
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!saved || !Array.isArray(saved.items)) throw new Error('unexpected shape');
    items = saved.items;
  } catch (e) {
    if (e.code !== 'ENOENT') {
      const aside = file + '.bad-' + Date.now();
      try { fs.renameSync(file, aside); console.log(label + ': saved file was not usable (' + e.message + '), set aside as ' + path.basename(aside)); }
      catch (e2) { console.log(label + ': saved file was not usable and could not be set aside (' + e2.message + ')'); }
    }
  }
  let timer = null, writing = false, again = false, round = 0;
  function write() {
    if (writing) { again = true; return; }
    writing = true;
    const mine = ++round, tmp = file + '.tmp' + mine;
    const done = (err) => { if (err) console.log(label + ': could not save (' + err.message + ')'); writing = false; if (again) { again = false; write(); } };
    fs.writeFile(tmp, JSON.stringify({ items }), (err) => {
      if (err) return done(err);
      /* a flush() since this write began has already put newer items in place: throw this copy away */
      if (mine !== round) return fs.unlink(tmp, () => done());
      fs.rename(tmp, file, done);
    });
  }
  return {
    all: () => items,
    replace: (next) => { items = next; clearTimeout(timer); timer = setTimeout(write, WRITE_DELAY_MS); },
    /* written beside the file and moved into place, so a stop half way through never leaves a broken file */
    flush: () => { clearTimeout(timer); const tmp = file + '.tmp' + (++round); fs.writeFileSync(tmp, JSON.stringify({ items })); fs.renameSync(tmp, file); },
  };
}
/* The same care for a store shaped as one map (accounts, scores, alert subscriptions, places):
   - an unreadable file is set aside under another name, so starting empty can never overwrite it;
   - every write goes to a file beside the real one and is moved into place, and a failed write is logged;
   - saveNow() is for the few changes that must not be lost to a sudden stop (a sign-up); save() waits a moment. */
/* on Windows a scanner or indexer can hold the file for an instant and refuse the move: try a few times before giving up */
const MOVE_TRIES = 5;
function moveIntoPlace(tmp, file) {
  for (let attempt = 1; ; attempt++) {
    try { return fs.renameSync(tmp, file); }
    catch (e) { if (attempt >= MOVE_TRIES || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; }
  }
}
function mapStore(file, label) {
  let data = {};
  try {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) throw new Error('unexpected shape');
    data = saved;
  } catch (e) {
    if (e.code !== 'ENOENT') {
      const aside = file + '.bad-' + Date.now();
      try { fs.renameSync(file, aside); console.log(label + ': saved file was not usable (' + e.message + '), set aside as ' + path.basename(aside)); }
      catch (e2) { console.log(label + ': saved file was not usable and could not be set aside (' + e2.message + ')'); }
    }
  }
  let timer = null, round = 0;
  function saveNow() {
    clearTimeout(timer); timer = null;
    const tmp = file + '.tmp' + (++round);
    try { fs.writeFileSync(tmp, JSON.stringify(data)); moveIntoPlace(tmp, file); }
    catch (e) { console.log(label + ': could not save (' + e.message + ')'); try { fs.unlinkSync(tmp); } catch (e2) { /* nothing was written */ } }
  }
  /* a wait already running is kept, not pushed back: steady changes still reach the disk every moment */
  function save() { if (timer) return; timer = setTimeout(saveNow, WRITE_DELAY_MS); if (timer.unref) timer.unref(); }
  return { data, save, saveNow, flush: () => { if (timer) saveNow(); } };
}

/* A key the stored data depends on (the account key, the alert signing key): made once, then only ever read.
   If the file is there but cannot be read, starting with a new key would orphan everything stored under the old one,
   so the start is refused and the file is left for a person to look at. */
function readOrCreateJson(file, make, mode) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch (e) {
    if (e.code !== 'ENOENT') throw new Error(path.basename(file) + ' is there but cannot be read (' + e.message + '); not replacing it');
    const made = make(), tmp = file + '.new';
    /* written beside the file and moved into place: a stop half way through leaves no half-written key */
    fs.writeFileSync(tmp, JSON.stringify(made), { mode: mode || 0o600 });
    fs.renameSync(tmp, file);
    return made;
  }
  try { const parsed = JSON.parse(text); if (!parsed || typeof parsed !== 'object') throw new Error('unexpected shape'); return parsed; }
  catch (e) { throw new Error(path.basename(file) + ' is there but is not usable (' + e.message + '); not replacing it'); }
}
module.exports = { jsonStore, mapStore, readOrCreateJson };
