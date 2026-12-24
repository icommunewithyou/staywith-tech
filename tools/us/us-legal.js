/* The U.S. Legal area: money judgments (us-calib.js M9) + fines and forfeits collected by state and local governments.
   The other eight areas keep their loss per adult: each old F × W stays and only M9's is replaced, then F and W are taken
   again from the nine. Rounding W to three decimals as the full build does would move the others.
   node tools/us/us-legal.js --write : apply it to api/us/calib-data.js without rebuilding the rest (build-us-data.js does the same) */
'use strict';
const FINES = {
  value: 17807627000, year: 2024, checked: 'page', rel: .3,
  source: 'U.S. Census Bureau, 2024 Annual Survey of State and Local Government Finances, individual unit file · Fines and forfeits (item U30), state and local',
  /* Violations of law, civil penalties, court fees on conviction, forfeited bail. What companies pay is in it and no published
     share takes it out, so it is an upper bound for people; rel is our own judgment. IRS penalties are left out: net of
     abatements they went from −$12.5 to +$41.6 billion within three years. */
  /* per resident, state ÷ U.S., mean of 2022, 2023 and 2024 (single years jump). D.C.: collected there, much of it from people
     who live elsewhere; the engine's limit of 4 holds it back */
  st: { AL: 0.902, AK: 0.927, AZ: 0.765, AR: 0.838, CA: 1.232, CO: 1.632, CT: 0.815, DE: 0.793, DC: 6.014, FL: 0.674, GA: 0.974, HI: 0.578, ID: 0.344,
    IL: 1.44, IN: 0.609, IA: 0.929, KS: 0.786, KY: 0.348, LA: 1.902, ME: 0.854, MD: 1.589, MA: 0.981, MI: 0.743, MN: 0.317, MS: 0.574, MO: 0.385,
    MT: 0.665, NE: 0.176, NV: 0.847, NH: 0.927, NJ: 0.82, NM: 0.663, NY: 2.191, NC: 1.003, ND: 0.892, OH: 0.788, OK: 0.706, OR: 0.854, PA: 0.678,
    RI: 0.658, SC: 1.126, SD: 0.698, TN: 0.829, TX: 1.002, UT: 0.57, VT: 0.482, VA: 0.899, WA: 0.986, WV: 0.395, WI: 0.498, WY: 1.198 },
};
const CIVIL = ['civilCases', 'judgmentShare', 'meanJudgment'];
const SAME = 1e-9, PART = 'fines';
const sig = (v) => +v.toPrecision(12), r3 = (v) => Math.round(v * 1000) / 1000;

/* a new calibration with the fines in; applying it again replaces them */
function withFines(cal, fines) {
  const F = fines || FINES;
  if (!(F.value > 0 && F.rel > 0 && F.year)) throw new Error('us-legal: fines need value, year and rel');
  const out = JSON.parse(JSON.stringify(cal)), old = out.L.M9, was = old.parts || null;
  const civil = was ? was.civil : old.usd, civilRel = was ? was.civilRel : old.rel, usd = civil + F.value, s = F.value / usd, f = usd / out.meta.adults / out.meta.Yref;
  const source = was ? was.source : old.source;
  out.L.M9 = { ...old, usd: Math.round(usd), perAdult: Math.round(usd / out.meta.adults), f, rel: r3(Math.hypot((1 - s) * civilRel, s * F.rel)), parts: { civil, civilRel, source, [PART]: F.value },
    agency: old.agency.split(' · ').filter((a) => a !== 'U.S. Census Bureau').concat('U.S. Census Bureau').join(' · '),
    note: 'money judgments (civil cases × the share ending in one × the mean judgment) + fines and forfeits collected by state and local governments, companies included',
    source: source + ' + ' + F.source + ' · ' + F.year, checked: old.checked.slice(0, CIVIL.length).concat(F.checked) };
  out.meta.legal = { s: r3(s), year: F.year, st: { ...F.st }, source: F.source };
  if (Math.abs(out.meta.F * out.W.M9 - f) > f * SAME) shareOut(out, f);   /* else rounding again would move the last digit */
  return out;
}
/* F and W from the nine losses per adult, the other eight as they were */
function shareOut(out, f) {
  const loss = {}; for (const k of Object.keys(out.W)) loss[k] = k === 'M9' ? f : out.meta.F * out.W[k];
  const sum = Object.values(loss).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(loss)) out.W[k] = sig(loss[k] / sum);
  out.meta.F = sig(sum);
}

module.exports = { FINES, withFines };

if (require.main === module) {
  if (process.argv[2] !== '--write') { process.stderr.write('usage: node tools/us/us-legal.js --write\n'); process.exit(1); }
  const fs = require('fs'), path = require('path'), file = path.join(__dirname, '../../api/us/calib-data.js');
  const text = fs.readFileSync(file, 'utf8'), MARK = '?self:this,', at = text.indexOf(MARK), end = text.lastIndexOf(');');
  if (at < 0 || end < 0) throw new Error('calib-data.js is not in the expected shape');
  const data = withFines(JSON.parse(text.slice(at + MARK.length, end)));
  fs.writeFileSync(file, text.slice(0, at + MARK.length) + JSON.stringify(data) + text.slice(end));
  process.stdout.write('M9 $' + data.L.M9.perAdult + ' per adult, fines share ' + data.meta.legal.s + ', F ' + data.meta.F + ', W.M9 ' + data.W.M9 + '\n');
}
