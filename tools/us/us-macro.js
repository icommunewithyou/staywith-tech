/* What a weaker dollar and dearer loans cost a person over the next year (engine: macroEffect, added to M4 in dollars).
   The same method as the Korean site (rorlabs-ai 배포/tools/macro-base.js), with U.S. figures only.

   For every month since 2000 the 12 months that followed are looked at: how much more a household paid, on average over
   those 12 months, than if prices and loan rates had stayed where they were in the first month. Only a rise counts (the
   investments of us-calib.js are treated the same way), and the mean over all months is the expected loss.
     dollar  the Federal Reserve's broad dollar index → consumer prices. A 10% weaker dollar adds 0.16% to consumer prices
             within 3 months (Boston Fed 2015: 1.6 to 1.9% of the change; the lower one is used) and 0.3% by month 12 (Fed Board staff model, Fischer
             2015, prices without food and energy). A quarter to a fifth of the Korean effect: U.S. imports are mostly priced
             in dollars. No separate figure for a surge was found, so there is none.
     loan    the bank prime loan rate, which card, home equity line and personal line rates follow.
   What a person has at stake: spending from income (Consumer Expenditure Surveys) and variable-rate debt, answered or else
   the usual debt of the age and the kind of home (Survey of Consumer Finances, scf-debt.js).
   Not counted: jobs and sales lost in a crisis (the unemployed of the M4 base), home prices, savings interest.

   node tools/us/us-macro.js --fetch [folder of the two survey files] : read the statistics again into tools/us/macro/macro.json
   node tools/us/us-macro.js --write : apply them to api/us/calib-data.js without rebuilding the rest (no key needed) */
'use strict';
const fs = require('fs'), path = require('path');

const RAW = path.join(__dirname, 'macro/macro.json'), CALIB = path.join(__dirname, '../../api/us/calib-data.js');
const YEAR = 12, FROM = '200001', SPLICE = '200601', GOODS_END = '200612';   /* the broad index was replaced: goods only for the years that start before 2006, goods and services since */
const PASS = [0.016, 0.030], SHORT = 3;                /* consumer prices per 1 of the dollar, by months 3 and 12 */
const AGENT = 'us-data-build/1.0', TIMEOUT_MS = 90000, BLS_YEARS_BACK = 3;
const SOURCES = ['Board of Governors of the Federal Reserve System, H.15 Selected Interest Rates · bank prime loan rate, monthly (FRED series MPRIME)',
  'Board of Governors of the Federal Reserve System, H.10 Foreign Exchange Rates · broad dollar index, monthly (FRED series TWEXBMTH for years starting before 2006, TWEXBGSMTH from 2006)',
  'Board of Governors of the Federal Reserve System, Stanley Fischer, The Transmission of Exchange Rate Changes to Output and Inflation (November 12, 2015) · core consumer prices 0.3% in four quarters for a 10% change',
  'Federal Reserve Bank of Boston, Current Policy Perspectives 15-9, The Effects of a Stronger Dollar on U.S. Prices (2015) · short-run pass-through into consumer prices, 1.6 percent (the lower of two estimates)',
  'Board of Governors of the Federal Reserve System, 2025 Survey of Consumer Finances · card balances, lines of credit and adjustable-rate mortgages, our own calculation from the public data',
  'U.S. Bureau of Labor Statistics, Consumer Expenditure Surveys · income before taxes and spending without insurance and pensions, by income quintile'];
const r = (v, d) => +v.toFixed(d), sum = (a) => a.reduce((s, v) => s + v, 0);

/* the price effect k months after a change of the dollar, per 1 of change */
function passed(k) {
  const [near, far] = PASS;
  return k <= 0 ? 0 : k <= SHORT ? near * k / SHORT : k >= YEAR ? far : near + (far - near) * (k - SHORT) / (YEAR - SHORT);
}
/* one number for each start month: how much dearer the next 12 months were on average, as a share of spending. The index rises
   when the dollar gets stronger, so its fall is what makes foreign goods dearer */
function priceLosses(index) {
  const out = [];
  for (let t = 0; t + YEAR < index.length; t++) {
    let s = 0;
    for (let m = 1; m <= YEAR; m++) for (let j = 1; j <= m; j++) s += passed(m - j + 1) * (index[t + j - 1][1] / index[t + j][1] - 1);
    out.push([index[t][0], s / YEAR]);
  }
  return out;
}
/* the same for a loan rate in %, as a share of the debt */
function rateLosses(rate) {
  const out = [];
  for (let t = 0; t + YEAR < rate.length; t++) out.push([rate[t][0], (sum(rate.slice(t + 1, t + 1 + YEAR).map((x) => x[1])) / YEAR - rate[t][1]) / 100]);
  return out;
}
function expected(losses) {
  const worst = losses.reduce((a, b) => (b[1] > a[1] ? b : a));
  return { rate: r(sum(losses.map((x) => Math.max(0, x[1]))) / losses.length, 6), worst: r(worst[1], 5), worstFrom: worst[0], n: losses.length };
}
/* the older series for the years that start before 2006, the newer one from there: each window is read in one of them alone */
function dollarLosses(raw) {
  return priceLosses(raw.dollarGoods.filter((x) => x[0] >= FROM && x[0] <= GOODS_END)).concat(priceLosses(raw.dollar.filter((x) => x[0] >= SPLICE)));
}
/* [relative income, spending ÷ income], quintile by quintile. Never above 1: the lowest group also lives on savings, loans and
   help from others, and only spending out of the person's own income is counted */
