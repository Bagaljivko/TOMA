// Room allotments (plan 6.3): rooms a hotel holds per type before numbers exist — names, the table, what saving changes,
// the suggestion from who travels, the hotel's list of numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from '../src/demo.js';
import { roomNo, allotment, allotmentRows, allotmentChanges, parseNumbers, floorOf, suggestAllotment, allotmentText, MAX_ROOMS } from '../src/allotment.js';
import { assignRooms } from '../src/rooming.js';

const mk = (recs) => ({ get: (id) => recs.find((r) => r.id === id && !r.deleted) || null, all: (type, f) => recs.filter((r) => r.type === type && !r.deleted && (!f || f(r))).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) });
const seed = () => { const recs = seedData(new Date(2026, 11, 1)); return { recs, db: mk(recs) }; };

test('a room without a number is called by its type and place in line; a numbered room keeps its number', () => {
  const { recs, db } = seed();
  const r = recs.find((x) => x.type === 'room');
  assert.equal(roomNo(r, db), r.number);
  const ty = recs.find((x) => x.type === 'roomType' && x.kind === 'double');
  assert.equal(roomNo({ typeId: ty.id, number: '', slot: 3 }, db), 'Dvokrevetna 3');
  assert.equal(roomNo({ typeId: ty.id, number: '  ', slot: 1 }, db), 'Dvokrevetna 1', 'blanks are not a number');
  assert.equal(roomNo(null, db), '');
});

test('table: an older plan (no typed allotment) holds the rooms that exist — nothing is "over"; rooms in use are counted per type', () => {
  const { recs, db } = seed();
  const h = recs.find((x) => x.type === 'hotel');
  const a = allotment(h.id, db);
  const rooms = recs.filter((x) => x.type === 'room' && x.hotelId === h.id);
  assert.equal(a.held, rooms.length); assert.equal(a.rooms, rooms.length); assert.equal(a.pending, 0);
  assert.equal(a.over.length, 0);
  const inUse = new Set(recs.filter((x) => x.type === 'passenger' && x.roomId && db.get(x.roomId)?.hotelId === h.id).map((p) => p.roomId)).size;
  assert.equal(a.used, inUse); assert.equal(a.free, a.held - a.used);
  assert.equal(a.beds, rooms.reduce((s, r) => s + r.beds, 0));
  assert.deepEqual(a.rows.map((r) => r.type.beds), [...a.rows.map((r) => r.type.beds)].sort((x, y) => x - y), 'smallest room type first');
});

test('sheet rows: the hotel\'s own types plus the standard kinds it lacks, at zero', () => {
  const { recs, db } = seed();
  const kosa = recs.find((x) => x.id === 'htl_kosa'); // has double, triple, quad — no single
  const rows = allotmentRows(kosa.id, db);
  assert.deepEqual(rows.map((r) => r.beds), [1, 2, 3, 4]);
  assert.equal(rows[0].typeId, null); assert.equal(rows[0].kind, 'single'); assert.equal(rows[0].n, 0);
  assert.ok(rows.slice(1).every((r) => r.typeId && r.n > 0));
});

test('saving more rooms adds rooms without a number; fewer removes only empty ones (no number first) — a room with guests always stays', () => {
  const { recs, db } = seed();
  const h = recs.find((x) => x.id === 'htl_kosa');
  const rows = allotmentRows(h.id, db), dbl = rows.find((r) => r.beds === 2);
  // +3 doubles, 2 singles of a new type
  let ch = allotmentChanges(h.id, rows.map((r) => (r === dbl ? { ...r, n: r.n + 3 } : r.beds === 1 ? { ...r, n: 2 } : r)), db);
  assert.deepEqual(ch.newRooms.filter((r) => r.typeId === dbl.typeId).map((r) => r.slot), [1, 2, 3]);
  assert.deepEqual(ch.newTypes, [{ kind: 'single', beds: 1, allot: 2 }]);
  assert.equal(ch.newRooms.filter((r) => r.kind === 'single').length, 2);
  assert.equal(ch.removeRooms.length, 0);
  assert.ok(ch.typePatches.some(([id, p]) => id === dbl.typeId && p.allot === dbl.n + 3));
  // fewer than the rooms in use → every empty room goes, none with guests
  const used = new Set(recs.filter((x) => x.type === 'passenger').map((p) => p.roomId));
  const mine = recs.filter((x) => x.type === 'room' && x.typeId === dbl.typeId), busy = mine.filter((r) => used.has(r.id));
  assert.ok(busy.length > 1, 'sample: several doubles in use');
  ch = allotmentChanges(h.id, [{ ...dbl, n: 1 }], db);
  assert.equal(ch.removeRooms.length, mine.length - busy.length);
  assert.ok(ch.removeRooms.every((id) => !used.has(id)), 'never a room with guests');
  // after saving, the table says more rooms are in use than the hotel holds
  const after = recs.filter((r) => !ch.removeRooms.includes(r.id)).map((r) => (r.id === dbl.typeId ? { ...r, allot: 1 } : r));
  const a = allotment(h.id, mk(after)), row = a.rows.find((r) => r.type.id === dbl.typeId);
  assert.equal(row.held, 1); assert.equal(row.used, busy.length); assert.equal(row.free, 1 - busy.length); assert.equal(a.over.length, 1);
  // a typing slip is capped
  assert.equal(allotmentChanges(h.id, [{ typeId: null, kind: 'single', beds: 1, n: 99999 }], db).newRooms.length, MAX_ROOMS);
  // unchanged numbers change nothing but record the allotment
  ch = allotmentChanges(h.id, rows, db);
  assert.equal(ch.newRooms.length + ch.removeRooms.length + ch.newTypes.length, 0);
});

