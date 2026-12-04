// The packing list no longer mentions medicines (user, 2026-11-30: health stays between the family and the agency, never in a checklist on a shared page).
// Trips saved earlier kept the old default text in plan.packing: remove exactly the old default medicine line (the agency's own lines stay), and an
// untouched old default becomes "no own list" so every group gets the default for its own kind (school / adults).
const OLD_MEDS = ['lekovi koje dete redovno pije (uz napomenu vodiču)', 'lekovi koje redovno pijete', 'regular medicines (tell the guide)', 'regular medicines'];
const OLD_DEFAULTS = [
  'đačka knjižica ili lična karta\nzdravstvena knjižica\nužina i voda za put\ntopla jakna, kapa i rukavice\npunjač za telefon\nlekovi koje dete redovno pije (uz napomenu vodiču)',
  'lična karta\nzdravstvena knjižica\nudobna obuća\npunjač za telefon\nlekovi koje redovno pijete',
  'student ID or ID card\nhealth card\nsnack and water for the trip\nwarm jacket, hat and gloves\nphone charger\nregular medicines (tell the guide)',
  'ID card\nhealth card\ncomfortable shoes\nphone charger\nregular medicines',
];
const norm = (x) => String(x).replace(/^[-•*]\s*/, '').trim().toLowerCase();
/** The new text for a saved packing list: `undefined` = drop it (it was the untouched old default), a string = the same list without the old medicine line, `null` = nothing to change. */
export function cleanPacking(text) {
  const s = String(text ?? '').replace(/\r/g, '').trim();
  if (!s) return null;
  if (OLD_DEFAULTS.includes(s)) return undefined;
  const lines = s.split('\n'), keep = lines.filter((l) => !OLD_MEDS.includes(norm(l)));
  return keep.length === lines.length ? null : keep.join('\n');
}
/** Once per launch (cheap, idempotent): clean every saved plan. */
export function migratePacking(plans, updateMany) {
  const fixes = [];
  for (const p of plans) { if (p.archived) continue; const c = cleanPacking(p.packing); if (c !== null) fixes.push({ id: p.id, packing: c }); }
  if (fixes.length) updateMany(fixes);
  return fixes.length;
}
/** What the trip form saves for "what to bring": nothing when the planner left the shown default untouched (so each group gets the default for its own kind), else the text. */
export const packingToSave = (value, current, shownDefault) => (current == null && String(value).trim() === String(shownDefault).trim() ? undefined : value);
