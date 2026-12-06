'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('../../site/assets/ror-ask.js');

const AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
const MI = { M1: 30, M2: 10, M3: 12, M4: 20, M5: 6, M6: 5, M7: 4, M8: 8, M9: 5 };
function result(extra) {
  const shares = {}; AREAS.forEach(k => { shares[k] = MI[k] / 100; });
  return Object.assign({ idx: 100, idxLo: 80, idxHi: 125, el: 4000000, stage: 1, mi: Object.assign({}, MI), shares, best: 'M7',
    trace: {
      M1: [{ f: 'base', v: 500 }, { f: 'medAge', v: -40, x: { from: 40 } }, { f: 'health', v: 10, x: 1 }, { f: 'medCost', v: -12, x: {} }, { f: 'sex', v: -1, x: 'm' }],
      M7: [{ f: 'base', v: 500 }, { f: 'hazard', v: 30, x: {} }]
    } }, extra || {});
}
/* an engine stand-in whose cost depends only on the answers the what-ifs touch */
function run(s1, s2) {
  const a = s1.assets || {};
  let el = 4000000 + ((+a.deriv || 0) + (+a.coin || 0) > 0 ? 500000 : 0) + (+a.stock || 0) * 100 + (s1.deposit === 2 ? 300000 : 0) + (+s1.hours || 0) * 50000;
  if (s2) el += (s2.healthIns ? 0 : 200000) + (s2.carIns ? 0 : 70000);
  return { el, idx: el / 40000 };
}
const KR = { country: 'KR', housing: 1, deposit: 2, hours: 3, occ: 0, assets: { dep: 1000, stock: 1000, deriv: 100, coin: 0 } };

test('an area\'s yearly cost is its share of the whole', () => {
  assert.strictEqual(A.cost(result(), 'M1'), 1200000);
  assert.strictEqual(A.cost({ el: 5 }, 'M1'), 0);
});

test('areas are ranked by what they cost, biggest first', () => {
  assert.deepStrictEqual(A.ranked(result()).slice(0, 3), ['M1', 'M4', 'M3']);
  assert.strictEqual(A.ranked(result()).pop(), 'M7');
  assert.deepStrictEqual(A.ranked({}), []);
});

test('what raised an area comes from the engine\'s own record of steps, as a change in that area\'s loss', () => {
  const up = A.drivers(result(), 'M1', 'up', 2);
  assert.deepStrictEqual(up.map(s => s.f), ['medAge', 'medCost']);
  assert.strictEqual(up[0].pct, 32, '40 points down is the loss x 2^0.4');
  assert.strictEqual(up[1].pct, 9);
  const down = A.drivers(result(), 'M1', 'down', 2);
  assert.deepStrictEqual(down.map(s => s.f), ['health']);
  assert.strictEqual(down[0].pct, -7);
  assert.deepStrictEqual(A.drivers(result(), 'M2', 'up', 2), [], 'an area with no record has no reasons, not invented ones');
  assert.ok(!A.drivers(result(), 'M1', 'up', 9).some(s => s.f === 'base' || s.f === 'sex'), 'the starting point and moves under 2% are not reasons');
});

test('second-stage steps count as reasons too', () => {
  const r = result({ trace2: { M1: [{ f: 'chronic', v: -45, x: { c: 2 } }] } });
  assert.strictEqual(A.drivers(r, 'M1', 'up', 1)[0].f, 'chronic');
});

test('what-ifs rerun the engine with one answer changed and keep only those that lower the cost, biggest first', () => {
  const before = JSON.stringify(KR);
  const list = A.whatIfs(KR, null, run);
  assert.deepStrictEqual(list.map(w => w.id), ['risky', 'deposit', 'stock', 'hours']);
  assert.strictEqual(list[0].saving, 500000);
  assert.strictEqual(list[1].saving, 300000);
  assert.strictEqual(list[2].saving, 50000, 'half of the stock moved to deposits');
  assert.strictEqual(list[3].saving, 50000);
  assert.strictEqual(list[0].idx, (4000000 + 100000 + 300000 + 150000) / 40000);
  assert.strictEqual(list[0].from, (4000000 + 500000 + 100000 + 300000 + 150000) / 40000);
  assert.strictEqual(JSON.stringify(KR), before, 'the visitor\'s answers are left as they were');
});

