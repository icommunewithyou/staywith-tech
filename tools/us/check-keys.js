/* ROR Labs — checks that the U.S. agency API keys in .env are accepted, without ever printing a key.
   Run:  node tools/us/check-keys.js
   Each key is sent only to the agency that issued it. Response bodies are never printed (some echo the key back):
   only the HTTP status and a short verdict worked out from the body. */
'use strict';
const fs = require('fs');
const path = require('path');

const ENV_FILE = path.join(__dirname, '..', '..', '.env');
const TIMEOUT_MS = 30000;
const USER_AGENT = 'key-check/1.0';

/** KEY=value lines → object. Quotes around a value are dropped; nothing is added to process.env. */
function readEnv(text) {
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !line.trim().startsWith('#')) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

async function get(url, init) {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, ...(init && init.headers) }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch (e) { json = null; }
  return { status: res.status, text, json };
}
const q = (params) => new URLSearchParams(params).toString();

const CHECKS = [
  { name: 'CENSUS_API_KEY', label: 'Census', run: async (k) => {
    const r = await get('https://api.census.gov/data/2022/acs/acs5?' + q({ get: 'NAME,B19013_001E', for: 'county:037', in: 'state:06', key: k }));
    return { status: r.status, ok: Array.isArray(r.json) && r.json.length === 2, note: Array.isArray(r.json) ? 'county income row returned' : /invalid key/i.test(r.text) ? 'key rejected' : 'unexpected answer' };
  } },
  { name: 'DATA_GOV_API_KEY', label: 'api.data.gov (FBI)', run: async (k) => {
    const r = await get('https://api.usa.gov/crime/fbi/cde/agency/byStateAbbr/DC?' + q({ API_KEY: k }));
    const code = r.json && r.json.error && r.json.error.code;
    return { status: r.status, ok: r.status === 200, note: r.status === 200 ? 'FBI agency list returned' : code ? String(code).slice(0, 40) : 'unexpected answer' };
  } },
  { name: 'BLS_API_KEY', label: 'BLS', run: async (k) => {
    const r = await get('https://api.bls.gov/publicAPI/v2/timeseries/data/', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ seriesid: ['LAUCN060370000000003'], startyear: '2025', endyear: '2026', registrationkey: k }) });
    const s = r.json && r.json.status, n = r.json && r.json.Results && r.json.Results.series && r.json.Results.series[0] && r.json.Results.series[0].data.length;
    return { status: r.status, ok: s === 'REQUEST_SUCCEEDED' && n > 0, note: s === 'REQUEST_SUCCEEDED' ? (n || 0) + ' monthly values for one county' : String(s || 'unexpected answer').slice(0, 40) };
  } },
  { name: 'HUD_API_TOKEN', label: 'HUD USPS', run: async (k) => {
    const r = await get('https://www.huduser.gov/hudapi/public/usps?' + q({ type: '2', query: '30301' }), { headers: { Authorization: 'Bearer ' + k, Accept: 'application/json' } });
    const rows = r.json && r.json.data && r.json.data.results;
    return { status: r.status, ok: Array.isArray(rows) && rows.length > 0, note: Array.isArray(rows) ? rows.length + ' county rows for one ZIP code' : r.json ? 'request refused' : 'no JSON answer (blocked or challenge page)' };
  } },
  { name: 'AIRNOW_API_KEY', label: 'AirNow', run: async (k) => {
    const r = await get('https://www.airnowapi.org/aq/observation/zipCode/current/?' + q({ format: 'application/json', zipCode: '90012', distance: '25', API_KEY: k }));
    return { status: r.status, ok: Array.isArray(r.json), note: Array.isArray(r.json) ? r.json.length + ' current readings for one ZIP code' : 'key rejected or blocked' };
  } },
  { name: 'FRED_API_KEY', label: 'FRED', run: async (k) => {
    const r = await get('https://api.stlouisfed.org/fred/series/observations?' + q({ series_id: 'UNRATE', api_key: k, file_type: 'json', limit: '1', sort_order: 'desc' }));
    const o = r.json && r.json.observations && r.json.observations[0];
    return { status: r.status, ok: Boolean(o), note: o ? 'latest U.S. unemployment rate: ' + o.date : 'key rejected' };
  } },
  { name: 'BEA_API_KEY', label: 'BEA', run: async (k) => {
    const r = await get('https://apps.bea.gov/api/data?' + q({ UserID: k, method: 'GETDATASETLIST', ResultFormat: 'JSON' }));
    const sets = r.json && r.json.BEAAPI && r.json.BEAAPI.Results && r.json.BEAAPI.Results.Dataset;
    return { status: r.status, ok: Array.isArray(sets) && sets.length > 0, note: Array.isArray(sets) ? sets.length + ' datasets listed' : 'key rejected' };
  } },
];

async function main() {
  if (!fs.existsSync(ENV_FILE)) throw new Error('.env not found next to the project');
  const env = readEnv(fs.readFileSync(ENV_FILE, 'utf8'));
  for (const c of CHECKS) {
    const key = env[c.name] || '';
    if (!key) { process.stdout.write(c.label.padEnd(20) + 'EMPTY     no key in .env\n'); continue; }
    const shape = key.length + ' chars' + (/\s/.test(key) ? ', contains a space' : '');
    try {
      const r = await c.run(key);
      process.stdout.write(c.label.padEnd(20) + (r.ok ? 'OK        ' : 'FAILED    ') + 'HTTP ' + r.status + ' · ' + r.note + ' · key ' + shape + '\n');
    } catch (e) {
      /* an error message can carry the request URL: print only its kind */
      process.stdout.write(c.label.padEnd(20) + 'NO ANSWER ' + (e && e.name ? e.name : 'error') + ' · key ' + shape + '\n');
    }
  }
}

main().catch(err => { process.stderr.write('check-keys failed: ' + err.message + '\n'); process.exit(1); });
