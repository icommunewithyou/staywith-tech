/* ROR Labs — visitors by group (2026-12-07). A score result is put in groups: country, 시·도 or U.S. state (or none), the
   시·군·구 ("서울특별시 중구") or U.S. county (its FIPS code), or none, age in years and
   its 10-year band, the risk index as a whole number and its score band, the type that costs most, and the band of each
   of the 9 risk types. The 9 type indices themselves are dropped here. Groups are kept as counts of each combination,
   so any of them can be combined later, and ages and scores can be asked for exactly or as a range (visits.js).
   The saved scores (scores.json) can be grouped the same way, but they hold only the 10-year age band. */
'use strict';

const AGES = ['15-24', '25-34', '35-44', '45-54', '55-64', '65-74', '75-84', '85+'];
/* the bands of scores saved before 2026-12-26; still read, as the years of age are not known */
const PAST_AGES = ['10-19', '20-29', '30-39', '40-49', '50-59', '60-69', '70+'];
const MODS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
/* c country, r region (시·도 or state), d district (시·군·구 or county), a age band, g score band, t the type that costs most,
   then each type's band */
const DIMS = ['c', 'r', 'd', 'a', 'g', 't'].concat(MODS);
/* age in years and the risk index as a whole number: asked for exactly or as a range */
const NUMS = ['age', 's'];
/* the order of the values in a stored key. Only ever added to at the end, so a key stored before a value was added
   still reads (the missing value is unknown). */
const KEY_FIELDS = ['c', 'r', 'a', 'g', 't'].concat(MODS, ['age', 's', 'd']);
const COUNTRY = /^[A-Z]{2}$/;
/* a region is kept only when it is one of its country's known names (the engine's 17 시·도, the U.S. states), and a county
   only when it is a known county of that state; anything else, or none, is kept as unknown, so nobody can fill the lists
   with names of their own */
const NO_REGION = '?';
const own = (o, k) => !!o && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const MAX_INDEX = 100000;
const MIN_AGE = 10, MAX_AGE = 120;
/* in a small area (a 시·군·구 or county) fewer people than this are hidden ("가림", "hidden"), so that a cell never shows
   one person's age or score */
const MIN_CELL = 5;

const finite = (x) => typeof x === 'number' && isFinite(x);
const ageOk = (x) => Number.isInteger(x) && x >= MIN_AGE && x <= MAX_AGE;

/* ten-year bands, the same as the engine's ageBand */
function bandOfAge(age) { return age < 25 ? '15-24' : age < 35 ? '25-34' : age < 45 ? '35-44' : age < 55 ? '45-54' : age < 65 ? '55-64' : age < 75 ? '65-74' : age < 85 ? '75-84' : '85+'; }

function median(pairs) {
  /* pairs: [value, how many], sorted by value */
  const total = pairs.reduce((s, p) => s + p[1], 0);
  if (!total) return null;
  let seen = 0;
  for (const [v, c] of pairs) { seen += c; if (seen * 2 >= total) return v; }
  return null;
}

/* deps: gradeOf(index) → band name, weightsOf(country) → { M1..M9: weight } (the engine's); optional:
   regions { country: [known region names] } and districts { country: { code: [name, region, label?] } }. Without them
   every region or district is unknown (see koreaPlaces and usPlaces below). */
