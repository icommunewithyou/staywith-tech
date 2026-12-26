'use strict';
/* The Group trends card: real figures of the group chosen by life stage, state and job group once 50 people are in it, and
   until then a line that says when it opens. Pure functions, then the real page (real-page.js). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const P = require('./real-page.js');
const G = require('../../site/assets/ror-group.js');

const PAGE = 'index.html', AT = '2026-12-25T03:00:00Z';
const SCRIPTS = ['ror-sealed.js', 'ror-onboard.js', 'ror-group.js'];
const ME = { sido: null, sgg: null, reg: 1, regionLabel: 'City', age: 58, sex: 'm', occ: 0, hours: 2, house: 1, income: 5200, health: 1, housing: 0, country: 'US', assets: { dep: 10000, stock: 0, deriv: 0, coin: 0 } };
const Q = [60, 70, 80, 90, 100, 110, 120, 130, 140];
const of = (n, q) => ({ n, q: q || Q });
const WHEN = /50 people yet|50 or more people/;

test('a group counts only when it is the one chosen, whole, and 50 or more', () => {
  const c = { stage: '45-54', region: '', occ: '' };
  assert.equal(G.groupOf({ '45-54||': of(50) }, c).n, 50);
  for (const bad of [null, {}, { '45-54||': of(49) }, { '65-74||': of(80) }, { '45-54||': { n: 80 } }, { '45-54||': of(80, [1, 2, 'x']) }]) assert.equal(G.groupOf(bad, c), null);
});

test('the place in the group is counted from the nearer end, lower being safer', () => {
  assert.deepEqual(G.placeOf(50, Q), { safe: true, pct: 10 });
  assert.deepEqual(G.placeOf(95, Q), { safe: true, pct: 50 });
  assert.deepEqual(G.placeOf(105, Q), { safe: false, pct: 50 });
  assert.deepEqual(G.placeOf(500, Q), { safe: false, pct: 10 });
  assert.equal(G.placeOf(NaN, Q), null);
});

/* the page with the server's answer about the groups, or null for a request that fails */
const COUNTIES = { WA: [['53033', 'King'], ['53053', 'Pierce']], MD: [['24005', 'Baltimore'], ['24510', 'Baltimore']] };
async function visit(groups, store) {
  const asked = [];
  const p = await P.open({ page: PAGE, at: AT, scripts: SCRIPTS, store: store || {}, fetch: (url) => {
    if (!/\/cohort\/groups/.test(url)) return null;
    asked.push(url);
    return groups ? Promise.resolve({ ok: true, json: () => Promise.resolve({ groups }) }) : Promise.reject(new Error('offline'));
  } });
  await new Promise((r) => setTimeout(r, 60));
  p.win.RORLabs._.counties = () => Promise.resolve(COUNTIES);
  const el = (id) => p.doc.getElementById(id);
  return Object.assign(p, { asked, el, rows: () => p.text('#grpRows'), note: () => p.text('#grpNote'), choose: (id, v) => { el(id).value = v; el(id).onchange(); } });
}
const SAMPLE = P.read(PAGE).text('#grpRows');

test('as served, the card has no "coming soon", says when it opens, and calls its numbers samples', () => {
  const page = P.read(PAGE);
  assert.equal(page.text('.t-pulse .tag'), 'Group trends');
  assert.match(page.text('#grpNote'), WHEN);
  assert.match(page.text('#grpNote'), /sample/);
  assert.ok(!/coming soon/i.test(page.text('.t-pulse')));
});

test('the three lists: life stages, the states and territories by name, the job groups of the questions', async () => {
  const p = await visit({}), options = (id) => p.el(id).querySelectorAll('option').map((o) => o.textContent);
  assert.deepEqual(options('grpStage'), ['All life stages', 'Ages 15–24', 'Ages 25–34', 'Ages 35–44', 'Ages 45–54', 'Ages 55–64', 'Ages 65–74', 'Ages 75–84', 'Ages 85 and over']);
  assert.equal(options('grpRegion').length, 57);
  assert.deepEqual([options('grpRegion')[0], options('grpRegion')[1], options('grpRegion')[56]], ['All states', 'Alabama', 'Wyoming']);
  assert.equal(options('grpOcc').length, 16);
  assert.deepEqual([options('grpOcc')[1], options('grpOcc')[15]], ['Office / admin', 'Retired']);
});

