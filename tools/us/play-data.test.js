'use strict';
/* Gut Check, the statistics: built from the captured tables, worded, sourced, and in a pinned order. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const B = require('./build-play.js');
const D = require('../../site/assets/play-data.js');

const ROOT = path.join(__dirname, '../..');
const json = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, 'play', f), 'utf8'));
const byId = Object.fromEntries(D.numbers.map((n) => [n.id, n]));

test('play-data.js is what the build makes', () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'site/assets/play-data.js'), 'utf8'), B.build().text);
});

test('the order of each pinned year has not moved', () => {
  const years = json('order-lock.json').years;
  assert.ok(Object.keys(years).length >= 2);
  for (const y of Object.keys(years)) assert.equal(B.digest(D, Number(y)), years[y], y);
});

test('there is enough to play for years, from every area of the site', () => {
  assert.ok(D.numbers.length > 3000);
  assert.ok(D.states.length >= 50);
  assert.ok(D.counts.length >= 80);
  const areas = new Set(D.numbers.concat(D.states, D.counts).map((x) => x.area));
  assert.deepEqual([...areas].sort(), ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9']);
  areas.forEach((a) => assert.ok(D.areas[a]));
});

test('each number reads as a question, can be guessed, and names its source and year', () => {
  assert.equal(new Set(D.numbers.map((n) => n.id)).size, D.numbers.length);
  for (const n of D.numbers) {
    assert.match(n.ask, /^What percent of [^?]+\?$/, n.id);
    assert.ok(n.ask.length < 150, n.id);
    assert.ok(n.value >= 5 && n.value <= 95, n.id);
    assert.ok(n.org && n.year >= 2024 && n.note, n.id);
    assert.doesNotMatch(n.ask + n.note, /undefined|null|'|"/, n.id);
  }
});

test('values are the ones in the captured tables', () => {
  const nhis = json('nhis-2025.json').rows, brfss = json('brfss-2025.json').rows;
  const topics = json('topics.json').topics, find = (k) => topics.find((t) => t.k === k);
  const obesity = brfss[find('obesity').row].find((r) => r[0] === 'WV');
  assert.equal(byId['obesity-wv'].value, Math.round(obesity[1] * 10) / 10);
  const t = topics.find((x) => x.src === 'nhis' && x.who === 'U.S. adults');
  assert.equal(byId[t.k + '-women'].value, nhis[t.row].find((r) => r[0] === 'Female')[1]);
  assert.match(byId[t.k + '-women'].ask, /^What percent of U\.S\. women /);
  /* the Census Bureau's own release: 59.7% of owned homes had a mortgage; state poverty ran from 7.2% to 18.7% */
  assert.equal(byId['no-mortgage-us'].value, 40.3);
  const poverty = Object.values(D.states.find((s) => s.k === 'poverty').v);
  assert.deepEqual([Math.min(...poverty), Math.max(...poverty)], [7.2, 18.7]);
});

test('a census share and its margin, worked by hand', () => {
  const s = B.acsShare([[200, 50], [20, 10]], ['002'], ['001']);
  assert.equal(s.value, 25);
  assert.ok(Math.abs(s.moe - Math.sqrt(100 - 0.0625 * 400) / 200 * 100 * 1.96 / 1.645) < 1e-9);
  assert.equal(B.acsShare([[200, 50], [20, 10]], ['001', '-002'], ['001']).value, 75);
  assert.equal(B.gapOf({ A: 0.5, B: 1 }), 3);
  assert.equal(B.gapOf({ A: 2.51, B: 1 }), 5.1);
});

test('states are the 50 and D.C., and none is named by a territory', () => {
  assert.equal(Object.keys(B.STATES).length, 51);
  D.states.forEach((s) => Object.keys(s.v).forEach((k) => assert.ok(D.places[k], s.k + ' ' + k)));
});

test('a share or a count with a part missing is refused', () => {
  const s = json('shares.json').shares[0], c = json('counts.json').counts[0];
  assert.deepEqual(B.shareProblems(s), []);
  assert.deepEqual(B.countProblems(c, [c.id]), []);
  for (const bad of [{ value: 3 }, { url: 'http://x' }, { year: 1999 }, { area: 'M0' }, { verb: 'do it?' }, { org: '' }]) assert.equal(B.shareProblems(Object.assign({}, s, bad)).length, 1);
  for (const bad of [{ value: 1.5 }, { url: '' }, { within: ['nope'] }, { name: '' }, { unit: '' }]) assert.equal(B.countProblems(Object.assign({}, c, bad), [c.id]).length, 1);
});

test('nothing in the game is about race, citizenship, suicide, homicide, sexual violence or HIV', () => {
  const words = D.numbers.map((n) => n.ask + ' ' + n.note).concat(D.states.map((s) => s.where), D.counts.map((c) => c.name + ' ' + c.text)).join('\n');
  assert.doesNotMatch(words, /\b(race|racial|ethnic\w*|hispanic|black|white|asian|citizen\w*|immigra\w*|suicid\w*|homicid\w*|murder\w*|rape\w*|sexual\w*|hiv)\b/i);
});