function make(deps) {
  const d = deps || {};
  if (typeof d.gradeOf !== 'function' || typeof d.weightsOf !== 'function') throw new Error('visit-groups: gradeOf and weightsOf are needed');
  const known = {};
  Object.keys(d.regions || {}).forEach(c => { if (Array.isArray(d.regions[c])) known[c] = new Set(d.regions[c]); });
  const districts = d.districts || {};
  const regionOf = (country, region) => (known[country] && known[country].has(region) ? region : NO_REGION);
  function districtOf(country, region, district) {
    const list = own(districts, country) ? districts[country] : null;
    if (region === NO_REGION || !own(list, district) || !Array.isArray(list[district]) || list[district][1] !== region) return NO_REGION;
    return district;
  }
  /* for the page: the district's name ("Kings, NY", "서울특별시 중구") and its region */
  function districtLabel(country, code) {
    const list = own(districts, country) ? districts[country] : null;
    const e = own(list, code) && Array.isArray(list[code]) ? list[code] : null;
    return e ? { name: e[2] || e[0] + ', ' + e[1], r: e[1] } : { name: code, r: NO_REGION };
  }

  /* raw: { country, region, district (optional), age (years) or age_band, idx, mi: { M1..M9 } } → the groups, or null
     when anything is strange.
     A visitor sends its age; a saved score has only the band (age: null). */
  function group(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const { country, region, idx, mi } = raw;
    if (typeof country !== 'string' || !COUNTRY.test(country)) return null;
    let age = null, band;
    if (raw.age !== undefined) { if (!ageOk(raw.age)) return null; age = raw.age; band = bandOfAge(age); }
    else { band = raw.age_band; if (AGES.indexOf(band) < 0 && PAST_AGES.indexOf(band) < 0) return null; }
    if (typeof region !== 'string') return null;
    if (raw.district !== undefined && typeof raw.district !== 'string') return null;
    if (!finite(idx) || idx <= 0 || idx > MAX_INDEX || !mi || typeof mi !== 'object') return null;
    const w = d.weightsOf(country) || {};
    const r = regionOf(country, region);
    /* the band is read from the rounded score, so that a score and its band always agree (49.6 is score 50, band of 50) */
    const score = Math.round(idx);
    const out = { c: country, r, d: districtOf(country, r, raw.district), a: band, g: d.gradeOf(score), t: null, age, s: score };
    let top = -1;
    for (const k of MODS) {
      const v = mi[k];
      if (!finite(v) || v < 0 || v > MAX_INDEX || !(w[k] > 0)) return null;
      /* each type on the total's scale (its index ÷ its weight), so the same bands read the same way */
      out[k] = d.gradeOf(v / w[k]);
      if (v > top) { top = v; out.t = k; }
    }
    return out;
  }

  const keyOf = (g) => KEY_FIELDS.map(k => (g[k] === null ? '' : g[k])).join('|');
  function fromKey(key) {
    const p = key.split('|'), g = {};
    KEY_FIELDS.forEach((k, i) => {
      if (NUMS.indexOf(k) >= 0) g[k] = p[i] === '' || p[i] === undefined ? null : +p[i];
      else g[k] = p[i] === undefined ? NO_REGION : p[i];
    });
    /* a key stored under a former band is read under today's, from the years of age kept beside it */
    if (ageOk(g.age)) g.a = bandOfAge(g.age);
    return g;
  }

  /* a saved score record (server.js: index_total, index_modules, ck "country|age band|region|occ"); the region is a state,
     or the code of a county, which names its state */
  function fromScore(rec) {
    if (!rec || typeof rec.ck !== 'string') return null;
    const [country, band, region] = rec.ck.split('|');
    const list = own(districts, country) ? districts[country] : null, county = own(list, region) && Array.isArray(list[region]) ? list[region] : null;
    const place = county ? { region: county[1], district: region } : { region: region || '' };
    return group({ country, ...place, age_band: band, idx: rec.index_total, mi: rec.index_modules });
  }

  /* ranges: { age: [from, to], s: [from, to] }, both ends included; one number for both ends asks for it exactly */
  function checkRanges(ranges) {
    const r = ranges || {};
    for (const k of Object.keys(r)) {
      const v = r[k];
      if (NUMS.indexOf(k) < 0 || !Array.isArray(v) || v.length !== 2 || !v.every(x => Number.isInteger(x) && x >= 0 && x <= MAX_INDEX) || v[0] > v[1]) throw new Error('range: ' + k);
    }
    return r;
  }

  /* rows: [{ g, n }]; filter: { dim: value }; ranges as above — how many match, how the matching ones spread on every
     dimension, and the lowest, middle and highest age and score among them */
  function count(rows, filter, ranges) {
    const f = filter || {}, rg = checkRanges(ranges);
    for (const k of Object.keys(f)) if (DIMS.indexOf(k) < 0 || typeof f[k] !== 'string') throw new Error('filter: ' + k);
    /* Maps, so that a value such as "constructor" is only a value */
    const by = {}, seen = {}, nums = {};
    DIMS.forEach(k => { by[k] = new Map(); seen[k] = new Set(); });
    NUMS.forEach(k => { nums[k] = new Map(); });
    let total = 0, n = 0;
    for (const { g, n: c } of rows) {
      total += c;
      DIMS.forEach(k => seen[k].add(g[k]));
      if (!Object.keys(f).every(k => g[k] === f[k])) continue;
      if (!Object.keys(rg).every(k => g[k] !== null && g[k] >= rg[k][0] && g[k] <= rg[k][1])) continue;
      n += c;
      DIMS.forEach(k => { by[k].set(g[k], (by[k].get(g[k]) || 0) + c); });
      NUMS.forEach(k => { if (g[k] !== null) nums[k].set(g[k], (nums[k].get(g[k]) || 0) + c); });
    }
    const out = {}, values = {}, stats = {}, labels = { d: {} };
    DIMS.forEach(k => { out[k] = Object.fromEntries(by[k]); values[k] = Array.from(seen[k]).sort(); });
    /* the names of the counties in the source, for the filter list (a county code is the same in every row of a country) */
    for (const { g } of rows) if (g.d !== NO_REGION && !own(labels.d, g.d)) labels.d[g.d] = districtLabel(g.c, g.d);
    NUMS.forEach(k => {
      const pairs = Array.from(nums[k]).sort((x, y) => x[0] - y[0]);
      stats[k] = pairs.length ? { min: pairs[0][0], median: median(pairs), max: pairs[pairs.length - 1][0], known: pairs.reduce((s, p) => s + p[1], 0) } : null;
    });
    return { total, n, by: out, values, labels, stats };
  }

  return { group, keyOf, fromKey, fromScore, count };
}

