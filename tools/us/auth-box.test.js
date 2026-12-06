'use strict';
/* The box on the first screen: Log in and Sign up tabs, the fields one under another, one full-width button (2026-12-06). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const site = path.join(__dirname, '..', '..', 'site');
const read = (...p) => fs.readFileSync(path.join(site, ...p), 'utf8').replace(/\r\n/g, '\n');
const account = read('assets', 'ror-account.js'), link = read('assets', 'ror-link.js'), css = read('assets', 'ror-site.css');

test('someone with no account here sees two tabs: Log in and Sign up', () => {
  assert.match(account, /if\(!acc\|\|!acc\.id\)\{[^}]*authBox\(box\);return;/);
  assert.match(account, /tabIn:'Log in', tabUp:'Sign up', inGo:'Log in'/);
  assert.match(account, /tabIn:'로그인', tabUp:'가입하기', inGo:'로그인'/);
  assert.match(account, /cardGo:'가입하기'/);
  assert.match(account, /setAttribute\('role','tablist'\)/);
  assert.match(account, /setAttribute\('aria-selected',String\(cardTab===t\[0\]\)\)/);
});

test('the tabs replace the old "I already have an account" link in the box', () => {
  const box = account.slice(account.indexOf('function authBox'), account.indexOf('function renderCard'));
  assert.ok(!/T\.have/.test(box));
  assert.match(box, /RORLink\.join\(null,\{pre:\{id:idI\.value\.trim\(\),code:code\.value,pass:typed\}\}\)/);
  assert.match(box, /recoverPass\(null\)/, 'a forgotten passphrase can be recovered from the Log in tab');
  assert.match(box, /pw\.autocomplete=login\?'current-password':'new-password'/);
});

test('a new code tells the other device to use the Log in tab', () => {
  assert.match(link, /choose Log in on the first screen/);
  assert.match(link, /“로그인”을 골라/);
  assert.match(link, /var pre = opts && opts\.pre;/);
});

test('the fields stack and the button spans the box, on phones too', () => {
  const tail = css.slice(css.indexOf('/* log in / sign up box'));
  assert.ok(tail.length < css.length);
  assert.match(tail, /\.signup \.su-f\{grid-template-columns:1fr\}/);
  assert.match(tail, /\.signup \.su-f \.su-go\{grid-column:1\/-1;width:100%;/);
  assert.match(tail, /\.signup \.su-tab\[aria-selected="true"\]\{/);
});
