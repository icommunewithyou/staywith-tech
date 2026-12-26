/* Builds the statistics of Gut Check (site/play.html) into site/assets/play-data.js from tools/us/play/:
     topics.json   the subjects: which row of a captured table each is read from, and its wording
     brfss-, nhis-, acs-<year>.json   the captured tables (tools/us/fetch-play.js)
     shares.json   single national shares, each opened and read at its source (docs/play-stat-sources.md)
     counts.json   yearly counts for "Which happened more?", read the same way
   The page gets the bank folded (one line a subject with its values) and unfolds it as it loads.
   The order of a year hangs on the whole bank: change one entry and that year's days move, so numbers already asked
   may come again. The build pins this year and the next (order-lock.json) and refuses a bank that moves a pinned year.
   node tools/us/build-play.js              writes the file (and pins a year that has no pin yet)
   node tools/us/build-play.js --check      exits 1 if the file on disk differs
   node tools/us/build-play.js --repin      pins both years again: only before release, or knowing the above */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const DIR = path.join(__dirname, 'play');
const OUT = path.join(ROOT, 'site/assets/play-data.js');
const LOCK = path.join(DIR, 'order-lock.json');
const Core = require('../../site/assets/ror-play-core.js');
const { YEAR } = require('./fetch-play.js');

const AREAS = { M1: 'Health', M2: 'Accidents', M3: 'Driving', M4: 'Money', M5: 'Home', M6: 'Crime', M7: 'Disaster', M8: 'Mind', M9: 'Legal' };
const ORGS = { brfss: 'CDC, Behavioral Risk Factor Surveillance System', nhis: 'CDC/NCHS, National Health Interview Survey', acs: 'U.S. Census Bureau, American Community Survey' };
const STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'Washington, D.C.', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming' };
const FIPS = { '01': 'AL', '02': 'AK', '04': 'AZ', '05': 'AR', '06': 'CA', '08': 'CO', '09': 'CT', 10: 'DE', 11: 'DC', 12: 'FL', 13: 'GA', 15: 'HI', 16: 'ID', 17: 'IL', 18: 'IN', 19: 'IA', 20: 'KS', 21: 'KY', 22: 'LA', 23: 'ME', 24: 'MD', 25: 'MA', 26: 'MI', 27: 'MN', 28: 'MS', 29: 'MO', 30: 'MT', 31: 'NE', 32: 'NV', 33: 'NH', 34: 'NJ', 35: 'NM', 36: 'NY', 37: 'NC', 38: 'ND', 39: 'OH', 40: 'OK', 41: 'OR', 42: 'PA', 44: 'RI', 45: 'SC', 46: 'SD', 47: 'TN', 48: 'TX', 49: 'UT', 50: 'VT', 51: 'VA', 53: 'WA', 54: 'WV', 55: 'WI', 56: 'WY' };
/* the groups the national survey is asked about, and how each is named in a question */
const GROUPS = { Total: ['all', 'U.S. adults'], Female: ['women', 'U.S. women'], Male: ['men', 'U.S. men'], '18-44 years': ['18-44', 'U.S. adults 18 to 44'], '45-64 years': ['45-64', 'U.S. adults 45 to 64'], '65-74 years': ['65-74', 'U.S. adults 65 to 74'], '75 years and over': ['75-up', 'U.S. adults 75 and older'] };
/* a share nearer to nothing or to everything than this is no fun to guess */
const LOWEST = 5, HIGHEST = 95, MIN_GAP = 3, TO_95 = 1.96 / 1.645, MIN_PAIRS = 60;

const json = f => JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8'));
const round1 = n => Math.round(n * 10) / 10;
const askable = v => v >= LOWEST && v <= HIGHEST;

/* one share of a census table with its margin of error at 95%, both in points */
function acsShare(row, num, den) {
  const at = c => Number(c.replace('-', '')) - 1, sign = c => (c[0] === '-' ? -1 : 1);
  const sum = cols => cols.reduce((s, c) => s + sign(c) * row[0][at(c)], 0);
  const moe = cols => Math.sqrt(cols.reduce((s, c) => s + Math.pow(row[1][at(c)], 2), 0));
  const whole = sum(den), p = sum(num) / whole, inside = Math.pow(moe(num), 2) - p * p * Math.pow(moe(den), 2);
  return { value: p * 100, moe: Math.sqrt(inside >= 0 ? inside : Math.pow(moe(num), 2)) / whole * 100 * TO_95 };
}

