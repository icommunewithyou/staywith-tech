'use strict';
/* Gut Check as a player meets it: the real page and scripts in a small document, played from the first guess to the score. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const R = require('./real-page.js');
const C = require('../../site/assets/ror-play-core.js');
const D = require('../../site/assets/play-data.js');

const SITE = path.join(__dirname, '../../site');
const file = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const SCRIPTS = ['play-data.js', 'ror-play-core.js', 'ror-play-view.js', 'ror-play-log.js', 'ror-play-guide.js', 'ror-play-ui.js'];
const AT = new Date(2027, 2, 10, 9, 0), KEY = '2027-03-10';
const numbers = Object.fromEntries(D.numbers.map((n) => [n.id, n])), states = Object.fromEntries(D.states.map((s) => [s.k, s])), counts = Object.fromEntries(D.counts.map((c) => [c.id, c]));
const larger = (p) => { const [a, b] = p.t === 's' ? [states[p.k].v[p.a], states[p.k].v[p.b]] : [counts[p.a].value, counts[p.b].value]; return a > b ? 0 : 1; };

function page({ kept = null, broken = false, full = false, clipboard = null } = {}) {
  const room = { full };
  const doc = R.documentOf(file('play.html')), heard = {}, calls = [];
  let saved = kept, at = AT.getTime();
  const box = {
    document: doc, console, navigator: clipboard ? { clipboard: { writeText: (t) => { clipboard.push(t); return Promise.resolve(); } } } : {}, matchMedia: () => ({ matches: false }), scrollTo() {},
    setTimeout: () => 0, clearTimeout() {}, setInterval: (fn) => { calls.push(fn); return calls.length; }, clearInterval() {},
    addEventListener: (t, fn) => { (heard[t] = heard[t] || []).push(fn); },
    localStorage: { getItem() { if (broken) throw new Error('blocked'); return saved; }, setItem(k, v) { if (broken || room.full) throw new Error('blocked'); assert.equal(k, 'ror-play'); saved = v; }, removeItem() { if (broken) throw new Error('blocked'); saved = null; } },
    fetch() { throw new Error('the game sends nothing'); }, clockOf: () => at,
  };
  box.window = box.self = box;
  vm.createContext(box);
  vm.runInContext('Date.now = clockOf;', box);
  SCRIPTS.forEach((s) => vm.runInContext(file('assets/' + s), box, { filename: s }));
  const click = (e) => { assert.ok(e, 'nothing to press'); (e.on.click || []).forEach((fn) => fn({ preventDefault() {} })); };
  const all = (sel) => doc.querySelectorAll(sel), button = (words) => all('button').find((b) => b.textContent.includes(words));
  return {
    doc, all, button, click, text: () => doc.querySelector('main').textContent, note: () => all('.pl-note')[0].textContent, record: () => JSON.parse(saved), raw: () => saved, put: (v) => { saved = v; }, tick: (ms) => { at += ms; calls.forEach((fn) => fn()); }, room,
    key: (e, name, repeat) => { const ev = { key: name, repeat: !!repeat, stopped: false, preventDefault() { ev.stopped = true; } }; (e.on.keydown || []).forEach((fn) => fn(ev)); return ev; }, seen: () => (doc.on.visibilitychange || []).forEach((fn) => fn()),
    guess: (n) => { all('.pl-field')[0].value = String(n); click(button('Guess')); }, fire: (t, e) => (heard[t] || []).forEach((fn) => fn(e)), said: () => doc.getElementById('playLive').textContent,
  };
}
const today = C.dailySet(D, KEY), ANSWER = Math.round(numbers[today.n].value);
function playPicks(p, right) {
  today.p.forEach((q, i) => { p.click(p.all('.pl-opt')[right ? larger(q) : 1 - larger(q)]); p.click(p.button(i === 3 ? 'See your score' : 'Next')); });
}

test('a perfect day: the number at once, four right picks, ten points, and it is kept', () => {
  const p = page();
  assert.ok(p.text().includes(numbers[today.n].ask));
  assert.ok(!p.text().includes(numbers[today.n].value + '%'));
  p.guess(ANSWER);
  assert.match(p.text(), /Got it in one!/);
  p.click(p.button('Next: four quick picks'));
  playPicks(p, true);
  assert.match(p.text(), /Perfect 10/);
  assert.match(p.text(), /Rookie/);
  assert.equal(C.pointsOf(p.record().days[KEY]), 10);
  assert.deepEqual(C.read(p.raw()).days[KEY], p.record().days[KEY]);
});

test('six wrong guesses end the number; each says which way and how close', () => {
  const p = page(), wrong = [];
  for (let g = 0; wrong.length < 6; g += 1) if (g !== ANSWER) wrong.push(g < ANSWER ? g : 100 - g);
  wrong.forEach((g) => p.guess(g));
  assert.match(p.text(), new RegExp('It was ' + ANSWER + '%'));
  assert.equal(p.all('.pl-field').length, 0);
  assert.equal(p.all('.pl-try-w').length, 6);
  assert.match(p.text(), /Go higher/);
  p.click(p.button('Next: four quick picks'));
  playPicks(p, false);
  assert.match(p.text(), /0 out of 10/);
});

test('a guess that is no number, or already ruled out, costs no try', () => {
  const p = page(), first = ANSWER > 50 ? 1 : 99;
  p.guess('x'); assert.match(p.note(), /whole number from 0 to 100/);
  p.guess('101'); assert.match(p.note(), /whole number/);
  p.guess(first); p.guess(first);
  assert.match(p.note(), ANSWER > first ? /higher than 1%/ : /lower than 99%/);
  assert.deepEqual(p.record().days[KEY].n.g, [first]);
});

test('coming back finds the day where it was left, and a finished day shows its score', () => {
  const p = page();
  p.guess(ANSWER);
  assert.match(page({ kept: p.raw() }).text(), /Tap the bigger one/);
  p.click(p.button('Next: four quick picks')); playPicks(p, true);
  const again = page({ kept: p.raw() });
  assert.match(again.text(), /Perfect 10/);
  assert.match(again.text(), /Next Gut Check in 15 hr/);
  again.tick(16 * 3600000);
  again.click(again.button('Play today’s Gut Check'));
  assert.match(again.text(), /Gut Check No\. 76/);
});

test('the result is shared as squares, with no number in it', async () => {
  const clipboard = [], p = page({ clipboard });
  p.guess(ANSWER); p.click(p.button('Next: four')); playPicks(p, true);
  p.click(p.button('Share your result'));
  await Promise.resolve();
  assert.equal(clipboard.length, 1);
  assert.match(clipboard[0], /^Gut Check No\. 75 {2}1\/6\n🟩\nPicks ✅✅✅✅\nhttps:\/\/staywith\.tech\/play\.html$/);
});

test('Hot Streak keeps the best run, and My record shows every answer', () => {
  const p = page();
  p.guess(ANSWER); p.click(p.button('Next: four')); playPicks(p, true);
  p.click(p.button('Play Hot Streak'));
  for (let i = 0; i < 40 && !p.button('See how you did'); i += 1) { if (p.button('Next')) p.click(p.button('Next')); p.click(p.all('.pl-opt')[0]); }
  p.click(p.button('See how you did'));
  assert.match(p.text(), /in a row|Out on the first one/);
  const r = p.record(), runs = r.runs[KEY];
  assert.equal(r.best, runs.length - 1);
  assert.equal(runs[runs.length - 1].r, 0);
  p.click(p.doc.getElementById('playLog'));
  assert.ok(p.text().includes(numbers[today.n].ask));
  assert.match(p.text(), /1\/1/);
  assert.match(p.text(), new RegExp('Hot Streak: ' + runs.length + ' pick'));
  p.click(p.button('Pick dates'));
  assert.equal(p.all('input').filter((i) => i.getAttribute('type') === 'date').length, 2);
  p.click(p.button('Back'));
  assert.match(p.text(), /Perfect 10/);
});

test('My record does not give away a number that is still open', () => {
  const p = page(), first = ANSWER > 50 ? 1 : 99;
  p.guess(first);
  p.click(p.doc.getElementById('playLog'));
  assert.match(p.text(), new RegExp(first + '%\\. Not finished'));
  assert.doesNotMatch(p.text(), /It was/);
  assert.equal(p.all('.pl-dot')[0].getAttribute('aria-label'), 'Not finished');
});

test('Enter answers once: it is not passed on to the button that comes next', () => {
  const p = page();
  p.all('.pl-field')[0].value = String(ANSWER);
  assert.equal(p.key(p.all('.pl-field')[0], 'Enter').stopped, true);
  assert.match(p.text(), /Got it in one!/);
  assert.equal(p.key(p.doc, 'Enter', true).stopped, true);
  assert.equal(p.key(p.doc, 'Enter', false).stopped, false);
  const held = page();
  held.all('.pl-field')[0].value = '50';
  held.key(held.all('.pl-field')[0], 'Enter', true);
  assert.equal(held.raw(), null);
});

test('a page left open overnight gives today’s game, and a day under way at midnight may be finished', () => {
  const p = page(), first = ANSWER > 50 ? 1 : 99;
  p.guess(first);
  p.tick(20 * 3600000);
  p.guess(50);
  assert.deepEqual(Object.keys(p.record().days), [KEY]);
  assert.deepEqual(p.record().days[KEY].n.g, [first]);
  assert.match(p.text(), /Gut Check No\. 76/);
  const back = page();
  back.tick(20 * 3600000); back.seen();
  assert.match(back.text(), /Gut Check No\. 76/);
  const late = page();
  late.tick(15 * 3600000 - 60000); late.guess(first); late.tick(120000); late.seen(); late.guess(ANSWER);
  assert.deepEqual(late.record().days[KEY].n.g, [first, ANSWER]);
});

test('a save that failed is put together with what another window wrote', () => {
  const p = page({ full: true });
  p.guess(ANSWER);
  assert.equal(p.raw(), null);
  p.put(JSON.stringify({ v: 1, best: 4, days: { '2027-03-09': { n: { i: today.n, v: ANSWER, g: [ANSWER] }, p: [] } }, runs: {} }));
  p.room.full = false;
  p.click(p.button('Next: four')); p.click(p.all('.pl-opt')[0]);
  assert.deepEqual(Object.keys(p.record().days).sort(), ['2027-03-09', KEY]);
  assert.equal(p.record().best, 4);
});

test('another window’s Hot Streak does not wipe a guess being typed', () => {
  const p = page();
  p.all('.pl-field')[0].value = '33';
  p.put(JSON.stringify({ v: 1, best: 2, days: {}, runs: {} }));
  p.fire('storage', { key: 'ror-play' });
  assert.equal(p.all('.pl-field')[0].value, '33');
});

test('someone new gets the guide on arriving; someone who has played gets it from the button', () => {
  const p = page(), box = () => p.doc.getElementById('playGuide'), open = () => box().getAttribute('open') !== null;
  assert.ok(open());
  assert.match(box().textContent, /Welcome to Gut Check/);
  p.click(p.button('Start playing'));
  assert.ok(!open());
  p.all('.pl-field')[0].value = '33';
  p.click(p.doc.getElementById('playHow'));
  assert.ok(open());
  assert.equal(p.all('.pl-field')[0].value, '33');   /* the game under it is as it was */
  assert.equal(p.all('dialog').length, 1);
  (box().on.click || []).forEach((fn) => fn({ target: box() }));   /* a tap outside the window */
  assert.ok(!open());
  p.guess(ANSWER);
  const back = page({ kept: p.raw() });
  assert.equal(back.doc.getElementById('playGuide'), null);
  back.click(back.doc.getElementById('playHow'));
  assert.match(back.doc.getElementById('playGuide').textContent, /How to play/);
  assert.equal(page({ kept: '{"v":2,"days":{}}' }).doc.getElementById('playGuide'), null);
});

