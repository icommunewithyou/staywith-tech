'use strict';
/* ror-feed.js against a small stand-in for the page, plus the markup of the page and the operator page. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const SOURCE = read('assets/ror-feed.js'), page = read('index.html'), adminPage = read('feed-admin.html'), sw = read('sw.js');
const feedSection = page.slice(page.indexOf('<section class="block" id="feed">'), page.indexOf('<section class="block" id="share">'));

test('the script never writes HTML: every word goes on the page as text', () => {
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|outerHTML/.test(SOURCE));
  const adminScript = adminPage.slice(adminPage.indexOf('<script>'));
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write|outerHTML/.test(adminScript));
});

test('the page holds the live feed, loads its script with the page version, and has no sample poll or vote', () => {
  assert.ok(feedSection.includes('id="feedApp"') && feedSection.includes('id="feedList"'));
  assert.strictEqual((feedSection.match(/<h2>/g) || []).length, 1);
  assert.ok(!/id="poll"|id="voteBtn"|id="voteCnt"|id="pollMsg"/.test(page));
  assert.ok(!/getElementById\('poll'\)|getElementById\('voteBtn'\)/.test(page));
  const version = /ror-core\.js\?v=(\w+)/.exec(page)[1];
  assert.ok(page.includes('/assets/ror-feed.js?v=' + version));
  assert.ok(!/Sample group|sample data|1,204 votes|2,140 people/.test(feedSection));
  assert.ok(!/This feed is a sample for now|never who moved it/.test(feedSection));
  assert.ok(!/Groups post here, not people|<b>Feed<\/b><span class="tag live">50\+ people/.test(page));
});

test('every script and style on the page carries one version, and the offline cache has a new name', () => {
  const versions = new Set((page.match(/\?v=(\w+)/g) || []).map(v => v.slice(3)));
  assert.strictEqual(versions.size, 1, Array.from(versions).join(','));
  assert.ok(sw.includes("'staywith-v86'"));
  for (const other of ['ideas-admin.html', 'biz-admin.html', 'business.html', 'feed-admin.html']) assert.ok(read(other).includes('?v=' + Array.from(versions)[0]), other);
});

/* ---- a stand-in page */
function element(tag) {
  const handlers = {}; let words = '';
  return { tag, className: '', children: [], attrs: {}, value: '', type: '', placeholder: '', hidden: false, disabled: false, checked: false,
    get textContent() { return words + this.children.map(c => c.textContent).join(' '); },
    set textContent(v) { words = String(v); this.children = []; },
    get own() { return words; },
    appendChild(c) { this.children.push(c); return c; },
    insertBefore(c, ref) { const i = this.children.indexOf(ref); if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; },
    get firstChild() { return this.children[0] || null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(n, fn) { handlers[n] = fn; },
    focus() { this.focused = true; },
    fire(n, e) { return handlers[n](Object.assign({ preventDefault() {} }, e || {})); },
    find(cls) { const out = []; (function walk(e) { if ((' ' + e.className + ' ').includes(' ' + cls + ' ')) out.push(e); e.children.forEach(walk); })(this); return out; },
    all() { const out = []; (function walk(e) { out.push(e); e.children.forEach(walk); })(this); return out; } };
}
const POST = { id: 'aaaaaaaaaaaa', kind: 'tip', area: 'M3', region: 'CA', name: 'Ann_1', day: '2026-12-05', text: 'I moved my commute thirty minutes earlier.', helpful: 2, replies: [{ id: 'bbbbbbbbbbbb', name: 'Bo', day: '2026-12-05', text: 'Same here.' }] };
/* answers: a function (url, body) -> { status, data }, called for each request the script makes */
function setup(opts) {
  const o = opts || {};
  const app = element('div'), list = element('div');
  app.appendChild(list);
  const ids = { feedApp: app, feedList: list }, sent = [], store = Object.assign({}, o.store || {});
  if (o.me) store['ror-account'] = JSON.stringify({ id: o.me, token: 'page-test-token-000000001', registered: true });
  const answer = o.answer || ((url) => (url.startsWith('/api/feed?') || url === '/api/feed' ? { status: 200, data: { items: o.items || [POST], next: o.next || null } } : { status: 200, data: { ok: true } }));
  const pending = [], docHandlers = {}, winHandlers = {};
  const win = {
    addEventListener(n, fn) { (winHandlers[n] = winHandlers[n] || []).push(fn); },
    confirm: Array.isArray(o.confirm) ? (() => (o.confirm.length ? o.confirm.shift() : false)) : (() => o.confirm !== false),
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    document: { documentElement: { lang: o.lang || 'en' }, getElementById: id => ids[id] || null, createElement: t => element(t), createTextNode: t => ({ tag: '#text', className: '', children: [], textContent: String(t) }), addEventListener(n, fn) { (docHandlers[n] = docHandlers[n] || []).push(fn); } },
    fetch: (url, init) => {
      const body = init && init.body ? JSON.parse(init.body) : null;
      sent.push({ url, method: (init && init.method) || 'GET', body });
      const a = answer(url, body, sent.length);
      const p = Promise.resolve({ ok: a.status < 400, status: a.status, json: () => Promise.resolve(a.data) });
      pending.push(p);
      return p;
    },
  };
  if (o.region) win.ROR_REGION = o.region;
  if (o.account) win.RORAccount = o.account;
  win.window = win;
  vm.runInNewContext(SOURCE, win);
  /* let every promise chain started so far run to its end */
  const settle = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };
  return { app, list, sent, store, win, settle, onWindow: (n, e) => (winHandlers[n] || []).forEach(fn => fn(e || {})), onPage: (n) => (docHandlers[n] || []).forEach(fn => fn({})), posts: () => list.find('fpost'), byWords: (words) => app.all().filter(e => e.tag === 'button' && e.own === words) };
}

