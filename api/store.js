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
module.exports = { jsonStore };
