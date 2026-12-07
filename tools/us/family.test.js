'use strict';
/* Family groups (2026-12-08): a family of up to 6 accounts, joined with a single-use invite code. */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const FAMILY = require('../../api/family.js');

const HOUR = 3600000;
const person = (n) => ({ key: 'key-' + n, name: n + '이름' });
const [A, B, C, D] = ['A', 'B', 'C', 'D'].map(person);
function fresh(dir) {
  const clock = { t: Date.parse('2026-12-08T03:00:00Z') }, live = { ids: null };
  dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'family-'));
  const gradeOf = (idx) => 'g' + idx;
  return { dir, clock, live, f: FAMILY.init(dir, { now: () => clock.t, gradeOf, liveIds: () => live.ids }) };
}
const saved = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'family.json'), 'utf8'));
const sizeOf = (dir, who) => { const fam = Object.values(saved(dir).families).find(x => x.members.some(m => m.key === who.key)); return fam ? fam.members.length : 0; };

test('a family is made, joined with a code, and left', () => {
  const { f } = fresh();
  assert.deepStrictEqual(f.create(A), { ok: true });
  const inv = f.invite(A);
  assert.match(inv.code, /^[23456789A-HJ-NP-Z]{8}$/);
  assert.deepStrictEqual(f.peek(B, inv.code, '1.1.1.1'), { ok: true, by: 'A이름', size: 1 });
  assert.deepStrictEqual(f.join(B, inv.code, '1.1.1.1'), { ok: true, size: 2 });
  assert.deepStrictEqual(f.leave(B), { ok: true });
  assert.deepStrictEqual(f.leave(B), { error: 'none' });
});

test('code is typed loosely: lower case, spaces and hyphens', () => {
  const { f } = fresh();
  f.create(A);
  const code = f.invite(A).code;
  const loose = (code.slice(0, 4) + '-' + code.slice(4) + ' ').toLowerCase();
  assert.strictEqual(f.join(B, loose, 'ip').ok, true);
});

test('only the hash of a code is kept', () => {
  const { f, dir } = fresh();
  f.create(A);
  const code = f.invite(A).code;
  f.flush();
  assert.ok(!fs.readFileSync(path.join(dir, 'family.json'), 'utf8').includes(code));
});

test('code works once and expires', () => {
  const { f, clock } = fresh();
  f.create(A);
  const code = f.invite(A).code;
  assert.strictEqual(f.join(B, code, 'ip').ok, true);
  assert.deepStrictEqual(f.join(C, code, 'ip'), { error: 'code' });
  const code2 = f.invite(A).code;
  clock.t += FAMILY.INVITE_MS + 1;
  assert.deepStrictEqual(f.join(C, code2, 'ip'), { error: 'code' });
});

test('cannot join twice or a full family', () => {
  const { f, dir } = fresh();
  f.create(A); f.create(D);
  const code = f.invite(A).code;
  assert.deepStrictEqual(f.join(D, code, 'ip'), { error: 'already' });
  f.flush();
  assert.strictEqual(sizeOf(dir, A), 1); assert.strictEqual(sizeOf(dir, D), 1);
  const pending = f.invite(A).code;
  for (let i = 0; i < FAMILY.MAX_MEMBERS - 1; i++) assert.strictEqual(f.join(person('m' + i), f.invite(A).code, 'ip').ok, true);
  assert.deepStrictEqual(f.invite(A), { error: 'full' });
  const late = person('late');
  assert.deepStrictEqual(f.join(late, pending, 'ip'), { error: 'full' });
  assert.deepStrictEqual(f.view(late), { family: null });
  f.flush();
  assert.strictEqual(sizeOf(dir, A), FAMILY.MAX_MEMBERS);
  assert.strictEqual(sizeOf(dir, late), 0);
  assert.strictEqual(sizeOf(dir, D), 1);
  const dFam = Object.values(saved(dir).families).find(x => x.members.some(m => m.key === D.key));
  assert.strictEqual(dFam.invites.length, 0);
  const aFam = Object.values(saved(dir).families).find(x => x.members.some(m => m.key === A.key));
  const hashes = aFam.invites.map(i => i.hash);
  const hashOf = (c) => crypto.createHash('sha256').update(c).digest('hex');
  assert.ok(hashes.includes(hashOf(code)));         /* the code refused for D (already) stays open */
  assert.ok(hashes.includes(hashOf(pending)));      /* a full-refused code stays open too */
  assert.strictEqual(hashes.length, 2);
});

