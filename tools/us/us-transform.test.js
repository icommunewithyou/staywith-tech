/* Run: node --test tools/us */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('./us-transform.js');

test('parseCsvLine keeps commas inside quoted cells', () => {
  assert.deepEqual(T.parseCsvLine('1001,AL,"Autauga County, AL",Unemployment_rate_2023,2.2'), ['1001', 'AL', 'Autauga County, AL', 'Unemployment_rate_2023', '2.2']);
});

test('disasterTable gives loss per resident relative to the national figure', () => {
  const out = T.disasterTable([
    { STCOFIPS: '01001', POPULATION: 100, EAL_VALB: 1000, COUNTY: 'A', STATEABBRV: 'AL' },
    { STCOFIPS: '06037', POPULATION: 300, EAL_VALB: 1000, COUNTY: 'B', STATEABBRV: 'CA' },
  ]);
  assert.equal(out.natPerCap, 5);
  assert.deepEqual(out.d['01001'], { rr: 2, pc: 10 });
  assert.deepEqual(out.d['06037'], { rr: 0.667, pc: 3.33 });
  assert.deepEqual(out.state['01'], { rr: 2, pc: 10 });
});

test('disasterTable keeps territories out of the national reference and skips empty counties', () => {
  const out = T.disasterTable([
    { STCOFIPS: '01001', POPULATION: 100, EAL_VALB: 500 },
    { STCOFIPS: '72001', POPULATION: 100, EAL_VALB: 5000 },
    { STCOFIPS: '02001', POPULATION: 0, EAL_VALB: 10 },
    { STCOFIPS: '02002', POPULATION: 50, EAL_VALB: null },
  ]);
  assert.equal(out.natPerCap, 5);
  assert.equal(out.d['72001'].rr, 10);
  assert.equal(out.d['02001'], undefined);
  assert.equal(out.d['02002'], undefined);
});

test('disasterTable throws when there is nothing to compare against', () => {
  assert.throws(() => T.disasterTable([]), /empty national reference/);
});

test('jobsTable pads county codes and separates counties from states', () => {
  const csv = ['FIPS_Code,State,Area_Name,Attribute,Value',
    '0,US,United States,Unemployment_rate_2023,4', '0,US,United States,Median_Household_Income_2022,70000',
    '6000,CA,California,Unemployment_rate_2023,5', '6037,CA,"Los Angeles County, CA",Unemployment_rate_2023,6',
    '6037,CA,"Los Angeles County, CA",Median_Household_Income_2022,80000', '6037,CA,"Los Angeles County, CA",Unemployment_rate_2000,9',
    '1001,AL,"Autauga County, AL",Unemployment_rate_2023,'].join('\n');
  const out = T.jobsTable(csv, 2023, 2022);
  assert.equal(out.natRate, 4);
  assert.deepEqual(out.d, { '06037': { u: 6, rr: 1.5, mi: 80000 } });
  assert.deepEqual(out.state, { '06': { u: 5, rr: 1.25 } });
});

test('jobsTable throws when the year is not in the file', () => {
  assert.throws(() => T.jobsTable('FIPS_Code,State,Area_Name,Attribute,Value\n0,US,United States,Unemployment_rate_2023,4', 2031, 2022), /no national unemployment rate/);
});

test('healthTable weights the national value by adult population and drops incomplete counties', () => {
  const row = (id, pop, v) => T.PLACES_MEASURES.map(m => ({ locationid: id, measureid: m, data_value: String(v), totalpop18plus: String(pop) }));
  const out = T.healthTable([...row('01001', 100, 10), ...row('06037', 300, 20), { locationid: '02001', measureid: 'DEPRESSION', data_value: '50', totalpop18plus: '10' }]);
  assert.equal(out.counties, 2);
  assert.deepEqual(out.nat, T.PLACES_MEASURES.map(() => 17.5));
  assert.deepEqual(out.d['01001'], T.PLACES_MEASURES.map(() => 10));
  assert.equal(out.d['02001'], undefined);
  assert.deepEqual(out.dropped, ['02001']);
  assert.deepEqual(out.state, { '01': T.PLACES_MEASURES.map(() => 10), '06': T.PLACES_MEASURES.map(() => 20) });
});

