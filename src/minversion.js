// SG — the sync minimum-version gate. data/min-write.json names the oldest build that may WRITE to the shared Drive folder; a build below it still reads but never writes, and says
// "Ažuriraj TOMU". The file is read from the network (never from the app's own cache, which would answer with the old build's copy), kept in this device's preferences and in memory for 6 h;
// offline, the last known minimum still applies, and with no information at all the device is NOT blocked (a gate that fails closed would strand every offline phone).
import { local } from './store.js';
import { APP_VERSION } from './version.js';

const TTL = 6 * 3600e3;
/** Compare "0.69.2" style versions → -1 | 0 | 1. */
export function cmpVersion(a, b) {
  const x = String(a).split('.').map((n) => parseInt(n, 10) || 0), y = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}
let mem = null;
/** → the minimum writer version, or '' when unknown. deps (tests): { fetchJson(url), now(), version } */
export async function minWriter({ fetchJson, now = Date.now, key = 'min-write' } = {}) {
  if (mem && now() - mem.at < TTL) return mem.min;
  const url = new URL('../data/min-write.json', import.meta.url).href;
  const get = fetchJson || (async (u) => { const r = await fetch(u + '?m=' + Math.floor(now() / TTL), { cache: 'no-store' }); if (!r.ok) throw new Error('no file'); return r.json(); });
  try { const j = await get(url); const min = typeof j?.min === 'string' && /^\d+\.\d+\.\d+$/.test(j.min) ? j.min : ''; /* only a plain x.y.z counts: anything else blocks nobody */ mem = { min, at: now() }; try { local.set(key, min); } catch { /* memory only */ } return min; } // a file that was reached decides, even when it says nothing: emptying it lifts the gate
  catch { /* offline: the last known minimum */ }
  try { return local.get(key, '') || ''; } catch { return ''; }
}
export const resetMinWriter = () => { mem = null; };
/** True when THIS build is below the published minimum. Never throws. */
export async function writeBlocked(opts = {}) { try { const min = await minWriter(opts); return !!min && cmpVersion(opts.version || APP_VERSION, min) < 0; } catch { return false; } }
