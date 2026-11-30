// N9 — several trips: the pure rules (src/trips.js), with data as older builds wrote it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeOf, tripsOf, nextOrder, ownerOf, refOwner, context, pickCurrent, allowedInArchive, oldDevices } from '../src/trips.js';

const P = (id, f = {}) => ({ id, type: 'plan', name: id, rev: '1:0:a', ...f });
// An older build's whole database: ONE plan (pln_main), most records without planId, some with it (group, route, leg).
const OLD = () => [
  P('pln_main', { date: '2026-12-11' }),
  { id: 'grp_a', type: 'group', planId: 'pln_main', name: '5-1' }, { id: 'grp_b', type: 'group', name: '5-2' },
  { id: 'pax_1', type: 'passenger', groupId: 'grp_a' }, { id: 'pax_2', type: 'passenger', groupId: 'grp_b' },
  { id: 'veh_1', type: 'vehicle', lockPax: true, lockOrder: false }, { id: 'rte_1', type: 'route', planId: 'pln_main', vehicleId: 'veh_1' },
  { id: 'htl_1', type: 'hotel', allotStatus: 'confirmed', optionUntil: '2026-12-01' }, { id: 'rty_1', type: 'roomType', hotelId: 'htl_1', allot: 4 },
  { id: 'rm_1', type: 'room', hotelId: 'htl_1', typeId: 'rty_1', slot: 2 }, { id: 'pay_1', type: 'payment', paxId: 'pax_1', amount: 50 },
  { id: 'leg_1', type: 'leg', planId: 'pln_main' }, { id: 'not_1', type: 'note', groupId: 'grp_a' }, { id: 'com_1', type: 'comm', groupId: 'grp_b' },
  { id: 'sta_1', type: 'status', vehicleId: 'veh_1' }, { id: 'plc_1', type: 'place' }, { id: 'cfg_1', type: 'config' },
];
const ctxOf = (recs) => { const m = new Map(recs.map((r) => [r.id, r])); return context(recs.filter((r) => r.type === 'plan'), (id) => m.get(id)); };

test('migration: an older single-trip database is one trip and every record belongs to it — nothing to rewrite', () => {
  const recs = OLD(), c = ctxOf(recs);
  assert.equal(homeOf(recs.filter((r) => r.type === 'plan')).id, 'pln_main');
  for (const r of recs) if (r.type !== 'plan' && r.type !== 'config') assert.equal(ownerOf(r, c), 'pln_main', r.id);
  assert.equal(ownerOf(recs.find((r) => r.type === 'config'), c), '', 'agency-level records belong to no trip');
});

test('home trip: exactly the old all(plan)[0] — by order, then id; trips made later never take it', () => {
  const a = P('pln_zzz'), b = P('pln_aaa'), later = P('pln_new', { trip: 1, order: 1 });
  assert.equal(homeOf([a, b, later]).id, 'pln_aaa');
  assert.equal(homeOf([later, a]).id, 'pln_zzz');
  assert.deepEqual(tripsOf([a, b, later]).map((p) => p.id), ['pln_aaa', 'pln_new'], 'an unmarked duplicate is not a trip');
  assert.equal(nextOrder([a, b, later]), 2);
  assert.ok(nextOrder([a]) > 0, 'a new trip sorts after the home trip');
});

test('a second trip: its records follow planId or their parent; an older build writing into it (no planId) still lands in it', () => {
  const recs = [...OLD(), P('pln_t2', { trip: 1, order: 1 }), { id: 'grp_t2', type: 'group', planId: 'pln_t2' },
    { id: 'pax_t2', type: 'passenger', groupId: 'grp_t2' }, // added by an older build: no planId, foreign group
    { id: 'pay_t2', type: 'payment', paxId: 'pax_t2' }, // a payment of that traveler: two steps from the plan
    { id: 'com_t2', type: 'comm', groupId: 'grp_t2' }];
  const c = ctxOf(recs), o = (id) => ownerOf(recs.find((r) => r.id === id), c);
  assert.equal(o('grp_t2'), 'pln_t2'); assert.equal(o('pax_t2'), 'pln_t2'); assert.equal(o('pay_t2'), 'pln_t2'); assert.equal(o('com_t2'), 'pln_t2');
  assert.equal(o('pax_1'), 'pln_main'); assert.equal(o('pay_1'), 'pln_main');
  assert.equal(homeOf(recs.filter((r) => r.type === 'plan')).id, 'pln_main', 'an older build still picks the home trip as the plan');
});