/* a subject with its values by place or group: { v, us, gap } */
function valuesOf(t, tables) {
  const v = {}, half = {};
  if (t.src === 'nhis') {
    const rows = tables.nhis.rows[t.row];
    if (!rows) throw new Error('no row ' + t.row);
    rows.filter(r => t.who === 'U.S. adults' || r[0] === 'Total').forEach(r => { v[GROUPS[r[0]][0]] = r[1]; });
    return { v };
  }
  if (t.src === 'brfss') {
    const rows = tables.brfss.rows[t.row];
    if (!rows) throw new Error('no row ' + t.row);
    rows.forEach(r => { v[r[0]] = round1(r[1]); half[r[0]] = (r[3] - r[2]) / 2; });
    return { v, gap: gapOf(half) };
  }
  const rows = tables.acs.rows[t.table];
  let us;
  Object.keys(rows).forEach(f => {
    const s = acsShare(rows[f], t.num, t.den);
    if (f === 'US') { us = round1(s.value); return; }
    v[FIPS[f]] = round1(s.value); half[FIPS[f]] = s.moe;
  });
  return { v, us, gap: gapOf(half) };
}
/* two states this far apart have margins of error that cannot meet, whichever two they are */
function gapOf(half) { return Math.max(MIN_GAP, Math.ceil(2 * Math.max(...Object.values(half)) * 10) / 10); }

/* the bank as the page unfolds it. It runs in the page too (its text goes into play-data.js), so it stays plain */
function unfold(d) {
  var numbers = [], states = [];
  function add(t, id, who, place, value) {
    numbers.push({ id: id, topic: t.k, subj: t.s, area: t.a, ask: 'What percent of ' + who + ' ' + t.d + '?', who: who, note: t.n + (place ? ', ' + place : ''), value: value, org: d.orgs[t.o], year: t.y });
  }
  d.topics.forEach(function (t) {
    Object.keys(t.v).forEach(function (g) {
      var national = t.o === 'nhis';
      if (t.v[g] < d.lowest || t.v[g] > d.highest) return;
      if (national) add(t, t.k + '-' + g, t.w === 'U.S. adults' ? d.groups[g] : t.w, g === 'all' ? '' : d.groups[g].replace('U.S. ', ''), t.v[g]);
      else add(t, t.k + '-' + g.toLowerCase(), t.w + ' in ' + d.places[g], d.places[g], t.v[g]);
    });
    if (t.us !== undefined && t.us >= d.lowest && t.us <= d.highest) add(t, t.k + '-us', t.w + ' in the U.S.', 'U.S.', t.us);
    if (t.h) states.push({ k: t.k, subj: t.s, area: t.a, where: t.h, note: t.n, gap: t.g, v: t.v, org: d.orgs[t.o], year: t.y });
  });
  d.shares.forEach(function (s) {
    numbers.push({ id: 'f-' + s.k, topic: 'f-' + s.k, subj: s.s, area: s.a, ask: 'What percent of ' + s.w + ' ' + s.d + '?', who: s.w, note: s.n, value: s.v, org: s.o, year: s.y });
  });
  return { areas: d.areas, places: d.places, numbers: numbers, states: states, counts: d.counts };
}

function httpsUrl(u) { return /^https:\/\/[^\s"]+$/.test(u || ''); }
function year(y) { return Number.isInteger(y) && y >= 2019 && y <= 2100; }
function shareProblems(s) {
  const out = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s.k || '')) out.push('bad key');
  if (!AREAS[s.area]) out.push('unknown area');
  if (typeof s.value !== 'number' || !askable(s.value)) out.push('value is not between ' + LOWEST + ' and ' + HIGHEST);
  if (!s.who || s.who.length > 60 || !s.verb || s.verb.length > 110 || /\?/.test(s.verb)) out.push('who and verb make the question');
  if (!s.note || !s.org || !s.where || !year(s.year) || !httpsUrl(s.url)) out.push('note, org, where, year and url are needed');
  return out.map(p => 'share ' + s.k + ': ' + p);
}
function countProblems(c, keys) {
  const out = [];
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.id || '')) out.push('bad id');
  if (!AREAS[c.area]) out.push('unknown area');
  if (!Number.isInteger(c.value) || c.value < 1) out.push('a count is a whole number');
  if (!c.name || c.name.length > 42) out.push('name is short');
  if (!c.text || !c.unit || !c.org || !c.where || !year(c.year) || !httpsUrl(c.url)) out.push('text, unit, org, where, year and url are needed');
  if (!Array.isArray(c.within) || c.within.some(w => !keys.includes(w))) out.push('within names no count');
  return out.map(p => 'count ' + c.id + ': ' + p);
}

