/* ROR Labs — downloads one year of property-crime counts for every U.S. law-enforcement agency from the FBI Crime Data Explorer.
   The FBI publishes no county totals, only agencies, so build-us-data.js adds the agencies up by county (us-transform.js crimeTable).
   Run:  node tools/us/fetch-fbi-agencies.js            (resumes: states already saved in tools/us/raw/fbi/<year>/ are skipped)
   Needs DATA_GOV_API_KEY in .env (free, api.data.gov). The key is sent only to api.usa.gov and is never printed.
         node tools/us/fetch-fbi-agencies.js --recheck  (files saved without the count of empty months: asks again for the larger agencies whose year looks low)
   About 19,000 requests; takes about two to three hours at the gentle pace the service tolerates, and can be stopped and started again. */
'use strict';
const fs = require('fs');
const path = require('path');

const YEAR = 2024, OFFENSE = 'P';   /* P = property crime (burglary, larceny-theft, motor-vehicle theft) */
const BASE = 'https://api.usa.gov/crime/fbi/cde';
const OUT = path.join(__dirname, 'raw', 'fbi', String(YEAR));
const ENV_FILE = path.join(__dirname, '..', '..', '.env');
const CONCURRENCY = 1, PAUSE_MS = 350, RETRIES = 6, TIMEOUT_MS = 45000, RETRY_WAIT_MS = 2500, REFUSED_WAIT_MS = 60000;   /* the service refuses (403/429) for a while when asked too fast */
const RECHECK_MIN_POP = 5000, RECHECK_BELOW_RATE = 900;   /* --recheck: agencies of 5,000 residents or more whose year is under about half the U.S. rate */
const STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO', 'MT',
  'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];

function apiKey() {
  const line = fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/).find(l => /^DATA_GOV_API_KEY=/.test(l));
  const key = line ? line.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2') : '';
  if (!key) throw new Error('DATA_GOV_API_KEY is empty in .env');
  return key;
}
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

/** JSON from the FBI service; the error never carries the request address (it holds the key). */
async function getJson(route, key) {
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    try {
      const res = await fetch(BASE + route + (route.includes('?') ? '&' : '?') + 'API_KEY=' + encodeURIComponent(key), { signal: AbortSignal.timeout(TIMEOUT_MS) });
      status = res.status;
      if (res.ok) return await res.json();
      if (status === 404) return null;
    } catch (e) { status = status || -1; }
    if (attempt >= RETRIES) throw new Error('FBI service: no answer for ' + route.split('?')[0] + ' (last status ' + status + ')');
    await wait(status === 403 || status === 429 ? REFUSED_WAIT_MS : RETRY_WAIT_MS * (attempt + 1));
  }
}

/** One agency's year: offences counted, months listed, the residents it serves (0 for agencies without their own area) and how
    many of the months are 0 (the service writes 0 for a month an agency did not send; crimeTable judges whether a 0 can be real). */
function agencyYear(body) {
  const actuals = (body && body.offenses && body.offenses.actuals) || {}, name = Object.keys(actuals).find(k => / Offenses$/.test(k));
  if (!name) return { off: 0, months: 0, pop: 0, zero: 0 };
  const values = Object.values(actuals[name]).filter(v => typeof v === 'number' && Number.isFinite(v));
  const label = name.replace(/ Offenses$/, ''), people = ((body.populations || {}).population || {})[label] || {};
  const pops = Object.values(people).filter(v => typeof v === 'number' && v > 0);
  return { off: values.reduce((s, v) => s + v, 0), months: values.length, pop: pops.length ? Math.max(...pops) : 0, zero: values.filter(v => v === 0).length };
}

async function fetchState(st, key) {
  const byCounty = await getJson('/agency/byStateAbbr/' + st, key);
  if (!byCounty || typeof byCounty !== 'object') throw new Error('FBI service: no agency list for ' + st);
  const agencies = Object.values(byCounty).flat().filter(a => a && typeof a.ori === 'string');
  const rows = new Array(agencies.length);
  let next = 0;
  async function worker() {
    for (;;) {
      const i = next++;
      if (i >= agencies.length) return;
      const a = agencies[i], body = await getJson('/summarized/agency/' + encodeURIComponent(a.ori) + '/' + OFFENSE + '?from=01-' + YEAR + '&to=12-' + YEAR, key);
      await wait(PAUSE_MS);                          /* a burst of a few thousand requests gets this computer's address refused for a while */
      rows[i] = { ori: a.ori, st, counties: String(a.counties || ''), type: String(a.agency_type_name || ''), ...agencyYear(body) };
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  return rows;
}

/** Files saved before empty months were counted: asks again for the agencies whose year looks low, and adds the count. */
async function recheck(key) {
  const low = (r) => r.months === 12 && r.zero === undefined && r.pop >= RECHECK_MIN_POP && r.off / r.pop * 1e5 < RECHECK_BELOW_RATE;
  for (const st of STATES) {
    const file = path.join(OUT, st + '.json');
    if (!fs.existsSync(file)) continue;
    const rows = JSON.parse(fs.readFileSync(file, 'utf8')), todo = rows.filter(low).length;
    if (!todo) continue;
    const started = Date.now(), next = [];
    for (const r of rows) {
      if (!low(r)) { next.push(r); continue; }
      const body = await getJson('/summarized/agency/' + encodeURIComponent(r.ori) + '/' + OFFENSE + '?from=01-' + YEAR + '&to=12-' + YEAR, key);
      await wait(PAUSE_MS);
      const fresh = agencyYear(body);
      next.push(fresh.months === r.months ? { ...r, ...fresh } : r);   /* an empty or odd answer never replaces a saved year */
    }
    fs.writeFileSync(file + '.part', JSON.stringify(next));
    fs.renameSync(file + '.part', file);
    process.stdout.write(st + ' rechecked ' + todo + ' agencies, ' + next.filter(r => r.zero > 0 && r.pop >= RECHECK_MIN_POP).length + ' with empty months, ' + Math.round((Date.now() - started) / 1000) + 's\n');
  }
  process.stdout.write('recheck done\n');
}

async function main() {
  const key = apiKey();
  if (process.argv.includes('--recheck')) return recheck(key);
  fs.mkdirSync(OUT, { recursive: true });
  for (const st of STATES) {
    const file = path.join(OUT, st + '.json');
    if (fs.existsSync(file)) continue;
    const started = Date.now(), rows = await fetchState(st, key);
    fs.writeFileSync(file + '.part', JSON.stringify(rows));   /* written whole, then renamed: a cut-short file is never mistaken for a finished state */
    fs.renameSync(file + '.part', file);
    process.stdout.write(st + ' ' + rows.length + ' agencies, ' + rows.filter(r => r.months === 12).length + ' with 12 months, ' + Math.round((Date.now() - started) / 1000) + 's\n');
  }
  process.stdout.write('done: ' + fs.readdirSync(OUT).length + ' state files in tools/us/raw/fbi/' + YEAR + '\n');
}

if (require.main === module) main().catch(err => { process.stderr.write('fetch-fbi-agencies failed: ' + err.message + '\n'); process.exit(1); });
module.exports = { agencyYear };