test('a what-if that does not apply to the answers is not offered', () => {
  const calm = { country: 'KR', housing: 0, hours: 0, assets: { dep: 1000, stock: 0, deriv: 0, coin: 0 } };
  assert.deepStrictEqual(A.whatIfs(calm, null, run), []);
  const insured = Object.assign({}, KR, { deposit: 0 });
  assert.ok(!A.whatIfs(insured, null, run).some(w => w.id === 'deposit'));
  const us = { country: 'US', housing: 1, deposit: 2, hours: 3, assets: { dep: 1, stock: 0, deriv: 5, coin: 0 } };
  assert.deepStrictEqual(A.whatIfs(us, null, run).map(w => w.id), ['risky'], 'deposit cover and working hours are Korean answers');
});

test('insurance what-ifs need second-stage answers and are only offered for cover that is missing', () => {
  assert.ok(!A.whatIfs(KR, null, run).some(w => /Ins$/.test(w.id)));
  const list = A.whatIfs(KR, { healthIns: false, carIns: true }, run);
  const h = list.find(w => w.id === 'healthIns');
  assert.strictEqual(h.saving, 200000);
  assert.ok(!list.some(w => w.id === 'carIns'));
});

test('an engine that fails or answers nonsense produces no what-ifs instead of a broken answer', () => {
  assert.deepStrictEqual(A.whatIfs(KR, null, () => { throw new Error('x'); }), []);
  assert.deepStrictEqual(A.whatIfs(KR, null, () => ({ el: NaN })), []);
  assert.deepStrictEqual(A.whatIfs(null, null, run), []);
});

/* ---- which question a typed sentence means */
test('every question button is understood as its own question, in both languages', () => {
  for (const lang of ['ko', 'en']) {
    const W = A.wordsFor(lang);
    for (const id of A.QUESTIONS) assert.strictEqual(A.match(W.q[id]('교통')).id, id, lang + ' ' + id + ': ' + W.q[id]('교통'));
  }
});

test('typed questions are matched by their words; what matches nothing is not guessed at', () => {
  assert.strictEqual(A.match('왜 이렇게 높아').id, 'why');
  assert.strictEqual(A.match('뭘 줄이면 돼?').id, 'change');
  assert.strictEqual(A.match('20년 뒤는?').id, 'future');
  assert.strictEqual(A.match('how sure are you').id, 'accuracy');
  assert.strictEqual(A.match('WHERE IS MY DATA').id, 'data');
  assert.strictEqual(A.match('안녕'), null);
  assert.strictEqual(A.match(''), null);
  assert.strictEqual(A.match(null), null);
  assert.strictEqual(A.match('<img src=x onerror=alert(1)>'), null);
});

test('a "why" that names an area is about that area', () => {
  const names = { M1: '건강', M3: '교통', M8: '마음·관계' };
  assert.strictEqual(A.match('왜 교통이 커?', names).area, 'M3');
  assert.strictEqual(A.match('마음 쪽은 왜 그래', names).area, 'M8');
  assert.strictEqual(A.match('왜 이래', names).area, undefined);
  assert.strictEqual(A.match('why is Health high', { M1: 'Health' }).area, 'M1');
});

/* ---- the answers */
function ctx(extra) {
  const W = A.wordsFor('ko');
  return Object.assign({ W, r: result(), s1: KR, s2: null, run, mine: true, year: 2026,
    money: v => '₩' + Math.round(v).toLocaleString('en-US'),
    area: k => ({ M1: '건강', M3: '교통', M4: '돈', M7: '재해·환경' })[k] || k,
    label: s => 'L:' + s.f,
    future: y => ({ idx: 111.4, lo: 85.2, hi: 140.6, el: 4456000, years: y }),
    facts: { how: r => 'HOW ' + r.idx, rank: r => 'RANK ' + r.idx, data: () => 'DATA' } }, extra || {});
}

test('why: the biggest area, its cost and share, and the steps that raised it most', () => {
  const lines = A.answer('why', ctx());
  assert.match(lines[0], /건강/);
  assert.match(lines[0], /₩1,200,000/);
  assert.match(lines[0], /30%/);
  assert.match(lines[1], /L:medAge.*32%/);
  assert.match(lines[2], /L:medCost.*9%/);
  assert.strictEqual(lines.length, 3);
});

