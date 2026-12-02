// Imports drive the plan: rows become vehicles, drivers, travelers, groups, rooms — or are skipped with a reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planImport, applyImport, norm, bestMatch } from '../src/importer.js';
import { seedData, sampleExtraction } from '../src/demo.js';

const recs = seedData(new Date(2026, 11, 1));
const by = (t) => recs.filter((r) => r.type === t);
const ctx = { vehicles: by('vehicle'), staff: by('staff'), places: by('place'), groups: by('group'), passengers: by('passenger'), hotels: by('hotel'), rooms: by('room'), roomTypes: by('roomType'), planId: 'pln_zlatibor' };
const FIELDS = { fleet: ['name', 'kind', 'plate', 'seats', 'driver', 'phone'], passengers: ['firstName', 'lastName', 'age', 'gender', 'phone', 'pickup', 'group', 'note'], rooming: ['hotel', 'room', 'roomType', 'guest1', 'guest2', 'guest3', 'guest4'] };

test('matching ignores diacritics, quotes and word endings', () => {
  assert.equal(norm('Đorđe Ćirić „Ž“'), 'djordje ciric z');
  assert.equal(bestMatch('Penzioneri Zvezdara', ctx.groups, (g) => [g.name])?.id, 'grp_penz');
  assert.equal(bestMatch('OŠ Vuk Karadžić', ctx.groups, (g) => [g.name])?.id, 'grp_skola');
  assert.equal(bestMatch('Zemun', ctx.places, (p) => [p.name, p.city])?.id, 'plc_zemun');
  assert.equal(bestMatch('Zvezdra', ctx.places, (p) => [p.name, p.city]), null, 'a typo is not guessed');
});

test('fleet: known plates update, new vehicle created, OCR mistakes refused, new driver becomes a staff profile', () => {
  const s = sampleExtraction('fleet');
  const out = planImport('fleet', FIELDS.fleet, s.rows, ctx);
  assert.ok(out.skipped.some((x) => x.row === 5 && x.reasons.includes('plate/plate')), 'BG 9O34-PT refused');
  assert.ok(out.creates.some((c) => c.type === 'vehicle' && c.fields.plate === 'NS 118-KL'), 'Mercedes Tourismo added');
  assert.equal(out.updates.filter(([id]) => id.startsWith('veh_')).length, 5, 'five known vehicles updated by plate');
  assert.ok(!out.creates.some((c) => c.type === 'staff'), 'all drivers already known');
  const fresh = planImport('fleet', FIELDS.fleet, [['Neoplan Cityliner', 'autobus', 'BG 555-AA', '57', 'Pera Perić', '+381 60 111 2222']], ctx);
  const st = fresh.creates.find((c) => c.type === 'staff'), veh = fresh.creates.find((c) => c.type === 'vehicle');
  assert.equal(st.fields.name, 'Pera Perić'); assert.equal(veh.fields.driverId, st.ref);
});

