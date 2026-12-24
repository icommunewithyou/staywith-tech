/* The U.S. law table: tools/us/law/changes.json (figures, their law and page, confirmed or not) → api/us/law-data.js.
   node tools/us/build-law.js           check and write
   node tools/us/build-law.js --check   what to look up again: figures not confirmed, and yearly ones that end this year
   A figure that is not confirmed ("pending") is checked too but never written: the calculation cannot count it. */
'use strict';
const fs = require('fs'), path = require('path');
const SOURCE = path.join(__dirname, 'law/changes.json'), OUT = path.join(__dirname, '../../api/us/law-data.js');
const FIRST = '2025-01', ITEMS = ['fedtax', 'ssbase', 'partb', 'statepay', 'statetax', 'gas', 'aca'], SERIES = ['ssBase', 'fedTax', 'partB', 'aca'];
const need = (ok, where, what) => { if (!ok) throw new Error('changes.json ' + where + ': ' + what); };
const amount = (v) => typeof v === 'number' && isFinite(v) && v >= 0;

function brackets(br, where) {
  need(Array.isArray(br) && br.length && br[0][0] === 0, where, 'brackets start at 0');
  br.forEach((b, i) => { need(amount(b[0]) && amount(b[1]) && b[1] < .5, where, 'a bracket is [from, rate below 0.5]'); need(!i || (b[0] > br[i - 1][0]), where, 'brackets go up'); });
}
const VALUE = {
  ssBase: (v, w) => need(amount(v) && v > 1e5, w, 'a yearly amount'),
  fedTax: (v, w) => { for (const f of ['s', 'j', 'h']) { brackets(v.br[f], w); need(v.std[f] > 1e4 && amount(v.add65[f]), w, 'deductions'); } if (v.senior) need(v.senior.v > 0 && v.senior.rate > 0 && ['s', 'j', 'h'].every((f) => v.senior.from[f] > 0), w, 'senior deduction'); },
  partB: (v, w) => { for (const f of ['s', 'j']) { need(v[f][0][0] === 0 && v[f].every((b, i) => b[1] > 100 && (!i || (b[0] > v[f][i - 1][0] && b[1] > v[f][i - 1][1]))), w, 'premiums go up with income'); } },
  aca: (v, w) => { need(v.fpl.base > 1e4 && v.fpl.add > 1e3, w, 'poverty line'); v.pct.forEach((b, i) => need(b.length === 4 && b[2] <= b[3] && b[3] < 12 && (!i || b[0] === v.pct[i - 1][1]), w, 'percentages join up')); },
  gas: (v, w) => need(amount(v) && v < 1.5, w, 'dollars a gallon'),
  tax: (v, w) => { for (const f of ['s', 'j']) { brackets(v.br[f], w); need(amount(v.std[f]), w, 'deduction'); if (v.credit) need(amount(v.credit[f]), w, 'credit'); if (v.out) need(v.out[f].length === 3 && v.out[f].every((x) => x > 0) && v.out[f][0] <= v.std[f], w, 'shrinking deduction'); } need(v.rate || v.say, w, 'words for the change'); },
  pay: (v, w, step) => { need(amount(v) && v < .05, w, 'a rate below 5%'); need(step.cap === undefined || step.cap > 5e3, w, 'cap'); },
};
function steps(where, list, kind, fromStart) {
  need(Array.isArray(list) && list.length, where, 'no steps');
  list.forEach((s, i) => {
    const w = where + ' ' + s.from;
    need(/^20\d\d-(0[1-9]|1[0-2])$/.test(s.from), w, 'month'); need(!i || s.from > list[i - 1].from, w, 'months go up');
    need(s.status === 'final' || s.status === 'pending', w, 'status'); need(/^https:\/\//.test(s.url || ''), w, 'page'); need(typeof s.ref === 'string' && s.ref.length > 5, w, 'law or notice');
    VALUE[kind](s.v, w, s);
  });
  /* from the first month and confirmed: without it a year ago would count as nothing to pay */
  if (fromStart) need(list[0].from === FIRST && list[0].status === 'final', where, 'starts in ' + FIRST + ', confirmed');
}
/* every list of steps: [where, steps, kind, must start in 2025-01] */
function lists(src) {
  const all = SERIES.map((k) => [k, src.series[k], k, true]);
  for (const st of Object.keys(src.states)) {
    const S = src.states[st]; need(/^[A-Z]{2}$/.test(st), st, 'state');
    if (S.gas) all.push([st + ' gas', S.gas, 'gas', true]);
    if (S.tax) all.push([st + ' tax', S.tax, 'tax', true]);
    for (const p of S.pay || []) { need(p.name && typeof p.self === 'boolean', st + ' ' + p.k, 'name and self'); all.push([st + ' ' + p.k, p.steps, 'pay', false]); }
  }
  return all;
}
function check(src) {
  need(/^20\d\d-\d\d-\d\d$/.test(src.read), 'read', 'day');
  need(JSON.stringify(src.items.map((i) => i.id)) === JSON.stringify(ITEMS), 'items', 'one of each, in order'); src.items.forEach((i) => need(i.name && i.law, i.id, 'name and law'));
  src.soon.forEach((s) => need(s.name && s.state && /^https:/.test(s.url || ''), 'soon ' + s.name, 'state and page')); src.maybe.forEach((s) => need(s.name && s.who && /^https:/.test(s.url || ''), 'maybe ' + s.name, 'who and page'));
  lists(src).forEach((l) => steps(...l));
  for (const st of Object.keys(src.gaps)) { need(/^[A-Z]{2}$/.test(st), 'gaps ' + st, 'state'); src.gaps[st].forEach((g) => need(ITEMS.includes(g.id) && g.why, 'gaps ' + st, 'item and reason')); }
}
function table(src) {
  const clean = (list) => list.filter((s) => s.status === 'final').map((s) => ({ from: s.from, v: s.v, ...(s.cap ? { cap: s.cap } : {}) }));
  const series = Object.fromEntries(SERIES.map((k) => [k, clean(src.series[k])])), states = {};
  for (const st of Object.keys(src.states).sort()) {
    const S = src.states[st], o = {};
    /* a list of one confirmed step never changes: nothing to count, so it is not asked about either */
    if (S.gas && clean(S.gas).length > 1) o.gas = clean(S.gas);
    if (S.tax && clean(S.tax).length > 1) o.tax = clean(S.tax);
    const pay = (S.pay || []).map((p) => ({ k: p.k, name: p.name, self: p.self, steps: clean(p.steps) })).filter((p) => p.steps.length > 1 || (p.steps[0] && p.steps[0].from > FIRST));
    if (pay.length) o.pay = pay;
    if (Object.keys(o).length) states[st] = o;
  }
  const pick = (list, keys) => list.map((x) => Object.fromEntries(keys.filter((k) => x[k] !== undefined).map((k) => [k, x[k]])));
  /* what could not be confirmed for a state: the screen says so instead of showing nothing */
  const gaps = Object.fromEntries(Object.keys(src.gaps).sort().map((st) => [st, src.gaps[st].map((g) => g.id)]));
  return { read: src.read, series, states, gaps, items: pick(src.items, ['id', 'name', 'law', 'note']), soon: pick(src.soon, ['name', 'state', 'when']), maybe: pick(src.maybe, ['name', 'who']) };
}
/* figures that are not confirmed, and yearly series with nothing for the year after `today` */
function reminders(src, today) {
  const next = String(+today.slice(0, 4) + 1), out = [];
  for (const [where, list, kind] of lists(src)) {
    list.filter((s) => s.status === 'pending').forEach((s) => out.push(where + ' ' + s.from + ': not confirmed · ' + s.url));
    if (SERIES.includes(kind) && !list.some((s) => s.from.slice(0, 4) >= next)) out.push(where + ': nothing for ' + next + ' yet');
  }
  for (const st of Object.keys(src.gaps)) src.gaps[st].forEach((g) => out.push(st + ' ' + g.id + ': ' + g.why));
  src.soon.forEach((s) => out.push('soon: ' + s.name + ' (' + (s.when || 'no date') + ') · ' + s.url));
  return out;
}
module.exports = { check, table, reminders };

if (require.main === module) {
  const src = JSON.parse(fs.readFileSync(SOURCE, 'utf8')); check(src);
  if (process.argv.includes('--check')) { process.stdout.write(reminders(src, new Date().toISOString().slice(0, 10)).join('\n') + '\n'); process.exit(0); }
  const head = '/* ROR Labs — U.S. rules by month for the Legal area. Generated by tools/us/build-law.js from tools/us/law/changes.json, read on ' + src.read + '. Do not edit by hand. */\n';
  const text = head + '(function(root,data){if(typeof module==="object"&&module.exports){module.exports=data;}else{root.RORUSLaw=data;}})(typeof self!=="undefined"?self:this,' + JSON.stringify(table(src)) + ');\n';
  fs.writeFileSync(OUT, text); process.stdout.write('api/us/law-data.js ' + text.length + ' bytes\n');
}
