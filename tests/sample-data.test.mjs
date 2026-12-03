// SM, "sample as data": the pure parts. The browser behaviour (store, Drive payload, two devices, on/off, migration) is in tests/e2e/specs/49-sample.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { markName, markNote, markRows } from '../src/demomark.js';
import { recordsToCopy, wasInSample, oldSyncKeys } from '../src/samplemigrate.js';
import { seedAll } from '../src/demo.js';
import { homeOf, tripsOf, ownerOf, context } from '../src/trips.js';
import { hostedParentsUrl } from '../src/hosted.js';

const real = { id: 'g1', type: 'group' }, samp = { id: 'g2', type: 'group', sample: true };

test('PRIMER mark: decided by the records in the output, not by a global switch (mixed content is marked, real content is not)', () => {
  assert.equal(markName('Plan', [real]), 'Plan');
  assert.equal(markName('Plan', [samp]), 'PRIMER - Plan');
  assert.equal(markName('Plan', [real, samp]), 'PRIMER - Plan', 'mixed content gets the mark');
  assert.equal(markName('Plan', samp), 'PRIMER - Plan', 'a single record');
  assert.equal(markName('Plan'), 'Plan', 'no records given and no open sample trip: no mark');
  assert.equal(markNote([real]), ''); assert.notEqual(markNote([samp]), '');
  assert.deepEqual(markRows([['a']], 1, [real]), [['a']]); assert.equal(markRows([['a']], 1, [samp]).length, 2);
});

test('migration: records of the old sample space are copied add-if-absent, every one marked sample (tombstones too); a record already in the real space is never overwritten', () => {
  const old = [{ id: 'a', type: 'group' }, { id: 'b', type: 'group', deleted: true }, { id: 'real1', type: 'group', name: 'old copy' }];
  const out = recordsToCopy(old, ['real1']);
  assert.deepEqual(out.map((r) => r.id), ['a', 'b']); assert.ok(out.every((r) => r.sample === true));
  assert.equal(recordsToCopy(old, new Set(['a', 'b', 'real1'])).length, 0, 'a second run copies nothing');
  assert.equal(wasInSample(false), false); assert.equal(wasInSample(true), true); assert.equal(wasInSample(null), true, 'a device that never chose was in the sample');
  assert.deepEqual(oldSyncKeys(['demo-sync-folder', 'sync-folder', 'demo-sync-file', 'device']), ['demo-sync-folder', 'demo-sync-file'], 'only the old sample sync keys are forgotten');
});

test('the sample plans are trips (trip: 1) with a high order, so they never take the home-trip slot of real data and real records without a plan never fall into the sample', () => {
  const plans = seedAll(new Date('2026-12-02')).filter((r) => r.type === 'plan');
  assert.ok(plans.length >= 1 && plans.every((p) => p.trip === 1 && p.order >= 900), JSON.stringify(plans.map((p) => [p.id, p.trip, p.order])));
  const legacy = { id: 'pln_real', type: 'plan', name: 'Pravi plan' }; // an older real plan: not marked as a trip
  const all = [...plans.map((p) => ({ ...p, sample: true })), legacy];
  assert.equal(homeOf(all).id, 'pln_real', 'the legacy real plan stays home');
  assert.equal(tripsOf(all)[0].id, 'pln_real', 'and is listed first');
  const ctx = context(all, (id) => all.find((r) => r.id === id));
  assert.equal(ownerOf({ id: 'x', type: 'group' }, ctx), 'pln_real', 'a record with no plan belongs to the real plan, never to the sample');
});

test('a sample group is never hosted in Drive: the caller falls back to the self-contained link and Drive is not touched', async () => {
  let touched = 0; const drive = new Proxy({}, { get: () => () => { touched++; return Promise.resolve('x'); } });
  assert.equal(await hostedParentsUrl({ id: 'grp_s', sample: true }, { exp: '2099-01-01' }, { drive, connected: () => true }), null);
  assert.equal(touched, 0);
});
