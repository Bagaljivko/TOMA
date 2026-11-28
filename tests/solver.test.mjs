// Route solver: capacity, families, everyone served when seats allow, fewer km than the hand-made sample plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve, km } from '../src/solver.js';
import { seedData } from '../src/demo.js';

const recs = seedData();
const by = (t) => recs.filter((r) => r.type === t);
const groups = new Map(by('group').map((g) => [g.id, g]));
export function sampleInput() {
  const places = new Map([...by('place'), ...by('hotel')].map((p) => [p.id, p]));
  const travelers = by('passenger').map((p) => ({ id: p.id, pickupId: p.pickupId, hotelId: groups.get(p.groupId).hotelId, familyId: p.familyId }));
  const legs = by('route').flatMap((r) => r.stops.slice(1).map((s, i) => ({ from: r.stops[i].ref, to: s.ref, via: s.via })));
  return { vehicles: by('vehicle'), travelers, places, legs };
}
const routeKm = (stops, places) => { let d = 0; for (let i = 1; i < stops.length; i++) { const pts = [places.get(stops[i - 1].ref), ...(stops[i].via || []).map(([lat, lng]) => ({ lat, lng })), places.get(stops[i].ref)]; for (let k = 1; k < pts.length; k++) d += km([pts[k - 1].lat, pts[k - 1].lng], [pts[k].lat, pts[k].lng]); } return d * 1.08; };

test('sample plan: everyone gets a seat, no vehicle over capacity, families together', () => {
  const inp = sampleInput(), res = solve(inp);
  assert.deepEqual(res.unserved, [], 'the 2 travelers left without transport in the sample are now served');
  const seats = new Map(inp.vehicles.map((v) => [v.id, v.seats])), load = new Map();
  for (const [, vid] of res.assign) load.set(vid, (load.get(vid) || 0) + 1);
  for (const [vid, n] of load) assert.ok(n <= seats.get(vid), `${vid}: ${n}/${seats.get(vid)}`);
  const famVeh = new Map();
  for (const t of inp.travelers) if (t.familyId) { const v = res.assign.get(t.id); if (famVeh.has(t.familyId)) assert.equal(famVeh.get(t.familyId), v, t.familyId); else famVeh.set(t.familyId, v); }
  for (const r of res.routes) { assert.equal(r.stops.at(-1).kind, 'drop'); assert.ok(/^\d\d:\d\d$/.test(r.start)); }
});

test('sample plan: fewer kilometres than the hand-made routes', () => {
  const inp = sampleInput(), res = solve(inp);
  const before = by('route').reduce((s, r) => s + routeKm(r.stops, inp.places), 0);
  const after = res.routes.reduce((s, r) => s + routeKm(r.stops, inp.places), 0);
  assert.ok(after <= before + 1, `after ${after.toFixed(0)} km vs before ${before.toFixed(0)} km`);
});

test('small cases: merge on the way, capacity split, not enough seats, deterministic', () => {
  const places = new Map([['A', { lat: 45.0, lng: 20.0 }], ['B', { lat: 44.9, lng: 20.0 }], ['C', { lat: 44.5, lng: 21.5 }], ['H', { lat: 44.0, lng: 20.0 }]]);
  const tr = (n, pickupId, fam) => Array.from({ length: n }, (_, i) => ({ id: `${pickupId}${fam || ''}${i}`, pickupId, hotelId: 'H', familyId: fam || null }));
  // A and B lie on the way to H: one bus picks up both
  let r = solve({ vehicles: [{ id: 'bus', seats: 50, order: 0 }, { id: 'van', seats: 8, order: 1 }], travelers: [...tr(20, 'A'), ...tr(20, 'B')], places });
  assert.equal(r.routes.length, 1); assert.deepEqual(r.routes[0].stops.map((s) => s.ref), ['A', 'B', 'H']);
  // too many for one bus → two vehicles, nobody left behind
  r = solve({ vehicles: [{ id: 'b1', seats: 30, order: 0 }, { id: 'b2', seats: 30, order: 1 }], travelers: [...tr(25, 'A'), ...tr(25, 'C')], places });
  assert.equal(r.routes.length, 2); assert.equal(r.unserved.length, 0);
  // not enough seats: the rest is reported, never squeezed in
  r = solve({ vehicles: [{ id: 'v', seats: 8, order: 0 }], travelers: [...tr(6, 'A'), ...tr(5, 'C')], places });
  assert.ok(r.unserved.length >= 3); assert.ok([...r.assign.values()].filter(Boolean).length <= 8);
  // a family is never split, even when that leaves seats empty
  r = solve({ vehicles: [{ id: 'v1', seats: 4, order: 0 }, { id: 'v2', seats: 4, order: 1 }], travelers: [...tr(3, 'A', 'f1'), ...tr(3, 'A', 'f2')], places });
  for (const f of ['f1', 'f2']) assert.equal(new Set([0, 1, 2].map((i) => r.assign.get(`A${f}${i}`))).size, 1, f);
  // same input → same answer
  const inp = sampleInput();
  assert.deepEqual(JSON.stringify(solve(inp).routes), JSON.stringify(solve(inp).routes));
});

test('a pickup place or hotel still waiting for its map pin is left unserved, never routed with empty coordinates (plan 1.3/1.4)', () => {
  const places = new Map([['A', { lat: 45.0, lng: 20.0 }], ['N', { name: 'Zvezdra' }], ['H', { lat: 44.0, lng: 20.0 }], ['H2', { name: 'Vila Javor' }]]);
  const travelers = [{ id: 'a1', pickupId: 'A', hotelId: 'H' }, { id: 'n1', pickupId: 'N', hotelId: 'H' }, { id: 'h1', pickupId: 'A', hotelId: 'H2' }];
  const r = solve({ vehicles: [{ id: 'bus', seats: 50, order: 0 }], travelers, places });
  assert.deepEqual(r.unserved.sort(), ['h1', 'n1'], 'no-location pickup and no-location hotel are unserved');
  assert.ok(Number.isFinite(r.km) && r.routes.every((x) => Number.isFinite(x.km)), 'distances stay real numbers, got ' + r.km);
  assert.ok(r.routes.every((x) => x.stops.every((s) => s.ref !== 'N' && s.ref !== 'H2')), 'no stop at a place without a location');
});
