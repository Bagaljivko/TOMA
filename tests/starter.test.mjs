// N9h — the starter plan: a fresh device's empty "Moj plan" carries the oldest possible revision and is never uploaded, so a real plan already in
// Drive wins the first sync; the sync engine itself (guarded) is unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/sync.js';
import { STARTER_REV, isStarter, homeOf, tripsOf } from '../src/trips.js';
import { FakeDrive, FakeStore, FakeState, gz, gunz } from './syncfakes.mjs';

let T = Date.parse('2026-12-01T10:00:00Z');
const clock = () => T;
function device(dev, drive) {
  const store = new FakeStore(dev, clock), state = new FakeState();
  const engine = createEngine({ drive, store, state, dev, now: clock, gzip: gz, gunzip: gunz, label: dev, account: () => ({ id: 'g', email: 'a@example.com' }), askDelete: async () => 'apply', log: () => {} });
  return { dev, store, state, sync: () => engine.round() };
}
/** What store.createStarter does: the record exists locally with the starter revision, and is in neither the outbox nor the 'changed here' list. */
const starter = (store) => { store.map.set('pln_main', { id: 'pln_main', type: 'plan', name: 'Moj plan', agency: '', date: '', rev: STARTER_REV }); };

test('N9h: a real plan in Drive wins the first sync over a starter plan made LATER on a fresh device — nothing empty is uploaded', async () => {
  const d = new FakeDrive(), A = device('real', d), B = device('fresh', d);
  A.store.create('pln_main', { type: 'plan', name: 'Putnik Travel — Zlatibor', agency: 'Putnik Travel' });
  await A.sync();
  T += 60000; starter(B.store); // the fresh device's own empty plan, a minute AFTER the real one: with a normal revision it would win the merge
  const r = await B.sync();
  assert.equal(B.store.get('pln_main').name, 'Putnik Travel — Zlatibor', 'the real plan is applied over the starter');
  assert.ok(!(d.read('fresh')?.records || []).some((x) => x.type === 'plan'), 'the starter was never uploaded');
  T += 1000; await A.sync();
  assert.equal(A.store.get('pln_main').name, 'Putnik Travel — Zlatibor', 'and the real device still has its plan');
  assert.equal(r.first, true);
});

test('N9h: with a NORMAL revision the same empty plan wipes the real one (the bug this fixes — documents why the starter revision exists)', async () => {
  const d = new FakeDrive(), A = device('real', d), B = device('fresh', d);
  A.store.create('pln_main', { type: 'plan', name: 'Putnik Travel — Zlatibor' });
  await A.sync();
  T += 60000; B.store.create('pln_main', { type: 'plan', name: 'Moj plan' }); // an ordinary record: new revision, queued for upload
  await B.sync(); T += 1000; await A.sync();
  assert.equal(A.store.get('pln_main').name, 'Moj plan', 'the old behaviour: the empty plan overwrote the real one');
});

test('N9h: a starter never takes the home place from a real plan (a real plan with another id, older builds that copied a plan)', () => {
  const s = { id: 'pln_main', type: 'plan', rev: STARTER_REV }, real = { id: 'pln_xyz', type: 'plan', rev: '0000001000000000:0000:a' };
  assert.equal(homeOf([s, real]).id, 'pln_xyz', 'although pln_main sorts first');
  assert.equal(homeOf([s]).id, 'pln_main', 'alone, the starter is the home trip');
  assert.equal(homeOf([real, { ...s, rev: '0000001500000000:0000:b' }]).id, 'pln_main', 'once used (a normal revision) it sorts as before');
  assert.ok(isStarter(s) && !isStarter(real));
  assert.deepEqual(tripsOf([s, real]).map((p) => p.id), ['pln_xyz'], 'the unused starter is not listed next to the real plan');
});