test('Exit is in the top bar on every screen, goes home, and the day is kept as it was left', () => {
  const p = page(), first = ANSWER > 50 ? 1 : 99, exits = () => p.all('.pl-nav a').filter((a) => a.textContent.includes('Exit'));
  assert.equal(exits().length, 1);
  assert.equal(exits()[0].getAttribute('href'), '/');
  assert.match(p.doc.getElementById('playGuide').textContent, /Tap Exit at the top to leave/);
  p.guess(first);
  p.click(p.doc.getElementById('playLog'));
  assert.equal(exits().length, 1);
  assert.equal(page({ kept: p.raw() }).all('.pl-try-w').length, 1);
});

test('the guide says what the rules do: clues, points, every level, and where the player stands', () => {
  const p = page(), text = p.doc.getElementById('playGuide').textContent;
  assert.ok(text.includes('Within ' + C.HOT + ' of the number') && text.includes((C.HOT + 1) + ' to ' + C.WARM + ' away') && text.includes('More than ' + C.WARM + ' away'));
  assert.ok(text.includes('You have ' + C.TRIES + ' tries') && text.includes('a perfect day is ' + C.BEST_DAY));
  const worth = p.all('.pl-g-worth li').map((li) => Number(li.querySelector('b').textContent));
  worth.forEach((points, i) => assert.equal(points, C.pointsOf({ n: { i: 'x', v: 40, g: Array.from({ length: i }, (_, k) => 50 + k).concat([40]) }, p: [] })));
  assert.equal(worth.length, C.TRIES);
  assert.deepEqual(p.all('.pl-g-levels b').map((b) => b.textContent), C.LEVELS.map((l) => l[0]));
  C.LEVELS.slice(1).forEach((l) => assert.ok(text.includes(l[1].toLocaleString('en-US') + ' points'), l[0]));
  p.guess(ANSWER); p.click(p.button('Next: four')); playPicks(p, true);
  p.click(p.button('See all levels'));
  assert.equal(p.all('.pl-g-levels .is-mine').length, 1);
  assert.match(p.all('.pl-g-levels .is-mine')[0].textContent, /Rookie/);
  assert.match(p.doc.getElementById('playGuide').textContent, /You have 10 points, 20 short of Prospect\./);
});

