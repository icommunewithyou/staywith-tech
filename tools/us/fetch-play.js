/* Reads the public statistics behind Gut Check (site/play.html) and keeps a trimmed copy in tools/us/play/.
   - CDC BRFSS prevalence by state (data.cdc.gov dttw-5yxu): crude prevalence with its 95% confidence limits
   - CDC/NCHS NHIS adult summary statistics (data.cdc.gov 25m4-6qqq): the nation, by age and by sex
   - U.S. Census Bureau ACS 1-year tables, read through Census Reporter (api.censusreporter.org), which serves the
     Bureau's tables without a key: estimates with their 90% margins of error
   No key and no personal data is sent. Which rows become questions is decided in topics.json (build-play.js).
   node tools/us/fetch-play.js [brfss|nhis|acs] */
'use strict';
const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'play');
const CDC = 'https://data.cdc.gov/resource/';
const REPORTER = 'https://api.censusreporter.org/1.0/data/show/';
const YEAR = { brfss: 2025, nhis: 2025, acs: 2024 };
const NOT_STATES = ['US', 'UW', 'PR', 'GU', 'VI'];
const NHIS_GROUPS = ['Total', 'Age groups with 75+', 'Sex'];
const ACS_TABLES = ['B01001', 'B05002', 'B07003', 'B08301', 'B08303', 'B11001', 'B11005', 'B12001', 'B15003', 'B17001', 'B19001', 'B21001', 'B22003', 'B25003', 'B25024', 'B25034', 'B25040', 'B25044', 'B25070', 'B25081', 'B28002', 'C16001'];
const WAIT_MS = 60000;

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(WAIT_MS), headers: { 'User-Agent': 'public-statistics-reader' } });
  if (!res.ok) throw new Error(res.status + ' from ' + url.slice(0, 120));
  return res.json();
}
function soda(set, q) { return getJson(CDC + set + '.json?' + new URLSearchParams(q)); }
function write(name, data) {
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data).replace(/\],"/g, '],\n"') + '\n');
  process.stdout.write(name + ' written\n');
}

async function brfss() {
  const rows = await soda('dttw-5yxu', { $select: 'locationabbr,questionid,response,data_value,confidence_limit_low,confidence_limit_high,sample_size', $where: `year='${YEAR.brfss}' and break_out='Overall'`, $order: 'questionid,response,locationabbr', $limit: 20000 });
  const out = {};
  rows.filter(r => !NOT_STATES.includes(r.locationabbr) && r.data_value !== undefined).forEach(r => {
    const key = r.questionid + '|' + r.response;
    (out[key] = out[key] || []).push([r.locationabbr, Number(r.data_value), Number(r.confidence_limit_low), Number(r.confidence_limit_high)]);
  });
  write('brfss-' + YEAR.brfss + '.json', { source: CDC + 'dttw-5yxu', year: YEAR.brfss, columns: ['state', 'value', 'low', 'high'], rows: out });
}
async function nhis() {
  const rows = await soda('25m4-6qqq', { $where: `year='${YEAR.nhis}'`, $limit: 20000 });
  const out = {};
  rows.filter(r => NHIS_GROUPS.includes(r.grouping_category) && isFinite(Number(r.percentage))).forEach(r => {
    const limits = String(r.confidence_interval).split(',').map(Number);
    (out[r.outcome_or_indicator] = out[r.outcome_or_indicator] || []).push([r.group, Number(r.percentage), limits[0], limits[1]]);
  });
  write('nhis-' + YEAR.nhis + '.json', { source: CDC + '25m4-6qqq', year: YEAR.nhis, columns: ['group', 'value', 'low', 'high'], rows: out });
}
async function acs() {
  const release = 'acs' + YEAR.acs + '_1yr', rows = {}, names = {};
  for (const t of ACS_TABLES) {
    const d = await getJson(REPORTER + release + '?' + new URLSearchParams({ table_ids: t, geo_ids: '01000US,040|01000US' }));
    if (d.release.id !== release) throw new Error(t + ' came from ' + d.release.id);
    names[t] = [d.tables[t].title + ' / ' + d.tables[t].universe].concat(Object.entries(d.tables[t].columns).map(([k, c]) => k.slice(t.length) + ' ' + c.name));
    Object.keys(d.data).filter(g => !/US72$/.test(g)).forEach(g => {
      const cell = d.data[g][t], cols = Object.keys(cell.estimate).sort();
      (rows[t] = rows[t] || {})[g.replace(/^.*US/, '') || 'US'] = [cols.map(c => cell.estimate[c]), cols.map(c => cell.error[c])];
    });
  }
  write('acs-' + YEAR.acs + '.json', { source: REPORTER + release, year: YEAR.acs, columns: names, rows });
}

if (require.main === module) {
  const jobs = { brfss, nhis, acs }, only = process.argv[2];
  Promise.all(Object.keys(jobs).filter(k => !only || k === only).map(k => jobs[k]()))
    .catch(e => { process.stderr.write(e.stack + '\n'); process.exitCode = 1; });
}
module.exports = { YEAR };
