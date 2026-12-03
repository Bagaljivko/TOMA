// SM, "sample as data": the one-time move from the OLD sample space (its own IndexedDB `toma`, plus `toma-audio-demo` / `toma-text-demo`) into the single space.
// Pure part only (what to copy); store.js does the reading and writing. Rules: add-if-absent (a record already in the real space is never overwritten), every copied record
// is marked `sample: true` (it lived in the sample, so it stays on this device), tombstones included. The old databases are NOT deleted in this release (a fallback; the next release drops them).
/** → the records to insert into the single space. */
export function recordsToCopy(oldRecords, haveIds) {
  const have = haveIds instanceof Set ? haveIds : new Set(haveIds);
  return (oldRecords || []).filter((r) => r && r.id && !have.has(r.id)).map((r) => ({ ...r, sample: true }));
}
/** Which old preference decided the space: `demo` !== false means the device was in the sample. */
export const wasInSample = (demoPref) => demoPref !== false;
/** Old per-space sync keys (`demo-sync-*`): forgotten. The Drive folder "TOMA – Primer" itself is never touched. */
export const oldSyncKeys = (keys) => (keys || []).filter((k) => /^demo-sync-/.test(k));
