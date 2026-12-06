'use strict';
/* The page part of ror-ask.js against a small stand-in for the page, and the pages' own markup. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SITE = path.join(__dirname, '../../site');
const read = (f) => fs.readFileSync(path.join(SITE, f), 'utf8');
const SOURCE = read('assets/ror-ask.js'), onboard = read('assets/ror-onboard.js'), risk = read('assets/ror-risk.js'), future = read('assets/ror-future.js');
const PAGES = { en: read('index.html') };
const AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];

for (const [lang, page] of Object.entries(PAGES)) {
  const tile = page.slice(page.indexOf('class="tile t-ask"'), page.indexOf('class="tile t-mind"'));
  test(lang + ': the Ask tile is live, and no longer shows numbers nobody worked out', () => {
    assert.ok(!/준비 중|coming soon/i.test(tile));
    assert.ok(tile.includes('id="askTileQ"') && tile.includes('id="askTileA"'));
    assert.ok(!/\d+ ?(시간|hours)|30%|[₩$]\d/.test(tile), 'no sample figures left in the markup');
  });
  test(lang + ': the page does not claim a language model', () => {
    assert.ok(!/작은 모델|small (on-device )?model|폰 안에서 도는 모델|on-(device|phone) model/.test(page));
  });
  test(lang + ': the script loads after the answers and the projection it reads', () => {
    assert.match(page, /ror-onboard\.js\?v=\w+\|\/assets\/ror-future\.js\?v=\w+\|\/assets\/ror-ask\.js\?v=\w+/);
  });
}

test('the old preview answers, which used made-up shares, are gone', () => {
  assert.ok(!/askRules|askChips|\*\.117|\*\.193|\*\.15\b|\*\.073/.test(onboard));
  assert.match(onboard, /function openAsk\(\)\{if\(window\.RORAsk\)window\.RORAsk\.open\(\);\}/);
  assert.match(onboard, /askFacts:\{\s*how:function/);
});

test('the script puts every word on the page as text, sends nothing and keeps nothing', () => {
  assert.ok(!/innerHTML|insertAdjacentHTML|document\.write/.test(SOURCE));
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|\.api\(|localStorage|sessionStorage|\.ls\(/.test(SOURCE));
});

test('the risk detail and the projection lend what Ask needs', () => {
  assert.match(risk, /R\.stepLabel=function\(s\)/);
  assert.match(future, /at: function \(years\) \{ return ahead\(answers\(\), years\); \}/);
});

/* ---- a stand-in page */
function element(tag) {
  const handlers = {}; let words = '';
  return { tag, className: '', children: [], attrs: {}, value: '', type: '', placeholder: '',
    get textContent() { return words + this.children.map(c => c.textContent).join('\n'); },
    set textContent(v) { words = String(v); this.children = []; },
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener(n, fn) { handlers[n] = fn; },
    fire(n, e) { handlers[n](e || {}); },
    find(cls) { const out = []; (function walk(e) { if (e.className === cls) out.push(e); e.children.forEach(walk); })(this); return out; } };
}
function setup(opts) {
  opts = opts || {};
  const ids = { askTileQ: element('h3'), askTileA: element('p') }, docHandlers = {}, sent = [];
  const mi = {}; AREAS.forEach(k => { mi[k] = 10; }); mi.M3 = 40;
  const shares = {}; AREAS.forEach(k => { shares[k] = mi[k] / 120; });
  const run = (s) => { const el = 2400000 + ((s.assets || {}).coin > 0 ? 240000 : 0); return { el, idx: el / 20000 }; };
  const result = { idx: 132, idxLo: 100, idxHi: 170, el: 2640000, stage: 1, mi, shares, trace: { M3: [{ f: 'base', v: 500 }, { f: 'occ', v: -50, x: 7 }] } };
  const state = { s1: opts.mine ? { country: 'KR', assets: { dep: 10, coin: 5 } } : null, s2: null, r1: opts.mine ? result : null, r2: null };
  let modal = null;
  const win = {
    ROREngine: { stage1: run, stage2: run },
    RORLabs: { engine: { stage1: run, stage2: run }, stepLabel: opts.noLabels ? undefined : s => 'STEP ' + s.f,
      _: { state, cur: () => result, exampleAnswers: () => ({ country: 'KR', assets: { dep: 10, coin: 5 } }),
        T: { mods: { M1: '건강', M3: '교통' }, curr: v => '₩' + Math.round(v).toLocaleString('en-US'), askFacts: { how: () => 'HOW', rank: () => 'RANK', data: () => 'DATA' } },
        open: (build) => { modal = element('div'); build(modal); }, api: () => { sent.push('api'); } } },
    RORFuture: { at: () => ({ idx: 150, lo: 110, hi: 200, el: 3000000 }) },
    document: { documentElement: { lang: opts.lang || 'ko' }, getElementById: id => ids[id] || null, createElement: t => element(t), addEventListener: (n, fn) => { docHandlers[n] = fn; } },
    fetch: () => { sent.push('fetch'); }
  };
  win.window = win;
  vm.runInNewContext(SOURCE, win);
  /* the device core takes the engine away once the page scripts have loaded */
  delete win.ROREngine; delete win.RORLabs.engine;
  return { ids, win, sent, state, result, modal: () => modal, score: () => docHandlers['ror:score'](),
    chat() { return modal.find('ob-chat')[0]; }, chips() { return modal.find('ob-chip'); },
    type(text) { const input = modal.find('ob-in')[0].children[0]; input.value = text; input.fire('keydown', { key: 'Enter' }); } };
}

