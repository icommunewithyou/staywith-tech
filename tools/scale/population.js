/* Safety rank baseline (staywith.tech, U.S.): 100,000 simulated adults drawn from rough public-statistics
   distributions, scored with stage 1 of this engine; the output is the index at every 1% of that population.
   Not real users. rank = how many simulated adults have a lower (safer) index + 1, out of 10,000. Same seed, same table.
   Run: node tools/scale/population.js [--json]   (regenerate whenever the engine scale or the U.S. tables change)
   Distributions (rounded):
   - county: CDC PLACES 2023 adults 18+ per county (tools/us/raw/cdc-places-counties.json); uniform if the raw file is absent
   - age bands, employment by age: Census ACS 2023 and BLS CPS 2024 employment-population ratios
   - monthly earnings of workers: log-normal around a $4,000 median (BLS CPS 2024 usual weekly earnings, scaled)
   - home ownership by age: Census Housing Vacancy Survey 2024 (about 65% overall)
   - self-rated health: CDC BRFSS 2023 (Excellent 20 · Very good 32 · Good 31 · Fair 13 · Poor 4) */
const fs = require('fs'), path = require('path');
const E = require('../../api/engine.js');
const RANK_MONTH = '2027-01';   /* the month the rule changes of the Legal area are counted from: fixed, so the same run gives the same table */
const REG = require('../../site/assets/us/regions.json');

function rng(seed){ return function(){ seed|=0; seed=seed+0x6D2B79F5|0; let t=Math.imul(seed^seed>>>15,1|seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
const R = rng(20261203);
const pickW = w => { const tot=w.reduce((a,b)=>a+b,0); let x=R()*tot; for(let i=0;i<w.length;i++){ x-=w[i]; if(x<0) return i; } return w.length-1; };
const normal = () => { let u=0,v=0; while(!u)u=R(); while(!v)v=R(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); };
const logn = (median, sigma) => median*Math.exp(sigma*normal());

/* the same county row the site builds from regions.json (ror-onboard.js usRowFips) */
function usRow(f){
  const c=REG.c[f]||[], s=REG.s[f.slice(0,2)]||[];
  const pick=(ci,si)=>c[ci]!=null?[c[ci],'county']:s[si]!=null?[s[si],'state']:[null,null];
  const dz=pick(2,1),u=pick(3,2),j=pick(4,3),h=pick(5,4),cr=pick(7,6),pm=pick(8,7),st=c[1]||s[0]||null,air=Array.isArray(c[6])?c[6]:[],pa=Array.isArray(pm[0])?pm[0]:[];
  if(!st) return null;
  return {fips:f,name:c[0]||null,st,d:dz[0],dl:dz[1],u:u[0],j:j[0],jl:j[1],h:h[0],hl:h[1],nh:REG.meta.natHealth,a:air[0]!=null?air[0]:null,am:air[1]!=null?air[1]:null,ab:air[2]!=null?air[2]:null,p:s[5]!=null?s[5]:null,c:Array.isArray(cr[0])?cr[0][0]:null,cl:cr[1],ap:pa[0]!=null?pa[0]:null,apl:pm[1]==='county'&&pa[3]!=='s'?'county':pm[1]?'state':null,apm:pa[1]!=null?pa[1]:null,apd:pm[1]==='county'&&pa[2]!=null?pa[2]:null};
}
const FIPS = Object.keys(REG.c);
let W_FIPS = FIPS.map(() => 1), weighted = false;
try {
  const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '../us/raw/cdc-places-counties.json'), 'utf8')), pop = {};
  for (const r of raw) if (!pop[r.locationid] && +r.totalpop18plus > 0) pop[r.locationid] = +r.totalpop18plus;
  W_FIPS = FIPS.map(f => pop[f] || 0); weighted = W_FIPS.some(x => x > 0);
  if (!weighted) W_FIPS = FIPS.map(() => 1);
} catch (e) { /* raw file not in the repo: counties drawn uniformly */ }
const ROWS = FIPS.map(usRow);

const BANDS = [[18,29],[30,39],[40,49],[50,59],[60,69],[70,84]];
const W_AGE = [21,17,16,16,15,15];
const EMP = [.70,.80,.80,.75,.50,.15];
/* workers: office pro tech sales edu care trades driving self public creative */
const W_OCC = [22,8,5,15,6,8,16,6,8,4,2];
const W_HOURS = [10,12,48,16,14];
const W_HOUSE = [28,26,14,12,8,4,4,4];
const W_HEALTH = [20,32,31,13,4];
const OWN = [.30,.55,.63,.71,.77,.79];

function person(){
  const band = pickW(W_AGE), age = BANDS[band][0] + Math.floor(R()*(BANDS[band][1]-BANDS[band][0]+1));
  const emp = R() < EMP[band];
  let occ, hours = null, income;
  if (emp){ occ = pickW(W_OCC); hours = pickW(W_HOURS); income = logn(4000*[.7,1,1.15,1.1,1,.9][band], .7); }
  else {
    if (age < 25) occ = R()<.55 ? 11 : 13; else if (age < 62) occ = R()<.5 ? 12 : 13; else occ = R()<.8 ? 14 : 12;
    income = occ===14 ? logn(1900,.5) : occ===11 ? logn(800,.8) : logn(600,1);
  }
  const yrs = Math.max(0, age-22);
  const s = { age, sex: R()<.5?'m':'f', occ, hours, house: pickW(W_HOUSE), income: Math.round(income),
    health: pickW(W_HEALTH.map((w,i)=> i<2 ? w*(1-band*.06) : w*(1+band*.06))), housing: R()<OWN[band] ? 0 : 3, country:'US', fx:1, asOf: RANK_MONTH,
    assets: { dep: Math.round(logn(2000+900*yrs, 1.1)), stock: R()<.55 ? Math.round(logn(15000, 1.3)) : 0,
      deriv: R()<.03 ? Math.round(logn(5000,1)) : 0, coin: R()<.15 ? Math.round(logn(2000,1.2)) : 0 } };
  const row = ROWS[pickW(W_FIPS)];
  if (row) s.us = row; else s.regionCat = 2;
  return s;
}

const N = 100000, xs = [];
for (let i=0;i<N;i++) xs.push(E.stage1(person()).idx);
xs.sort((a,b)=>a-b);
const q = [];
for (let p=0;p<=100;p++) q.push(Math.round(xs[Math.min(N-1, Math.round(p/100*(N-1)))]*10)/10);
const out = { US: q, weighted };
if (require.main !== module) { /* required: no output */ }
else if (process.argv.includes('--json')) console.log(JSON.stringify(out));
else console.log('US', weighted ? '(county adults)' : '(uniform counties)', ' p1', q[1], ' p10', q[10], ' p25', q[25], ' p50', q[50], ' p75', q[75], ' p90', q[90], ' p99', q[99]);
module.exports = out;
