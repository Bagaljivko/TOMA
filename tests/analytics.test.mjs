// Agency analytics (N10): per-trip figures from the payments model, totals per currency (never mixed), the summary kept at archive time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveFigures, figuresOf, summaryOf, fromSummary, totals, seasonOf, exportRows, nextSummary } from '../src/analytics.js';
import { allowedInArchive } from '../src/trips.js';
import { buildCopy, buildTemplate, readCopy, packCopy } from '../src/plancopy.js';
import { PLAN_DROP } from '../src/tripnew.js';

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
  assert.equal(rsd.planned, 400000); assert.equal(rsd.trips, 2); assert.equal(rsd.noPriceTravelers, 3, 'travelers without a price are counted apart, per traveler'); assert.equal(rsd.travelers, 7);
  assert.equal(t[0].planned, 320, 'EUR untouched by the RSD trips');
});

test('seasons: the year of the departure; no date = its own bucket, never a default season', () => {
  assert.equal(seasonOf({ date: '2027-12-30' }), '2027'); assert.equal(seasonOf({ date: '' }), ''); assert.equal(seasonOf({ date: 'x' }), ''); assert.equal(seasonOf(null), '');
});

test('accountant export: one sheet per currency, no names, received and refunded apart', () => {
  const rows = exportRows([{ name: 'A', date: '2027-01-10', back: '2027-01-12', cur: 'EUR', travelers: 4, gratis: 1, cancelled: 1, planned: 320, paid: 140, received: 170, refunded: 30, toRefund: 10, outstanding: 180, kept: 20, archived: false },
    { name: 'B', date: '', back: '', cur: 'RSD', travelers: 2, gratis: 0, cancelled: 0, planned: 1, paid: 1, received: 1, refunded: 0, toRefund: 0, outstanding: 0, kept: 0, archived: true }], { archived: 'arhivirano', active: 'aktivno' });
  assert.deepEqual(rows.map(([c]) => c), ['EUR', 'RSD']);
  assert.deepEqual(rows[0][1][0], ['A', '2027-01-10', '2027-01-12', 'EUR', 4, 1, 1, 320, 140, 170, 30, 10, 180, 20, 'aktivno'], 'collected and still-to-refund are there, so the accountant\'s numbers match the page');
  assert.equal(rows[1][1][0][14], 'arhivirano');
});

test('the archive lock lets the summary through with the archive flags and nothing else on the plan', () => {
  assert.ok(allowedInArchive('plan', { archived: true, archivedAt: 1, summary: {} }));
  assert.ok(allowedInArchive('plan', { summary: {} }));
  assert.ok(!allowedInArchive('plan', { summary: {}, name: 'x' }));
});

test('privacy (tech review): the archive summary never travels in a copy without payments, a template or a new trip made from a copy', async () => {
  const plan = { id: 'pln_a', type: 'plan', name: 'Zlatibor', currency: 'EUR', archived: true, archivedAt: 5, summary: { v: 1, planned: 400, paid: 280 } };
  const db = { all: (ty) => (ty === 'plan' ? [plan] : []) };
  const lean = buildCopy({ db, noPay: true }).records.find((r) => r.type === 'plan');
  assert.ok(!('summary' in lean), 'a copy without payments carries no money figures');
  const tpl = buildTemplate({ db }).records.find((r) => r.type === 'plan');
  assert.ok(!('summary' in tpl) && !('archived' in tpl) && !('archivedAt' in tpl), 'a template starts a fresh, active, unfigured trip');
  for (const k of ['summary', 'archived', 'archivedAt']) assert.ok(PLAN_DROP.includes(k), 'a trip made from a copy does not inherit ' + k);
  const hostile = { app: 'toma', k: 'copy', v: 1, tpl: 1, records: [{ id: 'pln_x', type: 'plan', name: 'X', summary: { planned: 9 }, archived: true }] };
  const read = await readCopy(await packCopy(hostile));
  assert.ok(!('summary' in read.records[0]) && !('archived' in read.records[0]), 'a file cannot bring a summary or an archive flag into a template');
});

test('performance (tech review): 40 trips of 1000 records are worked out from one pass, not a scan per call', () => {
  const recs = [];
  const by = new Map();
  for (let t = 0; t < 40; t++) {
    const plan = { id: `pln_${t}`, type: 'plan', name: `T${t}`, currency: 'RSD', date: '2027-01-01' };
    const m = new Map([['group', []], ['passenger', []], ['payment', []], ['vehicle', []]]);
    for (let g = 0; g < 15; g++) { const gr = { id: `g${t}_${g}`, type: 'group', name: 'G', price: 100 }; m.get('group').push(gr); for (let i = 0; i < 4; i++) { const px = { id: `p${t}_${g}_${i}`, type: 'passenger', groupId: gr.id }; m.get('passenger').push(px); if (i % 2) m.get('payment').push({ id: `y${px.id}`, type: 'payment', paxId: px.id, groupId: gr.id, kind: 'in', amount: 50 }); } }
    by.set(plan.id, { plan, m });
  }
  const t0 = Date.now(); let n = 0;
  for (const [, { plan, m }] of by) { const db = { all: (ty, f) => (ty === 'plan' ? [plan] : (m.get(ty) || []).filter((r) => !f || f(r))), get: () => null }; n += liveFigures(plan, db, '2027-02-01').travelers; }
  assert.equal(n, 40 * 60); assert.ok(Date.now() - t0 < 1500, 'took ' + (Date.now() - t0) + ' ms');
});

test('QA 2: an archived trip whose travelers are gone but whose groups remain still reads from its summary', () => {
  const sum = summaryOf(liveFigures(P(), DB(), TODAY), TODAY);
  const g = figuresOf(P({ archived: true, summary: sum }), TODAY, mk([P(), G]));
  assert.equal(g.snap, true); assert.equal(g.travelers, 4); assert.equal(g.planned, 320);
});

test('QA 1: archiving a trip that has no rows left keeps the earlier summary (erase after a restore must not zero the trip)', () => {
  const sum = summaryOf(liveFigures(P(), DB(), TODAY), TODAY);
  const empty = liveFigures(P(), mk([P()]), TODAY);
  assert.deepEqual(nextSummary(P({ summary: sum }), empty, TODAY), sum, 'nothing to count: the old figures stay');
  assert.equal(nextSummary(P(), empty, TODAY).travelers, 0, 'a trip that never had a summary gets the (zero) figures');
  const live = liveFigures(P(), DB(), TODAY);
  assert.equal(nextSummary(P({ summary: { ...sum, planned: 1 } }), live, TODAY).planned, live.planned, 'with rows the new figures win');
});

test('QA 4: received / refunded follow the payments screen — a string amount or a payment of a traveler who is gone does not count', () => {
  const db = mk([P(), G, px('a'), pay('a', 100), pay('a', '5000'), pay('ghost', 77)]);
  const f = liveFigures(P(), db, TODAY);
  assert.equal(f.received, f.paid, 'received ' + f.received + ' vs collected ' + f.paid);
});

test('QA design: an archived trip never shows late payers, with rows or from a summary', () => {
  const f = figuresOf(P({ archived: true, summary: summaryOf(liveFigures(P(), DB(), TODAY), TODAY) }), TODAY, DB());
  assert.equal(f.late, 0); assert.equal(f.overdue, 0);
});