test('deleting asks first, then leaves nothing', () => {
  const p = page();
  p.guess(ANSWER);
  p.click(p.doc.getElementById('playWipe'));
  assert.notEqual(p.raw(), null);
  p.click(p.button('Keep it'));
  assert.notEqual(p.raw(), null);
  p.click(p.doc.getElementById('playWipe')); p.click(p.button('Delete it all'));
  assert.equal(p.raw(), null);
  assert.match(p.said(), /deleted/);
});

test('a browser that keeps nothing still lets the day be played, and says so', () => {
  const p = page({ broken: true });
  p.guess(ANSWER); p.click(p.button('Next: four')); playPicks(p, true);
  assert.match(p.text(), /Perfect 10/);
  assert.match(p.text(), /couldn’t save/);
});

test('a record of a later version is not written over', () => {
  const newer = '{"v":2,"days":{}}', p = page({ kept: newer });
  p.guess(ANSWER);
  assert.equal(p.raw(), newer);
});

test('another window’s guess is taken up, not lost', () => {
  const p = page(), other = page(), first = ANSWER > 50 ? 1 : 99;
  other.guess(first);
  p.put(other.raw());
  p.guess(first === 1 ? 2 : 98);
  assert.deepEqual(p.record().days[KEY].n.g, [first]);
  assert.equal(p.all('.pl-try-w').length, 1);
  p.put(null);
  p.fire('storage', { key: 'ror-play' });
  assert.equal(p.all('.pl-try-w').length, 0);
});

