// Agency analytics (N10) — numbers across the agency's trips, from what TOMA already knows. Pure functions; the page is
// src/views/analyticsui.js. Rules (agents, 2026-11-30): money is never added across currencies (RSD and EUR stay apart);
// there are no costs in TOMA, so no margin; no names of travelers anywhere; an archived trip whose travelers were removed
// still counts, through the summary written when it was archived (plan.summary — an ordinary field of the plan record).
import { tripBuckets, getAny, trips } from './store.js';
import { groupStanding, currencyOf, todayIso, roundTo } from './payments.js';

const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (list, f) => r2(list.reduce((s, x) => s + f(x), 0));

/** A store view limited to one trip: what payments.js reads (all / get), with all('plan') = that trip. */
export function tripDb(id, buckets = tripBuckets()) {
  const mine = buckets.get(id);
  return {
    all: (type, f) => (type === 'plan' ? [getAny(id)].filter(Boolean) : (mine?.get(type) || []).filter((r) => !f || f(r))),
    get: getAny,
  };
}

/** One trip's figures, worked out from its live records. `late` / `overdue` depend on today. */
export function liveFigures(plan, db = tripDb(plan.id), today = todayIso()) {
  const cur = currencyOf(plan), groups = db.all('group');
  const st = groups.map((g) => groupStanding(g, today, db)), rows = st.flatMap((s) => s.rows);
  const cancelled = rows.filter((r) => r.state === 'cancelled'), free = rows.filter((r) => r.state === 'free');
  const seats = sum(db.all('vehicle'), (v) => (Number(v.seats) > 0 ? Number(v.seats) : 0));
  const travelers = rows.length - cancelled.length;
  return {
    id: plan.id, name: plan.name || '', date: plan.date || '', back: plan.returnDate || plan.date || '', cur, archived: !!plan.archived, snap: false,
    groups: groups.length, travelers, gratis: free.length, cancelled: cancelled.length, noPrice: rows.filter((r) => r.state === 'noprice').length,
    planned: sum(st, (s) => s.total), paid: sum(st, (s) => s.paid), outstanding: sum(st, (s) => s.remaining),
    received: sum(rows, (r) => r.in), refunded: sum(rows, (r) => r.refunded), // per existing traveler, through the same filter as the Uplate screen
    kept: sum(cancelled, (r) => r.price || 0), toRefund: sum(st, (s) => s.refund),
    late: plan.archived ? 0 : st.reduce((n, s) => n + s.late, 0), overdue: plan.archived ? 0 : sum(st, (s) => s.overdue), // lateness is a fact of today: an archived trip never shows it
    seats, empty: seats > 0 ? Math.max(0, seats - travelers) : null,
  };
}

/** What is written into plan.summary when a trip is archived (no late figures: lateness is not a fact of that day). */
export function summaryOf(f, today = todayIso()) {
  const { id, name, date, back, archived, snap, late, overdue, ...rest } = f;
  return { v: 1, at: today, ...rest };
}
/** What archiving writes: the new figures — unless there is nothing left to count and an earlier summary exists (travelers erased after a restore), then that one stays. */
export function nextSummary(plan, live, today = todayIso()) {
  const empty = !live.travelers && !live.received && !live.planned;
  return empty && plan.summary && typeof plan.summary === 'object' ? plan.summary : summaryOf(live, today);
}
const FIELDS = ['groups', 'travelers', 'gratis', 'cancelled', 'noPrice', 'planned', 'paid', 'outstanding', 'received', 'refunded', 'kept', 'toRefund', 'seats'];
/** Read a summary back, defensively (it may come from sync / another version). */
export function fromSummary(plan, s) {
  if (!s || typeof s !== 'object') return null;
  const n = (k) => (Number.isFinite(s[k]) && s[k] >= 0 && s[k] < 1e10 ? s[k] : 0);
  const f = { id: plan.id, name: plan.name || '', date: plan.date || '', back: plan.returnDate || plan.date || '', cur: currencyOf(plan), archived: true, snap: true, asOf: typeof s.at === 'string' ? s.at : '', late: 0, overdue: 0 };
  for (const k of FIELDS) f[k] = n(k);
  f.empty = f.seats > 0 ? Math.max(0, f.seats - f.travelers) : null;
  return f;
}

/** The trip as the page shows it: live rows when there are any, else the summary kept at archive time. */
export function figuresOf(plan, today = todayIso(), db = tripDb(plan.id)) {
  const live = liveFigures(plan, db, today);
  if (plan.archived && !live.travelers && !live.received && plan.summary) return fromSummary(plan, plan.summary) || live; // the rows are gone (groups may remain): the summary is the truth
  return live;
}

