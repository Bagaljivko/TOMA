import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData, sampleExtraction } from '../src/demo.js';

const recs = seedData();
const by = (type) => recs.filter((r) => r.type === type);
const ids = new Set(recs.map((r) => r.id));

test('sample plan size', () => {
  assert.equal(by('vehicle').length, 6);
  assert.equal(by('passenger').length, 120);
  assert.equal(by('hotel').length, 2);
  assert.ok(by('group').length >= 4);
});
test('ids are unique and references resolve', () => {
  assert.equal(ids.size, recs.length);
  for (const p of by('passenger')) {
    for (const k of ['groupId', 'pickupId']) assert.ok(ids.has(p[k]), `${p.id}.${k}`);
    for (const k of ['roomId', 'vehicleId']) if (p[k]) assert.ok(ids.has(p[k]), `${p.id}.${k}`);
    for (const w of p.wantsWith) assert.ok(ids.has(w), `${p.id}.wantsWith`);
  }
  for (const r of by('route')) { assert.ok(ids.has(r.vehicleId)); for (const s of r.stops) assert.ok(ids.has(s.ref), `${r.id} → ${s.ref}`); }
  for (const r of by('room')) { assert.ok(ids.has(r.hotelId)); assert.ok(ids.has(r.typeId)); }
});
test('deterministic', () => { assert.deepEqual(seedData(), seedData()); });
test('seat capacity: only the van overflows into unserved', () => {
  const unserved = by('passenger').filter((p) => !p.vehicleId);
  assert.equal(unserved.length, 2);
  for (const v of by('vehicle')) assert.ok(by('passenger').filter((p) => p.vehicleId === v.id).length <= v.seats, v.id);
});
test('wantsWith is symmetric', () => {
  const m = new Map(by('passenger').map((p) => [p.id, p]));
  for (const p of m.values()) for (const q of p.wantsWith) assert.ok(m.get(q).wantsWith.includes(p.id));
});
test('sample extraction rows match columns', () => {
  for (const k of ['fleet', 'passengers', 'rooming']) { const s = sampleExtraction(k); for (const r of s.rows) assert.equal(r.length, s.columns.length, k); }
});
