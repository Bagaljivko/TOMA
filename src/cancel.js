// Otkazao (a traveler dropped out, E17 / E38): a field on the traveler record — `cancelled` (date YYYY-MM-DD), `cancelNote` (optional
// short reason), `kept` (what the agency keeps, payments.js). No new record type. The traveler stays in the group, greyed, under
// 'Otkazali (N)'; everything that counts people (seats, rooms, lists, links, readiness) reads travelers through live() and so never sees them.
// Money already paid stays visible through payments.js (refund flow), which reads every traveler on purpose.

/** A traveler who dropped out (a valid date is the marker, the same test payments.js always used). */
export const isCancelled = (p) => typeof p?.cancelled === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.cancelled);

/** A filter for all('passenger', …) that leaves cancelled travelers out: live(), live((p) => p.groupId === id). */
export const live = (f) => (p) => !isCancelled(p) && (!f || f(p));

/** The same, for a list already in hand. */
export const liveOf = (list) => (list || []).filter((p) => !isCancelled(p));

/** The patch that cancels (date defaults to today, note trimmed to the schema's 200) or undoes it. Nothing else is touched, so an undo restores seat / room as they were. */
export function cancelPatch({ date, note, kept } = {}, today = new Date().toISOString().slice(0, 10)) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? date : today, n = String(note || '').trim().slice(0, 200);
  return { cancelled: d, cancelNote: n || null, ...(kept !== undefined ? { kept } : {}) };
}
export const restorePatch = () => ({ cancelled: null, cancelNote: null, kept: null });
