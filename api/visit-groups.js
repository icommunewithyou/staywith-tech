/* ROR Labs — visitors by group (2026-12-07). A score result is put in groups: country, 시·도 (or none), age in years and
   its 10-year band, the risk index as a whole number and its score band, the type that costs most, and the band of each
   of the 9 risk types. The 9 type indices themselves are dropped here. Groups are kept as counts of each combination,
   so any of them can be combined later, and ages and scores can be asked for exactly or as a range (visits.js).
   The saved scores (scores.json) can be grouped the same way, but they hold only the 10-year age band. */
'use strict';

const AGES = ['10-19', '20-29', '30-39', '40-49', '50-59', '60-69', '70+'];
const MODS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
/* c country, r region, a age band, g score band, t the type that costs most, then each type's band */
const DIMS = ['c', 'r', 'a', 'g', 't'].concat(MODS);
/* age in years and the risk index as a whole number: asked for exactly or as a range */
const NUMS = ['age', 's'];
const COUNTRY = /^[A-Z]{2}$/;
/* a region is kept only when it is one of the known names (the engine's 17 시·도); anything else, or none, is kept as
   unknown, so nobody can fill the region list with names of their own */
const NO_REGION = '?';
const MAX_INDEX = 100000;
const MIN_AGE = 10, MAX_AGE = 120;

const finite = (x) => typeof x === 'number' && isFinite(x);
const ageOk = (x) => Number.isInteger(x) && x >= MIN_AGE && x <= MAX_AGE;

/* ten-year bands, the same as the engine's ageBand */
function bandOfAge(age) { return age < 20 ? '10-19' : age < 30 ? '20-29' : age < 40 ? '30-39' : age < 50 ? '40-49' : age < 60 ? '50-59' : age < 70 ? '60-69' : '70+'; }

function median(pairs) {
  /* pairs: [value, how many], sorted by value */
  const total = pairs.reduce((s, p) => s + p[1], 0);
  if (!total) return null;
  let seen = 0;
  for (const [v, c] of pairs) { seen += c; if (seen * 2 >= total) return v; }
  return null;
}

/* deps: gradeOf(index) → band name, weightsOf(country) → { M1..M9: weight } (the engine's), regions: the known region
   names (optional: without them every region is unknown) */
function make(deps) {
  const d = deps || {};
  if (typeof d.gradeOf !== 'function' || typeof d.weightsOf !== 'function') throw new Error('visit-groups: gradeOf and weightsOf are needed');
  const known = new Set(Array.isArray(d.regions) ? d.regions : []);

  /* raw: { country, region, age (years) or age_band, idx, mi: { M1..M9 } } → the groups, or null when anything is strange.
     A visitor sends its age; a saved score has only the band (age: null). */
  function group(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const { country, region, idx, mi } = raw;
    if (typeof country !== 'string' || !COUNTRY.test(country)) return null;
    let age = null, band;
    if (raw.age !== undefined) { if (!ageOk(raw.age)) return null; age = raw.age; band = bandOfAge(age); }
    else { band = raw.age_band; if (AGES.indexOf(band) < 0) return null; }
    if (typeof region !== 'string') return null;
    if (!finite(idx) || idx <= 0 || idx > MAX_INDEX || !mi || typeof mi !== 'object') return null;
    const w = d.weightsOf(country) || {};
    const out = { c: country, r: known.has(region) ? region : NO_REGION, a: band, g: d.gradeOf(idx), t: null, age, s: Math.round(idx) };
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

  const FIELDS = DIMS.concat(NUMS);
  const keyOf = (g) => FIELDS.map(k => (g[k] === null ? '' : g[k])).join('|');
  function fromKey(key) {
    const p = key.split('|'), g = {};
    FIELDS.forEach((k, i) => { g[k] = NUMS.indexOf(k) >= 0 ? (p[i] === '' || p[i] === undefined ? null : +p[i]) : p[i]; });
    return g;
  }

  /* a saved score record (server.js: index_total, index_modules, ck "country|age band|region|occ") */
  function fromScore(rec) {
    if (!rec || typeof rec.ck !== 'string') return null;
    const [country, band, region] = rec.ck.split('|');
    return group({ country, region: region || '', age_band: band, idx: rec.index_total, mi: rec.index_modules });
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
    const out = {}, values = {}, stats = {};
    DIMS.forEach(k => { out[k] = Object.fromEntries(by[k]); values[k] = Array.from(seen[k]).sort(); });
    NUMS.forEach(k => {
      const pairs = Array.from(nums[k]).sort((x, y) => x[0] - y[0]);
      stats[k] = pairs.length ? { min: pairs[0][0], median: median(pairs), max: pairs[pairs.length - 1][0], known: pairs.reduce((s, p) => s + p[1], 0) } : null;
    });
    return { total, n, by: out, values, stats };
  }

  return { group, keyOf, fromKey, fromScore, count };
}

module.exports = { make, AGES, MODS, DIMS, NUMS, NO_REGION, bandOfAge };