/** Season of a trip = the year of its departure ('' = no date). A trip over New Year belongs to the season it starts in. */
export const seasonOf = (plan) => (/^\d{4}-\d{2}-\d{2}$/.test(plan?.date || '') ? plan.date.slice(0, 4) : '');

/** Totals per currency for a list of figures — RSD and EUR are separate blocks, never one number. */
export function totals(list) {
  const by = new Map();
  for (const f of list) {
    const t = by.get(f.cur) || { cur: f.cur, trips: 0, travelers: 0, planned: 0, paid: 0, outstanding: 0, refunded: 0, kept: 0, late: 0, overdue: 0, cancelled: 0, gratis: 0, noPriceTravelers: 0, seats: 0, empty: 0, seated: 0 };
    t.trips++; t.travelers += f.travelers; t.cancelled += f.cancelled; t.gratis += f.gratis; t.late += f.late;
    for (const k of ['planned', 'paid', 'outstanding', 'refunded', 'kept', 'overdue']) t[k] = r2(t[k] + f[k]);
    t.noPriceTravelers += f.noPrice;
    if (f.seats > 0) { t.seats += f.seats; t.seated += f.travelers; t.empty += f.empty; }
    by.set(f.cur, t);
  }
  return [...by.values()].sort((a, b) => a.cur.localeCompare(b.cur));
}

/** Every trip of the agency (active and archived) as figures, newest departure first, undated last. */
export function allFigures(today = todayIso()) {
  const buckets = tripBuckets(); // one pass over everything, then each trip reads its own bucket
  return trips().map((p) => ({ plan: p, f: figuresOf(p, today, tripDb(p.id, buckets)) }))
    .sort((a, b) => (b.plan.date || '').localeCompare(a.plan.date || '') || String(a.plan.name).localeCompare(String(b.plan.name)));
}

/** One row per trip for the accountant — one sheet per currency, no traveler names, no total across currencies. */
export const EXPORT_COLUMNS = ['trip', 'from', 'to', 'cur', 'pax', 'gratis', 'cancelled', 'planned', 'paid', 'received', 'refunded', 'toRefund', 'left', 'kept', 'state'];
export function exportRows(list, labels = {}) {
  const by = new Map();
  for (const f of list) { const a = by.get(f.cur) || []; a.push([f.name, f.date, f.back, f.cur, f.travelers, f.gratis, f.cancelled, f.planned, f.paid, f.received, f.refunded, f.toRefund, f.outstanding, f.kept, f.archived ? labels.archived || 'archived' : labels.active || 'active']); by.set(f.cur, a); }
  return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}
export { roundTo };

// ---- archive / restore with the summary (the store's setArchived is the primitive) ----
import { update, currentTripId, allTrips, tripOf, removeMany } from './store.js';
import { eraseRecs, nudgeRecs } from './recs.js';
import { sweepTranscripts } from './transcripts.js';
/** Archive: the figures of the day are kept in plan.summary, so the trip still counts after its travelers' data is cleared. */
/** Both answer whether it really happened, so a caller never says "archived" after a refused write. */
export function archiveTrip(id) {
  const p = getAny(id), ok = !!p && update(id, { archived: true, archivedAt: Date.now(), summary: nextSummary(p, liveFigures(p)) })?.archived === true;
  if (ok) { const gone = allTrips('note', (x) => x.kind === 'field').filter((x) => tripOf(x.id) === id).map((x) => x.id); if (gone.length) removeMany(gone, { force: true }); } // V1b: the guide's notes from the road leave with the trip (what they said is not kept after the trip)
  if (ok) sweepTranscripts().catch(() => {}); // the kept call texts of an archived trip go (they never outlive the recordings)
  if (ok) eraseRecs({ trip: id }).then(nudgeRecs, () => {}); // VA: the recordings of an archived trip go to the Drive trash (and any still waiting on this phone are dropped)
  return ok;
}
/** The summary stays (it is only read while the rows are gone), so erasing travelers after a restore and archiving again keeps the trip's figures. */
export function restoreTrip(id) { return update(id, { archived: false, archivedAt: 0 })?.archived === false; }
/** After a payment (or traveler) changed in an ARCHIVED trip that still has its rows: bring its summary up to date. Local changes only. */
export function refreshSummaries() {
  if (!trips().some((p) => p.archived)) return;
  const buckets = tripBuckets();
  for (const p of trips()) {
    if (!p.archived) continue;
    const f = liveFigures(p, tripDb(p.id, buckets));
    if (!f.travelers && !f.received) continue; // rows gone: the summary is all that is left, never touch it
    const next = summaryOf(f), { at, ...a } = next, { at: _x, ...b } = p.summary || {};
    if (JSON.stringify(a) !== JSON.stringify(b)) update(p.id, { summary: next });
  }
}
export { currentTripId };