test('when removing, rooms still waiting for a number go before numbered ones', () => {
  const recs = [{ id: 'h', type: 'hotel' }, { id: 't', type: 'roomType', hotelId: 'h', kind: 'double', beds: 2, allot: 4 },
    { id: 'a', type: 'room', hotelId: 'h', typeId: 't', number: '201', beds: 2 }, { id: 'b', type: 'room', hotelId: 'h', typeId: 't', number: '', slot: 1, beds: 2 },
    { id: 'c', type: 'room', hotelId: 'h', typeId: 't', number: '', slot: 2, beds: 2 }, { id: 'd', type: 'room', hotelId: 'h', typeId: 't', number: '202', beds: 2 },
    { id: 'p', type: 'passenger', roomId: 'b' }];
  assert.deepEqual(allotmentChanges('h', [{ typeId: 't', kind: 'double', beds: 2, n: 3 }], mk(recs)).removeRooms, ['c']);
  assert.deepEqual(allotmentChanges('h', [{ typeId: 't', kind: 'double', beds: 2, n: 1 }], mk(recs)).removeRooms.sort(), ['a', 'c', 'd'], 'b has a guest and stays');
  const a = allotment('h', mk(recs));
  assert.equal(a.pending, 2);
});

test('the hotel\'s list of numbers is read in any common shape; the floor comes from a 3–4 digit number only', () => {
  assert.deepEqual(parseNumbers('201, 202;203\n204  205A'), ['201', '202', '203', '204', '205A']);
  assert.deepEqual(parseNumbers(''), []); assert.deepEqual(parseNumbers(null), []);
  assert.deepEqual(['214', '1203', '12', 'A1', '305B'].map(floorOf), [2, 12, null, null, 3]);
});

test('suggestion: everyone of the sample hotel gets a bed with the automatic assignment, no room is left empty, families fit one room', () => {
  const { recs, db } = seed();
  for (const h of recs.filter((x) => x.type === 'hotel')) {
    const travelers = recs.filter((p) => p.type === 'passenger' && db.get(p.groupId)?.hotelId === h.id);
    const sizes = recs.filter((x) => x.type === 'roomType' && x.hotelId === h.id).map((x) => x.beds);
    const want = suggestAllotment({ travelers, sizes });
    const rooms = []; for (const [beds, n] of want) for (let i = 0; i < n; i++) rooms.push({ id: `${beds}-${i}`, hotelId: h.id, beds, floor: 1, number: `${beds}-${i}` });
    assert.ok(rooms.length, h.name);
    const res = assignRooms({ rooms, travelers: travelers.map((p) => ({ ...p, hotelId: h.id })) });
    assert.equal(res.unassigned.length, 0, `${h.name}: everyone placed`);
    assert.equal(new Set(res.assign.values()).size, rooms.length, `${h.name}: no room left empty`);
    const beds = rooms.reduce((s, r) => s + r.beds, 0);
    assert.ok(beds >= travelers.length && beds <= travelers.length * 1.5, `${h.name}: ${beds} beds for ${travelers.length}`);
  }
  assert.equal([...suggestAllotment({ travelers: [], sizes: [2, 3] }).values()].reduce((a, b) => a + b, 0), 0);
  // two adults of one group and gender → one double, not a triple
  const two = [{ id: 'a', groupId: 'g', gender: 'f', age: 40 }, { id: 'b', groupId: 'g', gender: 'f', age: 44 }];
  assert.deepEqual([...suggestAllotment({ travelers: two, sizes: [2, 3, 4] })], [[2, 1], [3, 0], [4, 0]]);
  // a family of four gets the quad
  const famly = [1, 2, 3, 4].map((i) => ({ id: 'f' + i, groupId: 'g', familyId: 'F', gender: i % 2 ? 'm' : 'f', age: i < 3 ? 40 : 8 }));
  assert.deepEqual([...suggestAllotment({ travelers: famly, sizes: [2, 3, 4] })], [[2, 0], [3, 0], [4, 1]]);
});

test('the request for the hotel: room counts, beds and guests — no traveler names, phones or notes', () => {
  const { recs, db } = seed();
  const h = recs.find((x) => x.id === 'htl_kosa');
  const text = allotmentText(h.id, [{ kind: 'double', beds: 2, n: 10 }, { kind: 'triple', beds: 3, n: 6 }, { kind: 'quad', beds: 4, n: 0 }], { when: '11.–13. XII 2026', db });
  assert.match(text, /10 × Dvokrevetna/); assert.match(text, /6 × Trokrevetna/); assert.ok(!/Četvorokrevetna/.test(text), 'zero rows left out');
  assert.match(text, /16/); assert.match(text, /38/); assert.match(text, /11\.–13\. XII 2026/);
  for (const p of recs.filter((x) => x.type === 'passenger').slice(0, 40)) assert.ok(!text.includes(p.lastName) || text.includes(h.name), p.lastName);
});
