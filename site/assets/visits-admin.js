/* ROR Labs — the operator's page for visit counts (visits-admin.html). Reads /api/visits/admin with the operator key. */
(function () {
  'use strict';
  var WHY = { 403: 'That key is not right.', 429: 'Too many tries. Try again in an hour.' };
  var msg = document.getElementById('msg');
  function el(tag, words) { var e = document.createElement(tag); if (words != null) e.textContent = words; return e; }
  function n(x) { return x == null ? '–' : Number(x).toLocaleString('en-US'); }
  function pct(x) { return x == null ? '–' : Math.round(x * 1000) / 10 + '%'; }
  function row(table, cells, head) { var tr = el('tr'); cells.forEach(function (c) { tr.appendChild(el(head ? 'th' : 'td', c)); }); table.appendChild(tr); }
  function card(box, value, words) { var d = el('div'); d.className = 'adm-num'; d.appendChild(el('b', value)); d.appendChild(el('span', words)); box.appendChild(d); }

  function show(r) {
    var months = r.months || [], last = months[months.length - 1] || null;
    var done = months.filter(function (m) { return m.complete; });
    var prev = done[done.length - 1] || null;
    var nums = document.getElementById('nums'); nums.textContent = '';
    card(nums, last ? n(last.active) : '0', 'Visitors this month (' + (last ? last.month : r.today.slice(0, 7)) + ')');
    card(nums, last ? n(last.avgDaily) : '–', 'Average daily visitors this month');
    card(nums, prev ? n(prev.active) : '–', 'Visitors last month' + (prev ? ' (' + prev.month + ')' : ''));
    card(nums, prev ? pct(prev.stickiness) : '–', 'Last month: average day ÷ month (DAU/MAU)');
    card(nums, prev ? pct(prev.retention) : '–', 'Of last month’s newcomers, share back this month');

    var mt = document.getElementById('months'); mt.textContent = '';
    row(mt, ['Month', 'Visitors', 'New', 'In the app', 'Average day', 'DAU/MAU', 'Back next month'], true);
    months.slice().reverse().forEach(function (m) {
      row(mt, [m.month + (m.complete ? '' : ' (so far)'), n(m.active), n(m.fresh), n(m.app), n(m.avgDaily), pct(m.stickiness),
        m.retention == null ? '–' : pct(m.retention) + ' (' + n(m.returnedNextMonth) + '/' + n(m.cohort) + ')']);
    });
    var dt = document.getElementById('days'); dt.textContent = '';
    row(dt, ['Day', 'Visitors', 'New', 'In the app'], true);
    (r.days || []).forEach(function (d) { row(dt, [d.day, n(d.active), n(d.fresh), n(d.app)]); });

    document.getElementById('how').textContent =
      'How this is counted: each browser keeps two dates on its own device, the last day it was counted and the month it first came, ' +
      'and once a day sends “a visit today”. The server only adds to day and month totals and keeps nothing that says who (no ID, cookie or address). ' +
      'So these are estimates: a cleared browser, a private window, or another device or browser counts as another person, ' +
      'and browsers that send Global Privacy Control or Do Not Track are not counted at all. ' +
      'More than ' + n(r.capPerAddress) + ' visits a day from one address are not counted. Days are in ' + r.timezone + ' time. ' +
      '“Back next month” is the share of a month’s newcomers who came back at least once the month after; while that month is running it is the figure so far.';
    document.getElementById('panel').hidden = false;
  }

  document.getElementById('keyForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var key = document.getElementById('key').value;
    msg.textContent = 'Loading…';
    fetch('/api/visits/admin', { cache: 'no-store', headers: { 'X-Admin-Key': key } })
      .then(function (r) { if (!r.ok) throw new Error(WHY[r.status] || 'The server answered ' + r.status + '.'); return r.json(); })
      .then(function (r) { msg.textContent = ''; show(r); })
      .catch(function (err) { msg.textContent = err.message; });
  });
})();
