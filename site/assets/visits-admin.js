/* ROR Labs — the operator's page for visit counts (visits-admin.html). Reads /api/visits/admin with the operator key.
   One file for both sites: the words follow the page's language (ko on rorlabs.ai, en on staywith.tech). */
(function () {
  'use strict';
  var KO = (document.documentElement.lang || '').indexOf('ko') === 0;
  var T = KO ? {
    loc: 'ko-KR', loading: '불러오는 중…', answered: function (s) { return '서버가 ' + s + '(으)로 답했습니다.'; },
    why: { 403: '키가 맞지 않습니다.', 429: '너무 여러 번 시도했습니다. 한 시간 뒤에 다시 해 보세요.' },
    soFar: ' (진행 중)', day1: '1일', days: function (a, b) { return b >= 31 ? a + '일 이상' : a + '–' + b + '일'; },
    cards: ['이번 달 방문자', '이번 달 방문 횟수', '이번 달 한 사람이 온 날 (평균)', '이번 달 한 사람이 연 횟수 (평균)',
      '이번 달 하루 평균 방문자', '이번 달 추적 거부 방문', '지난달 방문자', '지난달 하루 평균 ÷ 달 방문자 (DAU/MAU)', '지난달 새로 온 사람 중 이번 달 다시 온 비율'],
    monthCols: ['달', '방문자', '새로 온 사람', '앱에서', '온 날 (합)', '1인당 날', '방문 횟수', '1인당 횟수', '추적 거부 방문', '하루 평균', 'DAU/MAU', '다음 달 다시 온 비율'],
    spreadCol: '달', dayCols: ['날', '방문자', '새로 온 사람', '앱에서', '방문 횟수', '추적 거부 방문'],
    how: function (r) {
      return '세는 방법: 브라우저가 자기 기기에 "마지막으로 센 날", "처음 온 달", "이번 달 온 날 수"만 기억합니다. 페이지를 열 때마다 "방문 1번"을 보내고, 그날 처음 열 때는 "새 날"과 이번 달 몇 번째 날인지도 함께 보냅니다. ' +
        '서버는 날과 달의 합계만 더하고, 누구인지 알 수 있는 값(ID, 쿠키, 주소)은 남기지 않습니다. ' +
        '추적 거부(GPC·DNT)를 켠 브라우저는 아무것도 기억하지 않고 "방문 1번"만 보내므로 "추적 거부 방문"에만 더하고, 방문자(사람 수)에는 넣지 않습니다. ' +
        '그래서 추정치입니다. 브라우저 기록을 지우거나, 사생활 보호 창이나 다른 기기·브라우저로 오면 다른 사람으로 셉니다. ' +
        '한 주소에서 하루 ' + n(r.capPerAddress) + '명, ' + n(r.visitCapPerAddress) + '번이 넘는 것은 세지 않습니다. 날짜는 ' + r.timezone + ' 기준입니다. ' +
        '"다음 달 다시 온 비율"은 그 달에 처음 온 사람 중 다음 달에 한 번이라도 다시 온 사람의 비율이고, 다음 달이 진행 중이면 지금까지의 값입니다. ' +
        '2026-12-07 첫날의 방문 횟수는 날짜 수로 채웠습니다(그날은 방문 횟수를 세기 전이었습니다).';
    },
    g: {
      source: '자료', visitorsSrc: '방문자', scores: '저장된 점수', all: '전체', unknown: '모름',
      period: '기간', periods: { month: '한 달', year: '한 해', range: '직접 고르기', all: '전체 기간' }, month: '달', year: '해', from: '시작 달', to: '끝 달',
      age: '나이', score: '점수', fromN: '부터', toN: '까지', oneEnd: '한 칸만 쓰면 그 숫자만 셉니다.',
      dims: { c: '나라', r: '지역', d: '시·군·구', a: '연령대', g: '점수대', t: '가장 큰 위험' }, types: '위험 유형별 단계로 좁히기', typeCol: '위험 유형', people: '사람', share: '비율',
      ages: { '15-24': '15~24세', '25-34': '25~34세', '35-44': '35~44세', '45-54': '45~54세', '55-64': '55~64세', '65-74': '65~74세', '75-84': '75~84세', '85+': '85세 이상', '10-19': '10대', '20-29': '20대', '30-39': '30대', '40-49': '40대', '50-59': '50대', '60-69': '60대', '70+': '70대 이상' },
      grades: { 'safe+': '매우 안전', safe: '안전', ok: '양호', watch: '주의', risk: '위험', 'risk+': '매우 위험' },
      mods: { M1: '건강', M2: '사고', M3: '교통', M4: '돈', M5: '집', M6: '범죄·보안', M7: '재해·환경', M8: '마음·관계', M9: '법·제도' },
      count: function (x, total) { return '조건에 맞는 사람 ' + x + '명 (전체 ' + total + '명 중)'; },
      stat: function (word, st) { return word + ': 가장 낮은 ' + st.min + ' · 가운데 ' + st.median + ' · 가장 높은 ' + st.max; },
      span: function (a, b) { return a === b ? a : a + ' ~ ' + b; },
      several: '여러 달을 고르면 달마다 센 사람 수를 더합니다. 여러 달에 온 분은 그 달마다 한 번씩 셉니다.',
      noAge: '저장된 점수에는 나이가 10년 단위(연령대)로만 있어, 나이로는 고를 수 없습니다.',
      bad: '조건을 확인해 주세요. 시작이 끝보다 늦거나 숫자가 아닌 값이 있습니다.',
      over: function (x) { return '한 달에 셀 수 있는 조합 수를 넘어 세지 못한 것: ' + x + '번'; },
      more: function (x) { return '그 밖의 ' + x + '곳'; }, noDistrict: '저장된 점수의 시·군·구는 따로 동의한 사람 것만 있습니다.',
      under: '가림', countSmall: function (total) { return '조건에 맞는 사람 5명 미만 (전체 ' + total + '명 중)'; },
      smallNote: '시·군·구에서는 1~4명인 칸을 숫자 대신 "가림"으로 보여 줍니다. 그 옆의 가장 작은 칸도 함께 가려서, 합계에서 나머지를 빼 가린 수를 알아낼 수 없게 합니다(그래서 "가림"인 칸에 5명 이상이 있을 수도 있어요). 고른 시·군·구가 5명 미만이면 나이·점수의 가장 낮은·가운데·가장 높은 값도 보여 주지 않습니다. 한 사람의 나이나 점수가 드러나지 않게 하려는 것입니다.',
      note: '방문자: 지수 기록을 서버에 보관하는 분의 브라우저가 그 달에 한 번 알린 구간입니다. 추적 거부 브라우저와 아직 점수가 없는 방문자는 들어가지 않습니다. ' +
        '저장된 점수: 서버에 점수를 저장한 분(다시 오지 않은 분 포함)이고, 기간은 점수를 마지막으로 저장한 때입니다. 점수는 위험 지수를 반올림한 값이고, 점수대와 유형별 단계는 50·75·100·150·300을 경계로 나눕니다. ' +
        '유형별 단계는 그 유형의 지수를 비중으로 나누어 총점과 같은 잣대로 본 값입니다. 서버에는 이 구간들의 조합별 사람 수만 있고, 영역 지수 값이나 누구인지는 없습니다.',
    },
  } : {
    loc: 'en-US', loading: 'Loading…', answered: function (s) { return 'The server answered ' + s + '.'; },
    why: { 403: 'That key is not right.', 429: 'Too many tries. Try again in an hour.' },
    soFar: ' (so far)', day1: '1 day', days: function (a, b) { return b >= 31 ? a + '+ days' : a + '–' + b + ' days'; },
    cards: ['Visitors this month', 'Visits this month', 'Days per visitor this month (average)', 'Visits per visitor this month (average)',
      'Average daily visitors this month', 'Do-not-track visits this month', 'Visitors last month', 'Last month: average day ÷ month (DAU/MAU)', 'Of last month’s newcomers, share back this month'],
    monthCols: ['Month', 'Visitors', 'New', 'In the app', 'Visit days', 'Days each', 'Visits', 'Visits each', 'Do-not-track visits', 'Average day', 'DAU/MAU', 'Back next month'],
    spreadCol: 'Month', dayCols: ['Day', 'Visitors', 'New', 'In the app', 'Visits', 'Do-not-track visits'],
    how: function (r) {
      return 'How this is counted: each browser keeps on its own device the last day it was counted, the month it first came and how many days it came this month. ' +
        'Every time a page opens it sends “one visit”; the first time each day it also says it is a new day and which day of the month this is for it. ' +
        'The server only adds to day and month totals and keeps nothing that says who (no ID, cookie or address). ' +
        'A browser that sends Global Privacy Control or Do Not Track keeps nothing and only sends “one visit”: it is added to do-not-track visits, never to visitors. ' +
        'So these are estimates: a cleared browser, a private window, or another device or browser counts as another person. ' +
        'More than ' + n(r.capPerAddress) + ' visitors or ' + n(r.visitCapPerAddress) + ' visits a day from one address are not counted. Days are in ' + r.timezone + ' time. ' +
        '“Back next month” is the share of a month’s newcomers who came back at least once the month after; while that month is running it is the figure so far. ' +
        'Visits on the first day, 2026-12-07, were filled in from visit days (visits were not counted yet that day).';
    },
    g: {
      source: 'Data', visitorsSrc: 'Visitors', scores: 'Saved scores', all: 'All', unknown: 'Unknown',
      period: 'Period', periods: { month: 'One month', year: 'One year', range: 'Pick months', all: 'All time' }, month: 'Month', year: 'Year', from: 'From', to: 'To',
      age: 'Age', score: 'Score', fromN: 'from', toN: 'to', oneEnd: 'Fill in one box to count that number only.',
      dims: { c: 'Country', r: 'State', d: 'County', a: 'Age band', g: 'Score band', t: 'Biggest risk' }, types: 'Narrow by risk type band', typeCol: 'Risk type', people: 'People', share: 'Share',
      ages: { '15-24': '15–24', '25-34': '25–34', '35-44': '35–44', '45-54': '45–54', '55-64': '55–64', '65-74': '65–74', '75-84': '75–84', '85+': '85+', '10-19': '10–19', '20-29': '20s', '30-39': '30s', '40-49': '40s', '50-59': '50s', '60-69': '60s', '70+': '70+' },
      grades: { 'safe+': 'Very safe', safe: 'Safe', ok: 'OK', watch: 'Watch', risk: 'At risk', 'risk+': 'High risk' },
      mods: { M1: 'Health', M2: 'Accidents', M3: 'Transport', M4: 'Money', M5: 'Home', M6: 'Crime', M7: 'Disaster', M8: 'Mind', M9: 'Legal' },
      count: function (x, total) { return (x === '1' ? '1 person matches' : x + ' people match') + ' (of ' + total + ')'; },
      stat: function (word, st) { return word + ': lowest ' + st.min + ' · middle ' + st.median + ' · highest ' + st.max; },
      span: function (a, b) { return a === b ? a : a + ' to ' + b; },
      several: 'Over several months, each month’s people are added together: someone who came in two of them counts twice.',
      noAge: 'Saved scores hold only the 10-year age band, so they cannot be picked by age.',
      bad: 'Please check the choices: a start is after its end, or a value is not a number.',
      over: function (x) { return 'Not counted because the month’s combinations were full: ' + x; },
      more: function (x) { return x + ' more'; }, noDistrict: 'Saved scores hold a county only for people who chose to add it.',
      under: 'hidden', countSmall: function (total) { return 'Under 5 people match (of ' + total + ')'; },
      smallNote: 'In a county, a cell of 1 to 4 people shows "hidden" instead of a number. The smallest cell beside it is hidden too, so that the hidden number cannot be found by taking the rest from the total (a "hidden" cell may therefore hold 5 or more). When the county picked has under 5 people, their lowest, middle and highest age and score are not shown either, so that no one person’s age or score can be read.',
      note: 'Visitors: the groups a browser said once that month, if its index is kept on our server. Browsers that ask not to be tracked, and visitors without a score, are not in it. ' +
        'Saved scores: everyone who saved a score on the server, including people who never came back; the period is when the score was last saved. The score is the risk index rounded; ' +
        'score bands and type bands split it at 50, 75, 100, 150 and 300, a type’s band reading that type’s index divided by its weight on the same scale as the total. ' +
        'The server keeps only how many people fell in each combination of these groups, never the area index values or who.',
    },
  };
  var msg = document.getElementById('msg');
  function el(tag, words) { var e = document.createElement(tag); if (words != null) e.textContent = words; return e; }
  function n(x) { return x == null ? '–' : Number(x).toLocaleString(T.loc); }
  function pct(x) { return x == null ? '–' : Math.round(x * 1000) / 10 + '%'; }
  function row(table, cells, head) { var tr = el('tr'); cells.forEach(function (c) { tr.appendChild(el(head ? 'th' : 'td', c)); }); table.appendChild(tr); }
  function card(box, value, words) { var d = el('div'); d.className = 'adm-num'; d.appendChild(el('b', value)); d.appendChild(el('span', words)); box.appendChild(d); }
  function table(id) { var t = document.getElementById(id); t.textContent = ''; return t; }

  function show(r) {
    var months = r.months || [], last = months[months.length - 1] || null;
    var done = months.filter(function (m) { return m.complete; });
    var prev = done[done.length - 1] || null, c = T.cards;
    var nums = document.getElementById('nums'); nums.textContent = '';
    card(nums, last ? n(last.active) : '0', c[0] + ' (' + (last ? last.month : r.today.slice(0, 7)) + ')');
    card(nums, last ? n(last.visits) : '0', c[1]);
    card(nums, last ? n(last.daysPerVisitor) : '–', c[2]);
    card(nums, last ? n(last.visitsPerVisitor) : '–', c[3]);
    card(nums, last ? n(last.avgDaily) : '–', c[4]);
    card(nums, last ? n(last.optout) : '0', c[5]);
    card(nums, prev ? n(prev.active) : '–', c[6] + (prev ? ' (' + prev.month + ')' : ''));
    card(nums, prev ? pct(prev.stickiness) : '–', c[7]);
    card(nums, prev ? pct(prev.retention) : '–', c[8]);

    var mt = table('months');
    row(mt, T.monthCols, true);
    months.slice().reverse().forEach(function (m) {
      row(mt, [m.month + (m.complete ? '' : T.soFar), n(m.active), n(m.fresh), n(m.app), n(m.visitDays), n(m.daysPerVisitor), n(m.visits), n(m.visitsPerVisitor),
        n(m.optout), n(m.avgDaily), pct(m.stickiness), m.retention == null ? '–' : pct(m.retention) + ' (' + n(m.returnedNextMonth) + '/' + n(m.cohort) + ')']);
    });
    var st = table('spread');
    var groups = last ? last.daysSpread : [];
    row(st, [T.spreadCol].concat(groups.map(function (g) { return g.from === g.to ? T.day1 : T.days(g.from, g.to); })), true);
    months.slice().reverse().forEach(function (m) {
      row(st, [m.month + (m.complete ? '' : T.soFar)].concat((m.daysSpread || []).map(function (g) { return n(g.n); })));
    });
    var dt = table('days');
    row(dt, T.dayCols, true);
    (r.days || []).forEach(function (d) { row(dt, [d.day, n(d.active), n(d.fresh), n(d.app), n(d.visits), n(d.optout)]); });

    document.getElementById('how').textContent = T.how(r);
    document.getElementById('panel').hidden = false;
  }

  /* ---- by group: a period, one filter per dimension and age and score ranges, combined; the server counts
     (api/visit-groups.js) ---- */
  var GRADES = ['safe+', 'safe', 'ok', 'watch', 'risk', 'risk+'];
  /* today's bands, then those of scores saved before 2026-12-26 */
  var AGES = ['15-24', '25-34', '35-44', '45-54', '55-64', '65-74', '75-84', '85+', '10-19', '20-29', '30-39', '40-49', '50-59', '60-69', '70+'];
  var MODS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
  var NUM_KEYS = ['ageFrom', 'ageTo', 'scoreFrom', 'scoreTo'];
  var thisMonth = new Date().toISOString().slice(0, 7);
  var adminKey = '', lastGroups = null, places = {};
  /* a 시·군·구 or county is long: the table shows the commonest ones */
  var MAX_PLACE_ROWS = 50;
  var gq = { source: 'visitors', period: 'month', month: '', year: thisMonth.slice(0, 4), from: '', to: '', filter: {}, nums: {} };
  var isBand = function (dim) { return dim === 'g' || /^M\d$/.test(dim); };
  function label(dim, v) {
    if (dim === 'a') return T.g.ages[v] || v;
    if (isBand(dim)) return T.g.grades[v] || v;
    if (dim === 't') return T.g.mods[v] || v;
    if (v === '?') return T.g.unknown;
    return dim === 'd' && places[v] ? places[v].name : v;
  }
  /* ages and bands in their own order, the rest by how many */
  function ordered(dim, by) {
    var keys = Object.keys(by), fixed = dim === 'a' ? AGES : isBand(dim) ? GRADES : null;
    if (fixed) return fixed.filter(function (v) { return keys.indexOf(v) >= 0; });
    return keys.sort(function (x, y) { return (by[y] || 0) - (by[x] || 0) || (x < y ? -1 : 1); });
  }
  /* a new question from the old one with some parts replaced (the old one is left as it was) */
  function changed(parts) {
    var next = {};
    Object.keys(gq).forEach(function (k) { next[k] = gq[k]; });
    Object.keys(parts).forEach(function (k) { next[k] = parts[k]; });
    return next;
  }
  function withOne(obj, key, v) {
    var out = {};
    Object.keys(obj).forEach(function (k) { if (k !== key) out[k] = obj[k]; });
    if (v) out[key] = v;
    return out;
  }
  function ask(parts, focus) { gq = changed(parts); loadGroups(focus); }
  function field(words, input) { var l = el('label', words); l.appendChild(input); return l; }
  function select(name, words, options, value, onch) {
    var s = el('select');
    s.name = name;
    options.forEach(function (o) { var op = el('option', o[1]); op.value = o[0]; op.selected = o[0] === value; s.appendChild(op); });
    s.addEventListener('change', function () { onch(s.value); });
    return field(words, s);
  }
  function input(name, words, type, value, onch, attrs) {
    var i = el('input');
    i.name = name; i.type = type; i.value = value || '';
    Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); });
    i.addEventListener('change', function () { onch(i.value.trim()); });
    return field(words, i);
  }
  /* a 시·군·구 or county in the chosen region (when one is chosen) */
  var inRegion = function (dim, v) { return dim !== 'd' || !gq.filter.r || v === '?' || (places[v] && places[v].r === gq.filter.r); };
  var hasPlaces = function (r) { return (r.values.d || []).some(function (v) { return v !== '?'; }); };
  function filterSelect(dim, words, r) {
    var seen = {};
    (r.values[dim] || []).forEach(function (v) { if (inRegion(dim, v)) seen[v] = 1; });
    var opts = [['', T.g.all]].concat(ordered(dim, seen).map(function (v) { return [v, label(dim, v)]; }));
    return select(dim, words, opts, gq.filter[dim] || '', function (v) {
      /* a new region lets go of a 시·군·구 or county of the old one */
      var next = withOne(gq.filter, dim, v);
      ask({ filter: dim === 'r' ? withOne(next, 'd', '') : next }, dim);
    });
  }
  function numInput(key, words) {
    return input(key, words, 'number', gq.nums[key], function (v) { ask({ nums: withOne(gq.nums, key, v) }, key); }, { min: '0', step: '1', inputmode: 'numeric' });
  }
  function periodControls(f, r) {
    var periods = ['month', 'year', 'range'].concat(gq.source === 'scores' ? ['all'] : []);
    /* the boxes start at the period now shown, so that changing one end keeps the other */
    var shownFrom = r.from || thisMonth, shownTo = r.to || thisMonth;
    f.appendChild(select('period', T.g.period, periods.map(function (p) { return [p, T.g.periods[p]]; }), gq.period, function (v) {
      ask({ period: v, month: gq.month || shownTo, year: gq.year || shownTo.slice(0, 4), from: gq.from || shownFrom, to: gq.to || shownTo }, 'period');
    }));
    if (gq.period === 'month') f.appendChild(input('month', T.g.month, 'month', gq.month || r.to || thisMonth, function (v) { ask({ month: v }, 'month'); }));
    if (gq.period === 'year') f.appendChild(input('year', T.g.year, 'number', gq.year, function (v) { ask({ year: v }, 'year'); }, { min: '2026', max: '2100', step: '1', inputmode: 'numeric' }));
    if (gq.period === 'range') {
      f.appendChild(input('from', T.g.from, 'month', gq.from || r.from || thisMonth, function (v) { ask({ from: v }, 'from'); }));
      f.appendChild(input('to', T.g.to, 'month', gq.to || r.to || thisMonth, function (v) { ask({ to: v }, 'to'); }));
    }
  }
  /* a count the server gave as null is hidden: 1 to 4 people in a small area, or a cell hidden beside one; no share */
  function cnt(x) { return x === null ? T.g.under : n(x); }
  function share(x, total) { return x === null || !total ? '–' : pct(x / total); }
  function spreadTable(dim, r) {
    var wrap = el('div'), t = el('table'), by = r.by[dim] || {};
    wrap.className = 'adm-wrap'; t.className = 'adm-tbl';
    row(t, [T.g.dims[dim], T.g.people, T.g.share], true);
    var all = ordered(dim, by), shown = dim === 'd' ? all.slice(0, MAX_PLACE_ROWS) : all;
    shown.forEach(function (v) { row(t, [label(dim, v), cnt(by[v]), share(by[v], r.n)]); });
    if (all.length > shown.length) row(t, [T.g.more(n(all.length - shown.length)), '', '']);
    wrap.appendChild(t);
    return wrap;
  }
  function typesTable(r) {
    var wrap = el('div'), t = el('table');
    wrap.className = 'adm-wrap'; t.className = 'adm-tbl';
    row(t, [T.g.typeCol].concat(GRADES.map(function (g) { return T.g.grades[g]; })), true);
    MODS.forEach(function (k) { var by = r.by[k] || {}; row(t, [T.g.mods[k]].concat(GRADES.map(function (g) { return by[g] === undefined ? n(0) : cnt(by[g]); }))); });
    wrap.appendChild(t);
    return wrap;
  }
  function fine(box, words) { box.appendChild(el('p', words)).className = 'adm-fine'; }
  function renderGroups(r, focus, problem) {
    var box = document.getElementById('groups'), f = el('div'), g = el('div');
    places = (r.labels && r.labels.d) || {};
    box.textContent = ''; f.className = 'adm-filters'; g.className = 'adm-filters';
    f.appendChild(select('source', T.g.source, [['visitors', T.g.visitorsSrc], ['scores', T.g.scores]], gq.source, function (v) {
      ask({ source: v, period: v === 'scores' ? 'all' : 'month', filter: {}, nums: {} }, 'source');
    }));
    periodControls(f, r);
    box.appendChild(f);
    if ((r.values.c || []).length > 1 || gq.filter.c) g.appendChild(filterSelect('c', T.g.dims.c, r));
    g.appendChild(filterSelect('r', T.g.dims.r, r));
    if (hasPlaces(r) || gq.filter.d) g.appendChild(filterSelect('d', T.g.dims.d, r));
    ['a', 'g', 't'].forEach(function (d) { g.appendChild(filterSelect(d, T.g.dims[d], r)); });
    if (gq.source === 'visitors') { g.appendChild(numInput('ageFrom', T.g.age + ' ' + T.g.fromN)); g.appendChild(numInput('ageTo', T.g.age + ' ' + T.g.toN)); }
    g.appendChild(numInput('scoreFrom', T.g.score + ' ' + T.g.fromN)); g.appendChild(numInput('scoreTo', T.g.score + ' ' + T.g.toN));
    var det = el('details'), inner = el('div');
    det.appendChild(el('summary', T.g.types));
    MODS.forEach(function (k) { inner.appendChild(filterSelect(k, T.g.mods[k], r)); });
    det.open = MODS.some(function (k) { return gq.filter[k]; });
    det.appendChild(inner); g.appendChild(det); box.appendChild(g);
    fine(box, T.g.oneEnd + (gq.source === 'scores' ? ' ' + T.g.noAge + ' ' + T.g.noDistrict : ''));
    if (problem) { var bad = el('p', problem); bad.className = 'adm-msg'; bad.setAttribute('role', 'alert'); box.appendChild(bad); }
    var line = el('p', (r.from ? T.g.span(r.from, r.to) + ' · ' : '') + (r.small ? T.g.countSmall(n(r.total)) : T.g.count(n(r.n), n(r.total))));
    line.className = 'adm-count'; line.setAttribute('role', 'status'); box.appendChild(line);
    if (r.stats && r.stats.age) fine(box, T.g.stat(T.g.age, r.stats.age));
    if (r.stats && r.stats.s) fine(box, T.g.stat(T.g.score, r.stats.s));
    if (r.source === 'visitors' && r.from !== r.to) fine(box, T.g.several);
    if (r.notCounted) box.appendChild(el('p', T.g.over(n(r.notCounted))));
    var grid = el('div');
    grid.className = 'adm-groups';
    ['r'].concat(hasPlaces(r) ? ['d'] : [], ['a', 'g', 't']).forEach(function (d) { grid.appendChild(spreadTable(d, r)); });
    box.appendChild(grid);
    box.appendChild(typesTable(r));
    if (hasPlaces(r) || gq.filter.d) fine(box, T.g.smallNote);
    fine(box, T.g.note);
    var again = focus && box.querySelector('[name="' + focus + '"]');
    if (again) again.focus();
  }
  function groupsQuery() {
    var p = ['source=' + encodeURIComponent(gq.source)];
    if (gq.period === 'month' && gq.month) p.push('month=' + encodeURIComponent(gq.month));
    if (gq.period === 'year' && gq.year) p.push('year=' + encodeURIComponent(gq.year));
    if (gq.period === 'range') ['from', 'to'].forEach(function (k) { if (gq[k]) p.push(k + '=' + encodeURIComponent(gq[k])); });
    Object.keys(gq.filter).forEach(function (k) { p.push(encodeURIComponent(k) + '=' + encodeURIComponent(gq.filter[k])); });
    NUM_KEYS.forEach(function (k) { if (gq.nums[k] && !(gq.source === 'scores' && /^age/.test(k))) p.push(k + '=' + encodeURIComponent(gq.nums[k])); });
    return p.join('&');
  }
  function loadGroups(focus) {
    fetch('/api/visits/admin/groups?' + groupsQuery(), { cache: 'no-store', headers: { 'X-Admin-Key': adminKey } })
      .then(function (res) {
        if (res.status === 400 && lastGroups) return null;
        if (!res.ok) throw new Error(T.why[res.status] || T.answered(res.status));
        return res.json();
      })
      .then(function (r) { if (r) { lastGroups = r; renderGroups(r, focus); } else renderGroups(lastGroups, focus, T.g.bad); })
      .catch(function (err) { if (lastGroups) renderGroups(lastGroups, focus, err.message); else document.getElementById('groups').textContent = err.message; });
  }

  document.getElementById('keyForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var key = document.getElementById('key').value;
    msg.textContent = T.loading;
    fetch('/api/visits/admin', { cache: 'no-store', headers: { 'X-Admin-Key': key } })
      .then(function (res) { if (!res.ok) throw new Error(T.why[res.status] || T.answered(res.status)); return res.json(); })
      .then(function (r) { msg.textContent = ''; adminKey = key; show(r); loadGroups(); })
      .catch(function (err) { msg.textContent = err.message; });
  });
})();
