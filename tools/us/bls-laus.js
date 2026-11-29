/* ROR Labs — recent county unemployment from the U.S. Bureau of Labor Statistics API (Local Area Unemployment Statistics).
   latestRates() is a pure transform; fetchSeries() does the downloading and needs BLS_API_KEY (free, 500 requests a day).
   The key is sent only to api.bls.gov, in the request body, and is never printed. */
'use strict';

const API_URL = 'https://api.bls.gov/publicAPI/v2/timeseries/data/';
const SERIES_PER_REQUEST = 50, MONTHS = 12, TIMEOUT_MS = 60000, RETRIES = 3, RETRY_WAIT_MS = 4000;
const NATIONAL_SERIES = 'LNU04000000';                                  /* U.S. unemployment rate, not seasonally adjusted (as county rates are) */
const countySeries = (fips) => 'LAUCN' + fips + '0000000003';           /* county unemployment rate */
const stateSeries = (st) => 'LAUST' + st + '0000000000003';             /* state unemployment rate, not seasonally adjusted */
const round = (n, digits) => { const p = Math.pow(10, digits); return Math.round(n * p) / p; };
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/** BLS rows of one series → {'2026-10': 4.1, …}, monthly values only. */
function monthly(rows) {
  const out = {};
  for (const r of Array.isArray(rows) ? rows : []) {
    const m = /^M(0[1-9]|1[0-2])$/.exec(r && r.period), v = Number(r && r.value);
    if (m && /^\d{4}$/.test(String(r.year)) && Number.isFinite(v) && v >= 0) out[r.year + '-' + m[1]] = v;
  }
  return out;
}

/**
 * Mean unemployment rate over 12 months, for every county and state that has all 12. County figures come out about a month
 * after the national one, so the window ends at the month most counties have reached; a month no series has (a lapse in
 * federal funding leaves such gaps) is simply not one of the 12.
 * @param {Object<string, Array>} series  BLS series id → its data rows
 * @returns {{period:string, natRate:number, d:Object, state:Object, counties:number}}
 */
function latestRates(series) {
  const nat = monthly(series[NATIONAL_SERIES]), countyIds = Object.keys(series).filter(id => /^LAUCN\d{5}0000000003$/.test(id));
  const lastMonths = countyIds.map(id => Object.keys(monthly(series[id])).sort().pop()).filter(Boolean);
  const tally = lastMonths.reduce((acc, m) => ({ ...acc, [m]: (acc[m] || 0) + 1 }), {});
  const end = Object.keys(tally).sort((a, b) => tally[b] - tally[a] || (a < b ? 1 : -1))[0];           /* the month most counties end at */
  const months = Object.keys(nat).sort().filter(m => !end || m <= end).slice(-MONTHS);
  if (months.length < MONTHS) throw new Error('latestRates: the national series has fewer than ' + MONTHS + ' months');
  const mean = (values) => values.reduce((s, v) => s + v, 0) / values.length;
  const natRate = mean(months.map(m => nat[m]));
  if (!(natRate > 0)) throw new Error('latestRates: no national rate');
  const d = {}, state = {};
  for (const id of Object.keys(series).sort()) {
    const county = /^LAUCN(\d{5})0000000003$/.exec(id), st = /^LAUST(\d{2})0000000000003$/.exec(id);
    if (!county && !st) continue;
    const m = monthly(series[id]);
    if (!months.every(k => k in m)) continue;                          /* a place missing any of the months is left to the older table */
    const u = mean(months.map(k => m[k])), row = { u: round(u, 1), rr: round(u / natRate, 3) };
    if (county) d[county[1]] = row; else state[st[1]] = row;
  }
  const span = (ym) => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5)), gap = span(months[months.length - 1]) - span(months[0]) + 1 > MONTHS;
  return { period: months[0] + ' to ' + months[months.length - 1] + (gap ? ' (the ' + MONTHS + ' months published in that span)' : ''), natRate: round(natRate, 2), d, state, counties: Object.keys(d).length };
}

/** Downloads the national series and every county and state series; returns {seriesId: rows}. */
async function fetchSeries(countyFips, stateFips, key, years, fetchImpl) {
  const doFetch = fetchImpl || fetch, ids = [NATIONAL_SERIES, ...stateFips.map(stateSeries), ...countyFips.map(countySeries)], out = {};
  for (let i = 0; i < ids.length; i += SERIES_PER_REQUEST) {
    const batch = ids.slice(i, i + SERIES_PER_REQUEST);
    for (let attempt = 0; ; attempt++) {
      let problem = '';
      try {
        const res = await doFetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS),
          body: JSON.stringify({ seriesid: batch, startyear: String(years[0]), endyear: String(years[1]), registrationkey: key }) });
        const body = await res.json();
        if (res.ok && body && body.status === 'REQUEST_SUCCEEDED') { for (const s of body.Results.series) out[s.seriesID] = s.data; break; }
        problem = 'HTTP ' + res.status + ' ' + String(body && body.status || '').slice(0, 40) + ' ' + String((body && body.message || [])[0] || '').slice(0, 80);
      } catch (e) { problem = e && e.name ? e.name : 'error'; }
      if (attempt >= RETRIES) throw new Error('BLS API: ' + problem);
      await wait(RETRY_WAIT_MS * (attempt + 1));
    }
  }
  return out;
}

module.exports = { latestRates, fetchSeries, monthly, NATIONAL_SERIES, countySeries, stateSeries };
