/* Run: node --test tools/us — the list: new shape, old lists carried over, nothing mutated */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../../site/assets/ror-actions.js');
const LEG = ['Cut driving time by 20%'];

test('old pairs: acts titles become checks without their dollar text, feed pairs keep theirs', () => {
  const out = A.normalize([['Cut driving time by 20%', '$900 ~ $1,400 less a year'], ['A post title', '38% of adults']], LEG);
  assert.deepEqual(out.map(x => [x.kind, x.title, x.note, x.done]), [['check', 'Cut driving time by 20%', '', false], ['note', 'A post title', '38% of adults', false]]);
});
test('garbage in storage does not break the list', () => {
  assert.deepEqual(A.normalize(null, LEG), []);
  assert.deepEqual(A.normalize('x', LEG), []);
  assert.deepEqual(A.normalize([null, 3, [], ['only title'], { title: 5 }, { title: '' }], LEG).map(x => x.title), ['only title']);
});
test('objects pass through with defaults, and unknown kinds become notes', () => {
  assert.deepEqual(A.normalize([{ id: 'carIns', kind: 'input', title: 'Get auto insurance' }], LEG)[0],
    { id: 'carIns', kind: 'input', title: 'Get auto insurance', note: '', area: '', added: 0, done: false, doneAt: 0 });
  assert.equal(A.normalize([{ title: 'T', kind: 'weird', before: 160, s2: { credit: 700 } }], LEG)[0].kind, 'note');
  assert.deepEqual(Object.keys(A.normalize([{ title: 'T', before: 160, s2: {} }], LEG)[0]).sort(), ['added', 'area', 'done', 'doneAt', 'id', 'kind', 'note', 'title']);
});
test('add refuses a duplicate key and never mutates', () => {
  const a = A.normalize([{ id: 'carIns', kind: 'input', title: 'Get auto insurance', area: 'M3', added: 1 }], LEG);
  const again = A.add(a, { id: 'carIns', kind: 'input', title: 'Other words' });
  assert.equal(again.added, false); assert.equal(again.list.length, 1);
  const more = A.add(a, { id: '', kind: 'note', title: 'A post title', note: 'x' });
  assert.equal(more.added, true); assert.equal(more.list.length, 2); assert.equal(a.length, 1);
  assert.equal(A.add(more.list, { title: 'A post title' }).added, false);
});
test('setDone, remove and openCount', () => {
  const l = A.normalize([{ id: 'a', title: 'A' }, { id: '', title: 'B' }], LEG);
  const d = A.setDone(l, 'a', true, 1765000000000);
  assert.deepEqual([d[0].done, d[0].doneAt, l[0].done], [true, 1765000000000, false]);
  assert.equal(A.openCount(d), 1);
  assert.equal(A.setDone(d, 'a', false, 5)[0].doneAt, 0);
  assert.deepEqual(A.remove(d, 'B').map(x => x.title), ['A']);
});
test('LEGACY_TITLES holds the 18 old action titles', () => {
  assert.equal(A.LEGACY_TITLES.length, 18);
  assert.ok(A.LEGACY_TITLES.includes('Build a 3-month emergency fund') && A.LEGACY_TITLES.includes('비상자금 3개월치 만들기'));
});
