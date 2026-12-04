// Uplate (plan 6.7): who owes what for the trip, what was paid, what is overdue — the planner's own record, "evidencija, nije račun".
// Money never leaves the planner's team: nothing here is read by share.js (driver / guide / parent links) or by the document exports.
//
// Data (all through store.js):
//   plan.currency            'RSD' | 'EUR' — one currency per trip
//   group.price              price per person (a number; empty = not set yet)
//   group.rates              installments [{ date: 'YYYY-MM-DD', amount }] — the first one is the akontacija; the LAST one is always
//                            "the rest" (price minus the others), so it is not typed and the sum always equals the price
//   passenger.price          own price for this traveler (0 = gratis); empty = the group's price. The group's installments are scaled to it.
//   payment                  { paxId, groupId, kind: 'in' | 'refund', amount > 0, date, note, batch } — one record per traveler;
//                            one payment for several travelers = several records sharing a batch id
// Pure functions over plain data (db = { all, get }) — unit-tested; the screens are in views/payui.js.
import { all, get } from './store.js';
import { t, getLang } from './i18n.js';

export const CURRENCIES = ['RSD', 'EUR'];
export const MAX_RATES = 8;
export const MAX_AMOUNT = 100000000; // the schema's limit for a price (schema.js) — a typed amount never goes above what validation accepts
const real = (x) => x && isNum(x.amount) && x.amount >= 0; // a payment from sync / a copy with a string or NaN amount counts for nothing
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
/** Round to the currency's smallest unit — whole dinars, euro cents — without float noise (0.57 stays 0.57). */
export const roundTo = (n, cur = 'RSD') => (cur === 'EUR' ? Math.round((n + Number.EPSILON) * 100) / 100 : Math.round(n));
export const todayIso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const currencyOf = (plan) => (CURRENCIES.includes(plan?.currency) ? plan.currency : 'RSD');
/** 12.500 din · 250 € — whole numbers stay whole, euros keep cents only when there are some. */
export function money(n, cur = 'RSD') {
  const v = isNum(n) ? n : 0, nf = new Intl.NumberFormat(getLang() === 'en' ? 'en-GB' : 'sr-Latn-RS', { maximumFractionDigits: 2, minimumFractionDigits: 0 });
  return cur === 'EUR' ? `${nf.format(v)} €` : `${nf.format(v)} ${getLang() === 'en' ? 'RSD' : 'din'}`;
}
/** The smallest unit a payment can be split in: whole dinars, euro cents. */
export const unitOf = (cur) => (cur === 'EUR' ? 0.01 : 1);

/** Typed text → number ('12.500', '12 500,50', '5000') or null. */
export function parseAmount(s) {
  let x = String(s ?? '').trim().replace(/\s/g, '');
  if (!x || !/^[\d.,]+$/.test(x)) return null; // digits and separators only — no 1e3, 0x10, Infinity
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(x)) x = x.replace(/\./g, '').replace(',', '.'); // 12.500 or 1.250.000,50
  else if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(x)) x = x.replace(/,/g, ''); // 12,500.50
  else x = x.replace(',', '.');
  const n = Number(x);
  return Number.isFinite(n) && n >= 0 && n <= MAX_AMOUNT ? n : null;
}

/**
 * The group's installments with the last one filled in as the rest. Sorted by date. No price → [].
 * An amount typed beyond the price is cut to what is left (the rest never goes below 0).
 */
export function schedule(group) {
  const price = group?.price;
  if (!isNum(price) || price < 0) return [];
  const rates = (Array.isArray(group.rates) ? group.rates : []).filter((r) => r && typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, MAX_RATES);
  if (!rates.length) return [];
  let left = price;
  return rates.map((r, i) => {
    const last = i === rates.length - 1, amount = last ? left : Math.min(left, Math.max(0, isNum(r.amount) ? r.amount : 0));
    left = r2(left - amount);
    return { i, date: r.date, amount: r2(amount), last };
  });
}

