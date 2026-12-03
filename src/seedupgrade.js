// Sample plan upgrades: when a new app version ships a richer sample (photos, guides, codes…), devices that still have
// the old sample get it too — without touching anything the planner changed.
//   • a sample record never edited (updatedBy 'seed')   → replaced by the new version (same id)
//   • a sample record the planner edited                 → only fields it does not have yet are added; edits stay —
//       except a bundled photo ('img/…') the app no longer ships: it is replaced by the new sample photo, otherwise the
//       record would point at a deleted file (user report: the trip photo went missing after Optimizuj)
//   • a sample record the planner deleted (tombstone)    → stays deleted
//   • new sample records                                 → added
// Pure: current Map(id → record incl. tombstones) + new seed list → changes. store.js writes them.
/** The sample agency before v8 (Super Kamp): an edited plan that still carries it follows to the new agency; any other agency name is the planner's own. */
export const OLD_SAMPLE_AGENCY = 'Putokaz Travel d.o.o., Beograd';
const AGENCY_FIELDS = ['agency', 'agencyLogo', 'agencyColor', 'agencyHex', 'agencyLogoHd', 'agencyContact'];
export function upgradeSeed(current, seedList) {
  const replace = [], patch = [], insert = [];
  const shipped = new Set(seedList.map((r) => r.photo).filter((p) => typeof p === 'string'));
  for (const s of seedList) {
    const cur = current.get(s.id);
    if (!cur) { insert.push(s); continue; }
    if (cur.deleted) continue;
    if (cur.updatedBy === 'seed') { replace.push({ ...s, id: s.id, createdAt: cur.createdAt, createdBy: cur.createdBy }); continue; }
    const add = Object.fromEntries(Object.entries(s).filter(([k]) => !(k in cur)));
    if (s.type === 'plan' && cur.agency === OLD_SAMPLE_AGENCY) for (const k of AGENCY_FIELDS) if (k in s && (k === 'agency' || !cur[k])) add[k] = s[k]; // (an empty string is as good as absent: the trip form saves empty logo / colour fields)
    if (s.photo && typeof cur.photo === 'string' && cur.photo.startsWith('img/') && !shipped.has(cur.photo)) add.photo = s.photo;
    if (Object.keys(add).length) patch.push([s.id, add, cur.updatedBy]);
  }
  return { replace, patch, insert };
}