test('zipTable picks the county holding the largest land part of each ZIP area', () => {
  const head = 'OID_ZCTA5_20|GEOID_ZCTA5_20|X|GEOID_COUNTY_20|AREALAND_PART|AREAWATER_PART';
  const out = T.zipTable('﻿' + [head, '|||01003|5|5', '1|90012|z|06037|900|0', '1|90012|z|06059|100|0', '2|00601|z|72001|0|3', '2|00601|z|72113|0|7'].join('\n'));
  assert.deepEqual(out, { '00601': '72113', '90012': '06037' });
});

test('zipTable throws when the file layout changed', () => {
  assert.throws(() => T.zipTable('A|B\n1|2'), /missing column/);
});

test('siteBundle joins the tables by county and leaves missing parts null', () => {
  const out = T.siteBundle(
    { d: { '06037': { rr: 2, pc: 9 } }, state: { '06': { rr: 1.5, pc: 7 }, '09': { rr: 0.4, pc: 1 } } },
    { d: { '06037': { u: 5, rr: 1.4 }, '09003': { u: 3, rr: 0.8 } }, state: { '06': { u: 4.8, rr: 1.3 } } },
    { d: { '06037': [1, 2] }, state: { '06': [3, 4] } },
    { '06037': ['Los Angeles', 'CA'], '09110': ['Capitol', 'CT'] });
  assert.deepEqual(out.c['06037'], ['Los Angeles', 'CA', 2, 5, 1.4, [1, 2]]);
  assert.deepEqual(out.c['09003'], [null, 'CT', null, 3, 0.8, null]);
  assert.deepEqual(out.s['06'], ['CA', 1.5, 4.8, 1.3, [3, 4]]);
  assert.deepEqual(out.s['09'], ['CT', 0.4, null, null, null]);
});

test('zipExtras adds only ZIP codes the Census table lacks, with the county from the postal-code file', () => {
  const row = (zip, st, code) => ['US', zip, 'Place', 'State', st, 'County', code, '', '', '1', '2', '4'].join('\t');
  const text = [row('30301', 'GA', '121'), row('90012', 'CA', '037'), row('09001', '', ''), row('96799', 'AS', '050'), row('1234', 'GA', '121'), row('30302', 'GA', '12'), row('30301', 'GA', '089'), ''].join('\n');
  const out = T.zipExtras(text, { GA: '13', CA: '06' }, { '90012': '06037' });
  assert.deepEqual(out, { '30301': '13121' });
});

test('zipExtras throws when the file is not the postal-code layout', () => {
  assert.throws(() => T.zipExtras('a,b,c\n1,2,3', { GA: '13' }, {}), /no usable rows/);
});

const AQI_HEAD = '"State Name","county Name","State Code","County Code","Date","AQI","Category","Defining Parameter","Defining Site","Number of Sites Reporting"';
const aqiRows = (st, co, values) => values.map((v, i) => `"S","C","${st}","${co}","2024-01-${String(i + 1).padStart(2, '0')}",${v},"x","PM2.5","s",1`);

test('airTable gives each county its median AQI, days over 100 and the ratio to the population-weighted U.S. value', () => {
  const y1 = [AQI_HEAD, ...aqiRows('06', '037', [40, 60, 120, 80, 150]), ...aqiRows('01', '003', [20, 40, 30]), ...aqiRows('72', '001', [10, 10, 10]), ...aqiRows('06', '001', [50])].join('\n');
  const y2 = [AQI_HEAD, ...aqiRows('06', '037', [60, 60, 60])].join('\r\n');
  const out = T.airTable([y1, y2], { '06037': 300, '01003': 100, '72001': 50, '06001': 999 }, 3);
  assert.deepEqual(out.d['06037'], { m: 70, bad: 1, rr: 1.167, years: 2 });   /* medians 80 and 60 → 70; 2 bad days over 2 years → 1 */
  assert.deepEqual(out.d['01003'], { m: 30, bad: 0, rr: 0.5, years: 1 });
  assert.equal(out.nat, 60);                                                   /* (70×300 + 30×100) ÷ 400; the territory is left out of the reference */
  assert.equal(out.d['72001'].rr, 0.167);
  assert.equal(out.d['06001'], undefined);                                     /* too few measured days in every year */
  assert.equal(out.counties, 3);
});

