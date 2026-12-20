/* ROR Labs — pure transforms for the U.S. reference tables (no network, no file access).
   Used by build-us-data.js and covered by us-transform.test.js. County keys are 5-digit FIPS, state keys 2-digit FIPS. */
'use strict';
const TAB_CHAR = String.fromCharCode(9);

/* 50 states + DC have state FIPS 01–56; territories (60 AS, 66 GU, 69 MP, 72 PR, 78 VI) stay in the tables but out of the national reference */
const LAST_STATE_FIPS = 56;
const AQI_UNHEALTHY_ABOVE = 100;   /* EPA: above 100 is "unhealthy for sensitive groups" or worse */
const PLACES_MEASURES = ['DEPRESSION', 'MHLTH', 'DIABETES', 'BPHIGH', 'CHD', 'ACCESS2', 'CHECKUP'];

const round = (n, digits) => { const p = Math.pow(10, digits); return Math.round(n * p) / p; };
const padFips = (v) => String(v).trim().padStart(5, '0');
const isCountyFips = (fips) => /^\d{5}$/.test(fips) && fips.slice(2) !== '000';
const inNationalRef = (fips) => +fips.slice(0, 2) >= 1 && +fips.slice(0, 2) <= LAST_STATE_FIPS;
const finite = (v) => v !== null && v !== '' && v !== undefined && Number.isFinite(+v);

/** One CSV line → cells, honouring double-quoted cells that contain commas. */
function parseCsvLine(line) {
  const cells = []; let cell = '', quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) { if (c === '"' && line[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c; }
    else if (c === '"') quoted = true;
    else if (c === ',') { cells.push(cell); cell = ''; }
    else cell += c;
  }
  return cells.concat(cell);
}

/** Sum of a per-row value grouped by state FIPS. */
function sumByState(rows, pick) {
  return rows.reduce((acc, r) => { const st = r.fips.slice(0, 2); return { ...acc, [st]: (acc[st] || 0) + pick(r) }; }, {});
}

/**
 * FEMA National Risk Index rows → expected annual building loss per resident, relative to the national figure.
 * @param {Array<{STCOFIPS:string, POPULATION:number, EAL_VALB:number, COUNTY:string, STATEABBRV:string}>} features
 */
function disasterTable(features) {
  const rows = features
    .filter(f => isCountyFips(padFips(f.STCOFIPS)) && finite(f.POPULATION) && +f.POPULATION > 0 && finite(f.EAL_VALB))
    .map(f => ({ fips: padFips(f.STCOFIPS), pop: +f.POPULATION, loss: +f.EAL_VALB }));
  const ref = rows.filter(r => inNationalRef(r.fips));
  const natPop = ref.reduce((s, r) => s + r.pop, 0), natLoss = ref.reduce((s, r) => s + r.loss, 0);
  if (!natPop || !natLoss) throw new Error('disasterTable: empty national reference');
  const natPerCap = natLoss / natPop;
  const entry = (loss, pop) => ({ rr: round(loss / pop / natPerCap, 3), pc: round(loss / pop, 2) });
  const d = Object.fromEntries(rows.map(r => [r.fips, entry(r.loss, r.pop)]));
  const stPop = sumByState(rows, r => r.pop), stLoss = sumByState(rows, r => r.loss);
  const state = Object.fromEntries(Object.keys(stPop).sort().map(st => [st, entry(stLoss[st], stPop[st])]));
  return { natPerCap: round(natPerCap, 2), natPop, natLoss: Math.round(natLoss), counties: rows.length, refCounties: ref.length, d, state };
}

/** FEMA rows → {"06037":["Los Angeles","CA"]} for turning a county code into a name. */
function countyNames(features) {
  return Object.fromEntries(features.filter(f => isCountyFips(padFips(f.STCOFIPS)))
    .map(f => [padFips(f.STCOFIPS), [String(f.COUNTY), String(f.STATEABBRV)]]).sort((a, b) => a[0] < b[0] ? -1 : 1));
}

/**
 * USDA ERS long-format file (FIPS_Code,State,Area_Name,Attribute,Value) → unemployment rate by county and state.
 * @param {string} csv  @param {number} year  @param {number} incomeYear
 */
