/* ROR Labs — builds site/privacy.html and site/terms.html from the text in tools/legal/*.html and one shared page shell.
   Run:  CONTACT_EMAIL=you@example.com node tools/build-legal.js
   The contact address is not kept in this repository's sources: it is passed in when building. */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const EFFECTIVE = 'November 28, 2026';
const ASSET_VERSION = '20261128i';
const PAGES = [
  { file: 'privacy.html', src: 'privacy.html', title: 'Privacy Policy', description: 'What ROR Labs keeps on your device, what reaches our server, and how to delete it.', effective: 'November 29, 2026' },
  { file: 'terms.html', src: 'terms.html', title: 'Terms of Use', description: 'The terms for using ROR Labs at staywith.tech.', effective: 'November 29, 2026' },
];
const EMAIL_RE = /^[^\s@<>"']{1,64}@[^\s@<>"']{1,255}\.[A-Za-z]{2,}$/;

function shell(page, body) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<script>(function(){try{var t=localStorage.getItem('ror-theme');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${page.title} · ROR Labs</title>
<meta name="description" content="${page.description}">
<link rel="canonical" href="https://staywith.tech/${page.file}">
<link rel="icon" href="/icons/icon-192.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Sora:wght@500;700;800&display=swap">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="/assets/ror-site.css?v=${ASSET_VERSION}">
<style>
.legal{max-width:720px;margin:0 auto;padding:56px 20px 24px;line-height:1.65}
.legal h1{font-family:Sora,var(--kr);font-size:clamp(32px,6vw,48px);letter-spacing:-.03em;line-height:1.1;margin:0 0 8px}
.legal .eff{color:var(--muted);font-size:14px;margin:0 0 32px}
.legal h2{font-size:20px;margin:40px 0 10px;letter-spacing:-.01em}
.legal p,.legal li{font-size:16px}
.legal ul{padding-left:20px;margin:8px 0 16px}
.legal li{margin:6px 0}
.legal a{color:var(--blue);text-underline-offset:3px}
.legal .short{background:var(--surface-2);border-radius:16px;padding:18px 20px;margin:0 0 8px}
.legal .short p{margin:0 0 6px;font-weight:700}
.legal table{width:100%;border-collapse:collapse;margin:12px 0 20px;font-size:15px}
.legal th,.legal td{text-align:left;vertical-align:top;padding:10px 12px 10px 0;border-bottom:1px solid var(--line)}
.legal th{font-size:13px;color:var(--muted);font-weight:700}
.legal-nav{display:flex;align-items:center;gap:16px;max-width:720px;margin:0 auto;padding:20px 20px 0;font-size:14px}
.legal-nav a{color:var(--ink);text-decoration:none;font-weight:700}
.legal-nav .home{font-family:Sora,var(--kr);font-weight:800;font-size:18px;margin-right:auto}
.legal-foot{max-width:720px;margin:0 auto;padding:24px 20px 64px;color:var(--muted);font-size:13px;display:flex;gap:16px;flex-wrap:wrap}
.legal-foot a{color:var(--muted)}
@media (max-width:520px){.legal table,.legal tbody,.legal tr,.legal td,.legal th{display:block}.legal thead{display:none}.legal td{border:0;padding:2px 0}.legal tr{border-bottom:1px solid var(--line);padding:10px 0}}
</style>
</head>
<body>
<header class="legal-nav"><a class="home" href="/">ROR Labs</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a></header>
<main class="legal">
<h1>${page.title}</h1>
<p class="eff">Effective ${page.effective || EFFECTIVE}</p>
${body}
</main>
<footer class="legal-foot"><span>© 2026 ROR Labs</span><a href="/">Home</a><a href="/privacy.html">Privacy Policy</a><a href="/terms.html">Terms of Use</a></footer>
</body>
</html>
`;
}

function main() {
  const email = String(process.env.CONTACT_EMAIL || '').trim();
  if (!EMAIL_RE.test(email)) throw new Error('set CONTACT_EMAIL to the address that receives privacy and legal requests');
  const contact = '<a href="mailto:' + email + '">' + email + '</a>';
  for (const page of PAGES) {
    const text = fs.readFileSync(path.join(__dirname, 'legal', page.src), 'utf8');
    if (!text.includes('{{CONTACT}}')) throw new Error(page.src + ' has no {{CONTACT}} mark');
    const html = shell(page, text.split('{{CONTACT}}').join(contact).trim());
    if (/\{\{[A-Z_]+\}\}/.test(html)) throw new Error(page.src + ' still has an unfilled mark');
    fs.writeFileSync(path.join(ROOT, 'site', page.file), html);
    process.stdout.write('site/' + page.file + ' ' + html.length + ' bytes\n');
  }
}

try { main(); } catch (err) { process.stderr.write('build-legal failed: ' + err.message + '\n'); process.exit(1); }
