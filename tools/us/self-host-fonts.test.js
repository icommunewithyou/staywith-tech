/* The pages serve their fonts and icons from this site (2026-12-21): Pretendard, Sora and Phosphor used to come from
   Google Fonts and jsDelivr, which saw every visitor's address. These tests keep a CDN link from coming back and check that
   every font file the stylesheets name is really here. */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const site = path.join(__dirname, '..', '..', 'site');
const fonts = path.join(site, 'assets', 'fonts');
const read = (...p) => fs.readFileSync(path.join(site, ...p), 'utf8').replace(/\r\n/g, '\n');
const PAGES = ['index.html', 'business.html', 'hazards.html', 'health-data.html', 'privacy.html', 'terms.html'];
const CDN = /fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr/;
const SHEETS = {
  pretendard: { css: 'pretendard/pretendard.css', license: 'pretendard/OFL.txt', files: 92 },
  sora: { css: 'sora/sora.css', license: 'sora/OFL.txt', files: 2 },
  phosphor: { css: 'phosphor/phosphor.css', license: 'phosphor/LICENSE.txt', files: 1 }
};
const link = (name) => '<link rel="stylesheet" href="/assets/fonts/' + SHEETS[name].css + '">';
const urls = (css) => [...css.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]);

test('no page asks a font CDN for anything', () => {
  PAGES.forEach((p) => assert.ok(!CDN.test(read(p)), p + ' still names a font CDN'));
  const shell = fs.readFileSync(path.join(__dirname, '..', 'build-legal.js'), 'utf8');
  assert.ok(!CDN.test(shell), 'build-legal.js would write a font CDN back into privacy.html and terms.html');
});

test('every page links the local Pretendard and Sora, and the home page the local icons', () => {
  PAGES.forEach((p) => {
    const html = read(p);
    assert.ok(html.includes(link('pretendard')), p + ' lacks Pretendard');
    assert.ok(html.includes(link('sora')), p + ' lacks Sora');
  });
  assert.ok(read('index.html').includes(link('phosphor')), 'home page lacks the icons');
});

test('every font file a stylesheet names is here, is woff2, and has its license beside it', () => {
  Object.entries(SHEETS).forEach(([name, s]) => {
    const css = read('assets', 'fonts', s.css);
    const list = [...new Set(urls(css))];
    assert.strictEqual(list.length, s.files, name + ' names ' + list.length + ' files');
    list.forEach((u) => {
      assert.ok(!/^(https?:)?\/\//.test(u), name + ' points away from this site: ' + u);
      const file = path.join(fonts, path.dirname(s.css), u);
      assert.ok(fs.existsSync(file), name + ' file missing: ' + u);
      assert.strictEqual(fs.readFileSync(file).subarray(0, 4).toString('latin1'), 'wOF2', u + ' is not woff2');
    });
    assert.ok(fs.existsSync(path.join(fonts, s.license)), name + ' license missing');
  });
});

test('the privacy policy no longer lists the font CDNs as services the browser contacts', () => {
  const html = read('privacy.html');
  const list = html.slice(html.indexOf('<h2>7. Other services your browser contacts'), html.indexOf('<h2>8.'));
  assert.ok(list.length > 0, 'section 5 is there');
  assert.ok(!/Google Fonts|jsDelivr/.test(list), 'section 5 still names them');
});
