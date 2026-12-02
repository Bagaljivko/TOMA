// Route solver: capacity, families, everyone served when seats allow, fewer km than the hand-made sample plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solve, km, routeTime, startTime } from '../src/solver.js';
import { validate } from '../src/schema.js';
import { seedData } from '../src/demo.js';

const recs = seedData(new Date(2026, 11, 1));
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

// ---- locks (plan 6.6) ----
test('earliest start: no vehicle leaves before it — a route that then arrives after the wanted time is marked late', () => {
  const inp = sampleInput();
  const base = solve(inp), min = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
  assert.ok(base.routes.every((r) => min(r.start) >= 300), 'default: never before 05:00');
  assert.ok(base.routes.some((r) => min(r.start) < 420), 'sample: someone starts before 07:00');
  const late = solve({ ...inp, options: { earliest: '07:00' } });
  assert.ok(late.routes.every((r) => min(r.start) >= 420), 'nobody before 07:00: ' + late.routes.map((r) => r.start));
  assert.ok(late.routes.some((r) => r.late) && late.routes.filter((r) => r.late).every((r) => min(r.start) === 420), 'the ones held back are marked late');
  assert.ok(base.routes.every((r) => !r.late), 'without the limit everyone arrives in time');
  assert.equal(solve({ ...inp, options: { earliest: 'rano' } }).routes.map((r) => r.start).join(), base.routes.map((r) => r.start).join(), 'a bad value falls back to 05:00');
});

test('kept stop order: the vehicle gets the route with its old stops, in the planner\'s order; a new stop goes where it costs least; everyone still has a seat', () => {
  const places = new Map([['A', { lat: 45.25, lng: 19.85 }], ['B', { lat: 45.0, lng: 20.0 }], ['C', { lat: 44.8, lng: 20.45 }], ['D', { lat: 44.5, lng: 20.3 }], ['H', { lat: 43.72, lng: 19.7 }]]);
  const tr = (n, pickup, tag) => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, pickupId: pickup, hotelId: 'H' }));
  const vehicles = [{ id: 'bus', seats: 50, order: 0 }, { id: 'van', seats: 8, order: 1 }];
  const travelers = [...tr(10, 'A', 'a'), ...tr(10, 'B', 'b'), ...tr(10, 'C', 'c')];
  const free = solve({ vehicles, travelers, places });
  const pick = (r) => r.stops.filter((s) => s.kind === 'pickup').map((s) => s.ref).join('');
  assert.equal(pick(free.routes[0]), 'ABC', 'left alone, the solver goes north to south');
  const kept = solve({ vehicles, travelers, places, options: { keepOrder: [{ vehicleId: 'bus', order: ['C', 'A', 'B', 'H'] }] } });
  const bus = kept.routes.find((r) => r.vehicleId === 'bus');
  assert.equal(pick(bus), 'CAB', 'the planner\'s order is kept');
  assert.equal(bus.locked, 'order'); assert.equal(bus.stops.at(-1).ref, 'H'); assert.equal(kept.unserved.length, 0);
  // a new pickup place appears: old stops keep their order, the new one is slotted in
  const more = solve({ vehicles, travelers: [...travelers, ...tr(5, 'D', 'd')], places, options: { keepOrder: [{ vehicleId: 'bus', order: ['C', 'A', 'B', 'H'] }] } });
  const p2 = pick(more.routes.find((r) => r.vehicleId === 'bus'));
  assert.equal(p2.replace('D', ''), 'CAB', 'old stops in the same order: ' + p2); assert.ok(p2.includes('D')); assert.equal(more.unserved.length, 0);
  // the preference never costs anyone a seat: the van cannot take the big route, so it is not forced on it
  const tight = solve({ vehicles, travelers, places, options: { keepOrder: [{ vehicleId: 'van', order: ['A', 'B', 'C', 'H'] }] } });
  assert.equal(tight.unserved.length, 0); assert.equal(tight.routes.find((r) => r.load === 30).vehicleId, 'bus');
  // a vehicle that is not in the fleet, or an empty order, changes nothing
  assert.equal(pick(solve({ vehicles, travelers, places, options: { keepOrder: [{ vehicleId: 'ghost', order: ['C', 'A'] }, { vehicleId: 'bus', order: [] }] } }).routes[0]), 'ABC');
});

