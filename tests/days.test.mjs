// Return trip and multi-day plans (plan 6.4): the days of a trip, the way home made from the outbound routes, a day
// trip's times, and the small parsers the sheets use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from '../src/demo.js';
import { COPY_TYPES, remapIds } from '../src/plancopy.js';
import { tripDays, reverseRoutes, outSig, defaultReturnStart, parseStay, parseClock, fmtStay, tripInfo, pickVehicles, returnInfo, returnFor, backOrderOk, shiftTrips, MAX_DAYS } from '../src/days.js';
import { hhmm } from '../src/model.js';
import { hhmm as solverClock } from '../src/solver.js';

const mk = (recs) => ({ get: (id) => recs.find((r) => r.id === id && !r.deleted) || null, all: (type, f) => recs.filter((r) => r.type === type && !r.deleted && (!f || f(r))).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) });
const seed = () => { const recs = seedData(new Date(2026, 11, 1)); return { recs, db: mk(recs), plan: recs.find((r) => r.type === 'plan') }; };

test('days: departure, the days in between, return — a day trip turns its day into "trip"; no return date = one day; same-day return = two entries', () => {
  const { recs, db, plan } = seed();
  assert.deepEqual(tripDays(db).map((d) => [d.i, d.date, d.kind]), [[0, '2026-12-11', 'out'], [1, '2026-12-12', 'free'], [2, '2026-12-13', 'back']]);
  recs.push({ id: 'leg_t', type: 'leg', kind: 'trip', date: '2026-12-12', name: 'Sirogojno', places: [] });
  const d = tripDays(db);
  assert.equal(d[1].kind, 'trip'); assert.equal(d[1].trip.id, 'leg_t');
  recs.push({ id: 'leg_x', type: 'leg', kind: 'trip', date: '2026-12-20', name: 'outside the trip' });
  assert.equal(tripDays(db).length, 3, 'a day trip dated outside the trip is not a day');
  plan.returnDate = '';
  assert.deepEqual(tripDays(db).map((x) => x.kind), ['out']);
  plan.returnDate = plan.date;
  assert.deepEqual(tripDays(db).map((x) => [x.date, x.kind]), [[plan.date, 'out'], [plan.date, 'back']]);
  plan.returnDate = '2030-01-01';
  assert.equal(tripDays(db).length, MAX_DAYS + 2, 'a slip in the year does not draw a thousand days');
  plan.returnDate = '2026-12-01';
  assert.deepEqual(tripDays(db).map((x) => x.kind), ['out'], 'return before departure is ignored');
  plan.date = '';
  assert.deepEqual(tripDays(db), []);
});

test('the way home: same vehicles, stops reversed, hotel first as boarding, pickups become drop-offs, road points turned around', () => {
  const { recs, db } = seed();
  const routes = recs.filter((r) => r.type === 'route');
  const legs = reverseRoutes(routes, '10:30', outSig(db));
  assert.equal(legs.length, routes.length);
  for (const [i, l] of legs.entries()) {
    const r = routes[i];
    assert.equal(l.kind, 'back'); assert.equal(l.vehicleId, r.vehicleId); assert.equal(l.paxOf, r.vehicleId); assert.equal(l.start, '10:30');
    assert.deepEqual(l.stops.map((s) => s.ref), r.stops.map((s) => s.ref).reverse());
    assert.equal(l.stops[0].kind, 'pickup', 'the hotel is where everyone boards');
    assert.equal(db.get(l.stops[0].ref).type, 'hotel');
    assert.equal(l.stops.at(-1).kind, 'drop');
    assert.equal(l.stops.filter((s) => s.kind === 'rest').length, r.stops.filter((s) => s.kind === 'rest').length);
    assert.equal(l.stops.filter((s) => s.kind === 'drop').length, r.stops.filter((s) => s.kind === 'pickup').length);
  }
  const withVia = routes.find((r) => r.stops.some((s) => s.via?.length));
  if (withVia) {
    const k = withVia.stops.findIndex((s) => s.via?.length), l = legs[routes.indexOf(withVia)];
    assert.deepEqual(l.stops[withVia.stops.length - k].via, [...withVia.stops[k].via].reverse(), 'the same road, the other way');
  }
  assert.equal(reverseRoutes([{ vehicleId: 'v', stops: [{ ref: 'a', kind: 'pickup' }] }], '10:00').length, 0, 'a route with one stop has no way home');
  assert.equal(reverseRoutes(routes, 'soon')[0].start, '10:00', 'a bad time falls back to 10:00');
});

