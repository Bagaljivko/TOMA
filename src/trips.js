// Several trips in one database (N9) — the pure rules, no storage. store.js applies them; tests/trips.test.mjs checks them.
//
// A trip is a `plan` record plus every record that belongs to it. Nothing is rewritten when a device first meets this code:
//   • A record belongs to the trip named by its `planId` when that trip exists (live).
//   • Otherwise it follows its parent (passenger → group, payment → passenger, room → hotel … through any *Id field),
//     because older builds wrote records into a trip without a planId.
//   • Otherwise it belongs to the HOME trip = what every older build called "the plan": among the plans that are not marked
//     `trip: 1`, the first by (order, id) — exactly the old `all('plan')[0]`.
// Trips made by this version are marked `trip: 1` and get an `order` above every other plan, so an older build that still
// shows `all('plan')[0]` keeps showing the home trip. A plan that is neither marked nor the home plan (a second device that
// made its own empty "Moj plan" before its first sync) is not a trip and is never listed.

/** Types that belong to the agency or the device, never to one trip. */
export const UNSCOPED = ['plan', 'config', 'device'];
/** What may still change in an archived trip: money, notes, tasks and the message / road log (late payments, refunds, a call afterwards). */
export const ARCHIVE_OPEN = ['payment', 'note', 'task', 'comm', 'status'];
/** Fields that ask for an archive / restore (and the analytics summary that goes with it) and nothing else. */
export const ARCHIVE_KEYS = ['archived', 'archivedAt', 'summary']; // summary: the figures kept for analytics (N10)
/** Fields that name another record — how an unstamped record finds its trip through its parent. */
export const REF_KEYS = ['groupId', 'paxId', 'vehicleId', 'hotelId', 'typeId', 'roomId'];

/** The revision of an unused starter plan ("Moj plan" made by a device with nothing yet): older than anything real, so it loses every merge and is never uploaded (N9h). */
export const STARTER_REV = '0000000000000001:0000:starter';
export const isStarter = (p) => p?.rev === STARTER_REV;
// an unused starter plan is never the home trip while a real plan exists
const byOrder = (a, b) => (isStarter(a) ? 1 : 0) - (isStarter(b) ? 1 : 0) || (a.order ?? 0) - (b.order ?? 0) || String(a.id).localeCompare(String(b.id));

/** The trips of a plan list (live plans only), in the order older builds would pick `[0]`. */
export function homeOf(plans) {
  return plans.filter((p) => p && !p.deleted && p.trip !== 1).sort(byOrder)[0] || null;
}
export function tripsOf(plans) {
  const home = homeOf(plans);
  return plans.filter((p) => p && !p.deleted && (p.trip === 1 || p === home)).sort(byOrder);
}
/** `order` for a new trip: above every live plan, so older builds keep treating the home trip as "the plan". */
export const nextOrder = (plans) => 1 + plans.filter((p) => p && !p.deleted).reduce((m, p) => Math.max(m, Number(p.order) || 0), 0);

/** Which trip does this record belong to? → trip id or '' (belongs to none: its trip was deleted, or it is an orphan). */
export function ownerOf(rec, ctx, depth = 0) {
  if (!rec || UNSCOPED.includes(rec.type)) return '';
  if (rec.planId) {
    if (ctx.live.has(rec.planId)) return rec.planId;
    if (!ctx.hidden.has(rec.planId)) return ''; // a deleted trip, or one whose plan has not arrived yet: it belongs to NO trip, never to home
  } // (a hidden duplicate plan falls through: its records are the home trip's, as for every older build)
  if (depth < 4) for (const k of REF_KEYS) {
    const to = rec[k] && ctx.get(rec[k]);
    if (to && to.id !== rec.id) { const o = ownerOf(to, ctx, depth + 1); if (o) return o; }
  }
  return ctx.home?.id || '';
}
/** The trip of a record's parent only ('' = it has none): where a NEW record belongs when it names a group / traveler / vehicle… */
export function refOwner(rec, ctx) {
  for (const k of REF_KEYS) { const to = rec[k] && ctx.get(rec[k]); if (to) { const o = ownerOf(to, ctx); if (o) return o; } }
  return '';
}
/** Context for ownerOf from a record lookup and the plan list. */
export function context(plans, get) {
  const live = new Map(tripsOf(plans).map((p) => [p.id, p])), home = homeOf(plans);
  return { live, home, hidden: new Set(plans.filter((p) => p && !p.deleted && !live.has(p.id)).map((p) => p.id)), get: (id) => { const r = get(id); return r && !r.deleted ? r : null; } };
}

/** The trip to show: the remembered one when it is still there, else the first active trip, else the first archived one. */
export function pickCurrent(plans, remembered) {
  const list = tripsOf(plans);
  return list.find((p) => p.id === remembered) || list.find((p) => !p.archived) || list[0] || null;
}

/** May this change touch a record of an archived trip? `patch` = the fields a plan record would change. */
export function allowedInArchive(type, patch) {
  if (type === 'plan') return !!patch && Object.keys(patch).every((k) => ARCHIVE_KEYS.includes(k));
  return UNSCOPED.includes(type) || ARCHIVE_OPEN.includes(type);
}

/** Device files listed in Drive that have not announced a version with trips (an older build) → their dev ids. */
export function oldDevices(listed, deviceRecords, me, now = Date.now()) {
  const known = new Set(deviceRecords.filter((r) => r && !r.deleted).map((r) => r.id)), MONTH = 30 * 864e5;
  // a file nobody has touched for a month belongs to a lost phone or a reinstall — it cannot be updated, so it must not block for ever
  return (listed || []).filter((d) => d && d.dev && d.dev !== me && !known.has(`dev_${d.dev}`) && !(d.at && now - d.at > MONTH));
}