test('at most 3 open invites', () => {
  const { f } = fresh();
  f.create(A);
  const codes = [f.invite(A).code, f.invite(A).code, f.invite(A).code];
  assert.deepStrictEqual(f.invite(A), { error: 'invites' });
  assert.strictEqual(f.join(B, codes[0], 'ip').ok, true);
  assert.strictEqual(f.invite(A).ok, true);
});

test('invite without a family is refused', () => {
  const { f } = fresh();
  assert.deepStrictEqual(f.invite(A), { error: 'none' });
  f.create(A);
  assert.deepStrictEqual(f.create(A), { error: 'already' });
});

test('wrong codes are limited', () => {
  const { f, clock } = fresh();
  f.create(A);
  const code = f.invite(A).code;
  for (let i = 0; i < 10; i++) assert.deepStrictEqual(f.join(B, 'AAAAAAAA', 'ip1'), { error: 'code' });
  assert.deepStrictEqual(f.join(B, code, 'ip1'), { error: 'rate' });
  assert.deepStrictEqual(f.peek(B, code, 'ip1'), { error: 'rate' });
  assert.strictEqual(f.join(C, code, 'ip2').ok, true);
  clock.t += HOUR + 1;
  assert.deepStrictEqual(f.join(B, code, 'ip1'), { error: 'code' });   /* the hour passed, but C used the code */
  const g = fresh().f;
  g.create(A);
  const code2 = g.invite(A).code;
  for (let i = 0; i < 20; i++) assert.deepStrictEqual(g.peek(B, 'BBBBBBBB', 'ip' + i), { error: 'code' });
  assert.deepStrictEqual(g.peek(B, 'BBBBBBBB', 'ip-new'), { error: 'rate' });
  assert.deepStrictEqual(g.join(B, code2, 'ip-other'), { error: 'rate' });
});

test('only the creator removes; the first to join takes over; the last one out ends the family', () => {
  const { f, dir, clock } = fresh();
  f.create(A);
  f.join(B, f.invite(A).code, 'ip'); clock.t += 1000;
  f.join(C, f.invite(A).code, 'ip');
  assert.deepStrictEqual(f.remove(B, C.name), { error: 'creator' });
  assert.deepStrictEqual(f.remove(A, 'nobody'), { error: 'member' });
  assert.deepStrictEqual(f.remove(A, A.name), { error: 'member' });
  assert.deepStrictEqual(f.remove(A, C.name), { ok: true });
  assert.deepStrictEqual(f.remove(D, B.name), { error: 'none' });
  f.leave(A);
  f.flush();
  const fam = Object.values(saved(dir).families)[0];
  assert.strictEqual(fam.by, B.key);
  assert.strictEqual(fam.members.length, 1);
  f.leave(B);
  f.flush();
  assert.deepStrictEqual(saved(dir).families, {});
});

test('forgetting an account leaves its family', () => {
  const { f, dir } = fresh();
  f.create(A);
  f.join(B, f.invite(A).code, 'ip');
  f.forget(B.key);
  f.forget('never-seen');
  f.flush();
  assert.strictEqual(sizeOf(dir, A), 1);
  assert.strictEqual(sizeOf(dir, B), 0);
});

test('kept across a restart', () => {
  const { f, dir } = fresh();
  f.create(A);
  f.join(B, f.invite(A).code, 'ip');
  f.flush();
  const g = fresh(dir).f;
  assert.deepStrictEqual(g.create(B), { error: 'already' });
  assert.deepStrictEqual(g.leave(A), { ok: true });
  g.flush();
  assert.strictEqual(Object.values(saved(dir).families)[0].by, B.key);
});

const ID1 = 'a'.repeat(32), ID2 = 'b'.repeat(32);
function pair(...who) {
  const r = fresh();
  r.f.create(A);
  for (const w of who) r.f.join(w, r.f.invite(A).code, 'ip');
  return r;
}
const rowOf = (view, who) => view.family.members.find(m => m.id === who.name);

test('one side on shows nothing', () => {
  const { f } = pair(B);
  f.setItems(A, { score: true });
  assert.deepStrictEqual(f.setSnap(A, { score: 61 }), { ok: true });
  assert.strictEqual(rowOf(f.view(B), A).score, undefined);
  assert.strictEqual(rowOf(f.view(A), B).score, undefined);
  f.setItems(B, { score: true });
  assert.strictEqual(rowOf(f.view(B), A).score.idx, 61);
  assert.strictEqual(rowOf(f.view(B), A).key, undefined);
});

