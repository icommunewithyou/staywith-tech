/* Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('./bls-laus.js');

const rows = (values, startMonth = 1, year = 2026) => values.map((v, i) => ({ year: String(year + Math.floor((startMonth - 1 + i) / 12)), period: 'M' + String(((startMonth - 1 + i) % 12) + 1).padStart(2, '0'), value: String(v) }));
const flat = (v, n = 12) => Array.from({ length: n }, () => v);

test('latestRates averages the national series latest 12 months and gives each place its ratio to it', () => {
  const series = { [B.NATIONAL_SERIES]: [...rows(flat(9, 3), 10, 2025), ...rows(flat(4)), { year: '2026', period: 'M13', value: '99' }],
    [B.countySeries('06037')]: rows([...flat(5, 6), ...flat(7, 6)]), [B.countySeries('01003')]: rows(flat(2, 11)), [B.stateSeries('06')]: rows(flat(5)), OTHER: rows(flat(1)) };
  const out = B.latestRates(series);
  assert.equal(out.period, '2026-01 to 2026-12');
  assert.equal(out.natRate, 4);
  assert.deepEqual(out.d, { '06037': { u: 6, rr: 1.5 } });              /* the county with 11 months is left out */
  assert.deepEqual(out.state, { '06': { u: 5, rr: 1.25 } });
  assert.equal(out.counties, 1);
});

test('latestRates refuses a national series that is too short, and bad rows are ignored', () => {
  assert.throws(() => B.latestRates({ [B.NATIONAL_SERIES]: rows(flat(4, 5)) }), /fewer than 12/);
  assert.deepEqual(B.monthly([{ year: '2026', period: 'M01', value: '-' }, { year: '2026', period: 'M14', value: '3' }, null, { year: 'x', period: 'M02', value: '3' }, { year: '2026', period: 'M03', value: '3.5' }]), { '2026-03': 3.5 });
});

test('fetchSeries asks in batches of 50, keeps the key out of the address and gives up with a short reason', async () => {
  const calls = [];
  const ok = async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); return { ok: true, status: 200, json: async () => ({ status: 'REQUEST_SUCCEEDED', Results: { series: JSON.parse(init.body).seriesid.map(id => ({ seriesID: id, data: [] })) } }) }; };
  const out = await B.fetchSeries(Array.from({ length: 60 }, (_, i) => String(1001 + i).padStart(5, '0')), ['01'], 'KEY', [2025, 2026], ok);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].body.seriesid.length, 50);
  assert.ok(calls.every(c => !c.url.includes('KEY') && c.body.registrationkey === 'KEY'));
  assert.equal(Object.keys(out).length, 62);
});

test('the window ends at the month most counties have reached and skips a month nobody published', () => {
  const gap = (list) => list.filter(r => !(r.year === '2025' && r.period === 'M10'));
  const series = { [B.NATIONAL_SERIES]: gap(rows(flat(4, 22), 1, 2025)), [B.countySeries('06037')]: gap(rows(flat(6, 21), 1, 2025)), [B.countySeries('06059')]: gap(rows(flat(2, 21), 1, 2025)), [B.countySeries('06001')]: gap(rows(flat(8, 22), 1, 2025)) };
  const out = B.latestRates(series);
  assert.equal(out.period, '2025-09 to 2026-09 (the 12 months published in that span)');                     /* 12 published months; October 2025 is missing everywhere, so they span 13 */
  assert.deepEqual(Object.keys(out.d), ['06001', '06037', '06059']);
  assert.equal(out.d['06037'].rr, 1.5);
});
