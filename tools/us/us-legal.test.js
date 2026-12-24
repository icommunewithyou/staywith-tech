/* Run: node --test tools/us — the U.S. Legal base: judgments + fines, with the other eight areas untouched. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { FINES, withFines } = require('./us-legal.js');
const USC = require('../../api/us/calib-data.js');
const { calibration } = require('./us-calib.js');
const E = require('../../api/engine.js');
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= (e || 1e-9), a + ' ≈ ' + b);
const base = calibration(1e11, undefined, 0.0317);

test('the other eight areas keep their loss per adult', () => {
  const out = withFines(base);
  for (const k of Object.keys(base.W)) if (k !== 'M9') near(out.meta.F * out.W[k], base.meta.F * base.W[k], 1e-12);
  near(Object.values(out.W).reduce((a, b) => a + b, 0), 1, 1e-9); near(out.meta.F * out.W.M9, out.L.M9.f, 1e-12);
});
test('M9 is the judgments and the fines per adult', () => {
  const out = withFines(base); assert.equal(out.L.M9.usd, base.L.M9.usd + FINES.value);
  near(out.L.M9.f, out.L.M9.usd / out.meta.adults / out.meta.Yref); assert.match(out.L.M9.agency, /U\.S\. Census Bureau$/); assert.ok(out.L.M9.rel > .3 && out.L.M9.rel < .5);
});
test('applied twice it is the same, and nothing passed in is changed', () => {
  const copy = JSON.stringify(base), once = withFines(base); assert.equal(JSON.stringify(base), copy); assert.deepEqual(withFines(once), once);
  const next = withFines(once, { ...FINES, year: 2025, source: 'Next survey' }); assert.equal(next.L.M9.source, base.L.M9.source + ' + Next survey · 2025'); assert.equal(next.L.M9.usd, once.L.M9.usd);
  assert.throws(() => withFines(base, { value: 0 }), /fines/);
});
test('the file on disk has them, with every state', () => {
  assert.deepEqual(withFines(USC), USC); assert.equal(USC.L.M9.perAdult, 178); assert.equal(Object.keys(USC.meta.legal.st).length, 51);
  for (const v of Object.values(USC.meta.legal.st)) assert.ok(v > .1 && v < 7);
});
test('the state moves the Legal area by its share only', () => {
  const s = (st) => E.stage1({ country: 'US', age: 40, sex: 'm', occ: 0, house: 1, income: 5000, health: 1, housing: 0, us: { st } });
  const a = s('NE'), b = s('NY'), step = (r) => r.trace.M9.find((x) => x.f === 'usFines');
  assert.ok(step(a).v > 0 && step(b).v < 0); assert.ok(b.mi.M9 > a.mi.M9);
  near(step(b).v, -100 * Math.log2(1 - USC.meta.legal.s + USC.meta.legal.s * USC.meta.legal.st.NY), .06);
  assert.equal(step(s('PR')), undefined); assert.equal(s('constructor').trace.M9.length, 1);
});
