/* ROR Labs — "물어보기" (Ask): a fixed set of questions about the visitor's own index, answered on this device.
   Every number in an answer comes from the engine: the result on the page, the engine's own record of steps, or the
   engine run again with one answer changed. There is no language model, and neither the question nor the answer
   leaves the device. A typed sentence is matched to one of the questions by its words; what matches nothing gets the
   list of questions, not a guess. */
(function (root) {
  'use strict';
  var AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
  var QUESTIONS = ['why', 'where', 'change', 'best', 'future', 'accuracy', 'how', 'rank', 'data'];
  /* a step that moved its area by less than this is not worth giving as a reason */
  var MIN_PCT = 2, DRIVER_COUNT = 2, WHATIF_COUNT = 2, TOP_COUNT = 3, FUTURE_YEARS = 10;
  /* a saving smaller than this share of the yearly cost is rounding, not a finding */
  var MIN_SAVING_SHARE = 0.001;
  /* U.S. second-stage choices, as the U.S. engine reads them */
  var US_COVER_PRIVATE = 0, US_COVER_PUBLIC = 1, US_COVER_NONE = 2, US_CAR_INSURED = 0, US_CAR_NONE = 1;
  /* from 65 the coverage question is about Medicare, so the under-65 what-if does not apply (the cards use the same age) */
  var US_COVER_MAX_AGE = 64;
  /* what-ifs about investments: the model counts what they could lose, never what they could earn, and the answer says so */
  var INVESTMENT_IFS = ['risky', 'stock'];

  function positive(v) { return typeof v === 'number' && isFinite(v) && v > 0; }
  function num(v) { return typeof v === 'number' && isFinite(v) ? v : 0; }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function finite(v) { return typeof v === 'number' && isFinite(v); }
  /* a choice that was actually made: '' and null are "not answered", not choice 0 */
  function chose(v, choice) { return v !== '' && v != null && typeof v !== 'boolean' && +v === choice; }

  function cost(r, k) { return num(r && r.el) * num(r && r.shares && r.shares[k]); }
  function ranked(r) {
    var mi = (r && r.mi) || {};
    return AREAS.filter(function (k) { return positive(mi[k]); }).sort(function (a, b) { return mi[b] - mi[a]; });
  }
  /* a step worth +v points multiplies its area's expected loss by 2^(-v/100): the same rule the risk detail uses */
  function lossPct(v) { return Math.round((Math.pow(2, -v / 100) - 1) * 100); }
  /* the steps that raised ('up') or lowered ('down') an area most, from the engine's record of how it got there */
  /* the rule changes are counted in the first stage and again in the second, under one name: one reason, their sum. They
     alone can pass 0 points, where the index stops, so it is what they did to the index (as in ror-risk.js) */
  function oneLaw(steps) {
    var law = 0, rest = 0, based = false, out = [];
    steps.forEach(function (s) {
      if (s && (s.f === 'law' || s.f === 'law2')) { law += num(s.v); return; }
      if (s) { rest += num(s.v); based = based || s.f === 'base'; }
      out.push(s);
    });
    if (!law) return out;
    return out.concat({ f: 'law', v: based ? onScale(rest + law) - onScale(rest) : law });
  }
  function onScale(p) { return Math.max(0, Math.min(1000, p)); }
  function drivers(r, k, direction, count) {
    var steps = oneLaw(((r && r.trace && r.trace[k]) || []).concat((r && r.trace2 && r.trace2[k]) || []));
    return steps.filter(function (s) { return s && s.f !== 'base' && typeof s.v === 'number' && isFinite(s.v); })
      .map(function (s) { return { f: s.f, x: s.x, v: s.v, pct: lossPct(s.v) }; })
      .filter(function (s) { return direction === 'up' ? s.pct >= MIN_PCT : s.pct <= -MIN_PCT; })
      .sort(function (a, b) { return Math.abs(b.pct) - Math.abs(a.pct); })
      .slice(0, count);
  }

  /* One answer changed at a time, and only answers a person can actually change. Each returns the changed answers,
     or null when it does not apply. Age, sex, place, income and occupation are deliberately not here. */
  var WHAT_IFS = [
    ['risky', function (s1, s2) {
      var a = s1.assets || {}, moved = num(+a.deriv) + num(+a.coin), linked = s2 ? num(+s2.derivCoin) : 0;
      if (!(moved > 0) && !(linked > 0)) return null;
      if (moved > 0) { s1.assets.dep = num(+a.dep) + moved; s1.assets.deriv = 0; s1.assets.coin = 0; }
      if (linked > 0) { s2.deposits = num(+s2.deposits) + linked; s2.derivCoin = 0; }
      return [s1, s2];
    }],
    ['stock', function (s1, s2) {
      var a = s1.assets || {}, half = num(+a.stock) / 2, linked = s2 ? num(+s2.invest) / 2 : 0;
      if (!(half > 0) && !(linked > 0)) return null;
      if (half > 0) { s1.assets.dep = num(+a.dep) + half; s1.assets.stock = half; }
      if (linked > 0) { s2.deposits = num(+s2.deposits) + linked; s2.invest = linked; }
      return [s1, s2];
    }],
    ['deposit', function (s1, s2) {
      if (s1.country === 'US' || !(+s1.housing === 1 || +s1.housing === 2) || +s1.deposit === 0) return null;
      s1.deposit = 0; return [s1, s2];
    }],
    ['hours', function (s1, s2) {
      if (s1.country === 'US' || !(+s1.hours > 0)) return null;
      s1.hours = +s1.hours - 1; return [s1, s2];
    }],
    ['healthIns', function (s1, s2) { if (s1.country === 'US' || !s2 || s2.healthIns) return null; s2.healthIns = true; return [s1, s2]; }],
    ['carIns', function (s1, s2) { if (s1.country === 'US' || !s2 || s2.carIns) return null; s2.carIns = true; return [s1, s2]; }],
    ['usCoverage', function (s1, s2) { return usCover(s1, s2, US_COVER_PRIVATE); }],
    ['usCoverage', function (s1, s2) { return usCover(s1, s2, US_COVER_PUBLIC); }],
    ['usCarIns', function (s1, s2) { if (s1.country !== 'US' || !s2 || !chose(s2.carCover, US_CAR_NONE)) return null; s2.carCover = US_CAR_INSURED; return [s1, s2]; }]
  ];
  function usCover(s1, s2, kind) { if (s1.country !== 'US' || +s1.age > US_COVER_MAX_AGE || !s2 || !chose(s2.coverage, US_COVER_NONE)) return null; s2.coverage = kind; return [s1, s2]; }
  /* two what-ifs may share an id (private or public health coverage): the smaller drop is the one shown, as on the cards */
  function smallestPerId(list) {
    var byId = {};
    list.forEach(function (w) { if (!byId[w.id] || w.saving < byId[w.id].saving) byId[w.id] = w; });
    return Object.keys(byId).map(function (id) { return byId[id]; });
  }
  /* run(s1, s2) is the engine. Gives [{ id, saving, base, from, idx }], biggest saving first; only changes that lower
     both the cost and the index by more than rounding. */
  function whatIfs(s1, s2, run) {
    var out = [], base;
    if (!s1 || typeof run !== 'function') return out;
    try { base = run(s1, s2 || null); } catch (e) { return out; }
    if (!base || !positive(base.el)) return out;
    WHAT_IFS.forEach(function (w) {
      var changed, alt;
      try { changed = w[1](copy(s1), s2 ? copy(s2) : null); alt = changed && run(changed[0], changed[1]); } catch (e) { return; }
      if (!alt || !finite(alt.el)) return;
      var saving = base.el - alt.el;
      if (!(saving >= base.el * MIN_SAVING_SHARE)) return;
      if (finite(base.idx) && finite(alt.idx) && !(alt.idx < base.idx)) return;
      out.push({ id: w[0], saving: saving, base: base.el, from: base.idx, idx: alt.idx });
    });
    return smallestPerId(out).sort(function (a, b) { return b.saving - a.saving; });
  }

  /* ---------------- which question a sentence means. Order matters: the narrower meanings are tried first. */
  var RULES = [
    ['how', /(계산|수식|comput|calculat|formula|worked out)/],
    ['future', /(미래|\d+ ?년 ?(뒤|후)|나중|\bfuture\b|\byears\b|\bdecade)/],
    ['accuracy', /(정확|오차|범위|믿|accura|\brange\b|reliab|\bsure\b|\btrust)/],
    ['rank', /(순위|몇 ?위|등수|\brank)/],
    ['data', /(정보|데이터|서버|저장|개인|\bdata\b|privacy|\bserver|\bstored\b)/],
    ['change', /(바꾸|바꿔|줄이|낮추|줄어|\breduce|\blower\b|\bcut\b|\bchange\b|what if|\bimprove)/],
    ['best', /(잘하|가장 작|가장 좋|\bbest\b|\bsafest\b|\blowest\b)/],
    ['where', /(어디|많이 나가|\bwhere\b|most of)/],
    ['why', /(왜|이유|\bwhy\b|\bworst\b|\breason)/]
  ];
  /* what may stand either side of a one-letter area word for it to be that word */
  var ONE_LETTER_BEFORE = /[\s"'(]/, ONE_LETTER_AFTER = /[\s?.!,"')이가은는도만에의]/;
  /* a one-letter area word (집, 돈, 법) counts only as a word of its own, so 방법 and 집중 do not name an area */
  function named(t, w) {
    if (w.length > 1) return t.indexOf(w) > -1;
    var i = t.indexOf(w), before, after;
    for (; i > -1; i = t.indexOf(w, i + 1)) {
      before = i === 0 ? ' ' : t.charAt(i - 1); after = i + 1 >= t.length ? ' ' : t.charAt(i + 1);
      if (ONE_LETTER_BEFORE.test(before) && ONE_LETTER_AFTER.test(after)) return true;
    }
    return false;
  }
  /* names: { M1: '건강', … } as the page writes them. A "why" that names an area is about that area. */
  function match(text, names) {
    var t = typeof text === 'string' ? text.toLowerCase() : '', i, id = null;
    if (!t.trim()) return null;
    for (i = 0; i < RULES.length; i++) if (RULES[i][1].test(t)) { id = RULES[i][0]; break; }
    if (!id) return null;
    var out = { id: id };
    if (id === 'why' && names) AREAS.some(function (k) {
      var hit = String(names[k] || '').toLowerCase().split(/[·&,\s]+/).some(function (w) { return w && w !== 'and' && named(t, w); });
      if (hit) out.area = k;
      return hit;
    });
    return out;
  }

  /* ---------------- wording */
  function batchim(word) { var c = String(word).charCodeAt(String(word).length - 1); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; }
  function josa(word, withFinal, without) { return word + (batchim(word) ? withFinal : without); }
  var WORDS = {
    ko: {
      title: '물어보기', tag: '내 기기 안에서만 답해요', hello: '내 지수에 대해 물어보세요. 정해진 질문에 계산기 숫자로 답해요.',
      placeholder: '예: 왜 건강이 커요?', send: '보내기',
      q: {
        why: function (a) { return a ? '왜 ' + josa(a, '이', '가') + ' 제일 커요?' : '왜 이런 숫자가 나왔어요?'; },
        where: function () { return '돈이 어디로 제일 많이 나가요?'; },
        change: function () { return '무엇을 바꾸면 가장 많이 줄어요?'; },
        best: function () { return '내가 제일 잘하고 있는 분야는?'; },
        future: function () { return '10년 뒤에는 어떻게 돼요?'; },
        accuracy: function () { return '이 숫자는 얼마나 정확해요?'; },
        how: function () { return '지수는 어떻게 계산해요?'; },
        rank: function () { return '1만 명 중 몇 위예요?'; },
        data: function () { return '내 정보는 어디에 있어요?'; }
      },
      whyTop: function (a, m, p) { return '가장 큰 분야는 ' + josa(a, '이에요', '예요') + '. 1년에 약 ' + m + ' 나가는 것으로 계산돼요. 전체의 ' + p + '%예요.'; },
      whyArea: function (a, m, p) { return josa(a, '은', '는') + ' 1년에 약 ' + m + ' 나가는 것으로 계산돼요. 전체의 ' + p + '%예요.'; },
      raised: function (label, p) { return label + ': 이 분야 손해를 약 ' + p + '% 올렸어요.'; },
      lowered: function (label, p) { return label + ': 이 분야 손해를 약 ' + p + '% 낮췄어요.'; },
      noDrivers: '내 답 가운데 이 분야를 눈에 띄게 올린 것은 없어요. 누구에게나 비중이 큰 분야예요.',
      noLowered: '내 답 가운데 이 분야를 눈에 띄게 낮춘 것은 없어요.',
      where: function (total, list) { return '1년 예상 손해 ' + total + ' 가운데 ' + list + ' 순으로 커요.'; },
      whereShare: function (p) { return '이 분야들이 전체의 ' + p + '%예요.'; },
      ifs: {
        risky: '선물·옵션·코인을 예금으로 옮기면', stock: '주식의 절반을 예금으로 옮기면', deposit: '보증금에 보증보험을 들면',
        hours: '일하는 시간이 한 단계 줄면', healthIns: '실손·건강보험에 들면', carIns: '자동차·운전자보험에 들면',
        usCoverage: '건강보험에 들면', usCarIns: '자동차보험에 들면'
      },
      ifLine: function (what, m, a, b) { return what + ' 모델에서는 지수 ' + a + ' → ' + b + ' (예상 손실이 한 해 약 ' + m + ' 낮아요).'; },
      notPromise: '답 하나를 바꿔서 다시 계산한 값이에요. 실제로 그만큼 줄어든다는 약속이 아니고, 금융·의료 조언도 아니에요.',
      lossOnly: '모델은 투자에서 잃을 수 있는 금액만 세고, 벌 수 있는 금액은 세지 않아요.',
      noChange: '지금 답에서는 하나를 바꿨을 때 숫자가 줄어드는 항목이 없어요. 투자나 보험처럼 바꿀 수 있는 답을 하나씩 바꿔서 계산해 봐요.',
      best: function (a, m) { return '가장 작은 분야는 ' + josa(a, '이에요', '예요') + '. 1년에 약 ' + m + ' 나가는 것으로 계산돼요.'; },
      future: function (year, idx, lo, hi, m, now) { return '지금처럼 지내면 ' + year + '년 지수는 약 ' + idx + ' (범위 ' + lo + '~' + hi + '), 1년 예상 손해는 약 ' + m + '이에요. 지금 지수는 ' + now + '이에요.'; },
      futureMore: '"미래의 나"에서 5년, 20년 뒤도 볼 수 있어요.',
      noFuture: '지금은 미래 계산을 할 수 없어요.',
      accuracy: function (idx, lo, hi) { return '지수 ' + idx + '의 오차 범위는 ' + lo + '~' + hi + '이에요. 통계와 계산표가 가진 오차를 합친 범위예요.'; },
      stage1: '질문 8개만으로 낸 값이라 통계 평균에 많이 기대요. 2단계 자료를 넣으면 내 사정이 더 반영돼요.',
      stage2: '2단계 자료까지 넣어서 낸 값이에요.',
      sample: '예시 인물의 숫자예요. 질문 8개에 답하면 내 숫자로 답해요.',
      noResult: '아직 계산된 지수가 없어요.',
      fallback: '그 질문은 아직 답할 수 없어요. 아래 질문 가운데 골라 주세요.'
    },
    en: {
      title: 'Ask', tag: 'answered on this device only', hello: 'Ask about your index. A fixed set of questions, answered with the engine\'s own numbers.',
      placeholder: 'e.g. why is health so high?', send: 'Send',
      q: {
        why: function (a) { return a ? 'Why is ' + a + ' my biggest area?' : 'Why is my number what it is?'; },
        where: function () { return 'Where does most of the money go?'; },
        change: function () { return 'What could I change to lower it most?'; },
        best: function () { return 'What am I doing best?'; },
        future: function () { return 'What about 10 years from now?'; },
        accuracy: function () { return 'How accurate is this number?'; },
        how: function () { return 'How is the index worked out?'; },
        rank: function () { return 'Where do I rank?'; },
        data: function () { return 'Where is my data kept?'; }
      },
      whyTop: function (a, m, p) { return 'Your biggest area is ' + a + ': about ' + m + ' a year by this calculation, ' + p + '% of the total.'; },
      whyArea: function (a, m, p) { return a + ' comes to about ' + m + ' a year by this calculation, ' + p + '% of the total.'; },
      raised: function (label, p) { return label + ': raised this area\'s loss by about ' + p + '%.'; },
      lowered: function (label, p) { return label + ': lowered this area\'s loss by about ' + p + '%.'; },
      noDrivers: 'None of your answers raised this area much. It is a large area for everyone.',
      noLowered: 'None of your answers lowered this area much.',
      where: function (total, list) { return 'Of ' + total + ' a year, the largest are ' + list + '.'; },
      whereShare: function (p) { return 'Together they are ' + p + '% of the total.'; },
      ifs: {
        risky: 'Moving futures, options and crypto into savings:', stock: 'Moving half of your stocks into savings:', deposit: 'Insuring your rental deposit:',
        hours: 'Working one band fewer hours:', healthIns: 'Taking out health cover:', carIns: 'Taking out car cover:',
        usCoverage: 'Having health coverage:', usCarIns: 'Having auto insurance:'
      },
      ifLine: function (what, m, a, b) { return what + ' in our model, index ' + a + ' → ' + b + ' (about ' + m + ' lower expected loss per year).'; },
      notPromise: 'This is the calculation run again with one answer changed. It is not a promise of what will happen, and it is not financial or medical advice.',
      lossOnly: 'The model counts only what investments could lose, not what they could earn.',
      noChange: 'None of your answers lowers the number when changed. This tries the answers you could change, such as investments and insurance, one at a time.',
      best: function (a, m) { return 'Your smallest area is ' + a + ': about ' + m + ' a year by this calculation.'; },
      future: function (year, idx, lo, hi, m, now) { return 'Carry on as you are and the index in ' + year + ' is about ' + idx + ' (range ' + lo + ' to ' + hi + '), about ' + m + ' a year. Today it is ' + now + '.'; },
      futureMore: 'The "Future me" section shows 5 and 20 years as well.',
      noFuture: 'The projection cannot be worked out right now.',
      accuracy: function (idx, lo, hi) { return 'The range around index ' + idx + ' is ' + lo + ' to ' + hi + '. It combines the error in the statistics and in the tables.'; },
      stage1: 'It rests on 8 questions, so it leans on averages. The second stage brings in more of your own situation.',
      stage2: 'It includes your second-stage data.',
      sample: 'These are a sample person\'s numbers. Answer 8 questions and the answers use your own.',
      noResult: 'There is no index worked out yet.',
      fallback: 'That one cannot be answered yet. Pick one of the questions below.'
    }
  };
  function wordsFor(lang) { return /^ko/i.test(String(lang || '')) ? WORDS.ko : WORDS.en; }

  /* ---------------- the answers. c: { W, r, s1, s2, run, mine, year, money(v), area(k), label(step), future(years),
     facts: { how(r), rank(r), data() }, about } → lines of plain text */
  function pctOf(r, k) { return Math.round(num(r.shares && r.shares[k]) * 100); }
  function reasons(c, k, direction, word, none) {
    var list = drivers(c.r, k, direction, DRIVER_COUNT);
    if (!list.length) return [none];
    return list.map(function (s) { var name; try { name = c.label(s); } catch (e) { name = s.f; } return word(name || s.f, Math.abs(s.pct)); });
  }
  var ANSWERS = {
    why: function (c) {
      var order = ranked(c.r), k = c.about && positive(c.r.mi[c.about]) ? c.about : order[0];
      if (!k) return [c.W.noResult];
      var head = (k === order[0] ? c.W.whyTop : c.W.whyArea)(c.area(k), c.money(cost(c.r, k)), pctOf(c.r, k));
      return [head].concat(reasons(c, k, 'up', c.W.raised, c.W.noDrivers));
    },
    where: function (c) {
      var top = ranked(c.r).slice(0, TOP_COUNT), share = 0;
      if (!top.length) return [c.W.noResult];
      top.forEach(function (k) { share += num(c.r.shares && c.r.shares[k]); });
      return [c.W.where(c.money(c.r.el), top.map(function (k) { return c.area(k) + ' ' + c.money(cost(c.r, k)); }).join(', ')), c.W.whereShare(Math.round(share * 100))];
    },
    change: function (c) {
      var list = whatIfs(c.s1, c.s2, c.run).slice(0, WHATIF_COUNT);
      if (!list.length) return [c.W.noChange];
      /* the page's own index and cost are the starting point; the rerun gives only the proportion that changes */
      var scale = positive(c.r.el) && positive(list[0].base) ? c.r.el / list[0].base : 1;
      return list.map(function (w) {
        var from = positive(c.r.idx) ? c.r.idx : w.from, to = positive(w.from) ? from * w.idx / w.from : w.idx;
        return c.W.ifLine(c.W.ifs[w.id], c.money(w.saving * scale), Math.round(from), Math.round(to));
      }).concat(list.some(function (w) { return INVESTMENT_IFS.indexOf(w.id) > -1; }) ? [c.W.lossOnly] : []).concat([c.W.notPromise]);
    },
    best: function (c) {
      var order = ranked(c.r), k = order[order.length - 1];
      if (!k) return [c.W.noResult];
      return [c.W.best(c.area(k), c.money(cost(c.r, k)))].concat(reasons(c, k, 'down', c.W.lowered, c.W.noLowered));
    },
    future: function (c) {
      var p = null; try { p = c.future(FUTURE_YEARS); } catch (e) { p = null; }
      if (!p || !positive(p.idx)) return [c.W.noFuture];
      return [c.W.future(c.year + FUTURE_YEARS, Math.round(p.idx), Math.round(p.lo), Math.round(p.hi), c.money(p.el), Math.round(c.r.idx)), c.W.futureMore];
    },
    accuracy: function (c) {
      if (!positive(c.r.idx)) return [c.W.noResult];
      var stage = c.r.stage === 2 ? c.W.stage2 : c.W.stage1;
      if (!positive(c.r.idxLo) || !positive(c.r.idxHi)) return [stage];
      return [c.W.accuracy(Math.round(c.r.idx), Math.round(c.r.idxLo), Math.round(c.r.idxHi)), stage];
    },
    how: function (c) { return [c.facts.how(c.r)]; },
    rank: function (c) { return [c.facts.rank(c.r)]; },
    data: function (c) { return [c.facts.data(c.r)]; }
  };
  function answer(id, c) {
    var lines;
    if (!Object.prototype.hasOwnProperty.call(ANSWERS, id) || !c || !c.r) return [c && c.W ? c.W.fallback : ''];
    try { lines = ANSWERS[id](c); } catch (e) { lines = [c.W.fallback]; }
    /* where the data is kept is the same for everyone; everything else speaks about someone's numbers */
    if (!c.mine && id !== 'data') lines = lines.concat([c.W.sample]);
    return lines;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { QUESTIONS: QUESTIONS, cost: cost, ranked: ranked, drivers: drivers, whatIfs: whatIfs, match: match, answer: answer, wordsFor: wordsFor };
    return;
  }

  /* ---------------- the page */
  /* the engine is on the page only while the page scripts load (the device core removes it afterwards), so it is
     taken now and kept */
  var R = root.RORLabs, I = R && R._, doc = root.document, E = root.ROREngine || (R && R.engine);
  if (!I || !doc || !E) return;
  var W = wordsFor(doc.documentElement.lang), state = I.state, T = I.T || {};
  var at = function (id) { return doc.getElementById(id); };
  function make(tag, cls, words) { var e = doc.createElement(tag); if (cls) e.className = cls; if (words != null) e.textContent = words; return e; }
  function areaName(k) { return (T.mods && T.mods[k]) || k; }

  /* whose numbers: this visitor's when the page holds a result for them, the sample person's otherwise (as cur() does) */
  function context() {
    var mine = !!(state.s1 && (state.r2 || state.r1));
    return { W: W, r: I.cur(), mine: mine, year: new Date().getFullYear(),
      s1: mine ? state.s1 : I.exampleAnswers(), s2: mine && state.r2 ? state.s2 : null,
      run: function (s1, s2) { return s2 ? E.stage2(s1, s2) : E.stage1(s1); },
      money: function (v) { return T.curr ? T.curr(v) : String(Math.round(v)); },
      area: areaName,
      label: function (s) { return R.stepLabel ? R.stepLabel(s) : s.f; },
      future: function (years) { return root.RORFuture && root.RORFuture.at ? root.RORFuture.at(years) : null; },
      facts: T.askFacts || { how: function () { return W.fallback; }, rank: function () { return W.fallback; }, data: function () { return W.fallback; } } };
  }
  function topName(c) { var k = ranked(c.r)[0]; return k ? areaName(k) : ''; }

  /* the tile on the front page: the first question and the start of its answer, in the visitor's own numbers */
  function tile() {
    var q = at('askTileQ'), a = at('askTileA');
    if (!q || !a) return;
    var c = context(), lines = answer('why', c);
    q.textContent = '"' + W.q.why(topName(c)) + '"';
    a.textContent = lines.slice(0, 1).concat(c.mine ? [] : [W.sample]).join(' ');
  }

  function open() {
    I.open(function (m) {
      var body = make('div', 'ob-body'), head = make('div', 'ob-eb', W.title + ' · ' + W.tag);
      var chat = make('div', 'ob-chat'), chips = make('div', 'ob-chips'), row = make('div', 'ob-in');
      var input = doc.createElement('input'), go = make('button', 'ob-b nv', W.send);
      chat.setAttribute('aria-live', 'polite');
      chat.appendChild(make('div', 'ob-a', W.hello));
      function say(question, id, about) {
        var c = context(), bubble = make('div', 'ob-a');
        c.about = about;
        chat.appendChild(make('div', 'ob-u', question));
        (id ? answer(id, c) : [W.fallback]).forEach(function (l) { bubble.appendChild(make('div', '', l)); });
        chat.appendChild(bubble);
        chat.scrollTop = chat.scrollHeight;
      }
      function send() {
        var text = String(input.value || '').trim().slice(0, 200), hit;
        if (!text) return;
        input.value = '';
        hit = match(text, T.mods);
        say(text, hit && hit.id, hit && hit.area);
      }
      QUESTIONS.forEach(function (id) {
        var b = make('button', 'ob-chip', W.q[id](topName(context())));
        b.type = 'button';
        b.addEventListener('click', function () { say(b.textContent, id); });
        chips.appendChild(b);
      });
      input.placeholder = W.placeholder; input.maxLength = 200; input.setAttribute('aria-label', W.title);
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter') send(); });
      go.type = 'button'; go.addEventListener('click', send);
      row.appendChild(input); row.appendChild(go);
      body.appendChild(head); body.appendChild(chat); body.appendChild(chips); body.appendChild(row);
      m.appendChild(body);
    });
  }

  doc.addEventListener('ror:score', tile);
  root.RORAsk = { open: open, tile: tile };
  tile();
})(typeof window !== 'undefined' ? window : globalThis);
