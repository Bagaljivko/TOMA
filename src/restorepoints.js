// N9l — restore points. A snapshot of the whole plan is kept ON THIS DEVICE (a separate IndexedDB behind store.js, one per space) before anything that could change a lot
// at once, and at least once a day; the last 10 are kept, and the total size is capped. "Podešavanja › Napredno › Tačke vraćanja" lists them with "Vrati", which asks first,
// and a restore takes a snapshot of the state it replaces — so restoring is itself undoable. Snapshots never sync and never leave the device (this file imports no Drive or sync code).
import * as store from './store.js';

export const KEEP = 10, BUDGET_BYTES = 24e6, DAY_MS = 864e5, BULK_CHANGES = 20;
const QUOTA = { daily: 4, 'before-sync': 4, other: 2 }; // 4 + 4 + 2 = KEEP: a busy afternoon of big pulls can never push yesterday's daily copy out
const klass = (r) => (r === 'daily' || r === 'before-sync' ? r : 'other');
const uid = () => 'rp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const meta = ({ records, ...m }) => m;
const sigOf = (recs) => recs.length + ':' + recs.reduce((a, r) => (String(r.rev) > a ? String(r.rev) : a), '');

/** deps (tests replace them): { dump(), snap: { put, get, del, all }, restoreTo(records), mark(now) }. */
export function createRestorePoints(deps) {
  const { dump, snap: { put: snapPut, get: snapGet, del: snapDel, all: snapAll }, restoreTo, mark = () => {} } = deps;
  /** Save a snapshot of the live plan. reason: 'daily' | 'before-sync' | 'before-restore'. → its metadata, or null when there is nothing to keep / nothing new. */
  async function takeSnapshot(reason, { now = Date.now(), force = false, why = {} } = {}) {
    const recs = JSON.parse(JSON.stringify(dump())), live = recs.filter((r) => !r.deleted);
    if (!live.length && !force) { why.skip = 'empty'; return null; } // nothing worth keeping (a forced one — before a restore — is kept even when everything was deleted, so the restore can be undone)
    const sig = sigOf(recs), all = (await snapAll()).sort((a, b) => b.at - a.at);
    if (!force && all[0]?.sig === sig) { why.skip = 'same'; return null; } // nothing changed since the newest one: no second copy of the same data (the newest copy already holds this state)
    const counts = {}; for (const r of live) counts[r.type] = (counts[r.type] || 0) + 1;
    const rec = { id: uid(), at: now, reason, total: live.length, counts, sig, bytes: JSON.stringify(recs).length, records: recs };
    if (!(await snapPut(rec.id, rec))) { why.skip = 'failed'; return null; }
    await prune();
    try { mark(now); } catch { /* bookkeeping only */ }
    return meta(rec);
  }
  /** Newest first, without the records. */
  const listSnapshots = async () => (await snapAll()).sort((a, b) => b.at - a.at).map(meta);
  /** Keep the newest `keep`, then drop the oldest until the total fits the budget (the newest always stays). */
  async function prune({ keep = KEEP, budget = BUDGET_BYTES } = {}) {
    const all = (await snapAll()).sort((a, b) => b.at - a.at), seen = {}, kept = [];
    for (const x of all) { const k = klass(x.reason); seen[k] = (seen[k] || 0) + 1; if (seen[k] <= QUOTA[k] && kept.length < keep) kept.push(x); else await snapDel(x.id); }
    let size = kept.reduce((a, x) => a + (x.bytes || 0), 0);
    while (kept.length > 1 && size > budget) { const old = kept.pop(); size -= old.bytes || 0; await snapDel(old.id); }
  }
  /** At least once a day: called at launch and every hour while the app is open. */
  async function dailySnapshot({ now = Date.now() } = {}) {
    const all = await snapAll(); const last = all.reduce((a, x) => Math.max(a, x.at || 0), 0);
    if (last && now - last < DAY_MS) return null;
    return takeSnapshot('daily', { now });
  }
  /** Put the plan back to a snapshot. The state it replaces is kept first (→ undoId), so "Poništi" can come back. → { restored, undoId } */
  async function restoreSnapshot(id) {
    const rec = await snapGet(id); if (!rec?.records) throw new Error('no such restore point');
    const before = await takeSnapshot('before-restore', { force: true });
    if (!before) throw new Error('no safety copy'); // the confirm promises the current state is kept first: if it cannot be kept (storage full), nothing is restored
    const restored = restoreTo(rec.records);
    return { restored, undoId: before?.id || null };
  }
  return { takeSnapshot, listSnapshots, prune, dailySnapshot, restoreSnapshot };
}

const real = createRestorePoints({ dump: () => store.dump().filter((r) => !store.isSample(r)), snap: { put: store.snapPut, get: store.snapGet, del: store.snapDel, all: store.snapAll }, restoreTo: (r) => store.restoreTo(r), mark: (now) => store.local.set('rp-last', now) });
export const { takeSnapshot, listSnapshots, prune, dailySnapshot, restoreSnapshot } = real;
/** Every erase of personal data (a traveler, the contacts, the hotel catalogue, a full reset) also clears this space's restore points: they hold a copy of what was just erased. */
export const clearAllSnapshots = () => store.snapClear();
