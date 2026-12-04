// 'Isprobaj TOMA': the three sample trips of the fictional agency (src/demo2.js) — relative dates, valid records, the problems placed on purpose.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoTrips } from '../src/demo2.js';
import { validate } from '../src/schema.js';
import { seedAll, seedData } from '../src/demo.js';

const day = (now, n) => { const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const NOW = new Date(2027, 2, 9, 10, 0); // any day: the dates move with it
const rec = demoTrips(NOW), of = (type) => rec.filter((r) => r.type === type);

test('three trips, departures 5 / 12 / 20 days after today, always relative', () => {
  const plans = of('plan');
  assert.deepEqual(plans.map((p) => p.date), [day(NOW, 5), day(NOW, 12), day(NOW, 20)]);
  assert.deepEqual(plans.map((p) => p.trip), [1, 1, 1]);
  const later = demoTrips(new Date(2028, 0, 31)); assert.equal(later.filter((r) => r.type === 'plan')[0].date, day(new Date(2028, 0, 31), 5));
  assert.ok(of('plan').every((p) => p.returnDate > p.date));
});
test('every record has a unique id and trip records carry their planId; nothing in Cyrillic', () => {
  const ids = rec.map((r) => r.id); assert.equal(new Set(ids).size, ids.length);
  const plans = new Set([...of('plan').map((p) => p.id), 'pln_zlatibor']); // (two more real hotels are added to the Zlatibor weekend)
  for (const r of rec) { if (!['plan', 'contact', 'hotelcat'].includes(r.type)) assert.ok(r.planId ? plans.has(r.planId) : ['note', 'task', 'passenger'].includes(r.type), `${r.type} ${r.id} has no trip`); }
  assert.ok(!/[Ѐ-ӿ]/.test(JSON.stringify(rec)), 'Serbian Latin only');
});
test('records are valid for the schema', () => {
  for (const r of rec) { const bad = validate(r.type, r).filter((e) => e.code !== 'ref'); assert.deepEqual(bad, [], `${r.type} ${r.id}: ${JSON.stringify(bad)}`); }
});
test('the size asked for: ~100 + 25 + 26 travelers, ~40 payments (one refund), 6 contacts, 4 earlier calls labelled as such', () => {
  assert.ok(of('passenger').length >= 140 && of('passenger').length <= 160);
  assert.ok(of('payment').length >= 35 && of('payment').length <= 45 && of('payment').filter((p) => p.kind === 'refund').length === 1);
  assert.equal(of('contact').length, 6); assert.equal(of('note').length, 4);
  assert.ok(of('note').every((n) => /^Raniji razgovor/.test(n.text)), 'a prepared call is an earlier call, never a fake live recording');
  assert.ok(of('task').every((t) => t.source === 'promise' && t.noteId));
});
test('one problem per trip, on purpose', () => {
  // school: 99 seats, 101 people, exactly two children without a seat
  const school = of('passenger').filter((p) => p.groupId === 'grp_lipa'), seats = of('vehicle').filter((v) => v.planId === 'pln_lipa').reduce((a, v) => a + v.seats, 0);
  assert.equal(seats, 99); assert.equal(school.filter((p) => !p.vehicleId).length, 2); assert.ok(school.filter((p) => !p.vehicleId).every((p) => p.age < 16));
  for (const v of of('vehicle').filter((v) => v.planId === 'pln_lipa')) assert.ok(school.filter((p) => p.vehicleId === v.id).length <= v.seats);
  // family package: a family of five in a four-bed apartment
  const rooms = Object.fromEntries(of('room').map((r) => [r.id, r]));
  const byRoom = {}; for (const p of of('passenger').filter((p) => p.groupId === 'grp_jelovac')) (byRoom[p.roomId] ||= []).push(p);
  assert.ok(Object.entries(byRoom).some(([id, list]) => list.length === 5 && rooms[id].beds === 4), 'five people in four beds');
  // …and the second installment is overdue (due before today, paid by few)
  const g = of('group').find((x) => x.id === 'grp_jelovac'); assert.ok(g.rates[1].date < day(NOW, 0) && g.rates[1].date >= day(NOW, -10));
  const paid2 = of('payment').filter((p) => p.groupId === 'grp_jelovac' && p.note === 'druga rata'); assert.ok(paid2.length >= 1 && paid2.length < 7);
  // seniors: an 80-year-old on the third floor, the rule on
  const old = of('passenger').find((p) => p.groupId === 'grp_soko' && p.age >= 80); assert.equal(rooms[old.roomId].floor, 3);
  assert.ok(of('rule').find((r) => r.planId === 'pln_soko' && r.key === 'seniorsLowFloor').enabled);
});
test('the app starts with the Zlatibor sample AND the three trips; unit fixtures keep the Zlatibor sample alone', () => {
  assert.ok(seedAll().length > seedData().length);
  assert.equal(seedAll().filter((r) => r.type === 'plan').length, 4);
  assert.equal(seedData().filter((r) => r.type === 'plan').length, 1);
});

test('QA: real hotels carry names only — no contact, note or task joins a real hotel name with a phone number or a price', () => {
  const hotels = rec.filter((r) => r.type === 'hotel').map((h) => h.name);
  const bad = [];
  for (const r of rec.filter((x) => ['contact', 'note', 'task'].includes(x.type))) {
    const text = [r.org, r.text, r.title].filter(Boolean).join(' ');
    if (hotels.some((h) => text.includes(h.replace(/^Hotel /, ''))) && (r.phone || /€|RSD|din/i.test(text))) bad.push(r.id);
  }
  assert.deepEqual(bad, []);
});
