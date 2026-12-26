/* ROR Labs: Gut Check (play.html), the rules. Pure: no page, no storage and no clock of its own (the time is passed in).
   One day has one mystery number (a real percent, six tries, each answered with higher or lower and how close) and four
   quick picks (which of two is bigger). Everyone gets the same five that day; the day changes at midnight where the player is.
   A year never asks the same number twice, and subjects that are alike stay weeks apart.
   The record is the list of days as they were played; streaks, levels and yearly seasons are all worked out from it. */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.RORPlayCore = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY_MS = 86400000, FIRST_DAY = '2026-12-26';
  var TRIES = 6, PICKS = ['state', 'count', 'state', 'count'], BEST_DAY = TRIES + PICKS.length;
  var HOT = 3, WARM = 10;               /* within 3 points is hot, within 10 warm, further is cold */
  var NUMBER_GAP = 21, STATE_GAP = 12, COUNT_GAP = 5;   /* how many questions of a kind lie between two that are alike */
  var MIN_TIMES = 1.2, MAX_TIMES = 30;  /* a pair of counts closer than this is a coin toss, wider is no question */
  var PAIR_TRIES = 400;
  /* the levels, by all points ever scored (up to ten a day): the last one takes well over a year */
  var LEVELS = [['Rookie', 0], ['Prospect', 30], ['Starter', 100], ['All-Star', 300], ['MVP', 800], ['Champion', 1800], ['Hall of Famer', 3600]];
  var KEEP_DAYS = 3660, RUNS_A_DAY = 200, RUNS_KEPT = 6000, SPANS = { '1m': 1, '6m': 6, '1y': 12 };
  var DAY_KEY = /^\d{4}-\d{2}-\d{2}$/, ID = /^[a-z0-9-]{1,60}$/, STATE = /^[A-Z]{2}$/;
  var EMOJI = { hit: '🟩', hot: '🟥', warm: '🟧', cold: '🟦' };

  /* ---------------- days */
  function two(n) { return (n < 10 ? '0' : '') + n; }
  /* the calendar day where the player is */
  function dayKey(date) { return date.getFullYear() + '-' + two(date.getMonth() + 1) + '-' + two(date.getDate()); }
  function utc(key) { return Date.parse(key + 'T00:00:00Z'); }
  function shift(key, days) { return new Date(utc(key) + days * DAY_MS).toISOString().slice(0, 10); }
  function dayOfYear(key) { return Math.round((utc(key) - utc(key.slice(0, 4) + '-01-01')) / DAY_MS); }
  function puzzleNo(key) { return Math.max(1, Math.round((utc(key) - utc(FIRST_DAY)) / DAY_MS) + 1); }
  function msToMidnight(date) { return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1).getTime() - date.getTime(); }

  /* a small seeded generator (xmur3 + mulberry32): the same text gives the same numbers on every device */
  function rng(text) {
    var h = 1779033703 ^ text.length, i;
    for (i = 0; i < text.length; i += 1) { h = Math.imul(h ^ text.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
    var a = (Math.imul(h ^ (h >>> 16), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(list, rand) {
    var out = list.slice(), i, j, keep;
    for (i = out.length - 1; i > 0; i -= 1) { j = Math.floor(rand() * (i + 1)); keep = out[i]; out[i] = out[j]; out[j] = keep; }
    return out;
  }

  /* ---------------- what makes a fair pick */
  function times(a, b) { return Math.max(a, b) / Math.min(a, b); }
  function fairCounts(a, b) {
    var r = times(a.value, b.value);
    return a.id !== b.id && r >= MIN_TIMES && r <= MAX_TIMES && a.within.indexOf(b.id) < 0 && b.within.indexOf(a.id) < 0;
  }
  /* gap: the distance at which the two states' margins of error can no longer meet (tools/us/build-play.js) */
  function fairStates(topic, a, b) { return a !== b && Math.abs(topic.v[a] - topic.v[b]) >= topic.gap; }

  /* gives subjects in a shuffled round, again and again, holding back any that is like one of the last `gap` given */
  function wheel(items, gap, rand) {
    var queue = [], recent = [];
    function fits(item, blocked) { return recent.indexOf(item.subj) < 0 && !blocked[item.subj]; }
    function find(blocked, usable) {
      for (var i = 0; i < queue.length; i += 1) { if (usable(queue[i]) && fits(queue[i], blocked)) return i; }
      return -1;
    }
    return function next(blocked, usable) {
      var at = find(blocked, usable), item;
      if (at < 0) { queue = queue.filter(usable).concat(shuffled(items.filter(usable), rand)); at = find(blocked, usable); }
      if (at < 0) at = Math.max(0, queue.findIndex(usable));   /* a bank too small to keep its distance */
      item = queue.splice(at, 1)[0];
      recent.push(item.subj);
      if (recent.length > gap) recent.shift();
      return item;
    };
  }

  function statePair(topic, rand, used) {
    var names = Object.keys(topic.v), i, a, b, id, spare = null;
    for (i = 0; i < PAIR_TRIES; i += 1) {
      a = names[Math.floor(rand() * names.length)]; b = names[Math.floor(rand() * names.length)];
      if (!fairStates(topic, a, b)) continue;
      id = topic.k + ':' + [a, b].sort().join('-');
      spare = { t: 's', k: topic.k, a: a, b: b };
      if (!used[id]) { used[id] = true; return spare; }
    }
    return spare;
  }
  function countPairs(counts) {
    var out = [], i, j;
    for (i = 0; i < counts.length; i += 1) for (j = i + 1; j < counts.length; j += 1) { if (fairCounts(counts[i], counts[j])) out.push([counts[i], counts[j]]); }
    return out;
  }
  /* pairs in shuffled order; a count stays COUNT_GAP pairs away from its last turn */
  function pairWheel(counts, rand) {
    var all = countPairs(counts), queue = [], recent = [];
    return function next() {
      var at = -1, pair, i;
      if (!queue.length) queue = shuffled(all, rand);
      for (i = 0; i < queue.length && at < 0; i += 1) { if (recent.indexOf(queue[i][0].id) < 0 && recent.indexOf(queue[i][1].id) < 0) at = i; }
      pair = queue.splice(Math.max(0, at), 1)[0];
      recent.push(pair[0].id, pair[1].id);
      while (recent.length > COUNT_GAP * 2) recent.shift();
      return rand() < 0.5 ? { t: 'c', a: pair[0].id, b: pair[1].id } : { t: 'c', a: pair[1].id, b: pair[0].id };
    };
  }

  /* every day of one year: [{ n: id of the number, p: [four picks] }] */
  var kept = { data: null, year: null, days: null };
  function yearOf(data, year) {
    if (kept.data === data && kept.year === year) return kept.days;
    var rand = rng('gut:' + year), left = {}, topics = [], used = {}, days = [], total = dayOfYear(year + '-12-31') + 1, d;
    data.numbers.forEach(function (n) { if (!left[n.topic]) { left[n.topic] = []; topics.push({ k: n.topic, subj: n.subj }); } left[n.topic].push(n.id); });
    topics.forEach(function (t) { left[t.k] = shuffled(left[t.k], rand); });
    var number = wheel(topics, NUMBER_GAP, rand), state = wheel(data.states, STATE_GAP, rand), count = pairWheel(data.counts, rand);
    function open(t) { return left[t.k].length > 0; }
    function any() { return true; }
    for (d = 0; d < total; d += 1) {
      var topic = number({}, open), today = {}, picks = [];
      today[topic.subj] = true;
      PICKS.forEach(function (kind) {
        if (kind === 'count') { picks.push(count()); return; }
        var s = state(today, any);
        today[s.subj] = true;
        picks.push(statePair(s, rand, used));
      });
      days.push({ n: left[topic.k].pop(), p: picks });
    }
    kept = { data: data, year: year, days: days };
    return days;
  }
  function dailySet(data, key) { return yearOf(data, key.slice(0, 4))[dayOfYear(key)]; }

  /* Hot Streak: any fair pick, never the pair just shown */
  function nextPick(data, rand, last) {
    var pick, i;
    for (i = 0; i < PAIR_TRIES; i += 1) {
      if (rand() < 0.5) pick = statePair(data.states[Math.floor(rand() * data.states.length)], rand, {});
      else {
        var a = data.counts[Math.floor(rand() * data.counts.length)], b = data.counts[Math.floor(rand() * data.counts.length)];
        pick = fairCounts(a, b) ? { t: 'c', a: a.id, b: b.id } : null;
      }
      if (pick && !(last && pick.t === last.t && pick.k === last.k && [pick.a, pick.b].sort().join() === [last.a, last.b].sort().join())) return pick;
    }
    return pick || last;
  }

  /* ---------------- answering */
  function whole(value) { return Math.round(value); }
  function heat(guess, answer) {
    var off = Math.abs(guess - answer);
    return off === 0 ? 'hit' : off <= HOT ? 'hot' : off <= WARM ? 'warm' : 'cold';
  }
  /* what the guesses so far leave open */
  function bounds(guesses, answer) {
    var lo = 0, hi = 100;
    guesses.forEach(function (g) { if (g < answer) lo = Math.max(lo, g + 1); else if (g > answer) hi = Math.min(hi, g - 1); else { lo = g; hi = g; } });
    return { lo: lo, hi: hi };
  }
  function solved(n) { return !!n && n.g[n.g.length - 1] === n.v; }
  function numberDone(day) { return !!day && !!day.n && (solved(day.n) || day.n.g.length >= TRIES); }
  function dayDone(day) { return numberDone(day) && day.p.length >= PICKS.length; }
  /* six points for the number in one try down to one in six, none for a miss, and one for each pick */
  function pointsOf(day) {
    var number = day.n && solved(day.n) ? TRIES + 1 - day.n.g.length : 0;
    return number + day.p.reduce(function (sum, p) { return sum + p.r; }, 0);
  }

  /* ---------------- the record: what one device keeps. Read back as untrusted text, so every part is checked */
  function emptyRecord() { return { v: 1, best: 0, days: {}, runs: {} }; }
  function int(n, max) { return Number.isInteger(n) && n >= 0 && n <= max; }
  function text(pattern, v) { return typeof v === 'string' && pattern.test(v); }
  function cleanPick(p) {
    if (!p || typeof p !== 'object' || (p.p !== 'a' && p.p !== 'b') || (p.r !== 0 && p.r !== 1)) return null;
    if (p.t === 's' && text(ID, p.k) && text(STATE, p.a) && text(STATE, p.b)) return { t: 's', k: p.k, a: p.a, b: p.b, p: p.p, r: p.r };
    if (p.t === 'c' && text(ID, p.a) && text(ID, p.b)) return { t: 'c', a: p.a, b: p.b, p: p.p, r: p.r };
    return null;
  }
  function cleanDay(d) {
    if (!d || typeof d !== 'object' || !d.n || typeof d.n !== 'object' || !text(ID, d.n.i) || !int(d.n.v, 100) || !Array.isArray(d.n.g)) return null;
    var g = d.n.g.slice(0, TRIES), p = Array.isArray(d.p) ? d.p.slice(0, PICKS.length).map(cleanPick) : [];
    if (!g.length || !g.every(function (x) { return int(x, 100); }) || p.indexOf(null) >= 0) return null;
    return { n: { i: d.n.i, v: d.n.v, g: g }, p: p };
  }
  function cleanDays(days) {
    var out = {};
    if (!days || typeof days !== 'object') return out;
    Object.keys(days).filter(isDay).sort().slice(-KEEP_DAYS).forEach(function (k) { var d = cleanDay(days[k]); if (d) out[k] = d; });
    return out;
  }
  /* the newest days are kept whole until the number kept in all is reached; the days before that are let go */
  function cleanRuns(runs) {
    var out = {}, total = 0, full = false;
    if (!runs || typeof runs !== 'object') return out;
    Object.keys(runs).filter(isDay).sort().reverse().forEach(function (k) {
      var list = Array.isArray(runs[k]) ? runs[k].slice(0, RUNS_A_DAY).map(cleanPick).filter(Boolean) : [];
      if (full || !list.length) return;
      if (total + list.length > RUNS_KEPT) { full = true; return; }
      total += list.length;
      out[k] = list;
    });
    return out;
  }
  function parse(stored) { try { return JSON.parse(stored); } catch (e) { return null; } }
  function read(stored) {
    var raw = parse(stored);
    if (!raw || typeof raw !== 'object' || raw.v !== 1) return emptyRecord();
    return { v: 1, best: int(raw.best, 1e5) ? raw.best : 0, days: cleanDays(raw.days), runs: cleanRuns(raw.runs) };
  }
  /* written by a later version of this page: it must not be read as empty and then written over */
  function isNewer(stored) { var raw = parse(stored); return !!raw && typeof raw === 'object' && Number.isInteger(raw.v) && raw.v > 1; }

  /* later days stay (a trip west, or a clock that was ahead). When there are too many, the oldest goes, never the day just played */
  function withDay(record, key, day) {
    var days = Object.assign({}, record.days), keys;
    days[key] = day;
    keys = Object.keys(days).sort().filter(function (k) { return k !== key; });
    keys.slice(0, Math.max(0, keys.length + 1 - KEEP_DAYS)).forEach(function (k) { delete days[k]; });
    return Object.assign({}, record, { days: days });
  }
  /* each gives a new record, or the same one when the day takes no such answer any more */
  function withGuess(record, key, id, answer, guess) {
    var day = record.days[key] || { n: { i: id, v: answer, g: [] }, p: [] };
    if (numberDone(day)) return record;
    return withDay(record, key, { n: { i: day.n.i, v: day.n.v, g: day.n.g.concat([guess]) }, p: day.p });
  }
  function withPick(record, key, pick) {
    var day = record.days[key];
    if (!numberDone(day) || day.p.length >= PICKS.length) return record;
    return withDay(record, key, { n: day.n, p: day.p.concat([pick]) });
  }
  function withRun(record, key, pick, length) {
    var runs = Object.assign({}, record.runs), list = runs[key] || [];
    if (list.length < RUNS_A_DAY) runs[key] = list.concat([pick]);
    return Object.assign({}, record, { best: Math.max(record.best, length), runs: cleanRuns(runs) });
  }

  /* two copies of one record that went on apart (a save failed while another window wrote): the fuller of each day is kept */
  function merge(a, b) {
    function size(d) { return d ? (d.n ? d.n.g.length + d.p.length : d.length) : 0; }
    function fuller(x, y) { var out = Object.assign({}, x); Object.keys(y).forEach(function (k) { if (size(y[k]) > size(x[k])) out[k] = y[k]; }); return out; }
    return { v: 1, best: Math.max(a.best, b.best), days: cleanDays(fuller(a.days, b.days)), runs: cleanRuns(fuller(a.runs, b.runs)) };
  }

  /* ---------------- what the days add up to */
  function mean(sum, n) { return n ? Math.round(sum / n * 10) / 10 : null; }
  /* played: days whose number was finished. avg: mean tries, a miss counting as seven. streak: days in a row solved, up to
     today or, while today is still open, up to yesterday */
  function stats(record, today) {
    var keys = Object.keys(record.days).filter(function (k) { return k <= today && numberDone(record.days[k]); }).sort();
    var out = { played: keys.length, solved: 0, percent: 0, streak: 0, best: 0, spread: [0, 0, 0, 0, 0, 0], missed: 0, avg: null, points: 0 }, run = 0, tries = 0, last = null;
    Object.keys(record.days).forEach(function (k) { if (k <= today) out.points += pointsOf(record.days[k]); });
    keys.forEach(function (k) {
      var n = record.days[k].n;
      if (solved(n)) { out.solved += 1; out.spread[n.g.length - 1] += 1; tries += n.g.length; run = last === shift(k, -1) ? run + 1 : 1; last = k; }
      else { out.missed += 1; tries += TRIES + 1; run = 0; last = null; }
      out.best = Math.max(out.best, run);
    });
    out.streak = last === today || (last === shift(today, -1) && !numberDone(record.days[today])) ? run : 0;
    out.percent = keys.length ? Math.round(out.solved / keys.length * 100) : 0;
    out.avg = mean(tries, keys.length);
    return out;
  }
  function levelOf(points) {
    var i = 0;
    while (i + 1 < LEVELS.length && points >= LEVELS[i + 1][1]) i += 1;
    var next = LEVELS[i + 1] || null;
    return { index: i, name: LEVELS[i][0], next: next && next[0], left: next ? next[1] - points : 0, share: next ? (points - LEVELS[i][1]) / (next[1] - LEVELS[i][1]) : 1 };
  }
  /* one line a year, the newest first */
  function seasons(record, today) {
    var years = {};
    Object.keys(record.days).forEach(function (k) { if (k <= today) (years[k.slice(0, 4)] = years[k.slice(0, 4)] || {})[k] = record.days[k]; });
    return Object.keys(years).sort().reverse().map(function (y) {
      var s = stats({ days: years[y] }, today);
      return { year: Number(y), played: s.played, percent: s.percent, avg: s.avg, points: s.points };
    });
  }

  /* what is passed on: the shape of the day, never its numbers */
  function shareText(day, no, streak) {
    var rows = day.n.g.map(function (g) { return EMOJI[heat(g, day.n.v)] + (g < day.n.v ? '⬆️' : g > day.n.v ? '⬇️' : ''); });
    return 'Gut Check No. ' + no + '  ' + (solved(day.n) ? day.n.g.length : 'X') + '/' + TRIES + (streak > 1 ? '  🔥' + streak : '') + '\n' +
      rows.join('\n') + '\nPicks ' + day.p.map(function (p) { return p.r ? '✅' : '❌'; }).join('') + '\nhttps://staywith.tech/play.html';
  }

  /* ---------------- looking back: a period of days */
  function isDay(key) { return text(DAY_KEY, key) && !isNaN(utc(key)) && new Date(utc(key)).toISOString().slice(0, 10) === key; }
  /* the same date n months earlier, or that month's last day when it has no such date */
  function monthsBefore(key, n) {
    var first = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 - n, 1));
    var last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(Number(key.slice(8, 10)), last))).toISOString().slice(0, 10);
  }
  function span(kind, today) { return SPANS[kind] ? { from: shift(monthsBefore(today, SPANS[kind]), 1), to: today } : null; }
  /* two dates set by hand: in order, and not past today. null when they are not two days of the calendar */
  function spanBetween(a, b, today) {
    if (!isDay(a) || !isDay(b)) return null;
    var from = a <= b ? a : b, to = a <= b ? b : a;
    return from > today ? null : { from: from, to: to > today ? today : to };
  }
  function history(record, from, to) {
    var keys = {};
    Object.keys(record.days).concat(Object.keys(record.runs)).forEach(function (k) { if (k >= from && k <= to) keys[k] = true; });
    return Object.keys(keys).sort().reverse().map(function (k) { return { key: k, day: record.days[k] || null, runs: record.runs[k] || [] }; });
  }
  function tally(list) {
    var t = { numbers: 0, solved: 0, tries: 0, picks: 0, right: 0, points: 0, avg: null };
    list.forEach(function (d) {
      if (d.day) {
        t.points += pointsOf(d.day);
        if (numberDone(d.day)) { t.numbers += 1; if (solved(d.day.n)) { t.solved += 1; t.tries += d.day.n.g.length; } else t.tries += TRIES + 1; }
      }
      (d.day ? d.day.p : []).concat(d.runs).forEach(function (p) { t.picks += 1; t.right += p.r; });
    });
    t.avg = mean(t.tries, t.numbers);
    return t;
  }

  return {
    TRIES: TRIES, PICKS: PICKS, BEST_DAY: BEST_DAY, KEEP_DAYS: KEEP_DAYS, RUNS_A_DAY: RUNS_A_DAY, RUNS_KEPT: RUNS_KEPT, LEVELS: LEVELS, HOT: HOT, WARM: WARM,
    dayKey: dayKey, shift: shift, puzzleNo: puzzleNo, msToMidnight: msToMidnight, rng: rng, times: times, fairCounts: fairCounts, fairStates: fairStates,
    dailySet: dailySet, nextPick: nextPick, whole: whole, heat: heat, bounds: bounds, solved: solved, numberDone: numberDone, dayDone: dayDone, pointsOf: pointsOf,
    emptyRecord: emptyRecord, read: read, isNewer: isNewer, withGuess: withGuess, withPick: withPick, withRun: withRun, merge: merge,
    stats: stats, levelOf: levelOf, seasons: seasons, shareText: shareText, span: span, spanBetween: spanBetween, history: history, tally: tally
  };
});
