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
  for (const f of ['src/share.js', 'src/viewer.js', 'src/docs.js', 'src/xlsxw.js', 'src/views/guideui.js', 'src/views/docsui.js', 'src/views/kitchenui.js', 'src/views/copyui.js'].filter((x) => { try { src(x); return true; } catch { return false; } })) {
    assert.doesNotMatch(src(f, 'utf8'), /payments\.js|'payment'|\.price\b|\.rates\b|currency/, `${f} must not read money`);
  }
});
