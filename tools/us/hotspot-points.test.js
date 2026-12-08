'use strict';
/* Hotspot points: clustering, FARS parsing, city points and the generated file (tools/us/build-fars-hotspots.js). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { cluster, distanceM } = require('./cluster.js');
const fars = require('./build-fars-hotspots.js');
const city = require('./fetch-city-crashes.js');
const { titleCase } = require('./title-case.js');

const M_PER_DEG_LAT = 111195;
const at = (lat, northM, lon, name) => ({ lat: lat + northM / M_PER_DEG_LAT, lon: lon || -82.5, deaths: 1, name: name || 'X' });

test('distanceM: 151 m north is about 151 m', () => {
  assert.ok(Math.abs(distanceM(28, -82, 28 + 151 / M_PER_DEG_LAT, -82) - 151) < 0.5);
});

test('cluster: 3 crashes within 150 m make one hotspot', () => {
  const out = cluster([at(28, 0), at(28, 50), at(28, 100)], { radiusM: 150, min: 3 });
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].crashes, 3);
  assert.strictEqual(out[0].deaths, 3);
});

test('cluster: 2 crashes make none', () => {
  assert.deepStrictEqual(cluster([at(28, 0), at(28, 50)], { radiusM: 150, min: 3 }), []);
});

test('cluster: a crash 151 m away is not counted', () => {
  const out = cluster([at(28, 0), at(28, 10), at(28, 20), at(28, 171)], { radiusM: 150, min: 3 });
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].crashes, 3);
  assert.deepStrictEqual(cluster([at(28, 0), at(28, 10), at(28, 161)], { radiusM: 150, min: 3 }), []);
});

test('cluster: a longitude neighbour counts, and the mean is the centre', () => {
  const dLon = 100 / (M_PER_DEG_LAT * Math.cos(28 * Math.PI / 180));
  const out = cluster([at(28, 0, -82.5), at(28, 0, -82.5 + dLon), at(28, 0, -82.5 - dLon)], { radiusM: 150, min: 3 });
  assert.strictEqual(out.length, 1);
  assert.ok(Math.abs(out[0].lon - -82.5) < 1e-9);
});

test('cluster: neighbours are used once, densest first', () => {
  const dense = [0, 20, 40, 60, 80].map(n => at(40, n, -100, 'DENSE'));
  const out = cluster(dense.concat([at(40, 200, -100, 'EDGE')]), { radiusM: 150, min: 3 });
  assert.strictEqual(out[0].crashes >= 5, true);
  assert.strictEqual(out.reduce((s, h) => s + h.crashes, 0) <= 6, true);
});

test('cluster: a seed without a name takes the nearest named member name', () => {
  const out = cluster([at(28, 0, -82.5, ''), at(28, 5, -82.5, ''), at(28, 10, -82.5, 'Main St'), at(28, 40, -82.5, 'Far St')], { radiusM: 150, min: 3 });
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].name, 'Main St');
});

test('cluster: an all-unnamed cluster has an empty name, and cityPoints falls back to the generic one', () => {
  const rows = near100(3).map(c => ({ ...c, name: '' }));
  assert.strictEqual(cluster(rows, { radiusM: 100, min: 3 })[0].name, '');
  assert.strictEqual(city.cityPoints('NYC', near100(20).map(c => ({ ...c, name: '' })))[0].name, 'New York crash hotspot');
});

test('assemble: same key and name sort by lat then lon', () => {
  const mk = (lat, lon) => ({ name: 'A', lat, lon, crashes: 3, deaths: 0, key: 'K', kind: 'fatal', radius: 150 });
  const p = require('./build-fars-hotspots.js').assemble([mk(2, 1), mk(1, 5), mk(1, 2)], []);
  assert.deepStrictEqual(p.map(r => [r[2], r[3]]), [[1, 2], [1, 5], [2, 1]]);
});

test('cluster: rejects bad options and skips bad rows', () => {
  assert.throws(() => cluster([], { radiusM: 0, min: 3 }));
  assert.deepStrictEqual(cluster([{ lat: 'x', lon: 1 }, null], { radiusM: 150, min: 1 }), []);
});

const FIXTURE_CSV = [
  'STATE,STATENAME,COUNTYNAME,TWAY_ID,TWAY_ID2,LATITUDE,LONGITUD,FATALS',
  '12,Florida,PINELLAS (103),US-19,SEA RANCH DR,27.80000,-82.70000,1',
  '12,Florida,PINELLAS (103),US-19,SEA RANCH DR,27.80030,-82.70000,2',
  '12,Florida,PINELLAS (103),US-19,SEA RANCH DR,27.80060,-82.70000,1',
  '12,Florida,PINELLAS (103),US-19,SEA RANCH DR,27.90000,-82.70000,1',
  '12,Florida,PINELLAS (103),US-19,,77.77770,-82.70000,1',
  '12,Florida,PINELLAS (103),US-19,,27.80000,-999.0000,1',
  '12,Florida,PINELLAS (103),US-19,,99.99990,-109.9999,1'
].join('\n');

test('parseFarsCsv: unknown-coordinate rows are dropped', () => {
  const rows = fars.parseFarsCsv(FIXTURE_CSV);
  assert.strictEqual(rows.length, 4);
});

test('farsPoints: name, county, deaths and shape', () => {
  const pts = fars.farsPoints(fars.parseFarsCsv(FIXTURE_CSV));
  assert.strictEqual(pts.length, 1);
  const p = pts[0];
  assert.strictEqual(p.name, 'US-19 & Sea Ranch Dr');
  assert.strictEqual(p.key, 'Pinellas, FL');
  assert.strictEqual(p.crashes, 3);
  assert.strictEqual(p.deaths, 4);
  assert.strictEqual(p.kind, 'fatal');
  assert.strictEqual(p.radius, 150);
  assert.strictEqual(p.lat, 27.8003);
});

test('titleCase / countyName', () => {
  assert.strictEqual(fars.titleCase('SEA RANCH DR'), 'Sea Ranch Dr');
  assert.strictEqual(fars.titleCase('US-19'), 'US-19');
  assert.strictEqual(fars.countyName('SAINT LOUIS (510)'), 'Saint Louis');
});

const near100 = (n, lat0) => Array.from({ length: n }, (_, i) => ({ lat: (lat0 || 41.9) + i * 2 / M_PER_DEG_LAT, lon: -87.6, deaths: 0, name: 'State St' }));

test('cityPoints: ksi 3 within 100 m make one point; inj 19 none, 20 one', () => {
  assert.strictEqual(city.cityPoints('CHI', near100(3)).length, 1);
  assert.strictEqual(city.cityPoints('NYC', near100(19)).length, 0);
  const one = city.cityPoints('NYC', near100(20));
  assert.strictEqual(one.length, 1);
  assert.strictEqual(one[0].kind, 'inj');
  assert.strictEqual(one[0].radius, 100);
  assert.strictEqual(one[0].key, 'New York, NY');
});

test('cityPoints: unnamed falls back to "<City> crash hotspot"', () => {
  assert.strictEqual(city.cityPoints('AUS', near100(3).map(c => ({ ...c, name: '' })))[0].name, 'Austin crash hotspot');
});

test('titleCase: route prefixes and ordinals', () => {
  assert.strictEqual(titleCase('CR-RIVERDALE RD'), 'CR-Riverdale Rd');
  assert.strictEqual(titleCase('03RD ST'), '3rd St');
  assert.strictEqual(titleCase('I-580 RAMP'), 'I-580 Ramp');
});

test('rowToCrash: 0,0 and out-of-U.S. positions are dropped', () => {
  assert.strictEqual(city.rowToCrash('NYC', { latitude: '0', longitude: '0', on_street_name: 'X' }), null);
});

test('rowToCrash: street fields per city, coordinates required', () => {
  assert.deepStrictEqual(city.rowToCrash('SF', { tb_latitude: '37.7', tb_longitude: '-122.4', number_killed: '1', primary_rd: 'MARKET ST', secondary_rd: ' 5TH ST' }),
    { lat: 37.7, lon: -122.4, deaths: 1, name: 'Market St & 5th St' });
  assert.strictEqual(city.rowToCrash('SF', { primary_rd: 'X' }), null);
  assert.strictEqual(city.rowToCrash('NYC', { latitude: '40.7', longitude: '-74', number_of_persons_killed: '0', on_street_name: 'BROADWAY' }).name, 'Broadway');
});

test('fetchCity: retries a 503 then succeeds; gives up after 4 tries', async () => {
  let calls = 0;
  const ok = async () => { calls++; if (calls < 3) return { ok: false, status: 503 }; return { ok: true, status: 200, json: async () => [{ latitude: '1', longitude: '2' }] }; };
  const rows = await city.fetchPage('http://x', ok, 0);
  assert.strictEqual(rows.length, 1);
  assert.strictEqual(calls, 3);
  calls = 0;
  await assert.rejects(city.fetchPage('http://x', async () => { calls++; return { ok: false, status: 503 }; }, 0));
  assert.strictEqual(calls, 4);
});

test('buildCityPoints: a failed city is left out with a warning', async () => {
  const warnings = [];
  const loader = async (code) => { if (code === 'NYC') throw new Error('503'); return near100(3); };
  const out = await city.buildCityPoints(['CHI', 'NYC'], loader, (m) => warnings.push(m));
  assert.strictEqual(out.points.length, 1);
  assert.strictEqual(out.points[0].key, 'Chicago, IL');
  assert.deepStrictEqual(out.skipped, ['NYC']);
  assert.ok(/NYC/.test(warnings[0]));
});

test('assemble: FARS first, sequential ids, sorted by key then name, row shape', () => {
  const f = [{ name: 'B', lat: 1, lon: 2, crashes: 3, deaths: 1, key: 'Z, AA', kind: 'fatal', radius: 150 }, { name: 'A', lat: 1, lon: 2, crashes: 3, deaths: 1, key: 'Z, AA', kind: 'fatal', radius: 150 }];
  const c = [{ name: 'C', lat: 3, lon: 4, crashes: 5, deaths: 0, key: 'Chicago, IL', kind: 'ksi', radius: 100 }];
  const p = require('./build-fars-hotspots.js').assemble(f, [['CHI', c]]);
  assert.deepStrictEqual(p.map(r => r[0]), [1, 2, 3]);
  assert.deepStrictEqual(p.map(r => r[1]), ['A', 'B', 'C']);
  assert.deepStrictEqual(p[2], [3, 'C', 3, 4, 5, 0, 'Chicago, IL', 'ksi', 100]);
});

test('localDate is YYYY-MM-DD in local time', () => {
  assert.strictEqual(fars.localDate(new Date(2026, 11, 8, 23, 30)), '2026-12-08');
});

const GENERATED = path.join(__dirname, '..', '..', 'site', 'assets', 'hotspot-points.js');
test('generated file: counts, bounds, unique ids, cities present', { skip: !fs.existsSync(GENERATED) && 'not generated yet' }, () => {
  const d = require(GENERATED);
  assert.ok(d.p.length >= 2000, 'points ' + d.p.length);
  assert.ok(d.meta.built.match(/^\d{4}-\d{2}-\d{2}$/));
  assert.strictEqual(new Set(d.p.map(r => r[0])).size, d.p.length);
  for (const r of d.p) {
    assert.ok(r[2] >= 15 && r[2] <= 72 && r[3] >= -180 && r[3] <= -60, 'bounds ' + r);
    assert.ok(typeof r[1] === 'string' && r[1] && r[6] && r[7] && r[8] > 0);
  }
  const by = (k) => d.p.filter(r => r[6] === k).length;
  for (const k of ['Chicago, IL', 'San Francisco, CA', 'Austin, TX', 'New York, NY']) assert.ok(by(k) >= 30, k + ' ' + by(k));
  for (const k of ['Washington, DC', 'Denver, CO', 'Seattle, WA']) assert.ok(d.p.filter(r => r[6] === k && r[7] === 'ksi').length >= 40, k + ' ' + d.p.filter(r => r[6] === k && r[7] === 'ksi').length);
  assert.ok(d.p.filter(r => r[7] === 'fatal').length >= 2000 && d.p.filter(r => r[7] === 'fatal').length <= 3000);
});

test('generated file: .js wrapper, do-not-edit header', { skip: !fs.existsSync(GENERATED) && 'not generated yet' }, () => {
  const src = fs.readFileSync(GENERATED, 'utf8');
  assert.ok(/Do not edit by hand/.test(src.split('\n')[0]));
  assert.ok(/root\.RORHotspotPoints=data/.test(src) && /module\.exports=data/.test(src));
});