/**
 * What 'Cena i rate' saves: rows sorted by date, the LATEST one is the rest (price minus the others), so what is saved is exactly
 * what schedule() reads back — whatever order the rows were typed in.
 */
export function orderRates(price, rows) {
  const sorted = (rows || []).filter((r) => r && typeof r.date === 'string').map((r) => ({ date: r.date, amount: isNum(r.amount) ? Math.max(0, r.amount) : 0 })).sort((a, b) => a.date.localeCompare(b.date)).slice(0, MAX_RATES);
  const typed = sorted.slice(0, -1).reduce((x, r) => x + r.amount, 0);
  return sorted.map((r, i) => (i === sorted.length - 1 ? { date: r.date, amount: Math.max(0, r2(price - typed)) } : r));
}

/** Payments whose traveler is gone (deleted here or on another device at the same time) — swept so no money data outlives its traveler. */
export const orphanPayments = (db = { all, get }) => db.all('payment').filter((x) => !db.get(x.paxId));

/** The traveler's price: own price (0 = gratis) or the group's; null when none is set. */
export function priceOf(p, group) {
  if (isNum(p?.price) && p.price >= 0) return p.price;
  return isNum(group?.price) ? group.price : null;
}

/** The traveler's own installments: the group's, scaled to the traveler's price (gratis → none). The last one absorbs rounding. */
export function plannedFor(p, group, cur = 'RSD') {
  const price = priceOf(p, group), sch = schedule(group);
  if (!isNum(price) || price <= 0 || !sch.length) return [];
  const f = group.price > 0 ? price / group.price : 1, u = unitOf(cur);
  let left = price;
  return sch.map((r, i) => {
    const last = i === sch.length - 1, amount = last ? left : Math.min(left, Math.round((r.amount * f) / u) * u);
    left = r2(left - amount);
    return { date: r.date, amount: r2(amount), last: i === sch.length - 1, first: i === 0 };
  });
}

/**
 * Where one traveler stands today. payments = that traveler's records.
 * paid = money in minus refunds; remaining = price − paid (never below 0; an overpayment shows as `over`);
 * overdue = what the installments dated BEFORE today add up to, minus what was paid; next = the first installment not covered yet.
 * state: 'noprice' (no price set) · 'free' · 'paid' · 'late' · 'open' · 'cancelled' (otkazao: the price becomes what the agency KEEPS; balance = kept − paid,
 * so it is never late, never reminded; `over` is what is to be refunded, `remaining` what is still owed of the kept amount)
 */
export function standing(p, group, payments = [], today = todayIso(), cur = 'RSD') {
  const cancelled = typeof p?.cancelled === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.cancelled), price = cancelled ? (isNum(p.kept) && p.kept >= 0 ? p.kept : 0) : priceOf(p, group), mine = payments.filter((x) => x.paxId === p.id && real(x));
  const inn = mine.filter((x) => x.kind !== 'refund').reduce((s, x) => s + x.amount, 0), back = mine.filter((x) => x.kind === 'refund').reduce((s, x) => s + x.amount, 0);
  const paid = Math.max(0, r2(inn - back)); // a refund alone (its payment deleted) never makes 'paid' negative
  const out = { price, paid, in: r2(inn), refunded: r2(back), remaining: 0, over: 0, overdue: 0, next: null, lateSince: null, state: 'noprice' };
  if (!isNum(price)) return out;
  out.remaining = Math.max(0, r2(price - paid)); out.over = Math.max(0, r2(paid - price));
  if (cancelled) { out.state = 'cancelled'; out.cancelledOn = p.cancelled; return out; }
  if (price === 0) { out.state = 'free'; return out; } // gratis
  const plan = plannedFor(p, group, cur);
  let cum = 0, dueCum = 0;
  for (const r of plan) {
    cum = r2(cum + r.amount);
    if (r.date < today) dueCum = cum;
    if (!out.next && cum > paid + 1e-9) out.next = { date: r.date, amount: r2(cum - paid), cum, first: r.first, last: r.last };
    if (!out.lateSince && r.date < today && cum > paid + 1e-9) out.lateSince = r.date;
  }
  out.overdue = Math.max(0, r2(dueCum - paid));
  out.state = out.remaining <= 0 ? 'paid' : out.overdue > 0 ? 'late' : 'open';
  return out;
}

