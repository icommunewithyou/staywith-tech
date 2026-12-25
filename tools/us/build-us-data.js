/* ROR Labs — builds the U.S. reference tables in api/us/ from public federal data.
   Run:  node tools/us/build-us-data.js            (reuses files already in tools/us/raw/)
         node tools/us/build-us-data.js --refresh  (downloads everything again)
   No API key is needed. Nothing personal is sent: every request is a plain download of a public dataset.
   ZIP codes: the Census file covers ZIP areas; GeoNames (CC BY 4.0) fills in PO-box and single-building ZIP codes that have no area.
   Outputs: api/us/disaster-data.js, jobs-data.js, health-data.js, air-data.js, zip-county.json, counties.json */
'use strict';
const fs = require('fs');
const path = require('path');
const T = require('./us-transform.js');
const CALIB = require('./us-calib.js');
const PM = require('./us-pm.js');
const { unzipEntry } = require('./zip-read.js');
const LAUS = require('./bls-laus.js');

const RAW = path.join(__dirname, 'raw');
const ENV_FILE = path.join(__dirname, '..', '..', '.env');
const OUT = path.join(__dirname, '..', '..', 'api', 'us');
const SITE_OUT = path.join(__dirname, '..', '..', 'site', 'assets', 'us');   /* public lookups the page reads on the device */
const REFRESH = process.argv.includes('--refresh');
const TODAY = new Date().toLocaleDateString('sv-SE');   /* local date as YYYY-MM-DD */
const USER_AGENT = 'us-data-build/1.0';
const TIMEOUT_MS = 180000;

const NRI_URL = 'https://services.arcgis.com/XG15cJAlne2vxtgt/arcgis/rest/services/National_Risk_Index_Counties/FeatureServer/0/query';
const NRI_FIELDS = 'STCOFIPS,STATEABBRV,COUNTY,POPULATION,EAL_VALB,EAL_VALT,NRI_VER';
const NRI_PAGE = 2000;
const PLACES_URL = 'https://data.cdc.gov/resource/swc5-untb.json';
const PLACES_LIMIT = 50000;
const ERS_URL = 'https://www.ers.usda.gov/media/5497/unemployment-and-median-household-income-for-the-united-states-states-and-counties-2000-23.csv';
const ERS_YEAR = 2023, ERS_INCOME_YEAR = 2022;
const ZCTA_URL = 'https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt';
/* EPA AirData: one file per year, every county with monitors, one row per day (county codes included) */
const AQI_YEARS = [2022, 2023, 2024], AQI_MIN_DAYS = 180;   /* a year counts when the county reported on at least half its days */
const aqiUrl = (year) => 'https://aqs.epa.gov/aqsweb/airdata/daily_aqi_by_county_' + year + '.zip';
/* BEA regional price parities by state (all items). The answer repeats the request, key included, so only its data rows are cached. */
const BEA_URL = 'https://apps.bea.gov/api/data', BEA_RETRIES = 4, BEA_WAIT_MS = 4000;
const FBI_YEAR = 2024, FBI_STATES = 51, FBI_MIN_COVERAGE = 0.8;   /* see fetch-fbi-agencies.js */
const GEONAMES_URL = 'https://download.geonames.org/export/zip/US.zip', GEONAMES_ENTRY = 'US.txt';
/* a build with far fewer rows than this means a source changed or a download was cut short */
/* Connecticut: FEMA and CDC use the 2022 planning regions (09110–09190), the ZIP and unemployment files the old counties (09001–09015).
   The two do not map one to one, so for these states a ZIP's county falls back to the state row. */
const KNOWN_CODE_GAP_STATES = ['09'];
const MIN_COUNTIES = { disaster: 3100, jobs: 3100, health: 2800, air: 700, crime: 1800, pm: 450 }, MIN_ZIPS = 30000;

