'use strict';
/* ArcGIS REST cities (Washington DC, Denver, Seattle): query URLs, row mapping, paging, errors. */
const test = require('node:test');
const assert = require('node:assert');
const city = require('./fetch-city-crashes.js');

const params = (url) => new URL(url).searchParams;

test('CITY_CODES: seven cities, the three new ones are ArcGIS ksi', () => {
  assert.deepStrictEqual(city.CITY_CODES, ['CHI', 'SF', 'AUS', 'NYC', 'DC', 'DEN', 'SEA']);
  assert.strictEqual(city.CITIES.DC.key, 'Washington, DC');
  assert.strictEqual(city.CITIES.DEN.key, 'Denver, CO');
  assert.strictEqual(city.CITIES.SEA.key, 'Seattle, WA');
  for (const c of ['DC', 'DEN', 'SEA']) { assert.strictEqual(city.CITIES[c].kind, 'ksi'); assert.strictEqual(city.CITIES[c].type, 'arcgis'); }
});

test('pageUrl DC: layer 24 query with date window, severity sum, ordering and paging', () => {
  const u = city.pageUrl('DC', 1000);
  assert.ok(u.startsWith('https://maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Public_Safety_WebMercator/MapServer/24/query?'));
  const q = params(u);
  const where = q.get('where');
  assert.ok(where.includes("REPORTDATE >= DATE '2023-01-01' AND REPORTDATE < DATE '2026-01-01'"), where);
  for (const f of ['MAJORINJURIES_BICYCLIST', 'MAJORINJURIES_DRIVER', 'MAJORINJURIES_PEDESTRIAN', 'MAJORINJURIESPASSENGER', 'MAJORINJURIESOTHER', 'FATAL_BICYCLIST', 'FATAL_DRIVER', 'FATAL_PEDESTRIAN', 'FATALPASSENGER', 'FATALOTHER']) assert.ok(where.includes(f), f);
  assert.ok(/>\s*0/.test(where));
  assert.strictEqual(q.get('orderByFields'), 'OBJECTID');
  assert.strictEqual(q.get('resultOffset'), '1000');
  assert.strictEqual(q.get('resultRecordCount'), '1000');
  assert.strictEqual(q.get('f'), 'json');
  assert.strictEqual(q.get('outSR'), null);
  for (const f of ['LATITUDE', 'LONGITUDE', 'ADDRESS', 'NEARESTINTSTREETNAME', 'FATAL_DRIVER']) assert.ok(q.get('outFields').split(',').includes(f), f);
});

test('pageUrl DEN: severity, object_id ordering, 2000 a page', () => {
  const u = city.pageUrl('DEN', 0);
  assert.ok(u.startsWith('https://services1.arcgis.com/zdB7qR0BtYrg0Xpl/arcgis/rest/services/ODC_CRIME_TRAFFICACCIDENTS5YR_P/FeatureServer/325/query?'));
  const q = params(u);
  assert.ok(q.get('where').includes('SERIOUSLY_INJURED>0 OR FATALITIES>0'));
  assert.ok(q.get('where').includes("first_occurrence_date >= DATE '2023-01-01' AND first_occurrence_date < DATE '2026-01-01'"));
  assert.strictEqual(q.get('orderByFields'), 'object_id');
  assert.strictEqual(q.get('resultOffset'), '0');
  assert.strictEqual(q.get('resultRecordCount'), '2000');
  for (const f of ['geo_lat', 'geo_lon', 'incident_address', 'FATALITIES']) assert.ok(q.get('outFields').split(',').includes(f), f);
  assert.strictEqual(q.get('outSR'), null);
});

test('pageUrl SEA: INCDATE window, severity, outSR=4326, geometry returned', () => {
  const u = city.pageUrl('SEA', 2000);
  assert.ok(u.startsWith('https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/SDOT_Collisions_All_Years_1/FeatureServer/0/query?'));
  const q = params(u);
  assert.ok(q.get('where').includes("INCDATE >= DATE '2023-01-01' AND INCDATE < DATE '2026-01-01'"));
  assert.ok(q.get('where').includes('SERIOUSINJURIES>0 OR FATALITIES>0'));
  assert.ok(!q.get('where').includes('INCDTTM'));
  assert.strictEqual(q.get('outSR'), '4326');
  assert.strictEqual(q.get('orderByFields'), 'OBJECTID');
  assert.strictEqual(q.get('resultOffset'), '2000');
  assert.strictEqual(q.get('returnGeometry'), 'true');
  assert.ok(q.get('outFields').split(',').includes('LOCATION'));
});

test('pageUrl: Socrata cities are unchanged', () => {
  const u = city.pageUrl('CHI', 0);
  assert.ok(u.startsWith('https://data.cityofchicago.org/resource/85ca-t3if.json?'));
  assert.ok(params(u).get('$where').includes('injuries_fatal>0'));
});

