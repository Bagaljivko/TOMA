// Automatic room assignment: no room over capacity, families together (children with an adult), groups and genders apart.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignRooms, evaluate } from '../src/rooming.js';
import { seedData } from '../src/demo.js';

const recs = seedData(new Date(2026, 11, 1));
const by = (t) => recs.filter((r) => r.type === t);
const groups = new Map(by('group').map((g) => [g.id, g]));
const rooms = by('room');
const travelers = by('passenger').map((p) => ({ ...p, hotelId: groups.get(p.groupId).hotelId }));

test('sample plan: everyone has a room, fewer errors, no warnings, every "wants to be with" kept', () => {
  const before = evaluate({ rooms, travelers, assign: new Map(travelers.map((t) => [t.id, t.roomId])) });
  const res = assignRooms({ rooms, travelers }), after = evaluate({ rooms, travelers, assign: res.assign });
  assert.equal(after.unassigned, 0);
  assert.ok(after.errors < before.errors, `${after.errors} < ${before.errors}`);
  assert.equal(after.errors, 1, 'only the family of 5 (largest room has 4 beds) is split — unavoidable');
  assert.equal(after.warns, 0); assert.equal(after.infos, 0);
});

test('hard rules hold room by room', () => {
  const res = assignRooms({ rooms, travelers });
  const byRoom = new Map();
  for (const t of travelers) { const r = res.assign.get(t.id); if (!byRoom.has(r)) byRoom.set(r, []); byRoom.get(r).push(t); }
  for (const [rid, o] of byRoom) {
    const room = rooms.find((r) => r.id === rid);
    assert.ok(o.length <= room.beds, `${rid} over capacity`);
    assert.equal(room.hotelId, o[0].hotelId, 'right hotel');
    if (o.some((p) => p.age <= 12)) assert.ok(o.some((p) => p.age >= 18), `${rid}: child without adult`);
    assert.equal(new Set(o.map((p) => p.groupId)).size, 1, `${rid}: groups mixed`);
  }
  // reduced mobility / ground floor → lowest floor of their hotel
  for (const t of travelers.filter((p) => (p.tags || []).some((x) => x === 'prizemlje' || x === 'otežano kretanje'))) {
    const room = rooms.find((r) => r.id === res.assign.get(t.id));
    assert.equal(room.floor, Math.min(...rooms.filter((r) => r.hotelId === t.hotelId).map((r) => r.floor)), t.id);
  }
});

test('small cases: never over capacity, leftovers reported; deterministic', () => {
  const rs = [{ id: 'r1', hotelId: 'h', beds: 2, floor: 1, number: '101' }, { id: 'r2', hotelId: 'h', beds: 2, floor: 1, number: '102' }];
  const tr = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, groupId: 'g', hotelId: 'h', gender: 'f', age: 30, wantsWith: [], tags: [] }));
  const r = assignRooms({ rooms: rs, travelers: tr });
  assert.equal(r.unassigned.length, 1);
  assert.deepEqual([...assignRooms({ rooms, travelers }).assign], [...assignRooms({ rooms, travelers }).assign]);
});

test('gentle mode: everyone keeps their room; only travelers without one are placed (fewest moves)', async () => {
  const { placeUnassigned } = await import('../src/rooming.js');
  const res = placeUnassigned({ rooms, travelers });
  const moved = travelers.filter((t) => t.roomId && res.assign.get(t.id) !== t.roomId);
  assert.equal(moved.length, 0, 'nobody with a room is moved');
  assert.equal(res.unassigned.length, 0, 'the traveler without a room got one');
  const ev = evaluate({ rooms, travelers, assign: res.assign });
  assert.ok(ev.details.length >= 1 && ev.details.every((d) => d.key && d.vars), 'remaining errors are named');
  for (const r of rooms) assert.ok(travelers.filter((t) => res.assign.get(t.id) === r.id).length <= r.beds || travelers.filter((t) => t.roomId === r.id).length > r.beds, `${r.id} not pushed over capacity`);
});
