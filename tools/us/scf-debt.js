/* Variable-rate debt of U.S. families from the Survey of Consumer Finances (Federal Reserve Board), against their income.
   Two public files of the same year, unpacked by hand (1.2 GB together, so they are not kept here):
     the full public data set, ASCII (scf2025ascii.zip) and the summary extract, CSV (scfp2025excel.zip)
     https://www.federalreserve.gov/econres/scfindex.htm
   Counted: card balances carried after the last payment, home equity lines, other personal lines of credit, and the first
   mortgage on the home when its rate can change within a year of the survey. Left out: fixed-rate loans, mortgages still in
   their fixed years, second mortgages and loans on other property (the survey does not say when those rates change).
   Column ends are those of 2025map.txt. Used by us-macro.js --fetch <folder>. */
'use strict';
const fs = require('fs'), path = require('path'), readline = require('readline');

const YEAR = 2025, WIDTH = 14;
const END = { age: 15974, owed: 18578, adjustable: 18760, changed: 39116, first: 39144, times: 39158, per: 39172, id: 53270 };   /* X14 X805 X820 X7053 X7055 X7056 X7057 Y1 */
const YES = 1, NEVER = -1, ALREADY = -2;
const AGES = [0, 35, 45, 55, 65, 75];                    /* the age groups the Federal Reserve publishes */
const NEEDED = ['Y1', 'WGT', 'AGE', 'INCOME', 'CCBAL', 'HELOC', 'OTHLOC', 'HOUSECL'];

function field(line, end) { const v = Number(line.slice(end - WIDTH, end)); if (!Number.isFinite(v)) throw new Error('scf-debt: not a number at column ' + end); return v; }
/* what is owed on a first mortgage whose rate can change by the end of next year */
function movingMortgage(m) {
  if (m.adjustable !== YES) return 0;
  if (m.changed === YES) return m.times === NEVER || m.per === NEVER ? 0 : m.owed;
  return m.first === ALREADY || (m.first > 0 && m.first <= YEAR + 1) ? m.owed : 0;
}
function csv(file) {
  const [head, ...rows] = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/), at = head.split(',').map((h) => h.replace(/"/g, ''));
  const col = NEEDED.map((n) => { const i = at.indexOf(n); if (i < 0) throw new Error('scf-debt: no column ' + n); return i; });
  return new Map(rows.map((r) => { const c = r.split(','), o = Object.fromEntries(NEEDED.map((n, i) => [n, Number(c[col[i]])])); return [o.Y1, o]; }));
}
const nothing = () => ({ families: 0, n: 0, income: 0, cards: 0, lines: 0, mortgage: 0 });
function count(t, p, owed) {
  const w = p.WGT;
  return { families: t.families + w, n: t.n + 1, income: t.income + w * p.INCOME, cards: t.cards + w * p.CCBAL, lines: t.lines + w * (p.HELOC + p.OTHLOC), mortgage: t.mortgage + w * owed };
}
/* per family, in dollars; n = families asked (each is in the file five times) */
function mean(t) { const per = (v) => Math.round(v / t.families); return { n: t.n / 5, income: per(t.income), debt: per(t.cards + t.lines + t.mortgage), cards: per(t.cards), lines: per(t.lines), mortgage: per(t.mortgage) }; }

async function read(folder) {
  const people = csv(path.join(folder, 'SCFP' + YEAR + '.csv')), sum = { all: nothing(), age: AGES.map(nothing), own: nothing(), rent: nothing() };
  let rows = 0;
  for await (const line of readline.createInterface({ input: fs.createReadStream(path.join(folder, 'scf' + YEAR + '.ascii'), 'latin1') })) {
    const m = Object.fromEntries(Object.entries(END).map(([k, end]) => [k, field(line, end)])), p = people.get(m.id);
    if (!p || p.AGE !== m.age) throw new Error('scf-debt: the two files do not match at family ' + m.id);
    const owed = movingMortgage(m), g = AGES.filter((from) => m.age >= from).length - 1, home = p.HOUSECL === 1 ? 'own' : 'rent';
    sum.all = count(sum.all, p, owed); sum.age[g] = count(sum.age[g], p, owed); sum[home] = count(sum[home], p, owed); rows++;
  }
  if (rows !== people.size) throw new Error('scf-debt: ' + rows + ' rows, ' + people.size + ' expected');
  return { year: YEAR, all: mean(sum.all), age: AGES.map((from, i) => ({ from, ...mean(sum.age[i]) })), own: mean(sum.own), rent: mean(sum.rent) };
}
module.exports = { read, movingMortgage };