test('airTable throws when the file layout changed', () => {
  assert.throws(() => T.airTable(['a,b\n1,2'], {}, 1), /missing column/);
});

test('siteBundle carries the air values when a county has them', () => {
  const out = T.siteBundle({ d: { '06037': { rr: 2 } }, state: {} }, { d: {}, state: {} }, { d: {}, state: {} }, { '06037': ['Los Angeles', 'CA'] }, { d: { '06037': { m: 70, bad: 12.3, rr: 1.4 }, '09001': { m: 40, bad: 2, rr: 0.8 } } });
  assert.deepEqual(out.c['06037'], ['Los Angeles', 'CA', 2, null, null, null, [1.4, 70, 12.3]]);
  assert.deepEqual(out.c['09001'][6], [0.8, 40, 2]);
});

test('priceTable gives each state its latest price level with the U.S. as 1', () => {
  const row = (GeoFips, TimePeriod, DataValue) => ({ GeoFips, TimePeriod, DataValue });
  const out = T.priceTable([row('00000', '2023', '100.000'), row('06000', '2023', '112.0'), row('00000', '2024', '100.000'), row('06000', '2024', '110.720'), row('28000', '2024', '86.953'), row('72000', '2024', '90'), row('06037', '2024', '115'), row('01000', '2024', '(NA)'), null]);
  assert.deepEqual(out, { year: 2024, states: 2, d: { '06': 1.1072, '28': 0.8695 } });
  assert.throws(() => T.priceTable([row('06000', '2024', '110')]), /no United States row/);
  assert.throws(() => T.priceTable([]), /no usable rows/);
});

test('siteBundle adds the state price level as the last item of a state row', () => {
  const out = T.siteBundle({ d: {}, state: { '06': { rr: 1.5 }, '09': { rr: 1 } } }, { d: {}, state: {} }, { d: {}, state: {} }, { '06037': ['Los Angeles', 'CA'] }, null, { d: { '06': 1.1072 } });
  assert.deepEqual(out.s['06'], ['CA', 1.5, null, null, null, 1.1072]);
  assert.equal(out.s['09'][5], null);
});

test('agencyYear reads one agency year from the FBI answer', () => {
  const { agencyYear } = require('./fetch-fbi-agencies.js');
  const body = { offenses: { actuals: { 'X Police Department Offenses': { '01-2024': 5, '02-2024': 7, '03-2024': null }, 'X Police Department Clearances': { '01-2024': 1 } } }, populations: { population: { 'X Police Department': { '01-2024': 900, '02-2024': 1000 }, California: { '01-2024': 5 } } } };
  assert.deepEqual(agencyYear(body), { off: 12, months: 2, pop: 1000, zero: 0 });
  assert.deepEqual(agencyYear(null), { off: 0, months: 0, pop: 0, zero: 0 });
  const gaps = { offenses: { actuals: { 'Y Sheriff Offenses': { '01-2024': 0, '02-2024': 40, '03-2024': 0 } } }, populations: { population: { 'Y Sheriff': { '01-2024': 90000 } } } };
  assert.deepEqual(agencyYear(gaps), { off: 40, months: 3, pop: 90000, zero: 2 });   /* the service writes 0 for a month an agency did not send */
});

