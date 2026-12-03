// Diagnostics report ("Pošalji dijagnostiku", and attached to feedback when the user leaves the box ticked).
// Technical state only: version, device, storage, errors, sync, Gemini attempts. Never the Gemini key, Google tokens,
// or any traveler / plan content (only counts).
import { APP_VERSION } from './version.js';
import { getLang } from './i18n.js';
import { all, local } from './store.js';
import { authState } from './auth.js';
import { syncStatus } from './sync.js';
import { geminiKey, geminiModel, lastModel, usageToday, geminiDiag, geminiSyncKey } from './gemini.js';
import { textScale } from './textsize.js';

const iso = (t) => { try { return new Date(t).toISOString().slice(0, 19).replace('T', ' '); } catch { return '?'; } };

/** One line of the Gemini log. Route entries (how a recording was read) and automatic retries have no HTTP status: they say what happened instead of "undefined". */
export function diagLine(x) {
  const when = iso(x.at);
  if (x.model === 'route' && x.auto) return `  ${when}  automatski pokušaj ${x.retry ?? ''} (broj ${x.attempt ?? ''}) · razlog: ${x.why || '—'}${x.net ? ' · veza se vratila' : ''}`;
  if (x.model === 'route') return `  ${when}  čitanje snimka: ${x.route || '?'}${x.fellBack ? ' → pao na reči' : ''}${x.why ? ' (' + x.why + ')' : ''} · ${x.ms ?? ''} ms${x.bytes ? ' · ' + Math.round(x.bytes / 1024) + ' KB' : ''}${x.mime ? ' · ' + x.mime : ''}`;
  return `  ${when}  ${x.model}  ${x.status ?? ''}  ${x.ms ?? ''} ms${x.msg ? '  ' + x.msg : ''}`;
}
export async function buildReport() {
  const L = [];
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  L.push(`TOMA ${APP_VERSION} · ${getLang()} · ${iso(Date.now())} UTC`);
  try { L.push(`cache: ${(await caches.keys()).filter((k) => k.startsWith('toma-')).join(', ') || '—'} · SW: ${navigator.serviceWorker?.controller ? 'da' : 'ne'}`); } catch {}
  L.push(`instalirana: ${standalone ? 'da' : 'ne'} · ekran ${screen.width}×${screen.height} @${devicePixelRatio} · prozor ${innerWidth}×${innerHeight} · tekst ×${textScale()} · tema ${local.get('theme', 'system')}`);
  L.push(`UA: ${navigator.userAgent}`);
  try { const e = await navigator.storage?.estimate?.(), p = await navigator.storage?.persisted?.(); if (e) L.push(`prostor: ${(e.usage / 1048576).toFixed(1)} MB od ${(e.quota / 1048576).toFixed(0)} MB · trajno: ${p ? 'da' : 'ne'}`); } catch {}
  try { const by = {}; for (const ty of ['plan', 'group', 'passenger', 'vehicle', 'staff', 'hotel', 'room', 'route', 'import']) by[ty] = all(ty).length; L.push(`podaci: ${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(' · ')}`); } catch {}
  const a = authState();
  L.push('', `Google: ${a.connected ? 'povezan' : 'nije povezan'}${a.needsReconnect ? ' · treba ponovo' : ''}${a.longAccess ? ' · trajni pristup' : ''} · sinhronizacija: ${syncStatus()}`);
  const k = geminiKey();
  L.push('', 'Gemini:', `  ključ: ${!k ? 'nema' : /^AIza[\w-]{35}$/.test(k) ? 'ispravan oblik (AIza…)' : /^[\w.-]{20,300}$/.test(k) ? `noviji oblik (${k.length} znakova — u redu)` : 'NEISPRAVAN OBLIK'}${/\s/.test(k) ? ' · IMA RAZMAK' : ''}`);
  L.push(`  model: ${geminiModel()} · poslednji koji je radio: ${lastModel() || '—'} · danas zahteva: ${usageToday()} · ključ na svim uređajima: ${geminiSyncKey() ? 'da' : 'ne'}`);
  for (const x of geminiDiag().slice(-12)) L.push(diagLine(x));
  const log = local.get('diag', []);
  L.push('', log.length ? `Greške (${log.length}):` : 'Greške: nema');
  for (const e of log.slice(-25)) L.push(`  ${iso(e.t)}  ${e.k}${e.s ? ' @' + e.s : ''}${e.m ? '  ' + String(e.m).replace(/\n/g, ' ').slice(0, 300) : ''}`);
  return L.join('\n');
}
