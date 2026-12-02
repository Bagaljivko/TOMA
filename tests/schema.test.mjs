// Record types: every sample record is valid; the validator catches what forms and imports must refuse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from '../src/demo.js';
import { SCHEMA, validate, driverOf } from '../src/schema.js';

const recs = seedData(new Date(2026, 11, 1));
const byId = new Map(recs.map((r) => [r.id, r]));
const lookup = (id) => byId.get(id);

test('every sample record of a described type is valid', () => {
  const bad = [];
  for (const r of recs) if (SCHEMA[r.type]) { const e = validate(r.type, r, lookup); if (e.length) bad.push(`${r.id}: ${e.map((x) => `${x.field}/${x.code}`).join(', ')}`); }
  assert.deepEqual(bad, []);
});

test('profiles exist for travelers, staff (guides + drivers), hotels and vehicles', () => {
  const n = (t, f = () => true) => recs.filter((r) => r.type === t && f(r)).length;
  assert.equal(n('passenger'), 120);
  assert.ok(n('staff', (s) => s.role === 'guide') >= 4);
  assert.equal(n('staff', (s) => s.role === 'driver'), n('vehicle'), 'one driver profile per vehicle');
  for (const v of recs.filter((r) => r.type === 'vehicle')) assert.equal(driverOf(v, lookup)?.role, 'driver', v.id);
});

test('validator catches missing, malformed, out-of-range and dangling values', () => {
  const p = { ...recs.find((r) => r.type === 'passenger') };
  const codes = (rec, type = 'passenger') => validate(type, rec, lookup).map((e) => `${e.field}/${e.code}`);
  assert.deepEqual(codes({ ...p, firstName: '' }), ['firstName/required']);
  assert.deepEqual(codes({ ...p, age: 140 }), ['age/range']);
  assert.deepEqual(codes({ ...p, age: 7.5 }), ['age/int']);
  assert.deepEqual(codes({ ...p, gender: 'x' }), ['gender/oneOf']);
  assert.deepEqual(codes({ ...p, phone: 'call me' }), ['phone/phone']);
  assert.deepEqual(codes({ ...p, groupId: 'grp_nope' }), ['groupId/ref']);
  assert.deepEqual(codes({ ...p, roomId: 'veh_1' }), ['roomId/ref'], 'a reference must point to the right type');
  const v = recs.find((r) => r.type === 'vehicle');
  assert.deepEqual(codes({ ...v, plate: 'BG 9O34-PT' }, 'vehicle'), ['plate/plate'], 'OCR mix-up O/0 is caught');
  assert.deepEqual(codes({ ...v, seats: 0, features: ['wc', 'jacuzzi'] }, 'vehicle'), ['seats/range', 'features/oneOf']);
  const h = recs.find((r) => r.type === 'hotel');
  assert.deepEqual(codes({ ...h, checkIn: '25:00', email: 'nope' }, 'hotel'), ['checkIn/time', 'email/email']);
});

test('driverOf falls back to the old free-text driver of early data', () => {
  assert.deepEqual(driverOf({ driver: 'Pera Perić', driverPhone: '+381 60 1' }, lookup), { name: 'Pera Perić', phone: '+381 60 1', role: 'driver' });
  assert.equal(driverOf({}, lookup), null);
});

test('places and the trip have their own rules; a hotel or place may wait for its map pin (plan 1.1, 1.3, 1.4)', () => {
  const codes = (rec, type) => validate(type, rec, () => null).map((e) => `${e.field}/${e.code}`);
  assert.deepEqual(codes({ name: 'Slavija', city: 'Beograd' }, 'place'), [], 'a place without a location is allowed (pinned later)');
  assert.deepEqual(codes({ city: 'Beograd', lat: 99 }, 'place'), ['name/required', 'lat/range']);
  assert.deepEqual(codes({ name: 'Vila Javor', stars: 3 }, 'hotel'), [], 'a new hotel needs no address or coordinates yet');
  assert.deepEqual(codes({ name: 'Tara', date: '2027-06-10', returnDate: '2027-06-12', arriveBy: '11:00', agencyPhone: '+381 11 123 4567' }, 'plan'), []);
  assert.deepEqual(codes({ name: '', date: '10.6.2027', arriveBy: '25:00', agencyPhone: 'abc' }, 'plan'), ['name/required', 'date/date', 'arriveBy/time', 'agencyPhone/phone']);
  assert.deepEqual(codes({ name: 'Tara', date: '2027-06-12', returnDate: '2027-06-10' }, 'plan'), ['returnDate/order'], 'return before departure is caught');
});

test('traveler emergency fields (6.1): date of birth (never in the future), document number, guardian + phone, health — all optional', () => {
  const p = recs.find((r) => r.type === 'passenger');
  const v = (x) => validate('passenger', { ...p, ...x }, lookup).map((e) => `${e.field}:${e.code}`);
  for (const f of ['birthDate', 'docNo', 'guardianName', 'guardianPhone', 'health']) assert.ok(SCHEMA.passenger[f], 'field ' + f);
  assert.deepEqual(v({ birthDate: '2012-03-12', docNo: 'đ. knj. 004512', guardianName: 'Jelena Popović', guardianPhone: '+381 64 555 1234', health: 'alergija na orašaste plodove · nosi EpiPen' }), []);
  assert.deepEqual(v({}), [], 'all optional');
  assert.deepEqual(v({ birthDate: '2999-01-01' }), ['birthDate:future']);
  assert.deepEqual(v({ birthDate: '12.03.2012' }), ['birthDate:date']);
  assert.deepEqual(v({ guardianPhone: 'zovi mamu' }), ['guardianPhone:phone']);
  assert.deepEqual(v({ health: 'x'.repeat(301) }), ['health:tooLong']);
});
