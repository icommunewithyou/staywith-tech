'use strict';
/* What the pages say against what the code does (site manual, section 9). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const page = read('index.html'), privacy = read('privacy.html'), health = read('health-data.html');
const onboard = read('assets/ror-onboard.js'), account = read('assets/ror-account.js'), places = read('assets/ror-places.js');
/* the English wording only: this site shows no Korean */
const english = (src, start, end) => src.slice(src.indexOf(start), src.indexOf(end, src.indexOf(start)));
const onboardEn = english(onboard, "resNote:'Calculated in this browser", 'function ');
const accountEn = english(account, "title:'Sign up and lock my data'", 'function ');

test('backups: no policy says deleted data leaves no copy, and both say how long a backup lasts and where it is', () => {
  for (const doc of [privacy, health]) {
    assert.ok(!/do not keep copies/i.test(doc));
    assert.match(doc, /backup/i);
    assert.match(doc, /8 weeks/);
    assert.match(doc, /Malaysia/);
  }
  assert.ok(!/Only our hosting provider stores it, on our behalf \(section 6\)\.<\/li>/.test(privacy) || /Malaysia/.test(privacy));
});

test('passphrase: nothing says it can never reach us or never be recovered; the recovery email is described', () => {
  assert.ok(!/Your passphrase never reaches us\./.test(privacy));
  assert.match(privacy, /recovery email[^<]*passphrase|passphrase[^<]*recovery email/i);
  assert.ok(!/never reaches the server, and we can’t recover it/.test(onboardEn));
  assert.match(onboardEn, /vLead:'[^']*security answers/);
});

test('privacy policy: no ID recovery, no server-side Stage 2, one appeal deadline', () => {
  assert.ok(!/passphrase or ID recovery/.test(privacy));
  assert.ok(!/Stage 2 is calculated on our server/.test(privacy));
  assert.ok(!/respond within 60 days/.test(privacy));
  assert.match(privacy, /Appeals\.<\/b>[^<]*respond within 45 days/);
  assert.match(health, /respond within 45 days/);
});

test('privacy policy: the alert record lists everything the server keeps with it', () => {
  const row = privacy.slice(privacy.indexOf('<td>Device data</td>'), privacy.indexOf('</tr>', privacy.indexOf('<td>Device data</td>')));
  assert.match(row, /anonymous ID/);
  assert.match(row, /language/);
});

test('alerts window: says the server keeps the anonymous ID, the chosen alerts and the language too', () => {
  const lead = places.slice(places.indexOf("alLead:'Turn this on"), places.indexOf("',", places.indexOf("alLead:'Turn this on")));
  assert.ok(!/stores only your push address and your area/.test(lead));
  assert.match(lead, /anonymous ID/);
  assert.match(lead, /language/);
});

test('first page: no alert that does not exist, no audit that does not exist, no model version on the card', () => {
  assert.ok(!/only notify you when your index goes up/i.test(page));
  assert.match(page, /<li>[^<]*air-quality alert[^<]*<\/li>/i);
  assert.ok(!/audited/i.test(page));
  const rules = page.slice(page.indexOf('<div class="rules">'), page.indexOf('</div>', page.indexOf('<div class="rules">')));
  assert.ok(!/model version/i.test(rules));
});

test('first page: sending the index record is said to depend on the visitor agreeing', () => {
  const band = page.slice(page.indexOf('<div class="hero-band">'), page.indexOf('See a share card'));
  assert.match(band, /if you agree|only if you/i);
  assert.match(onboardEn, /resNote:'[^']*only if you/i);
});

test('first page: the feed is described as what it is, posts by people under their ID', () => {
  const head = page.slice(page.indexOf('<h2>A feed where'), page.indexOf('</div>', page.indexOf('<h2>A feed where')));
  assert.match(head, /under their ID/);
  assert.match(head, /never posted for you/);
  assert.ok(!/sample/i.test(head));
  assert.ok(!/Posts come from groups/.test(head));
  assert.ok(!/We count votes, not who cast them|Thanks for voting/.test(page));
  assert.ok(!/Feed posts are totals from groups of at least 50 people/.test(page));
});

