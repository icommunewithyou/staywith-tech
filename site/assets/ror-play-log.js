/* ROR Labs: Gut Check (play.html), My record: the answers kept on this device, looked back at over a month, six months, a
   year or dates the player sets. It only reads the record it is given; nothing is written or sent from here. */
(function () {
  'use strict';
  var C = window.RORPlayCore, V = window.RORPlayView;
  if (!C || !V) return;
  var el = V.el, add = V.add, PAGE = 20, OPEN_UP_TO = 10;
  var KINDS = [['1m', '1 month'], ['6m', '6 months'], ['1y', '1 year'], ['own', 'Pick dates']], NO_SPAN = 'Pick a first and a last day.', NOTHING = 'You didn’t play in this period.';

  /* good: true, false, or null while the number is still open */
  function row(title, line, good) { return add(el('li', 'pl-recap-row'), [el('i', 'pl-dot ' + (good ? 'is-right' : 'is-wrong'), good === null ? '…' : good ? '✓' : '✕', { role: 'img', 'aria-label': good === null ? 'Not finished' : good ? 'Right' : 'Wrong' }), add(el('div', 'pl-recap-t'), [el('b', '', title), el('span', '', line)])]); }
  /* find: { number(id), pick(p) -> { title, line } }: the words of an answer. A question no longer in the bank keeps its row */
  function numberRow(day, find) {
    var n = day.n, s = find.number(n.i), solved = C.solved(n), open = !C.numberDone(day);   /* an open number must not be given away */
    return row(s ? s.ask : 'A question we no longer ask', n.g.map(function (g) { return g + '%'; }).join(', ') + (open ? '. Not finished' : solved ? '' : '. It was ' + n.v + '%'), open ? null : solved);
  }
  function pickRow(p, find) { var w = find.pick(p); return row(w.title, w.line, p.r === 1); }

  function summary(t) {
    var box = el('dl', 'pl-tiles');
    [['Numbers solved', t.solved + '/' + t.numbers], ['Average guesses', t.avg === null ? '-' : V.num(t.avg)], ['Picks right', t.picks ? Math.round(t.right / t.picks * 100) + '%' : '-'], ['Points', V.num(t.points)]].forEach(function (c) {
      box.appendChild(add(el('div', 'pl-tile'), [el('dt', '', c[0]), el('dd', '', c[1])]));
    });
    return box;
  }
  function dayBlock(d, o) {
    var h = el('h2', 'pl-log-date', (d.key.slice(0, 4) === o.today.slice(0, 4) ? V.dateWords(d.key) : V.fullDate(d.key)) + (d.day ? ' · ' + V.many(C.pointsOf(d.day), 'point') : '')), list = el('ol', 'pl-recap'), runs, more;
    if (d.day) { list.appendChild(numberRow(d.day, o.find)); d.day.p.forEach(function (p) { list.appendChild(pickRow(p, o.find)); }); }
    if (d.runs.length) {
      runs = el('ol', 'pl-recap');
      d.runs.forEach(function (p) { runs.appendChild(pickRow(p, o.find)); });
      more = add(el('details', 'pl-log-run'), [el('summary', '', 'Hot Streak: ' + V.many(d.runs.length, 'pick') + ', ' + d.runs.filter(function (p) { return p.r; }).length + ' right'), runs]);
      more.open = d.runs.length <= OPEN_UP_TO;
    }
    return { node: add(el('section', 'pl-log-day'), [h, d.day ? list : null, more]), heading: h };
  }
  function dateField(label, value, max) {
    var input = el('input', '', null, { type: 'date', max: max });
    input.value = value;
    return { node: add(el('label', 'pl-log-field', label), [input]), input: input };
  }

  /* o: { record, today, find, onBack, say }. Gives { node, heading } like the other screens */
  function screen(o) {
    var span = C.span('1m', o.today), shown = PAGE, chips = {}, node = el('div', 'pl-log'), h = el('h1', 'pl-h', 'My record', { tabindex: '-1' });
    var kinds = el('div', 'pl-log-kinds', null, { role: 'group', 'aria-label': 'Period' }), own = el('div', 'pl-log-own'), body = el('div', 'pl-log-body');
    var from = dateField('From', span.from, o.today), to = dateField('To', o.today, o.today);

    /* focusAt: the day whose heading takes the keyboard, as the button that was pressed is gone */
    function draw(aloud, focusAt) {
      var days = span ? C.history(o.record, span.from, span.to) : [], t = C.tally(days), empty = span ? NOTHING : NO_SPAN;
      body.textContent = '';
      if (span) body.appendChild(el('p', 'pl-fine', V.fullDate(span.from) + ' to ' + V.fullDate(span.to)));
      if (!days.length) { body.appendChild(el('p', 'pl-lean', empty)); if (aloud) o.say(empty); return; }
      body.appendChild(summary(t));
      body.appendChild(el('p', 'pl-fine', 'A number you missed counts as ' + (C.TRIES + 1) + ' guesses. Picks include Hot Streak.'));
      days.slice(0, shown).forEach(function (d, i) {
        var block = dayBlock(d, o);
        body.appendChild(block.node);
        if (i === focusAt) { block.heading.tabIndex = -1; block.heading.focus(); }
      });
      if (days.length > shown) body.appendChild(V.button('pl-btn', 'Show earlier days (' + (days.length - shown) + ' left)', function () { var at = shown; shown += PAGE; draw(false, at); }));
      if (aloud) o.say(t.solved + ' of ' + t.numbers + ' numbers solved, ' + t.right + ' of ' + t.picks + ' picks right');
    }
    function choose(kind) {
      shown = PAGE;
      span = kind === 'own' ? C.spanBetween(from.input.value, to.input.value, o.today) : C.span(kind, o.today);
      own.hidden = kind !== 'own';
      Object.keys(chips).forEach(function (k) { chips[k].setAttribute('aria-pressed', String(k === kind)); });
      draw(true);
    }
    KINDS.forEach(function (k) { chips[k[0]] = V.button('pl-chip', k[1], function () { choose(k[0]); }); chips[k[0]].setAttribute('aria-pressed', String(k[0] === '1m')); kinds.appendChild(chips[k[0]]); });
    [from, to].forEach(function (f) { own.appendChild(f.node); f.input.addEventListener('change', function () { choose('own'); }); });
    own.hidden = true;
    add(node, [h, el('p', 'pl-date', 'Kept on this device only. We don’t have a copy.'), kinds, own, body, V.button('pl-btn pl-btn-main pl-log-back', 'Back', o.onBack)]);
    draw(false);
    return { node: node, heading: h };
  }

  window.RORPlayLog = { screen: screen };
})();
