/* ROR Labs — builds site/assets/hotspot-points.js: U.S. crash hotspot points for the on-device visit check.
   Usage: node tools/us/build-fars-hotspots.js [--cached]
   FARS (NHTSA Fatality Analysis Reporting System, 2020–2024) is downloaded into tools/us/data/fars/ and clustered at 150 m (3 crashes or more);
   the seven city datasets (Socrata: Chicago, San Francisco, Austin, New York; ArcGIS REST: Washington DC, Denver, Seattle; tools/us/fetch-city-crashes.js) go into tools/us/data/city/ and are clustered at 100 m. If FARS fails the build stops;
   if a city fails it is left out with a warning. --cached reuses the files already in tools/us/data/ instead of downloading.
   Output: RORHotspotPoints = {meta, p: [[id, name, lat, lon, crashes, deaths, "County, ST", kind, radius], …]}. */
'use strict';
const fs = require('fs');
const path = require('path');
const { cluster } = require('./cluster.js');
const { unzipEntry } = require('./zip-read.js');
const { titleCase } = require('./title-case.js');
const cities = require('./fetch-city-crashes.js');

const DATA_DIR = path.join(__dirname, 'data');
const FARS_DIR = path.join(DATA_DIR, 'fars'), CITY_DIR = path.join(DATA_DIR, 'city');
const OUT_FILE = path.join(__dirname, '..', '..', 'site', 'assets', 'hotspot-points.js');
const FARS_YEARS = [2020, 2021, 2022, 2023, 2024];
const FARS_URL = (y) => 'https://static.nhtsa.gov/nhtsa/downloads/FARS/' + y + '/National/FARS' + y + 'NationalCSV.zip';
const FARS_RADIUS_M = 150, FARS_MIN = 3, FARS_TIMEOUT_MS = 600000;
const LAT_RANGE = [15, 72], LON_RANGE = [-180, -60];            /* removes the unknown-coordinate codes (77.7777, 99.9999, …) */
const ENTRY_NAMES = ['accident.csv', 'ACCIDENT.CSV', 'accident.CSV', 'Accident.csv', 'ACCIDENT.csv'];

const STATES = {
  ALABAMA: 'AL', ALASKA: 'AK', ARIZONA: 'AZ', ARKANSAS: 'AR', CALIFORNIA: 'CA', COLORADO: 'CO', CONNECTICUT: 'CT', DELAWARE: 'DE',
  'DISTRICT OF COLUMBIA': 'DC', FLORIDA: 'FL', GEORGIA: 'GA', HAWAII: 'HI', IDAHO: 'ID', ILLINOIS: 'IL', INDIANA: 'IN', IOWA: 'IA',
  KANSAS: 'KS', KENTUCKY: 'KY', LOUISIANA: 'LA', MAINE: 'ME', MARYLAND: 'MD', MASSACHUSETTS: 'MA', MICHIGAN: 'MI', MINNESOTA: 'MN',
  MISSISSIPPI: 'MS', MISSOURI: 'MO', MONTANA: 'MT', NEBRASKA: 'NE', NEVADA: 'NV', 'NEW HAMPSHIRE': 'NH', 'NEW JERSEY': 'NJ',
  'NEW MEXICO': 'NM', 'NEW YORK': 'NY', 'NORTH CAROLINA': 'NC', 'NORTH DAKOTA': 'ND', OHIO: 'OH', OKLAHOMA: 'OK', OREGON: 'OR',
  PENNSYLVANIA: 'PA', 'RHODE ISLAND': 'RI', 'SOUTH CAROLINA': 'SC', 'SOUTH DAKOTA': 'SD', TENNESSEE: 'TN', TEXAS: 'TX', UTAH: 'UT',
  VERMONT: 'VT', VIRGINIA: 'VA', WASHINGTON: 'WA', 'WEST VIRGINIA': 'WV', WISCONSIN: 'WI', WYOMING: 'WY'
};