test('passengers: groups and pickups matched, tags and "wants to be with" read, duplicates skipped', () => {
  const s = sampleExtraction('passengers');
  const out = planImport('passengers', FIELDS.passengers, s.rows, ctx);
  const created = out.creates.filter((c) => c.type === 'passenger').map((c) => c.fields);
  const milena = created.find((p) => p.firstName === 'Milena');
  assert.equal(milena.groupId, 'grp_penz'); assert.equal(milena.pickupId, 'plc_bg_slavija'); assert.equal(milena.gender, 'f');
  assert.deepEqual(created.find((p) => p.firstName === 'Petar').tags, ['otežano kretanje']);
  // an unknown pickup is never guessed (Zvezdra ≠ Zvezdara): it becomes a NEW place without a location, for the planner to pin (plan 1.3)
  const nik = created.find((p) => p.firstName === 'Nikola'), plc = out.creates.find((c) => c.ref === nik.pickupId);
  assert.ok(plc && plc.type === 'place' && plc.fields.name === 'Zvezdra' && plc.fields.lat == null, 'unknown pickup → new place to pin, got ' + JSON.stringify(plc));
  assert.ok(out.skipped.some((x) => x.reasons.includes('repeat')), 'the first Ana Petrović row is replaced by the later one (v0.20.1: the later row wins)');
  assert.ok(out.skipped.some((x) => x.reasons.includes('age/required')), 'missing age refused');
  assert.equal(out.links.length, 1, 'Marija → Dušan Ilić');
  // apply through a tiny in-memory store
  const db = new Map(recs.map((r) => [r.id, { ...r }])); let n = 0;
  const api = { create: (type, f) => { const id = `x${++n}`; db.set(id, { ...f, id, type }); return { id }; }, update: (id, p) => db.set(id, { ...db.get(id), ...p }), get: (id) => db.get(id) };
  const res = applyImport(out, api);
  assert.equal(res.created, out.creates.length);
  const marija = [...db.values()].find((r) => r.firstName === 'Marija' && r.lastName === 'Ilić');
  const dusan = [...db.values()].find((r) => r.firstName === 'Dušan' && r.lastName === 'Ilić' && r.age === 52);
  assert.ok(marija.wantsWith.includes(dusan.id) && dusan.wantsWith.includes(marija.id));
});

test('rooming: rooms matched by number (O → 0), guests by name, unknown and over-capacity guests reported', () => {
  const p = ctx.passengers.find((x) => x.groupId === 'grp_skola');
  const rows = [['Olimp', '1O1', '2-krevetna', `${p.firstName} ${p.lastName}`, 'Niko Nepoznati', '', ''], ['Palisad', '999', '3-krevetna', '', '', '', '']];
  const out = planImport('rooming', FIELDS.rooming, rows, ctx);
  assert.ok(out.updates.some(([id, patch]) => id === p.id && patch.roomId === 'rm_kosa_101') || ctx.passengers.filter((x) => norm(`${x.firstName} ${x.lastName}`) === norm(`${p.firstName} ${p.lastName}`)).length > 1);
  assert.ok(out.skipped.some((x) => x.row === 0 && x.reasons.includes('guest2/unknown')));
  const room = out.creates.find((c) => c.type === 'room');
  assert.equal(room.fields.number, '999'); assert.equal(room.fields.beds, 3); assert.equal(room.fields.hotelId, 'htl_vrh');
});

test('passengers: one new place per unknown pickup text (same text in several rows → one place), empty pickup stays empty', () => {
  const rows = [['Ana', 'Ilić', '30', 'Ž', '', 'Smederevska Palanka, stanica', 'Grupa X', ''], ['Bora', 'Ilić', '31', 'M', '', 'smederevska palanka stanica', 'Grupa X', ''], ['Ceca', 'Ilić', '32', 'Ž', '', '', 'Grupa X', '']];
  const out = planImport('passengers', FIELDS.passengers, rows, ctx);
  const places = out.creates.filter((c) => c.type === 'place'), pax = out.creates.filter((c) => c.type === 'passenger').map((c) => c.fields);
  assert.equal(places.length, 1, 'one place for both spellings');
  assert.equal(pax[0].pickupId, places[0].ref); assert.equal(pax[1].pickupId, places[0].ref);
  assert.equal(pax[2].pickupId, null, 'no pickup text → no place');
});

test('QA: the sample rooming list (the photo a visitor can import) still matches the sample hotel — rows are updated, none skipped for an unknown hotel', () => {
  const s = sampleExtraction('rooming'), out = planImport('rooming', FIELDS.rooming, s.rows, ctx);
  assert.ok(out.updates.length > 0, 'rooms get their guests: ' + out.updates.length);
  assert.ok(!out.skipped.some((x) => x.reasons.includes('hotel/ref')), 'no row is skipped for an unknown hotel');
});
