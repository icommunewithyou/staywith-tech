'use strict';
/* deliver() against a server that accepts the request and never answers: a timeout, which the weekly run counts as sent. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

function setup(endpoint) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-timeout-'));
  const ecdh = crypto.createECDH('prime256v1'); ecdh.generateKeys();
  const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  fs.writeFileSync(path.join(dir, 'push.json'), JSON.stringify({ t1: { sub: { endpoint, keys: { p256dh: b64u(ecdh.getPublicKey()), auth: b64u(crypto.randomBytes(16)) } }, places: [], topics: { risk: true, news: false, week: true }, lang: 'en', at: Date.now() } }));
  const push = require('../../api/push.js').init(dir, { sendTimeoutMs: 300 });
  return { dir, push };
}

test('a server that accepts and never answers gives timeout', async () => {
  const sockets = [];
  const srv = http.createServer(() => { /* never answers */ });
  srv.on('connection', (s) => sockets.push(s));
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { dir, push } = setup('http://127.0.0.1:' + srv.address().port + '/push/abc');
  try {
    assert.strictEqual(await push.deliver('t1', { t: 'x', b: 'y' }, 60), 'timeout');
  } finally { sockets.forEach((s) => s.destroy()); srv.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
