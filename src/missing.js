// N6 — "what is still missing": who lacks what, in the order an operator chases it. Pure; nothing is stored (computed from the travelers).
// An empty health field is "not asked yet"; the word "Nema" (none) counts as an answer, so the list can clear.
export const MISSING_ORDER = ['guardian', 'health', 'birthDate', 'pickup', 'phone', 'age'];
const isMinor = (p) => (p.age != null && p.age < 18);
const blank = (v) => v == null || String(v).trim() === '';

/** → { people: [{ id, name, groupId, codes: [...] , contact }], counts: { code: n }, total } for travelers with something missing. */
export function missingData(passengers, { groupId = null } = {}) {
  const people = [], counts = Object.fromEntries(MISSING_ORDER.map((c) => [c, 0]));
  for (const p of passengers) {
    if (p.deleted || p.type !== 'passenger' || (groupId && p.groupId !== groupId)) continue;
    const codes = [];
    if (isMinor(p) && (blank(p.guardianName) || blank(p.guardianPhone))) codes.push('guardian');
    if (blank(p.health)) codes.push('health');
    if (blank(p.birthDate)) codes.push('birthDate');
    if (!p.pickupId) codes.push('pickup');
    if (p.age != null && !isMinor(p) && blank(p.phone)) codes.push('phone');
    if (p.age == null && blank(p.birthDate)) codes.push('age');
    if (!codes.length) continue;
    codes.forEach((c) => counts[c]++);
    people.push({ id: p.id, name: `${p.firstName || ''} ${p.lastName || ''}`.trim(), groupId: p.groupId, codes, contact: p.guardianPhone || p.phone || '' });
  }
  people.sort((a, b) => MISSING_ORDER.indexOf(a.codes[0]) - MISSING_ORDER.indexOf(b.codes[0]) || a.name.localeCompare(b.name, 'sr'));
  return { people, counts, total: people.length };
}