test('the outbound fingerprint changes when stops or vehicles change — and only then', () => {
  const { recs, db } = seed();
  const a = outSig(db), r = recs.find((x) => x.type === 'route');
  r.start = '04:00';
  assert.equal(outSig(db), a, 'a new start time on the way out does not make the return out of date');
  r.stops = [...r.stops].reverse();
  assert.notEqual(outSig(db), a);
});

test('first guess for leaving the hotel: the earliest check-out among hotels in use', () => {
  const { recs, db } = seed();
  assert.equal(defaultReturnStart(db), '10:00'); // Borova Kosa 10:00, Planinski Vrh 11:00
  for (const h of recs.filter((x) => x.type === 'hotel')) h.checkOut = '';
  assert.equal(defaultReturnStart(db), '10:00');
});

test('stay on site: what people type → minutes, and back to text', () => {
  assert.deepEqual(['2 h', '2h', '2h 30', '1:30', '90 min', '45', '1.5 h', '1,5h', '', '3 sata'].map(parseStay), [120, 120, 150, 90, 90, 45, 90, 90, 0, 180]);
  assert.deepEqual(['soon', '-5', 'h'].map(parseStay), [null, null, null]);
  assert.equal(parseStay('99 h'), 24 * 60, 'capped at a day');
  assert.deepEqual([120, 150, 45, 0].map(fmtStay), ['2 h', '2 h 30 min', '45 min', '0 min']);
});

test('day trip: hotel → places → hotel with arrival times; a place without a location is listed but not driven to; seats against people', () => {
  const { recs, db } = seed();
  const h = recs.find((x) => x.id === 'htl_kosa'), groups = recs.filter((g) => g.type === 'group' && g.hotelId === h.id), vehicles = recs.filter((v) => v.type === 'vehicle');
  const leg = { kind: 'trip', date: '2026-12-12', start: '09:30', hotelId: h.id, name: 'Sirogojno i Stopića pećina',
    places: [{ name: 'Staro selo, Sirogojno', lat: 43.6858, lng: 19.8872, stay: 120 }, { name: 'Negde bez lokacije', stay: 30 }, { name: 'Stopića pećina', lat: 43.7029, lng: 19.8542, stay: 60 }],
    groupIds: groups.map((g) => g.id), vehicleIds: [vehicles[0].id] };
  const ti = tripInfo(leg, db);
  assert.equal(ti.start, 9 * 60 + 30);
  assert.equal(ti.stops.length, 3); assert.equal(ti.missing, 1); assert.equal(ti.stops[1].arrive, null);
  assert.ok(ti.stops[0].arrive > ti.start && ti.stops[0].arrive < ti.start + 90, 'first place within an hour and a half: ' + ti.stops[0].arrive);
  assert.ok(ti.stops[2].arrive >= ti.stops[0].arrive + 120 + 30, 'stays (also the unlocated place\'s) push the next arrival');
  assert.ok(ti.back > ti.stops[2].arrive + 60, 'back at the hotel after the last stay');
  assert.ok(Math.abs(ti.back - ti.start - ti.driveMin - 210) < 0.01, 'the day = driving + stays');
  assert.equal(ti.path.length, 4, 'hotel, two located places, hotel');
  assert.ok(ti.km > 20 && ti.km < 120);
  const pax = recs.filter((p) => p.type === 'passenger' && groups.some((g) => g.id === p.groupId)).length;
  assert.equal(ti.pax, pax); assert.equal(ti.seats, vehicles[0].seats); assert.equal(ti.short, Math.max(0, pax - vehicles[0].seats));
  // no hotel location → still a list, no driving
  const lost = tripInfo({ ...leg, hotelId: 'nope' }, db);
  assert.equal(lost.hotel, null); assert.ok(lost.stops.length === 3 && lost.back >= lost.start + 210);
});

