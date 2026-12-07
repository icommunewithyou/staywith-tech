'use strict';
/* "My privacy": one window, opened from the account box, that says what was agreed to, what the server keeps and what stays on this device (2026-12-07). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const site = path.join(__dirname, '..', '..', 'site');
const read = (...p) => fs.readFileSync(path.join(site, ...p), 'utf8').replace(/\r\n/g, '\n');
const account = read('assets', 'ror-account.js'), onboard = read('assets', 'ror-onboard.js'), css = read('assets', 'ror-site.css');
const KO_SITE = fs.existsSync(path.join(site, 'ko', 'index.html'));

const MAIL = { configured: false, send: async () => ({ sent: false, configured: false }) };
const tok = (c) => 'tok_' + c.repeat(28);
const OLD = tok('a'), NEW = tok('b');
const CHECK = { salt: 'c2FsdHNhbHRzYWx0c2FsdA==', iv: 'aXZpdml2aXZpdml2', ct: 'Y2hlY2stYm94' };
const KEY = 'c2VjcmV0LXNlY3JldC1zZWNyZXQtc2VjcmV0LTAwMDE=';
const LOCK = require('crypto').createHash('sha256').update(KEY).digest('hex');
function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pv-'));
  const clock = { t: Date.UTC(2026, 11, 7, 12) };
  const acc = require('../../api/account.js').init(dir, MAIL, { now: () => clock.t });
  assert.deepStrictEqual(acc.register({ id: 'pv_user', token: OLD, terms: true }), { ok: true });
  return { clock, acc };
}

test('the status tells a signed-in device when the terms were accepted and how many devices the account has', () => {
  const s = fresh();
  const one = s.acc.status({ id: 'pv_user', token: OLD });
  assert.strictEqual(one.termsAt, s.clock.t);
  assert.strictEqual(one.devices, 1);
  const code = s.acc.linkStart({ id: 'pv_user', token: OLD, check: CHECK, lock: LOCK }).code;
  assert.strictEqual(s.acc.linkClaim({ id: 'pv_user', code, key: KEY, token: NEW }).ok, true);
  assert.strictEqual(s.acc.status({ id: 'pv_user', token: OLD }).devices, 2);
  assert.deepStrictEqual(s.acc.status({ id: 'pv_user', token: tok('z') }), { error: 'auth' }, 'a stranger learns nothing');
});

test('the account box no longer shows the marketing choice; it links to My privacy instead', () => {
  const card = account.slice(account.indexOf('function renderCard'), account.indexOf('function ensureAccount') > account.indexOf('function renderCard') ? account.indexOf('function ensureAccount') : account.indexOf('function registerNow'));
  assert.ok(card.length > 200);
  assert.ok(!/checkbox|su-mkon|su-when|cardMk/.test(card), 'nothing about marketing in the box');
  assert.match(card, /links\.appendChild\(linkButton\('su-link',T\.cardPv,function\(\)\{I\.receipt\(\);\}\)\)/);
  assert.match(account, /cardPv:'내 개인정보'/);
  assert.match(account, /cardPv:'My privacy'/);
  assert.match(onboard, /receipt:openReceipt/, 'the window can be opened from the account box');
});

test('the account part of the window: what was agreed to, and what the server keeps for the account', () => {
  const fn = account.slice(account.indexOf('function privacy('), account.indexOf('function privacyRefresh('));
  assert.ok(fn.length > 200);
  assert.match(fn, /if\(!a\|\|!a\.id\)return null;/, 'no account, no account rows');
  assert.match(fn, /consents:\[\[T\.pvTerms,/);
  assert.match(fn, /\[T\.pvMk,/);
  assert.match(fn, /server:a\.registered===true\?\[\[T\.pvId,a\.id\],\[T\.pvDev,T\.pvDevN\(a\.devN\|\|1\)\],\[T\.pvRec,/, 'an account that never reached the server has no server rows');
  assert.match(fn, /toggle:function\(\)\{/);
  const re = account.slice(account.indexOf('function privacyRefresh('), account.indexOf('function privacyRefresh(') + 900);
  assert.match(re, /I\.api\('\/account\/status',\{id:a\.id,token:a\.token\}/);
  assert.match(re, /b\.tosAt=r\.termsAt/);
  assert.match(re, /b\.devN=r\.devices/);
  assert.match(account, /privacy:privacy,privacyRefresh:privacyRefresh/);
  assert.match(account, /function ymd\(ms\)\{/, 'the dates it shows need the date helper');
  assert.match(account, /pvTerms:'이용약관·개인정보 처리방침 동의'/);
  assert.match(account, /pvTerms:'Terms and Privacy Policy'/);
});

test('the window has three parts: agreed to, kept on the server, only on this device', () => {
  const fn = onboard.slice(onboard.indexOf('function openReceipt'), onboard.indexOf('var WIPE_WAIT_MS'));
  const iC = fn.indexOf('T.rcAgree'), iS = fn.indexOf('T.rcLeft)'), iD = fn.indexOf('T.rcStay)');
  assert.ok(iC > 0 && iS > iC && iD > iS, 'in that order');
  assert.match(fn, /var pv=window\.RORAccount&&window\.RORAccount\.privacy\?window\.RORAccount\.privacy\(\):null;/);
  assert.match(fn, /rows=rows\.concat\(pv\.server\)/, 'the account rows sit with the other things the server keeps');
  assert.match(fn, /window\.RORAccount\.privacyRefresh\(function\(\)\{if\(!document\.body\.contains\(body\)\|\|body\.querySelector\('button:disabled'\)\)return;/, 'dates from the server are filled in while it is open, unless a button there is at work');
  assert.match(fn, /n=bs\.indexOf\(document\.activeElement\);draw\(\);if\(n>=0\)\{var nb=body\.querySelectorAll\('button'\)\[n\];if\(nb\)nb\.focus\(\);\}/, 'the focus stays on the same button');
  assert.match(fn, /ft\.insertBefore\(mb,d\);/, 'the marketing button is not the one the window opens on');
  assert.match(fn, /pv\.toggle\(\)/, 'marketing is turned on and off here');
  assert.match(onboard, /rcTitle:'내 개인정보 \(데이터 영수증\)', rcAgree:'동의한 내용', rcLeft:'서버가 보관하는 것', rcStay:'이 기기에만 있는 것'/);
  assert.match(onboard, /rcTitle:'My privacy \(data receipt\)', rcAgree:'What you agreed to', rcLeft:'Kept on our server', rcStay:'Only on this device'/);
  assert.ok(!/innerHTML|'<td>'\+r\[0\]/.test(fn), 'rows are written as text: an ID is typed by a person');
});

test('the wording of each site', () => {
  if (KO_SITE) {
    assert.match(account, /pvMk:'기업 제안 받기 \(광고성 정보 수신\)'/);
    assert.match(account, /pvMkStop:'기업 제안 그만 받기', pvMkStart:'기업 제안 받기'/);
  } else {
    assert.match(account, /pvMk:'Marketing alerts from businesses'/);
    assert.match(account, /pvMkStop:'Stop marketing alerts', pvMkStart:'Get marketing alerts'/);
    const fn = onboard.slice(onboard.indexOf('function openReceipt'), onboard.indexOf('var WIPE_WAIT_MS'));
    assert.ok(fn.indexOf('agreed.push([T.hcRow') > 0 && fn.indexOf('agreed.push([T.hcRow') < fn.indexOf('T.rcLeft)'), 'the health-data consent sits with the other consents');
  }
  assert.ok(!/\.signup \.su-mkon/.test(css), 'the rule for the removed sentence is gone');
});

test('review fixes: local dates, the day of the last choice, the browser that gets the alerts', () => {
  assert.ok(!/function ymd[^\n]*toISOString/.test(account), 'a day is the person’s own day, not the UTC day');
  assert.match(account, /function ymd\(ms\)\{[^\n]*d\.getFullYear\(\)\+'-'\+two\(d\.getMonth\(\)\+1\)\+'-'\+two\(d\.getDate\(\)\)/);
  const set = account.slice(account.indexOf('function setMarketing('), account.indexOf('function setMarketing(') + 700);
  assert.match(set, /\.mk=on;[a-z]\.mkAt=/, 'the day shown after a change is the day of that change');
  const fn = account.slice(account.indexOf('function privacy('), account.indexOf('function privacyRefresh('));
  assert.match(fn, /\.concat\(on&&a\.mkPush\?\[\[T\.pvPush,T\.pvYes\]\]:\[\]\)/, 'the browser that gets the alerts is kept with the choice while it is on');
  assert.ok(!/mkSince|mkStopped/.test(account), 'no words left over from the old box');
});
