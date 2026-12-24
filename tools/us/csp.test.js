/* Run: node --test tools/us — the Content-Security-Policy header (tools/csp.js): the server configuration holds it,
   and it allows everything the pages and scripts under site/ really load, and nothing looser than that. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const CSP = require('../csp.js');

const ROOT = path.join(__dirname, '../..');
const SITE = path.join(ROOT, 'site');
const file = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');   /* a Windows copy may hold CRLF */
const policy = CSP.held(file('Caddyfile')) || '';
const rules = {};
policy.split(';').map(s => s.trim()).filter(Boolean).forEach(s => { const parts = s.split(/\s+/); rules[parts[0]] = parts.slice(1); });
const allows = (rule, origin) => (rules[rule] || []).includes(origin);
const originOf = (u) => new URL(u).origin;
const scripts = fs.readdirSync(path.join(SITE, 'assets')).filter(f => /^ror-.*\.js$|^biz-admin-text\.js$/.test(f)).map(f => ['assets/' + f, file('site/assets/' + f).replace(/\/\*[\s\S]*?\*\//g, '')]).concat([['sw.js', file('site/sw.js')]]);
const HOW = ' — run: node tools/csp.js --write';

test('the three server configuration files hold the policy that tools/csp.js builds from the pages', () => {
  CSP.TARGETS.forEach(t => assert.equal(CSP.held(file(t)), CSP.policy(), t + HOW));
});
test('the header is set for staywith.tech and not in the nginx file the Korean site shares', () => {
  assert.match(file('Caddyfile'), /\nstaywith\.tech \{\n\theader Content-Security-Policy "/);
  ['nginx.conf', 'kvm4_config/nginx.conf'].forEach(f => assert.ok(!/Content-Security-Policy/.test(file(f)), f));
  const setup = file('kvm4_config/setup.py'), at = setup.indexOf('Content-Security-Policy');
  assert.ok(at > -1 && at < setup.indexOf('rorlabs.ai, http://www.rorlabs.ai'), 'in the staywith.tech block only');
  assert.equal(setup.split('Content-Security-Policy').length, 2, 'once');
});
test('every inline script block on every page is on the list by its hash, and no page has an inline event handler', () => {
  let blocks = 0;
  CSP.pages(SITE).forEach(f => {
    const html = CSP.pageText(SITE, f), re = /<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g; let m;
    while ((m = re.exec(html))) {
      blocks++;
      /* as git stores the page (LF) and as a Windows copy of it would be uploaded (CRLF): either way the block must be allowed */
      [m[1], m[1].split('\n').join('\r\n')].forEach(body => { const h = "'sha256-" + crypto.createHash('sha256').update(body, 'utf8').digest('base64') + "'"; assert.ok(allows('script-src', h), f + ': inline script ' + h + HOW); });
    }
    assert.ok(!/<[a-z][^>]*\son[a-z]+\s*=/i.test(html), f + ': an inline handler (onclick=…) would be blocked');
    assert.ok(!/(href|src)\s*=\s*["']?\s*javascript:/i.test(html), f + ': a javascript: link would be blocked');
    assert.ok(!/<meta[^>]+http-equiv=["']?Content-Security-Policy/i.test(html), f + ': the policy lives in the server header only');
  });
  assert.ok(blocks >= 9, 'the pages do hold inline blocks: ' + blocks);
  assert.equal((rules['script-src'] || []).filter(x => /^'sha256-/.test(x)).length, CSP.inlineHashes(SITE).length, 'no hash of a block that is gone');
});
test('every script and style sheet a page links to comes from an allowed place', () => {
  CSP.pages(SITE).forEach(f => {
    const html = CSP.pageText(SITE, f);
    (html.match(/<script[^>]*\ssrc=["'][^"']+/g) || []).forEach(tag => { const u = tag.split(/src=["']/)[1]; if (/^https?:/.test(u)) assert.ok(allows('script-src', originOf(u)), f + ': script ' + u); });
    (html.match(/<link[^>]*rel=["']stylesheet["'][^>]*>/g) || []).forEach(tag => { const u = (tag.match(/href=["']([^"']+)/) || [])[1]; if (/^https?:/.test(u)) assert.ok(allows('style-src', originOf(u)), f + ': style sheet ' + u); });
    assert.equal((html.match(/<(iframe|object|embed)\b/g) || []).length, 0, f);
  });
  /* fonts and icons come from this site (20261221e): no font CDN may load a style sheet or a font file */
  ['https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://cdn.jsdelivr.net'].forEach(o => { assert.ok(!allows('style-src', o), 'style-src ' + o); assert.ok(!allows('font-src', o), 'font-src ' + o); });
  ['style-src', 'script-src', 'connect-src', 'font-src', 'img-src', 'worker-src', 'manifest-src'].forEach(r => assert.ok(allows(r, "'self'"), r));
  assert.ok(allows('style-src', "'unsafe-inline'"), 'pages and scripts use style blocks and style attributes');
});
test('every outside address a script fetches, or loads a script from, is allowed; none builds code from text', () => {
  scripts.forEach(([name, code]) => {
    (code.match(/fetch\(\s*['"]https?:\/\/[^'"]+/g) || []).forEach(c => assert.ok(allows('connect-src', originOf(c.replace(/^fetch\(\s*['"]/, ''))), name + ': ' + c));
    (code.match(/loadScript\(\s*['"]https?:\/\/[^'"]+/g) || []).forEach(c => assert.ok(allows('script-src', originOf(c.replace(/^loadScript\(\s*['"]/, ''))), name + ': ' + c));
    if (name !== 'assets/ror-core.js') assert.ok(!/\beval\s*\(|new Function\s*\(|set(Timeout|Interval)\(\s*['"]/.test(code), name + ': code built from text would be blocked');
  });
  const vault = scripts.find(s => s[0] === 'assets/ror-files.js')[1], cdn = vault.includes(CSP.CDNJS);
  assert.equal(allows('script-src', CSP.CDNJS), cdn, 'cdnjs is on the list exactly while the vault still loads from it');
  assert.equal(allows('connect-src', CSP.CDNJS), cdn);
  assert.equal(allows('worker-src', 'blob:'), /createObjectURL/.test(vault), 'blob: workers only while the vault makes one');
});
test('the policy is no looser than the site needs', () => {
  assert.deepEqual(rules['default-src'], ["'self'"]);
  assert.ok(allows('script-src', "'wasm-unsafe-eval'"), 'the screenshot reader runs WebAssembly');
  ["'unsafe-eval'", "'unsafe-inline'", 'data:', 'blob:', '*', 'https:', 'http:'].forEach(x => assert.ok(!allows('script-src', x), 'script-src ' + x));
  Object.keys(rules).forEach(r => rules[r].forEach(x => { assert.ok(!/^\*$|^https?:$|^http:\/\//.test(x), r + ' ' + x); }));
  assert.deepEqual(rules['object-src'], ["'none'"]); assert.deepEqual(rules['base-uri'], ["'self'"]);
  assert.deepEqual(rules['form-action'], ["'self'"]); assert.deepEqual(rules['frame-ancestors'], ["'self'"]);
  assert.ok(!/["\n{}`]/.test(policy), 'nothing in it that would break the Caddyfile line');
});
test('the preview server sends the same header, so a blocked load shows up before the site is deployed', () => {
  const dev = file('tools/dev-server.js');
  assert.match(dev, /require\('\.\/csp\.js'\)/); assert.match(dev, /\[CSP\.HEADER\]:\s*CSP\.held\(/);
});
test('adding the header to a configuration file, and replacing it later, changes that one line only', () => {
  const before = 'www.staywith.tech {\n\tredir x\n}\n\nstaywith.tech {\n\tencode zstd gzip\n}\n';
  const once = CSP.withPolicy(before, "default-src 'self'");
  assert.equal(once, 'www.staywith.tech {\n\tredir x\n}\n\nstaywith.tech {\n\theader Content-Security-Policy "default-src \'self\'"\n\tencode zstd gzip\n}\n');
  assert.equal(CSP.withPolicy(once, "default-src 'none'"), once.replace("'self'", "'none'"));
  assert.equal(CSP.held(before), null);
  assert.throws(() => CSP.withPolicy('example.com {\n}\n', 'x'), /staywith\.tech/);
});
