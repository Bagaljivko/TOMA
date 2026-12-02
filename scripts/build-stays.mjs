// Builds data/stays-rs.json from OpenStreetMap (Overpass): hotels, motels, hostels, guest houses, apartments and chalets of Serbia.
// Names: name:sr-Latn → name:latin → a transliteration of name — never the plain Cyrillic name. Run by .github/workflows/stays.yml (weekly) which opens a pull request.
// Usage: node scripts/build-stays.mjs [out.json]   (needs network; ODbL data © OpenStreetMap contributors)
import { writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { toLatin } from '../src/translit.js';
import { STAYS_FIELDS } from '../src/stays.js';

// Public Overpass instances, tried in this order (one query at a time, a sensible timeout, a User-Agent naming the project, no personal data in the query).
export const ENDPOINTS = [process.env.OVERPASS_URL, 'https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'].filter(Boolean);
const UA = 'TOMA-stays-builder (github.com/Bagaljivko/TOMA; weekly, one query)';
const QUERY = '[out:json][timeout:180];area["ISO3166-1"="RS"][admin_level=2]->.a;(nwr["tourism"~"^(hotel|motel|hostel|guest_house|apartment|chalet)$"]["name"](area.a););out center tags;';
const clean = (s) => String(s ?? '').replace(/[;\t\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();

export function rowOf(el) {
  const t = el.tags || {}, name = clean(t['name:sr-Latn'] || t['name:latin'] || toLatin(t.name || ''));
  if (!name || /[Ѐ-ӿ]/.test(name)) return null;
  const lat = el.lat ?? el.center?.lat ?? null, lng = el.lon ?? el.center?.lon ?? null;
  const st = Number.parseFloat(String(t.stars || '').replace(',', '.'));
  const street = clean(toLatin([t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ')));
  const town = clean(toLatin(t['addr:city'] || t['addr:town'] || t['addr:village'] || t['addr:suburb'] || ''));
  return [`${el.type}/${el.id}`, name, t.tourism || '', Number.isFinite(st) && st >= 1 && st <= 5 ? st : null, street, town, lat === null ? null : Math.round(lat * 1e5) / 1e5, lng === null ? null : Math.round(lng * 1e5) / 1e5, clean(t.phone || t['contact:phone'] || ''), clean(t.website || t['contact:website'] || '')];
}
export function build(elements) {
  const seen = new Set(), r = [];
  for (const el of elements || []) { const row = rowOf(el); if (row && !seen.has(row[0])) { seen.add(row[0]); r.push(row); } }
  r.sort((a, b) => a[1].localeCompare(b[1], 'sr-Latn'));
  return { v: 1, country: 'rs', at: new Date().toISOString().slice(0, 10), n: r.length, license: 'ODbL — © OpenStreetMap contributors, https://www.openstreetmap.org/copyright', f: STAYS_FIELDS, r };
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * One Overpass answer, patiently: per instance up to 4 tries (waits 30 s, 60 s, 120 s; a 429 waits its Retry-After, at most 180 s); 5xx / network / a 200 without data are retried,
 * any other 4xx moves on to the next instance. Every instance failing throws ONE error naming each attempt — nothing is written then, the old data file stays as it is.
 * deps: fetchFn, sleep, endpoints (tests inject them).
 */
export async function fetchOverpass({ fetchFn = (...a) => fetch(...a), sleep = wait, endpoints = ENDPOINTS, log = console.log, timeoutMs = 240000 } = {}) {
  const BACKOFF = [30000, 60000, 120000], fails = [];
  for (const url of endpoints) {
    for (let k = 0; k < 4; k++) {
      let retryAfter = 0;
      try {
        const res = await fetchFn(url, { method: 'POST', body: 'data=' + encodeURIComponent(QUERY), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA }, signal: AbortSignal.timeout(timeoutMs) });
        if (res.ok) { const j = await res.json(); if (Array.isArray(j?.elements) && j.elements.length) return j.elements; fails.push(`${url}: 200 without data${j?.remark ? ' (' + String(j.remark).slice(0, 80) + ')' : ''}`); }
        else {
          fails.push(`${url}: HTTP ${res.status}`);
          if (res.status === 429) retryAfter = Math.min(180000, (Number(res.headers?.get?.('retry-after')) || 60) * 1000);
          else if (res.status < 500) break; // a refusal that waiting will not change: the next instance
        }
      } catch (e) { fails.push(`${url}: ${e?.name === 'TimeoutError' ? 'no answer in time' : String(e?.message || e).slice(0, 80)}`); }
      if (k < 3) { const ms = retryAfter || BACKOFF[k]; log(`${fails.at(-1)} — trying again in ${Math.round(ms / 1000)} s`); await sleep(ms); }
    }
    log(`giving up on ${url}`);
  }
  throw new Error('no Overpass instance answered: ' + fails.join(' | '));
}
/** Build and write the file. Returns { written, n, bytes }; throws (and writes nothing) when no data could be had or it looks wrong. */
export async function refresh({ out, fetchFn, sleep, endpoints, log = console.log } = {}) {
  const file = build(await fetchOverpass({ fetchFn, sleep, endpoints, log }));
  if (file.n < 500) throw new Error('suspiciously few stays: ' + file.n + ' — not written');
  const text = JSON.stringify(file);
  try { const old = JSON.parse(readFileSync(out, 'utf8')); if (JSON.stringify(old.r) === JSON.stringify(file.r)) { log(`unchanged (${file.n} stays) — nothing written`); return { written: false, n: file.n }; } } catch { /* first build */ }
  writeFileSync(out, text + '\n');
  log(`${file.n} stays, ${(text.length / 1024).toFixed(0)} KB, ${(gzipSync(text).length / 1024).toFixed(0)} KB gzip → ${out}`);
  return { written: true, n: file.n, bytes: text.length };
}
if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2] || new URL('../data/stays-rs.json', import.meta.url).pathname;
  try { await refresh({ out }); } catch (e) { console.error(String(e.message || e)); console.error('The existing data file was left untouched.'); process.exit(1); }
}
