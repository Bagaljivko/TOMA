// Payments (plan 6.7): price + installments (the first = akontacija, the last = the rest), own price / gratis, refunds, overdue only
// after the due date, one payment for several travelers, the reminder texts — and that no link or export ever carries money.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schedule, plannedFor, standing, groupStanding, overdueSummary, splitEqual, suggestFor, suggestRates, parseAmount, money, reminderText, reminderItems, paymentIdsOf, priceOf, currencyOf } from '../src/payments.js';
import { SCHEMA, validate } from '../src/schema.js';
import { healthItems, healthScore } from '../src/health.js';

const mk = (recs) => ({ get: (id) => recs.find((r) => r.id === id && !r.deleted) || null, all: (type, f) => recs.filter((r) => r.type === type && !r.deleted && (!f || f(r))) });
const pay = (paxId, amount, o = {}) => ({ id: `pay_${Math.random()}`, type: 'payment', paxId, groupId: 'g', kind: 'in', amount, date: '2026-01-10', ...o });
const G = { id: 'g', price: 10000, rates: [{ date: '2026-02-01', amount: 3000 }, { date: '2026-03-01', amount: 3000 }, { date: '2026-04-01', amount: 999999 }] };

test('installments: the first is the akontacija, the last is always the rest, so the sum is exactly the price', () => {
  const s = schedule(G);
  assert.deepEqual(s.map((r) => r.amount), [3000, 3000, 4000]);
  assert.equal(s.reduce((x, r) => x + r.amount, 0), 10000);
  assert.deepEqual(schedule({ price: 5000, rates: [{ date: '2026-02-01', amount: 9000 }, { date: '2026-03-01', amount: 0 }] }).map((r) => r.amount), [5000, 0], 'a typed amount above the price is cut');
  assert.deepEqual(schedule({ rates: [{ date: '2026-02-01', amount: 1 }] }), [], 'no price → no schedule');
  assert.deepEqual(schedule({ price: 100, rates: [{ date: '2026-03-01', amount: 20 }, { date: '2026-02-01', amount: 30 }] }).map((r) => [r.date, r.amount]), [['2026-02-01', 30], ['2026-03-01', 70]], 'sorted by date');
});

test('own price scales the installments; gratis owes nothing; the rest absorbs rounding', () => {
  const half = { id: 'a', price: 5000 };
  assert.deepEqual(plannedFor(half, G).map((r) => r.amount), [1500, 1500, 2000]);
  assert.equal(plannedFor({ id: 'b', price: 0 }, G).length, 0);
  assert.equal(priceOf({ price: 0 }, G), 0); assert.equal(priceOf({}, G), 10000); assert.equal(priceOf({ price: null }, G), 10000);
  const odd = { id: 'c', price: 3333 }, planned = plannedFor(odd, G);
  assert.equal(planned.reduce((x, r) => x + r.amount, 0), 3333);
});

test('overdue only after the due date; the day itself is not late; payments cover installments in order', () => {
  const p = { id: 'p1', price: null };
  const at = (today, ...amts) => standing(p, G, amts.map((a) => pay('p1', a)), today);
  assert.equal(at('2026-02-01').state, 'open', 'due today is not late yet');
  assert.equal(at('2026-02-02').state, 'late'); assert.equal(at('2026-02-02').overdue, 3000); assert.equal(at('2026-02-02').lateSince, '2026-02-01');
  assert.equal(at('2026-02-02', 3000).state, 'open', 'akontacija paid');
  assert.equal(at('2026-03-05', 3000).overdue, 3000);
  assert.equal(at('2026-03-05', 6000).state, 'open');
  assert.equal(at('2026-05-01', 6000).overdue, 4000);
  const all = at('2026-05-01', 10000); assert.equal(all.state, 'paid'); assert.equal(all.remaining, 0); assert.equal(all.next, null);
  assert.equal(at('2026-01-01').next.amount, 3000); assert.equal(at('2026-01-01').next.first, true);
  assert.equal(at('2026-01-01', 4000).next.amount, 2000, 'what is left of the next installment');
  assert.equal(at('2026-06-01', 12000).over, 2000, 'an overpayment is shown, not hidden');
});

test('a refund is its own entry: it lowers what was paid, and can make a traveler owe again', () => {
  const p = { id: 'p1' };
  const r = standing(p, G, [pay('p1', 10000), pay('p1', 4000, { kind: 'refund' })], '2026-05-01');
  assert.equal(r.paid, 6000); assert.equal(r.refunded, 4000); assert.equal(r.remaining, 4000); assert.equal(r.state, 'late');
  assert.equal(standing(p, G, [pay('other', 10000)], '2026-05-01').paid, 0, "another traveler's payments are not counted");
});