test('why, about a named area with nothing that raised it: says so plainly', () => {
  const lines = A.answer('why', ctx({ about: 'M7' }));
  assert.match(lines[0], /재해·환경/);
  assert.match(lines[0], /₩160,000/);
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(lines[1], ctx().W.noDrivers);
});

test('where: the three biggest areas with their amounts', () => {
  const lines = A.answer('where', ctx());
  assert.match(lines[0], /₩4,000,000/);
  assert.match(lines[0], /건강 ₩1,200,000.*돈 ₩800,000.*교통 ₩480,000/);
  assert.match(lines[1], /62%/);
});

test('change: the two what-ifs that save most, with the index before and after, and a plain caveat', () => {
  const c = ctx(), lines = A.answer('change', c);
  assert.strictEqual(lines.length, 4);
  /* the rerun's base is 5,050,000 at index 126.25; the page shows 4,000,000 at 100, so the amounts are in that proportion */
  assert.match(lines[0], /₩396,040/);
  assert.match(lines[0], /100 → 90/);
  assert.match(lines[1], /보증보험.*₩237,624/);
  assert.strictEqual(lines[2], c.W.lossOnly, 'an investment what-if is followed by what the model does not count');
  assert.strictEqual(lines[3], c.W.notPromise);
  assert.match(c.W.notPromise, /약속/);
});

test('change, with nothing to try: no invented advice', () => {
  const c = ctx({ s1: { country: 'KR', housing: 0, hours: 0, assets: { dep: 1 } } });
  assert.deepStrictEqual(A.answer('change', c), [c.W.noChange]);
});

test('best: the smallest area and what lowered it', () => {
  const lines = A.answer('best', ctx());
  assert.match(lines[0], /재해·환경.*₩160,000/);
  assert.match(lines[1], /L:hazard.*19%/);
});

test('future: the projection ten years on, from the same calculation as the Future me section', () => {
  const lines = A.answer('future', ctx());
  assert.match(lines[0], /2036/);
  assert.match(lines[0], /111/);
  assert.match(lines[0], /85~141/);
  assert.match(lines[0], /₩4,456,000/);
  assert.deepStrictEqual(A.answer('future', ctx({ future: () => null })), [ctx().W.noFuture]);
});

test('accuracy: the range, and what the number rests on at this stage', () => {
  const one = A.answer('accuracy', ctx());
  assert.match(one[0], /100/); assert.match(one[0], /80~125/);
  assert.strictEqual(one[1], ctx().W.stage1);
  assert.strictEqual(A.answer('accuracy', ctx({ r: result({ stage: 2 }) }))[1], ctx().W.stage2);
});

test('how, rank and data are the page\'s own words for this site', () => {
  assert.deepStrictEqual(A.answer('how', ctx()), ['HOW 100']);
  assert.deepStrictEqual(A.answer('rank', ctx()), ['RANK 100']);
  assert.deepStrictEqual(A.answer('data', ctx()), ['DATA']);
});

test('the sample person\'s answers are always marked as a sample, except facts that are the same for everyone', () => {
  const c = ctx({ mine: false });
  for (const id of ['why', 'where', 'change', 'best', 'future', 'accuracy', 'rank']) assert.strictEqual(A.answer(id, c).pop(), c.W.sample, id);
  assert.deepStrictEqual(A.answer('data', c), ['DATA']);
});

test('an unknown question, or a result with nothing in it, gives the fallback and never throws', () => {
  const c = ctx();
  assert.deepStrictEqual(A.answer('nonsense', c), [c.W.fallback]);
  const empty = ctx({ r: { idx: 0, el: 0, mi: {}, shares: {} } });
  for (const id of A.QUESTIONS) assert.ok(A.answer(id, empty).every(l => typeof l === 'string' && !/NaN|undefined|Infinity/.test(l)), id);
});

