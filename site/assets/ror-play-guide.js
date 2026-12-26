/* ROR Labs: Gut Check (play.html), the guide: a window over the game with what it is, how to play, points, levels, streaks
   and where the record is. Every number in it is read from the rules (ror-play-core.js), so the two cannot drift apart.
   The game underneath stays as it was: closing the guide puts the player back where they were. */
(function () {
  'use strict';
  var C = window.RORPlayCore, V = window.RORPlayView;
  if (!C || !V) return;
  var el = V.el, add = V.add, button = V.button, num = V.num, box = null;
  var NTH = ['1st', '2nd', '3rd', '4th', '5th', '6th'];

  function para(text) { return el('p', 'pl-g-p', text); }
  function part(title, nodes, id) { return add(el('section', 'pl-g-part'), [el('h3', 'pl-g-h', title, id ? { id: id, tabindex: '-1' } : {})].concat(nodes)); }
  function clues() {
    var list = el('ul', 'pl-g-clues');
    [['hot', 'Hot', 'Within ' + C.HOT + ' of the number'], ['warm', 'Warm', (C.HOT + 1) + ' to ' + C.WARM + ' away'], ['cold', 'Cold', 'More than ' + C.WARM + ' away']].forEach(function (c) {
      list.appendChild(add(el('li'), [el('b', 'is-' + c[0], c[1]), el('span', '', c[2])]));
    });
    return list;
  }
  /* what a solved number is worth, by the try it took */
  function worth() {
    var list = el('ol', 'pl-g-worth'), i, points;
    for (i = 1; i <= C.TRIES; i += 1) {
      points = C.TRIES + 1 - i;
      list.appendChild(add(el('li', '', null, { 'aria-label': NTH[i - 1] + ' guess: ' + V.many(points, 'point') }), [el('b', '', String(points)), el('span', '', NTH[i - 1])]));
    }
    return list;
  }
  function levels(points) {
    var mine = C.levelOf(points).index, list = el('ol', 'pl-g-levels');
    C.LEVELS.forEach(function (l, i) {
      list.appendChild(add(el('li', i === mine ? 'is-mine' : '', null, i === mine ? { 'aria-current': 'true' } : {}),
        [el('b', '', l[0]), i === mine ? el('em', '', 'You’re here') : null, el('span', '', i ? num(l[1]) + ' points' : 'Start here')]));
    });
    return list;
  }
  function parts(points) {
    var top = C.LEVELS[C.LEVELS.length - 1], l = C.levelOf(points);
    return [
      para('A two-minute daily game about real life in the U.S. Guess one mystery number, then make four quick picks. Everyone gets the same five, and new ones arrive at midnight your time.'),
      part('1. Guess the number', [para('You have ' + C.TRIES + ' tries. The number is a real U.S. statistic, rounded to a whole percent. After each guess we tell you to go higher or lower, and how close you are:'), clues()]),
      part('2. Make four quick picks', [para('Two states, or two things that happen in the U.S. Tap the bigger one.')]),
      part('Points', [para('The sooner you get the number, the more it’s worth. Points for getting it on your:'), worth(), para('Each right pick adds 1, so a perfect day is ' + C.BEST_DAY + '. Miss the number and you still keep your pick points.')]),
      part('Levels', [para('Your points add up for good, and you never drop a level.' + (points ? ' You have ' + V.many(points, 'point') + (l.next ? ', ' + num(l.left) + ' short of ' + l.next : '') + '.' : '')), levels(points),
        para('Even with a perfect ' + C.BEST_DAY + ' every day, ' + top[0] + ' takes ' + num(Math.ceil(top[1] / C.BEST_DAY)) + ' days.')], 'playGuideLevels'),
      part('Streaks and seasons', [para('Solve the number every day to build your streak. Miss it or skip a day and the streak starts over. Your best one stays.'), para('Each calendar year is a season. We show your average guesses next to last year’s, so you can see if your gut is getting better.')]),
      part('Hot Streak', [para('Done for the day? Keep picking until your first miss. It doesn’t change your points or level. We just remember your best run.')]),
      part('Good to know', [para('Tap Exit at the top to leave at any time. Today’s game waits right where you left it.'), para('Your record stays on this device. We don’t have a copy, so clearing your browser data deletes it.'), para('The numbers come from public sources such as the CDC and the Census Bureau, and each answer names its own. For fun, not for advice.')])
    ];
  }

  function close() {
    if (!box) return;
    if (box.close) box.close(); else box.removeAttribute('open');
  }
  /* o: { points, at: 'levels' to open there, first: true when nothing has been played yet } */
  function open(o) {
    var h = el('h2', 'pl-g-t', o.first ? 'Welcome to Gut Check' : 'How to play', { id: 'playGuideTitle', tabindex: '-1' }), x = button('pl-g-x', '✕', close), body = el('div', 'pl-g-body'), to;
    if (!box) {
      box = el('dialog', 'pl-g', null, { id: 'playGuide', 'aria-labelledby': 'playGuideTitle' });
      box.addEventListener('click', function (e) { if (e.target === box) close(); });   /* outside the window */
      document.body.appendChild(box);
    }
    x.setAttribute('aria-label', 'Close');
    box.textContent = '';
    add(box, [add(el('div', 'pl-g-in'), [add(el('header', 'pl-g-top'), [h, x]), add(body, parts(o.points)), add(el('div', 'pl-g-end'), [button('pl-btn pl-btn-main', o.first ? 'Start playing' : 'Back to the game', close)])])]);
    if (box.showModal) { if (!box.open) box.showModal(); } else box.setAttribute('open', '');
    to = o.at === 'levels' ? document.getElementById('playGuideLevels') : null;
    body.scrollTop = 0;
    if (to && to.scrollIntoView) to.scrollIntoView({ block: 'start' });
    (to || h).focus({ preventScroll: true });
  }

  window.RORPlayGuide = { open: open, close: close };
})();
