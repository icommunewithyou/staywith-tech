/* ROR Labs: Gut Check (play.html), the screens. The rules are in ror-play-core.js and the statistics in play-data.js.
   The record stays in this browser (localStorage "ror-play"); nothing is sent anywhere. */
(function () {
  'use strict';
  var C = window.RORPlayCore, D = window.RORPlayData, V = window.RORPlayView, L = window.RORPlayLog;
  var byKey = function (id) { return document.getElementById(id); };
  var root = byKey('play'), live = byKey('playLive'), wipeBtn = byKey('playWipe'), logBtn = byKey('playLog'), howBtn = byKey('playHow');
  if (!C || !D || !V || !root) return;

  var KEY = 'ror-play', COUNTDOWN_MS = 30000, LATE_MS = 1800000;   /* a day under way at midnight may be finished, unless it was left for half an hour */
  var el = V.el, add = V.add, button = V.button, numbers = {}, states = {}, counts = {};
  D.numbers.forEach(function (n) { numbers[n.id] = n; });
  D.states.forEach(function (s) { states[s.k] = s; });
  D.counts.forEach(function (c) { counts[c.id] = c; });
  /* held: a screen that the record of another window must not break into (a run, My record, the question before removing) */
  var state = { record: C.emptyRecord(), key: '', unsaved: false, unread: false, locked: false, touched: 0, held: false, runWas: 0, timer: 0 };

  function now() { return new Date(Date.now()); }
  function today() { return C.dayKey(now()); }
  function say(text) { if (live) live.textContent = text; }
  /* take the record as it is stored now: another window of this page may have written since this one last looked.
     A record of a later version is left alone (locked), and one that could not be read is not taken for an empty one */
  function sync() {
    var text;
    try { text = window.localStorage.getItem(KEY); } catch (e) { state.unread = true; return; }
    state.unread = false;
    state.locked = C.isNewer(text);
    if (!state.locked) state.record = state.unsaved ? C.merge(C.read(text), state.record) : C.read(text);
  }
  function save(next) {
    state.record = next;
    if (state.locked) return;
    try { window.localStorage.setItem(KEY, JSON.stringify(next)); state.unsaved = false; } catch (e) { state.unsaved = true; }
  }
  function show(nodes, heading) {
    root.textContent = '';
    add(root, nodes);
    if (state.locked) root.appendChild(el('p', 'pl-fine', 'This device has a record from a newer version of this page. To keep it safe, we’re not saving right now. Please refresh.'));
    else if (state.unread || state.unsaved) root.appendChild(el('p', 'pl-fine', 'We couldn’t save to this browser, so today’s game will be gone when you close this page.'));
    window.scrollTo(0, 0);
    if (heading) heading.focus({ preventScroll: true });
  }
  /* the day has changed since this screen was drawn and the player was away: today's game, not yesterday's */
  function newDay() {
    if (state.held || today() === state.key || (!C.dayDone(dayNow()) && Date.now() - state.touched < LATE_MS)) return false;
    start();
    say('It’s a new day. Here’s today’s Gut Check.');
    return true;
  }
  function dayNow() { return state.record.days[state.key] || null; }

  /* ---------------- today's five */
  function top(at) {
    var steps = el('ol', 'pl-steps', null, { 'aria-label': 'Question ' + (at + 1) + ' of ' + (C.PICKS.length + 1) }), i;
    for (i = 0; i <= C.PICKS.length; i += 1) steps.appendChild(el('li', i < at ? 'is-done' : i === at ? 'is-now' : ''));
    return add(el('header', 'pl-top'), [el('p', 'pl-name', 'Gut Check No. ' + C.puzzleNo(state.key)), steps]);
  }
  function howTo() {
    var list = el('ul', 'pl-how');
    ['Guess the mystery number in six tries. It’s a real U.S. statistic, rounded to a whole percent.',
      'After each guess we say higher or lower. Hot is within ' + C.HOT + ' points, warm within ' + C.WARM + '.',
      'Then make four quick picks: which one is bigger?',
      'Everyone gets the same five each day. New ones at midnight.'].forEach(function (t) { list.appendChild(el('li', '', t)); });
    return list;
  }
  function next() {
    var day = dayNow();
    if (C.dayDone(day)) result(true);
    else if (C.numberDone(day)) dayPick(day.p.length);
    else mystery();
  }
  function mystery() {
    var day = dayNow(), planned = numbers[C.dailySet(D, state.key).n], stat = (day && numbers[day.n.i]) || planned;
    /* the number already begun is gone from the bank (a release in the middle of a day): its day starts over */
    if (day && !numbers[day.n.i]) { var days = Object.assign({}, state.record.days); delete days[state.key]; save(Object.assign({}, state.record, { days: days })); day = null; }
    var answer = day ? day.n.v : C.whole(stat.value), first = !Object.keys(state.record.days).length;
    var part = V.number({
      stat: stat, area: D.areas[stat.area], answer: answer, guesses: day ? day.n.g : [], nextLabel: 'Next: four quick picks', onNext: next, say: say,
      onGuess: function (g) {
        var had = day ? day.n.g.length : 0;
        if (newDay()) return null;
        sync();
        day = dayNow();
        if ((day ? day.n.g.length : 0) !== had) { start(); return null; }   /* another window guessed meanwhile */
        state.touched = Date.now();
        save(C.withGuess(state.record, state.key, stat.id, answer, g));
        day = dayNow();
        return { guesses: day.n.g };
      }
    });
    show([top(0), first ? el('p', 'pl-intro', 'Find the number in six guesses. After each one we’ll say higher or lower, and how close you are.') : null, part.node], part.heading);
  }

  /* the words and the two sides of a pick. null when the bank no longer has it */
  function sidesOf(p) {
    var s, a, b;
    if (p.t === 's') {
      s = states[p.k];
      if (!s || s.v[p.a] === undefined || s.v[p.b] === undefined) return null;
      return { title: s.where, area: D.areas[s.area], note: s.note + ' (' + V.source(s) + ')', sides: [p.a, p.b].map(function (k) { return { name: D.places[k], value: s.v[k], unit: '%' }; }) };
    }
    a = counts[p.a]; b = counts[p.b];
    if (!a || !b) return null;
    return { title: 'Which happened more in one year in the U.S.?', area: a.area === b.area ? D.areas[a.area] : D.areas[a.area] + ' or ' + D.areas[b.area].toLowerCase(), sides: [a, b].map(function (c) {
      return { name: c.name, value: c.value, unit: ' ' + c.unit, text: c.text + ': ' + (c.about ? 'about ' : '') + V.num(c.value) + ' (' + V.source(c) + ')' };
    }) };
  }
  function pickScreen(head, p, onAnswer, nextLabelFor, onNext) {
    var w = sidesOf(p), larger = w.sides[0].value >= w.sides[1].value ? 'a' : 'b';
    var part = V.pick(Object.assign({}, w, {
      say: say, nextLabelFor: nextLabelFor, onNext: onNext,
      onPick: function (side) {
        var right = side === larger;
        return onAnswer(Object.assign({}, p, { p: side, r: right ? 1 : 0 })) ? { right: right, larger: larger } : null;
      }
    }));
    show([head, part.node], part.heading);
  }
  function dayPick(at) {
    var p = C.dailySet(D, state.key).p[at], last = at === C.PICKS.length - 1;
    pickScreen(top(at + 1), p, function (answer) {
      if (newDay()) return false;
      sync();
      var day = dayNow();
      if (!day || day.p.length !== at) { start(); return false; }
      state.touched = Date.now();
      save(C.withPick(state.record, state.key, answer));
      return true;
    }, function () { return last ? 'See your score' : 'Next'; }, next);
  }

  /* ---------------- the result of the day and the long view */
  function untilNew() {
    var min = Math.ceil(C.msToMidnight(now()) / 60000), h = Math.floor(min / 60);
    return 'Next Gut Check in ' + (h ? h + ' hr ' : '') + (min % 60) + ' min';
  }
  function result(fresh) {
    var day = dayNow(), key = state.key, points = C.pointsOf(day), s = C.stats(state.record, key), l = C.levelOf(s.points), before = C.levelOf(s.points - points);
    var h = el('h1', 'pl-h', points === C.BEST_DAY ? 'Perfect 10' : points + ' out of ' + C.BEST_DAY, { tabindex: '-1' }), acts = el('div', 'pl-acts'), clock = el('p', 'pl-clock', untilNew());
    var shareBtn = button('pl-btn pl-btn-main', 'Share your result', function () { V.share(C.shareText(day, C.puzzleNo(key), s.streak), shareBtn, say); });
    add(acts, [button('pl-btn', 'Play Hot Streak' + (state.record.best ? ' (best: ' + state.record.best + ')' : ''), function () { run(0, null); }),
      L ? button('pl-btn', 'My record', log) : null, el('a', 'pl-btn', 'See your own risk index', { href: '/' })]);
    show([el('p', 'pl-name', 'Gut Check No. ' + C.puzzleNo(key) + ' · ' + V.dateWords(key)), h, V.shape(day), shareBtn, clock,
      V.spread(s, C.solved(day.n) ? day.n.g.length : C.TRIES + 1), V.level(l, s.points, fresh && l.index > before.index), V.seasons(C.seasons(state.record, key)), acts,
      el('p', 'pl-fine', 'Your record stays on this device.')], h);
    if (fresh) say(points + ' out of ' + C.BEST_DAY + ' today. ' + (s.streak > 1 ? s.streak + ' days in a row.' : ''));
    state.timer = window.setInterval(function () {
      if (today() !== key) { window.clearInterval(state.timer); clock.textContent = ''; clock.appendChild(button('pl-btn pl-btn-main', 'Play today’s Gut Check', start)); return; }
      clock.textContent = untilNew();
    }, COUNTDOWN_MS);
  }

  /* ---------------- Hot Streak: picks until the first miss. No points; each answer is kept as it happens */
  function run(n, last) {
    var p = C.nextPick(D, Math.random, last);
    leave();
    if (!n) { sync(); state.runWas = state.record.best; }
    state.held = true;
    pickScreen(add(el('header', 'pl-top'), [el('p', 'pl-name', 'Hot Streak'), el('p', 'pl-run', n ? n + ' in a row' : 'One miss and it’s over')]), p, function (answer) {
      sync();
      save(C.withRun(state.record, today(), answer, n + answer.r));
      return true;
    }, function (res) { return res.right ? 'Next' : 'See how you did'; }, function (res) { if (res.right) run(n + 1, p); else runEnd(n); });
  }
  function runEnd(n) {
    var h = el('h1', 'pl-h', n ? n + ' in a row' : 'Out on the first one', { tabindex: '-1' });
    sync();
    show([el('p', 'pl-name', 'Hot Streak'), h, el('p', 'pl-lean', n > state.runWas ? 'That’s your new best.' : 'Your best is ' + Math.max(state.record.best, state.runWas) + '.'),
      add(el('div', 'pl-acts'), [button('pl-btn pl-btn-main', 'Go again', function () { run(0, null); }), button('pl-btn', C.dayDone(state.record.days[today()]) ? 'Back to today’s score' : 'Play today’s Gut Check', start)])], h);
  }

  /* ---------------- My record, how to play, and removing the record */
  function pickWords(p) {
    var w = sidesOf(p), mine, big;
    if (!w) return { title: 'A question we no longer ask', line: '' };
    mine = w.sides[p.p === 'a' ? 0 : 1]; big = w.sides[(p.r === 1) === (p.p === 'a') ? 0 : 1];
    return { title: p.t === 's' ? w.title : w.sides[0].name + ' or ' + w.sides[1].name + '?', line: 'You said ' + mine.name + (p.r ? '' : '. It was ' + big.name) };
  }
  function log() {
    leave();
    sync();
    state.held = true;
    var part = L.screen({ record: state.record, today: today(), onBack: start, say: say, find: { number: function (id) { return numbers[id]; }, pick: pickWords } });
    show([part.node], part.heading);
  }
  function how() {
    var h = el('h1', 'pl-h', 'How to play', { tabindex: '-1' });
    leave();
    state.held = true;
    show([h, howTo(), el('p', 'pl-fine', 'You score 6 points for the number in one guess, down to 1 point in six, plus 1 for each pick. Solve the number every day to keep your streak. The numbers come from public sources such as the CDC and the Census Bureau, and each answer names its own. For fun, not for advice.'), button('pl-btn pl-btn-main pl-log-back', 'Back to the game', start)], h);
  }
  function askWipe() {
    var h = el('h1', 'pl-h', 'Delete your record?', { tabindex: '-1' });
    leave();
    state.held = true;
    show([h, el('p', 'pl-lean', 'This removes your streak, level, seasons and every answer from this device. You can’t undo it.'),
      add(el('div', 'pl-acts'), [button('pl-btn pl-btn-main', 'Keep it', start), button('pl-btn', 'Delete it all', wipe)])], h);
  }
  function wipe() {
    var h = el('h1', 'pl-h', 'We couldn’t delete it', { tabindex: '-1' });
    try { window.localStorage.removeItem(KEY); } catch (e) {
      show([h, el('p', 'pl-lean', 'Clear this site’s data in your browser settings and the record goes with it.'), button('pl-btn pl-btn-main', 'Back', start)], h);
      return;
    }
    state.record = C.emptyRecord();
    state.unsaved = state.unread = state.locked = false;
    start();
    say('Your record is deleted.');
  }

  function leave() { window.clearInterval(state.timer); }
  function start() {
    leave();
    state.key = today();
    state.touched = Date.now();
    state.held = false;
    sync();
    if (C.dayDone(dayNow())) result(false); else next();
  }
  /* another window of this page wrote the record: show what is true now, but only when today's answers changed, and never
     in the middle of a held screen */
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY || state.held) return;
    var was = JSON.stringify(dayNow());
    sync();
    if (JSON.stringify(dayNow()) !== was) start();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) newDay(); });
  /* a key held down answers once: its repeats must not press the button that comes up next */
  document.addEventListener('keydown', function (e) { if (e.repeat && e.key === 'Enter') e.preventDefault(); });
  [[wipeBtn, askWipe], [logBtn, L && log], [howBtn, how]].forEach(function (b) { if (b[0] && b[1]) { b[0].hidden = false; b[0].addEventListener('click', b[1]); } });
  start();
})();