test('vehicles for a day trip: the fewest (largest first) that seat everyone', () => {
  const vs = [{ id: 'a', seats: 19 }, { id: 'b', seats: 50 }, { id: 'c', seats: 29 }];
  assert.deepEqual(pickVehicles(vs, 54), ['b', 'c']); assert.deepEqual(pickVehicles(vs, 50), ['b']); assert.deepEqual(pickVehicles(vs, 0), []);
  assert.deepEqual(pickVehicles(vs, 500), ['b', 'c', 'a'], 'not enough seats → all of them');
});

test('return time for parents and the guide: from the return once it is made (per group: earliest drop-off, places in order), else what the trip details say', () => {
  const { recs, db, plan } = seed();
  plan.returnTime = '18:00'; plan.returnPlace = 'Sava Centar';
  const g = recs.find((x) => x.type === 'group');
  assert.deepEqual(returnFor(g.id, db, () => ({ stops: [] })), { time: '18:00', place: 'Sava Centar', made: false });
  recs.push({ id: 'leg_b', type: 'leg', kind: 'back', vehicleId: recs.find((v) => v.type === 'vehicle').id, stops: [] });
  const [p1, p2] = recs.filter((p) => p.type === 'passenger' && p.groupId === g.id);
  const fake = () => ({ start: 600, end: 900, stops: [{ arrive: 860, place: { name: 'Železnička stanica', city: 'Novi Sad' }, drop: [p2] }, { arrive: 845, place: { name: 'OŠ „Vuk Karadžić“', city: 'Novi Sad' }, drop: [p1] }, { arrive: 900, place: { name: 'Drugde', city: 'Niš' }, drop: [{ id: 'someone-else' }] }] });
  assert.deepEqual(returnFor(g.id, db, fake), { time: '14:05', place: 'OŠ „Vuk Karadžić“, Novi Sad · Železnička stanica, Novi Sad', made: true });
  const ri = returnInfo(db, fake);
  assert.equal(ri.made, true); assert.equal(ri.end, 900); assert.equal(ri.lastPlace.city, 'Niš'); assert.equal(ri.stale, false);
  assert.ok(ri.left.length > 0, 'travelers of vehicles without a way home are listed');
  recs.find((r) => r.id === 'leg_b').src = 'old';
  assert.equal(returnInfo(db, fake).stale, true, 'the outbound changed after the return was made');
  assert.equal(returnInfo(mk(recs.filter((r) => r.type !== 'leg')), fake).made, false);
});

test('a planner copy carries the return and the day trips, with their references moved to the new ids', () => {
  assert.ok(COPY_TYPES.includes('leg'));
  const recs = [{ id: 'veh_a', type: 'vehicle' }, { id: 'htl_a', type: 'hotel' }, { id: 'plc_a', type: 'place' }, { id: 'grp_a', type: 'group' },
    { id: 'leg_b', type: 'leg', kind: 'back', vehicleId: 'veh_a', paxOf: 'veh_a', stops: [{ ref: 'htl_a', kind: 'pickup' }, { ref: 'plc_a', kind: 'drop' }] },
    { id: 'leg_t', type: 'leg', kind: 'trip', hotelId: 'htl_a', groupIds: ['grp_a'], vehicleIds: ['veh_a'], places: [{ name: 'Sirogojno', lat: 43.68, lng: 19.88, stay: 120 }] }];
  const out = remapIds(recs), id = (old) => out[recs.findIndex((r) => r.id === old)].id;
  const b = out[4], tr = out[5];
  assert.notEqual(id('veh_a'), 'veh_a');
  assert.equal(b.vehicleId, id('veh_a')); assert.equal(b.paxOf, id('veh_a')); assert.deepEqual(b.stops.map((s) => s.ref), [id('htl_a'), id('plc_a')]);
  assert.equal(tr.hotelId, id('htl_a')); assert.deepEqual(tr.groupIds, [id('grp_a')]); assert.deepEqual(tr.vehicleIds, [id('veh_a')]);
  assert.deepEqual(tr.places, recs[5].places, 'places are data, not references');
});

