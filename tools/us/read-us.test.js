/* Run: node --test tools/us — the rules that read a U.S. record (text from a file, a paste or a picture) into Stage 2 values.
   The sample texts are made up here, following the wording of public forms; no real record is used. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../../site/assets/ror-read.js');

const T = new Date('2026-12-06T00:00:00Z');
const opts = (o) => Object.assign({ today: T, age: 40, how: 'file' }, o);
const one = (text, src, o) => R.read(text, null, src, opts(o));
const val = (r, f) => (r.found.find(x => x.field === f) || {}).value;

test('credit score: reads the score, not the range', () => {
  assert.equal(val(one('Your FICO® Score 8 is 742. Scores range from 300-850.', 'bureau'), 'credit'), 742);
  assert.equal(val(one('VantageScore 3.0\n715\nGood', 'bureau'), 'credit'), 715);
  assert.equal(val(one('Credit score range 300 to 850', 'bureau'), 'credit'), undefined);
  assert.equal(val(one('FICO Score 912', 'bureau'), 'credit'), undefined);
  assert.equal(val(one('Scores range from 300–850. Your credit score: 688', 'bureau'), 'credit'), 688);
});

test('income: W-2 box 1 wins over adjusted gross income; AGI alone is a guess', () => {
  const both = one('1 Wages, tips, other compensation 62,400.00 ... Adjusted gross income: $58,100', 'tax_income');
  assert.equal(val(both, 'annualIncome'), 62400);
  assert.equal(both.found.find(x => x.field === 'annualIncome').check, null);
  const agi = one('Adjusted gross income: $58,100', 'tax_income').found[0];
  assert.deepEqual([agi.field, agi.value, agi.check], ['annualIncome', 58100, 'guess']);
});

test('money: negative or bracketed amounts and nonsense are dropped', () => {
  assert.equal(val(one('Ending balance $12,345.67', 'bank'), 'deposits'), 12346);
  assert.equal(val(one('Ending balance ($1,200.00)', 'bank'), 'deposits'), undefined);
  assert.equal(val(one('Ending balance -$50.00', 'bank'), 'deposits'), undefined);
  assert.equal(val(one('Ending balance: see page 2', 'bank'), 'deposits'), undefined);
  assert.equal(val(one('Total account value $48,210.55', 'broker'), 'invest'), 48211);
});

test('spreadsheet: bank takes the last balance, brokerage and crypto sum market value', () => {
  assert.equal(val(R.read('', [['Date', 'Description', 'Balance'], ['11/01', 'x', '1,000.00'], ['11/30', 'y', '2,500.10']], 'bank', opts()), 'deposits'), 2500);
  assert.equal(val(R.read('', [['Symbol', 'Market Value'], ['VTI', '10,000'], ['BND', '5,000.50']], 'broker', opts()), 'invest'), 15001);
  assert.equal(val(R.read('', [['Asset', 'Market Value'], ['BTC', '2,000']], 'crypto', opts()), 'derivCoin'), 2000);
  assert.equal(R.read('', [['Symbol', 'Shares'], ['VTI', '10']], 'broker', opts()).found.length, 0);
});

test('driving record: only crashes dated in the last three years count', () => {
  const t = '03/14/2025 ACCIDENT - PROPERTY DAMAGE\n06/02/2021 COLLISION\n01/09/2024 SPEEDING';
  assert.equal(val(one(t, 'driving'), 'accidents'), 1);
  assert.equal(val(one('2024-02-01 Crash reported\n2025-07-19 Collision, no injury', 'driving'), 'accidents'), 2);
  assert.equal(val(one('No accidents or convictions on record', 'driving'), 'accidents'), 0);
  assert.equal(val(one('Driver license status: VALID', 'driving'), 'accidents'), undefined);
});

test('coverage and auto insurance are always guesses; Medicare is not offered under 65', () => {
  const c = one('Member ID 123 · Medicaid Managed Care Plan', 'health_ins').found[0];
  assert.deepEqual([c.field, c.value, c.check], ['coverage', 1, 'guess']);
  const p = one('Member ID: W123 Group Number: 55 PPO plan', 'health_ins').found[0];
  assert.deepEqual([p.field, p.value, p.check], ['coverage', 0, 'guess']);
  assert.equal(one('Medicare Summary Notice', 'health_ins', { age: 40 }).found.length, 0);
  assert.equal(val(one('Medicare Summary Notice', 'health_ins', { age: 70 }), 'coverage'), 3);
  assert.equal(val(one('Medicare Advantage plan member', 'health_ins', { age: 70 }), 'coverage'), 4);
  assert.equal(val(one('Medicare and Medicaid dual eligible', 'health_ins', { age: 70 }), 'coverage'), 5);
  assert.equal(one('Member ID 123', 'health_ins', { age: null }).found.length, 0);
  const a = one('Personal Auto Policy Declarations\nPolicy period: 08/01/2026 to 02/01/2027', 'insurance').found[0];
  assert.deepEqual([a.field, a.value, a.check], ['carCover', 0, 'guess']);
  assert.equal(one('Personal Auto Policy\nPolicy period: 01/01/2024 to 07/01/2024', 'insurance').found.length, 0);
  assert.equal(one('Homeowners Policy\nPolicy period: 08/01/2026 to 08/01/2027', 'insurance').found.length, 0);
});

test('chronic conditions are never decided by the reader: it only lists the words it found', () => {
  const r = one('Active Problems: Essential hypertension; Type 2 diabetes mellitus', 'health_ins');
  assert.ok(!r.found.some(x => x.field === 'chronic2'));
  assert.deepEqual(r.hints, [{ kind: 'chronic', words: ['hypertension', 'diabetes'] }]);
  assert.deepEqual(one('High blood pressure, high cholesterol, COPD', 'health_ins').hints, [{ kind: 'chronic', words: ['hypertension', 'hyperlipidemia', 'chronic obstructive pulmonary disease'] }]);
  assert.deepEqual(one('Annual physical. No active problems.', 'health_ins').hints, []);
  assert.deepEqual(one('Deposit from Diabetes Foundation', 'bank').hints, [], 'only health records are searched');
});

test('the list of chronic conditions is the twenty the statistic names', () => {
  assert.equal(R.chronicList.length, 20);
  ['hypertension', 'congestive heart failure', 'coronary artery disease', 'cardiac arrhythmias', 'hyperlipidemia', 'stroke', 'arthritis', 'asthma', 'autism spectrum disorder', 'cancer',
    'chronic kidney disease', 'chronic obstructive pulmonary disease', 'dementia', 'depression', 'diabetes', 'hepatitis', 'HIV', 'osteoporosis', 'schizophrenia', 'substance abuse disorders']
    .forEach((n, i) => assert.equal(R.chronicList[i], n));
});

test('each value carries the words it was read from, 40 characters either side at most', () => {
  const f = one('x'.repeat(100) + ' FICO Score 742 ' + 'y'.repeat(100), 'bureau').found[0];
  assert.ok(f.from.includes('742'), f.from);
  assert.ok(f.from.length <= 3 + 80, String(f.from.length));
  assert.ok(!/\n/.test(one('FICO Score\n742\nGood', 'bureau').found[0].from));
});

test('values read from an image are marked; a guess stays a guess', () => {
  assert.equal(one('FICO Score 742', 'bureau', { how: 'image' }).found[0].check, 'image');
  assert.equal(one('Adjusted gross income: $58,100', 'tax_income', { how: 'image' }).found[0].check, 'guess');
});

test('a source only fills its own fields; with no source everything readable is read', () => {
  assert.equal(val(one('FICO Score 742 Ending balance $900', 'bank'), 'credit'), undefined);
  assert.equal(val(one('FICO Score 742 Ending balance $900', 'bank'), 'deposits'), 900);
  assert.equal(val(one('FICO Score 742', null), 'credit'), 742);
});

test('no field is found twice, and odd input reads as nothing', () => {
  const r = one('FICO Score 742 ... VantageScore 715', 'bureau');
  assert.equal(r.found.filter(x => x.field === 'credit').length, 1);
  [null, undefined, '', 42].forEach(t => assert.deepEqual(R.read(t, null, null, opts()), { found: [], hints: [] }));
  assert.deepEqual(R.read('FICO Score 742', null, 'no-such-source', opts()).found.length, 1);
});

test('guess: file name and first words pick the source', () => {
  const g = (n, t) => R.guess(n, t || '');
  assert.equal(g('w2-2025.pdf', 'Form W-2 Wage and Tax Statement'), 'tax_income');
  assert.equal(g('transcript.pdf', 'Wage and Income Transcript'), 'tax_income');
  assert.equal(g('statement.pdf', 'Your FICO Score'), 'bureau');
  assert.equal(g('driving-record.pdf', 'Motor Vehicle Record'), 'driving');
  assert.equal(g('positions.csv', 'Symbol,Market Value'), 'broker');
  assert.equal(g('eob.pdf', 'Explanation of Benefits'), 'health_ins');
  assert.equal(g('auto-declarations.pdf', 'Personal Auto Policy Declarations'), 'insurance');
  assert.equal(g('checking.pdf', 'Ending balance'), 'bank');
  assert.equal(g('photo.png', ''), null);
});

test('every source has an https official link or none, and fills only known fields', () => {
  R.sources.forEach(s => { assert.ok(s.url === null || /^https:\/\//.test(s.url), s.id); s.fills.forEach(f => assert.ok(R.fields[f], s.id + ' ' + f)); assert.ok(s.name && s.doc && s.how && s.g && Array.isArray(s.types), s.id); });
  ['tax_income', 'health_ins', 'pension', 'employment', 'property', 'driving', 'bureau', 'bank', 'broker', 'card', 'insurance', 'carhistory', 'crypto', 'nav', 'health_app', 'screentime', 'telecom', 'sns']
    .forEach(id => assert.ok(R.sources.some(s => s.id === id), 'kept id ' + id));
  assert.deepEqual(Object.keys(R.fields).sort(), ['accidents', 'annualIncome', 'carCover', 'chronic2', 'coverage', 'credit', 'deposits', 'derivCoin', 'invest']);
});
