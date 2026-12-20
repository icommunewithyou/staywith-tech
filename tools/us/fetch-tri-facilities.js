/* Count the open Toxics Release Inventory facilities of every county (EPA Envirofacts, tri_facility), for the near-source
   part of the air step (build-us-data.js pmTable). TRI covers the plants that must report toxic releases: steel and
   cement plants, refineries, chemical plants, power plants, hazardous-waste incinerators and landfills.
   Usage: node tools/us/fetch-tri-facilities.js   → tools/us/raw/tri-open-facilities.json {meta, d: {county FIPS: count}}
   No key. One request per state, retried twice. */
'use strict';
const fs = require('fs');
const path = require('path');

const STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'DC', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD', 'MA', 'MI', 'MN', 'MS', 'MO',
  'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN', 'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];
const url = (st) => 'https://data.epa.gov/efservice/tri_facility/state_abbr/=/' + st + '/fac_closed_ind/=/0/JSON';
const OUT = path.join(__dirname, 'raw', 'tri-open-facilities.json');
const MIN_FACILITIES = 40000;   /* 59,229 on 2026-12-21 */

async function get(st) {
  for (let t = 0; t < 3; t++) {
    try {
      const res = await fetch(url(st), { signal: AbortSignal.timeout(180000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json(); if (!Array.isArray(j)) throw new Error('not a list'); return j;
    } catch (e) { if (t === 2) throw new Error(st + ': ' + e.message); await new Promise(r => setTimeout(r, 3000)); }
  }
}

(async () => {
  const d = {}; let n = 0, noFips = 0;
  for (const st of STATES) {
    const rows = await get(st);
    for (const r of rows) {
      const f = String(r.state_county_fips_code || '').trim();
      if (!/^\d{5}$/.test(f)) { noFips++; continue; }
      d[f] = (d[f] || 0) + 1; n++;
    }
    process.stdout.write(st + ' ' + rows.length + '  ');
  }
  if (n < MIN_FACILITIES) throw new Error('only ' + n + ' facilities: Envirofacts answered with too little, the old file is kept');
  const out = { meta: { built: new Date().toISOString().slice(0, 10), facilities: n, withoutCounty: noFips, counties: Object.keys(d).length,
    source: 'U.S. EPA Envirofacts, Toxics Release Inventory facilities not marked closed (tri_facility, fac_closed_ind = 0)' }, d };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(out) + '\n');
  console.log('\nfacilities', n, 'counties', out.meta.counties, 'without county', noFips);
})().catch(e => { console.error(e.message); process.exit(1); });