/** The whole group: totals and one row per traveler. */
export function groupStanding(g, today = todayIso(), db = { all, get }) {
  const cur = currencyOf(db.all('plan')[0]), pay = db.all('payment', (x) => x.groupId === g.id);
  const rows = db.all('passenger', (p) => p.groupId === g.id).map((p) => ({ p, ...standing(p, g, pay.filter((x) => x.paxId === p.id), today, cur) }));
  rows.sort((a, b) => `${a.p.lastName} ${a.p.firstName}`.localeCompare(`${b.p.lastName} ${b.p.firstName}`));
  const priced = rows.filter((r) => r.state !== 'noprice'), sum = (k) => r2(priced.reduce((s, r) => s + r[k], 0));
  const counted = (r) => (r.state === 'cancelled' ? Math.min(r.paid, r.price) : r.paid); // money to be refunded is not 'paid' towards the trip
  const total = sum('price'), paid = r2(priced.reduce((x, r) => x + counted(r), 0)), refund = r2(rows.reduce((x, r) => x + (r.state === 'cancelled' ? r.over : 0), 0));
  return { rows, cur, refund, hasPrice: isNum(g.price) || rows.some((r) => r.state !== 'noprice'), total, paid, remaining: sum('remaining'), overdue: sum('overdue'),
    late: rows.filter((r) => r.state === 'late').length, open: rows.filter((r) => r.state === 'open').length, done: rows.filter((r) => r.state === 'paid' || r.state === 'free').length,
    pct: total > 0 ? Math.max(0, Math.min(100, Math.round((paid / total) * 100))) : 0, noPrice: rows.filter((r) => r.state === 'noprice').length };
}

/** For Pregled: only what is overdue → { groups: [{ id, name, late, amount }], late, amount, cur } or null. It never counts against readiness. */
export function overdueSummary(today = todayIso(), db = { all, get }) {
  const groups = [];
  for (const g of db.all('group')) {
    const s = groupStanding(g, today, db);
    if (s.late) groups.push({ id: g.id, name: g.name, late: s.late, amount: s.overdue });
  }
  if (!groups.length) return null;
  return { groups, late: groups.reduce((x, g) => x + g.late, 0), amount: r2(groups.reduce((x, g) => x + g.amount, 0)), cur: currencyOf(db.all('plan')[0]) };
}

/** The payment records of these travelers — removed together with them (deleting a group, erasing a traveler). */
export const paymentIdsOf = (paxIds, db = { all, get }) => { const set = new Set(paxIds); return db.all('payment', (x) => set.has(x.paxId)).map((x) => x.id); };

/** One total split over several travelers so the parts add up exactly (the remainder goes to the first ones). */
export function splitEqual(total, n, cur = 'RSD') {
  if (!(n > 0) || !isNum(total) || total < 0) return [];
  const u = unitOf(cur), units = Math.round(total / u), base = Math.floor(units / n), extra = units - base * n;
  return Array.from({ length: n }, (_, i) => r2((base + (i < extra ? 1 : 0)) * u));
}

/** What to suggest for a traveler: what is overdue, else the next installment, else what is left. 0 when nothing is owed. */
export const suggestFor = (st) => (st.state === 'late' ? st.overdue : st.next ? st.next.amount : st.remaining);

/**
 * "Podeli na N rate": the first (akontacija) is about a third of the price, the rest even; dates are spread from `from` to a week
 * before the trip (or evenly month by month when there is no date). Amounts are whole dinars / euro cents; the last row is the rest.
 */