function spending(q) { return q.quintiles.map((x) => [r(x.income / q.all.income, 3), r(Math.min(1, x.spend / x.income), 3)]); }
function debts(d) {
  const all = d.all.debt / d.all.income, of = (x) => r(x.debt / x.income / all, 3);
  return { all: r(all, 4), age: d.age.map((a) => [a.from, of(a)]), own: of(d.own), rent: of(d.rent) };
}
function macro(raw) {
  const rate = raw.prime.filter((x) => x[0] >= FROM);
  return { dollar: expected(dollarLosses(raw)), loan: expected(rateLosses(rate)), spend: spending(raw.spend), debt: debts(raw.debt),
    from: FROM.slice(0, 4), to: raw.prime[raw.prime.length - 1][0].slice(0, 4), sources: SOURCES };
}
/* a new calibration with the table in; nothing passed in is changed */
function withMacro(cal, raw) { return { ...cal, meta: { ...cal.meta, macro: macro(raw || JSON.parse(fs.readFileSync(RAW, 'utf8'))) } }; }

/* ---- reading the statistics: plain downloads of public series, nothing personal is sent ---- */
async function get(url, more) {
  const res = await fetch(url, { ...more, headers: { 'User-Agent': AGENT, ...(more && more.headers) }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error('HTTP ' + res.status + ' from ' + new URL(url).host);
  return res.text();
}
async function fred(id) {
  const rows = (await get('https://fred.stlouisfed.org/graph/fredgraph.csv?id=' + id + '&cosd=2000-01-01')).trim().split(/\r?\n/).slice(1).map((l) => l.split(','));
  const out = rows.filter((x) => x[1] !== '' && Number.isFinite(+x[1])).map((x) => [x[0].slice(0, 7).replace('-', ''), +x[1]]);
  if (!out.length) throw new Error('FRED ' + id + ': no figures');
  return out;
}
async function spendingByIncome() {
  const items = ['TOTALEXP', 'INSPENSN', 'INCBFTAX'], groups = ['01', '02', '03', '04', '05', '06'], now = new Date().getFullYear();
  const id = (item, g) => 'CXU' + item + 'LB01' + g + 'M', seriesid = items.flatMap((i) => groups.map((g) => id(i, g)));
  const j = JSON.parse(await get('https://api.bls.gov/publicAPI/v2/timeseries/data/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ seriesid, startyear: String(now - BLS_YEARS_BACK), endyear: String(now) }) }));
  if (j.status !== 'REQUEST_SUCCEEDED') throw new Error('BLS: ' + j.status);
  const by = new Map(j.Results.series.map((s) => [s.seriesID, s.data])), year = by.get(id('TOTALEXP', '01'))[0].year;
  const at = (item, g) => { const x = by.get(id(item, g)).find((y) => y.year === year); if (!x) throw new Error('BLS: no ' + item + ' for ' + g); return +x.value; };
  const row = (g) => ({ income: at('INCBFTAX', g), spend: at('TOTALEXP', g) - at('INSPENSN', g) });
  return { year: +year, all: row('01'), quintiles: groups.slice(1).map(row) };
}
async function fetchRaw(folder) {
  const debt = folder ? await require('./scf-debt.js').read(folder) : JSON.parse(fs.readFileSync(RAW, 'utf8')).debt;
  const [prime, dollarGoods, dollar, spend] = await Promise.all([fred('MPRIME'), fred('TWEXBMTH'), fred('TWEXBGSMTH'), spendingByIncome()]);
  return { read: new Date().toLocaleDateString('sv-SE'), prime, dollarGoods: dollarGoods.filter((x) => x[0] <= GOODS_END), dollar, spend, debt };
}
function write(raw) {
  const text = fs.readFileSync(CALIB, 'utf8'), MARK = '?self:this,', at = text.indexOf(MARK), end = text.lastIndexOf(');');
  if (at < 0 || end < 0) throw new Error('calib-data.js is not in the expected shape');
  fs.writeFileSync(CALIB, text.slice(0, at + MARK.length) + JSON.stringify(withMacro(JSON.parse(text.slice(at + MARK.length, end)), raw)) + text.slice(end));
}

module.exports = { passed, priceLosses, rateLosses, expected, macro, withMacro, RAW };

if (require.main === module) (async () => {
  const how = process.argv[2];
  if (how === '--fetch') fs.writeFileSync(RAW, JSON.stringify(await fetchRaw(process.argv[3])) + '\n');
  else if (how === '--write') write(JSON.parse(fs.readFileSync(RAW, 'utf8')));
  else { process.stderr.write('usage: node tools/us/us-macro.js --fetch [survey folder] | --write\n'); process.exit(1); }
  process.stdout.write(JSON.stringify(macro(JSON.parse(fs.readFileSync(RAW, 'utf8')))) + '\n');
})().catch((e) => { process.stderr.write(e.message + '\n'); process.exit(1); });