test('English and Korean wordings have the same entries, and the English one has no Korean in it', () => {
  const { win } = setup();
  const en = win.RORFeed.wordsFor('en'), ko = win.RORFeed.wordsFor('ko');
  assert.deepStrictEqual(Object.keys(en).sort(), Object.keys(ko).sort());
  assert.ok(!/[가-힣]/.test(JSON.stringify(en)));
  assert.ok(/[가-힣]/.test(JSON.stringify(ko)));
  assert.ok(!/[–—]/.test(JSON.stringify(ko)), 'no dashes in Korean wording');
  assert.strictEqual(win.RORFeed.wordsFor('ko-KR'), ko);
  assert.strictEqual(win.RORFeed.wordsFor('fr'), en);
});

test('regions: U.S. states on every page, Korean or English: staywith.tech takes no Korean address', () => {
  assert.strictEqual(setup().win.RORFeed.regions().length, 56);
  /* sign-up and the index take these ZIP codes, so the feed must too (found with 1,200 made-up people, 2026-12-26) */
  ['PR', 'GU', 'VI', 'AS', 'MP'].forEach(r => assert.ok(setup().win.RORFeed.regions().includes(r), r));
  assert.ok(setup().win.RORFeed.regions().includes('DC'));
  for (const o of [{ lang: 'ko' }, { lang: 'en', region: 'KR' }, { lang: 'ko', region: 'US' }]) assert.strictEqual(JSON.stringify(setup(o).win.RORFeed.regions()), JSON.stringify(setup().win.RORFeed.regions()));
});

test('posts are listed with name, place, area, kind and day; markup in a post stays text', async () => {
  const evil = Object.assign({}, POST, { text: '<img src=x onerror=alert(1)>', name: '<b>x</b>' });
  const p = setup({ items: [evil] });
  await p.settle();
  assert.strictEqual(p.sent[0].url, '/api/feed?sort=new');
  const posts = p.posts();
  assert.strictEqual(posts.length, 1);
  const body = posts[0].find('body')[0];
  assert.strictEqual(body.own, '<img src=x onerror=alert(1)>');
  assert.strictEqual(body.children.length, 0);
  assert.match(posts[0].find('who')[0].textContent, /<b>x<\/b>.*CA.*Driving.*Tip.*2026-12-05/);
  assert.strictEqual(posts[0].find('freply').length, 1);
});

test('a visitor without an account is offered sign-up instead of a text box', async () => {
  let opened = 0;
  const p = setup({ account: { setup: () => { opened++; } } });
  await p.settle();
  assert.strictEqual(p.app.find('feed-new').length, 0);
  const join = p.app.find('feed-join')[0];
  assert.match(join.textContent, /Sign up to post/);
  join.find('btn')[0].fire('click');
  assert.strictEqual(opened, 1);
});

test('Delete shows only on my own post, whatever the capitals; Helpful and Report are off there', async () => {
  const mine = setup({ me: 'ann_1' });
  await mine.settle();
  assert.strictEqual(mine.byWords('Delete').length, 1);
  assert.strictEqual(mine.posts()[0].find('f-help')[0].disabled, true);
  assert.strictEqual(mine.posts()[0].find('f-report').length, 1, 'only on the reply someone else wrote');
  const other = setup({ me: 'Cy' });
  await other.settle();
  assert.strictEqual(other.byWords('Delete').length, 0);
  assert.strictEqual(other.posts()[0].find('f-help')[0].disabled, false);
  assert.strictEqual(other.posts()[0].find('f-report').length, 2, 'one for the post, one for the reply');
});

function compose(p, text) {
  const form = p.app.find('feed-new')[0];
  form.find('feed-text')[0].value = text;
  return form;
}