test('wording: Korean and English say the same things, and neither promises an outcome', () => {
  const k = A.wordsFor('ko'), e = A.wordsFor('en');
  const flat = (o) => JSON.stringify(o, (key, v) => typeof v === 'function' ? v('a', 'b', 'c', 'd', 'e') : v);
  assert.deepStrictEqual(Object.keys(e).sort(), Object.keys(k).sort());
  assert.deepStrictEqual(Object.keys(e.q).sort(), Object.keys(k.q).sort());
  assert.deepStrictEqual(Object.keys(e.ifs).sort(), Object.keys(k.ifs).sort());
  assert.ok(!/[가-힣]/.test(flat(e)), 'no Korean in the English wording');
  assert.ok(!/[–—]/.test(flat(k) + flat(e)), 'no dashes');
  assert.match(e.notPromise, /not a promise/i);
});

/* ---- found in review */
test('U.S. second-stage answers have their own what-ifs: the fields the U.S. engine reads', () => {
  const usRun = (s1, s2) => { const el = 5000 + (s2 && +s2.carCover === 1 ? 400 : 0) + (s2 && +s2.coverage === 2 ? 250 : 0); return { el, idx: el / 50 }; };
  const us = { country: 'US', assets: { dep: 1 } };
  const list = A.whatIfs(us, { carCover: 1, coverage: 2 }, usRun);
  assert.deepStrictEqual(list.map(w => [w.id, w.saving]), [['usCarIns', 400], ['usCoverage', 250]]);
  assert.deepStrictEqual(A.whatIfs(us, { carCover: 0, coverage: 0 }, usRun), [], 'already covered');
  assert.deepStrictEqual(A.whatIfs(us, { carCover: 2, coverage: 4 }, usRun), [], 'does not drive; Medicare answers are left alone');
  assert.deepStrictEqual(A.whatIfs(us, { carCover: '', coverage: '' }, usRun), [], 'not answered');
  assert.ok(!A.whatIfs({ country: 'KR', assets: { dep: 1 } }, { carCover: 1, coverage: 2 }, usRun).length, 'Korean answers do not get the U.S. ones');
  assert.ok(!A.whatIfs(us, { healthIns: false, carIns: false }, run).length, 'and U.S. answers do not get the Korean ones');
});

test('a what-if whose saving is only rounding noise, or that does not lower the index, is not offered', () => {
  const noisy = (s1) => { const a = s1.assets || {}; const el = 4000000 + ((+a.deriv || 0) > 0 ? 0.0004 : 0); return { el, idx: 100 }; };
  assert.deepStrictEqual(A.whatIfs(KR, null, noisy), []);
  const flatIndex = (s1) => { const a = s1.assets || {}; return { el: 4000000 + ((+a.deriv || 0) > 0 ? 500000 : 0), idx: 100 }; };
  assert.deepStrictEqual(A.whatIfs(KR, null, flatIndex), []);
});

test('change: the before and after index start from the number on the page, not from the rerun', () => {
  const c = ctx({ r: result({ idx: 252, el: 10100000 }) });   /* the page shows twice what the rerun's base gives (126, 5,050,000) */
  const lines = A.answer('change', c);
  assert.match(lines[0], /₩1,000,000/);
  assert.match(lines[0], /252 → 227/);
});

test('words inside other words do not pick a question', () => {
  assert.strictEqual(A.match('tell me about insurance'), null);
  assert.strictEqual(A.match('arrange a visit'), null);
  assert.strictEqual(A.match('execute'), null);
  assert.strictEqual(A.match('bestow'), null);
  assert.strictEqual(A.match('1년에 얼마야'), null);
  assert.strictEqual(A.match('5년 후엔?').id, 'future');
  assert.strictEqual(A.match('what should I cut?').id, 'change');
  assert.strictEqual(A.match('what is the range?').id, 'accuracy');
});

test('a one-letter area word does not turn a "why" into a question about that area', () => {
  const names = { M5: '집', M6: '법·분쟁', M4: '돈' };
  assert.strictEqual(A.match('왜 방법이 없어', names).area, undefined);
  assert.strictEqual(A.match('왜 집중이 안 돼', names).area, undefined);
  assert.strictEqual(A.match('분쟁은 왜 커', names).area, 'M6');
  assert.strictEqual(A.match('왜 집이 제일 커?', names).area, 'M5');
  assert.strictEqual(A.match('돈은 왜 커', names).area, 'M4');
});

test('accuracy with no range on the result says what stage it is, without printing NaN', () => {
  const c = ctx({ r: result({ idxLo: undefined, idxHi: null }) });
  const lines = A.answer('accuracy', c);
  assert.deepStrictEqual(lines, [c.W.stage1]);
});