test('an answer to a question no longer in the bank does not break the page', () => {
  const gone = { n: { i: 'gone-xx', v: 40, g: [50] }, p: [] }, old = { n: { i: 'gone-xx', v: 40, g: [40] }, p: [{ t: 'c', a: 'gone', b: 'gone-too', p: 'a', r: 1 }] };
  const p = page({ kept: JSON.stringify({ v: 1, best: 0, days: { [KEY]: gone, '2027-03-09': old }, runs: {} }) });
  assert.ok(p.text().includes(numbers[today.n].ask));
  p.click(p.doc.getElementById('playLog'));
  assert.match(p.text(), /no longer ask/);
});

test('the page loads from this site only, sends nothing, and is within the size the site keeps to', () => {
  const html = file('play.html'), code = SCRIPTS.map((s) => file('assets/' + s)).join('\n');
  (html.match(/(?:src|href)="[^"]+"/g) || []).forEach((a) => assert.match(a, /="(\/|https:\/\/staywith\.tech\/play\.html")/));
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|sendBeacon|innerHTML|eval\(|new Function/);
  const mark = /ror-site\.css\?v=(\w+)/.exec(file('index.html'))[1];
  (html.match(/\?v=\w+/g) || []).forEach((v) => assert.equal(v, '?v=' + mark));
  SCRIPTS.concat('ror-play.css').forEach((s) => assert.ok(html.includes('/assets/' + s + '?v='), s));
  assert.ok(fs.statSync(path.join(SITE, 'assets/play-data.js')).size < 120 * 1024);
});

test('the big number is not cut: its field is taller than its figures, over the site-wide height of text fields', () => {
  const css = file('assets/ror-play.css'), size = Number(/\.pl-field\{[^}]*font-size:(\d+)px/.exec(css)[1]);
  const own = /:root \.pl-field-w \.pl-field\{height:(\d+)px;line-height:(\d+)px\}/.exec(css);
  assert.ok(own, 'needs :root and two classes to win over :root input[type]');
  assert.ok(Number(own[1]) >= size * 1.15 && Number(own[2]) <= Number(own[1]));
});

test('the site leads to the game, tells what it keeps, and deletes it with everything else', () => {
  const home = R.read('index.html').doc;
  assert.equal(home.querySelectorAll('.hero-head a').filter((a) => a.getAttribute('href') === '/play.html').length, 1);
  assert.equal(home.querySelectorAll('footer a').filter((a) => a.getAttribute('href') === '/play.html').length, 1);
  assert.match(file('sitemap.xml'), /staywith\.tech\/play\.html/);
  const app = file('assets/ror-onboard.js');
  assert.match(app, /\['ror-vault','ror-s1',[^\]]*'ror-play',/);
  assert.match(app, /delBody:'[^']*Gut Check game record/);
  for (const text of [file('privacy.html'), fs.readFileSync(path.join(__dirname, '../legal/privacy.html'), 'utf8')]) {
    const item = /<li>Your Gut Check game record[^\n]*<\/li>/.exec(text)[0];
    for (const said of [C.KEEP_DAYS, C.RUNS_KEPT]) assert.ok(item.includes(said.toLocaleString('en-US')));
    assert.match(item, /never sent to our server/);
    assert.match(item, /not encrypted/);
  }
});