export function suggestRates(price, n, { from = todayIso(), tripDate = '', cur = 'RSD' } = {}) {
  n = Math.max(1, Math.min(MAX_RATES, Math.round(n) || 1));
  const day = (iso) => new Date(iso + 'T12:00:00Z').getTime(), iso = (ms) => new Date(ms).toISOString().slice(0, 10);
  const start = day(from), trip = tripDate ? day(tripDate) : null;
  // every date falls on or before the trip: a week before it when there is time, else on the trip day, else (trip past) today
  const end = trip == null ? start + 30 * 864e5 * (n - 1) : trip - 7 * 864e5 > start ? trip - 7 * 864e5 : Math.max(start, trip);
  const u = unitOf(cur);
  let first = n === 1 ? price : roundTo(price * (n === 2 ? 0.4 : 0.3), cur);
  const parts = [first, ...splitEqual(price - first, n - 1, cur)];
  return parts.map((amount, i) => ({ date: iso(n === 1 ? end : start + ((end - start) * i) / (n - 1)), amount }));
}

// ---------------- Podsetnik za uplatu ----------------
const dm = (d) => (d ? `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.` : ''); // 1.2.

/** Who to remind and for how much: the overdue travelers; when nobody is late, those who still owe the next installment. */
export function reminderItems(g, today = todayIso(), db = { all, get }) {
  const s = groupStanding(g, today, db), late = s.rows.filter((r) => r.state === 'late');
  if (late.length) return { late: true, cur: s.cur, items: late.map((r) => ({ p: r.p, amount: r.overdue, date: r.lateSince })) };
  const open = s.rows.filter((r) => r.state === 'open' && r.next);
  return { late: false, cur: s.cur, items: open.map((r) => ({ p: r.p, amount: r.next.amount, date: r.next.date })) };
}

/**
 * The text the planner sends by hand. withNames: one message for the contact person (a teacher) with every name and amount;
 * without: one text for the parents' group with no names and no per-person amounts except the common rate.
 */
export function reminderText(g, { names = true, today = todayIso(), db = { all, get } } = {}) {
  const plan = db.all('plan')[0] || {}, { late, cur, items } = reminderItems(g, today, db);
  const L = [], trip = plan.name || g.name;
  if (!items.length) return t('pay.rem.none');
  const total = r2(items.reduce((s, x) => s + x.amount, 0)), full = (p) => `${p.firstName} ${p.lastName}`.trim();
  if (names) {
    L.push(t(g.contact ? 'pay.rem.hiNamed' : 'pay.rem.hi', { name: g.contact || '' }).replace(/\s+,/, ','), '');
    L.push(t(late ? 'pay.rem.lateNames' : 'pay.rem.nextNames', { trip, group: g.name }), '');
    for (const x of items) L.push(`• ${full(x.p)} — ${money(x.amount, cur)}${x.date ? ` (${t(late ? 'pay.rem.since' : 'pay.rem.until', { d: dm(x.date) })})` : ''}`);
    L.push('', t('pay.rem.total', { sum: money(total, cur) }));
  } else {
    const same = items.every((x) => x.amount === items[0].amount && x.date === items[0].date), x0 = items[0];
    L.push(t(g.kind === 'school' ? 'pay.rem.hiParents' : 'pay.rem.hiAll'), '');
    if (same) L.push(t(late ? 'pay.rem.lateOne' : 'pay.rem.nextOne', { trip, amount: money(x0.amount, cur), d: dm(x0.date) }));
    else L.push(t(late ? 'pay.rem.lateMany' : 'pay.rem.nextMany', { trip }));
    L.push('', t('pay.rem.already'));
  }
  const ag = [plan.agency, plan.agencyPhone].filter(Boolean).join(', ');
  L.push('', t('pay.rem.thanks'));
  if (ag) L.push(t('rem.agency', { a: ag }));
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