test('no price → "noprice", never late; gratis → "free" even when someone paid by mistake', () => {
  assert.equal(standing({ id: 'p' }, { id: 'g' }, [], '2030-01-01').state, 'noprice');
  assert.equal(standing({ id: 'p', price: 0 }, G, [], '2030-01-01').state, 'free');
  assert.equal(standing({ id: 'p', price: 2000 }, { id: 'g', price: null, rates: [] }, [], '2030-01-01').state, 'open', 'own price, no installments: owes, but nothing is overdue');
});

test('group standing, the Pregled summary, and money in several currencies', () => {
  const recs = [{ id: 'pln', type: 'plan', currency: 'EUR' }, { ...G, type: 'group', name: 'A' }, { id: 'g2', type: 'group', name: 'B' },
    ...['a', 'b', 'c', 'd'].map((id, i) => ({ id, type: 'passenger', groupId: 'g', firstName: id, lastName: String(i), ...(id === 'd' ? { price: 0 } : {}) })),
    pay('a', 10000), pay('b', 3000)];
  const db = mk(recs), s = groupStanding(recs[1], '2026-02-10', db);
  assert.equal(s.total, 30000); assert.equal(s.paid, 13000); assert.equal(s.remaining, 17000);
  assert.equal(s.late, 1, 'c has paid nothing and the akontacija is past'); assert.equal(s.overdue, 3000);
  assert.equal(s.done, 2, 'a paid + d gratis'); assert.equal(s.cur, 'EUR');
  const o = overdueSummary('2026-02-10', db);
  assert.equal(o.late, 1); assert.equal(o.amount, 3000); assert.equal(o.groups[0].id, 'g'); assert.equal(o.cur, 'EUR');
  assert.equal(overdueSummary('2026-01-01', db), null, 'nothing overdue → no row at all');
  assert.equal(currencyOf({}), 'RSD'); assert.match(money(250, 'EUR'), /250 €/); assert.match(money(12500, 'RSD'), /12.500 din/);
});

test('overdue payments never count against readiness', async () => {
  assert.equal(healthScore(healthItems({ unserved: [], noRoom: [] })), 100);
  const { readFileSync } = await import('node:fs');
  assert.doesNotMatch(readFileSync('src/health.js', 'utf8'), /payment|payments\.js/, 'the readiness list and score do not know about payments');
});

test('one payment split over several travelers adds up exactly (dinars whole, euro cents)', () => {
  assert.deepEqual(splitEqual(10000, 3), [3334, 3333, 3333]);
  assert.equal(splitEqual(10000, 3).reduce((a, b) => a + b, 0), 10000);
  assert.deepEqual(splitEqual(100, 3, 'EUR'), [33.34, 33.33, 33.33]);
  assert.deepEqual(splitEqual(5, 0), []); assert.deepEqual(splitEqual(-1, 2), []);
});

test('suggestions: overdue first, else the next installment, else what is left', () => {
  const p = { id: 'p' };
  assert.equal(suggestFor(standing(p, G, [], '2026-02-10')), 3000);
  assert.equal(suggestFor(standing(p, G, [pay('p', 3000)], '2026-02-10')), 3000, 'next installment');
  assert.equal(suggestFor(standing(p, G, [pay('p', 10000)], '2026-05-10')), 0);
});

test('"Podeli na N rate": akontacija about a third, last = rest, dates before the trip, whole numbers', () => {
  const r = suggestRates(30000, 3, { from: '2026-01-01', tripDate: '2026-03-01', cur: 'RSD' });
  assert.equal(r.length, 3); assert.equal(r.reduce((x, y) => x + y.amount, 0), 30000); assert.equal(r[0].amount, 9000);
  assert.ok(r.every((x) => Number.isInteger(x.amount))); assert.equal(r[0].date, '2026-01-01'); assert.equal(r.at(-1).date, '2026-02-22', 'a week before departure');
  assert.equal(suggestRates(1000, 1, { from: '2026-01-01', tripDate: '2026-03-01' }).length, 1);
  assert.equal(suggestRates(1000, 99, { from: '2026-01-01' }).length, 8, 'at most 8');
});

test('typed amounts: 12.500, 12 500,50, 5000, nonsense', () => {
  assert.equal(parseAmount('12.500'), 12500); assert.equal(parseAmount('12 500,50'), 12500.5); assert.equal(parseAmount('5000'), 5000);
  assert.equal(parseAmount('12,500.50'), 12500.5); assert.equal(parseAmount('abc'), null); assert.equal(parseAmount(''), null); assert.equal(parseAmount('-5'), null);
});