test('posting sends the account, kind, area, region and text; the first time it asks for agreement and sends again with it', async () => {
  let asked = 0;
  const p = setup({ me: 'Cy', answer: (url, body) => {
    if (url === '/api/feed' && body) { if (!body.agree) { asked++; return { status: 403, data: { error: 'consent' } }; } return { status: 200, data: { ok: true, post: Object.assign({}, POST, { id: 'cccccccccccc', name: 'Cy', text: body.text, replies: [] }) } }; }
    return { status: 200, data: { items: [POST], next: null } };
  } });
  await p.settle();
  const form = compose(p, 'I check the tires on the first of each month.');
  form.find('feed-area')[0].value = 'M3';
  form.find('feed-region')[0].value = 'TX';
  form.fire('submit');
  await p.settle();
  assert.strictEqual(asked, 1);
  const first = p.sent.find(s => s.method === 'POST');
  assert.deepStrictEqual(first.body, { account: { id: 'Cy', token: 'page-test-token-000000001' }, kind: 'tip', area: 'M3', region: 'TX', text: 'I check the tires on the first of each month.' });
  const box = p.app.find('feed-consent')[0];
  assert.strictEqual(box.hidden, false);
  assert.match(box.textContent, /anyone can see/i);
  assert.match(box.textContent, /18/);
  assert.strictEqual(p.posts().length, 1);
  box.find('go')[0].fire('click');
  await p.settle();
  const again = p.sent.filter(s => s.method === 'POST')[1];
  assert.strictEqual(again.body.agree, true);
  assert.strictEqual(again.body.text, first.body.text);
  assert.strictEqual(box.hidden, true);
  assert.strictEqual(p.posts().length, 2);
  assert.strictEqual(p.posts()[0].find('body')[0].own, 'I check the tires on the first of each month.');
  assert.strictEqual(form.find('feed-text')[0].value, '');
});

test('a tip without an area, or too short, is stopped on the page with a sentence', async () => {
  const p = setup({ me: 'Cy' });
  await p.settle();
  const form = compose(p, 'I check the tires on the first of each month.');
  form.find('feed-region')[0].value = 'TX';
  form.fire('submit');
  await p.settle();
  assert.strictEqual(p.sent.filter(s => s.method === 'POST').length, 0);
  assert.match(p.app.find('feed-note')[0].textContent, /area/i);
  form.find('feed-area')[0].value = 'M3';
  form.find('feed-text')[0].value = 'short';
  form.fire('submit');
  assert.match(p.app.find('feed-note')[0].textContent, /10/);
});

test('each refusal from the server is shown as a sentence, never as a code', async () => {
  const en = setup().win.RORFeed.wordsFor('en');
  for (const code of ['account', 'blocked', 'kind', 'area', 'region', 'short', 'long', 'contact', 'unsafe', 'rate', 'full', 'none', 'own', 'forbidden', 'origin']) {
    const p = setup({ me: 'Cy', answer: (url, body) => (body ? { status: 400, data: { error: code } } : { status: 200, data: { items: [POST], next: null } }) });
    await p.settle();
    const form = compose(p, 'I check the tires on the first of each month.');
    form.find('feed-area')[0].value = 'M3'; form.find('feed-region')[0].value = 'TX';
    form.fire('submit');
    await p.settle();
    const said = p.app.find('feed-note')[0].textContent;
    assert.ok(said.length > 15 && said !== code, code + ': ' + said);
    assert.strictEqual(said, en.err[code] || en.err.offline, code);
  }
  assert.match(en.err.blocked, /can.t post right now/i);
});

test('Helpful toggles and remembers; Reply opens the box and adds the reply; Report asks first', async () => {
  const calls = [];
  const p = setup({ me: 'Cy', answer: (url, body) => {
    if (!body) return { status: 200, data: { items: [POST], next: null } };
    calls.push(url);
    if (url === '/api/feed/helpful') return { status: 200, data: { ok: true, on: true, count: 3 } };
    if (url === '/api/feed/reply') return { status: 200, data: { ok: true, reply: { id: 'dddddddddddd', name: 'Cy', day: '2026-12-05', text: body.text } } };
    return { status: 200, data: { ok: true } };
  } });
  await p.settle();
  const post = p.posts()[0], help = post.find('f-help')[0];
  help.fire('click');
  await p.settle();
  assert.match(help.textContent, /3/);
  assert.match(help.className, /\bon\b/);
  assert.match(p.store['ror-feed-mine'], /aaaaaaaaaaaa/);
  const replies = post.find('freplies')[0];
  assert.strictEqual(replies.hidden, true);
  post.find('f-reply')[0].fire('click');
  assert.strictEqual(replies.hidden, false);
  const line = post.find('freply-new')[0];
  line.find('freply-text')[0].value = 'Thanks, trying it.';
  line.fire('submit');
  await p.settle();
  const now = p.posts()[0];
  assert.strictEqual(now.find('freply').length, 2);
  assert.strictEqual(now.find('freplies')[0].hidden, false);
  assert.deepStrictEqual(p.sent[p.sent.length - 1].body, { account: { id: 'Cy', token: 'page-test-token-000000001' }, postId: 'aaaaaaaaaaaa', text: 'Thanks, trying it.' });
  now.find('f-report')[0].fire('click');
  await p.settle();
  assert.deepStrictEqual(calls, ['/api/feed/helpful', '/api/feed/reply', '/api/feed/report']);
  assert.strictEqual(now.find('f-report')[0].disabled, true);
  assert.deepStrictEqual(JSON.parse(p.store['ror-feed-mine']).r, ['aaaaaaaaaaaa']);

  const no = setup({ me: 'Cy', confirm: false });
  await no.settle();
  no.posts()[0].find('f-report')[0].fire('click');
  await no.settle();
  assert.strictEqual(no.sent.filter(s => s.method === 'POST').length, 0);
});