/** "PINELLAS (103)" → "Pinellas" */
const countyName = (s) => titleCase(String(s || '').replace(/\s*\(\d+\)\s*$/, ''));
const EMPTY_ROAD = /^(NONE|UNKNOWN|NOT APPLICABLE|N\/A|NOT REPORTED|)$/i;

/** One CSV line → fields (double-quoted fields may hold commas and "" quotes). */
function splitCsvLine(line) {
  const out = []; let cur = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else quoted = false; } else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** accident.csv text → [{lat, lon, deaths, name, key}] for rows with a usable U.S. position. */
function parseFarsCsv(text) {
  const lines = String(text).split(/\r?\n/);
  const header = splitCsvLine(lines[0]).map(h => h.trim().replace(/^\uFEFF/, '').toUpperCase());
  const col = (n) => header.indexOf(n);
  const idx = { lat: col('LATITUDE'), lon: col('LONGITUD'), fatals: col('FATALS'), way: col('TWAY_ID'), way2: col('TWAY_ID2'), county: col('COUNTYNAME'), state: col('STATENAME') };
  for (const k of Object.keys(idx)) if (idx[k] < 0) throw new Error('FARS accident.csv: column missing (' + k + ')');
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const f = splitCsvLine(lines[i]);
    const lat = Number(f[idx.lat]), lon = Number(f[idx.lon]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    if (lat < LAT_RANGE[0] || lat > LAT_RANGE[1] || lon < LON_RANGE[0] || lon > LON_RANGE[1]) continue;
    const way = (f[idx.way] || '').trim(), way2 = (f[idx.way2] || '').trim();
    const roads = [way, way2].filter(r => !EMPTY_ROAD.test(r)).map(titleCase);
    const state = STATES[String(f[idx.state] || '').trim().toUpperCase()] || '';
    const county = countyName(f[idx.county]);
    rows.push({ lat, lon, deaths: Number(f[idx.fatals]) || 0, name: roads.join(' & '), key: county && state ? county + ', ' + state : (county || state), county });
  }
  return rows;
}

const round5 = (n) => Math.round(n * 1e5) / 1e5;

/** FARS crashes → hotspot points (150 m, 3 or more), kind 'fatal'. */
function farsPoints(rows) {
  return cluster(rows, { radiusM: FARS_RADIUS_M, min: FARS_MIN }).map(h => ({
    name: h.name || (h.seed.county ? h.seed.county + ' crash hotspot' : 'Crash hotspot'),
    lat: round5(h.lat), lon: round5(h.lon), crashes: h.crashes, deaths: h.deaths, key: h.seed.key, kind: 'fatal', radius: FARS_RADIUS_M
  }));
}

/* sort by key, then name (code-unit order), then lat, lon */
const byKeyThenName = (a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.name < b.name ? -1 : a.name > b.name ? 1 : a.lat - b.lat || a.lon - b.lon);
const toRow = (p, i) => [i + 1, p.name, p.lat, p.lon, p.crashes, p.deaths, p.key, p.kind, p.radius];

/** FARS first, then each city in the order given; each group sorted; ids sequential from 1. */
function assemble(farsPts, cityGroups) {
  const groups = [farsPts].concat(cityGroups.map(g => g[1]));
  return [].concat(...groups.map(g => g.slice().sort(byKeyThenName))).map(toRow);
}

const pad = (n) => String(n).padStart(2, '0');
const localDate = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