function jobsTable(csv, year, incomeYear) {
  const want = { ['Unemployment_rate_' + year]: 'u', ['Civilian_labor_force_' + year]: 'lf', ['Unemployed_' + year]: 'n', ['Median_Household_Income_' + incomeYear]: 'mi' };
  const byFips = {};
  for (const line of csv.split(/\r?\n/).slice(1)) {
    if (!line) continue;
    const [code, , , attr, value] = parseCsvLine(line), key = want[attr];
    if (!key || !finite(value)) continue;
    const fips = padFips(code);
    byFips[fips] = { ...(byFips[fips] || {}), [key]: +value };
  }
  const nat = byFips['00000'];
  if (!nat || !finite(nat.u) || nat.u <= 0) throw new Error('jobsTable: no national unemployment rate for ' + year);
  const entry = (r) => ({ u: r.u, rr: round(r.u / nat.u, 3), ...(finite(r.mi) ? { mi: r.mi } : {}) });
  const fipsList = Object.keys(byFips).filter(f => finite(byFips[f].u)).sort();
  const d = Object.fromEntries(fipsList.filter(isCountyFips).map(f => [f, entry(byFips[f])]));
  const state = Object.fromEntries(fipsList.filter(f => f !== '00000' && f.slice(2) === '000').map(f => [f.slice(0, 2), entry(byFips[f])]));
  return { natRate: nat.u, natIncome: finite(nat.mi) ? nat.mi : null, counties: Object.keys(d).length, d, state };
}

/**
 * CDC PLACES rows (age-adjusted prevalence, %) → one array of values per county in PLACES_MEASURES order,
 * plus the adult-population-weighted national value of each measure.
 * @param {Array<{locationid:string, measureid:string, data_value:string, totalpop18plus:string}>} rows
 */
function healthTable(rows) {
  const byCounty = {}, pop = {};
  for (const r of rows) {
    const fips = padFips(r.locationid), i = PLACES_MEASURES.indexOf(r.measureid);
    if (i < 0 || !isCountyFips(fips) || !finite(r.data_value)) continue;
    const values = byCounty[fips] ? byCounty[fips].slice() : PLACES_MEASURES.map(() => null);
    values[i] = +r.data_value; byCounty[fips] = values;
    if (finite(r.totalpop18plus)) pop[fips] = +r.totalpop18plus;
  }
  const complete = Object.keys(byCounty).filter(f => byCounty[f].every(v => v !== null) && pop[f] > 0).sort();
  const dropped = Object.keys(byCounty).filter(f => complete.indexOf(f) < 0).sort();
  if (!complete.length) throw new Error('healthTable: no complete county rows');
  const ref = complete.filter(inNationalRef), refPop = ref.reduce((s, f) => s + pop[f], 0);
  const nat = PLACES_MEASURES.map((m, i) => round(ref.reduce((s, f) => s + byCounty[f][i] * pop[f], 0) / refPop, 2));
  const weighted = (list) => { const p = list.reduce((s, f) => s + pop[f], 0); return PLACES_MEASURES.map((m, i) => round(list.reduce((s, f) => s + byCounty[f][i] * pop[f], 0) / p, 1)); };
  const states = [...new Set(complete.map(f => f.slice(0, 2)))].sort();
  const state = Object.fromEntries(states.map(st => [st, weighted(complete.filter(f => f.slice(0, 2) === st))]));
  return { measures: PLACES_MEASURES, nat, counties: complete.length, dropped, d: Object.fromEntries(complete.map(f => [f, byCounty[f]])), state };
}

/**
 * Census 2020 ZCTA-to-county relationship file (pipe-delimited) → {"90012":"06037"}, the county holding the largest
 * part of each ZIP Code Tabulation Area by land area (water area breaks ties when a part has no land).
 */
function zipTable(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/), head = lines[0].split('|');
  const col = (name) => { const i = head.indexOf(name); if (i < 0) throw new Error('zipTable: missing column ' + name); return i; };
  const iZip = col('GEOID_ZCTA5_20'), iCounty = col('GEOID_COUNTY_20'), iLand = col('AREALAND_PART'), iWater = col('AREAWATER_PART');
  const best = {};
  for (const line of lines.slice(1)) {
    const c = line.split('|'), zip = c[iZip], county = c[iCounty];
    if (!/^\d{5}$/.test(zip || '') || !/^\d{5}$/.test(county || '')) continue;
    const area = [+c[iLand] || 0, +c[iWater] || 0], cur = best[zip];
    if (!cur || area[0] > cur.area[0] || (area[0] === cur.area[0] && area[1] > cur.area[1])) best[zip] = { county, area };
  }
  return Object.fromEntries(Object.keys(best).sort().map(z => [z, best[z].county]));
}

