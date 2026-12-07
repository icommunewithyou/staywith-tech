'use strict';
/* The ZIP question on a phone: the long "pick an area type" button wraps inside the box, and "Find ZIP" opens a small window
   that goes state → county → the ZIP codes of that county, from the two files already on the device (2026-12-07). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const site = path.join(__dirname, '..', '..', 'site');
const onboard = fs.readFileSync(path.join(site, 'assets', 'ror-onboard.js'), 'utf8').replace(/\r\n/g, '\n');
const Z = JSON.parse(fs.readFileSync(path.join(site, 'assets', 'us', 'zip-county.json'), 'utf8'));
const R = JSON.parse(fs.readFileSync(path.join(site, 'assets', 'us', 'regions.json'), 'utf8'));

/* the two pieces that hold no DOM are run as they are written in the page script */
const line = (start) => { const l = onboard.split('\n').find(x => x.trim().startsWith(start)); assert.ok(l, 'found: ' + start); return l; };
const zipIndex = new Function(line('function zipIndex(D){') + '\nreturn zipIndex;')();
const US_STATES = new Function(line('var US_STATES={') + '\nreturn US_STATES;')();

test('the index lists every named county that has a ZIP code, under its state, in A–Z order', () => {
  const ix = zipIndex({ z: Z, r: R });
  assert.ok(ix.by['36061'].includes('10001'), 'Manhattan has 10001');
  assert.deepStrictEqual(ix.by['36061'], ix.by['36061'].slice().sort(), 'ZIP codes in order');
  assert.ok(ix.st.NY.some(c => c[0] === '36061' && c[1] === 'New York'));
  let counties = 0;
  Object.keys(ix.st).forEach((s) => {
    assert.ok(US_STATES[s], 'a name for ' + s);
    const names = ix.st[s].map(c => c[1]);
    assert.deepStrictEqual(names, names.slice().sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)), s + ' in order');
    ix.st[s].forEach((c) => { counties++; assert.ok(c[1] && ix.by[c[0]].length > 0, c[0] + ' has a name and a ZIP code'); assert.strictEqual(R.c[c[0]][1], s); });
  });
  assert.ok(counties > 3000, 'nearly every county: ' + counties);
  assert.ok(!('null' in ix.st) && !('undefined' in ix.st));
});

test('any ZIP code offered for a county leads back to that county', () => {
  const ix = zipIndex({ z: Z, r: R });
  Object.keys(ix.st).forEach(s => ix.st[s].forEach(c => ix.by[c[0]].forEach(z => assert.strictEqual(Z[z], c[0]))));
});

test('the index is built once and does not change the files it reads', () => {
  const D = { z: Z, r: R }, before = Object.keys(D).join(), zs = JSON.stringify(Z).length, rs = JSON.stringify(R).length;
  assert.strictEqual(zipIndex(D), zipIndex(D));
  assert.strictEqual(Object.keys(D).join(), before);
  assert.strictEqual(JSON.stringify(Z).length, zs);
  assert.strictEqual(JSON.stringify(R).length, rs);
});

test('“Find ZIP” sits next to the ZIP box and a picked code is looked up like a typed one', () => {
  const form = onboard.slice(onboard.indexOf("}else if(q.type==='zip'){"), onboard.indexOf("wrap.appendChild(zipBox);wrap.appendChild(altBox);"));
  assert.match(form, /var find=el\('button','ob-b gh',q\.find\);find\.type='button';find\.onclick=function\(\)\{zipFind\(q,function\(z\)\{inp\.value=z;look\(\);\},find\);\};/);
  assert.match(form, /var zrow=el\('div','ob-zrow'\);zrow\.appendChild\(inp\);zrow\.appendChild\(find\);/);
  assert.match(onboard, /find:'Find ZIP', findT:'Find your ZIP code'/);
});

test('the small window: closes on Escape and on the phone’s back button without closing the questions, and keeps the focus inside', () => {
  const fn = onboard.slice(onboard.indexOf('function zipFind('), onboard.indexOf('function usPlace('));
  assert.ok(fn.length > 1500);
  assert.match(fn, /box\.setAttribute\('role','dialog'\);box\.setAttribute\('aria-modal','true'\);/);
  assert.match(fn, /if\(e\.key==='Escape'\)\{e\.stopPropagation\(\);shut\(\);return;\}/);
  assert.match(fn, /document\.addEventListener\('keydown',keys,true\);/, 'the keys are caught wherever the focus is, before the questions hear them');
  const shut = fn.slice(fn.indexOf('var shut=function(){'), fn.indexOf('var text=function'));
  assert.match(shut, /document\.removeEventListener\('keydown',keys,true\);lay\.remove\(\);m\._onBack=prevBack;try\{opener\.focus\(\);\}catch\(e\)\{\}/, 'closing undoes all of it');
  assert.match(fn, /if\(!lay\.isConnected\)\{document\.removeEventListener\('keydown',keys,true\);return;\}/, 'a window that went away with the questions stops listening');
  assert.match(fn, /if\(!box\.contains\(document\.activeElement\)\)\{e\.preventDefault\(\);first\.focus\(\);return;\}/, 'Tab from outside comes back in');
  assert.match(fn, /if\(document\.activeElement===x\)selS\.focus\(\);/, 'the focus is not taken from someone who already moved on');
  assert.match(fn, /box\.setAttribute\('aria-labelledby','ob-zl-t'\);/);
  assert.match(onboard, /\.ob-zl-list\[hidden\]\{display:none\}/);
  assert.match(onboard, /\.ob-zl-m \.ob-x\{position:sticky;top:0;/, 'the close button stays in view when the window scrolls');
  assert.match(onboard, /The list is on your device, and the ZIP code you pick is not sent to us\./);
  assert.ok(!/nothing you pick is sent/.test(onboard), 'the county found from the code can be sent (visit counts, alerts), so the words speak of the code only');
  assert.match(fn, /m\._onBack=function\(\)\{shut\(\);return true;\};/);
  assert.match(fn, /if\(e\.key!=='Tab'\)return;/, 'Tab stays inside');
  assert.ok(!/innerHTML/.test(fn), 'names and codes are written as text');
  assert.match(fn, /a\.href='https:\/\/tools\.usps\.com\/zip-code-lookup\.htm';a\.target='_blank';a\.rel='noopener noreferrer';/);
  assert.match(fn, /usData\(\)\.then\(/, 'it reads the files the page already uses: nothing is sent');
  assert.ok(!/fetch\(|api\(/.test(fn));
});

test('the long button wraps inside the box on a phone', () => {
  assert.match(onboard, /\.ob-b\.wrap\{white-space:normal;[^}]*max-width:100%/);
  assert.match(onboard, /var toAlt=el\('button','ob-b gh wrap',q\.alt\);/);
  assert.match(onboard, /\.ob-zrow\{display:flex;[^}]*\}\.ob-zrow \.ob-num\{flex:1;min-width:0\}/);
});
