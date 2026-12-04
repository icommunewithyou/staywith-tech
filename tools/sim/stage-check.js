/* Run inside an offline container against a COPY of the server's data, before a deployment:
   the new code must start on the existing files, keep every stored score, and take a sign-up that survives a restart.
   node /app/_t.js   (expects the API at /app and the data copy at /data) */
'use strict';
const fs = require('fs');
const http = require('http');
const { spawn } = require('child_process');

const PORT = 3999, DATA = process.env.DATA_DIR || '/data';
const before = Object.keys(JSON.parse(fs.readFileSync(DATA + '/scores.json', 'utf8'))).length;
const keyBefore = fs.readFileSync(DATA + '/server-key.json', 'utf8'), vapidBefore = fs.readFileSync(DATA + '/vapid.json', 'utf8');

function call(method, path, body) {
  const data = body === undefined ? null : JSON.stringify(body);
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path, method, headers: Object.assign({ Origin: 'https://staywith.tech', 'X-Forwarded-For': '198.51.100.1' }, data ? { 'Content-Type': 'application/json' } : {}) }, (res) => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => { let j = null; try { j = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { j = null; } resolve({ code: res.statusCode, j }); });
    });
    req.on('error', reject); if (data) req.write(data); req.end();
  });
}
function start() {
  const child = spawn(process.execPath, ['/app/server.js'], { env: Object.assign({}, process.env, { PORT: String(PORT), DATA_DIR: DATA }), stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; child.stdout.on('data', c => { log += c; }); child.stderr.on('data', c => { log += c; });
  return { child, log: () => log };
}
async function up() { for (let i = 0; i < 60; i++) { try { const r = await call('GET', '/api/health'); if (r.code === 200) return r; } catch (e) { /* not yet */ } await new Promise(r => setTimeout(r, 100)); } throw new Error('did not start'); }
function stop(child, signal) { return new Promise(resolve => { child.once('exit', resolve); child.kill(signal); }); }

(async () => {
  const out = {};
  let s = start();
  const health = await up();
  out.scoresKept = health.j.records === before;
  out.key = (await call('GET', '/api/push/key')).code;
  out.model = (await call('GET', '/api/model?set=us')).code;
  out.offers = (await call('GET', '/api/offers')).code;
  out.suggest = (await call('GET', '/api/suggest')).code;
  out.register = (await call('POST', '/api/account/register', { id: 'stage_check', token: 'tok_' + 'z'.repeat(28), terms: true })).code;
  out.tooLarge = (await call('POST', '/api/account/check', { id: 'x'.repeat(70000) })).code;
  await stop(s.child, 'SIGKILL');
  s = start(); await up();
  out.signUpKeptAfterHardStop = (await call('POST', '/api/account/check', { id: 'stage_check' })).j.available === false;
  out.removed = (await call('POST', '/api/account/delete', { id: 'stage_check', token: 'tok_' + 'z'.repeat(28) })).code;
  await stop(s.child, 'SIGTERM');
  out.keysUntouched = fs.readFileSync(DATA + '/server-key.json', 'utf8') === keyBefore && fs.readFileSync(DATA + '/vapid.json', 'utf8') === vapidBefore;
  out.scoresOnDisk = Object.keys(JSON.parse(fs.readFileSync(DATA + '/scores.json', 'utf8'))).length === before;
  out.files = fs.readdirSync(DATA).sort();
  out.log = s.log().trim().split('\n').slice(-4);
  console.log(JSON.stringify(out, null, 1));
})().catch(e => { console.log('STAGE CHECK FAILED: ' + e.message); process.exit(1); });
