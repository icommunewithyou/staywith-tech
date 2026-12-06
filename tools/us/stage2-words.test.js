/* Run: node --test tools/us — the words that lead into Stage 2 say what it does, and do not promise a more exact number */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const page = read('index.html');
const onboard = read('assets/ror-onboard.js');
const risk = read('assets/ror-risk.js');

test('the Stage 2 button on the first screen does not promise a sharper number', () => {
  assert.ok(!/sharper/i.test(page));
  assert.ok(page.includes('data-stage2><span class="t">Add my own records to the number</span>'));
});

test('the Stage 2 form and result do not promise a sharper number', () => {
  assert.ok(!/s2Compute:'[^']*sharper|s2ResTitle:'[^']*sharper/i.test(onboard));
  assert.ok(onboard.includes("s2Compute:'Get my Stage 2 number'"));
  assert.ok(onboard.includes("s2ResTitle:'Stage 2 · your number from your own records'"));
});

test('the Korean words do not say the range gets narrower', () => {
  assert.ok(!onboard.includes('좁아져') && !onboard.includes('더 정확해져요'));
  assert.ok(onboard.includes('2단계에서 내 정보를 더하면 내 사정이 숫자에 더 반영돼요.'));
  assert.ok(onboard.includes('오차 범위가 꼭 좁아지는 것은 아니에요.'));
});

test('the Stage 2 link in the area view does not promise a more exact number', () => {
  assert.ok(!risk.includes('더 정확하게') && !/Refine it|Sharpen/.test(risk));
  assert.ok(risk.includes("s2:'2단계에서 내 정보 더하기'"));
  assert.ok(risk.includes("s2:'Add my records in Stage 2'"));
});
