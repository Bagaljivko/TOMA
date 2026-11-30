// Agency analytics (N10): per-trip figures from the payments model, totals per currency (never mixed), the summary kept at archive time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveFigures, figuresOf, summaryOf, fromSummary, totals, seasonOf, exportRows } from '../src/analytics.js';
import { allowedInArchive } from '../src/trips.js';

const mk = (recs) => ({ get: (id) => recs.find((r) => r.id === id && !r.deleted) || null, all: (type, f) => (type === 'plan' ? [recs.find((r) => r.type === 'plan')] : recs.filter((r) => r.type === type && !r.deleted && (!f || f(r)))) });
const P = (o = {}) => ({ id: 'pln_a', type: 'plan', name: 'Zlatibor', date: '2027-01-10', returnDate: '2027-01-12', currency: 'EUR', ...o });
const G = { id: 'g1', type: 'group', name: '5-1', price: 100, rates: [{ date: '2026-12-01', amount: 40 }, { date: '2027-01-01', amount: 999 }] };
const px = (id, o = {}) => ({ id, type: 'passenger', groupId: 'g1', firstName: id, lastName: 'X', ...o });
const pay = (paxId, amount, o = {}) => ({ id: `pay_${paxId}_${amount}_${o.kind || 'in'}`, type: 'payment', paxId, groupId: 'g1', kind: 'in', amount, date: '2026-11-01', ...o });
const TODAY = '2026-12-15';
const DB = () => mk([P(), G, px('a'), px('b'), px('c', { price: 0 }), px('d', { cancelled: '2026-11-20', kept: 20 }), px('e'),
  { id: 'v1', type: 'vehicle', seats: 10 }, { id: 'v2', type: 'vehicle', seats: 5 },
  pay('a', 100), pay('b', 20), pay('d', 50), pay('d', 30, { kind: 'refund' })]);

test('a trip: planned / paid / outstanding / late, with cancelled and gratis travelers handled as payments.js does', () => {
  const f = liveFigures(P(), DB(), TODAY);
  assert.equal(f.cur, 'EUR');
  assert.equal(f.travelers, 4, 'cancelled travelers are not counted; gratis are');
  assert.equal(f.gratis, 1); assert.equal(f.cancelled, 1);
  assert.equal(f.planned, 100 * 3 + 0 + 20, 'a, b, e at 100, the gratis 0, the cancelled traveler counts what the agency keeps');
  assert.equal(f.paid, 100 + 20 + 20, 'the cancelled traveler counts only what is kept, not what is to be refunded');
  assert.equal(f.received, 170); assert.equal(f.refunded, 30);
  assert.equal(f.late, 2, 'b and e missed the 1 Dec installment (40)'); assert.equal(f.overdue, 20 + 40);
  assert.equal(f.seats, 15); assert.equal(f.empty, 11);
});

test('summary: kept at archive time, read back defensively, used only when the rows are gone', () => {
  const f = liveFigures(P(), DB(), TODAY), s = summaryOf(f, TODAY);
  assert.equal(s.at, TODAY); assert.ok(!('late' in s) && !('overdue' in s) && !('name' in s), 'lateness is not a fact of that day; no names');
  const gone = mk([P({ archived: true, summary: s })]);
  const g = figuresOf(P({ archived: true, summary: s }), TODAY, gone);
  assert.equal(g.snap, true); assert.equal(g.planned, f.planned); assert.equal(g.travelers, 4); assert.equal(g.late, 0); assert.equal(g.empty, 11);
  const live = figuresOf(P({ archived: true, summary: { ...s, planned: 1 } }), TODAY, DB());
  assert.equal(live.snap, false, 'while the rows exist they are the truth');
  assert.equal(fromSummary(P(), { planned: 'x', travelers: -5, paid: 1e12 }).travelers, 0, 'hostile / garbage values are zero, never NaN or huge');
  assert.equal(fromSummary(P(), null), null);
  assert.equal(figuresOf(P({ archived: true }), TODAY, mk([P({ archived: true })])).travelers, 0, 'an archived trip with nothing at all still reads, as zeros');
});

test('totals: RSD and EUR are separate blocks, never one number; trips without a price are counted apart', () => {
  const a = { cur: 'EUR', travelers: 4, cancelled: 1, gratis: 1, late: 2, planned: 320, paid: 140, outstanding: 180, refunded: 30, kept: 20, overdue: 60, noPrice: 0, seats: 15, empty: 11 };
  const b = { ...a, cur: 'RSD', planned: 400000, paid: 100000, outstanding: 300000, noPrice: 0, seats: 0, empty: null };
  const c = { ...a, cur: 'RSD', planned: 0, paid: 0, outstanding: 0, noPrice: 3, travelers: 3, seats: 0, empty: null, late: 0 };
  const t = totals([a, b, c]);
  assert.deepEqual(t.map((x) => x.cur), ['EUR', 'RSD']);
  const rsd = t[1];
  assert.equal(rsd.planned, 400000); assert.equal(rsd.trips, 2); assert.equal(rsd.noPriceTrips, 1); assert.equal(rsd.travelers, 7);
  assert.equal(t[0].planned, 320, 'EUR untouched by the RSD trips');
});

test('seasons: the year of the departure; no date = its own bucket, never a default season', () => {
  assert.equal(seasonOf({ date: '2027-12-30' }), '2027'); assert.equal(seasonOf({ date: '' }), ''); assert.equal(seasonOf({ date: 'x' }), ''); assert.equal(seasonOf(null), '');
});

test('accountant export: one sheet per currency, no names, received and refunded apart', () => {
  const rows = exportRows([{ name: 'A', date: '2027-01-10', back: '2027-01-12', cur: 'EUR', travelers: 4, gratis: 1, cancelled: 1, planned: 320, received: 170, refunded: 30, outstanding: 180, kept: 20, archived: false },
    { name: 'B', date: '', back: '', cur: 'RSD', travelers: 2, gratis: 0, cancelled: 0, planned: 1, received: 1, refunded: 0, outstanding: 0, kept: 0, archived: true }], { archived: 'arhivirano', active: 'aktivno' });
  assert.deepEqual(rows.map(([c]) => c), ['EUR', 'RSD']);
  assert.deepEqual(rows[0][1][0], ['A', '2027-01-10', '2027-01-12', 'EUR', 4, 1, 1, 320, 170, 30, 180, 20, 'aktivno']);
  assert.equal(rows[1][1][0][12], 'arhivirano');
});

test('the archive lock lets the summary through with the archive flags and nothing else on the plan', () => {
  assert.ok(allowedInArchive('plan', { archived: true, archivedAt: 1, summary: {} }));
  assert.ok(allowedInArchive('plan', { summary: {} }));
  assert.ok(!allowedInArchive('plan', { summary: {}, name: 'x' }));
});
