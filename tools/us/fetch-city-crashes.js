/* ROR Labs — serious-crash points for four U.S. cities from their public Socrata open-data portals (Chicago, San Francisco, Austin, New York City).
   fetchCity(code) pages through the API (50,000 rows a page, ordered by :id; 4 tries with 5 s waits on a 503) and keeps only the fields used.
   cityPoints(code, crashes) clusters one city (100 m; 3 crashes for 'ksi', 20 for 'inj'). Nothing personal is sent: public GET requests only. */
'use strict';
const { cluster } = require('./cluster.js');
const { titleCase } = require('./title-case.js');

const PAGE_SIZE = 50000, TRIES = 4, RETRY_WAIT_MS = 5000, TIMEOUT_MS = 120000;
const FROM = '2023-01-01T00:00:00', TO = '2025-12-31T23:59:59', YEARS = '2023–2025';
const RADIUS_M = 100, MIN_KSI = 3, MIN_INJ = 20;
const LAT_RANGE = [15, 72], LON_RANGE = [-180, -60];
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/* per city: portal resource, date field, severity filter, selected fields, how a row becomes a crash */
const CITIES = {
  CHI: {
    label: 'Chicago', key: 'Chicago, IL', kind: 'ksi', url: 'https://data.cityofchicago.org/resource/85ca-t3if.json',
    dateField: 'crash_date', filter: 'injuries_fatal>0 or injuries_incapacitating>0', lat: 'latitude', lon: 'longitude', deaths: 'injuries_fatal', streets: ['street_name']
  },
  SF: {
    label: 'San Francisco', key: 'San Francisco, CA', kind: 'ksi', url: 'https://data.sf.gov/resource/ubvf-ztfx.json',
    dateField: 'collision_date', filter: "collision_severity in ('Fatal','Injury (Severe)')", lat: 'tb_latitude', lon: 'tb_longitude', deaths: 'number_killed', streets: ['primary_rd', 'secondary_rd']
  },
  AUS: {
    label: 'Austin', key: 'Austin, TX', kind: 'ksi', url: 'https://data.austintexas.gov/resource/y2wy-tgr5.json',
    dateField: 'crash_timestamp', filter: 'death_cnt>0 or sus_serious_injry_cnt>0', lat: 'latitude', lon: 'longitude', deaths: 'death_cnt', streets: ['rpt_street_name']
  },
  NYC: {
    label: 'New York', key: 'New York, NY', kind: 'inj', url: 'https://data.cityofnewyork.us/resource/h9gi-nx95.json',
    dateField: 'crash_date', filter: 'number_of_persons_injured>0', lat: 'latitude', lon: 'longitude', deaths: 'number_of_persons_killed', streets: ['on_street_name', 'cross_street_name'],
    extra: ['number_of_persons_injured']
  }
};
const CITY_CODES = ['CHI', 'SF', 'AUS', 'NYC'];
const NO_STREET = /^(NOT REPORTED|UNKNOWN|N\/A|NONE|)$/i;

/** One Socrata row → {lat, lon, deaths, name} or null without usable coordinates. */
function rowToCrash(code, row) {
  const c = CITIES[code];
  const lat = Number(row && row[c.lat]), lon = Number(row && row[c.lon]);
  if (!row || row[c.lat] == null || row[c.lon] == null || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  if (lat < LAT_RANGE[0] || lat > LAT_RANGE[1] || lon < LON_RANGE[0] || lon > LON_RANGE[1]) return null;   /* 0,0 and other bad positions */
  const parts = c.streets.map(f => String(row[f] == null ? '' : row[f]).trim().replace(/\s+/g, ' ')).filter(s => !NO_STREET.test(s));
  return { lat, lon, deaths: Number(row[c.deaths]) || 0, name: parts.map(titleCase).join(' & ') };
}

function cityPoints(code, crashes) {
  const c = CITIES[code];
  const min = c.kind === 'inj' ? MIN_INJ : MIN_KSI;
  return cluster(crashes, { radiusM: RADIUS_M, min }).map(h => ({
    name: h.name || c.label + ' crash hotspot',
    lat: Math.round(h.lat * 1e5) / 1e5, lon: Math.round(h.lon * 1e5) / 1e5,
    crashes: h.crashes, deaths: h.deaths, key: c.key, kind: c.kind, radius: RADIUS_M
  }));
}

function pageUrl(code, offset) {
  const c = CITIES[code];
  const select = [c.lat, c.lon, c.deaths].concat(c.streets, c.extra || []).join(',');
  const where = '(' + c.filter + ') and ' + c.dateField + " between '" + FROM + "' and '" + TO + "' and " + c.lat + ' is not null and ' + c.lon + ' is not null';
  const q = new URLSearchParams({ '$select': select, '$where': where, '$order': ':id', '$limit': String(PAGE_SIZE), '$offset': String(offset) });
  return c.url + '?' + q.toString();
}

/** GET one page as JSON; retries a 503 (and other transient failures) up to TRIES times, waiting waitMs between. */
async function fetchPage(url, fetchFn, waitMs) {
  const doFetch = fetchFn || ((u) => fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) }));
  const pause = waitMs == null ? RETRY_WAIT_MS : waitMs;
  let lastError;
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try {
      const res = await doFetch(url);
      if (res.ok) return await res.json();
      lastError = new Error('HTTP ' + res.status);
      if (res.status !== 503 && res.status !== 429 && res.status < 500) break;
    } catch (e) { lastError = e; }
    if (attempt < TRIES) await wait(pause);
  }
  throw lastError;
}

/** Every matching row of one city as raw rows. */
async function fetchCityRows(code, fetchFn, waitMs) {
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await fetchPage(pageUrl(code, offset), fetchFn, waitMs);
    if (!Array.isArray(page)) throw new Error(code + ': unexpected response');
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/** loader(code) → crashes; a city whose loader throws is left out with a warning (the build goes on). */
async function buildCityPoints(codes, loader, warn) {
  const points = [], skipped = [], byCity = [];
  for (const code of codes) {
    try {
      const pts = cityPoints(code, await loader(code));
      points.push(...pts); byCity.push([code, pts]);
    } catch (e) {
      skipped.push(code);
      (warn || console.warn)('warning: ' + code + ' left out (' + (e && e.message || e) + ')');
    }
  }
  return { points, skipped, byCity };
}

module.exports = { CITIES, CITY_CODES, YEARS, RADIUS_M, rowToCrash, cityPoints, pageUrl, fetchPage, fetchCityRows, buildCityPoints };
