/* Run: node --test tools/us — record layouts that put another number between a label and its value
   (form box numbers, dates, phone numbers, total rows). Sample texts are made up here; no real record is used. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../../site/assets/ror-read.js');

const T = new Date('2026-12-06T00:00:00Z');
const opts = (o) => Object.assign({ today: T, age: 40, how: 'file' }, o);
const one = (text, src, o) => R.read(text, null, src, opts(o));
const got = (r, f) => r.found.find(x => x.field === f) || {};
const val = (r, f) => got(r, f).value;

test('W-2: the next box number is not the wage', () => {
  const a = one('1 Wages, tips, other compensation 2 Federal income tax withheld\n85,000.00 12,000.00', 'tax_income');
  assert.equal(val(a, 'annualIncome'), 85000);
  assert.equal(got(a, 'annualIncome').check, 'guess', 'a value that does not sit right after its label is confirmed by the visitor');
  assert.equal(val(one('Wages, tips, other compensation\n3 Social security wages 85,000', 'tax_income'), 'annualIncome'), 85000);
});
test('a wage right after its label is still read without a question', () => {
  const a = one('1 Wages, tips, other compensation 62,400.00', 'tax_income');
  assert.deepEqual([val(a, 'annualIncome'), got(a, 'annualIncome').check], [62400, null]);
  assert.equal(val(one('Wages, tips, other compensation: 62400', 'tax_income'), 'annualIncome'), 62400);
});
test('a balance after a date reads the amount, not the month', () => {
  assert.equal(val(one('Ending balance 03/31/2026 $4,500.00', 'bank'), 'deposits'), 4500);
  assert.equal(val(one('Ending balance on 2026-03-31: $4,500.00', 'bank'), 'deposits'), 4500);
});
test('a label with no amount near it reads nothing', () => {
  assert.equal(val(one('Ending balance: see page 2', 'bank'), 'deposits'), undefined);
  assert.equal(val(one('Ending balance 03/31/2026', 'bank'), 'deposits'), undefined);
  assert.equal(val(one('Ending balance ($1,200.00) then $900.00', 'bank'), 'deposits'), undefined, 'a negative balance is not replaced by the next figure');
});

test('credit score: a phone number, a street number or an account number is not the score', () => {
  assert.equal(val(one('Free FICO Score questions? Call (800) 555-0100. Your score: 688', 'bureau'), 'credit'), 688);
  assert.equal(val(one('Credit score for 100 Main St, Suite 305: 720', 'bureau'), 'credit'), 720);
  assert.equal(val(one('Your credit score report dated 2026. Account 123 456. Score: 720', 'bureau'), 'credit'), 720);
});
test('credit score: with two possible numbers the visitor is asked', () => {
  assert.equal(got(one('Credit score for 100 Main St, Suite 305: 720', 'bureau'), 'credit').check, 'guess');
  assert.equal(got(one('Your FICO Score 8 is 742', 'bureau'), 'credit').check, null);
});

test('bank spreadsheet listed newest first: the latest dated balance is read', () => {
  const rows = [['Date', 'Description', 'Balance'], ['11/30/2026', 'y', '2,500.10'], ['11/15/2026', 'm', '1,800.00'], ['11/01/2026', 'x', '1,000.00']];
  const r = R.read('', rows, 'bank', opts());
  assert.equal(val(r, 'deposits'), 2500);
  assert.match(got(r, 'deposits').from, /11\/30\/2026/);
});
test('bank spreadsheet without dates: the last row is a guess', () => {
  const r = R.read('', [['Description', 'Balance'], ['x', '1,000.00'], ['y', '2,500.10']], 'bank', opts());
  assert.deepEqual([val(r, 'deposits'), got(r, 'deposits').check], [2500, 'guess']);
});
test('brokerage spreadsheet: a total row is not added to the positions', () => {
  const rows = [['Symbol', 'Market Value'], ['VTI', '10,000'], ['BND', '5,000'], ['Account Total', '15,000']];
  assert.equal(val(R.read('', rows, 'broker', opts()), 'invest'), 15000);
});

test('driving record: one crash named twice on a line counts once', () => {
  assert.equal(val(one('03/14/2026 Accident/Collision - property damage', 'driving'), 'accidents'), 1);
  assert.equal(val(one('03/14/2026 ACCIDENT\n09/02/2025 COLLISION', 'driving'), 'accidents'), 2);
});

test('a credit report without a score is still recognised as from a credit bureau', () => {
  assert.equal(R.guess('report.pdf', 'EXPERIAN - SAMPLE CREDIT REPORT Report number: 1234-5678-90'), 'bureau');
  assert.equal(R.guess('file.pdf', 'Equifax credit file: accounts and inquiries'), 'bureau');
  assert.equal(R.guess('statement.pdf', 'Checking account statement. Ending balance $54.11'), 'bank');
});
