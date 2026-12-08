/* ROR Labs — serious-crash points for seven U.S. cities from their public open-data portals: four Socrata portals (Chicago, San Francisco, Austin, New York City)
   and ArcGIS REST layers (Washington DC, Denver, Seattle). Sources and licenses:
   DC: Open Data DC, CC0 1.0 (attribution requested: "Data retrieved from Open Data DC catalog (https://opendata.dc.gov)"), District Department of Transportation crash data.
   Seattle: Seattle Department of Transportation, City of Seattle open data (no use restrictions, provided without warranty).
   Denver: City and County of Denver open data, "Traffic Accidents" (provided as is, no warranty).
   fetchCityRows(code) pages through the API (Socrata 50,000 rows a page ordered by :id; ArcGIS 1,000 or 2,000 a page ordered by the OBJECTID field;
   4 tries with 5 s waits on a 503) and keeps the raw rows. rowToCrash(code, row) turns a row into {lat, lon, deaths, name}.
   ArcGIS DATE filters compare in the service's time zone (UTC), so a few crashes near the window edges may move.
   cityPoints(code, crashes) clusters one city (100 m; 3 crashes for 'ksi', 20 for 'inj'). Nothing personal is sent: public GET requests only. */
'use strict';
const { cluster } = require('./cluster.js');
const { titleCase } = require('./title-case.js');

const PAGE_SIZE = 50000, TRIES = 4, RETRY_WAIT_MS = 5000, TIMEOUT_MS = 120000;
const FROM = '2023-01-01T00:00:00', TO = '2025-12-31T23:59:59', YEARS = '2023–2025';
const RADIUS_M = 100, MIN_KSI = 3, MIN_INJ = 20;
const LAT_RANGE = [15, 72], LON_RANGE = [-180, -60];
const MAX_ARCGIS_PAGES = 200;
const ARCGIS_FROM = '2023-01-01', ARCGIS_TO = '2026-01-01';   /* half-open: FIELD >= FROM AND FIELD < TO */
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

const dateWindow = (f) => f + " >= DATE '" + ARCGIS_FROM + "' AND " + f + " < DATE '" + ARCGIS_TO + "'";
const DC_FATAL = ['FATAL_BICYCLIST', 'FATAL_DRIVER', 'FATAL_PEDESTRIAN', 'FATALPASSENGER', 'FATALOTHER'];
const DC_MAJOR = ['MAJORINJURIES_BICYCLIST', 'MAJORINJURIES_DRIVER', 'MAJORINJURIES_PEDESTRIAN', 'MAJORINJURIESPASSENGER', 'MAJORINJURIESOTHER'];
const ARCGIS = {
  DC: {
    label: 'Washington', key: 'Washington, DC', kind: 'ksi', type: 'arcgis',
    url: 'https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Public_Safety_WebMercator/MapServer/24',
    where: '(' + DC_MAJOR.concat(DC_FATAL).join('+') + ')>0 AND ' + dateWindow('REPORTDATE'),
    oid: 'OBJECTID', pageSize: 1000, lat: 'LATITUDE', lon: 'LONGITUDE', deaths: DC_FATAL, fields: ['ADDRESS', 'NEARESTINTSTREETNAME'],
    name: (a) => joinNames(String(a.ADDRESS || '').split(/[\r\n,]/)[0].trim().replace(/^\d+\s+/, '').split(/\s*&\s*/).concat(a.NEARESTINTSTREETNAME))
  },
  DEN: {
    label: 'Denver', key: 'Denver, CO', kind: 'ksi', type: 'arcgis',
    url: 'https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/arcgis/rest/services/ODC_CRIME_TRAFFICACCIDENTS5YR_P/FeatureServer/325',
    where: '(SERIOUSLY_INJURED>0 OR FATALITIES>0) AND ' + dateWindow('first_occurrence_date'),
    oid: 'object_id', pageSize: 2000, lat: 'geo_lat', lon: 'geo_lon', deaths: ['FATALITIES'], fields: ['incident_address'],
    name: (a) => joinNames(String(a.incident_address || '').replace(/^\s*\d+(\s+BLOCK)?\s+/i, '').split(/\s+\/\s+/))
  },
  SEA: {
    label: 'Seattle', key: 'Seattle, WA', kind: 'ksi', type: 'arcgis',
    url: 'https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/SDOT_Collisions_All_Years_1/FeatureServer/0',
    where: '(SERIOUSINJURIES>0 OR FATALITIES>0) AND ' + dateWindow('INCDATE'),
    oid: 'OBJECTID', pageSize: 2000, geometry: true, deaths: ['FATALITIES'], fields: ['LOCATION'],
    name: (a) => joinNames(String(a.LOCATION || '').split(/\s+BETWEEN\s+/i)[0].split(/\s+AND\s+/i))
  }
};
Object.assign(CITIES, ARCGIS);
const CITY_CODES = ['CHI', 'SF', 'AUS', 'NYC', 'DC', 'DEN', 'SEA'];
const NO_STREET = /^(NOT REPORTED|ROUTE NOT FOUND|UNKNOWN|N\/A|NONE|)$/i;