// ---- found by the QA read of 6.4 (2026-11-29) ----
test('QA: a time is rounded before it is split — 899.6 minutes is 15:00, never 14:60 (which the parents\' page then drops)', () => {
  assert.equal(hhmm(899.6), '15:00'); assert.equal(hhmm(59.5), '01:00'); assert.equal(hhmm(600), '10:00'); assert.equal(hhmm(null), '—');
  assert.equal(solverClock(329.7), '05:30'); assert.equal(solverClock(359.6), '06:00');
  const { recs, db } = seed();
  const g = recs.find((x) => x.type === 'group'), p = recs.find((x) => x.type === 'passenger' && x.groupId === g.id);
  recs.push({ id: 'leg_b', type: 'leg', kind: 'back', vehicleId: recs.find((v) => v.type === 'vehicle').id, stops: [] });
  const home = returnFor(g.id, db, () => ({ stops: [{ arrive: 899.6, place: { name: 'Stanica', city: 'Novi Sad' }, drop: [p] }] }));
  assert.equal(home.time, '15:00'); assert.match(home.time, /^([01]\d|2[0-3]):[0-5]\d$/);
});

test('QA: a planner copy does not make the return look out of date — the fingerprint does not depend on record ids', () => {
  const { recs, db } = seed();
  const sig = outSig(db);
  const copy = remapIds(recs.filter((r) => COPY_TYPES.includes(r.type)));
  assert.notEqual(copy.find((r) => r.type === 'route').vehicleId, recs.find((r) => r.type === 'route').vehicleId, 'the copy has new ids');
  assert.equal(outSig(mk(copy)), sig);
});

test('QA: once the return is made, a group nobody drives home gets no return time — not one typed earlier and no longer on screen', () => {
  const { recs, db, plan } = seed();
  plan.returnTime = '18:00'; plan.returnPlace = 'Sava Centar';
  recs.push({ id: 'leg_b', type: 'leg', kind: 'back', vehicleId: recs.find((v) => v.type === 'vehicle').id, stops: [] });
  assert.deepEqual(returnFor(recs.find((x) => x.type === 'group').id, db, () => ({ stops: [] })), { time: '', place: '', made: true });
});

test('QA: clock times as typed on a phone keypad', () => {
  assert.deepEqual(['10:00', '9:30', '930', '0930', '9.30', '9,30', '10', '7', ' 23:59 '].map(parseClock), ['10:00', '09:30', '09:30', '09:30', '09:30', '09:30', '10:00', '07:00', '23:59']);
  assert.deepEqual(['24:00', '9:60', 'deset', '', '12345', '-1'].map(parseClock), ['', '', '', '', '', '']);
});

test('QA: on the way home the hotel stays first and the last stop is a drop-off — a rest stop can never end the route', () => {
  const P = { kind: 'pickup' }, R = { kind: 'rest' }, D = { kind: 'drop' };
  assert.equal(backOrderOk([P, R, D, D]), true); assert.equal(backOrderOk([P, D, R, D]), true); assert.equal(backOrderOk([P, P, D]), true);
  assert.equal(backOrderOk([P, D, D, R]), false, 'rest stop last: the people still on board would never get off');
  assert.equal(backOrderOk([D, P, D]), false); assert.equal(backOrderOk([P, D, P, D]), false); assert.equal(backOrderOk([P]), false);
});

test('QA: day trips move with the trip dates; one left outside the trip is handed back to be removed', () => {
  const trips = [{ id: 'a', date: '2026-12-12' }, { id: 'b', date: '2026-12-13' }];
  assert.deepEqual(shiftTrips(trips, '2026-12-11', '2026-12-18', '2026-12-21'), { moved: [['a', { date: '2026-12-19' }], ['b', { date: '2026-12-20' }]], dropped: [] });
  assert.deepEqual(shiftTrips(trips, '2026-12-11', '2026-12-11', '2026-12-13'), { moved: [], dropped: ['b'] }, 'a shorter trip: the day trip on what is now the return day goes');
  assert.deepEqual(shiftTrips(trips, '2026-12-11', '2026-12-11', '2026-12-14'), { moved: [], dropped: [] });
  assert.deepEqual(shiftTrips(trips, '2026-12-11', '2026-12-11', ''), { moved: [], dropped: ['a', 'b'] }, 'no return date: no days in between');
});