/* the cells of one table (keys, whose counts add up to a total the page shows) to hide: the small ones, and beside them
   the smallest others, until the hidden ones can no longer be worked out by taking the shown ones from the total: at
   least two, together at least 5, and more than one each (two hidden cells adding up to 2 are one person each) */
function hideBeside(cells, keys, small) {
  const out = keys.filter(v => small.has(v));
  if (!out.length) return out;
  const open = keys.filter(v => !small.has(v)).sort((x, y) => cells[x] - cells[y] || (x < y ? -1 : 1));
  let sum = out.reduce((s, v) => s + cells[v], 0);
  while (open.length && !(out.length >= 2 && sum >= MIN_CELL && sum > out.length)) {
    const v = open.shift();
    out.push(v);
    sum += cells[v];
  }
  return out;
}

/* an answer of count() as the operator sees it. Counts of 1 to 4 are hidden (null) in the 시·군·구 / county spread,
   and, when a 시·군·구 or county is asked for, in every count; then if the answer itself is under 5, its lowest, middle
   and highest age and score are not given either (they would be someone's own). Beside each hidden count others are
   hidden too (hideBeside), so it cannot be found by subtraction: in a chosen 시·군·구 every spread adds up to its
   count, and the 시·군·구 of one 시·도 add up to that 시·도's count (with its unknown 시·군·구 when the 시·도 is chosen). */
function hideSmall(res, filter) {
  const f = filter || {};
  const inArea = typeof f.d === 'string' && f.d !== NO_REGION;
  const oneRegion = typeof f.r === 'string' && f.r !== NO_REGION ? f.r : null;
  const isSmall = (x) => x > 0 && x < MIN_CELL;
  const labels = (res.labels && res.labels.d) || {};
  /* the 시·도 a 시·군·구 belongs to; the unknown one belongs to one only when that 시·도 is chosen */
  const regionOf = (v) => (v === NO_REGION ? oneRegion : own(labels, v) ? labels[v].r : NO_REGION);
  function tablesOf(k, keys) {
    if (inArea) return [keys];
    if (k !== 'd') return [];
    const byRegion = new Map();
    keys.forEach(v => { const r = regionOf(v); if (r !== null) byRegion.set(r, (byRegion.get(r) || []).concat([v])); });
    return Array.from(byRegion.values());
  }
  const by = {};
  for (const k of Object.keys(res.by)) {
    const cells = res.by[k], keys = Object.keys(cells), hidden = new Set();
    for (const t of tablesOf(k, keys)) {
      const small = new Set(t.filter(v => isSmall(cells[v]) && (inArea || v !== NO_REGION)));
      hideBeside(cells, t, small).forEach(v => hidden.add(v));
    }
    by[k] = Object.fromEntries(keys.map(v => [v, hidden.has(v) ? null : cells[v]]));
  }
  const out = Object.assign({}, res, { by, minCell: MIN_CELL });
  if (inArea && isSmall(res.n)) Object.assign(out, { n: null, small: true, stats: { age: null, s: null } });
  return out;
}

/* the known places, in the shape make() takes. Korea from the engine: 17 시·도 and their 시·군·구, a 시·군·구 named with
   its 시·도 ("서울특별시 중구"), as several share a name. The U.S. from api/us/counties.json: { FIPS: [county, state] }. */
function koreaPlaces(E) {
  const regions = Object.keys(E.KR_REGIONS), districts = {};
  regions.forEach(sido => E.regionList(sido).forEach(x => { const code = sido + ' ' + x.name; districts[code] = [x.name, sido, code]; }));
  return { regions, districts };
}
function usPlaces(counties) {
  const districts = {}, states = new Set();
  Object.keys(counties || {}).forEach(f => {
    const e = counties[f];
    if (/^\d{5}$/.test(f) && Array.isArray(e) && typeof e[0] === 'string' && /^[A-Z]{2}$/.test(e[1])) { districts[f] = [e[0], e[1]]; states.add(e[1]); }
  });
  return { regions: Array.from(states).sort(), districts };
}

module.exports = { make, hideSmall, koreaPlaces, usPlaces, AGES, MODS, DIMS, NUMS, PAST_AGES, NO_REGION, MIN_CELL, bandOfAge };
