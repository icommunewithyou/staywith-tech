/* The Content-Security-Policy header for staywith.tech: the list of places the browser may load things from.
   Anything not on the list is refused by the browser, so a script slipped into a page cannot run or phone home.

   node tools/csp.js           prints the policy
   node tools/csp.js --write   puts it into Caddyfile, kvm4_config/Caddyfile and kvm4_config/setup.py

   The policy is built from site/: every inline <script> block gets its sha256 on the list (change one character of
   such a block and its hash changes: run --write again, tools/us/csp.test.js says so). The outside addresses are
   written out below; the test checks them against what the pages and scripts really load.
   The header is sent by Caddy for staywith.tech only. nginx.conf is shared with the Korean site on the server, which
   loads other things, so the header is not put there. tools/dev-server.js sends the same header in the preview. */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const SITE = path.join(ROOT, 'site');
const HEADER = 'Content-Security-Policy';
const TARGETS = ['Caddyfile', 'kvm4_config/Caddyfile', 'kvm4_config/setup.py'];
const CDNJS = 'https://cdnjs.cloudflare.com';
const INLINE_SCRIPT = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g;

function pages(site) { return fs.readdirSync(site).filter(f => f.endsWith('.html')).sort(); }
/* a page as git stores it, with LF line endings */
function pageText(site, f) { return fs.readFileSync(path.join(site, f), 'utf8').split('\r\n').join('\n'); }
function sha256(text) { return crypto.createHash('sha256').update(text, 'utf8').digest('base64'); }
/* A block that spans several lines is listed twice: as stored (LF) and as a Windows copy of the file holds it (CRLF).
   The hash covers every character, so without the second one a site uploaded from a Windows folder would have its own scripts refused. */
function blockHashes(block) { const lf = block.split('\r\n').join('\n'), crlf = lf.split('\n').join('\r\n'); return crlf === lf ? [sha256(lf)] : [sha256(lf), sha256(crlf)]; }
function inlineHashes(site) {
  const found = new Set();
  pages(site).forEach(f => { const html = pageText(site, f); let m; INLINE_SCRIPT.lastIndex = 0; while ((m = INLINE_SCRIPT.exec(html))) blockHashes(m[1]).forEach(h => found.add(h)); });
  return Array.from(found).sort();
}
/* the file readers still fetched from cdnjs, if any: once they are served from this site, cdnjs drops off the list by itself */
function usesCdnjs(site) { return fs.readFileSync(path.join(site, 'assets/ror-files.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').includes(CDNJS); }

function policy(site) {
  site = site || SITE;
  const cdn = usesCdnjs(site) ? [CDNJS] : [];
  const rules = [
    ['default-src', ["'self'"]],
    /* 'wasm-unsafe-eval' lets the screenshot reader start its WebAssembly engine; it does not allow eval() */
    ['script-src', ["'self'", "'wasm-unsafe-eval'"].concat(inlineHashes(site).map(h => "'sha256-" + h + "'"), cdn)],
    ['style-src', ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://cdn.jsdelivr.net']],
    ['font-src', ["'self'", 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net']],
    ['img-src', ["'self'", 'data:', 'blob:']],
    ['connect-src', ["'self'", 'https://nominatim.openstreetmap.org'].concat(cdn)],
    ['worker-src', ["'self'"].concat(cdn.length ? ['blob:'] : [])],
    ['manifest-src', ["'self'"]],
    ['object-src', ["'none'"]],
    ['base-uri', ["'self'"]],
    ['form-action', ["'self'"]],
    ['frame-ancestors', ["'self'"]]
  ];
  return rules.map(r => r[0] + ' ' + r[1].join(' ')).join('; ');
}

/* the policy a config file holds now, or null */
function held(text) { const m = String(text).match(new RegExp('header ' + HEADER + ' "([^"\\n]*)"')); return m ? m[1] : null; }
function withPolicy(text, value) {
  const line = 'header ' + HEADER + ' "' + value + '"';
  if (held(text) != null) return text.replace(new RegExp('header ' + HEADER + ' "[^"\\n]*"'), () => line);
  /* first time: right after the line that opens the staywith.tech site */
  if (!/\nstaywith\.tech \{\n/.test(text)) throw new Error('no "staywith.tech {" block to put the header in');
  return text.replace(/\nstaywith\.tech \{\n/, (open) => open + '\t' + line + '\n');
}

module.exports = { policy, held, withPolicy, inlineHashes, pages, pageText, HEADER, TARGETS, CDNJS };

if (require.main === module) {
  const value = policy();
  if (process.argv[2] === '--write') {
    TARGETS.forEach(t => { const p = path.join(ROOT, t), before = fs.readFileSync(p, 'utf8'), after = withPolicy(before, value); if (after !== before) fs.writeFileSync(p, after); process.stdout.write((after !== before ? 'updated   ' : 'unchanged ') + t + '\n'); });
  } else process.stdout.write(value + '\n');
}
