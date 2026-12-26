/* Local preview: serves site/ like nginx does, and answers GET /api/model from api/model.js so the page gets its
   calibration exactly as in production. Other /api routes are not served here (run api/server.js for those).
   node tools/dev-server.js [port]   (default 8791)
   node tools/dev-server.js [port] api   also starts api/server.js on a throwaway data folder (port + 1) and passes every other
                                         /api request to it, so sign-up, the feed and connecting devices work as on the site.
                                         Its operator key is the fixed preview-only value below; it protects nothing. */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const MODEL = require('../api/model.js');
const CSP = require('./csp.js');
/* the same Content-Security-Policy header the site sends (read from the Caddyfile), so a load it would block is seen here first */
const SECURITY = { [CSP.HEADER]: CSP.held(fs.readFileSync(path.join(__dirname, '..', 'Caddyfile'), 'utf8')) || CSP.policy() };

const ROOT = path.join(__dirname, '..', 'site');
const PORT = +process.argv[2] || 8791;
const WITH_API = process.argv[3] === 'api', API_PORT = PORT + 1;
const PREVIEW_OPERATOR_KEY = 'preview-only-key';
if (WITH_API) {
  const dataDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'staywith-preview-'));
  const child = require('child_process').spawn(process.execPath, [path.join(__dirname, '..', 'api', 'server.js')], { env: Object.assign({}, process.env, { PORT: String(API_PORT), DATA_DIR: dataDir, PUSH_ADMIN_KEY: PREVIEW_OPERATOR_KEY }), stdio: 'inherit' });
  process.on('exit', () => child.kill());
  console.log('preview api on ' + API_PORT + ', data in ' + dataDir);
}
function passToApi(req, res) {
  const out = http.request({ host: '127.0.0.1', port: API_PORT, path: req.url, method: req.method, headers: req.headers }, (back) => { res.writeHead(back.statusCode, back.headers); back.pipe(res); });
  out.on('error', (e) => { res.writeHead(502); res.end(JSON.stringify({ error: 'preview api: ' + e.message })); });
  req.pipe(out);
}
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.wasm': 'application/wasm', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.xml': 'application/xml' };

/* "Pass it on" in the preview: same module as production, kept in a throwaway folder; the operator key here is the word "preview" */
const suggest = require('../api/suggest.js').init(fs.mkdtempSync(path.join(require('os').tmpdir(), 'preview-suggest-')));
const PREVIEW_KEY = 'preview';
const previewIds = new Map();
function previewKey(id) { const key = require('crypto').createHash('sha256').update(id).digest('hex'); previewIds.set(key, id); return key; }
function previewSuggest(req, res, url) {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    let body = null;
    try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : null; } catch (e) { return send(400, { error: 'bad request' }); }
    const answer = r => send(r.error ? r.code : 200, r.error ? { error: r.error } : r);
    if (req.method === 'GET' && url.pathname === '/api/suggest') return send(200, suggest.list());
    /* preview accounts are not checked: any ID is taken at its word and turned into a stand-in key */
    const who = body && body.account && typeof body.account.id === 'string' ? previewKey(body.account.id) : null;
    if (req.method === 'POST' && url.pathname === '/api/suggest') return answer(suggest.submit(body, 'preview', who ? { who } : undefined));
    if (req.method === 'POST' && url.pathname === '/api/suggest/inbox') return who ? answer(suggest.inbox(who)) : send(403, { error: 'account' });
    if (req.method === 'POST' && url.pathname === '/api/suggest/answer') return who ? answer(suggest.answer(who, body, 'preview')) : send(403, { error: 'account' });
    if (req.headers['x-admin-key'] !== PREVIEW_KEY) return send(403, { error: 'forbidden' });
    if (req.method === 'GET' && url.pathname === '/api/suggest/admin') { const a = suggest.admin(), named = i => Object.assign({}, i, { who: undefined, from: i.who ? previewIds.get(i.who) || null : null }); return send(200, { pending: a.pending.map(named), approved: a.approved.map(named) }); }
    if (req.method === 'POST' && url.pathname === '/api/suggest/message') { const r = suggest.message(body); return r.error ? answer(r) : send(200, { ok: true, alert: 'none' }); }
    if (req.method === 'POST' && url.pathname === '/api/suggest/decide') return answer(suggest.decide(body));
    return send(404, { error: 'not found' });
  });
}

