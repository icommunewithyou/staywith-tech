'use strict';
/* Fine particles (PM2.5) by county → the share of health loss owed to them, for the disaster/environment area (M7).
   1. Measured: EPA AirData annual concentration by monitor, parameter 88101 (PM2.5 FRM/FEM), the annual-standard rows
      (Pollutant Standard "PM25 Annual 2024") with a complete year. Smoke and other exceptional events stay in (they are
      what people breathed). Monitors → sites → county mean. Counties without a monitor take their state's
      population-weighted mean (level 'state').
   2. Near-source (assumption): monitors sit away from most plants, so a county full of industry gets an added
      concentration from the count of open Toxics Release Inventory facilities (EPA Envirofacts):
        ΔPM2.5 = min(CAP_UG, UG·log2(1 + ratio)),  ratio = the larger of (facilities per km² ÷ U.S.) and (facilities ÷ the mean county's)
      Facility counts say nothing about size or how close people live, so this is a quarter of the Korean step (which uses
      measured emissions): at most +2.5 µg/m³.
   PAF = 1 − RR^(−max(0, PM2.5 + Δ − CF)/10), RR 1.08 per 10 µg/m³ (WHO 2021 air quality guidelines, all-cause
   mortality), CF 5 µg/m³. rr = PAF ÷ the population-weighted U.S. PAF (50 states + DC), so its U.S. mean is 1. */
const { parseCsvLine, isCountyFips } = require('./us-transform.js');

const RR10 = 1.08, CF = 5, UG = 0.5, CAP_UG = 2.5, MIN_RR = 0.01, LAST_STATE_FIPS = 56;
const STANDARD = 'PM25 Annual 2024', EVENT_ORDER = ['Events Included', 'No Events', 'Concurred Events Excluded', 'Events Excluded'];
const round = (n, d) => { const p = Math.pow(10, d); return Math.round(n * p) / p; };
const paf = (pm) => 1 - Math.pow(RR10, -Math.max(0, pm - CF) / 10);

/** EPA annual_conc_by_monitor CSV → {county FIPS: mean PM2.5 µg/m³} */
function monitorMeans(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean), head = parseCsvLine(lines[0]);
  const col = (n) => { const i = head.indexOf(n); if (i < 0) throw new Error('monitorMeans: missing column ' + n); return i; };
  const iS = col('State Code'), iC = col('County Code'), iSite = col('Site Num'), iPoc = col('POC'), iPar = col('Parameter Code'), iStd = col('Pollutant Standard'),
    iEv = col('Event Type'), iOk = col('Completeness Indicator'), iMean = col('Arithmetic Mean');
  const best = {};   /* one row per monitor: the event type first in EVENT_ORDER */
  for (const line of lines.slice(1)) {
    const c = parseCsvLine(line);
    if (c[iPar] !== '88101' || c[iStd] !== STANDARD || c[iOk] !== 'Y') continue;
    const v = Number(c[iMean]), rank = EVENT_ORDER.indexOf(c[iEv]); if (!Number.isFinite(v) || v < 0 || rank < 0) continue;
    const fips = String(c[iS]).padStart(2, '0') + String(c[iC]).padStart(3, '0'); if (!isCountyFips(fips)) continue;
    const key = fips + '|' + c[iSite] + '|' + c[iPoc];
    if (!best[key] || rank < best[key].rank) best[key] = { fips, site: c[iSite], v, rank };
  }
  const site = {};
  for (const m of Object.values(best)) (site[m.fips + '|' + m.site] = site[m.fips + '|' + m.site] || { fips: m.fips, v: [] }).v.push(m.v);
  const county = {};
  for (const s of Object.values(site)) (county[s.fips] = county[s.fips] || []).push(s.v.reduce((a, b) => a + b, 0) / s.v.length);
  return Object.fromEntries(Object.keys(county).map(f => [f, county[f].reduce((a, b) => a + b, 0) / county[f].length]));
}