test('deleting my post asks first, then takes it off the page', async () => {
  const p = setup({ me: 'Ann_1' });
  await p.settle();
  p.byWords('Delete')[0].fire('click');
  await p.settle();
  assert.deepStrictEqual(p.sent[p.sent.length - 1].body, { account: { id: 'Ann_1', token: 'page-test-token-000000001' }, postId: 'aaaaaaaaaaaa' });
  assert.strictEqual(p.posts().length, 0);
});

test('filters are sent, remembered, and Tips are sorted by helpful; Show more follows the cursor', async () => {
  const p = setup({ answer: (url) => ({ status: 200, data: url.includes('after=') ? { items: [POST, Object.assign({}, POST, { id: 'eeeeeeeeeeee' })], next: null } : { items: [POST], next: url.includes('region=') ? null : 'CURSOR' } }) });
  await p.settle();
  const more = p.app.find('feed-more')[0];
  assert.strictEqual(more.hidden, false);
  more.fire('click');
  await p.settle();
  assert.strictEqual(p.sent[1].url, '/api/feed?sort=new&after=CURSOR');
  assert.strictEqual(p.posts().length, 2);
  const region = p.app.find('feed-f-region')[0];
  region.value = 'NY'; region.fire('change');
  await p.settle();
  assert.strictEqual(p.sent[2].url, '/api/feed?sort=new&region=NY');
  assert.strictEqual(p.posts().length, 1);
  p.app.find('feed-tab')[1].fire('click');
  await p.settle();
  assert.strictEqual(p.sent[3].url, '/api/feed?sort=helpful&region=NY&kind=tip');
  assert.deepStrictEqual(JSON.parse(p.store['ror-feed-view']), { region: 'NY', area: '', kind: 'tip' });
});

test('a saved view is used on the next visit, and a made-up one is ignored', async () => {
  const first = async (view) => { const p = setup({ store: { 'ror-feed-view': view } }); await p.settle(); return p.sent[0].url; };
  assert.strictEqual(await first('{"region":"NY","area":"M4","kind":"talk"}'), '/api/feed?sort=new&region=NY&area=M4&kind=talk');
  assert.strictEqual(await first('{"region":"ZZ","area":"x","kind":"poll"}'), '/api/feed?sort=new');
  assert.strictEqual(await first('not json'), '/api/feed?sort=new');
});

test('nothing to show, and a list that cannot be read, each say so', async () => {
  const empty = setup({ items: [] });
  await empty.settle();
  assert.match(empty.list.textContent, /first/i);
  const down = setup({ answer: () => ({ status: 500, data: { error: 'server' } }) });
  await down.settle();
  assert.match(down.list.textContent, /right now/i);
});

test('on a Korean page everything reads in Korean, and the age line says 15', async () => {
  const p = setup({ lang: 'ko', me: 'Cy', items: [Object.assign({}, POST, { region: 'CA' })], answer: undefined });
  await p.settle();
  assert.match(p.posts()[0].find('who')[0].textContent, /CA.*교통.*2026-12-05/);
  assert.ok(!/[A-Za-z]{4,}/.test(p.app.find('feed-new')[0].textContent.replace(/Cy/g, '')), p.app.find('feed-new')[0].textContent);
  const ageLine = (o) => setup(o).app.find('feed-consent')[0].textContent;
  assert.match(ageLine({ lang: 'ko', me: 'Cy' }), /15/);
  assert.match(ageLine({ lang: 'en', region: 'KR', me: 'Cy' }), /15/);
  assert.ok(!/15/.test(ageLine({ lang: 'en', me: 'Cy' })));
});

test('operator page: asks for the key, sends it only as a header, and offers every action', () => {
  assert.match(adminPage, /<meta name="robots" content="noindex, nofollow">/);
  assert.match(adminPage, /type="password"/);
  assert.match(adminPage, /'X-Admin-Key': key/);
  assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(adminPage));
  for (const action of ['remove', 'restore', 'block', 'unblock', 'purge']) assert.ok(adminPage.includes("'" + action + "'"), action);
  assert.ok(adminPage.includes('/api/feed/admin') && adminPage.includes('/api/feed/decide'));
  assert.match(adminPage, /confirm\(/);
});