const FARS_SOURCE = 'NHTSA Fatality Analysis Reporting System (FARS)';
const SOURCES = [
  FARS_SOURCE + ' 2020–2024',
  'City of Chicago Traffic Crashes – Crashes ' + cities.YEARS,
  'San Francisco Traffic Crashes Resulting in Injury ' + cities.YEARS,
  'City of Austin Vision Zero Crash Report Data ' + cities.YEARS,
  'NYC Open Data Motor Vehicle Collisions – Crashes ' + cities.YEARS,
  'District Department of Transportation crash data, Open Data DC (CC0 1.0; data retrieved from Open Data DC catalog, https://opendata.dc.gov) ' + cities.YEARS,
  'City and County of Denver open data, Traffic Accidents ' + cities.YEARS,
  'Seattle Department of Transportation collisions, City of Seattle open data ' + cities.YEARS
];
const SOURCE_FOR = { CHI: SOURCES[1], SF: SOURCES[2], AUS: SOURCES[3], NYC: SOURCES[4], DC: SOURCES[5], DEN: SOURCES[6], SEA: SOURCES[7] };

function render(p, sources, built) {
  const meta = { years: '2020–2024', source: FARS_SOURCE, sources, built, radius: FARS_RADIUS_M };
  return '/* ROR Labs — every U.S. crash hotspot point, for on-device visit checks. Generated by tools/us/build-fars-hotspots.js on ' + built + '. Do not edit by hand. */\n' +
    '(function(root,data){if(typeof module==="object"&&module.exports){module.exports=data;}else{root.RORHotspotPoints=data;}})(typeof self!=="undefined"?self:this,' + JSON.stringify({ meta, p }) + ');\n';
}

async function downloadFars(year) {
  const file = path.join(FARS_DIR, 'FARS' + year + 'NationalCSV.zip');
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const res = await fetch(FARS_URL(year), { signal: AbortSignal.timeout(FARS_TIMEOUT_MS) });
  if (!res.ok) throw new Error('FARS ' + year + ': HTTP ' + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(FARS_DIR, { recursive: true });
  fs.writeFileSync(file, buf);
  return buf;
}

function readAccidentCsv(zip, year) {
  const dirs = ['FARS' + year + 'NationalCSV/', ''];
  for (const name of [].concat(...dirs.map(d => ENTRY_NAMES.map(n => d + n)))) {
    try { return unzipEntry(zip, name).toString('latin1'); } catch (e) { if (!/no entry named/.test(e.message)) throw e; }
  }
  throw new Error('FARS zip has no accident.csv');
}

async function loadFarsRows() {
  const rows = [];
  for (const y of FARS_YEARS) {
    const part = parseFarsCsv(readAccidentCsv(await downloadFars(y), y));
    console.log('FARS', y, 'crashes', part.length);
    for (const r of part) rows.push(r);
  }
  return rows;
}

function cityLoader(cached) {
  return async (code) => {
    const file = path.join(CITY_DIR, code + '.json');
    let raw;
    if (cached && fs.existsSync(file)) raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    else {
      raw = await cities.fetchCityRows(code);
      fs.mkdirSync(CITY_DIR, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(raw));
    }
    const crashes = raw.map(r => cities.rowToCrash(code, r)).filter(Boolean);
    console.log(code, 'rows', raw.length, 'with coordinates', crashes.length);
    return crashes;
  };
}

async function main() {
  const cached = process.argv.includes('--cached');
  let farsRows;
  try { farsRows = await loadFarsRows(); } catch (e) { console.error('FARS failed, build stopped: ' + e.message); process.exit(1); }
  const fars = farsPoints(farsRows);
  const city = await cities.buildCityPoints(cities.CITY_CODES, cityLoader(cached));
  const p = assemble(fars, city.byCity);
  const sources = [SOURCES[0]].concat(city.byCity.map(g => SOURCE_FOR[g[0]]));
  const js = render(p, sources, localDate(new Date()));
  fs.writeFileSync(OUT_FILE, js);
  console.log('FARS hotspots', fars.length, city.byCity.map(g => g[0] + ' ' + g[1].length).join(', '), city.skipped.length ? 'SKIPPED ' + city.skipped.join(',') : '', 'total', p.length, 'bytes', js.length);
}

if (require.main === module) main().catch(e => { console.error(e); process.exit(1); });

module.exports = { parseFarsCsv, farsPoints, assemble, titleCase, countyName, localDate, render };