test('reminder: the teacher gets names and amounts, the parents get a text with no names; nobody late → the next installment; nobody owing → says so', () => {
  const recs = [{ id: 'pln', type: 'plan', name: 'Zlatibor 2026', agency: 'Agencija', agencyPhone: '011 123' }, { ...G, type: 'group', name: '7a', kind: 'school', contact: 'Jelena Petrović' },
    ...[['a', 'Ana', 'Ilić'], ['b', 'Boris', 'Marić'], ['c', 'Cara', 'Savić']].map(([id, f, l]) => ({ id, type: 'passenger', groupId: 'g', firstName: f, lastName: l })), pay('a', 10000), pay('b', 3000)];
  const db = mk(recs), g = recs[1];
  const named = reminderText(g, { names: true, today: '2026-02-10', db });
  assert.match(named, /Jelena Petrović/); assert.match(named, /Cara Savić — 3\.000 din \(rok je bio 1\.2\.\)/); assert.doesNotMatch(named, /Ana Ilić|Boris/, 'only those who are late');
  assert.match(named, /Ukupno: 3\.000 din/);
  const plain = reminderText(g, { names: false, today: '2026-02-10', db });
  assert.doesNotMatch(plain, /Boris|Cara|Ana|Marić|Savić|Ilić/); assert.match(plain, /3\.000 din po putniku/); assert.match(plain, /Poštovani roditelji/);
  const next = reminderItems(g, '2026-01-05', db);
  assert.equal(next.late, false); assert.equal(next.items.length, 2, 'before the first due date: b (next installment) and c (akontacija) owe; a has paid everything');
  assert.deepEqual(next.items.map((x) => x.p.id).sort(), ['b', 'c']);
  assert.equal(reminderText(g, { today: '2026-06-01', db: mk([...recs, pay('b', 7000), pay('c', 10000)]) }), 'Trenutno niko ne duguje — nema šta da se podseća.');
});

test('schema: payment, price, rates and currency validate; a payment needs a real traveler, a positive amount', () => {
  const recs = [{ id: 'g', type: 'group' }, { id: 'p', type: 'passenger' }], look = (id) => recs.find((r) => r.id === id);
  assert.deepEqual(validate('payment', { paxId: 'p', groupId: 'g', kind: 'in', amount: 100, date: '2026-01-01' }, look), []);
  assert.ok(validate('payment', { paxId: 'p', groupId: 'g', kind: 'in', amount: 0 }, look).some((e) => e.field === 'amount'));
  assert.ok(validate('payment', { paxId: 'zz', groupId: 'g', kind: 'in', amount: 5 }, look).some((e) => e.field === 'paxId'));
  assert.ok(validate('payment', { paxId: 'p', groupId: 'g', kind: 'gift', amount: 5 }, look).some((e) => e.field === 'kind'));
  assert.ok(validate('plan', { name: 'x', currency: 'USD' }).some((e) => e.field === 'currency'));
  assert.ok(validate('passenger', { firstName: 'a', lastName: 'b', gender: 'm', age: 5, groupId: 'g', price: -1 }, look).some((e) => e.field === 'price'));
  assert.ok(SCHEMA.group.price && SCHEMA.group.rates);
});

test('payments leave with the traveler: ids of a group\'s or a person\'s records', () => {
  const recs = [pay('a', 1), pay('a', 2), pay('b', 3)], db = mk(recs);
  assert.equal(paymentIdsOf(['a'], db).length, 2); assert.equal(paymentIdsOf(['a', 'b'], db).length, 3); assert.deepEqual(paymentIdsOf([], db), []);
});

test('MONEY NEVER LEAVES THE PLANNER\'S TEAM: no driver / guide / parents link and no document export carries a price or a payment', async () => {
  const src = (await import('node:fs')).readFileSync;
  for (const f of ['src/share.js', 'src/viewer.js', 'src/docs.js', 'src/xlsxw.js', 'src/views/guideui.js', 'src/views/docsui.js', 'src/views/kitchenui.js', 'src/views/copyui.js', 'src/diag.js', 'src/feedback.js', 'src/gemini.js', 'src/reminder.js', 'src/views/tellui.js', 'src/changes.js', 'src/importer.js'].filter((x) => { try { src(x); return true; } catch { return false; } })) {
    assert.doesNotMatch(src(f, 'utf8'), /payments\.js|'payment'|\.price\b|\.rates\b|currency/, `${f} must not read money`);
  }
});