/* ---- from the review */
test('Show more stays after a failed load, so it can be tried again', async () => {
  let fail = true;
  const p = setup({ answer: (url) => (url.includes('after=') ? (fail ? { status: 500, data: {} } : { status: 200, data: { items: [Object.assign({}, POST, { id: 'eeeeeeeeeeee' })], next: null } }) : { status: 200, data: { items: [POST], next: 'CURSOR' } }) });
  await p.settle();
  const more = p.app.find('feed-more')[0];
  more.fire('click');
  await p.settle();
  assert.strictEqual(more.hidden, false);
  assert.strictEqual(p.posts().length, 1);
  fail = false;
  more.fire('click');
  await p.settle();
  assert.strictEqual(p.posts().length, 2);
  assert.strictEqual(more.hidden, true);
});

test('a new post is added to the list only when it fits what is being shown', async () => {
  const p = setup({ me: 'Cy', store: { 'ror-feed-view': '{"region":"NY","area":"","kind":""}' }, answer: (url, body) => (body
    ? { status: 200, data: { ok: true, post: Object.assign({}, POST, { id: 'cccccccccccc', name: 'Cy', region: body.region, text: body.text, replies: [] }) } }
    : { status: 200, data: { items: [Object.assign({}, POST, { region: 'NY' })], next: null } }) });
  await p.settle();
  const form = compose(p, 'I check the tires on the first of each month.');
  form.find('feed-area')[0].value = 'M3';
  form.find('feed-region')[0].value = 'TX';
  form.fire('submit');
  await p.settle();
  assert.strictEqual(p.posts().length, 1, 'a Texas post does not show in the New York list');
  assert.match(p.app.find('feed-note')[0].textContent, /Posted/);
  compose(p, 'I keep a paper map in the glove box.');
  form.find('feed-region')[0].value = 'NY';
  form.fire('submit');
  await p.settle();
  assert.strictEqual(p.posts().length, 2);
});

test('Helpful tells a screen reader whether it is pressed, also after a click', async () => {
  const p = setup({ me: 'Cy', answer: (url, body) => (body ? { status: 200, data: { ok: true, on: true, count: 3 } } : { status: 200, data: { items: [POST], next: null } }) });
  await p.settle();
  const help = p.posts()[0].find('f-help')[0];
  assert.strictEqual(help.attrs['aria-pressed'], 'false');
  help.fire('click');
  await p.settle();
  assert.strictEqual(help.attrs['aria-pressed'], 'true');
});

test('a second press while a post is on its way sends nothing more', async () => {
  const p = setup({ me: 'Cy', answer: (url, body) => (body
    ? (body.agree ? { status: 200, data: { ok: true, post: Object.assign({}, POST, { id: 'cccccccccccc', name: 'Cy', replies: [] }) } } : { status: 403, data: { error: 'consent' } })
    : { status: 200, data: { items: [], next: null } }) });
  await p.settle();
  const form = compose(p, 'I check the tires on the first of each month.');
  form.find('feed-area')[0].value = 'M3';
  form.find('feed-region')[0].value = 'TX';
  form.fire('submit');
  await p.settle();
  const agree = p.app.find('feed-consent')[0].find('go')[0];
  agree.fire('click');
  form.fire('submit');
  agree.fire('click');
  await p.settle();
  assert.strictEqual(p.sent.filter(s => s.method === 'POST').length, 2, 'one refused for agreement, one accepted');
  assert.strictEqual(p.posts().length, 1);
});

test('the report question does not promise a number of reports', () => {
  for (const lang of ['en', 'ko']) assert.doesNotMatch(setup({ lang }).win.RORFeed.wordsFor(lang).askReport, /three|3/i);
});

test('someone who signs up higher on the page gets the text box as soon as they scroll or tap, without a reload', async () => {
  for (const happening of ['scroll', 'pointerdown', 'ror:score', 'ror:account']) {
    const p = setup({});
    await p.settle();
    assert.strictEqual(p.app.find('feed-new').length, 0);
    p.store['ror-account'] = JSON.stringify({ id: 'Cy', token: 'page-test-token-000000001', registered: true });
    p.onPage(happening);
    assert.strictEqual(p.app.find('feed-new').length, 1, happening);
    assert.strictEqual(p.app.find('feed-join').length, 0, happening);
  }
});

test('the sign-up button does not open sign-up again for someone who has just signed up', async () => {
  let opened = 0;
  const p = setup({ account: { setup: () => { opened++; } } });
  await p.settle();
  p.store['ror-account'] = JSON.stringify({ id: 'Cy', token: 'page-test-token-000000001', registered: true });
  p.app.find('feed-join')[0].all().find(e => e.tag === 'button').fire('click');
  assert.strictEqual(opened, 0);
  assert.strictEqual(p.app.find('feed-new').length, 1);
});

/* ---- Block: this device only */
/* earlier tests add replies to the shared POST, so these use their own copy */
const ONE = Object.assign({}, POST, { replies: [{ id: 'bbbbbbbbbbbb', name: 'Bo', day: '2026-12-05', text: 'Same here.' }] });
const TWO = Object.assign({}, ONE, { id: 'ffffffffffff', replies: [{ id: 'bbbbbbbbbbbb', name: 'Bo', day: '2026-12-05', text: 'Same here.' }, { id: 'dddddddddddd', name: 'Cy', day: '2026-12-05', text: 'Me too.' }] });

