'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const script = fs.readFileSync(path.join(__dirname, '..', '..', 'site', 'assets', 'ror-places.js'), 'utf8');

test('the code that carries places to a PC is called the place link code, so it is not taken for the account code', () => {
  assert.ok(script.includes("pairBtn:'Create a place link code'"), 'the button');
  assert.ok(script.includes("pairCode:'Place link code'"), 'the label over the code');
  assert.ok(script.includes("pairBtn:'장소 연결 코드 만들기'"), 'the Korean button');
  assert.ok(script.includes("pairCode:'장소 연결 코드'"), 'the Korean label');
});
