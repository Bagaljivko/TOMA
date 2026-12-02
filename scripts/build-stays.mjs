// Builds data/stays-rs.json from OpenStreetMap (Overpass): hotels, motels, hostels, guest houses, apartments and chalets of Serbia.
// Names: name:sr-Latn → name:latin → a transliteration of name — never the plain Cyrillic name. Run by .github/workflows/stays.yml (weekly) which opens a pull request.
// Usage: node scripts/build-stays.mjs [out.json]   (needs network; ODbL data © OpenStreetMap contributors)
import { writeFileSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { toLatin } from '../src/translit.js';
import { STAYS_FIELDS } from '../src/stays.js';

const OVERPASS = process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter';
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
if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2] || new URL('../data/stays-rs.json', import.meta.url).pathname;
  const res = await fetch(OVERPASS, { method: 'POST', body: 'data=' + encodeURIComponent(QUERY), headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': 'TOMA-stays-builder (github.com/Bagaljivko/TOMA)' } });
  if (!res.ok) throw new Error('Overpass answered ' + res.status);
  const file = build((await res.json()).elements);
  if (file.n < 500) throw new Error('suspiciously few stays: ' + file.n + ' — not written');
  const text = JSON.stringify(file);
  try { const old = JSON.parse(readFileSync(out, 'utf8')); if (JSON.stringify(old.r) === JSON.stringify(file.r)) { console.log(`unchanged (${file.n} stays) — nothing written`); process.exit(0); } } catch { /* first build */ }
  writeFileSync(out, text + '\n');
  console.log(`${file.n} stays, ${(text.length / 1024).toFixed(0)} KB, ${(gzipSync(text).length / 1024).toFixed(0)} KB gzip → ${out}`);
}
