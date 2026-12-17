'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const TEXT = require('../../site/assets/biz-admin-text.js');

const holes = words => (words.match(/\{[a-z]+\}/g) || []).sort();

test('the operator page has the same lines in English and Korean', () => {
  assert.deepStrictEqual(Object.keys(TEXT.words.ko).sort(), Object.keys(TEXT.words.en).sort());
});

test('no line is empty, and each Korean line fills in the same values as the English one', () => {
  for (const key of Object.keys(TEXT.words.en)) {
    assert.ok(TEXT.words.en[key].trim(), 'en ' + key);
    assert.ok(TEXT.words.ko[key].trim(), 'ko ' + key);
    assert.deepStrictEqual(holes(TEXT.words.ko[key]), holes(TEXT.words.en[key]), key);
  }
});

test('a line is filled in with its values, and an unknown language falls back to English', () => {
  assert.strictEqual(TEXT.say('en', 'alertSent', { sent: 3, matched: 5 }), ' Alert sent to 3 of 5 browsers.');
  assert.ok(TEXT.say('ko', 'alertSent', { sent: 3, matched: 5 }).includes('5') && TEXT.say('ko', 'alertSent', { sent: 3, matched: 5 }).includes('3'));
  assert.strictEqual(TEXT.say('fr', 'publish'), TEXT.words.en.publish);
  assert.strictEqual(TEXT.say('ko', 'no-such-line'), 'no-such-line');
});

test('the business and feed operator pages are in English whatever the browser asks for, with no language switch', () => {
  assert.strictEqual(TEXT.pick, undefined);
  for (const f of ['biz-admin.html', 'feed-admin.html']) {
    const html = fs.readFileSync(path.join(__dirname, '..', '..', 'site', f), 'utf8');
    assert.match(html, /var lang = 'en'/, f);
    assert.doesNotMatch(html, /navigator\.language|data-lang|adm-lang|ror-admin-lang|[\uac00-\ud7a3]/, f);
  }
});

test('every line the page asks for exists', () => {
  const html = fs.readFileSync(path.join(__dirname, '../../site/biz-admin.html'), 'utf8');
  const asked = new Set();
  for (const m of html.matchAll(/data-t(?:-aria|-ph)?="([^"]+)"/g)) asked.add(m[1]);
  for (const m of html.matchAll(/\bt\('([^']+)'/g)) asked.add(m[1]);
  assert.ok(asked.size > 30, 'the page marks its lines');
  for (const key of asked) assert.ok(TEXT.words.en[key], 'missing line: ' + key);
});