/**
 * GeoNames postal-code file (tab-separated: country, ZIP, place, state, state abbr, county, 3-digit county code, …) →
 * county FIPS for the ZIP codes the Census table does not carry (PO-box and single-building ZIP codes have no ZIP area).
 * @param {string} text  @param {Object<string,string>} stateFips  state abbreviation → 2-digit FIPS  @param {Object<string,string>} known  ZIP → county already settled
 */
function zipExtras(text, stateFips, known) {
  const rows = text.split(/\r?\n/).map(line => line.split(TAB_CHAR)).filter(c => c[0] === 'US' && /^[0-9]{5}$/.test(c[1] || ''));
  if (!rows.length) throw new Error('zipExtras: no usable rows (the file layout changed)');
  const out = {};
  for (const c of rows) {
    const zip = c[1], state = stateFips[c[4]], code = c[6] || '';
    if (known[zip] || out[zip] || !state || !/^[0-9]{3}$/.test(code)) continue;   /* the first row of a ZIP code wins */
    out[zip] = state + code;
  }
  return Object.fromEntries(Object.keys(out).sort().map(z => [z, out[z]]));
}

/**
 * One compact lookup for the browser: every county any table knows, plus state rows to fall back on.
 * County row: [name, stateAbbr, disasterRR, unemploymentRate, unemploymentRR, healthValues, air]; a missing part is null.
 * air = [ratio to the U.S. value, median AQI, days a year over AQI 100]; counties without monitors have none (no state fallback).
 * An eighth item on a county row and a seventh on a state row is property crime: [ratio to the U.S. rate, crimes per 100,000 residents].
 * State row:  [stateAbbr, disasterRR, unemploymentRate, unemploymentRR, healthValues, priceLevel] (price level: U.S. = 1, BEA).
 */
function siteBundle(disaster, jobs, health, names, air, prices, crime, pm) {
  const crimeD = (crime && crime.d) || {}, crimeS = (crime && crime.state) || {}, crimePart = (o) => (o ? [o.rr, o.r] : null);
  const priceD = (prices && prices.d) || {};
  /* fine particles (us-pm.js): county [rr, PM2.5, near-source Δ, 's' when the PM2.5 is the state mean] at index 8, state [rr, PM2.5] at index 7; the slots before them are kept */
  const pmD = (pm && pm.d) || {}, pmS = (pm && pm.state) || {}, pmPart = (o) => (o ? [o.rr, o.pm, o.dpm, ...(o.level === 'state' ? ['s'] : [])] : null), pmStatePart = (o) => (o ? [o.rr, o.pm] : null);
  const airD = (air && air.d) || {}, airPart = (f) => (airD[f] ? [airD[f].rr, airD[f].m, airD[f].bad] : null);
  const abbr = Object.keys(names).reduce((acc, f) => acc[f.slice(0, 2)] ? acc : { ...acc, [f.slice(0, 2)]: names[f][1] }, {});
  const part = (o, k) => (o && o[k] != null ? o[k] : null);
  const fipsList = [...new Set([...Object.keys(disaster.d), ...Object.keys(jobs.d), ...Object.keys(health.d), ...Object.keys(airD)])].sort();
  const c = Object.fromEntries(fipsList.map(f => [f, [names[f] ? names[f][0] : null, abbr[f.slice(0, 2)] || null,
    part(disaster.d[f], 'rr'), part(jobs.d[f], 'u'), part(jobs.d[f], 'rr'), health.d[f] || null, ...(air || crime || pm ? [airPart(f)] : []), ...(crime || pm ? [crimePart(crimeD[f])] : []), ...(pm ? [pmPart(pmD[f])] : [])]]));
  const stList = [...new Set([...Object.keys(disaster.state), ...Object.keys(jobs.state), ...Object.keys(health.state)])].sort();
  const s = Object.fromEntries(stList.map(st => [st, [abbr[st] || null, part(disaster.state[st], 'rr'), part(jobs.state[st], 'u'), part(jobs.state[st], 'rr'), health.state[st] || null, ...(prices || crime || pm ? [priceD[st] != null ? priceD[st] : null] : []), ...(crime || pm ? [crimePart(crimeS[st])] : []), ...(pm ? [pmStatePart(pmS[st])] : [])]]));
  return { c, s };
}

/**
 * EPA "daily AQI by county" files, one text per year → each county's typical air quality.
 * A year counts only when the county reported on at least minDays days. m = mean of the yearly median AQI,
 * bad = days a year with AQI over 100 ("unhealthy for sensitive groups" or worse), rr = m ÷ the U.S. value
 * (population-weighted mean of m over the counties of the 50 states + DC that have monitors).
 * @param {string[]} texts  @param {Object<string,number>} population  county FIPS → residents  @param {number} minDays
 */
