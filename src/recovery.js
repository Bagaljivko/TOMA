// VA2 — an interrupted recording is not lost. While the planner talks, every ~5 s chunk the recorder produces is also written to the audio store (device-only,
// separate IndexedDB behind store.js) under `rcv_<session>_<n>`, with a small marker in `local` (`rec-live`). A normal end hands the clip over and discards the parts.
// If the phone kills the page, the battery dies or the tab is closed mid-call, the next launch finds a marker nobody is recording into, joins the parts into one
// clip and makes a take from it (audio only) — the planner finds it as a recorded call, nothing is sent anywhere. At most the last few seconds are lost.
import { local, audioPut, audioGet, audioDel, audioKeys, currentTripId, demoMode } from './store.js';

const MARK = 'rec-live', PART = (sid, n) => `rcv_${sid}_${String(n).padStart(5, '0')}`;
export const STALE_MS = 15e3, ENDED_KEEP_MS = 10 * 60e3, MIN_BYTES = 4000;
const spaceNow = () => { try { return demoMode() ? 'demo' : 'real'; } catch { return 'real'; } };
export const newSid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** The real thing: parts in the audio store, the marker in `local`. Every call fails soft (a missing store never breaks a recording). */
export const realPersist = {
  begin({ sid, mime }) { try { local.set(MARK, { sid, space: spaceNow(), mime: mime || '', tripId: currentTripId() || '', startedAt: Date.now(), at: Date.now(), n: 0 }); } catch { /* no storage */ } },
  async chunk(sid, n, blob) {
    try { await audioPut(PART(sid, n), blob); const m = local.get(MARK, null); if (m?.sid === sid) local.set(MARK, { ...m, n: n + 1, at: Date.now() }); } catch { /* the recording itself goes on */ }
  },
  end(sid) { try { const m = local.get(MARK, null); if (m?.sid === sid) local.set(MARK, { ...m, ended: Date.now() }); } catch { /* ignore */ } },
  link(sid, patch) { try { const m = local.get(MARK, null); if (m?.sid === sid) local.set(MARK, { ...m, ...(patch.take ? { take: patch.take } : {}), ...(patch.group != null ? { group: patch.group } : {}), ...(patch.trip ? { tripId: patch.trip } : {}) }); } catch { /* ignore */ } },
  unend(sid) { try { const m = local.get(MARK, null); if (m?.sid === sid) { const { ended, ...rest } = m; local.set(MARK, rest); } } catch { /* ignore */ } },
  async discard(sid) { await dropParts(sid); try { const m = local.get(MARK, null); if (!m || m.sid === sid) local.del(MARK); } catch { /* ignore */ } },
};
async function dropParts(sid, keys = audioKeys, del = audioDel) {
  try { for (const k of (await keys()) || []) if (k.startsWith(`rcv_${sid}_`)) await del(k); } catch { /* swept later */ }
}

/**
 * At launch (and again a little later): turn a dead session into a take. deps: { store, isLive(sid), addTake, now, put, get, del, keys }.
 * → { takeId, ms? } when something was recovered, else null. Sessions marked ended (the clip was handed over) are only cleaned up.
 */
let inflight = false;
export async function recoverRecording(deps = {}) {
  if (inflight) return null; // one recovery at a time (launch, +20 s and every return to the app can overlap)
  inflight = true;
  try { return await recoverOnce(deps); } finally { inflight = false; }
}
async function recoverOnce(deps) {
  const store = deps.store || local, now = deps.now ? deps.now() : Date.now(), keys = deps.keys || audioKeys, get = deps.get || audioGet, put = deps.put || audioPut, del = deps.del || audioDel;
  const m = store.get(MARK, null);
  try { // stray parts of sessions that have no marker any more (older than an hour) are never kept
    for (const k of (await keys()) || []) { const mm = /^rcv_([0-9a-z]+?)[0-9a-z]{5}_\d{5}$/.exec(k), ts = mm ? parseInt(mm[1], 36) : 0; if (ts && (!m || !k.startsWith(`rcv_${m.sid}_`)) && now - ts > 3600e3) await del(k); }
  } catch { /* swept next time */ }
  if (!m || !m.sid) return null;
  if (m.space && m.space !== (deps.space || spaceNow())) return null; // the marker belongs to the other space (sample vs real): left untouched until that space is open again
  if (deps.isLive?.(m.sid)) return null; // this tab is still recording into it
  if (m.ended) { if (now - m.ended > ENDED_KEEP_MS) { await dropParts(m.sid, keys, del); store.del(MARK); } return null; } // the clip was handed over; the parts only wait for the caller's discard
  if (now - (m.at || m.startedAt || 0) < (globalThis.__tomaRecStale ?? STALE_MS)) return null; // (tests shorten the wait) // a chunk arrived a moment ago: another tab / a slow start
  const list = ((await keys()) || []).filter((k) => k.startsWith(`rcv_${m.sid}_`)).sort();
  const parts = []; for (const k of list) { const b = await get(k); if (b) parts.push(b); }
  const size = parts.reduce((a, b) => a + (b.size || 0), 0);
  if (!parts.length || size < MIN_BYTES) { await dropParts(m.sid, keys, del); store.del(MARK); return null; } // nothing worth keeping
  const blob = new Blob(parts, { type: m.mime || 'audio/webm' }), key = `clip_${now.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  if (!(await put(key, blob))) return null; // could not store it: leave the parts for the next launch
  // the dictated words were already saved as a take while recording: the audio joins THAT take (one call = one take); else a new take in the call's own trip and group
  const joined = m.take && deps.attach ? deps.attach(m.take, key) : null;
  const take = joined ? { id: m.take } : deps.addTake ? deps.addTake({ text: '', audioId: key, groupId: m.group || null, tripId: m.tripId || undefined, now: m.startedAt || now }) : null;
  await dropParts(m.sid, keys, del); store.del(MARK);
  return { takeId: take?.id || null, key, bytes: size, at: m.startedAt || now };
}
