/* Run: node --test tools/us — how many new accounts one browser and one address may make (api/signups.js, 2026-12-26) */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const ROOT = path.join(__dirname, '..', '..');
const signups = require(path.join(ROOT, 'api', 'signups.js'));
const mark = (n) => n.toString(16).padStart(32, '0');
const MIN = 60000, DAY = 86400000;
function clock() { let t = 1.8e12; const now = () => t; now.pass = (ms) => { t += ms; }; return now; }

test('one browser makes three a day, wherever it connects from; the next day it may again', () => {
  const now = clock(), s = signups.create(now);
  ['198.51.100.1', '198.51.100.2', '198.51.100.3'].forEach((ip) => { assert.equal(s.refusal(ip, mark(1)), null); s.add(ip, mark(1)); });
  assert.equal(s.refusal('198.51.100.4', mark(1)), 'device');
  assert.equal(s.refusal('198.51.100.4', mark(2)), null, 'another browser is not held back');
  now.pass(DAY + 1);
  assert.equal(s.refusal('198.51.100.4', mark(1)), null);
});
test('ten in ten minutes from one address, then a pause; thirty in a day in all', () => {
  const now = clock(), s = signups.create(now), ip = '203.0.113.9';
  let n = 0;
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 10; i++) { assert.equal(s.refusal(ip, mark(++n)), null, 'sign-up ' + n); s.add(ip, mark(n)); }
    assert.equal(s.refusal(ip, mark(999)), 'burst');
    assert.equal(s.refusal('203.0.113.10', mark(999)), null, 'another address goes on');
    now.pass(10 * MIN + 1);
  }
  assert.equal(s.refusal(ip, mark(999)), 'rate');
  now.pass(DAY);
  assert.equal(s.refusal(ip, mark(999)), null);
});
test('without a usable mark an address gets five a day, and marked sign-ups still go on', () => {
  const s = signups.create(clock()), ip = '203.0.113.20';
  [undefined, null, '', 'x'.repeat(32), { a: 1 }].forEach((dev) => { assert.equal(s.refusal(ip, dev), null); s.add(ip, dev); });
  assert.equal(s.refusal(ip, undefined), 'rate');
  assert.equal(s.refusal(ip, mark(5)), null);
});

test('the route: a refused sign-up says why, and asking again for an ID of one\'s own is never refused', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'signups-')), port = 43000 + Math.floor(Math.random() * 900);
  const child = spawn(process.execPath, [path.join(ROOT, 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), DATA_DIR: dir }), stdio: 'ignore' });
  t.after(() => new Promise((done) => { child.once('exit', () => { fs.rmSync(dir, { recursive: true, force: true }); done(); }); child.kill(); }));
  const url = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 80; i++) { try { if ((await fetch(url + '/api/health')).ok) break; } catch (e) { /* not up yet */ } await new Promise((r) => setTimeout(r, 100)); }
  const join = async (id, dev, ip) => { const r = await fetch(url + '/api/account/register', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://staywith.tech', 'X-Forwarded-For': ip }, body: JSON.stringify({ id, dev, terms: true, token: 'tok_' + id + 'bQ7xK2mP9vR4sT8wY3zN6bH1' }) }); return [r.status, (await r.json()).error]; };
  for (const id of ['mark_one', 'mark_two', 'mark_three']) assert.deepEqual(await join(id, mark(7), '198.51.100.7'), [200, undefined], id);
  assert.deepEqual(await join('mark_four', mark(7), '198.51.100.8'), [429, 'device']);
  assert.deepEqual(await join('mark_one', mark(7), '198.51.100.7'), [200, undefined], 'the same browser again');
  for (let i = 0; i < 7; i++) assert.deepEqual(await join('more_' + i, mark(100 + i), '198.51.100.7'), [200, undefined]);
  assert.deepEqual(await join('more_x', mark(200), '198.51.100.7'), [429, 'burst']);
  const kept = fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'latin1')).join('');
  assert.ok(!kept.includes(mark(7)), 'the mark is not written to disk');
});

test('the page sends the mark only with a sign-up and has words for each refusal; the policy tells about it', () => {
  const js = fs.readFileSync(path.join(ROOT, 'site', 'assets', 'ror-account.js'), 'utf8');
  assert.equal(js.split('signupMark()').length - 1, 2, 'its definition and the one use');
  assert.match(js, /function registerNow[^\n]*dev:signupMark\(\)/);
  assert.equal((js.match(/regWait:\{device:'[^']+',burst:'[^']+',rate:'[^']+'\}/g) || []).length, 2);
  assert.match(fs.readFileSync(path.join(ROOT, 'site', 'privacy.html'), 'utf8'), /Sign-up counter/);
});
