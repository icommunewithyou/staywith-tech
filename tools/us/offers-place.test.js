'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const page = fs.readFileSync(path.join(__dirname, '../../site/index.html'), 'utf8');

test('the box of offers from businesses sits at the very bottom of the page, after every section and just above the footer', () => {
  const offers = page.indexOf('id="offers"');
  const lastSection = page.lastIndexOf('<section class="block"');
  const footer = page.indexOf('<footer>');
  assert.ok(offers > 0, 'the box is on the page');
  assert.ok(offers > lastSection, 'no section comes after it');
  assert.ok(offers < footer, 'it is above the footer');
  assert.strictEqual(page.split('id="offers"').length - 1, 1, 'there is only one');
});
