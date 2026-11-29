// Koga obavestiti (plan 6.8): after the planner has sent something — a driver's sheet, the parents' link, the guide's list —
// the plan can change. This lists who holds an out-of-date version, from the fingerprints TOMA stored when it was sent.
// Pure: the screens pass in how to compute today's fingerprint (db = { all, get }, fns = { driverSig, parentsStale, guideStale }).
import { all, get } from './store.js';

/**
 * → [{ kind: 'driver' | 'back' | 'guide' | 'parents', id, legId?, name, sub, at }] — drivers first, then guides, then parents.
 * Only what was SENT counts (a stored fingerprint): a sheet never sent is not "out of date", it is just not sent yet.
 * A vehicle that was sent a sheet and has no route any more (driverSig → null) is listed as `cancelled`: its driver still holds a sheet
 * for a trip they are no longer on — silence would be the dangerous answer.
 */
export const NEVER = 'never'; // sentSig after the FORMER driver was told he is off: nobody holds a sheet for this vehicle yet
const cur = (v) => v?.driverId || null;
/** Former drivers who still hold a stale sheet and have not been told: the `sentOld` list plus whoever the last send went to when that is not the current driver. */
export function formerHolders(rec, v) {
  const ids = new Set(Array.isArray(rec.sentOld) ? rec.sentOld : rec.sentOld ? [rec.sentOld] : []);
  if (rec.sentTo && rec.sentSig !== NEVER) ids.add(rec.sentTo);
  ids.delete(cur(v));
  return [...ids];
}
const holdsNow = (rec, v) => !!rec.sentSig && rec.sentSig !== NEVER && (!rec.sentTo || rec.sentTo === cur(v)); // the CURRENT driver holds a sheet (a sheet sent before sentTo existed, or with no driver, counts as theirs)
const CLEAR = { sentSig: null, sentAt: null, sentTo: null, sentOld: null };
/** The patch to store when a sheet is sent / marked sent to the vehicle's CURRENT driver — sig, time and holder are written together; former holders not yet told stay listed. */
export const sentPatch = (rec, v, sig, now = Date.now()) => ({ sentSig: sig, sentAt: now, sentTo: cur(v), sentOld: formerHolders(rec, v) });
/**
 * 'Obavešten telefonom'. role 'old' = a replaced driver told he is off (holderId says which one), 'new' = the current driver.
 * A sheet whose route is gone (sig null) is forgotten once nobody is left to tell.
 */
export function toldPatch(rec, v, sig, role, now = Date.now(), holderId = null) {
  const pend = formerHolders(rec, v);
  let next;
  if (role === 'old') {
    const id = holderId && pend.includes(holderId) ? holderId : pend[0];
    next = { sentOld: pend.filter((x) => x !== id) };
    if (id && id === rec.sentTo && rec.sentSig !== NEVER) Object.assign(next, { sentSig: NEVER, sentAt: null, sentTo: cur(v) }); // the last send went to him; the current driver was sent nothing
  } else next = sig == null ? { sentSig: NEVER, sentAt: null, sentTo: cur(v), sentOld: pend } : sentPatch(rec, v, sig, now);
  const merged = { ...rec, ...next };
  if (sig == null && !formerHolders(merged, v).length && !holdsNow(merged, v)) return CLEAR; // nothing left to tell about a cancelled sheet
  return next;
}
/** Is a send to this vehicle's driver a CHANGE (a re-send to the person who already holds an older version)? A replacement driver's first message is not. */
export const isChange = (rec, v, sig) => !!rec?.sentSig && rec.sentSig !== NEVER && rec.sentSig !== sig && (!rec.sentTo || rec.sentTo === cur(v));

export function tellItems(fns, db = { all, get }) {
  const out = [];
  const drv = (v) => (v?.driverId ? db.get(v.driverId) : null);
  // one vehicle or return leg → the rows it makes. A driver replaced after sending: the OLD person still holds the stale sheet and is
  // off the trip (told "cancelled"); the NEW one has never been sent anything.
  const rows = (rec, v, kind, legId) => {
    const now = fns.driverSig(v.id, legId ? rec : null), at = Number(rec.sentAt) || 0, base = { kind, id: v.id, ...(legId ? { legId } : {}), sub: v.name };
    const name = drv(v)?.name || v.driver || v.name, holds = holdsNow(rec, v);
    const out = formerHolders(rec, v).map((id) => db.get(id)).filter(Boolean).map((h) => ({ ...base, name: h.name, at, cancelled: true, replaced: true, role: 'old', holder: h.id })); // the OLD people hold stale sheets and are off the trip
    if (now == null) return holds ? [...out, { ...base, name, at, cancelled: true, role: 'new' }] : out; // the route is gone: whoever holds a sheet is told it is cancelled
    if (!holds) out.push({ ...base, name, role: 'new', at: 0 }); // the current driver was sent nothing (replaced, or the former one was told)
    else if (now !== rec.sentSig) out.push({ ...base, name, role: 'new', at });
    return out;
  };
  for (const v of db.all('vehicle')) if (v.sentSig) out.push(...rows(v, v, 'driver', null));
  for (const l of db.all('leg', (x) => x.kind === 'back' && x.sentSig)) { const v = db.get(l.vehicleId); if (v) out.push(...rows(l, v, 'back', l.id)); }
  const groups = db.all('group');
  for (const g of groups) if (g.guideLink && fns.guideStale(g)) out.push({ kind: 'guide', id: g.id, name: db.get(g.guideId)?.name || g.name, sub: g.name, at: Number(g.guideLink.at) || 0 });
  for (const g of groups) if (g.parentsLinkSig && fns.parentsStale(g)) out.push({ kind: 'parents', id: g.id, name: g.name, sub: '', at: Number(g.parentsLinkAt) || 0 });
  const rank = { driver: 0, back: 1, guide: 2, parents: 3 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
}
