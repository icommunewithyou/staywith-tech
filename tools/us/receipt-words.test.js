/* Run: node --test tools/us — the data receipt says what the server keeps when alerts or place sync are on */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const page = read('index.html');
const onboard = read('assets/ror-onboard.js');

test('the receipt says "street address", and names the county kept for alerts and place sync', () => {
  assert.ok(onboard.includes("['Income, health, street address, your entries','never']"));
  assert.ok(!onboard.includes('Your income, health and address never reach the server.'));
  assert.ok(onboard.includes('Your income, health details and street address never reach the server.'));
  assert.ok(onboard.includes('If you turn on alerts or sync places, a county code and state are stored (never a ZIP code or coordinates).'));
  assert.ok(onboard.includes('With alerts on, your anonymous number is stored next to the browser that gets them.'));
  assert.ok(onboard.includes('only if you turn on both alerts and business offers.'), 'the account sentence stays');
});

test('the first page says "street address" in the receipt card and the app picture', () => {
  assert.ok(page.includes('Never sent: your income, your health answers, your street address, or any of your answers as you entered them.'));
  assert.ok(page.includes('<b>Income · health · street address</b>'));
});

test('the app picture does not say the server keeps 12 months of the index', () => {
  assert.ok(!page.includes('<span class="num">12 mo</span>'));
  assert.ok(page.includes('<div class="row"><b>Index + range</b><span class="num">latest</span></div>'));
});

test('the Korean receipt matches: nothing about deleting Stage 2 entries after a server calculation', () => {
  assert.ok(!onboard.includes('계산 후 즉시 삭제') && !onboard.includes('어떤 경우에도'));
  assert.ok(onboard.includes("['영역 지수','9개']") && onboard.includes("['그룹 표시 (나라·나이대·직업군)','있음']"));
  assert.ok(onboard.includes("['소득·건강·상세 주소·입력값','없음'],['2단계 입력값','보내지 않음']"));
  assert.ok(onboard.includes('알림이나 장소 연결을 켜면 카운티 코드와 주 이름이 저장돼요.'));
});