function airTable(texts, population, minDays) {
  const perCounty = {};
  for (const text of texts) {
    const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(Boolean), head = parseCsvLine(lines[0]);
    const col = (name) => { const i = head.indexOf(name); if (i < 0) throw new Error('airTable: missing column ' + name); return i; };
    const iState = col('State Code'), iCounty = col('County Code'), iAqi = col('AQI'), year = {};
    for (const line of lines.slice(1)) {
      const c = parseCsvLine(line), fips = String(c[iState]).padStart(2, '0') + String(c[iCounty]).padStart(3, '0'), aqi = Number(c[iAqi]);
      if (!isCountyFips(fips) || !Number.isFinite(aqi) || aqi < 0) continue;
      (year[fips] = year[fips] || []).push(aqi);
    }
    for (const fips of Object.keys(year)) {
      if (year[fips].length < minDays) continue;
      const sorted = [...year[fips]].sort((a, b) => a - b), mid = sorted.length >> 1;
      const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
      perCounty[fips] = [...(perCounty[fips] || []), { median, bad: sorted.filter(v => v > AQI_UNHEALTHY_ABOVE).length }];
    }
  }
  const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length;
  const raw = Object.keys(perCounty).sort().map(f => ({ fips: f, m: mean(perCounty[f].map(y => y.median)), bad: mean(perCounty[f].map(y => y.bad)), years: perCounty[f].length }));
  const ref = raw.filter(r => Number(r.fips.slice(0, 2)) <= LAST_STATE_FIPS && population[r.fips] > 0);
  const natPop = ref.reduce((s, r) => s + population[r.fips], 0);
  if (!natPop) throw new Error('airTable: no county with both monitors and a population');
  const nat = ref.reduce((s, r) => s + r.m * population[r.fips], 0) / natPop;
  const d = Object.fromEntries(raw.map(r => [r.fips, { m: round(r.m, 1), bad: round(r.bad, 1), rr: round(r.m / nat, 3), years: r.years }]));
  return { d, nat: round(nat, 1), natPop, counties: raw.length };
}

/**
 * BEA regional price parities, all items (table SARPP line 1) → the latest year's price level of each state, U.S. = 1.
 * @param {Array<{GeoFips:string, TimePeriod:string, DataValue:string}>} rows
 */
function priceTable(rows) {
  const clean = (Array.isArray(rows) ? rows : []).filter(r => r && /^\d{5}$/.test(r.GeoFips || '') && /^\d{4}$/.test(r.TimePeriod || '') && Number(r.DataValue) > 0);
  const year = clean.map(r => r.TimePeriod).sort().pop();
  if (!year) throw new Error('priceTable: no usable rows');
  const latest = clean.filter(r => r.TimePeriod === year), nation = latest.find(r => r.GeoFips === '00000');
  if (!nation) throw new Error('priceTable: no United States row for ' + year);
  const states = latest.filter(r => r.GeoFips !== '00000' && r.GeoFips.slice(2) === '000' && Number(r.GeoFips.slice(0, 2)) <= LAST_STATE_FIPS);
  return { year: Number(year), states: states.length, d: Object.fromEntries(states.map(r => [r.GeoFips.slice(0, 2), round(Number(r.DataValue) / Number(nation.DataValue), 4)]).sort((a, b) => a[0] < b[0] ? -1 : 1)) };
}

/* a count of none is taken as not sent, rather than quiet, when it would be a rare accident: an empty month for an agency that
   counts ZERO_MONTH_MIN_MEAN or more in its other months (under 1 chance in 100), or an empty year for ZERO_YEAR_MIN_POP residents
   (18 property crimes a year at the U.S. rate). A year under LOW_YEAR_RATE per 100,000 for LOW_YEAR_MIN_POP residents or more (a
   twentieth of the U.S. rate; a judgement, not a published threshold) is treated the same way. */
const ZERO_MONTH_MIN_MEAN = 5, ZERO_YEAR_MIN_POP = 1000, LOW_YEAR_RATE = 90, LOW_YEAR_MIN_POP = 5000;