test('receipt and results: no audited staff; the second-stage note lists what is sent', () => {
  assert.ok(!/audited/i.test(onboardEn));
  assert.ok(!/index, range and risk bands only/.test(onboardEn));
  assert.match(onboardEn, /s2Synced:'[^']*nine area[^']*group label/);
});

test('second-stage result: a visitor who did not agree is not told the record is waiting to be sent', () => {
  assert.match(onboardEn, /s2NoConsent:'[^']+'/);
  assert.match(onboard, /r\.synced\?T\.s2Synced:hcOK\(\)\?T\.s2NotSynced:T\.s2NoConsent/);
});


/* ---- behaviour */
function fakeNode(texts) { return { texts: texts.map(t => ({ nodeValue: t })) }; }
function applyOn(nodes, from, to) {
  const src = onboard.slice(onboard.indexOf('function swapText(root,map)'), onboard.indexOf('if(state.r1||state.r2)applyToPage(cur());'));
  const document = {
    createTreeWalker: (root) => { let i = -1; return { nextNode: () => root.texts[++i] || null }; },
    querySelector: (sel) => nodes[sel] || null, querySelectorAll: () => [], dispatchEvent: () => {}
  };
  const T = { curr: v => '$' + Math.round(v).toLocaleString('en-US'), grades: { ok: 'OK', watch: 'Watch' }, mods: {} };
  const run = new Function('document', 'NodeFilter', 'CustomEvent', 'T', 'KO', 'example', 'incPct', 'rankOf', 'applied',
    src + ';return applyToPage;');
  const apply = run(document, { SHOW_TEXT: 4 }, function () {}, T, false, () => from, r => Math.round(r.idx / 1.2) / 10, r => Math.round(r * 4), null);
  apply(to);
}
const SAMPLE = { idx: 97, idxLo: 77, idxHi: 123, el: 4360, grade: 'ok', stage: 0, top: [], best: 'M7' };
const MINE = { idx: 132, idxLo: 104, idxHi: 171, el: 6100, grade: 'watch', stage: 1, top: ['M3'], best: 'M5' };

test('the "expected loss" tile shows the visitor\'s own range and index, in the page\'s own form', () => {
  const band = page.slice(page.indexOf('<div class="band">', page.indexOf('class="tile t-score"')), page.indexOf('</div>', page.indexOf('<div class="band">', page.indexOf('class="tile t-score"'))));
  assert.match(band, /range <span class="num">77-123<\/span>/, 'the page writes the sample range with a hyphen');
  const nodes = { '.t-score .band': fakeNode(['8.1%', ' of yearly income at risk · index ', '97', ' OK · safety rank 388 of 10,000 · range ', '77-123']),
    '.t-score .foot': fakeNode(['Tap the number to see why the index is 97']),
    '.t-score .big': fakeNode(['$4,360']), '.hero .scoreline': fakeNode(['about $1,975 and 97.5 points']) };
  applyOn(nodes, SAMPLE, MINE);
  assert.strictEqual(nodes['.t-score .big'].texts[0].nodeValue, '$6,100');
  assert.strictEqual(nodes['.hero .scoreline'].texts[0].nodeValue, 'about $1,975 and 97.5 points', 'an index is never swapped inside a larger number');
  assert.strictEqual(nodes['.t-score .band'].texts[4].nodeValue, '104-171');
  assert.strictEqual(nodes['.t-score .band'].texts[2].nodeValue, '132');
  assert.strictEqual(nodes['.t-score .foot'].texts[0].nodeValue, 'Tap the number to see why the index is 132');
});

test('second stage: with "save on this device" off, the entries are not written to the device', () => {
  const kept = new Function('state', onboard.slice(onboard.indexOf('function keptS2()'), onboard.indexOf('\n', onboard.indexOf('function keptS2()'))) + ';return keptS2;');
  const state = { s2: { credit: 700 }, s2Temp: false };
  assert.deepStrictEqual(kept(state)(), { credit: 700 });
  state.s2Temp = true;
  assert.strictEqual(kept(state)(), null);
  assert.deepStrictEqual(state.s2, { credit: 700 }, 'still in memory for this visit');
  assert.match(onboard, /JSON\.stringify\(\{s1:state\.s1,s2:keptS2\(\),/, 'the encrypted copy leaves them out');
  assert.ok(!/ls\('ror-s2',state\.s2\)/.test(onboard), 'so does the unencrypted copy');
  assert.match(onboard, /state\.s2Temp=!kc\.checked/);
  assert.ok(!/ls\('ror-s2',state\.s2\)/.test(account), 'nor does the account window\'s "save without encryption"');
  assert.match(account, /ls\('ror-s2',I\.keptS2\(\)\)/);
  assert.match(onboard, /if\(!state\.vault\)\{data\.s1=state\.s1;data\.s2=keptS2\(\);\}/, 'a backup file holds what is saved, no more');
  /* entries loaded or restored later are the visitor's saved ones again */
  const fn = (name) => onboard.slice(onboard.indexOf('function ' + name + '('), onboard.indexOf('\n', onboard.indexOf('function ' + name + '(')));
  for (const name of ['vaultOpen', 'vaultLock', 'restoreBackup']) assert.match(fn(name), /state\.s2Temp=false/, name + ' clears the mark');
});

test('privacy policy: the backup periods are the ones the backup scripts use', () => {
  const cfg = path.join(__dirname, '../../kvm4_config');
  const here = fs.readFileSync(path.join(cfg, 'backup-data.sh'), 'utf8'), there = fs.readFileSync(path.join(cfg, 'receive-backup.sh'), 'utf8');
  const daily = here.match(/KEEP_DAILY=(\d+)/)[1], weekly = here.match(/KEEP_WEEKLY=(\d+)/)[1], away = there.match(/KEEP=\$\{2:-(\d+)\}/)[1];
  const para = privacy.slice(privacy.indexOf('<b>Backups.</b>'), privacy.indexOf('</p>', privacy.indexOf('<b>Backups.</b>')));
  assert.ok(para.includes('daily copies for ' + daily + ' days'));
  assert.ok(para.includes('weekly copy for ' + weekly + ' weeks'));
  assert.ok(para.includes('the ' + away + ' most recent daily copies'));
  assert.match(onboardEn, /s2NotKept:'[^']+'/);
});

/* ---- the community feed (2026-12-05) */
const terms = read('terms.html');
test('sign-up: the ID is described as the name other people see in the feed, in both languages', () => {
  assert.match(accountEn, /lead:'Your ID is the name other people see[^']*feed/);
  assert.match(accountEn, /suLead:'[^']*name other people see in the feed/);
  assert.ok(!/Your ID names your account/.test(account));
  assert.match(account, /lead:'아이디는 피드에서 다른 사람에게 보이는 이름이에요/);
  assert.match(accountEn, /idTaken:'That ID is taken or can’t be used'/);
});

test('privacy policy: feed posts are listed as public, and "never shown to other visitors" is only about Pass it on', () => {
  assert.match(privacy, /<tr><td>Feed posts<\/td><td>[^<]*account ID[^<]*public/);
  assert.match(privacy, /<tr><td>Feed posts<\/td>.*helpful.*reported/);
  assert.match(privacy, /For notes in “Pass it on”, your ID and the messages are never shown to other visitors/);
  assert.strictEqual((privacy.match(/never shown to other visitors/g) || []).length, 1);
  assert.match(privacy, /<tr><td>Identifiers<\/td><td>[^<]*shown publicly[^<]*feed/);
  assert.match(privacy, /<tr><td>Internet activity<\/td>.*feed posts.*sign-ups/);
  assert.match(privacy, /<b>Feed posts\.<\/b>[^<]*“Delete everything”[^<]*feed posts and replies/);
  assert.match(privacy, /<b>Reading the feed\.<\/b>[^<]*no account/);
});

test('terms: a section on feed posts covers who may post, what is not allowed, reports, removal and deletion', () => {
  const at = terms.indexOf('<h2>8. What you post in the feed</h2>');
  assert.ok(at > 0);
  const section = terms.slice(at, terms.indexOf('<h2>9. ', at));
  for (const need of [/18 or older/, /shown to everyone/, /advertising/, /harass/, /identifiable person/, /pretends to be/, /not advice from ROR Labs/, /don’t review them before they appear/, /report/, /hidden automatically/, /block an account/, /delete your own posts/])
    assert.match(section, need);
  assert.match(terms, /Effective December 5, 2026/);
  const heads = Array.from(terms.matchAll(/<h2>(\d+)\. /g)).map(m => +m[1]);
  assert.deepStrictEqual(heads, heads.map((_, i) => i + 1), 'sections are numbered in order');
  assert.match(terms, /<h2>16\. Contact<\/h2>/);
  assert.ok(!/section 15/.test(terms));
  assert.strictEqual((terms.match(/section 16/g) || []).length, 2);
});

test('health data policy: a post in the Health or Mind area is the writer\'s own public post', () => {
  assert.match(health, /<b>Posts in the feed\.<\/b>[^<]*Health or Mind[^<]*public[^<]*delete/);
});

test('first page: the footer no longer says everything on the page is a sample', () => {
  assert.ok(!/The numbers, groups and polls on this page are samples, not real users/.test(page));
  assert.match(page, /Posts in the feed are written by people who signed up/);
});
