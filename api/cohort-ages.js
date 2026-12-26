/* The middle figure of each area for each ten-year age group of one country, for the "future me" projection.
   A group is given only when it has MIN_GROUP records or more; a smaller group is left out entirely, its size included,
   so nothing can be learned about a handful of people. Records carry no answers: only indices and the group label. */
'use strict';

const MIN_GROUP = 50;
const AGE_BANDS = ['15-24', '25-34', '35-44', '45-54', '55-64', '65-74', '75-84', '85+'];
const AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
const COUNTRY = /^[A-Z]{2}$/;
const CACHE_MS = 60 * 60 * 1000;
const EMPTY_CACHE_MS = 60 * 1000;

function median(values) {
  const v = values.slice().sort((a, b) => a - b), mid = Math.floor(v.length / 2);
  const m = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return Math.round(m * 10) / 10;
}
function countable(r) {
  const m = r && r.index_modules;
  return !!m && typeof r.ck === 'string' && AREAS.every(k => typeof m[k] === 'number' && isFinite(m[k]));
}

function ageMedians(records, country) {
  const bands = {};
  if (typeof country !== 'string' || !COUNTRY.test(country)) return { bands };
  const groups = new Map(AGE_BANDS.map(b => [b, []]));
  for (const r of records || []) {
    if (!countable(r)) continue;
    const label = r.ck.split('|');
    if (label[0] !== country || !groups.has(label[1])) continue;
    groups.get(label[1]).push(r.index_modules);
  }
  for (const [band, list] of groups) {
    if (list.length < MIN_GROUP) continue;
    const mi = {};
    for (const k of AREAS) mi[k] = median(list.map(m => m[k]));
    bands[band] = { n: list.length, mi };
  }
  return { bands };
}

/* The figures move slowly and reading every record on each visit would not scale: one answer per country per hour.
   An empty answer is kept for a minute only, so the first group to reach 50 shows soon and asking about a country
   nobody is in costs one read a minute. forget() drops everything: it is called when a record is erased, so an
   erased record leaves the figures at once and a group that fell under 50 is no longer given. */
function cachedAges(readRecords, now) { return cachedBy(ageMedians, 'bands', readRecords, now); }
/* the same keeping for any answer of the form {field: {...}} made from the records of one country (cohort-groups.js too) */
function cachedBy(compute, field, readRecords, now) {
  const kept = new Map(), clock = now || Date.now;
  const ages = function (country) {
    if (typeof country !== 'string' || !COUNTRY.test(country)) return { [field]: {} };
    const hit = kept.get(country);
    if (hit && clock() - hit.at < hit.ms) return hit.out;
    const out = compute(readRecords(), country);
    kept.set(country, { at: clock(), out, ms: Object.keys(out[field]).length ? CACHE_MS : EMPTY_CACHE_MS });
    return out;
  };
  ages.forget = () => kept.clear();
  return ages;
}

module.exports = { ageMedians, cachedAges, cachedBy, MIN_GROUP, AGE_BANDS, CACHE_MS, EMPTY_CACHE_MS };