/** census ZCTA-county relationship file → {county FIPS: land km²} */
function landArea(zctaText) {
  const lines = zctaText.split(/\r?\n/).filter(Boolean), head = lines[0].split('|');
  const iF = head.indexOf('GEOID_COUNTY_20'), iA = head.indexOf('AREALAND_COUNTY_20');
  if (iF < 0 || iA < 0) throw new Error('landArea: missing county columns');
  const out = {};
  for (const l of lines.slice(1)) { const c = l.split('|'), f = c[iF], a = Number(c[iA]); if (/^\d{5}$/.test(f) && a > 0) out[f] = a / 1e6; }
  return out;
}

/**
 * @param {string} annualText  EPA annual_conc_by_monitor CSV   @param {Object<string,number>} population  county FIPS → residents
 * @param {Object<string,number>} tri  county FIPS → open TRI facilities   @param {Object<string,number>} area  county FIPS → land km²
 */
function pmTable(annualText, population, tri, area) {
  const measured = monitorMeans(annualText);
  const counties = Object.keys(population).filter(f => isCountyFips(f) && population[f] > 0 && +f.slice(0, 2) <= LAST_STATE_FIPS);
  const stateOf = (f) => f.slice(0, 2), st = {};
  for (const f of counties) if (measured[f] != null) { const s = st[stateOf(f)] = st[stateOf(f)] || { w: 0, v: 0 }; s.w += population[f]; s.v += population[f] * measured[f]; }
  const allW = Object.values(st).reduce((a, s) => a + s.w, 0), allV = Object.values(st).reduce((a, s) => a + s.v, 0);
  if (!allW) throw new Error('pmTable: no county has both a monitor and a population');
  const N = counties.reduce((a, f) => a + (tri[f] || 0), 0), A = counties.reduce((a, f) => a + (area[f] || 0), 0), meanN = N / counties.length;
  if (!(N > 0) || !(A > 0)) throw new Error('pmTable: no TRI facilities or no land area: rerun fetch-tri-facilities.js / check the ZCTA file');
  const row = {};
  let natW = 0, natPaf = 0, natPm = 0;
  for (const f of counties) {
    const s = st[stateOf(f)], pm = measured[f] != null ? measured[f] : s ? s.v / s.w : allV / allW;
    const n = tri[f] || 0, ratio = Math.max(area[f] ? (n / area[f]) / (N / A) : 0, n / meanN);
    const dpm = Math.min(CAP_UG, UG * Math.log2(1 + ratio));
    row[f] = { pm, dpm, n, level: measured[f] != null ? 'county' : 'state', paf: paf(pm + dpm) };
    natW += population[f]; natPaf += population[f] * row[f].paf; natPm += population[f] * pm;
  }
  natPaf /= natW;
  const d = {}, state = {};
  for (const f of counties) {
    const o = row[f], rr = Math.max(MIN_RR, o.paf / natPaf);
    d[f] = { rr: round(rr, 3), pm: round(o.pm, 1), dpm: round(o.dpm, 1), n: o.n, level: o.level };
    const s = state[stateOf(f)] = state[stateOf(f)] || { w: 0, rr: 0, pm: 0 }; s.w += population[f]; s.rr += population[f] * rr; s.pm += population[f] * o.pm;
  }
  for (const k of Object.keys(state)) state[k] = { rr: round(state[k].rr / state[k].w, 3), pm: round(state[k].pm / state[k].w, 1) };
  return { d, state, nat: { paf: round(natPaf, 4), pm: round(natPm / natW, 1), dpm: round(counties.reduce((a, f) => a + population[f] * row[f].dpm, 0) / natW, 1) },
    measured: Object.keys(measured).length, counties: counties.length, params: { rr10: RR10, cf: CF, ug: UG, capUg: CAP_UG, standard: STANDARD } };
}

module.exports = { pmTable, monitorMeans, landArea, paf, RR10, CF };
