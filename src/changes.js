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
export function tellItems(fns, db = { all, get }) {
  const out = [];
  const drv = (v) => (v?.driverId ? db.get(v.driverId) : null);
  // one vehicle or return leg → the rows it makes. A driver replaced after sending: the OLD person still holds the stale sheet and is
  // off the trip (told "cancelled"); the NEW one has never been sent anything.
  const rows = (rec, v, kind, legId) => {
    const now = fns.driverSig(v.id, legId ? rec : null), at = Number(rec.sentAt) || 0, base = { kind, id: v.id, ...(legId ? { legId } : {}), sub: v.name };
    const holder = rec.sentTo && rec.sentTo !== v.driverId ? db.get(rec.sentTo) : null;
    if (holder) return [{ ...base, name: holder.name, at, cancelled: true, replaced: true }, ...(now == null ? [] : [{ ...base, name: drv(v)?.name || v.name, at: 0 }])];
    if (now != null && now === rec.sentSig) return [];
    return [{ ...base, name: drv(v)?.name || v.driver || v.name, at, ...(now == null ? { cancelled: true } : {}) }];
  };
  for (const v of db.all('vehicle')) if (v.sentSig) out.push(...rows(v, v, 'driver', null));
  for (const l of db.all('leg', (x) => x.kind === 'back' && x.sentSig)) { const v = db.get(l.vehicleId); if (v) out.push(...rows(l, v, 'back', l.id)); }
  const groups = db.all('group');
  for (const g of groups) if (g.guideLink && fns.guideStale(g)) out.push({ kind: 'guide', id: g.id, name: db.get(g.guideId)?.name || g.name, sub: g.name, at: Number(g.guideLink.at) || 0 });
  for (const g of groups) if (g.parentsLinkSig && fns.parentsStale(g)) out.push({ kind: 'parents', id: g.id, name: g.name, sub: '', at: Number(g.parentsLinkAt) || 0 });
  const rank = { driver: 0, back: 1, guide: 2, parents: 3 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind]);
}
