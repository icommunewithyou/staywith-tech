/* Run: node --test tools/us — the Legal area screen (site/assets/ror-law.js) and the bundled core. */
'use strict';
const PIN = require('./fixtures/law-pin.js'); PIN.install();
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const U = require('../../site/assets/ror-law.js');
const ROOT = path.join(__dirname, '../..'), read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

function node(tag, cls) { return { tag, cls, kids: [], textContent: '', appendChild(n) { this.kids.push(n); return n; }, setAttribute() {} }; }
const doc = { getElementById: () => true, head: node('head') };
const words = (n) => [n.textContent, ...n.kids.map(words)].filter(Boolean).join('\n');
const all = (n, tag) => (n.tag === tag ? [n] : []).concat(...n.kids.map((k) => all(k, tag)));
const INFO = { read: '2026-12-24', gaps: PIN.TABLE.gaps, items: Object.fromEntries(PIN.TABLE.items.map((i) => [i.id, i])), soon: PIN.TABLE.soon, maybe: PIN.TABLE.maybe };
const LAW = { asOf: '2027-01', sum: 980, used: 980, over: false, single: true, missing: ['gas', 'aca'], items: [{ id: 'statepay', usd: 1080, day: '2027-01', change: 'Family leave 0.4% → 1.4%' }, { id: 'fedtax', usd: -100, day: '2027-01', change: 'x' }] };
function draw(law, h) { const body = node('div'); body.ownerDocument = doc; const ok = U.section(body, { law }, INFO, { el: (t, c) => node(t, c), s1: { us: { st: 'CO' } }, openForm() {}, openPlace() {}, ...h }); return { ok, body, text: words(body) }; }

test('each change with its amount, month and law', () => {
  const { ok, text } = draw(LAW); assert.equal(ok, true);
  for (const t of ['+$980', '+$1,080', '−$100', 'Family leave 0.4% → 1.4%', 'From January 2027 · Law of statepay', 'limits for a single filer', 'December 24, 2026', 'A bill', 'Passed the House · June 2027', 'If you have a loan']) assert.ok(text.includes(t), t);
});
test('what waits for an answer leads to the right question', () => {
  const opened = [], h = { openForm: () => opened.push('form'), openPlace: () => opened.push('zip') };
  let d = draw(LAW, h); assert.deepEqual(all(d.body, 'button').map((b) => b.textContent), ['Answer in Stage 2']); all(d.body, 'button')[0].onclick(); assert.deepEqual(opened, ['form']);
  d = draw({ ...LAW, missing: ['statepay', 'statetax', 'aca'] }, { ...h, s1: {} }); assert.equal(all(d.body, 'button').length, 2); all(d.body, 'button')[0].onclick(); assert.equal(opened[1], 'zip');
  assert.equal(all(draw({ ...LAW, missing: [] }).body, 'button').length, 0);
});
test('no change, less to pay, and an old saved model', () => {
  assert.match(draw({ ...LAW, items: [], sum: 0 }).text, /no rule change costs you more or less/);
  assert.match(draw({ ...LAW, sum: -40, items: [LAW.items[1]] }).text, /adds nothing to your index/);
  assert.equal(draw(undefined).ok, false); assert.equal(U.section(node('div'), { law: LAW }, null, {}), false);
});
test('a state with a figure we could not confirm is told so, by name', () => {
  assert.match(draw(LAW, { s1: { us: { st: 'UT' } } }).text, /Not confirmed for your state yet, so not fully counted: Name of gas\./);
  assert.doesNotMatch(draw(LAW).text, /Not confirmed/); assert.doesNotMatch(draw(LAW, { s1: {} }).text, /Not confirmed/);
});
test('a date that has passed is not promised', () => { assert.equal(U.over('2027-01', '2027-02'), true); assert.equal(U.over('2027-02', '2027-02'), false); assert.equal(U.over('2026', '2027-01'), true); assert.equal(U.over('', '2027-01'), false); });
test('the page writes no HTML and sends nothing', () => assert.doesNotMatch(read('site/assets/ror-law.js'), /innerHTML|fetch\(|localStorage|insertAdjacentHTML/));
test('it is loaded before the screen that calls it, once', () => {
  const list = /data-load="([^"]+)"/.exec(read('site/index.html'))[1].split('|').map((s) => s.replace(/\?.*/, ''));
  assert.equal(list.filter((s) => s === '/assets/ror-law.js').length, 1); assert.ok(list.indexOf('/assets/ror-law.js') < list.indexOf('/assets/ror-risk.js'));
});
test('the form asks what the calculation reads', () => {
  const src = read('site/assets/ror-onboard.js'), g = src.slice(src.indexOf("{k:'rules',t:'Taxes")), box = g.slice(0, g.indexOf('\n'));
  for (const f of require('../../api/us/law-calc.js').FIELDS) assert.ok(box.includes("['" + f + "',"), f);
});
test('the bundled core counts by the month of the device and names the rules', () => {
  const { browserEngine } = require('../core-engine.js'), src = read('web-src/ror-core.js').replace('/*@ENGINE@*/', () => read('api/us/law-calc.js') + '\n' + browserEngine(read('api/engine.js')));
  const cut = src.replace(/\n  var started=false;[\s\S]*$/, '\n  window.__facade=facade;\n})();');
  const window = {}, box = { window, document: { currentScript: null, documentElement: { lang: 'en' } }, localStorage: {}, Date, JSON, Math }; vm.runInNewContext(cut, box);
  const E = window.__facade({ RORUSCalib: require('../../api/us/calib-data.js'), RORUSLaw: PIN.TABLE });
  const now = new Date(), month = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0'); assert.equal(E.month(), month);
  const s1 = { country: 'US', fx: 1, age: 40, occ: 0, income: 9000, us: { st: 'CO' } }, r = E.stage1(s1);
  assert.equal(r.law.asOf, month < '2026-01' ? '2027-01' : month); assert.equal(s1.asOf, undefined); assert.equal(E.stage1({ ...s1, asOf: '2027-01' }).law.sum, 980);
  assert.equal(E.lawInfo().items.fedtax.name, 'Name of fedtax'); assert.ok(E.s2Tables.includes('law')); assert.ok(!('RORUSLawCalc' in window));
  const old = window.__facade({ RORUSCalib: require('../../api/us/calib-data.js') }); assert.equal(old.lawInfo(), null); assert.equal(old.stage1(s1).law, undefined); assert.ok(!old.s2Tables.includes('law'));
});
