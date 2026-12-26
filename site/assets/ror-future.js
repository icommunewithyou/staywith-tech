/* ROR Labs — "미래의 나" (Future me): where the index is headed in 5, 10, 15 and 20 years.
   Two things are mixed, area by area:
     · statistics: the same answers, N years older, run through the engine on this device. The engine's age tables
       are steps, so each age is read as the average of the eleven ages around it: a step becomes a slope;
     · other people: the middle figure of each ten-year age group, sent by the server only for groups of 50 or more.
   The request for those figures names the country and nothing else. Nothing about this visitor leaves the device. */
(function (root) {
  'use strict';
  var AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
  /* how far other people's figures may count: differences between age groups today are partly differences between
     generations, not what one person goes through, so they never count for more than half */
  var W_MAX = 0.5, K = 200;
  var PEER_RATIO_MIN = 0.5, PEER_RATIO_MAX = 2;
  /* the range grows with the distance looked ahead. This is an assumption of the model, not a statistic. */
  var DRIFT_POINTS_PER_YEAR = 2;
  /* driving 20% less: 24 points on transport, the rule the sample on this page has always used */
  var LEVER_AREA = 'M3', LEVER_POINTS = 24;
  var MOVER_MIN = 0.02, MOVER_COUNT = 2;
  /* the server gives no group under 50; a smaller one that arrives anyway is not used */
  var MIN_GROUP = 50;
  /* the engine's tables change at age-group edges. Read through a window as wide as one age group, an edge is
     spread over the ten years around it and the projection no longer jumps on one birthday. */
  var SMOOTH_HALF_YEARS = 5;
  var BANDS = [['15-24', 20], ['25-34', 30], ['35-44', 40], ['45-54', 50], ['55-64', 60], ['65-74', 70], ['75-84', 80], ['85+', 90]];

  function positive(v) { return typeof v === 'number' && isFinite(v) && v > 0; }
  function clip(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function total(mi) { var s = 0; AREAS.forEach(function (k) { if (positive(mi[k])) s += mi[k]; }); return s; }

  function weight(n) { return positive(n) ? Math.min(W_MAX, n / (n + K)) : 0; }

  /* the figures of the age groups around an age, joined by a straight line between the groups' middle ages.
     A group the server left out (under 50 people) is not replaced by a neighbour: there are simply no figures. */
  function peerAt(bands, age) {
    if (!bands || typeof age !== 'number' || !isFinite(age)) return null;
    var get = function (i) { var b = bands[BANDS[i][0]]; return b && positive(b.n) && b.n >= MIN_GROUP && b.mi && typeof b.mi === 'object' ? b : null; };
    var last = BANDS.length - 1, i;
    if (age <= BANDS[0][1]) return get(0);
    if (age >= BANDS[last][1]) return get(last);
    for (i = 0; i < last; i++) if (age < BANDS[i + 1][1]) break;
    var a = get(i);
    if (age === BANDS[i][1]) return a;
    var b = get(i + 1);
    if (!a || !b) return null;
    var t = (age - BANDS[i][1]) / (BANDS[i + 1][1] - BANDS[i][1]), mi = {};
    AREAS.forEach(function (k) { if (positive(a.mi[k]) && positive(b.mi[k])) mi[k] = a.mi[k] + (b.mi[k] - a.mi[k]) * t; });
    return { n: Math.min(a.n, b.n), mi: mi };
  }

  /* the engine's areas at an age, averaged over the ages five years either side. runAt(age) gives the engine's
     result or null; ages it cannot do are left out. Null when it can do none of them. */
  function smoothed(runAt, age) {
    var sum = {}, count = {}, mi = {}, any = false, a, r;
    for (a = age - SMOOTH_HALF_YEARS; a <= age + SMOOTH_HALF_YEARS; a++) {
      try { r = runAt(a); } catch (e) { r = null; }
      if (!r || !r.mi) continue;
      AREAS.forEach(function (k) { if (positive(r.mi[k])) { sum[k] = (sum[k] || 0) + r.mi[k]; count[k] = (count[k] || 0) + 1; any = true; } });
    }
    if (!any) return null;
    AREAS.forEach(function (k) { if (count[k]) mi[k] = sum[k] / count[k]; });
    return { mi: mi };
  }

  /* now: today's result. then0 / thenN: the engine's areas for the same answers at today's age and N years older (see smoothed).
     peers: { from, to } from peerAt for those two ages, or null. */
  function project(now, then0, thenN, peers, years) {
    var nowMi = now.mi || {}, a = (then0 && then0.mi) || {}, b = (thenN && thenN.mi) || {};
    var n = peers && peers.from && peers.to ? Math.min(peers.from.n, peers.to.n) : 0, w = weight(n), mi = {};
    AREAS.forEach(function (k) {
      var mine = positive(nowMi[k]) ? nowMi[k] : 0;
      var stat = positive(a[k]) && positive(b[k]) ? b[k] / a[k] : 1;
      var seen = w && positive(peers.from.mi[k]) && positive(peers.to.mi[k]);
      var ratio = seen ? Math.pow(stat, 1 - w) * Math.pow(clip(peers.to.mi[k] / peers.from.mi[k], PEER_RATIO_MIN, PEER_RATIO_MAX), w) : stat;
      mi[k] = mine * ratio;
    });
    /* today is today's result as it stands: nothing is recomputed, so not even rounding can move it */
    if (!years) return { years: 0, idx: now.idx, lo: now.idxLo, hi: now.idxHi, el: now.el, mi: mi, w: w, n: n };
    var before = total(nowMi), idx = before ? now.idx * total(mi) / before : now.idx;
    var out = { years: years, idx: idx, mi: mi, w: w, n: n, el: positive(now.idx) ? now.el * idx / now.idx : now.el };
    var today = positive(now.band) ? now.band : (positive(now.idx) && positive(now.idxHi) ? 100 * Math.log(now.idxHi / now.idx) / Math.LN2 : 0);
    var drift = DRIFT_POINTS_PER_YEAR * years, points = Math.sqrt(today * today + drift * drift);
    out.lo = idx * Math.pow(2, -points / 100); out.hi = idx * Math.pow(2, points / 100);
    return out;
  }

  /* the same projection with less driving: a new object, the first one is left as it was */
  function withLever(p) {
    var mi = {}, before = total(p.mi);
    AREAS.forEach(function (k) { mi[k] = k === LEVER_AREA ? p.mi[k] * Math.pow(2, -LEVER_POINTS / 100) : p.mi[k]; });
    var share = before ? total(mi) / before : 1;
    return { years: p.years, idx: p.idx * share, lo: p.lo * share, hi: p.hi * share, el: p.el * share, mi: mi, w: p.w, n: p.n };
  }

  /* the areas that moved most between today and then, biggest first; moves under 2% are not worth naming */
  function movers(now, future) {
    var list = [];
    AREAS.forEach(function (k) {
      if (!positive(now.mi[k]) || !positive(future.mi[k])) return;
      var ratio = future.mi[k] / now.mi[k];
      if (Math.abs(Math.log(ratio)) >= Math.log(1 + MOVER_MIN)) list.push({ k: k, ratio: ratio });
    });
    list.sort(function (x, y) { return Math.abs(Math.log(y.ratio)) - Math.abs(Math.log(x.ratio)); });
    return list.slice(0, MOVER_COUNT);
  }

  /* ---------------- wording and formats */
  var WORDS = {
    ko: {
      areas: { M1: '건강', M2: '사고', M3: '교통', M4: '돈', M5: '집', M6: '범죄·보안', M7: '재해·환경', M8: '마음·관계', M9: '법·제도' },
      range: function (lo, hi) { return lo + ' ~ ' + hi; },
      today: '오늘 지수예요.',
      moved: function (area, pct, up) { return area + ' 위험이 약 ' + pct + '% ' + (up ? '커져요.' : '줄어요.'); },
      flat: '나이가 들어도 크게 달라지는 분야가 없어요.',
      basis: function (years) { return '나이만 ' + years + '살 더해서 계산했어요. 소득, 일, 사는 곳은 지금과 같다고 봤어요.'; },
      peers: function (n, pct) { return '같은 연령대 ' + n + '명 이상의 자료를 ' + pct + '% 반영했어요.'; },
      fewPeers: '같은 연령대 자료가 아직 50명이 안 돼서 국가 통계만 썼어요.',
      assumed: '멀리 볼수록 범위가 넓어지는 정도는 통계가 아니라 가정이에요.',
      lever: '운전을 20% 줄이면 교통 위험이 그만큼 줄어요.',
      sample: '예시 인물의 숫자예요. 질문 8개에 답하면 내 숫자로 바뀌어요.',
      locked: '예시 인물의 숫자예요. 잠금을 풀면 내 숫자로 바뀌어요.',
      tile: function (year, lo, hi) { return '지금처럼 지내면 ' + year + '년에 지수 ' + lo + '~' + hi + '.'; }
    },
    en: {
      areas: { M1: 'Health', M2: 'Accident', M3: 'Transport', M4: 'Money', M5: 'Home', M6: 'Crime and security', M7: 'Disaster and environment', M8: 'Mind and relationships', M9: 'Law and rights' },
      range: function (lo, hi) { return lo + '-' + hi; },
      today: 'That is today\'s index.',
      moved: function (area, pct, up) { return area + ' risk goes ' + (up ? 'up' : 'down') + ' about ' + pct + '%.'; },
      flat: 'No area changes much with age.',
      basis: function (years) { return 'Worked out by adding ' + years + ' years to your age. Income, work and where you live are kept as they are today.'; },
      peers: function (n, pct) { return 'Figures from ' + n + ' or more people in the same age groups count for ' + pct + '%.'; },
      fewPeers: 'Fewer than 50 people in your age groups have shared figures so far, so only national statistics are used.',
      assumed: 'How fast the range widens is an assumption, not a statistic.',
      lever: 'Drive 20% less and transport risk falls by that much.',
      sample: 'These are a sample person\'s numbers. Answer 8 questions to see your own.',
      locked: 'These are a sample person\'s numbers. Unlock to see your own.',
      tile: function (year, lo, hi) { return 'Keep going as you are and ' + year + ' looks like index ' + lo + ' to ' + hi + '.'; }
    }
  };
  function wordsFor(lang) { return /^ko/i.test(String(lang || '')) ? WORDS.ko : WORDS.en; }
  /* the amount in the money of the answers: won to the nearest 10,000, dollars to the nearest 10 */
  function money(amount, country) {
    return country === 'KR' ? '₩' + (Math.round(amount / 1e4) * 1e4).toLocaleString('ko-KR') : '$' + (Math.round(amount / 10) * 10).toLocaleString('en-US');
  }
  /* the only thing asked of the server, and the only thing it is told: a country code */
  function agesPath(country) { return typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? '/cohort/ages?country=' + country : null; }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { project: project, smoothed: smoothed, withLever: withLever, movers: movers, peerAt: peerAt, weight: weight, MIN_GROUP: MIN_GROUP, wordsFor: wordsFor, money: money, agesPath: agesPath };
    return;
  }

  /* ---------------- the page */
  var I = root.RORLabs && root.RORLabs._, E = root.ROREngine, doc = root.document;
  if (!I || !E || !doc || !doc.getElementById('future')) return;
  var T = wordsFor(doc.documentElement.lang), state = I.state;
  var TILE_YEARS = 10, DEFAULT_AGE = 40;
  /* after a failed request for other people's figures, how long before it is tried again */
  var RETRY_MS = 60 * 1000;
  var at = function (id) { return doc.getElementById(id); };
  var slider = at('yrs'), lever = at('leverToggle'), why = at('fWhy'), sample = at('fSample'), tile = at('futTile');
  if (!slider || !lever || !why) return;
  var bands = null, asked = null, retryAt = 0, runs = {};

  /* whose answers: this visitor's when the page holds a result for them, the sample person's otherwise. The test is
     the same one cur() makes, so the answers always belong to the result they are compared with. */
  function answers() {
    if (state.s1 && (state.r2 || state.r1)) return { s1: state.s1, s2: state.r2 ? state.s2 : null, mine: true };
    return { s1: I.exampleAnswers(), s2: null, mine: false };
  }
  /* the engine's result for the same answers at another age; kept until the answers change */
  function run(who, age) {
    if (age in runs) return runs[age];
    var older = {}, k;
    for (k in who.s1) if (Object.prototype.hasOwnProperty.call(who.s1, k)) older[k] = who.s1[k];
    older.age = age;
    try { runs[age] = who.s2 ? E.stage2(older, who.s2) : E.stage1(older); } catch (e) { runs[age] = null; }
    return runs[age];
  }
  function ahead(who, years) {
    var now = I.cur(), age = +who.s1.age || DEFAULT_AGE, runAt = function (a) { return a > 0 ? run(who, a) : null; };
    var then0 = smoothed(runAt, age), thenN = smoothed(runAt, age + years);
    if (!now || !then0 || !thenN) return null;
    var from = peerAt(bands, age), to = peerAt(bands, age + years);
    return project(now, then0, thenN, from && to ? { from: from, to: to } : null, years);
  }
  function line(parent, words, cls) { var e = doc.createElement('div'); if (cls) e.className = cls; e.textContent = words; parent.appendChild(e); }
  function explain(who, now, p, years) {
    why.textContent = '';
    if (!years) line(why, T.today);
    else {
      var list = movers(now, p);
      if (!list.length) line(why, T.flat);
      list.forEach(function (m) { line(why, T.moved(T.areas[m.k], Math.round(Math.abs(m.ratio - 1) * 100), m.ratio > 1)); });
      line(why, T.basis(years), 'fut-note');
      line(why, p.w ? T.peers(p.n, Math.round(p.w * 100)) : T.fewPeers, 'fut-note');
      line(why, T.assumed, 'fut-note');
    }
    if (lever.checked) line(why, T.lever, 'fut-note');
    if (!who.mine) line(why, state.locked ? T.locked : T.sample, 'fut-note');
  }
  function draw() {
    var who = answers(), years = +slider.value, year = new Date().getFullYear();
    var p = ahead(who, years);
    if (!p) return;
    var shown = lever.checked ? withLever(p) : p, country = who.s1.country || 'KR';
    at('fYear').textContent = year + years;
    at('fScore').textContent = Math.round(shown.idx);
    at('fBand').textContent = T.range(Math.round(shown.lo), Math.round(shown.hi));
    at('fLoss').textContent = money(shown.el, country);
    if (sample) sample.hidden = who.mine;
    explain(who, I.cur(), p, years);
    var ten = tile && ahead(who, TILE_YEARS);
    if (ten) tile.textContent = T.tile(year + TILE_YEARS, Math.round(ten.lo), Math.round(ten.hi));
    ask(country);
  }
  /* other people's figures: asked once per country, drawn in when they arrive; without them, statistics alone.
     A request that fails is tried again on a later draw, a minute on at the earliest. */
  function ask(country) {
    var path = agesPath(country);
    if (!path || asked === country || Date.now() < retryAt) return;
    asked = country; bands = null;
    I.api(path, null, 'GET').then(function (r) {
      if (asked !== country || !r || !r.bands || typeof r.bands !== 'object') return;
      bands = r.bands; draw();
    }, function () { if (asked === country) { asked = null; retryAt = Date.now() + RETRY_MS; } });
  }
  slider.addEventListener('input', draw);
  lever.addEventListener('change', draw);
  /* new answers, a second stage, or the vault opening: forget the old runs and draw again */
  doc.addEventListener('ror:score', function () { runs = {}; draw(); });
  /* at(years): the projection itself, for ror-ask.js, so both say the same numbers */
  root.RORFuture = { draw: draw, at: function (years) { return ahead(answers(), years); } };
  draw();
})(typeof window !== 'undefined' ? window : globalThis);
