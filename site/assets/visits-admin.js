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

  document.getElementById('keyForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var key = document.getElementById('key').value;
    msg.textContent = T.loading;
    fetch('/api/visits/admin', { cache: 'no-store', headers: { 'X-Admin-Key': key } })
      .then(function (res) { if (!res.ok) throw new Error(T.why[res.status] || T.answered(res.status)); return res.json(); })
      .then(function (r) { msg.textContent = ''; show(r); })
      .catch(function (err) { msg.textContent = err.message; });
  });
})();