test('rowToCrash SEA: geometry x/y, deaths, names', () => {
  const row = { attributes: { LOCATION: '35TH AVE S AND S ALASKA ST', FATALITIES: 1 }, geometry: { x: -122.289, y: 47.55 } };
  assert.deepStrictEqual(city.rowToCrash('SEA', row), { lat: 47.55, lon: -122.289, deaths: 1, name: '35th Ave S & S Alaska St' });
  const btw = { attributes: { LOCATION: 'E PINE ST BETWEEN 14TH AVE AND 15TH AVE', FATALITIES: 0 }, geometry: { x: -122.3, y: 47.61 } };
  assert.strictEqual(city.rowToCrash('SEA', btw).name, 'E Pine St');
  assert.strictEqual(city.rowToCrash('SEA', { attributes: { LOCATION: 'X', FATALITIES: 0 } }), null);
  assert.strictEqual(city.rowToCrash('SEA', { attributes: { LOCATION: 'X' }, geometry: { x: 0, y: 0 } }), null);
  assert.strictEqual(city.rowToCrash('SEA', { attributes: { LOCATION: 'X' }, geometry: { x: null, y: null } }), null);
  assert.strictEqual(city.rowToCrash('SEA', { attributes: { LOCATION: null, FATALITIES: null }, geometry: { x: -122.3, y: 47.6 } }).name, '');
});

test('rowToCrash DEN: attributes, slash intersections, BLOCK addresses', () => {
  const a = city.rowToCrash('DEN', { attributes: { geo_lat: 39.69, geo_lon: -104.9, incident_address: 'E UNION AVE / S NIAGARA ST', FATALITIES: 1 } });
  assert.deepStrictEqual(a, { lat: 39.69, lon: -104.9, deaths: 1, name: 'E Union Ave & S Niagara St' });
  assert.strictEqual(city.rowToCrash('DEN', { attributes: { geo_lat: 39.6, geo_lon: -104.8, incident_address: '8000 BLOCK E HAMPDEN AVE', FATALITIES: 0 } }).name, 'E Hampden Ave');
  assert.strictEqual(city.rowToCrash('DEN', { attributes: { geo_lat: 39.6, geo_lon: -104.8, incident_address: 'I225 HWYSB / I25 HWYSB' } }).name, 'I225 Hwysb & I25 Hwysb');
  assert.strictEqual(city.rowToCrash('DEN', { attributes: { geo_lat: null, geo_lon: -104.8, incident_address: 'X' } }), null);
  assert.strictEqual(city.rowToCrash('DEN', { attributes: { geo_lat: 0, geo_lon: 0, incident_address: 'X' } }), null);
});

test('rowToCrash DC: route-not-found, "A & B" addresses and street-suffix repeats', () => {
  const mk = (address, cross) => ({ attributes: { LATITUDE: 38.9, LONGITUDE: -77.0, ADDRESS: address, NEARESTINTSTREETNAME: cross } });
  assert.strictEqual(city.rowToCrash('DC', mk('14TH STREET NW', 'Route Not Found')).name, '14th Street NW');
  assert.strictEqual(city.rowToCrash('DC', mk('ROUTE NOT FOUND', 'K ST NW')).name, 'K St NW');
  assert.strictEqual(city.rowToCrash('DC', mk('M STREET NW & 9TH STREET NW', '9TH ST NW')).name, 'M Street NW & 9th Street NW');
  assert.strictEqual(city.rowToCrash('DC', mk('1600 16TH STREET NW', '16TH ST NW')).name, '16th Street NW');
});

test('rowToCrash DEN: a leading house number is dropped', () => {
  const d = (addr) => city.rowToCrash('DEN', { attributes: { geo_lat: 39.6, geo_lon: -104.8, incident_address: addr } }).name;
  assert.strictEqual(d('6700 N TOWER RD'), 'N Tower Rd');
  assert.strictEqual(d('8000 BLOCK E HAMPDEN AVE'), 'E Hampden Ave');
});

