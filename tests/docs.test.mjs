// Documents groundwork (plans 5.2 / 5.3 / 6.2): the rows behind printed lists and Excel exports, from the sample plan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from '../src/demo.js';
import { manifest, rooming, kitchen, allTravelers, ageOn, taxBand } from '../src/docs.js';

const recs = seedData(new Date(2026, 11, 1));
const db = { get: (id) => recs.find((r) => r.id === id) || null, all: (type, f) => recs.filter((r) => r.type === type && !r.deleted && (!f || f(r))).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) };
const v1 = recs.find((r) => r.type === 'vehicle' && r.order === 0);

test('age and tourist-tax band: from date of birth on the trip date (birthday counts), else the stored age; bands are a setting', () => {
  assert.equal(ageOn({ birthDate: '2012-12-11' }, '2026-12-11'), 14, 'birthday on the departure day');
  assert.equal(ageOn({ birthDate: '2012-12-12' }, '2026-12-11'), 13, 'day before the birthday');
  assert.equal(ageOn({ age: 9 }, '2026-12-11'), 9);
  assert.deepEqual([6, 7, 14, 15, null].map((a) => taxBand(a)), ['free', 'half', 'half', 'full', '']);
  assert.equal(taxBand(14, { free: 7, half: 14 }), 'full', 'bands can be changed when an agency confirms other values');
});

test('passenger list per vehicle: everyone on board once, in boarding order, missing birth dates / document numbers flagged', () => {
  const m = manifest(v1.id, db);
  const onBoard = recs.filter((r) => r.type === 'passenger' && r.vehicleId === v1.id);
  assert.equal(m.rows.length, onBoard.length); assert.equal(m.total, onBoard.length);
  assert.deepEqual(m.rows.map((r) => r[0]), onBoard.map((_, i) => i + 1), 'numbered 1…n');
  assert.deepEqual(m.rows.map((r) => r[1]).sort(), onBoard.map((p) => `${p.firstName} ${p.lastName}`).sort(), 'exactly the people on board (namesakes included)');
  assert.ok(m.rows.every((r) => /^\d{2}\. \d{2}\. \d{4}\.$/.test(r[2])), 'the sample has made-up birth dates now');
  assert.equal(m.missing, onBoard.length, 'document numbers are still missing');
  const bare = manifest(v1.id, { ...db, all: (type, f) => db.all(type, f).map((r) => (r.type === 'passenger' ? { ...r, birthDate: '' } : r)) });
  assert.ok(bare.rows.every((r) => r[2] === '— nedostaje'), 'a traveller without a birth date is still flagged, not invented'); assert.equal(m.kids + m.adults, m.total);
});

test('rooming list per hotel: rooms in number order, each guest once, tax bands counted, guest-nights', () => {
  const h = recs.find((r) => r.type === 'hotel');
  const r = rooming(h.id, { db });
  const inHotel = recs.filter((x) => x.type === 'passenger' && x.roomId && db.get(x.roomId)?.hotelId === h.id);
  assert.equal(r.rows.length, inHotel.length); assert.equal(r.guests, inHotel.length);
  assert.equal(r.count.free + r.count.half + r.count.full + r.count[''], r.guests);
  assert.equal(r.guestNights, r.guests * r.nights); assert.ok(r.nights >= 1);
  const numbers = r.rows.map((x) => x[0]).filter(Boolean);
  assert.deepEqual(numbers, [...numbers].sort((a, b) => a.localeCompare(b, 'sr', { numeric: true })), 'rooms in order');
  const types = r.rows.map((x) => x[1]).filter(Boolean);
  assert.ok(types.length && types.every((x) => /krevetna|apartman/.test(x)), 'room type in Serbian (Dvokrevetna…), never the internal DOUBLE: ' + types.slice(0, 3));
});

test('kitchen list and all-travelers export cover everyone, no one invented', () => {
  const h = recs.find((r) => r.type === 'hotel');
  const k = kitchen(h.id, db);
  assert.equal(k.rows.reduce((s, r) => s + r[1], 0), k.total);
  const a = allTravelers(db);
  assert.equal(a.rows.length, recs.filter((r) => r.type === 'passenger').length);
  assert.equal(a.columns.length, a.rows[0].length);
});

test('kitchen (5.4): allergies and diets are found in tags like "alergija: gluten" and in the health note; each with what it is', () => {
  const g = { id: 'g1', type: 'group', name: 'Grupa A', hotelId: 'h1' };
  const pax = [
    { id: 'a', type: 'passenger', groupId: 'g1', firstName: 'Ana', lastName: 'Anić', tags: ['alergija: gluten'] },
    { id: 'b', type: 'passenger', groupId: 'g1', firstName: 'Bora', lastName: 'Borić', tags: [], health: 'alergija na orašaste plodove · nosi EpiPen' },
    { id: 'c', type: 'passenger', groupId: 'g1', firstName: 'Ceca', lastName: 'Cecić', tags: ['vegetarijanac'] },
    { id: 'd', type: 'passenger', groupId: 'g1', firstName: 'Dule', lastName: 'Dulić', tags: [], health: 'vegan' },
    { id: 'e', type: 'passenger', groupId: 'g1', firstName: 'Eva', lastName: 'Ević', tags: ['vođa grupe'], note: 'kasni' },
  ];
  const mini = { all: (ty, f = () => true) => (ty === 'group' ? [g] : ty === 'passenger' ? pax : []).filter(f), get: () => null };
  const k = kitchen('h1', mini);
  assert.equal(k.total, 5); assert.equal(k.veg, 2); assert.equal(k.allergy, 2);
  assert.deepEqual(k.rows, [['Grupa A', 5, 2, 2]]);
  assert.deepEqual(k.allergic, [['Ana Anić', 'gluten'], ['Bora Borić', 'alergija na orašaste plodove · nosi EpiPen']]);
  assert.ok(!JSON.stringify(k).includes('kasni'), 'ordinary notes never go to the kitchen');
});
