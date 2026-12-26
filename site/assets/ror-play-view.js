/* ROR Labs: Gut Check (play.html), the pieces of the screen: the mystery number, a pick, the day's score, the statistics,
   the level and the seasons. Each takes what it shows and the functions to call; none reads or writes the record. */
(function () {
  'use strict';
  var C = window.RORPlayCore, copyTimer = 0;
  if (!C) return;
  var HEAT = { hit: 'Got it', hot: 'Hot', warm: 'Warm', cold: 'Cold' };
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

  function el(tag, cls, text, attrs) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    return n;
  }
  function button(cls, text, onClick) {
    var b = el('button', cls, text);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  }
  function add(box, nodes) { nodes.forEach(function (n) { if (n) box.appendChild(n); }); return box; }
  function num(n) { return n.toLocaleString('en-US', { maximumFractionDigits: 1 }); }
  function dateWords(key) { return MONTHS[Number(key.slice(5, 7)) - 1] + ' ' + Number(key.slice(8, 10)); }
  function fullDate(key) { return dateWords(key) + ', ' + key.slice(0, 4); }
  function guessesLeft(n) { return n === 1 ? 'One guess left.' : n + ' guesses left.'; }
  function source(s) { return s.org + ', ' + s.year; }
  function many(n, word) { return num(n) + ' ' + word + (n === 1 ? '' : 's'); }

  /* ---------------- the mystery number. One row a try: the guess, which way to go, and how close it was.
     o: { stat, area, answer, guesses, onGuess(guess) -> { guesses } or null, onNext(), nextLabel, say(text) } */
  function guessRow(g, answer) {
    var kind = C.heat(g, answer), li = el('li', 'pl-try is-' + kind), way = g < answer ? 'Go higher' : g > answer ? 'Go lower' : '';
    return add(li, [el('b', 'pl-try-n', g + '%'), el('span', 'pl-try-w', way ? (g < answer ? '↑ ' : '↓ ') + way : 'That’s the number'), el('span', 'pl-try-h', HEAT[kind])]);
  }
  function tries(o) {
    var list = el('ol', 'pl-tries', null, { 'aria-label': 'Your guesses' }), i;
    for (i = 0; i < C.TRIES; i += 1) list.appendChild(i < o.guesses.length ? guessRow(o.guesses[i], o.answer) : el('li', 'pl-try is-empty', null, { 'aria-hidden': 'true' }));
    return list;
  }
  /* 0 to 100 with the part that is still open, and a mark for each guess */
  function line(o) {
    var b = C.bounds(o.guesses, o.answer), box = el('div', 'pl-line', null, { 'aria-hidden': 'true' }), open = el('i', 'pl-line-open');
    open.style.setProperty('--from', b.lo + '%');
    open.style.setProperty('--size', Math.max(1, b.hi - b.lo) + '%');
    box.appendChild(open);
    o.guesses.forEach(function (g) { var m = el('i', 'pl-line-m is-' + C.heat(g, o.answer)); m.style.setProperty('--at', g + '%'); box.appendChild(m); });
    return box;
  }
  function number(o) {
    var node = el('section', 'pl-q'), h = el('h1', 'pl-ask', o.stat.ask, { tabindex: '-1' }), board = el('div', 'pl-board'), panel = el('div', 'pl-panel'), note = el('p', 'pl-note', null, { role: 'alert' });
    var value = 50, field = el('input', 'pl-field', null, { type: 'text', inputmode: 'numeric', autocomplete: 'off', maxlength: '3', 'aria-label': 'Your guess, a whole percent from 0 to 100' });
    var range = el('input', 'pl-range', null, { type: 'range', min: '0', max: '100', step: '1', 'aria-label': 'Slide to guess' });
    var minus = button('pl-step', '−', function () { set(value - 1); }), plus = button('pl-step', '+', function () { set(value + 1); }), go = button('pl-btn pl-btn-main', 'Guess', guess);
    minus.setAttribute('aria-label', 'One less'); plus.setAttribute('aria-label', 'One more');

    function set(to) { value = Math.max(0, Math.min(100, Math.round(to))); field.value = String(value); range.value = String(value); range.setAttribute('aria-valuetext', value + ' percent'); note.textContent = ''; }
    function middle() { var b = C.bounds(o.guesses, o.answer); return (b.lo + b.hi) / 2; }
    /* a guess the clues have already ruled out would only waste a try */
    function refused(g) {
      var b = C.bounds(o.guesses, o.answer);
      if (!/^\d{1,3}$/.test(field.value.trim()) || g > 100) return 'Type a whole number from 0 to 100.';
      if (g < b.lo) return 'It’s higher than ' + (b.lo - 1) + '%.';
      if (g > b.hi) return 'It’s lower than ' + (b.hi + 1) + '%.';
      return '';
    }
    function guess() {
      var g = Number(field.value.trim()), why = refused(g), res;
      if (why) { note.textContent = why; field.focus(); return; }
      res = o.onGuess(g);
      if (!res) return;
      o.guesses = res.guesses;
      draw();
      var kind = C.heat(g, o.answer), over = kind === 'hit' || o.guesses.length >= C.TRIES;
      if (over) { o.say(verdict()); return; }
      set(middle());
      o.say(g + ' percent. ' + HEAT[kind] + '. ' + (g < o.answer ? 'Go higher. ' : 'Go lower. ') + guessesLeft(C.TRIES - o.guesses.length));
    }
    function won() { return o.guesses[o.guesses.length - 1] === o.answer; }
    function verdict() {
      return won() ? ['Got it in one!', 'Got it in two!', 'Got it in three!', 'Got it in four.', 'Got it in five.', 'Got it on the last try.'][o.guesses.length - 1] : 'So close. It was ' + o.answer + '%.';
    }
    function draw() {
      var over = o.guesses.length && (won() || o.guesses.length >= C.TRIES), next;
      board.textContent = '';
      add(board, [tries(o), line(o)]);
      if (!over) return;
      panel.textContent = '';
      next = button('pl-btn pl-btn-main', o.nextLabel, o.onNext);
      add(panel, [el('p', 'pl-call', won() ? verdict() : (Math.abs(o.guesses[o.guesses.length - 1] - o.answer) <= C.HOT ? verdict() : 'Not today. It was ' + o.answer + '%.')),
        el('p', 'pl-fine', (/^of /.test(o.stat.note) ? num(o.stat.value) + '% ' + o.stat.note : o.stat.note + ': ' + num(o.stat.value) + '%') + ' (' + source(o.stat) + ')'), next]);
      next.focus({ preventScroll: true });
    }

    range.addEventListener('input', function () { set(Number(range.value)); });
    field.addEventListener('focus', function () { field.select(); });
    field.addEventListener('input', function () { var n = Number(field.value.trim()); note.textContent = ''; if (/^\d{1,3}$/.test(field.value.trim()) && n <= 100) { value = n; range.value = String(n); } });
    field.addEventListener('keydown', function (e) { if (e.key !== 'Enter') return; e.preventDefault(); if (!e.repeat) guess(); }   /* or the same press would land on the button that comes next */);
    set(middle());
    add(panel, [add(el('div', 'pl-num'), [minus, add(el('label', 'pl-field-w'), [field, el('span', 'pl-unit', '%')]), plus]), range, note, go]);
    add(node, [el('p', 'pl-area', o.area), h, board, panel]);
    draw();
    return { node: node, heading: h };
  }

  /* ---------------- a quick pick. o: { title, note, sides: [{ name, value, unit, text }], onPick('a'|'b') -> { right, larger } or null,
     nextLabel | nextLabelFor(res), onNext(res), say } */
  function pick(o) {
    var node = el('section', 'pl-q'), h = el('h1', 'pl-ask', o.title, { tabindex: '-1' }), box = el('div', 'pl-duel'), after = el('div', 'pl-verdict'), done = false, opts = {};
    ['a', 'b'].forEach(function (k, i) {
      var s = o.sides[i], b = button('pl-opt', null, function () { choose(k); });
      add(b, [el('span', 'pl-opt-t', s.name), el('span', 'pl-opt-n', ''), el('span', 'pl-opt-bar')]);
      opts[k] = b;
      box.appendChild(b);
    });
    function choose(k) {
      if (done) return;
      var res = o.onPick(k), top, next;
      if (!res) return;
      done = true;
      top = Math.max(o.sides[0].value, o.sides[1].value);
      node.classList.add('is-open');
      ['a', 'b'].forEach(function (key, i) {
        var s = o.sides[i], b = opts[key];
        b.setAttribute('aria-disabled', 'true');
        b.classList.toggle('is-win', key === res.larger);
        b.classList.toggle('is-pick', key === k);
        b.querySelector('.pl-opt-n').textContent = num(s.value) + s.unit;
        b.querySelector('.pl-opt-bar').style.setProperty('--w', Math.max(2, s.value / top * 100) + '%');
      });
      next = button('pl-btn pl-btn-main', o.nextLabelFor ? o.nextLabelFor(res) : o.nextLabel, function () { o.onNext(res); });
      add(after, [el('p', 'pl-call', res.right ? 'Right!' : 'Not this time.')].concat(o.sides.map(function (s) { return s.text ? el('p', 'pl-fine', s.text) : null; }), [o.note ? el('p', 'pl-fine', o.note) : null, next]));
      next.focus({ preventScroll: true });
      o.say((res.right ? 'Right. ' : 'Not this time. ') + o.sides[0].name + ', ' + num(o.sides[0].value) + o.sides[0].unit + '. ' + o.sides[1].name + ', ' + num(o.sides[1].value) + o.sides[1].unit + '.');
    }
    add(node, [el('p', 'pl-area', o.area), h, el('p', 'pl-hint', 'Tap the bigger one.'), box, after]);
    return { node: node, heading: h };
  }

  /* ---------------- the result: the shape of the day as squares, with its words for a reader who cannot see them */
  function shape(day) {
    var box = el('div', 'pl-shape', null, { role: 'img', 'aria-label': (C.solved(day.n) ? 'Number solved in ' + day.n.g.length : 'Number missed') + ', ' + day.p.filter(function (p) { return p.r; }).length + ' of ' + C.PICKS.length + ' picks right' });
    var a = el('span', 'pl-shape-r'), b = el('span', 'pl-shape-r');
    day.n.g.forEach(function (g) { a.appendChild(el('i', 'is-' + C.heat(g, day.n.v), g < day.n.v ? '↑' : g > day.n.v ? '↓' : '✓')); });
    day.p.forEach(function (p) { b.appendChild(el('i', p.r ? 'is-right' : 'is-wrong', p.r ? '✓' : '✕')); });
    return add(box, [a, b]);
  }
  function statTiles(s) {
    var box = el('dl', 'pl-tiles');
    [['Played', s.played], ['Solved', s.percent + '%'], ['Streak', s.streak], ['Best streak', s.best]].forEach(function (t) {
      box.appendChild(add(el('div', 'pl-tile'), [el('dt', '', t[0]), el('dd', '', String(t[1]))]));
    });
    return box;
  }
  /* how many tries it took, over every day played. today: this day's tries, or null */
  function spread(s, today) {
    var box = el('ol', 'pl-spread'), top = Math.max.apply(null, s.spread.concat([s.missed, 1]));
    s.spread.concat([s.missed]).forEach(function (n, i) {
      var name = i < C.TRIES ? String(i + 1) : 'X', bar = el('span', 'pl-spread-b' + (today === i + 1 ? ' is-today' : ''), String(n));
      bar.style.setProperty('--w', n / top * 100 + '%');
      box.appendChild(add(el('li', '', null, { 'aria-label': (i < C.TRIES ? 'Solved in ' + (i + 1) : 'Missed') + ': ' + n }), [el('span', 'pl-spread-n', name), bar]));
    });
    return add(el('section', 'pl-card'), [el('h2', 'pl-h2', 'Your guesses'), statTiles(s), box]);
  }
  /* onAll: opens the list of levels, or nothing */
  function level(l, points, up, onAll) {
    var bar = el('div', 'pl-bar'), fill = el('i');
    fill.style.setProperty('--w', Math.round(l.share * 100) + '%');
    bar.appendChild(fill);
    return add(el('section', 'pl-level'), [el('p', 'pl-level-l', up ? 'You moved up' : 'Your level'), el('p', 'pl-level-n', l.name), bar,
      el('p', 'pl-level-t', l.next ? many(l.left, 'point') + ' to ' + l.next : num(points) + ' points. There’s no higher level, so now you play each season.'), onAll ? button('pl-level-all', 'See all levels', onAll) : null]);
  }
  function seasonWords(list) {
    var now = list[0], last = list[1], gap;
    if (!last || last.year !== now.year - 1 || last.avg === null || now.avg === null) return 'A new season starts every January 1. Fewer guesses is better.';
    gap = Math.round((last.avg - now.avg) * 10) / 10;
    if (gap > 0) return 'You’re ' + num(gap) + ' guesses better than last season.';
    if (gap < 0) return 'Last season you were ' + num(-gap) + ' guesses better.';
    return 'You’re level with last season.';
  }
  function seasons(list) {
    var rows = el('ol', 'pl-seasons');
    list.forEach(function (y) {
      rows.appendChild(add(el('li'), [el('b', '', y.year + ' season'), el('span', '', (y.avg === null ? 'No number finished yet' : num(y.avg) + ' guesses on average') + ', ' + many(y.played, 'day') + ', ' + many(y.points, 'point'))]));
    });
    return add(el('section', 'pl-card'), [el('h2', 'pl-h2', 'Your seasons'), el('p', 'pl-fine', seasonWords(list)), rows]);
  }

  /* the phone's own share sheet where there is one, the clipboard elsewhere */
  function share(text, btn, say) {
    var was = btn.getAttribute('data-label') || btn.textContent;
    btn.setAttribute('data-label', was);
    function told(word) {
      btn.textContent = word;
      say(word);
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(function () { btn.textContent = was; }, 2000);
    }
    function copy() {
      if (!navigator.clipboard || !navigator.clipboard.writeText) { told('Couldn’t copy'); return; }
      navigator.clipboard.writeText(text).then(function () { told('Copied. Paste it anywhere'); }, function () { told('Couldn’t copy'); });
    }
    if (navigator.share && window.matchMedia && window.matchMedia('(pointer:coarse)').matches) {
      navigator.share({ text: text }).catch(function (e) { if (!e || e.name !== 'AbortError') copy(); });
      return;
    }
    copy();
  }

  window.RORPlayView = { el: el, button: button, add: add, num: num, many: many, dateWords: dateWords, fullDate: fullDate, source: source, number: number, pick: pick, shape: shape, spread: spread, level: level, seasons: seasons, share: share };
})();