test('rowToCrash DC: house number dropped, cross street joined, deaths summed', () => {
  const row = { attributes: { LATITUDE: 38.9, LONGITUDE: -77.02, ADDRESS: '251 H STREET NW', NEARESTINTSTREETNAME: '3RD ST NW', FATAL_BICYCLIST: 1, FATAL_DRIVER: 0, FATAL_PEDESTRIAN: 1, FATALPASSENGER: null, FATALOTHER: 0 } };
  assert.deepStrictEqual(city.rowToCrash('DC', row), { lat: 38.9, lon: -77.02, deaths: 2, name: 'H Street NW & 3rd St NW' });
  const noCross = { attributes: { LATITUDE: 38.9, LONGITUDE: -77.0, ADDRESS: 'NEW YORK AVENUE NE', NEARESTINTSTREETNAME: '  ' } };
  assert.strictEqual(city.rowToCrash('DC', noCross).name, 'New York Avenue NE');
  const tail = { attributes: { LATITUDE: 38.9, LONGITUDE: -77.0, ADDRESS: 'CONSTITUTION AVENUE NE\nWASHINGTON,', NEARESTINTSTREETNAME: '2ND ST NE' } };
  assert.strictEqual(city.rowToCrash('DC', tail).name, 'Constitution Avenue NE & 2nd St NE');
  assert.strictEqual(city.rowToCrash('DC', { attributes: { LATITUDE: null, LONGITUDE: -77, ADDRESS: 'X' } }), null);
  assert.strictEqual(city.rowToCrash('DC', { attributes: { LATITUDE: 99.9, LONGITUDE: -300, ADDRESS: 'X' } }), null);
});

const feats = (n) => Array.from({ length: n }, (_, i) => ({ attributes: { i } }));
const respond = (body) => async () => ({ ok: true, status: 200, json: async () => body });

test('fetchCityRows ArcGIS: a short page stops; the rows are the features', async () => {
  let calls = 0;
  const rows = await city.fetchCityRows('DEN', async () => { calls++; return { ok: true, status: 200, json: async () => ({ features: feats(5) }) }; }, 0);
  assert.strictEqual(calls, 1);
  assert.strictEqual(rows.length, 5);
});

test('fetchCityRows ArcGIS: a full page continues with the next offset; stops on a short one', async () => {
  const urls = [];
  const pages = [feats(1000), feats(1000).map(x => ({ attributes: { i: x.attributes.i + 1000 } })), feats(7)];
  const rows = await city.fetchCityRows('DC', async (u) => { urls.push(u); const f = pages.shift(); return { ok: true, status: 200, json: async () => ({ features: f }) }; }, 0);
  assert.strictEqual(rows.length, 2007);
  assert.deepStrictEqual(urls.map(u => params(u).get('resultOffset')), ['0', '1000', '2000']);
});

test('fetchCityRows ArcGIS: a capped short page moves the offset by the rows returned', async () => {
  const shift = (n, k) => feats(n).map(x => ({ attributes: { i: x.attributes.i + k } }));
  const pages = [{ features: feats(10), exceededTransferLimit: true }, { features: shift(3, 50), exceededTransferLimit: true }, { features: shift(2, 90) }];
  const offsets = [];
  const rows = await city.fetchCityRows('SEA', async (u) => { offsets.push(params(u).get('resultOffset')); const b = pages[offsets.length - 1]; return { ok: true, status: 200, json: async () => b }; }, 0);
  assert.strictEqual(rows.length, 15);
  assert.deepStrictEqual(offsets, ['0', '10', '13']);
});

test('fetchCityRows ArcGIS: an empty page with exceededTransferLimit, or a repeated page, throws', async () => {
  await assert.rejects(city.fetchCityRows('SEA', respond({ features: [], exceededTransferLimit: true }), 0), /empty page/);
  await assert.rejects(city.fetchCityRows('SEA', respond({ features: feats(4), exceededTransferLimit: true }), 0), /repeated/);
});

test('fetchCityRows ArcGIS: an {error} body with HTTP 200 throws', async () => {
  await assert.rejects(city.fetchCityRows('DEN', respond({ error: { code: 400, message: 'Invalid query' } }), 0), /Invalid query/);
  await assert.rejects(city.fetchCityRows('DEN', respond({}), 0), /unexpected/);
});

test('buildCityPoints: an ArcGIS city whose fetch throws is left out with a warning', async () => {
  const warnings = [];
  const loader = async (code) => { if (code === 'DC') throw new Error('Invalid query'); return []; };
  const out = await city.buildCityPoints(['DC', 'SEA'], loader, (m) => warnings.push(m));
  assert.deepStrictEqual(out.skipped, ['DC']);
  assert.ok(/DC/.test(warnings[0]));
});

test('cityPoints: new cities cluster at 100 m, min 3, generic name fallback', () => {
  const near = (n, lat) => Array.from({ length: n }, (_, i) => ({ lat: lat + i * 2 / 111195, lon: -77, deaths: 0, name: '' }));
  const dc = city.cityPoints('DC', near(3, 38.9));
  assert.strictEqual(dc.length, 1);
  assert.strictEqual(dc[0].key, 'Washington, DC');
  assert.strictEqual(dc[0].name, 'Washington crash hotspot');
  assert.strictEqual(city.cityPoints('DEN', near(2, 39.7)).length, 0);
  assert.strictEqual(city.cityPoints('SEA', near(3, 47.6))[0].name, 'Seattle crash hotspot');
});