test('both on: each sees the other', () => {
  const { f } = pair(B);
  for (const w of [A, B]) f.setItems(w, { score: true, top: true });
  f.setSnap(A, { score: 61, top: ['M1', 'M4'] });
  f.setSnap(B, { score: 20, top: ['M9'] });
  const b = rowOf(f.view(A), B);
  assert.deepStrictEqual(b.score, { idx: 20, band: 'g20', day: '2026-12-08' });
  assert.deepStrictEqual(b.top.mods, ['M9']);
  assert.deepStrictEqual(rowOf(f.view(B), A).top.mods, ['M1', 'M4']);
  assert.deepStrictEqual(rowOf(f.view(A), B).items, { alerts: false, score: true, top: true });
});

test('turning off clears the value at once', () => {
  const { f, dir } = pair(B);
  for (const w of [A, B]) f.setItems(w, { score: true });
  f.setSnap(B, { score: 40 });
  f.setItems(B, { score: false });
  f.flush();
  const savedB = Object.values(saved(dir).families)[0].members.find(m => m.key === B.key);
  assert.strictEqual(savedB.snap.score, null);
  assert.strictEqual(rowOf(f.view(A), B).score, undefined);
  f.setItems(B, { score: true });
  assert.strictEqual(rowOf(f.view(A), B).score, undefined);
});

test('leaving clears', () => {
  const { f } = pair(B);
  for (const w of [A, B]) f.setItems(w, { alerts: true });
  f.setDevice(B, ID2, true);
  assert.deepStrictEqual(f.alertTargets(A.key), [ID2]);
  f.leave(B);
  assert.strictEqual(rowOf(f.view(A), B), undefined);
  assert.deepStrictEqual(f.alertTargets(A.key), []);
  assert.deepStrictEqual(f.setItems(B, { score: true }), { error: 'none' });
});

test('values are checked', () => {
  const { f } = pair();
  f.setItems(A, { score: true, top: true });
  for (const bad of [61.5, -1, '61', 100001, NaN]) assert.deepStrictEqual(f.setSnap(A, { score: bad }), { error: 'snap' });
  for (const bad of [['M0'], ['M1', 'M1'], ['M1', 'M2', 'M3', 'M4'], [], 'M1', ['m1']]) assert.deepStrictEqual(f.setSnap(A, { top: bad }), { error: 'snap' });
  assert.deepStrictEqual(f.setSnap(A, {}), { error: 'snap' });
  assert.deepStrictEqual(f.setSnap(A, { score: 0 }), { ok: true });
  assert.deepStrictEqual(f.setSnap(A, { score: 100000, top: ['M1', 'M2', 'M3'] }), { ok: true });
  f.setItems(A, { top: false });
  assert.deepStrictEqual(f.setSnap(A, { top: ['M1'] }), { error: 'off' });
  assert.deepStrictEqual(f.setItems(A, { score: 'yes' }), { error: 'items' });
  assert.deepStrictEqual(f.setItems(A, { other: true }), { error: 'items' });
  assert.deepStrictEqual(f.setSnap(D, { score: 1 }), { error: 'none' });
});

test('family alert devices', () => {
  const { f } = pair(B);
  assert.deepStrictEqual(f.setDevice(A, ID1, true), { error: 'off' });
  f.setItems(A, { alerts: true });
  assert.deepStrictEqual(f.setDevice(A, ID1, true), { ok: true });
  assert.deepStrictEqual(f.setDevice(A, ID1, true), { ok: true });
  assert.deepStrictEqual(f.view(A, ID1).family.device, { on: true });
  assert.deepStrictEqual(f.view(A, ID2).family.device, { on: false });
  for (const c of 'cdef') assert.deepStrictEqual(f.setDevice(A, c.repeat(32), true), { ok: true });
  assert.deepStrictEqual(f.setDevice(A, '0'.repeat(32), true), { error: 'devices' });
  assert.deepStrictEqual(f.setDevice(A, 'xyz', true), { error: 'device' });
  assert.deepStrictEqual(f.setDevice(A, ID1, false), { ok: true });
  assert.deepStrictEqual(f.setDevice(A, '0'.repeat(32), true), { ok: true });
  f.setItems(A, { alerts: false });
  f.setItems(A, { alerts: true });
  assert.deepStrictEqual(f.view(A, '0'.repeat(32)).family.device, { on: false });
  assert.deepStrictEqual(f.setDevice(D, ID1, true), { error: 'none' });
});

