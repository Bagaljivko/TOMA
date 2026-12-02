// Otkazao (E17 / E38): a traveler who dropped out is a field on the traveler record. Counts, lists, rooms, seats and links never see
// them; payments still do (refund flow); they are never deleted. The rules that can be tested without a browser; the screens are in
// tests/e2e/specs/26-cancelled.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { seedData } from '../src/demo.js';
import { manifest, rooming, kitchen, allTravelers } from '../src/docs.js';
import { groupStanding, reminderItems, overdueSummary } from '../src/payments.js';
import { isCancelled, live, liveOf, cancelPatch, restorePatch } from '../src/cancel.js';
import { validate } from '../src/schema.js';

const recs = seedData(new Date(2026, 11, 1));
const db = (list) => ({ get: (id) => list.find((r) => r.id === id) || null, all: (type, f) => list.filter((r) => r.type === type && !r.deleted && (!f || f(r))).sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) });
const v1 = recs.find((r) => r.type === 'vehicle' && r.order === 0);
const rider = recs.find((r) => r.type === 'passenger' && r.vehicleId === v1.id && r.roomId);
const out = (list, id, f = {}) => list.map((r) => (r.id === id ? { ...r, cancelled: '2026-11-20', ...f } : r));

test('the marker is a valid date on the traveler; live() leaves them out of any filter', () => {
  assert.ok(isCancelled({ cancelled: '2026-11-20' })); assert.ok(!isCancelled({})); assert.ok(!isCancelled({ cancelled: null })); assert.ok(!isCancelled({ cancelled: 'da' })); assert.ok(!isCancelled(null));
  const l = [{ id: 'a' }, { id: 'b', cancelled: '2026-11-20' }, { id: 'c', groupId: 'g' }];
  assert.deepEqual(l.filter(live()).map((p) => p.id), ['a', 'c']); assert.deepEqual(l.filter(live((p) => p.groupId === 'g')).map((p) => p.id), ['c']); assert.deepEqual(liveOf(l).map((p) => p.id), ['a', 'c']);
});

test('cancel and undo are one patch each: date defaults to today, a note is trimmed, undo clears all three', () => {
  assert.deepEqual(cancelPatch({}, '2026-11-30'), { cancelled: '2026-11-30', cancelNote: null });
  assert.deepEqual(cancelPatch({ date: '2026-11-20', note: '  bolest  ', kept: 5 }, '2026-11-30'), { cancelled: '2026-11-20', cancelNote: 'bolest', kept: 5 });
  assert.equal(cancelPatch({ date: 'sutra', note: 'x'.repeat(300) }, '2026-11-30').cancelled, '2026-11-30', 'a bad date falls back to today');
  assert.equal(cancelPatch({ note: 'x'.repeat(300) }).cancelNote.length, 200);
  assert.deepEqual(restorePatch(), { cancelled: null, cancelNote: null, kept: null });
});

test('the note is a schema field (short free text); the date must be a date', () => {
  const ok = { firstName: 'A', lastName: 'B', gender: 'f', age: 12, groupId: recs.find((r) => r.type === 'group').id };
  const look = (id) => recs.find((r) => r.id === id) || null;
  assert.deepEqual(validate('passenger', { ...ok, cancelled: '2026-11-20', cancelNote: 'bolest' }, look), []);
  assert.ok(validate('passenger', { ...ok, cancelNote: 'x'.repeat(201) }, look).some((e) => e.field === 'cancelNote' && e.code === 'tooLong'), 'schema knows cancelNote');
  assert.ok(validate('passenger', { ...ok, cancelled: 'sutra' }, look).some((e) => e.field === 'cancelled'));
});

test('manifest (border / police list) leaves a cancelled traveler out', () => {
  const m0 = manifest(v1.id, db(recs)), m1 = manifest(v1.id, db(out(recs, rider.id)));
  assert.equal(m1.total, m0.total - 1); assert.ok(!m1.rows.some((r) => r[1] === `${rider.firstName} ${rider.lastName}`));
  assert.deepEqual(m1.rows.map((r) => r[0]), m1.rows.map((_, i) => i + 1), 'still numbered 1…n');
});

test('rooming list, kitchen list and the Excel list of travelers leave them out', () => {
  const hotel = recs.find((r) => r.type === 'hotel' && recs.some((g) => g.type === 'group' && g.hotelId === r.id && g.id === rider.groupId));
  const r0 = rooming(hotel.id, { db: db(recs) }), r1 = rooming(hotel.id, { db: db(out(recs, rider.id)) });
  assert.equal(r1.guests, r0.guests - 1, 'room counts');
  const k0 = kitchen(hotel.id, db(recs)), k1 = kitchen(hotel.id, db(out(recs, rider.id, { health: 'alergija na orahe' })));
  assert.equal(k1.total, k0.total - 1); assert.equal(k1.allergy, k0.allergy, 'a cancelled child\'s allergy is not sent to the kitchen');
  const a0 = allTravelers(db(recs)), a1 = allTravelers(db(out(recs, rider.id)));
  assert.equal(a1.rows.length, a0.rows.length - 1);
});

test('payments still see them: money paid stays visible, the refund flow works, never late, never reminded', () => {
  const g = { id: 'g', type: 'group', price: 1000, rates: [{ date: '2026-01-01', amount: 500 }] };
  const p = { id: 'p', type: 'passenger', groupId: 'g', firstName: 'A', lastName: 'B', cancelled: '2026-02-01', kept: 100 };
  const pay = { id: 'y', type: 'payment', paxId: 'p', groupId: 'g', kind: 'in', amount: 500, date: '2025-12-01' };
  const d = db([{ id: 'pl', type: 'plan' }, g, p, pay]), st = groupStanding(g, '2026-06-01', d);
  assert.equal(st.rows.length, 1, 'the row stays'); assert.equal(st.rows[0].state, 'cancelled'); assert.equal(st.rows[0].paid, 500, 'paid stays visible');
  assert.equal(st.refund, 400); assert.equal(st.late, 0); assert.equal(st.overdue, 0);
  assert.equal(overdueSummary('2026-06-01', d), null); assert.deepEqual(reminderItems(g, '2026-06-01', d).items, []);
});

test('GUARD: every read of travelers goes through live() unless it is on the list of places that must see everyone', () => {
  // Places that read cancelled travelers ON PURPOSE (why): payments (refund flow), the group page (its own greyed section), search /
  // erase (a cancelled child can still be found and erased), the import (a re-import must not make them again), the copy / backup
  // (everything), counts for diagnostics. Any other `all('passenger'` without live( is a traveler who would be counted by mistake.
  const ALLOWED = { 'src/payments.js': 1, 'src/shell.js': 1, 'src/views/privacy.js': 2, 'src/views/copyui.js': 1, 'src/views/data.js': 1, 'src/views/profiles.js': 1, 'src/views/groups.js': 2 };
  const files = ['src', 'src/views'].flatMap((d) => readdirSync(d).filter((f) => f.endsWith('.js')).map((f) => `${d}/${f}`));
  const bad = [];
  for (const f of files) {
    const n = [...readFileSync(f, 'utf8').matchAll(/\ball\((['"])passenger\1(?!, live\()/g)].length; // all('passenger') or all('passenger', filter-without-live
    if (n !== (ALLOWED[f] || 0) && f !== 'src/demo.js' && f !== 'src/cancel.js' && f !== 'src/diag.js') bad.push(`${f}: ${n} unfiltered (allowed ${ALLOWED[f] || 0})`);
  }
  assert.deepEqual(bad, []);
});