test('a visitor starts at their own life stage and sees that group and their place in it', async () => {
  const p = await visit({ '55-64||': of(1230) }, { 'ror-s1': ME });
  assert.equal(p.el('grpStage').value, '55-64');
  assert.match(p.rows(), /About 1,230/);
  assert.match(p.rows(), /group\s*100/);
  assert.match(p.rows(), /(safest|riskiest) \d0%/);
  assert.ok(!/sample/.test(p.note()));
  assert.deepEqual(p.asked.map((u) => u.replace(/^.*\/cohort/, '')), ['/groups?country=US']);
});

test('choosing a life stage, a state and a job group shows that group, without asking the server again', async () => {
  const p = await visit({ '55-64||': of(300), '25-34|WA|it': of(70, Q.map((v) => v + 7)) }, { 'ror-s1': ME });
  p.choose('grpStage', '25-34'); p.choose('grpRegion', 'WA');
  assert.match(p.rows(), /– .*– .*–/, 'a group that is not open shows no numbers at all');
  assert.match(p.note(), WHEN);
  assert.ok(!/sample/.test(p.note()));
  p.choose('grpOcc', 'it');
  assert.match(p.rows(), /About 70/);
  assert.match(p.rows(), /group\s*107/);
  p.doc.dispatchEvent({ type: 'ror:score', detail: {} });
  assert.equal(p.el('grpStage').value, '25-34', 'a new result does not undo the choice');
  assert.equal(p.asked.length, 1);
});

test('a state opens its counties: the whole state first, then one county', async () => {
  const p = await visit({ '|WA|': of(90), '|53033|': of(60, Q.map((v) => v + 9)) }), c = p.el('grpCounty'), wait = () => new Promise((r) => setTimeout(r, 10));
  assert.ok(c.hidden, 'no county list without a state');
  p.choose('grpRegion', 'WA'); await wait();
  assert.ok(!c.hidden && !c.disabled);
  assert.deepEqual(c.querySelectorAll('option').map((o) => o.textContent), ['All of Washington', 'King', 'Pierce']);
  assert.match(p.rows(), /About 90/);
  p.choose('grpCounty', '53033');
  assert.match(p.rows(), /About 60/);
  assert.match(p.rows(), /group\s*109/);
  p.choose('grpCounty', '53053');
  assert.match(p.note(), WHEN);
  p.choose('grpRegion', 'MD'); await wait();
  assert.equal(c.value, '', 'another state starts as a whole');
  assert.deepEqual(c.querySelectorAll('option').map((o) => o.textContent), ['All of Maryland', 'Baltimore (county)', 'Baltimore (city)']);
  p.choose('grpRegion', 'CT'); await wait();
  assert.ok(c.disabled); assert.match(c.textContent, /No county list/);
  p.choose('grpRegion', '');
  assert.ok(c.hidden);
  assert.equal(p.asked.length, 1, 'the server is not told what is looked at');
});

test('a county list that does not load leaves the state to look at', async () => {
  const p = await visit({ '|WA|': of(90) });
  p.win.RORLabs._.counties = () => Promise.reject(new Error('offline'));
  p.choose('grpRegion', 'WA'); await new Promise((r) => setTimeout(r, 10));
  assert.match(p.el('grpCounty').textContent, /didn’t load/);
  assert.match(p.rows(), /About 90/);
});

test('before anything is chosen a small group keeps the samples, marked as samples', async () => {
  const p = await visit({ '65-74||': of(90) }, { 'ror-s1': ME });
  assert.equal(p.rows(), SAMPLE);
  assert.match(p.note(), /doesn’t have 50 people yet/);
  assert.match(p.note(), WHEN);
  assert.match(p.note(), /sample/);
});

test('a failed request says nothing about the size of the group', async () => {
  const p = await visit(null, { 'ror-s1': ME });
  assert.equal(p.rows(), SAMPLE);
  assert.match(p.note(), /couldn’t load/);
  assert.ok(!/ yet/.test(p.note()));
  p.choose('grpOcc', 'it');
  assert.ok(!/ yet/.test(p.note()));
});

