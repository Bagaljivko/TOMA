// The parents' page as a SHORT link: the package is sealed (AES-GCM, key only after # in the link) and kept as ONE file in the planner's own Drive
// (the sample's folder for sample data), shared by link — the link is ~100 characters instead of ~700 and always shows the current plan (updated in place).
// Without Drive (not connected, link sharing blocked by the organisation, offline) the caller falls back to today's self-contained link (#d=…), which keeps working forever.
// The file name carries nothing (random); the driver's sheet is NOT moved here (it carries boarding names — it stays self-contained).
import { update } from './store.js';
import { createDrive } from './drive.js';
import { getToken, authState } from './auth.js';
import { sealPkg, newKey, hostedHash, pkgSig } from './share.js';

const base = () => new URL('v.html', location.href).href.replace(/[?#].*$/, '');
export const hostedUrl = (h) => base() + hostedHash(h.id, h.k);
const neutralName = () => `toma-${Math.random().toString(36).slice(2, 10)}.bin`;
let sampleMark = false; // the sample's hosted page says so and keeps nothing on the phone (the signature below ignores it)
const blobOf = async (pkg, key) => new Blob([await sealPkg(sampleMark ? { ...pkg, demo: 1 } : pkg, key)], { type: 'application/octet-stream' });
const defaultDrive = (space) => createDrive({ token: (force) => getToken({ force, silent: true }), space });

/** → the short link for this group's package, or null (caller falls back). `rec.parentsFile` = { id, k, sig, at }. */
const inflight = new Map();
export function hostedParentsUrl(rec, pkg, opts = {}) { // one upload per group at a time: a double tap never makes two shared files
  const k = rec?.id; if (!k || rec.sample) return Promise.resolve(null); // a SAMPLE group is never put in Drive: the caller falls back to the self-contained link (which says Primer)
  if (!inflight.has(k)) inflight.set(k, hostedOnce(rec, pkg, opts).finally(() => inflight.delete(k)));
  return inflight.get(k);
}
async function hostedOnce(rec, pkg, { drive = null, space = 'real', connected = () => authState().connected } = {}) {
  if (!connected()) return null;
  sampleMark = space === 'demo';
  const d = drive || defaultDrive(space), sig = pkgSig(pkg);
  try {
    const cur = rec.parentsFile;
    if (cur?.id && cur.k) {
      if (cur.sig === sig && cur.exp === (pkg.exp || '')) return hostedUrl(cur); // same content AND same expiry (a trip without dates gets a new expiry each day)
      try { await d.update(cur.id, await blobOf(pkg, cur.k), { kind: 'pkg' }); update(rec.id, { parentsFile: { ...cur, sig, exp: pkg.exp || '', at: Date.now() } }); return hostedUrl(cur); }
      catch (e) { if (e.status !== 404) throw e; /* the file was deleted in Drive: a new one below (the old link is dead) */ }
    }
    const key = newKey(), id = await d.create(await d.folder(), neutralName(), await blobOf(pkg, key), { kind: 'pkg' });
    try { await d.share(id); } catch (e) { await d.remove(id).catch(() => {}); throw e; } // sharing by link refused: leave nothing behind
    const h = { id, k: key, sig, exp: pkg.exp || '', at: Date.now() };
    update(rec.id, { parentsFile: h });
    return hostedUrl(h);
  } catch { return null; } // any failure: the self-contained link
}
/** The file goes with the group (best effort — a hard delete, never the Drive trash). */
export async function revokeHostedParents(rec, { drive = null, space = 'real' } = {}) {
  const id = rec?.parentsFile?.id; if (!id) return false;
  try { await (drive || defaultDrive(space)).remove(id); return true; } catch { return false; }
}
