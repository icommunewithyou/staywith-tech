/* The groups of the Group trends card: life stage × place × job group, with "all" allowed in each. A place is a
   state, or a county for who also agreed to keep that; a record with a county counts in its state too.
   A group is given only when it has MIN_GROUP records or more: how many, and the nine deciles of the index. A smaller
   group is left out entirely. The number of people is rounded down to ten, so a small group that is left out cannot be
   worked out by taking the groups that are given from the group that holds them all.
   One answer holds every open group of a country, so the server never learns which group a visitor is looking at.
   A life stage is the ten-year age band of the kept label (cohort-ages.js). A group key is
   stage|place|job, the place a state ("WA") or a county code ("53033"). */
'use strict';
const { MIN_GROUP, AGE_BANDS, cachedBy } = require('./cohort-ages.js');
const { PAST_AGES } = require('./visit-groups.js');

const OCCS = ['office', 'professional', 'it', 'sales', 'education', 'care', 'field', 'driving', 'self', 'public', 'creative', 'student', 'home', 'jobless', 'retired'];
const COUNTRY = /^[A-Z]{2}$/;
const ROUND_TO = 10;

/* the values that cut a group into ten equal parts, in whole numbers; read between two records where a cut falls between them */
function deciles(values) {
  const v = values.slice().sort((a, b) => a - b);
  return [1, 2, 3, 4, 5, 6, 7, 8, 9].map(d => {
    const at = (v.length - 1) * d / 10, lo = Math.floor(at), hi = Math.ceil(at);
    return Math.round(v[lo] + (v[hi] - v[lo]) * (at - lo));
  });
}
/* placesOf(name): the places to count a record under besides "all": a list, empty for none */
function groupStats(records, country, placesOf) {
  const groups = {};
  if (typeof country !== 'string' || !COUNTRY.test(country)) return { groups };
  const lists = new Map();
  for (const r of records || []) {
    if (!r || typeof r.ck !== 'string' || typeof r.index_total !== 'number' || !isFinite(r.index_total)) continue;
    const [land, band, place, job] = r.ck.split('|');
    if (land !== country || !(AGE_BANDS.includes(band) || PAST_AGES.includes(band))) continue;
    /* a record saved under a former age band counts in the groups of every age only */
    const stage = AGE_BANDS.includes(band) ? band : '', places = placesOf(place || ''), occ = OCCS.includes(job) ? job : '';
    for (const s of new Set(['', stage])) for (const g of new Set(['', ...places])) for (const o of new Set(['', occ])) {
      const key = [s, g, o].join('|');
      if (!lists.has(key)) lists.set(key, []);
      lists.get(key).push(r.index_total);
    }
  }
  for (const [key, list] of lists) if (list.length >= MIN_GROUP) groups[key] = { n: Math.floor(list.length / ROUND_TO) * ROUND_TO, q: deciles(list) };
  return { groups };
}
function cachedGroups(readRecords, placesOf, now) {
  return cachedBy((records, country) => groupStats(records, country, placesOf), 'groups', readRecords, now);
}

module.exports = { groupStats, cachedGroups, OCCS };
