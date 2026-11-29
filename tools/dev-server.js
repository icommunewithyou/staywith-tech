/* Local preview: serves site/ like nginx does, and answers GET /api/model from api/model.js so the page gets its
   calibration exactly as in production. Other /api routes are not served here (run api/server.js for those).
   node tools/dev-server.js [port]   (default 8791) */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const MODEL = require('../api/model.js');

const ROOT = path.join(__dirname, '..', 'site');
const PORT = +process.argv[2] || 8791;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain', '.xml': 'application/xml' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/model') {
    if (!MODEL.allowed(req)) { res.writeHead(403); return res.end('{"error":"origin"}'); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify(MODEL.payload(MODEL.setFor(url.searchParams.get('set')))));
  }
  if (url.pathname.startsWith('/api/')) { res.writeHead(404); return res.end('{"error":"not in preview"}'); }
  let p = path.normalize(path.join(ROOT, decodeURIComponent(url.pathname)));
  if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  fs.readFile(p, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(buf);
  });
}).listen(PORT, '127.0.0.1', () => console.log('preview on http://localhost:' + PORT));