test('without answers the groups can be looked at, but there is no place in them', async () => {
  const p = await visit({ '||': of(60) });
  assert.equal(p.el('grpStage').value, '');
  assert.match(p.rows(), /About 60/);
  assert.match(p.rows(), /Answer the questions first/);
});

test('answers that are locked away are not called missing', async () => {
  const p = await visit({ '||': of(60) }), I = p.win.RORLabs._;
  I.state.vault = { v: 1 }; I.state.locked = true;
  p.doc.dispatchEvent({ type: 'ror:score', detail: {} });
  assert.match(p.rows(), /Unlock to see it/);
  assert.ok(!/Answer the questions first/.test(p.rows()));
});

test('the card forgets the visitor when the answers are locked away', async () => {
  const p = await visit({ '55-64||': of(60) }, { 'ror-s1': ME }), I = p.win.RORLabs._;
  I.state.s1 = I.state.r1 = I.state.r2 = null;
  p.doc.dispatchEvent({ type: 'ror:score', detail: {} });
  assert.equal(p.el('grpStage').value, '');
  assert.equal(p.rows(), SAMPLE);
});

test('text only, and the comparison uses what the server keeps', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-group.js'), 'utf8');
  assert.match(src, /serverPayload\(/);
  assert.ok(!/innerHTML|insertAdjacentHTML/.test(src));
});

test('the state is kept only for who ticked the box under the wording that names it', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-onboard.js'), 'utf8');
  assert.match(src, /hcLabel:'[^']*my health area index and my state/);
  assert.match(src, /if\(!hcState\(\)\)p\.cohort_key\.region='';else if\(hcCounty\(\)&&countyOf\(state\.s1\)\)/);
  const run = (saved, act) => {
    let kept = saved; const ls = (k, v) => { if (v === undefined) return kept; kept = v; };
    const f = new Function('ls', src.slice(src.indexOf('  function hcOK()'), src.indexOf('  function sync(r)')) + 'return { hcSet, hcState, hcOK };')(ls);
    if (act) act(f); return f.hcState();
  };
  assert.equal(run(null), false);
  assert.equal(run({ ok: true, v: 1 }), false, 'agreed before the state was named');
  assert.equal(run({ ok: true, v: 1 }, (f) => f.hcSet(true, false)), false, 'the box was only shown ticked');
  assert.equal(run({ ok: true, v: 1 }, (f) => f.hcSet(true, true)), true, 'ticked again');
  assert.equal(run({ ok: true, v: 2 }, (f) => f.hcSet(true, false)), true);
  assert.equal(run({ ok: true, v: 2 }, (f) => f.hcSet(false)), false, 'withdrawn');
});

test('the county is kept only for who ticked its own box, and goes with the rest', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../site/assets/ror-onboard.js'), 'utf8');
  let kept = null; const ls = (k, v) => { if (v === undefined) return kept; kept = v; };
  const f = new Function('ls', src.slice(src.indexOf('  function hcOK()'), src.indexOf('  function sync(r)')) + 'return { hcSet, hcState, hcOK, hcCounty, countyOf };')(ls);
  f.hcSet(true, true); assert.equal(f.hcCounty(), false, 'the first box alone keeps the state only');
  f.hcSet(true, true, false); assert.equal(f.hcCounty(), false);
  f.hcSet(true, false, true); assert.equal(f.hcCounty(), true);
  f.hcSet(true, false); assert.equal(f.hcCounty(), true, 'left out: as chosen before');
  f.hcSet(false, false, true); assert.equal(f.hcCounty(), false, 'no county without the index');
  f.hcSet(true, true); assert.equal(f.hcCounty(), false, 'agreeing again does not bring it back');
  assert.equal(f.countyOf({ us: { fips: '53033', name: 'King', st: 'WA' } }).name, 'King');
  for (const none of [null, {}, { us: { fips: '09001', name: null, st: 'CT' } }, { us: { fips: '09110', name: 'Capitol', st: 'CT' } }, { us: { name: 'King' } }]) assert.equal(f.countyOf(none), null);
});