async function download(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' from ' + new URL(url).host);
  return res.text();
}
/** Text of a raw file, downloaded once and kept in tools/us/raw/. */
async function cached(name, load) {
  const file = path.join(RAW, name);
  if (!REFRESH && fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  const text = await load();
  fs.mkdirSync(RAW, { recursive: true });
  fs.writeFileSync(file, text);
  return text;
}
/** An API key from .env, or '' when the file or the line is missing. Keys are only ever sent to the agency that issued them. */
function envKey(name) {
  if (!fs.existsSync(ENV_FILE)) return '';
  const line = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).find(l => l.startsWith(name + '='));
  return line ? line.slice(name.length + 1).trim().replace(/^(['"])(.*)\1$/, '$2') : '';
}
function requireRows(label, n, min) { if (n < min) throw new Error(label + ': only ' + n + ' rows (expected at least ' + min + ')'); }

async function loadNri() {
  const pages = [];
  for (;;) {
    const q = new URLSearchParams({ where: '1=1', outFields: NRI_FIELDS, returnGeometry: 'false', orderByFields: 'STCOFIPS', resultOffset: String(pages.flat().length), resultRecordCount: String(NRI_PAGE), f: 'json' });
    const j = JSON.parse(await download(NRI_URL + '?' + q));
    if (j.error || !Array.isArray(j.features)) throw new Error('FEMA NRI: ' + JSON.stringify(j.error || 'no features'));
    pages.push(j.features.map(f => f.attributes));
    if (!j.features.length || !j.exceededTransferLimit) break;
  }
  return JSON.stringify(pages.flat());
}
function loadPlaces() {
  const q = new URLSearchParams({ $select: 'locationid,measureid,data_value,totalpop18plus,year',
    $where: "data_value_type='Age-adjusted prevalence' AND measureid in(" + T.PLACES_MEASURES.map(m => "'" + m + "'").join(',') + ')', $limit: String(PLACES_LIMIT) });
  return download(PLACES_URL + '?' + q).then(text => {
    const rows = JSON.parse(text);   /* an error body is an object, not a list: never cache it */
    if (!Array.isArray(rows)) throw new Error('CDC PLACES: ' + text.slice(0, 200));
    if (rows.length >= PLACES_LIMIT) throw new Error('CDC PLACES: result hit the ' + PLACES_LIMIT + '-row limit');
    return text;
  });
}

async function downloadZipEntry(url, entry) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' from ' + new URL(url).host);
  return unzipEntry(Buffer.from(await res.arrayBuffer()), entry).toString('utf8');
}
const loadGeoNames = () => downloadZipEntry(GEONAMES_URL, GEONAMES_ENTRY);
const loadAqi = (year) => downloadZipEntry(aqiUrl(year), 'daily_aqi_by_county_' + year + '.csv');
const PM_YEAR = 2025, loadPm = () => downloadZipEntry('https://aqs.epa.gov/aqsweb/airdata/annual_conc_by_monitor_' + PM_YEAR + '.zip', 'annual_conc_by_monitor_' + PM_YEAR + '.csv');
async function loadPrices(key) {
  const query = new URLSearchParams({ UserID: key, method: 'GetData', datasetname: 'Regional', TableName: 'SARPP', LineCode: '1', GeoFips: 'STATE', Year: 'LAST5', ResultFormat: 'JSON' });
  for (let attempt = 0; ; attempt++) {
    let problem = '';
    try {
      const res = await fetch(BEA_URL + '?' + query, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const body = await res.json().catch(() => null), rows = body && body.BEAAPI && body.BEAAPI.Results && body.BEAAPI.Results.Data;
      if (res.ok && Array.isArray(rows) && rows.length) return JSON.stringify(rows.map(r => ({ GeoFips: r.GeoFips, TimePeriod: r.TimePeriod, DataValue: r.DataValue })));
      problem = 'HTTP ' + res.status;                 /* the service often answers 503 or an empty page for a moment */
    } catch (e) { problem = e && e.name ? e.name : 'error'; }
    if (attempt >= BEA_RETRIES) throw new Error('BEA API: ' + problem);
    await new Promise(resolve => setTimeout(resolve, BEA_WAIT_MS * (attempt + 1)));
  }
}

function writeTable(file, globalName, title, data) {
  const head = '/* ROR Labs — ' + title + '. Generated by tools/us/build-us-data.js on ' + TODAY + '. Do not edit by hand. */\n';
  const wrap = '(function(root,data){if(typeof module==="object"&&module.exports){module.exports=data;}else{root.' + globalName + '=data;}})(typeof self!=="undefined"?self:this,';
  fs.writeFileSync(path.join(OUT, file), head + wrap + JSON.stringify(data) + ');\n');
}
function mostCommon(values) {
  const count = values.reduce((acc, v) => ({ ...acc, [v]: (acc[v] || 0) + 1 }), {});
  const top = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  if (top === undefined || top === 'undefined') throw new Error('mostCommon: the source no longer carries this field');
  return top;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(SITE_OUT, { recursive: true });
  const [nriText, placesText, ersText, zctaText, postalText] = await Promise.all([
    cached('fema-nri-counties.json', loadNri), cached('cdc-places-counties.json', loadPlaces),
    cached('ers-unemployment.csv', () => download(ERS_URL)), cached('census-zcta-county.txt', () => download(ZCTA_URL)), cached('geonames-us-postal.txt', loadGeoNames)]);
  const aqiTexts = await Promise.all(AQI_YEARS.map(y => cached('epa-daily-aqi-' + y + '.csv', () => loadAqi(y))));

  const nri = JSON.parse(nriText), disaster = T.disasterTable(nri), nriVersion = mostCommon(nri.map(f => f.NRI_VER));
  requireRows('FEMA NRI', disaster.counties, MIN_COUNTIES.disaster);
  writeTable('disaster-data.js', 'RORUSDisaster', 'U.S. natural-hazard expected annual building loss per resident, by county', {
    meta: { built: TODAY, version: nriVersion, unit: 'USD per resident per year', natPerCap: disaster.natPerCap, natLoss: disaster.natLoss, natPop: disaster.natPop, counties: disaster.counties,
      ref: '50 states + DC', sources: ['FEMA National Risk Index · Expected Annual Loss, building value (EAL_VALB) ÷ POPULATION · ' + nriVersion] },
    d: disaster.d, state: disaster.state });

  /* fine particles by county (us-pm.js): EPA annual PM2.5 + open TRI facilities (fetch-tri-facilities.js) for the near-source part */
  const population = Object.fromEntries(nri.map(f => [T.padFips(f.STCOFIPS), Number(f.POPULATION) || 0]));
  const triFile = path.join(RAW, 'tri-open-facilities.json');
  if (!fs.existsSync(triFile)) throw new Error('missing ' + triFile + ': run node tools/us/fetch-tri-facilities.js first');
  const triData = JSON.parse(fs.readFileSync(triFile, 'utf8'));
  const pm = PM.pmTable(await cached('epa-annual-conc-' + PM_YEAR + '.csv', loadPm), population, triData.d, PM.landArea(zctaText));
  requireRows('EPA annual PM2.5', pm.measured, MIN_COUNTIES.pm);
  writeTable('pm-data.js', 'RORUSPm', 'U.S. fine particles (PM2.5) and their share of health loss, by county', {
    meta: { built: TODAY, year: PM_YEAR, paf: pm.nat.paf, pmNat: pm.nat.pm, dpmNat: pm.nat.dpm, measured: pm.measured, counties: pm.counties, ...pm.params,
      fields: { rr: 'PAF ÷ U.S. PAF', pm: 'annual mean PM2.5, µg/m³ (state mean where the county has no monitor)', dpm: 'near-source addition, µg/m³ (assumption)', n: 'open TRI facilities', level: 'county or state' },
      sources: ['U.S. EPA AirData · Annual concentration by monitor, PM2.5 FRM/FEM (88101), ' + PM_YEAR, triData.meta.source + ' · ' + triData.meta.built, 'U.S. Census Bureau 2020 county land area',
        'World Health Organization, WHO global air quality guidelines (2021) · all-cause mortality ×1.08 per 10 µg/m³ PM2.5, guideline 5 µg/m³'] },
    d: pm.d, state: pm.state });

  /* national baseline: loss per adult in each of the nine areas (figures and sources in us-calib.js); the PM2.5 share of M1 moves to M7 */
  const calib = require('./us-macro.js').withMacro(require('./us-legal.js').withFines(CALIB.calibration(disaster.natLoss, undefined, pm.nat.paf)));   /* + fines and forfeits in M9, the other areas as they are; + the dollar and loan rates (us-macro.js) */
  writeTable('calib-data.js', 'RORUSCalib', 'U.S. engine calibration: national yearly loss per adult by area', { meta: { built: TODAY, ...calib.meta }, L: calib.L, W: calib.W });

  const jobsBase = T.jobsTable(ersText, ERS_YEAR, ERS_INCOME_YEAR);
  requireRows('USDA ERS', jobsBase.counties, MIN_COUNTIES.jobs);
  /* with a BLS key: the latest 12 months replace the annual average wherever the county has all 12; the income column stays */
  const blsKey = envKey('BLS_API_KEY'), thisYear = Number(TODAY.slice(0, 4));
  const latest = blsKey ? LAUS.latestRates(JSON.parse(await cached('bls-laus-latest.json', async () => JSON.stringify(await LAUS.fetchSeries(Object.keys(jobsBase.d), Object.keys(jobsBase.state), blsKey, [thisYear - 1, thisYear]))))) : null;
  if (latest) requireRows('BLS LAUS', latest.counties, MIN_COUNTIES.jobs - 200);
  const newer = (base, fresh) => Object.fromEntries(Object.keys(base).map(k => [k, fresh[k] ? { ...base[k], ...fresh[k] } : base[k]]));
  const jobs = latest ? { ...jobsBase, natRate: latest.natRate, d: newer(jobsBase.d, latest.d), state: newer(jobsBase.state, latest.state) } : jobsBase;
  const jobsPeriod = latest ? latest.period : String(ERS_YEAR), keptOld = latest ? Object.keys(jobsBase.d).filter(f => !latest.d[f]).length : 0;
  writeTable('jobs-data.js', 'RORUSJobs', 'U.S. unemployment rate (annual average) and median household income, by county', {
    meta: { built: TODAY, year: ERS_YEAR, period: jobsPeriod, olderRows: keptOld, incomeYear: ERS_INCOME_YEAR, natRate: jobs.natRate, natIncome: jobs.natIncome, counties: jobs.counties,
      sources: [latest ? 'BLS Local Area Unemployment Statistics · mean of the monthly rates ' + latest.period + ' (BLS API); counties without all 12 months keep the ' + ERS_YEAR + ' annual average' : 'BLS Local Area Unemployment Statistics · annual average ' + ERS_YEAR + ' (via USDA ERS county-level data sets)',
        'Census Bureau SAIPE · median household income ' + ERS_INCOME_YEAR + ' (via USDA ERS county-level data sets)'] },
    d: jobs.d, state: jobs.state });

  const places = JSON.parse(placesText), health = T.healthTable(places), placesYear = mostCommon(places.map(r => r.year));
  requireRows('CDC PLACES', health.counties, MIN_COUNTIES.health);
  writeTable('health-data.js', 'RORUSHealth', 'U.S. adult health measures (age-adjusted prevalence, %), by county', {
    meta: { built: TODAY, year: +placesYear, measures: health.measures, nat: health.nat, natMethod: 'adult-population-weighted mean of the counties in this table (states only; counties the source does not publish are not in it)', dropped: health.dropped,
      counties: health.counties, sources: ['CDC PLACES: Local Data for Better Health, county data · age-adjusted prevalence · ' + placesYear] },
    d: health.d, state: health.state });

  const air = T.airTable(aqiTexts, population, AQI_MIN_DAYS), airYears = AQI_YEARS[0] + '–' + AQI_YEARS[AQI_YEARS.length - 1];
  requireRows('EPA AirData', air.counties, MIN_COUNTIES.air);
  writeTable('air-data.js', 'RORUSAir', 'U.S. outdoor air quality (daily AQI), by county with monitors', {
    meta: { built: TODAY, years: AQI_YEARS, minDays: AQI_MIN_DAYS, nat: air.nat, natMethod: 'population-weighted mean of the county values (50 states + DC, counties with monitors only)', counties: air.counties,
      fields: { m: 'mean of the yearly median AQI', bad: 'days a year with AQI over 100', rr: 'm ÷ nat', years: 'years with enough measured days' },
      sources: ['U.S. EPA AirData · Daily AQI by County · ' + airYears] },
    d: air.d });

  /* state price levels (BEA); without a key the income step simply is not price-adjusted */
  const beaKey = envKey('BEA_API_KEY'), prices = beaKey ? T.priceTable(JSON.parse(await cached('bea-rpp-state.json', () => loadPrices(beaKey)))) : null;
  if (prices) { requireRows('BEA price parities', prices.states, 51);
    writeTable('price-data.js', 'RORUSPrices', 'U.S. regional price parities, all items, by state (U.S. = 1)', { meta: { built: TODAY, year: prices.year, states: prices.states, sources: ['U.S. Bureau of Economic Analysis · Regional Price Parities, all items (SARPP) · ' + prices.year] }, d: prices.d }); }

  /* property crime by county (FBI agencies added up): only when fetch-fbi-agencies.js has saved every state */
  const fbiDir = path.join(RAW, 'fbi', String(FBI_YEAR)), fbiFiles = fs.existsSync(fbiDir) ? fs.readdirSync(fbiDir).filter(f => /^[A-Z]{2}\.json$/.test(f)) : [];
  const crime = fbiFiles.length >= FBI_STATES ? T.crimeTable(fbiFiles.flatMap(f => JSON.parse(fs.readFileSync(path.join(fbiDir, f), 'utf8'))), T.countyNames(nri), population, FBI_MIN_COVERAGE) : null;
  if (crime) { requireRows('FBI agencies', crime.counties, MIN_COUNTIES.crime);
    writeTable('crime-data.js', 'RORUSCrime', 'U.S. property crime known to police per 100,000 residents, by county', { meta: { built: TODAY, year: FBI_YEAR, nat: crime.nat, counties: crime.counties, minCoverage: FBI_MIN_COVERAGE,
      doubtful: crime.doubtful,
      method: 'agencies that reported all 12 months, added up by county, leaving out agencies whose empty months or near-empty year cannot be real; a county is kept when those agencies cover at least ' + FBI_MIN_COVERAGE * 100 + '% of its residents', sources: ['Federal Bureau of Investigation, Crime Data Explorer · property crime by agency · ' + FBI_YEAR] }, d: crime.d, state: crime.state }); }

  const areaZips = T.zipTable(zctaText);
  requireRows('Census ZCTA', Object.keys(areaZips).length, MIN_ZIPS);
  /* ZIP codes with no ZIP area (PO boxes, single buildings): county from GeoNames, kept only where the other tables know that county */
  const countyNames = T.countyNames(nri), stateFips = Object.fromEntries(Object.keys(countyNames).map(f => [countyNames[f][1], f.slice(0, 2)]));
  const postal = T.zipExtras(postalText, stateFips, areaZips), usable = (f) => Boolean(disaster.d[f]) || KNOWN_CODE_GAP_STATES.includes(f.slice(0, 2));
  const extras = Object.fromEntries(Object.keys(postal).filter(z => usable(postal[z])).map(z => [z, postal[z]])), extraCount = Object.keys(extras).length;
  const merged = { ...extras, ...areaZips }, zips = Object.fromEntries(Object.keys(merged).sort().map(z => [z, merged[z]])), zipCount = Object.keys(zips).length;
  /* every ZIP must land on a county the other tables know, except where a source still uses pre-2022 Connecticut counties */
  const unmatched = Object.keys(zips).filter(z => !disaster.d[zips[z]]), strays = unmatched.filter(z => !KNOWN_CODE_GAP_STATES.includes(zips[z].slice(0, 2)));
  if (strays.length) throw new Error('Census ZCTA: ' + strays.length + ' ZIP areas point at counties missing from the FEMA table, e.g. ' + strays.slice(0, 5).join(' '));
  fs.writeFileSync(path.join(OUT, 'zip-county.json'), JSON.stringify({ meta: { built: TODAY, zips: zipCount, fromPostalFile: extraCount, postalSource: 'GeoNames postal codes (CC BY 4.0, geonames.org) · ZIP codes without a ZIP area', stateFallback: { states: KNOWN_CODE_GAP_STATES, zips: unmatched.length },
    source: 'U.S. Census Bureau 2020 ZCTA-to-county relationship file · county with the largest land-area share of each ZIP Code Tabulation Area' }, d: zips }) + '\n');
  fs.writeFileSync(path.join(OUT, 'counties.json'), JSON.stringify(T.countyNames(nri)) + '\n');

  /* the page downloads these two whole (no ZIP or county is ever sent to a server) and looks the answer up on the device */
  const names = T.countyNames(nri), bundle = T.siteBundle(disaster, jobs, health, names, air, prices, crime, pm);
  fs.writeFileSync(path.join(SITE_OUT, 'regions.json'), JSON.stringify({ meta: { built: TODAY, measures: health.measures, natHealth: health.nat, natRate: jobs.natRate, natAir: air.nat, natPm: pm.nat.pm,
    years: { disaster: nriVersion, pm: PM_YEAR, jobs: jobsPeriod, health: +placesYear, air: airYears, ...(prices ? { prices: prices.year } : {}), ...(crime ? { crime: FBI_YEAR } : {}) }, sources: ['FEMA National Risk Index', 'U.S. Bureau of Labor Statistics', 'CDC PLACES', 'U.S. EPA AirData', 'U.S. EPA Toxics Release Inventory'] }, c: bundle.c, s: bundle.s }) + '\n');
  fs.writeFileSync(path.join(SITE_OUT, 'zip-county.json'), JSON.stringify(zips) + '\n');

  process.stdout.write(['calib    F ' + calib.meta.F + ' · weights ' + Object.keys(calib.W).map(k => k + ' ' + calib.W[k]).join(' ') + String.fromCharCode(10)].join(''));
  process.stdout.write(['disaster ' + disaster.counties + ' counties · ' + nriVersion + ' · national $' + disaster.natPerCap + ' per resident',
    'jobs     ' + jobs.counties + ' counties · ' + jobsPeriod + (latest ? ' (' + keptOld + ' keep ' + ERS_YEAR + ')' : '') + ' · national ' + jobs.natRate + '%',
    'health   ' + health.counties + ' counties · ' + placesYear + ' · dropped as incomplete: ' + (health.dropped.join(' ') || 'none'), 'prices   ' + (prices ? prices.states + ' states · ' + prices.year + ' · e.g. CA ' + prices.d['06'] + ', MS ' + prices.d['28'] : 'skipped (no BEA key)'), 'crime    ' + (crime ? crime.counties + ' counties, ' + Object.keys(crime.state).length + ' states · ' + FBI_YEAR + ' · U.S. ' + crime.nat + ' per 100,000 · ' + crime.unmatched + ' agencies not placed in a county · ' + crime.doubtful + ' left out for zeros that cannot be real' : 'skipped (' + fbiFiles.length + ' of ' + FBI_STATES + ' state files; run fetch-fbi-agencies.js)'), 'air      ' + air.counties + ' counties with monitors · ' + airYears + ' · U.S. median AQI ' + air.nat, 'zip      ' + zipCount + ' ZIP codes (' + extraCount + ' from GeoNames, ' + (Object.keys(postal).length - extraCount) + ' skipped) · ' + unmatched.length + ' use the state fallback', ''].join('\n'));
}

main().catch(err => { process.stderr.write('build-us-data failed: ' + err.message + '\n'); process.exit(1); });