function build() {
  const tables = { brfss: json('brfss-' + YEAR.brfss + '.json'), nhis: json('nhis-' + YEAR.nhis + '.json'), acs: json('acs-' + YEAR.acs + '.json') };
  const topics = json('topics.json').topics, shares = json('shares.json').shares, counts = json('counts.json').counts;
  const bad = shares.flatMap(shareProblems).concat(counts.flatMap(c => countProblems(c, counts.map(x => x.id))));
  [topics.map(t => t.k), shares.map(s => s.k), counts.map(c => c.id)].forEach(ids => ids.forEach((id, i) => { if (ids.indexOf(id) !== i) bad.push(id + ': twice'); }));
  const folded = topics.map(t => {
    if (!AREAS[t.area] || !t.who || !t.verb || !t.note) bad.push(t.k + ': area, who, verb and note are needed');
    const r = valuesOf(t, tables), out = { k: t.k, s: t.subj, a: t.area, o: t.src, y: YEAR[t.src], w: t.who, d: t.verb, n: t.note };
    if (t.where) {
      const names = Object.keys(r.v), pairs = names.reduce((n, a) => n + names.filter(b => a < b && Core.fairStates({ v: r.v, gap: r.gap }, a, b)).length, 0);
      if (pairs >= MIN_PAIRS) Object.assign(out, { h: t.where, g: r.gap }); else process.stderr.write(t.k + ': only ' + pairs + ' fair pairs of states, so it is not a pick\n');
    }
    return Object.assign(out, r.us === undefined ? {} : { us: r.us }, { v: r.v });
  });
  if (bad.length) throw new Error('statistics refused:\n' + bad.join('\n'));
  const data = {
    areas: AREAS, places: STATES, orgs: ORGS, groups: Object.fromEntries(Object.values(GROUPS)), lowest: LOWEST, highest: HIGHEST, topics: folded,
    shares: shares.map(s => ({ k: s.k, s: s.subj || s.k, a: s.area, w: s.who, d: s.verb, n: s.note, v: s.value, o: s.org, y: s.year })),
    counts: counts.map(c => ({ id: c.id, name: c.name, text: c.text, value: c.value, unit: c.unit, area: c.area, org: c.org, year: c.year, within: c.within, about: !!c.estimate }))
  };
  return {
    text: '/* ROR Labs: the statistics of Gut Check. Generated by tools/us/build-play.js. Do not edit by hand. */\n' +
      '(function(root,data){if(typeof module==="object"&&module.exports){module.exports=data;}else{root.RORPlayData=data;}})(typeof self!=="undefined"?self:this,(' +
      unfold.toString() + ')(' + JSON.stringify(data) + '));\n',
    data: unfold(data)
  };
}

/* ---------------- the pinned order of a year */
function digest(data, y) {
  const hash = crypto.createHash('sha256');
  for (let k = y + '-01-01'; k.slice(0, 4) === String(y); k = Core.shift(k, 1)) hash.update(JSON.stringify(Core.dailySet(data, k)));
  return hash.digest('hex');
}
function pin(data, thisYear, again) {
  const was = fs.existsSync(LOCK) && !again ? json('order-lock.json').years : {}, years = {};
  [thisYear, thisYear + 1].forEach(y => { years[y] = was[y] || digest(data, y); });
  return years;
}

if (require.main === module) {
  const built = build(), check = process.argv.includes('--check'), thisYear = new Date().getFullYear();
  const years = pin(built.data, thisYear, process.argv.includes('--repin')), moved = Object.keys(years).filter(y => years[y] !== digest(built.data, Number(y)));
  if (moved.length) { process.stderr.write('the days of ' + moved.join(', ') + ' would change; see the top of tools/us/build-play.js\n'); process.exit(1); }
  if (check) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, 'utf8') !== built.text) { process.stderr.write('play-data.js is out of date: run node tools/us/build-play.js\n'); process.exit(1); }
  } else {
    fs.writeFileSync(LOCK, JSON.stringify({ note: 'The order of each year, pinned by tools/us/build-play.js: a digest of every day. Do not edit by hand.', years }, null, 2) + '\n');
    fs.writeFileSync(OUT, built.text);
    process.stdout.write('play-data.js: ' + built.data.numbers.length + ' numbers, ' + built.data.states.length + ' state subjects, ' + built.data.counts.length + ' counts, ' + Math.round(built.text.length / 1024) + ' KB\n');
  }
}
module.exports = { build, unfold, acsShare, gapOf, digest, shareProblems, countProblems, LOCK, STATES };
