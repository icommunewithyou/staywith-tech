'use strict';
/* Fine particles by county (us-pm.js) and the move of their health share into Disaster (us-calib.js). */
const test = require('node:test');
const assert = require('node:assert');
const P = require('./us-pm.js');
const CALIB = require('./us-calib.js');

const HEAD = '"State Code","County Code","Site Num","Parameter Code","POC","Parameter Name","Pollutant Standard","Event Type","Completeness Indicator","Arithmetic Mean"';
const row = (st, co, site, poc, mean, extra) => {
  const o = { par: '88101', std: 'PM25 Annual 2024', ev: 'No Events', ok: 'Y', ...extra };
  return ['"' + st + '"', '"' + co + '"', '"' + site + '"', '"' + o.par + '"', poc, '"PM2.5"', '"' + o.std + '"', '"' + o.ev + '"', '"' + o.ok + '"', mean].join(',');
};

test('monitors become one mean per county: monitors → sites → county, other pollutants and incomplete years left out', () => {
  const csv = [HEAD,
    row('06', '037', '0001', 1, 12), row('06', '037', '0001', 2, 10),          /* one site, two monitors: 11 */
    row('06', '037', '0002', 1, 7),                                             /* second site: county (11 + 7) / 2 = 9 */
    row('06', '037', '0003', 1, 50, { ok: 'N' }),                              /* incomplete year: out */
    row('06', '037', '0004', 1, 50, { par: '81102' }),                         /* PM10: out */
    row('06', '037', '0005', 1, 50, { std: 'PM25 24-hour 2024' }),             /* the daily-standard copy of a row: out */
    row('30', '063', '0001', 1, 6, { ev: 'Events Included' }), row('30', '063', '0001', 1, 4, { ev: 'Events Excluded' })].join('\n');
  const m = P.monitorMeans(csv);
  assert.deepStrictEqual(Object.keys(m).sort(), ['06037', '30063']);
  assert.strictEqual(m['06037'], 9);
  assert.strictEqual(m['30063'], 6, 'with smoke days in: what people breathed');
});

test('a missing column is an error, not a silent zero', () => {
  assert.throws(() => P.monitorMeans('"State Code","County Code"\n"06","037"'), /missing column/);
});

test('PAF follows the WHO curve and is zero at or below 5 µg/m³', () => {
  assert.strictEqual(P.paf(5), 0);
  assert.strictEqual(P.paf(3), 0);
  assert.ok(Math.abs(P.paf(15) - (1 - 1 / 1.08)) < 1e-12);
});

test('the table: ratio to the population-weighted U.S. share, state fallback, and a small near-source addition', () => {
  const csv = [HEAD, row('06', '037', '0001', 1, 11), row('30', '063', '0001', 1, 5.5)].join('\n');
  const population = { '06037': 1000, '06073': 1000, '30063': 1000 };
  const tri = { '06037': 100, '06073': 0, '30063': 1 }, area = { '06037': 100, '06073': 100, '30063': 100 };
  const t = P.pmTable(csv, population, tri, area);
  assert.strictEqual(t.measured, 2);
  assert.strictEqual(t.d['06073'].level, 'state');
  assert.strictEqual(t.d['06073'].pm, 11, 'no monitor: the state mean');
  assert.ok(t.d['06037'].dpm > 0 && t.d['06037'].dpm <= 2.5, 'near-source addition is capped');
  assert.strictEqual(t.d['06073'].dpm, 0, 'no plants, no addition');
  assert.ok(t.d['06037'].rr > t.d['06073'].rr && t.d['06073'].rr > t.d['30063'].rr);
  const mean = Object.keys(population).reduce((a, f) => a + population[f] * (P.paf(t.d[f].pm + t.d[f].dpm)), 0) / 3000;
  assert.ok(Math.abs(mean - t.nat.paf) < 1e-4, 'U.S. share is the population-weighted mean');
  assert.strictEqual(t.state['06'].pm, 11);
});

test('with no monitor at all, or no facility file, the build stops', () => {
  assert.throws(() => P.pmTable(HEAD, { '06037': 1 }, {}, {}), /no county/);
  assert.throws(() => P.pmTable([HEAD, row('06', '037', '0001', 1, 9)].join('\n'), { '06037': 1 }, {}, { '06037': 10 }), /no TRI/);
});

test('county rows say when the PM2.5 is the state mean, and the row reader passes it on', () => {
  const T = require('./us-transform.js'), R = require('../../site/assets/us/regions.json');
  const pmRows = Object.values(R.c).filter(c => Array.isArray(c[8]));
  assert.ok(pmRows.some(c => c[8][3] === 's') && pmRows.some(c => c[8].length === 3), 'both kinds are in the table');
  const b = T.siteBundle({ d: { '06073': { rr: 1 }, '06037': { rr: 1 } }, state: {} }, { d: {}, state: {} }, { d: {}, state: {} }, {}, null, null, null,
    { d: { '06073': { rr: 1, pm: 9, dpm: 0.5, level: 'state' }, '06037': { rr: 2, pm: 11, dpm: 2.5, level: 'county' } }, state: {} });
  assert.deepStrictEqual([b.c['06073'][8], b.c['06037'][8]], [[1, 9, 0.5, 's'], [2, 11, 2.5]]);
});

test('calibration: the fine-particle share of M1 moves to M7, the total stays, and the weights still add up to 1', () => {
  const before = CALIB.calibration(1e11), after = CALIB.calibration(1e11, undefined, 0.0317);
  const total = (c) => Object.values(c.L).reduce((a, l) => a + l.usd, 0);
  assert.ok(Math.abs(total(before) - total(after)) < 1);
  const moved = before.L.M1.usd - after.L.M1.usd;
  assert.ok(Math.abs(moved - before.L.M1.usd * 0.0317) < 1);
  assert.ok(Math.abs(after.L.M7.usd - before.L.M7.usd - moved) < 1);
  assert.ok(after.meta.airShare > 0 && after.meta.airShare + after.meta.hazardShare < 1);
  assert.strictEqual(before.meta.airShare, undefined, 'without a share nothing moves');
  assert.ok(Math.abs(Object.values(after.W).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.strictEqual(CALIB.calibration(1e11, undefined, 0.9).meta.airShare, undefined, 'an absurd share is ignored');
});