// ---- found by the QA read of 6.6 (2026-11-29) ----
test('QA: a kept order also keeps the planner\'s rest stop, after the same stop; without that stop the solver places the break itself', () => {
  const places = new Map([['A', { lat: 45.25, lng: 19.85 }], ['B', { lat: 44.8, lng: 20.45 }], ['R', { lat: 44.2, lng: 20.25, kind: 'rest' }], ['R2', { lat: 44.0, lng: 20.1, kind: 'rest' }], ['H', { lat: 43.72, lng: 19.7 }]]);
  const tr = (n, pickup, tag) => Array.from({ length: n }, (_, i) => ({ id: `${tag}${i}`, pickupId: pickup, hotelId: 'H' }));
  const vehicles = [{ id: 'bus', seats: 50, order: 0 }], travelers = [...tr(10, 'A', 'a'), ...tr(10, 'B', 'b')];
  const seq = (r) => r.routes[0].stops.map((s) => s.ref).join('');
  const auto = seq(solve({ vehicles, travelers, places }));
  assert.match(auto, /^AB(R|R2)H$/, 'left alone the break goes between the last pickup and the hotel: ' + auto);
  // the planner put the break early, between the two towns
  const kept = solve({ vehicles, travelers, places, options: { keepOrder: [{ vehicleId: 'bus', order: ['A', 'B', 'H'], rests: [{ ref: 'R2', after: 'A' }] }] } });
  assert.equal(seq(kept), 'AR2BH', 'the break stays where the planner put it');
  assert.equal(kept.routes[0].stops.filter((s) => s.kind === 'rest').length, 1, 'and no second one is added');
  // the stop it followed is gone → the solver decides again
  const gone = solve({ vehicles, travelers: tr(10, 'B', 'b'), places, options: { keepOrder: [{ vehicleId: 'bus', order: ['A', 'B', 'H'], rests: [{ ref: 'R2', after: 'A' }] }] } });
  assert.match(seq(gone), /^B(R|R2)?H$/);
});

test('QA: one formula for a route\'s time — the helper gives what the solver reports; the start is on a 5-minute mark, never before the earliest', () => {
  const inp = sampleInput(), res = solve(inp), r = res.routes[0];
  const at = (id) => [inp.places.get(id).lat, inp.places.get(id).lng], board = (ref) => inp.travelers.filter((t) => res.assign.get(t.id) === r.vehicleId && t.pickupId === ref).length;
  const t = routeTime(r.stops, at, board);
  assert.ok(Math.abs(t.minutes - r.minutes) < 1e-6 && Math.abs(t.km - r.km) < 1e-6, `${t.minutes} vs ${r.minutes}`);
  assert.deepEqual(startTime(248, '11:00', '05:00'), { start: '06:50', late: false });
  assert.deepEqual(startTime(248, '11:00', '07:30'), { start: '07:30', late: true });
  assert.deepEqual(startTime(400, '11:00'), { start: '05:00', late: true }, 'default earliest is 05:00');
});

test('QA: the earliest start must be before the arrival time', () => {
  const plan = { name: 'T', date: '2026-12-11', arriveBy: '11:00' };
  assert.deepEqual(validate('plan', { ...plan, startFrom: '12:00' }).map((e) => `${e.field}:${e.code}`), ['startFrom:startOrder']);
  assert.deepEqual(validate('plan', { ...plan, startFrom: '11:00' }).map((e) => e.code), ['startOrder']);
  assert.deepEqual(validate('plan', { ...plan, startFrom: '05:00' }), []); assert.deepEqual(validate('plan', plan), []);
});