// ---- fixes from the QA / tech-privacy / legal reads (each fails on the code before them) ----
test('FIX: installments typed out of date order keep their dates and amounts (the rest is the LATEST-dated one)', async () => {
  const { orderRates } = await import('../src/payments.js');
  const typed = [{ date: '2026-01-10', amount: 300 }, { date: '2026-02-10', amount: 200 }, { date: '2026-01-20', amount: 0 }];
  const out = orderRates(900, typed);
  assert.deepEqual(out.map((r) => r.date), ['2026-01-10', '2026-01-20', '2026-02-10']);
  assert.deepEqual(schedule({ price: 900, rates: out }).map((r) => r.amount), out.map((r) => r.amount), 'what is saved is what is read');
  assert.equal(out.reduce((x, r) => x + r.amount, 0), 900); assert.equal(out.at(-1).amount, 900 - 300 - 0, 'the latest date takes the rest');
});

test('FIX: suggested installments never fall after the trip (short notice, or the trip already past)', () => {
  for (const tripDate of ['2026-12-04', '2026-11-29', '2026-10-01', '2026-12-05']) {
    const r = suggestRates(30000, 3, { from: '2026-11-29', tripDate });
    assert.ok(r.every((x) => x.date <= (tripDate > '2026-11-29' ? tripDate : '2026-11-29')), `${tripDate}: ${r.map((x) => x.date)}`);
    assert.equal(r.reduce((a, x) => a + x.amount, 0), 30000);
  }
});

test('FIX: a refund can never make "paid" negative (a payment deleted after its refund)', () => {
  const s = standing({ id: 'p' }, G, [pay('p', 3000, { kind: 'refund' })], '2026-05-01');
  assert.ok(s.paid >= 0 && s.remaining <= 10000, JSON.stringify(s));
});

test('FIX: typed amounts — exponent / hex / absurd sizes are refused', () => {
  for (const bad of ['1e3', '0x10', '1e21', '5000000000', 'Infinity', '12abc', '--5']) assert.equal(parseAmount(bad), null, bad);
  assert.equal(parseAmount('100.000.000'), 100000000); assert.equal(parseAmount('999.999.999'), null); // v0.20.1: the limit is the schema's price limit
});

test('FIX: euro cents never show float noise (0.57 stays 0.57)', async () => {
  const { roundTo } = await import('../src/payments.js');
  assert.equal(roundTo(0.57, 'EUR'), 0.57); assert.equal(roundTo(1234.5678, 'EUR'), 1234.57); assert.equal(roundTo(1234.6, 'RSD'), 1235);
  assert.equal(String(roundTo(57 * 0.01, 'EUR')), '0.57');
});

test('FIX: hostile / damaged data from sync or a copy cannot break the screens or the sums', () => {
  const bad = { id: 'g', price: 100, rates: [{ date: ['2026-01-01'], amount: 5 }, null, 'x', { date: '2026-01-05', amount: '50' }, ...Array.from({ length: 200 }, (_, i) => ({ date: `2026-02-${String(1 + (i % 28)).padStart(2, '0')}`, amount: 1 }))] };
  assert.doesNotThrow(() => schedule(bad)); assert.ok(schedule(bad).length <= 8, 'capped');
  const s = standing({ id: 'p' }, G, [pay('p', '3000'), pay('p', NaN), pay('p', 2000)], '2026-05-01');
  assert.equal(s.paid, 2000, 'only real numbers count');
  assert.ok(validate('group', { name: 'g', kind: 'school', rates: [{ date: 'nope', amount: 1 }] }).some((e) => e.field === 'rates'));
  assert.ok(validate('group', { name: 'g', kind: 'school', rates: Array.from({ length: 50 }, () => ({ date: '2026-01-01', amount: 1 })) }).some((e) => e.field === 'rates'));
  assert.deepEqual(validate('group', { name: 'g', kind: 'school', rates: [{ date: '2026-01-01', amount: 1 }] }).filter((e) => e.field === 'rates'), []);
});

test('FIX: payments of a traveler who no longer exists are found (to be swept) — also after a deletion on another device', async () => {
  const { orphanPayments } = await import('../src/payments.js');
  const recs = [{ id: 'a', type: 'passenger' }, { id: 'gone', type: 'passenger', deleted: true }, pay('a', 1), pay('gone', 2), pay('missing', 3)], db = mk(recs);
  assert.deepEqual(orphanPayments(db).map((x) => x.paxId).sort(), ['gone', 'missing']);
});