test('crimeTable leaves out agencies whose zeros cannot be real', () => {
  const names = { '12095': ['Orange', 'FL'], '12001': ['Alachua', 'FL'] }, population = { '12095': 100000, '12001': 100000 };
  const full = (counties, pop, off, zero) => ({ st: 'FL', counties, months: 12, pop, off, ...(zero === undefined ? {} : { zero }) });
  const rows = [full('ALACHUA', 90000, 1800, 0), full('ALACHUA', 400, 0, 12), full('ALACHUA', 6000, 20, 3), full('ALACHUA', 50000, 1, 11),   /* a hamlet can truly have none, a quiet town a few empty months */
    full('ORANGE', 60000, 150, 9),                                                /* nine empty months for 60,000 people: not sent */
    full('ORANGE', 30000, 0),                                                     /* a whole year of nothing for 30,000 people */
    full('ORANGE', 9000, 180, 0)];
  const out = T.crimeTable(rows, names, population, 0.8);
  assert.deepEqual(Object.keys(out.d), ['12001']);                               /* Orange is left with 9,000 of 100,000 residents covered */
  assert.equal(out.natPop, 90000 + 400 + 6000 + 9000);
  assert.equal(out.doubtful, 3);                                                  /* and one crime in a year for 50,000 people */
});

test('crimeTable adds reporting agencies up by county and compares each county with the U.S. rate', () => {
  const names = { '06037': ['Los Angeles', 'CA'], '06059': ['Orange', 'CA'], '29189': ['St. Louis', 'MO'], '29510': ['St. Louis', 'MO'], '29183': ['St. Charles', 'MO'], '72001': ['Adjuntas', 'PR'] };
  const a = (st, counties, off, pop, months = 12) => ({ st, counties, off, pop, months, type: 'City' });
  const rows = [a('CA', 'LOS ANGELES', 3000, 80000), a('CA', 'LOS ANGELES', 200, 0), a('CA', 'LOS ANGELES', 999, 50000, 11), a('CA', 'ORANGE', 500, 100000), a('CA', 'ORANGE, LOS ANGELES', 70, 0),
    a('MO', 'ST LOUIS', 400, 20000), a('MO', 'SAINT CHARLES', 300, 20000), a('PR', 'ADJUNTAS', 50, 10000), a('ZZ', 'X', 5, 5), null];
  const out = T.crimeTable(rows, names, { '06037': 100000, '06059': 400000, '29183': 20000, '29189': 20000, '72001': 10000 }, 0.5);
  assert.equal(out.nat, 2032);                                           /* (3000+200+500+70 + 400+300) ÷ (180,000 + 40,000) per 100,000; the territory is not in the reference */
  assert.deepEqual(out.d['06037'], { r: 4000, rr: 1.969 });              /* 3,200 ÷ 80,000; the 11-month agency is left out */
  assert.equal(out.d['06059'], undefined);                               /* reporting agencies cover a quarter of the county */
  assert.deepEqual(out.d['29183'], { r: 1500, rr: 0.738 });
  assert.deepEqual(Object.keys(out.d).sort(), ['06037', '29183', '72001']);     /* the two St. Louis share a name and are left to the state row */
  assert.deepEqual(out.state['29'], { r: 1750, rr: 0.861 });
  assert.equal(out.state['06'], undefined);                               /* California's reporting agencies cover 180,000 of 500,000 residents */
  assert.equal(out.unmatched, 2);                                        /* the two-county row and the shared St. Louis name */
  assert.equal(T.countyKey('Ste. Genevieve County'), 'ST GENEVIEVE');
  assert.throws(() => T.crimeTable([], names, {}, 0.5), /no reporting agencies/);
});

test('siteBundle carries crime as the last item of county and state rows', () => {
  const out = T.siteBundle({ d: { '06037': { rr: 2 } }, state: { '06': { rr: 1.5 } } }, { d: {}, state: {} }, { d: {}, state: {} }, { '06037': ['Los Angeles', 'CA'] }, null, null, { d: { '06037': { r: 4000, rr: 1.9 } }, state: { '06': { r: 2300, rr: 1.1 } } });
  assert.deepEqual(out.c['06037'], ['Los Angeles', 'CA', 2, null, null, null, null, [1.9, 4000]]);
  assert.deepEqual(out.s['06'], ['CA', 1.5, null, null, null, null, [1.1, 2300]]);
});