test('QA 1: a planId of a deleted trip, or of a trip whose plan has not arrived yet, belongs to NO trip (never to home); a hidden duplicate plan still maps to home', () => {
  const recs = [P('pln_main'), P('pln_dead', { deleted: true, trip: 1 }), P('pln_dup', { order: 5 }),
    { id: 'pax_dead', type: 'passenger', planId: 'pln_dead' }, { id: 'pax_unk', type: 'passenger', planId: 'pln_unknown' }, { id: 'pax_dup', type: 'passenger', planId: 'pln_dup' },
    { id: 'grp_dead', type: 'group', planId: 'pln_dead' }, { id: 'pax_kid', type: 'passenger', planId: 'pln_dead', groupId: 'grp_dead' }];
  const c = ctxOf(recs), o = (id) => ownerOf(recs.find((r) => r.id === id), c);
  assert.equal(o('pax_dead'), ''); assert.equal(o('pax_unk'), ''); assert.equal(o('pax_kid'), '');
  assert.equal(o('pax_dup'), 'pln_main', 'a duplicate plan made by a fresh older device is not a trip: its records are the home trip\'s');
});

test('QA 2: a new record joins the trip of its parent, not the open trip (Back after a switch, a second tab)', () => {
  const recs = [P('pln_main'), P('pln_t2', { trip: 1, order: 1 }), { id: 'grp_a', type: 'group', planId: 'pln_main' }, { id: 'grp_b', type: 'group', planId: 'pln_t2' }];
  const c = ctxOf(recs);
  assert.equal(refOwner({ type: 'passenger', groupId: 'grp_a' }, c), 'pln_main');
  assert.equal(refOwner({ type: 'payment', paxId: 'pax_x', groupId: 'grp_b' }, c), 'pln_t2');
  assert.equal(refOwner({ type: 'group', name: 'new' }, c), '', 'no parent: the caller uses the open trip');
});

test('QA 6: a device file nobody has touched for a month is not an older build that blocks trips', () => {
  const day = 864e5, now = Date.parse('2026-12-01T10:00:00Z');
  const listed = [{ dev: 'lost', at: now - 90 * day }, { dev: 'old', at: now - 2 * day }, { dev: 'unknown' }];
  assert.deepEqual(oldDevices(listed, [], 'me', now).map((d) => d.dev), ['old', 'unknown']);
});

test('deleted or archived home: leftovers are not adopted by the next trip', () => {
  const recs = [P('pln_main', { deleted: true }), P('pln_t2', { trip: 1, order: 1 }), { id: 'grp_1', type: 'group' }];
  const c = ctxOf(recs);
  assert.equal(c.home, null);
  assert.equal(ownerOf(recs[2], c), '', 'no home, no trip: an orphan');
  const arch = [P('pln_main', { archived: true }), { id: 'grp_1', type: 'group' }];
  assert.equal(ownerOf(arch[1], ctxOf(arch)), 'pln_main', 'an archived home trip is still the home trip');
});

test('current trip: the remembered one, else the first active, else the first archived', () => {
  const ps = [P('a', { archived: true }), P('b', { trip: 1, order: 1 }), P('c', { trip: 1, order: 2, archived: true })];
  assert.equal(pickCurrent(ps, 'c').id, 'c');
  assert.equal(pickCurrent(ps, 'gone').id, 'b');
  assert.equal(pickCurrent([P('a', { archived: true })], '').id, 'a');
  assert.equal(pickCurrent([], 'x'), null);
});

test('archive: money, notes, tasks and logs stay open; structure and the trip itself only restore', () => {
  for (const ty of ['payment', 'note', 'task', 'comm', 'status', 'device', 'config']) assert.ok(allowedInArchive(ty), ty);
  for (const ty of ['passenger', 'group', 'vehicle', 'route', 'room', 'hotel', 'leg', 'place', 'staff']) assert.ok(!allowedInArchive(ty), ty);
  assert.ok(allowedInArchive('plan', { archived: false, archivedAt: 0 }));
  assert.ok(!allowedInArchive('plan', { name: 'x' }));
  assert.ok(!allowedInArchive('plan', { archived: false, name: 'x' }));
});

test('older devices: a Drive device file with no device record is an older build', () => {
  const listed = [{ dev: 'me' }, { dev: 'old1' }, { dev: 'new1' }];
  const recs = [{ id: 'dev_new1', type: 'device' }, { id: 'dev_gone', type: 'device', deleted: true }];
  assert.deepEqual(oldDevices(listed, recs, 'me'), [{ dev: 'old1' }]);
  assert.deepEqual(oldDevices([{ dev: 'x' }], [], 'x'), []);
  assert.deepEqual(oldDevices(undefined, [], 'x'), []);
});