test('Block shows on others\' posts and replies, with or without an account, never on my own', async () => {
  const other = setup({ me: 'Cy', items: [ONE] });
  await other.settle();
  assert.strictEqual(other.posts()[0].find('f-block').length, 2, 'the post and its one reply');
  const own = setup({ me: 'Cy', items: [Object.assign({}, ONE, { name: 'Cy' }), TWO] });
  await own.settle();
  assert.strictEqual(own.posts()[0].find('f-block').length, 1, 'my own post has none, the reply by Bo has one');
  assert.strictEqual(own.posts()[1].find('f-block').length, 2, 'the post by Ann_1 and the reply by Bo, not my reply');
  const anon = setup({ items: [ONE] });
  await anon.settle();
  assert.strictEqual(anon.posts()[0].find('f-block').length, 2);
  assert.strictEqual(anon.posts()[0].find('f-report').length, 0, 'Report still needs an account');
});

test('block asks first', async () => {
  const no = setup({ items: [ONE], me: 'Cy', confirm: [false] });
  await no.settle();
  no.posts()[0].find('f-block')[0].fire('click');
  await no.settle();
  assert.strictEqual(no.posts().length, 1);
  assert.strictEqual(no.store['ror-feed-blocked'], undefined);
  assert.strictEqual(no.sent.filter(s => s.method === 'POST').length, 0);

  const yesNo = setup({ items: [ONE], me: 'Cy', confirm: [true, false] });
  await yesNo.settle();
  yesNo.posts()[0].find('f-block')[0].fire('click');
  await yesNo.settle();
  assert.strictEqual(yesNo.posts().length, 0);
  assert.deepStrictEqual(JSON.parse(yesNo.store['ror-feed-blocked']), ['Ann_1']);
  assert.ok(!yesNo.sent.some(s => s.url === '/api/feed/report'));

  const both = setup({ items: [ONE], me: 'Cy', confirm: [true, true] });
  await both.settle();
  both.posts()[0].find('f-block')[0].fire('click');
  await both.settle();
  const rep = both.sent.find(s => s.url === '/api/feed/report');
  assert.deepStrictEqual(rep.body, { account: { id: 'Cy', token: 'page-test-token-000000001' }, postId: 'aaaaaaaaaaaa' });
  assert.deepStrictEqual(JSON.parse(both.store['ror-feed-mine']).r, ['aaaaaaaaaaaa']);

  const answers = [true, true, true];
  const out = setup({ items: [ONE], confirm: answers });
  await out.settle();
  out.posts()[0].find('f-block')[0].fire('click');
  await out.settle();
  assert.strictEqual(answers.length, 2, 'signed out: one question only');
  assert.ok(!out.sent.some(s => s.url === '/api/feed/report'));
});

test('the block questions use the agreed English words', () => {
  const en = setup().win.RORFeed.wordsFor('en');
  assert.strictEqual(en.block, 'Block');
  assert.strictEqual(en.unblock, 'Unblock');
  assert.strictEqual(en.askBlock('Ann_1'), 'Stop showing posts and replies from Ann_1 on this device? You can undo this any time.');
  assert.strictEqual(en.askBlockReport, 'Report it to the operator too?');
  assert.strictEqual(en.blockedN(2), 'Blocked: 2');
});

test('a reply is blocked and reported by its own id', async () => {
  const p = setup({ me: 'Cy', confirm: [true, true], items: [ONE] });
  await p.settle();
  p.posts()[0].find('f-block')[1].fire('click');
  await p.settle();
  assert.deepStrictEqual(p.sent.find(s => s.url === '/api/feed/report').body, { account: { id: 'Cy', token: 'page-test-token-000000001' }, postId: 'aaaaaaaaaaaa', replyId: 'bbbbbbbbbbbb' });
  assert.deepStrictEqual(JSON.parse(p.store['ror-feed-blocked']), ['Bo']);
  assert.strictEqual(p.posts()[0].find('freply').length, 0);
});

test('no second question for something already reported', async () => {
  const answers = [true, true, true];
  const p = setup({ items: [ONE], me: 'Cy', store: { 'ror-feed-mine': JSON.stringify({ h: [], r: ['aaaaaaaaaaaa'] }) }, confirm: answers });
  await p.settle();
  p.posts()[0].find('f-block')[0].fire('click');
  await p.settle();
  assert.strictEqual(answers.length, 2);
  assert.ok(!p.sent.some(s => s.url === '/api/feed/report'));
});

