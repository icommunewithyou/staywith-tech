/* Run: node --test tools/us — the English site is sent the U.S. table alone: scores must not depend on the Korean ones */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const USC = require('../../api/us/calib-data.js');
const FULL = require('../../api/engine.js');
const MODEL = require('../../api/model.js');

const SOURCE = fs.readFileSync(require.resolve('../../api/engine.js'), 'utf8');
/* the engine the way the browser bundle builds it, handed only the tables named */
function engineWith(tables) {
  const self = { __rorCore: 1 };
  vm.runInNewContext(SOURCE, { self });
  return self.__rorFactory((name) => tables[name] || null);
}
const plain = (x) => JSON.parse(JSON.stringify(x));
const county = { fips: '53033', name: 'King', st: 'WA', d: 1.609, dl: 'county', u: 4, j: 1.1, jl: 'county', h: [10, 30, 6, 25, 5, 12, 70], nh: [22, 17, 10, 30, 5, 11, 75], hl: 'county', p: 1.08, c: 1.968, cl: 'county' };
const people = [
  { age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, country: 'US', fx: 1 },
  { age: 23, sex: 'f', occ: 6, hours: 3, house: 0, income: 2500, health: 3, housing: 3, country: 'US', fx: 1, us: county },
  { age: 71, sex: 'f', occ: 14, house: 2, income: 9000, health: 2, housing: 1, deposit: 2, country: 'US', fx: 1, us: county, assets: { dep: 20000, stock: 30000, deriv: 5000, coin: 8000 } },
  { age: 55, sex: 'm', occ: 8, house: 4, income: 0, health: 4, housing: 2, country: 'US', fx: 1, us: { ...county, c: null }, assets: { dep: 0, stock: 0, deriv: 900, coin: 100 } },
];
const linked = { credit: 640, annualIncome: 72000, jobType: 2, tenure: 4, deposits: 15000, invest: 40000, derivCoin: 6000, monthlyRepay: 900, loanBalance: 250000, visits: 8, chronic: 1, healthIns: true, carIns: true, pensionMonthly: 800, drivingScore: 82, accidents: 1, steps: 9000, screenHours: 6, propertyOwned: true };

test('with the U.S. table alone, U.S. scores are exactly the scores of the full engine', () => {
  const E = engineWith({ RORUSCalib: USC });
  assert.equal(E.baseline('US'), 'US');
  assert.deepEqual(plain(E.BASE), { M1: 500, M2: 500, M3: 500, M4: 500, M5: 500, M6: 500, M7: 500, M8: 500, M9: 500 });
  for (const p of people) {
    assert.deepEqual(plain(E.stage1(p)), plain(FULL.stage1(p)));
    assert.deepEqual(plain(E.stage2(p, linked)), plain(FULL.stage2(p, linked)));
  }
});

test('a page that asks for the U.S. set is sent the U.S. table alone, every other caller the whole model', () => {
  assert.equal(MODEL.setFor('us'), 'us');
  for (const asked of [null, undefined, '', 'all', 'US', 'kr', 'us,all']) assert.equal(MODEL.setFor(asked), 'all', String(asked));   /* older pages do not ask */
  assert.deepEqual(Object.keys(MODEL._bundle('us')).sort(), ['RORUSCalib', 'RORUSLaw']);   /* the calibration and the rules by month */
  assert.ok(Object.keys(MODEL._bundle('all')).length >= 8);
  assert.ok(!/[가-힣]/.test(JSON.stringify(MODEL._bundle('us'))));
  assert.notEqual(MODEL.version('us'), MODEL.version('all'));
  assert.equal(MODEL.payload('us').v, MODEL.version('us'));
  assert.equal(MODEL.payload().v, MODEL.version('all'));
});

test('the U.S. set is offered only when the U.S. table is complete enough for the engine to score on it alone', () => {
  const ok = MODEL._bundle('us').RORUSCalib, broken = (change) => { const c = plain(ok); change(c); return c; };
  assert.equal(MODEL._usable(ok), true);
  assert.equal(MODEL._usable(null), false);
  assert.equal(MODEL._usable(broken(c => { delete c.meta.invest; })), false);
  assert.equal(MODEL._usable(broken(c => { delete c.meta.invest.coin; })), false);
  assert.equal(MODEL._usable(broken(c => { c.meta.invest.stock.rate = '0.03'; })), false);
  assert.equal(MODEL._usable(broken(c => { c.meta.invest.deriv.rate = 1.2; })), false);
  assert.equal(MODEL._usable(broken(c => { delete c.L.M7; })), false);
  assert.equal(MODEL._usable(broken(c => { c.W.M3 = 0; })), false);
  assert.equal(MODEL._usable(broken(c => { c.meta.Yref = 0; })), false);
  /* and whenever the server says a table is usable, the engine really does score on it alone */
  assert.equal(engineWith({ RORUSCalib: ok }).baseline('US'), 'US');
});