test('alert sources and targets need both sides', () => {
  const { f, live } = pair(B, C);
  const ID3 = 'c'.repeat(32);
  f.setItems(A, { alerts: true }); f.setItems(B, { alerts: true });
  f.setDevice(A, ID1, true); f.setDevice(B, ID2, true);
  assert.deepStrictEqual(f.alertSources().map(s => s.key).sort(), [A.key, B.key]);
  assert.deepStrictEqual(f.alertTargets(A.key), [ID2]);
  assert.deepStrictEqual(f.alertTargets(C.key), []);
  f.setItems(C, { alerts: true }); f.setDevice(C, ID3, true);
  assert.deepStrictEqual(f.alertTargets(A.key).sort(), [ID2, ID3]);
  live.ids = new Set([ID1, ID3]);
  assert.deepStrictEqual(f.alertTargets(A.key), [ID3]);
  assert.deepStrictEqual(f.alertSources().find(s => s.key === B.key).pushIds, []);
  f.view(B);                                    /* reading drops dead ids and saves */
  f.flush();
  live.ids = null;
  assert.deepStrictEqual(f.alertTargets(A.key), [ID3]);
});

test('alone, alerts have no source', () => {
  const { f } = pair();
  f.setItems(A, { alerts: true });
  assert.deepStrictEqual(f.alertSources(), []);
});

/* ---- final review fixes ---- */
test('a removed member cannot come back with a code they made', () => {
  const { f } = pair(B, C);
  const own = f.invite(C).code;
  assert.deepStrictEqual(f.remove(A, C.name), { ok: true });
  assert.deepStrictEqual(f.join(C, own, 'ip'), { error: 'code' });
  const left = f.invite(B).code;
  f.leave(B);
  assert.deepStrictEqual(f.join(B, left, 'ip'), { error: 'code' });
  assert.strictEqual(f.join(D, f.invite(A).code, 'ip').ok, true);      /* the others' codes still work */
});

test("the day kept is the device's own when it is near, otherwise the server's local day", () => {
  const clock = { t: Date.parse('2026-12-08T03:00:00Z') };              /* 22:00 on the 7th in New York */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'family-'));
  const f = FAMILY.init(dir, { now: () => clock.t, gradeOf: () => 'g', tz: 'America/New_York' });
  f.create(A); f.join(B, f.invite(A).code, 'ip');
  for (const w of [A, B]) f.setItems(w, { score: true, top: true });
  assert.deepStrictEqual(f.setSnap(A, { score: 5, top: ['M1'], day: '2026-12-07' }), { ok: true });
  assert.strictEqual(rowOf(f.view(B), A).score.day, '2026-12-07');
  assert.strictEqual(rowOf(f.view(B), A).top.day, '2026-12-07');
  f.setSnap(A, { score: 5, day: '2026-12-09' });                          /* one day after the server's UTC date: kept */
  assert.strictEqual(rowOf(f.view(B), A).score.day, '2026-12-09');
  for (const far of ['2026-11-01', '2026-12-06', '2026-12-10', '2026-02-31', 'yesterday', 20261207, null]) {
    f.setSnap(A, { score: 5, day: far });
    assert.strictEqual(rowOf(f.view(B), A).score.day, '2026-12-07', String(far));
  }
  f.setSnap(A, { score: 5 });
  assert.strictEqual(rowOf(f.view(B), A).score.day, '2026-12-07');      /* New York's date, not UTC's 12-08 */
  assert.deepStrictEqual(f.setSnap(A, { day: '2026-12-07' }), { error: 'snap' });
});

test('a device taken off the account stops getting family alerts', () => {
  const { f } = pair(B);
  for (const w of [A, B]) f.setItems(w, { alerts: true });
  f.setDevice(A, ID1, true); f.setDevice(B, ID2, true);
  assert.deepStrictEqual(f.alertTargets(B.key), [ID1]);
  f.dropDevices(A.key);
  f.dropDevices('never-seen');
  assert.deepStrictEqual(f.alertTargets(B.key), []);
  assert.deepStrictEqual(f.view(A, ID1).family.device, { on: false });
  assert.strictEqual(rowOf(f.view(A), A).items.alerts, true);           /* the item stays on; the person picks devices again */
  assert.deepStrictEqual(f.alertTargets(A.key), [ID2]);
});

test('an account deleted is written at once', () => {
  const { f, dir } = pair(B);
  f.forget(B.key);
  assert.strictEqual(sizeOf(dir, A), 1);                                  /* no flush: saved on the spot */
});