test('blocking ignores capitals', async () => {
  const p = setup({ items: [Object.assign({}, ONE, { name: 'Cy' }), TWO], store: { 'ror-feed-blocked': '["CY"]' } });
  await p.settle();
  assert.strictEqual(p.posts().length, 1);
  assert.strictEqual(p.posts()[0].find('freply').length, 1);
  assert.ok(!p.posts()[0].find('freplies')[0].textContent.includes('Me too.'));
});

test('reply count counts only shown replies', async () => {
  const en = setup({ items: [TWO], store: { 'ror-feed-blocked': '["cy"]' } });
  await en.settle();
  assert.strictEqual(en.posts()[0].find('f-reply')[0].own, 'Reply · 1');
  assert.strictEqual(en.posts()[0].find('freply').length, 1);
  const ko = setup({ lang: 'ko', items: [TWO], store: { 'ror-feed-blocked': '["cy"]' } });
  await ko.settle();
  assert.strictEqual(ko.posts()[0].find('f-reply')[0].own, '답글 · 1');
});

test('everything blocked shows the empty sentence', async () => {
  const p = setup({ items: [ONE], store: { 'ror-feed-blocked': '["Ann_1"]' } });
  await p.settle();
  assert.strictEqual(p.posts().length, 0);
  assert.strictEqual(p.list.find('feed-empty')[0].own, p.win.RORFeed.wordsFor('en').empty);
});

test('the blocked row counts and unblocks', async () => {
  const p = setup({ items: [ONE], store: { 'ror-feed-blocked': '["Zed","Yan"]' } });
  await p.settle();
  const row = p.app.find('feed-blocked')[0];
  assert.strictEqual(row.hidden, false);
  assert.strictEqual(row.own, 'Blocked: 2');
  row.fire('click');
  const unblock = p.app.find('f-unblock');
  assert.strictEqual(unblock.length, 2);
  unblock[0].fire('click');
  assert.deepStrictEqual(JSON.parse(p.store['ror-feed-blocked']), ['Yan']);
  const hidden = setup({ items: [ONE], store: { 'ror-feed-blocked': '["Ann_1"]' } });
  await hidden.settle();
  hidden.app.find('feed-blocked')[0].fire('click');
  hidden.app.find('f-unblock')[0].fire('click');
  assert.strictEqual(hidden.posts().length, 1, 'the posts are shown again');
  assert.strictEqual(hidden.app.find('feed-blocked')[0].hidden, true, 'with none left the row is hidden');
  const none = setup({ items: [ONE] });
  await none.settle();
  assert.strictEqual(none.app.find('feed-blocked')[0].hidden, true);
  const ko = setup({ items: [ONE], lang: 'ko', store: { 'ror-feed-blocked': '["Zed","Yan"]' } });
  await ko.settle();
  assert.strictEqual(ko.app.find('feed-blocked')[0].own, '차단한 사람 2명');
});

test('the blocked row and its Unblock buttons are styled buttons, wired to the list', async () => {
  const p = setup({ items: [ONE], store: { 'ror-feed-blocked': '["Zed"]' } });
  await p.settle();
  const row = p.app.find('feed-blocked')[0];
  assert.ok(row.className.split(' ').includes('btn') && row.className.split(' ').includes('btn-ghost'));
  assert.strictEqual(row.attrs['aria-expanded'], 'false');
  assert.strictEqual(row.attrs['aria-controls'], p.app.find('feed-blocked-list')[0].id);
  row.fire('click');
  assert.strictEqual(row.attrs['aria-expanded'], 'true');
  const un = p.app.find('f-unblock')[0];
  assert.ok(un.className.includes('btn btn-ghost'));
  un.fire('click');
  assert.strictEqual(row.attrs['aria-expanded'], 'false', 'closed once the list is empty');
});

test('blocking and unblocking say so in the live note and keep the focus', async () => {
  const p = setup({ items: [ONE], confirm: [true], store: { 'ror-feed-blocked': '["Zed"]' } });
  await p.settle();
  const note = p.app.find('feed-note')[0];
  p.posts()[0].find('f-block')[0].fire('click');
  assert.strictEqual(note.own, 'Blocked. You won’t see their posts on this device.');
  assert.strictEqual(p.app.find('feed-blocked')[0].focused, true);
  p.app.find('f-unblock').forEach(b => b.fire('click'));
  assert.strictEqual(note.own, 'Unblocked.');
  assert.strictEqual(note.focused, true, 'no blocked row left: the note gets the focus');
  const ko = setup({ items: [ONE], lang: 'ko', confirm: [true] });
  await ko.settle();
  ko.posts()[0].find('f-block')[0].fire('click');
  assert.strictEqual(ko.app.find('feed-note')[0].own, '차단했어요. 이 기기에서 더는 보이지 않아요.');
  ko.app.find('f-unblock')[0].fire('click');
  assert.strictEqual(ko.app.find('feed-note')[0].own, '차단을 풀었어요.');
});

