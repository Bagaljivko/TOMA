// Important points of a call (user decision 2026-12-01): allergies, diet, access needs and other must-know items the client mentioned are STORED as structured points on the
// call note ({ kind: 'diet' | 'allergy' | 'other', text }), shown quietly on the card, kept in the e-mail as their own point and findable in the list of calls — nothing is
// created from them automatically (no hotel task). A pure helper pulls them by contact / group / trip, so a later tour or accommodation step can surface them.

/** The important points of a parsed call (`items` of parseCall), whatever their check state: nothing the client said is dropped. → [{ kind, text }] */
export const importantOf = (items) => (items || []).filter((i) => i && i.kind === 'important' && String(i.text || '').trim()).map((i) => ({ kind: ['diet', 'allergy', 'other'].includes(i.sub) ? i.sub : 'other', text: String(i.text).trim().slice(0, 240), ...(i.on ? {} : { check: true }) })); // an unverified point is kept but marked: the card says "proveri", the e-mail leaves it out

/**
 * Pull the points of the stored call notes. notes: [{ id, kind, contactId, groupId, tripId, at, important }] — filter by any of contactId / groupId / tripId.
 * → [{ noteId, at, kind, text, contactId, groupId, tripId }], newest first.
 */
export function importantPoints(notes, { contactId = '', groupId = '', tripId = '' } = {}) {
  return (notes || []).filter((n) => n && !n.deleted && Array.isArray(n.important) && n.important.length
    && (!contactId || n.contactId === contactId) && (!groupId || n.groupId === groupId) && (!tripId || (n.tripId || n.planId) === tripId))
    .flatMap((n) => n.important.map((p) => ({ noteId: n.id, at: n.at || 0, kind: p.kind, text: p.text, contactId: n.contactId || '', groupId: n.groupId || '', tripId: n.tripId || n.planId || '', ...(p.check ? { check: true } : {}) })))
    .sort((a, b) => b.at - a.at);
}