// ---- fix batch (v0.20.1) ----
test('FIX: an amount the schema would refuse (a price over 100,000,000) is refused when typed', async () => {
  const { parseAmount, MAX_AMOUNT } = await import('../src/payments.js');
  const { validate } = await import('../src/schema.js');
  assert.equal(parseAmount('100000000'), 100000000);
  assert.equal(parseAmount('100000001'), null);
  assert.equal(parseAmount('999999999'), null);
  assert.deepEqual(validate('group', { name: 'x', kind: 'school', planId: 'p', price: MAX_AMOUNT, nights: 1, code: 'AA', order: 0 }, () => null).filter((e) => e.field === 'price'), [], 'the biggest typeable price passes validation');
});

// ---- v0.19.x: a traveler who cancels (otkazao) ----
test('FIX cancelled: full refund of 3000 on a 9000 trip is settled — not "6000 overdue" forever', async () => {
  const { standing, groupStanding, reminderItems, overdueSummary } = await import('../src/payments.js');
  const g = { id: 'g', type: 'group', price: 9000, rates: [{ date: '2020-01-01', amount: 3000 }, { date: '2020-02-01', amount: 0 }] };
  const p = { id: 'p', type: 'passenger', groupId: 'g', firstName: 'A', lastName: 'B', cancelled: '2020-01-20' };
  const pays = [{ paxId: 'p', kind: 'in', amount: 3000 }, { paxId: 'p', kind: 'refund', amount: 3000 }];
  const r = standing(p, g, pays, '2026-01-01');
  assert.equal(r.state, 'cancelled'); assert.equal(r.overdue, 0); assert.equal(r.remaining, 0); assert.equal(r.over, 0);
  const keep = standing({ ...p, kept: 1000 }, g, [{ paxId: 'p', kind: 'in', amount: 3000 }], '2026-01-01');
  assert.deepEqual([keep.state, keep.over, keep.remaining], ['cancelled', 2000, 0], 'paid 3000, kept 1000 → refund 2000');
  const owes = standing({ ...p, kept: 1000 }, g, [], '2026-01-01');
  assert.deepEqual([owes.remaining, owes.overdue, owes.state], [1000, 0, 'cancelled'], 'kept fee not paid yet → owes 1000, never late');
  const db = { all: (t, f) => ({ plan: [], group: [g], passenger: [p], payment: pays.map((x, i) => ({ ...x, id: 'x' + i, groupId: 'g', type: 'payment' })) }[t] || []).filter(f || (() => true)), get: () => null };
  assert.equal(groupStanding(g, '2026-01-01', db).late, 0);
  assert.equal(overdueSummary('2026-01-01', db), null, 'no Pregled row');
  assert.equal(reminderItems(g, '2026-01-01', db).items.length, 0, 'not in the reminder');
  assert.equal(standing({ ...p, cancelled: undefined }, g, pays, '2026-01-01').state === 'cancelled', false, 'reversible');
});
test('FIX cancelled: schema accepts the fields and refuses garbage', async () => {
  const { validate } = await import('../src/schema.js');
  const base = { firstName: 'A', lastName: 'B', gender: 'm', age: 10, groupId: 'g' };
  const look = (x) => () => ({ id: 'g', type: 'group' });
  assert.deepEqual(validate('passenger', { ...base, cancelled: '2026-03-01', kept: 500 }, look()).filter((e) => /cancelled|kept/.test(e.field)), []);
  assert.ok(validate('passenger', { ...base, cancelled: 'x', kept: -5 }, look()).length >= 2);
});

test('FIX cancelled (QA): a refund still to be paid is not "paid" in the group totals; hostile cancelled values do not cancel anyone', async () => {
  const { groupStanding, standing } = await import('../src/payments.js');
  const g = { id: 'g', type: 'group', price: 10000, rates: [{ date: '2020-01-01', amount: 0 }] };
  const A = { id: 'a', type: 'passenger', groupId: 'g', firstName: 'A', lastName: 'A' }, B = { id: 'b', type: 'passenger', groupId: 'g', firstName: 'B', lastName: 'B', cancelled: '2020-01-02', kept: 0 };
  const db = { all: (t, f) => ({ plan: [], group: [g], passenger: [A, B], payment: [{ id: 'x', type: 'payment', paxId: 'b', groupId: 'g', kind: 'in', amount: 10000 }] }[t] || []).filter(f || (() => true)), get: () => null };
  const s = groupStanding(g, '2026-01-01', db);
  assert.equal(s.paid, 0); assert.equal(s.pct, 0); assert.equal(s.refund, 10000);
  for (const bad of ['false', 'x', true, 1]) assert.notEqual(standing({ ...B, cancelled: bad }, g, [], '2026-01-01').state, 'cancelled', String(bad));
});