test('two tabs: a block made elsewhere is kept, and a wiped list is not written back', async () => {
  const p = setup({ items: [ONE], confirm: [true], store: { 'ror-feed-blocked': '["Zed"]' } });
  await p.settle();
  p.store['ror-feed-blocked'] = '["Zed","Yan"]';
  p.posts()[0].find('f-block')[0].fire('click');
  assert.deepStrictEqual(JSON.parse(p.store['ror-feed-blocked']), ['Zed', 'Yan', 'Ann_1']);
  const w = setup({ items: [ONE], confirm: [true], store: { 'ror-feed-blocked': '["Zed"]' } });
  await w.settle();
  delete w.store['ror-feed-blocked'];
  w.posts()[0].find('f-block')[0].fire('click');
  assert.deepStrictEqual(JSON.parse(w.store['ror-feed-blocked']), ['Ann_1']);
});

test('the storage event from another tab refreshes the list', async () => {
  const p = setup({ items: [ONE] });
  await p.settle();
  assert.strictEqual(p.posts().length, 1);
  p.store['ror-feed-blocked'] = '["Ann_1"]';
  p.onWindow('storage', { key: 'ror-feed-blocked' });
  assert.strictEqual(p.posts().length, 0);
  assert.strictEqual(p.app.find('feed-blocked')[0].own, 'Blocked: 1');
  delete p.store['ror-feed-blocked'];
  p.onWindow('storage', { key: null });
  assert.strictEqual(p.posts().length, 1);
  p.store['ror-feed-blocked'] = '["Ann_1"]';
  p.onWindow('storage', { key: 'ror-feed-view' });
  assert.strictEqual(p.posts().length, 1, 'other keys leave the list alone');
});

test('my own posts and replies are never hidden', async () => {
  const mineOnly = Object.assign({}, ONE, { name: 'Cy', replies: [{ id: 'bbbbbbbbbbbb', name: 'cy', day: '2026-12-05', text: 'Mine.' }, { id: 'dddddddddddd', name: 'Bo', day: '2026-12-05', text: 'Theirs.' }] });
  const p = setup({ items: [mineOnly], me: 'cy', store: { 'ror-feed-blocked': '["Cy","Bo"]' } });
  await p.settle();
  assert.strictEqual(p.posts().length, 1);
  assert.strictEqual(p.posts()[0].find('freply').length, 1, 'my reply shows, the blocked one does not');
});

test('a broken stored list is ignored', async () => {
  const bad = setup({ items: [ONE], store: { 'ror-feed-blocked': '{"x":1}' } });
  await bad.settle();
  assert.strictEqual(bad.posts().length, 1);
  assert.strictEqual(bad.app.find('feed-blocked')[0].hidden, true);
  const many = Array.from({ length: 250 }, (_, i) => 'n' + i).concat(7);
  const p = setup({ items: [ONE], confirm: [true], store: { 'ror-feed-blocked': JSON.stringify(many) } });
  await p.settle();
  p.posts()[0].find('f-block')[0].fire('click');
  const saved = JSON.parse(p.store['ror-feed-blocked']);
  assert.strictEqual(saved.length, 200);
  assert.ok(saved.every(x => typeof x === 'string'));
  assert.strictEqual(saved[199], 'Ann_1');
});

test('the block list never goes into a request', async () => {
  const p = setup({ items: [ONE], me: 'Cy', confirm: [true, true], store: { 'ror-feed-blocked': '["Zed"]' } });
  await p.settle();
  p.posts()[0].find('f-block')[0].fire('click');
  await p.settle();
  for (const s of p.sent) {
    const text = JSON.stringify(s.body) + s.url;
    if (s.url === '/api/feed/report') { assert.ok(!/name|Ann_1|Zed/.test(text)); continue; }
    assert.ok(!/Ann_1|Zed/.test(text), s.url);
  }
});

test('wipe-all clears the feed keys', () => {
  const onboard = read('assets/ror-onboard.js');
  for (const k of ["'ror-feed-blocked'", "'ror-feed-mine'", "'ror-feed-view'"]) assert.ok(onboard.includes(k), k);
});

test('privacy names the blocked IDs and says they stay out of the backup and the locked copy', () => {
  const html = read('privacy.html');
  assert.ok(html.includes('IDs you blocked in the feed'));
  assert.ok(html.includes('The blocked IDs are never put in a backup file or the locked copy.'));
  assert.match(html, /class="eff">[^<]*block[^<]*December 8, 2026/);
});

test('a post or reply with no name offers no Block button, and the rest of its bar stays', async () => {
  const blank = Object.assign({}, POST, { name: '', replies: [{ id: 'bbbbbbbbbbbb', name: '  ', day: '2026-12-05', text: 'Same here.' }, { id: 'dddddddddddd', name: 'Cy', day: '2026-12-05', text: 'Me too.' }] });
  const p = setup({ items: [blank], me: 'Zed' });
  await p.settle();
  const post = p.posts()[0];
  assert.strictEqual(post.find('f-block').length, 1, 'only the named reply keeps a Block button');
  assert.strictEqual(post.find('f-report').length, 3, 'reporting still works for every item');
});