test('the tile asks about the visitor\'s biggest area and starts the answer with their own numbers', () => {
  const p = setup({ mine: true });
  assert.strictEqual(p.ids.askTileQ.textContent, '"왜 교통이 제일 커요?"');
  assert.match(p.ids.askTileA.textContent, /교통.*₩880,000.*33%/);
  assert.ok(!/occ|41%/.test(p.ids.askTileA.textContent), 'the tile is one sentence; the reasons are in the window');
  assert.ok(!/예시/.test(p.ids.askTileA.textContent));
});

test('a best area is described as an amount, in a sentence that reads right after any number', () => {
  const p = setup({ mine: true });
  p.win.RORAsk.open();
  p.chips()[3].fire('click');
  assert.match(p.chat().children[2].textContent, /1년에 약 ₩[0-9][0-9,]* 나가는 것으로 계산돼요[.]/);
});

test('with no answers the tile says the numbers are a sample person\'s', () => {
  assert.match(setup().ids.askTileA.textContent, /예시 인물/);
});

test('the tile follows a new result', () => {
  const p = setup({ mine: true });
  p.result.mi.M1 = 90; p.score();
  assert.strictEqual(p.ids.askTileQ.textContent, '"왜 건강이 제일 커요?"');
});

test('every question has a button, and pressing one shows the question and its answer', () => {
  const p = setup({ mine: true });
  p.win.RORAsk.open();
  assert.strictEqual(p.chips().length, 9);
  p.chips()[2].fire('click');
  const said = p.chat().children;
  assert.strictEqual(said[1].className, 'ob-u');
  assert.strictEqual(said[1].textContent, '무엇을 바꾸면 가장 많이 줄어요?');
  assert.match(said[2].textContent, /선물·옵션·코인.*132 → 120.*₩240,000/);
  assert.match(said[2].textContent, /약속이 아니고, 금융·의료 조언도 아니에요/);
});

test('a typed question is answered by its words, and one that matches nothing gets the list, not a guess', () => {
  const p = setup({ mine: true });
  p.win.RORAsk.open();
  p.type('10년 뒤엔?');
  assert.match(p.chat().children[2].textContent, /2036년 지수는 약 150/);
  p.type('오늘 저녁 뭐 먹지');
  assert.match(p.chat().children[4].textContent, /아래 질문 가운데/);
  p.type('   ');
  assert.strictEqual(p.chat().children.length, 5, 'nothing typed, nothing said');
});

test('what is typed is shown as text, cut to a sane length, and goes nowhere', () => {
  const p = setup({ mine: true });
  p.win.RORAsk.open();
  p.type('<img src=x onerror=alert(1)> 왜 ' + 'x'.repeat(500));
  const mine = p.chat().children[1];
  assert.strictEqual(mine.children.length, 0, 'one text node, no markup built from it');
  assert.ok(mine.textContent.startsWith('<img src=x'));
  assert.strictEqual(mine.textContent.length, 200);
  assert.deepStrictEqual(p.sent, []);
});

test('English page: English questions and answers', () => {
  const p = setup({ mine: true, lang: 'en' });
  assert.strictEqual(p.ids.askTileQ.textContent, '"Why is 교통 my biggest area?"');
  p.win.RORAsk.open();
  p.chips()[5].fire('click');
  assert.match(p.chat().children[2].textContent, /range around index 132 is 100 to 170/);
});

test('a second-stage step with no label in the risk detail is named from the second-stage labels, not by its id', () => {
  const line = risk.split('\n').find(l => l.includes('R.stepLabel=function(s)'));
  const R = { _: { T: { s2Lbl: { usCarIns: x => 'Auto insurance · ' + (x.insured ? 'insured' : 'none') } } } };
  const L = { base: 'Start', occ: x => 'Work ' + x };
  new Function('R', 'L', line)(R, L);
  assert.strictEqual(R.stepLabel({ f: 'usCarIns', v: -20, x: { insured: false } }), 'Auto insurance · none');
  assert.strictEqual(R.stepLabel({ f: 'occ', v: 3, x: 7 }), 'Work 7');
  assert.strictEqual(R.stepLabel({ f: 'base', v: 500 }), 'Start');
  assert.strictEqual(R.stepLabel({ f: 'mystery', v: 1 }), 'mystery');
  delete R._.T.s2Lbl;
  assert.strictEqual(R.stepLabel({ f: 'usCarIns', v: 1 }), 'usCarIns');
});

test('a U.S. visitor\'s area type is named with the U.S. choices, not Korean city types', () => {
  assert.ok(!/Seoul-area city/.test(risk));
  assert.ok(risk.includes("regionType:function(x){return 'Location type · '+opt(1,x.cat);}"));
});

test('the page says "device", not "phone", for where things are worked out and kept', () => {
  assert.ok(!/(on|leaves|left) (your|my|their) phone(?!, light on the web)/i.test(PAGES.en + SOURCE + onboard));
  assert.ok(!/내 폰|폰 (안|밖)/.test(SOURCE + onboard));
});
