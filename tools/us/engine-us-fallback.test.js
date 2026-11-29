/* Run: node --test tools/us — a missing or broken U.S. calibration must never break scoring */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const USC = require('../../api/us/calib-data.js');
const KRC = require('../../api/calib-data.js');

const SOURCE = fs.readFileSync(require.resolve('../../api/engine.js'), 'utf8');
/* the engine the way the browser bundle builds it: with a private get() handing in the tables */
function engineWith(usCalib) {
  const self = { __rorCore: 1 };
  vm.runInNewContext(SOURCE, { self });
  return self.__rorFactory((name) => (name === 'RORUSCalib' ? usCalib : name === 'RORCalib' ? KRC : null));
}
const person = { age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, country: 'US', fx: 1, regionCat: 2, assets: { dep: 5000, stock: 2000 } };

test('a complete U.S. table is used', () => {
  const E = engineWith(USC);
  assert.equal(E.baseline('US'), 'US');
  assert.equal(E.baseline('KR'), 'KR');
  assert.equal(E.stage1(person).cal, 'US');
});

test('a missing or incomplete U.S. table falls back to the Korean baseline without errors', () => {
  const broken = {
    absent: null,
    notAnObject: 'x',
    noM4: { ...USC, L: { ...USC.L, M4: undefined } },
    noYref: { ...USC, meta: { ...USC.meta, Yref: 0 } },
    badWeight: { ...USC, W: { ...USC.W, M9: NaN } },
    noRate: { ...USC, meta: { ...USC.meta, F: undefined } },
  };
  for (const [name, table] of Object.entries(broken)) {
    const E = engineWith(table), r = E.stage1(person);
    assert.equal(E.baseline('US'), 'KR', name);
    assert.equal(r.cal, 'KR', name);
    assert.ok(Number.isFinite(r.total) && Number.isFinite(r.el), name);
    assert.ok(Number.isFinite(E.stage2(person, { credit: 700, annualIncome: 60000 }).total), name);
  }
});