test('with no biggest area the first question is still a sentence', () => {
  assert.strictEqual(A.wordsFor('ko').q.why(''), '왜 이런 숫자가 나왔어요?');
  assert.strictEqual(A.wordsFor('en').q.why(''), 'Why is my number what it is?');
  assert.strictEqual(A.match('왜 이런 숫자가 나왔어요?').id, 'why');
});

test('nothing to change: the text does not name answers a U.S. visitor is never asked for', () => {
  assert.ok(!/deposit cover|working hours|보증금|일하는 시간/.test(A.wordsFor('en').noChange + A.wordsFor('ko').noChange));
});

test('Korean particles follow the word', () => {
  const k = A.wordsFor('ko');
  assert.match(k.q.why('교통'), /교통이 /);
  assert.match(k.q.why('건강'), /건강이 /);
  assert.match(k.q.why('사고'), /사고가 /);
});

/* ---- the same frame as the "What would change your number" cards */
test('a what-if is worded as what the model sees, never as money saved', () => {
  const e = A.wordsFor('en'), k = A.wordsFor('ko');
  assert.strictEqual(e.ifLine('Having auto insurance:', '$1,395', 126, 95), 'Having auto insurance: in our model, index 126 → 95 (about $1,395 lower expected loss per year).');
  assert.strictEqual(k.ifLine('자동차보험에 들면', '₩10', 126, 95), '자동차보험에 들면 모델에서는 지수 126 → 95 (예상 손실이 한 해 약 ₩10 낮아요).');
  assert.ok(!/less a year|줄어요/.test(e.ifLine('a', 'b', 1, 2) + k.ifLine('a', 'b', 1, 2)));
  assert.match(e.notPromise, /not financial or medical advice/); assert.match(k.notPromise, /금융·의료 조언도 아니에요/);
  assert.match(e.lossOnly, /only what investments could lose, not what they could earn/); assert.match(k.lossOnly, /잃을 수 있는 금액만/);
  assert.ok(!/private/i.test(e.ifs.usCoverage) && !/민간/.test(k.ifs.usCoverage));
});
test('the loss-only sentence appears only when an investment what-if is listed', () => {
  const usRun = (s1, s2) => { const el = 5000 + (s2 && +s2.carCover === 1 ? 400 : 0); return { el, idx: el / 50 }; };
  const c = ctx({ s1: { country: 'US', assets: { dep: 1 } }, s2: { carCover: 1 }, run: usRun });
  const lines = A.answer('change', c);
  assert.strictEqual(lines.length, 2); assert.ok(!lines.includes(c.W.lossOnly)); assert.strictEqual(lines[1], c.W.notPromise);
});
test('U.S. health coverage: the smaller of the private and public drops, as on the cards', () => {
  const us = { country: 'US', assets: { dep: 1 } };
  const extra = { 0: 0, 1: 100, 2: 250 };
  const usRun = (s1, s2) => { const el = 5000 + (s2 ? extra[+s2.coverage] || 0 : 0); return { el, idx: el / 50 }; };
  assert.deepStrictEqual(A.whatIfs(us, { coverage: 2 }, usRun).map(w => [w.id, w.saving]), [['usCoverage', 150]]);
  const flat = (s1, s2) => { const el = 5000 + (s2 && +s2.coverage === 0 ? 0 : 250); return { el, idx: el / 50 }; };
  assert.deepStrictEqual(A.whatIfs(us, { coverage: 2 }, flat).map(w => [w.id, w.saving]), [['usCoverage', 250]], 'public gives no drop, so private is the only one');
});
test('U.S. health coverage is not offered at 65 or over, where the answer means something else', () => {
  const usRun = (s1, s2) => { const el = 5000 + (s2 && +s2.coverage === 2 ? 250 : 0); return { el, idx: el / 50 }; };
  assert.deepStrictEqual(A.whatIfs({ country: 'US', age: 65, assets: { dep: 1 } }, { coverage: 2 }, usRun), []);
  assert.strictEqual(A.whatIfs({ country: 'US', age: 64, assets: { dep: 1 } }, { coverage: 2 }, usRun).length, 1);
});