/* county names as agencies and FEMA write them differ in small ways: case, "St." / "Saint", punctuation, a trailing "County" */
const countyKey = (name) => String(name).toUpperCase().replace(/\b(SAINTE?|STE)\b/g, 'ST').replace(/[.'’]/g, '').replace(/[^A-Z0-9]+/g, ' ')
  .replace(/ (COUNTY|PARISH|BOROUGH|CENSUS AREA|MUNICIPALITY|CITY AND BOROUGH|PLANNING REGION)$/, '').trim();

/**
 * FBI agency rows for one year → property crimes per 100,000 residents by county and state, and each one's ratio to the U.S. rate.
 * Only agencies that reported all 12 months count. An agency's residents are the people in its own area (0 for state police,
 * campus police and the like, whose crimes are still counted where they happened). A county is kept when the residents its
 * reporting agencies cover are at least minCoverage of the county's population, so a county where the main agency did not
 * report is not shown as safe; a state row follows the same rule. The FBI service writes 0 for a month an agency did not send,
 * so an agency is also left out (as if it had not reported) when its zeros cannot be real: no property crime in a whole year for
 * ZERO_YEAR_MIN_POP residents or more, or an empty month (zero, counted by fetch-fbi-agencies.js) beside months that average ZERO_MONTH_MIN_MEAN or more, or a year under LOW_YEAR_RATE per 100,000 for LOW_YEAR_MIN_POP or more. Agencies listed under several counties, or under a county name two counties share, are left out.
 * @param {Array<{st:string, counties:string, off:number, months:number, pop:number}>} rows
 * @param {Object<string,[string,string]>} names  county FIPS → [name, state abbreviation]
 * @param {Object<string,number>} population      county FIPS → residents
 */
function crimeTable(rows, names, population, minCoverage) {
  const doubt = (r) => (r.pop >= ZERO_YEAR_MIN_POP && r.off === 0) || (r.pop >= LOW_YEAR_MIN_POP && r.off / r.pop * 1e5 < LOW_YEAR_RATE) || (r.zero > 0 && r.zero < r.months && r.off / (r.months - r.zero) >= ZERO_MONTH_MIN_MEAN);
  const byKey = {};
  for (const fips of Object.keys(names)) { const k = names[fips][1] + '|' + countyKey(names[fips][0]); byKey[k] = k in byKey ? null : fips; }
  const stateFips = Object.fromEntries(Object.keys(names).map(f => [names[f][1], f.slice(0, 2)]));
  const sums = {}, stateSums = {};
  const plus = (acc, key, r) => ({ ...acc, [key]: { off: ((acc[key] || {}).off || 0) + r.off, pop: ((acc[key] || {}).pop || 0) + r.pop } });
  let counted = { ...sums }, states = { ...stateSums }, unmatched = 0, doubtful = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || r.months !== 12 || !(r.off >= 0) || !(r.pop >= 0) || !stateFips[r.st]) continue;
    if (doubt(r)) { doubtful++; continue; }
    states = plus(states, stateFips[r.st], r);
    const fips = /[,;]/.test(r.counties) ? null : byKey[r.st + '|' + countyKey(r.counties)];
    if (fips) counted = plus(counted, fips, r); else unmatched++;
  }
  const ref = Object.keys(states).filter(st => Number(st) <= LAST_STATE_FIPS && states[st].pop > 0);
  const natOff = ref.reduce((s, st) => s + states[st].off, 0), natPop = ref.reduce((s, st) => s + states[st].pop, 0);
  if (!natPop || !natOff) throw new Error('crimeTable: no reporting agencies with residents');
  const nat = natOff / natPop * 1e5, row = (x) => ({ r: round(x.off / x.pop * 1e5, 0), rr: round(x.off / x.pop * 1e5 / nat, 3) });
  const kept = Object.keys(counted).sort().filter(f => counted[f].pop > 0 && population[f] > 0 && counted[f].pop / population[f] >= minCoverage);
  /* the same coverage rule for a state: its reporting agencies must cover enough of the state's residents */
  const statePop = Object.keys(population).reduce((acc, f) => ({ ...acc, [f.slice(0, 2)]: (acc[f.slice(0, 2)] || 0) + (population[f] || 0) }), {});
  const keptStates = Object.keys(states).sort().filter(st => states[st].pop > 0 && statePop[st] > 0 && states[st].pop / statePop[st] >= minCoverage);
  return { nat: round(nat, 0), natPop, counties: kept.length, unmatched, doubtful, d: Object.fromEntries(kept.map(f => [f, row(counted[f])])),
    state: Object.fromEntries(keptStates.map(st => [st, row(states[st])])) };
}

module.exports = { crimeTable, countyKey, priceTable, airTable, siteBundle, PLACES_MEASURES, parseCsvLine, padFips, isCountyFips, disasterTable, countyNames, jobsTable, healthTable, zipTable, zipExtras };
