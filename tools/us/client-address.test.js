'use strict';
/* The address used for every per-address limit (2026-12-07): the one the proxy in front wrote, never one the visitor
   chose. */
const test = require('node:test');
const assert = require('node:assert');
const { clientAddress } = require('../../api/client-address.js');

test('the address the proxy wrote is used', () => {
  assert.strictEqual(clientAddress('203.0.113.9', '172.18.0.2'), '203.0.113.9');
  assert.strictEqual(clientAddress(' 2001:db8::1 ', '172.18.0.2'), '2001:db8::1');
});

test('a value the visitor added in front of the proxy\'s cannot pick the address', () => {
  assert.strictEqual(clientAddress('1.2.3.4, 203.0.113.9', '172.18.0.2'), '203.0.113.9', 'the proxy adds its own last');
  assert.strictEqual(clientAddress('1.2.3.4,5.6.7.8 , 203.0.113.9', '172.18.0.2'), '203.0.113.9');
});

test('without the header, the connection\'s own address', () => {
  assert.strictEqual(clientAddress(undefined, '127.0.0.1'), '127.0.0.1');
  assert.strictEqual(clientAddress('', '127.0.0.1'), '127.0.0.1');
  assert.strictEqual(clientAddress(' , ', '127.0.0.1'), '127.0.0.1');
  assert.strictEqual(clientAddress(undefined, undefined), '');
  assert.strictEqual(clientAddress(['1.1.1.1', '2.2.2.2'], 'x'), '2.2.2.2', 'a header sent twice is read as one list');
});