const SUFFIX = { STREET: 'ST', AVENUE: 'AVE', ROAD: 'RD', PLACE: 'PL', DRIVE: 'DR', BOULEVARD: 'BLVD', TERRACE: 'TER', PARKWAY: 'PKWY', COURT: 'CT', LANE: 'LN' };
/** Comparison key: upper case with street suffixes shortened ("16th Street NW" = "16th St NW"). */
const sameStreetKey = (t) => t.toUpperCase().split(' ').map(w => SUFFIX[w] || w).join(' ');

/** Title-cased parts joined as "A & B"; empty and placeholder parts are skipped, repeats collapsed. */
function joinNames(parts) {
  const seen = [], keys = [];
  for (const p of parts) {
    const t = titleCase(String(p == null ? '' : p).trim().replace(/\s+/g, ' '));
    if (t && !NO_STREET.test(t) && !keys.includes(sameStreetKey(t))) { seen.push(t); keys.push(sameStreetKey(t)); }
  }
  return seen.join(' & ');
}

const inRange = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && lat >= LAT_RANGE[0] && lat <= LAT_RANGE[1] && lon >= LON_RANGE[0] && lon <= LON_RANGE[1];
const num = (v) => (v == null || v === '' ? NaN : Number(v));

/** One ArcGIS feature {attributes, geometry} → crash or null. */
function arcgisRowToCrash(c, row) {
  const a = (row && row.attributes) || {};
  const lat = c.geometry ? num(row && row.geometry && row.geometry.y) : num(a[c.lat]);
  const lon = c.geometry ? num(row && row.geometry && row.geometry.x) : num(a[c.lon]);
  if (!inRange(lat, lon)) return null;
  return { lat, lon, deaths: c.deaths.reduce((s, f) => s + (Number(a[f]) || 0), 0), name: c.name(a) };
}

/** One row → {lat, lon, deaths, name} or null without usable coordinates. */
function rowToCrash(code, row) {
  const c = CITIES[code];
  if (c.type === 'arcgis') return arcgisRowToCrash(c, row);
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

/** ArcGIS REST query URL for one page. */
function arcgisUrl(c, offset) {
  const outFields = [c.oid].concat(c.geometry ? [] : [c.lat, c.lon], c.deaths, c.fields).join(',');
  const q = new URLSearchParams({ where: c.where, outFields, returnGeometry: c.geometry ? 'true' : 'false', orderByFields: c.oid, resultOffset: String(offset), resultRecordCount: String(c.pageSize), f: 'json' });
  if (c.geometry) q.set('outSR', '4326');
  return c.url + '/query?' + q.toString();
}

function pageUrl(code, offset) {
  const c = CITIES[code];
  if (c.type === 'arcgis') return arcgisUrl(c, offset);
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
  if (CITIES[code].type === 'arcgis') return fetchArcgisRows(code, fetchFn, waitMs);
  const rows = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await fetchPage(pageUrl(code, offset), fetchFn, waitMs);
    if (!Array.isArray(page)) throw new Error(code + ': unexpected response');
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

/** Every matching feature of one ArcGIS city; an {error} body (even with HTTP 200) throws. */
async function fetchArcgisRows(code, fetchFn, waitMs) {
  const c = CITIES[code], rows = [];
  let offset = 0, previous = '';
  for (let n = 0; n < MAX_ARCGIS_PAGES; n++) {
    const page = await fetchPage(pageUrl(code, offset), fetchFn, waitMs);
    if (page && page.error) throw new Error(code + ': ' + (page.error.message || 'ArcGIS error ' + (page.error.code || '')));
    if (!page || !Array.isArray(page.features)) throw new Error(code + ': unexpected response');
    const got = page.features.length;
    if (page.exceededTransferLimit && !got) throw new Error(code + ': empty page while exceededTransferLimit is true (offset ignored?)');
    const sig = JSON.stringify(page.features);
    if (got && sig === previous) throw new Error(code + ': a page repeated (server ignores resultOffset?)');
    previous = sig;
    rows.push(...page.features);
    if (!got || (!page.exceededTransferLimit && got < c.pageSize)) return rows;
    offset += got;   /* a capped page can hold fewer rows than asked: move by what came back */
  }
  throw new Error(code + ': more than ' + MAX_ARCGIS_PAGES + ' pages');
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