/* business offers and enquiries in the preview: the real modules in a throwaway folder; every preview account counts as having agreed */
const previewDir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'preview-offers-'));
const offers = require('../api/offers.js').init(previewDir);
const inquiry = require('../api/inquiry.js').init(previewDir);
function previewOffers(req, res, url) {
  const send = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    let body = {};
    try { body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) || {} : {}; } catch (e) { return send(400, { error: 'bad request' }); }
    const answer = r => send(r.error ? r.code : 200, r.error ? { error: r.error } : r);
    const p = url.pathname;
    if (req.method === 'GET' && p === '/api/offers') return send(200, offers.list());
    if (req.method === 'POST' && p === '/api/offers/hit') return answer(offers.hit(String(body.id || ''), body.kind, 'preview'));
    if (req.method === 'POST' && p === '/api/inquiry') return answer(inquiry.submit(body, 'preview'));
    if (req.headers['x-admin-key'] !== PREVIEW_KEY) return send(403, { error: 'forbidden' });
    if (req.method === 'GET' && p === '/api/offers/admin') return send(200, { agreed: 1, reachable: 0, minCount: require('../api/offers.js').MIN_COUNT, offers: offers.admin(), inquiries: inquiry.admin() });
    if (req.method === 'POST' && p === '/api/offers/create') {
      if (body.push === true && body.filter && Object.keys(body.filter).length) return send(400, { error: 'push' });
      const r = offers.create(body);
      return r.error ? answer(r) : send(200, body.push === true ? Object.assign({}, r, { alert: { matched: 0, sent: 0 } }) : r);
    }
    if (req.method === 'POST' && p === '/api/offers/remove') return answer(offers.remove(String(body.id || '')));
    if (req.method === 'POST' && p === '/api/inquiry/remove') return answer(inquiry.remove(String(body.id || '')));
    return send(404, { error: 'not found' });
  });
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/model') {
    if (!MODEL.allowed(req)) { res.writeHead(403); return res.end('{"error":"origin"}'); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(MODEL.payload(MODEL.setFor(url.searchParams.get('set')))));
  }
  if (WITH_API && url.pathname.startsWith('/api/')) return passToApi(req, res);
  if (url.pathname.startsWith('/api/suggest')) return previewSuggest(req, res, url);
  if (url.pathname === '/api/offers' || url.pathname.startsWith('/api/offers/') || url.pathname.startsWith('/api/inquiry')) return previewOffers(req, res, url);
  /* preview accounts: nothing is kept; every ID is free and every change succeeds */
  if (url.pathname.startsWith('/api/account/')) {
    const chunks = []; req.on('data', c => chunks.push(c));
    return req.on('end', () => {
      let b = {}; try { b = JSON.parse(Buffer.concat(chunks).toString('utf8')) || {}; } catch (e) { b = {}; }
      const out = url.pathname.endsWith('/check') ? { ok: true, available: true } : url.pathname.endsWith('/marketing') ? { ok: true, marketing: b.on === true } : { ok: true };
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(out));
    });
  }
  if (url.pathname.startsWith('/api/')) { res.writeHead(404); return res.end('{"error":"not in preview"}'); }
  let p = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  fs.readFile(p, (err, buf) => {
    if (err) return fs.readFile(path.join(ROOT, '404.html'), (e, page) => { res.writeHead(404, Object.assign({ 'Content-Type': 'text/html; charset=utf-8' }, SECURITY)); res.end(e ? 'not found' : page); });
    res.writeHead(200, Object.assign({ 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, SECURITY));
    res.end(buf);
  });
}).listen(PORT, '127.0.0.1', () => console.log('preview on http://localhost:' + PORT));