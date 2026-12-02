// 4.5 — the offline hotel list: accommodation of Serbia from OpenStreetMap (ODbL), one small file (data/stays-rs.json) built weekly by a GitHub Action that
// opens a pull request (scripts/build-stays.mjs). The planner's hotel picker searches it with no network once the file has been loaded once (the service worker keeps it).
// Names are Serbian Latin only: the builder takes name:sr-Latn → name:latin → a transliteration, never the plain Cyrillic name — and this file transliterates again on load.
import { toLatin } from './translit.js';

export const STAYS_ATTRIBUTION = 'Podaci o smeštaju © OpenStreetMap saradnici, ODbL';
export const STAYS_FIELDS = ['id', 'name', 'type', 'stars', 'street', 'town', 'lat', 'lng', 'phone', 'web'];

/** "Đorđe", "ĐORĐE", "dj" → one form: lower case, no diacritics, đ = dj. */
export const fold = (s) => String(s ?? '').toLowerCase().replace(/[đð]/g, 'dj').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();

// Network first (a refreshed list is picked up), kept in the browser's own cache 'toma-data' (not the app shell: a weekly data file should not weigh on the install); offline → that copy.
let loader = async (country) => {
  const url = new URL(`../data/stays-${country}.json`, import.meta.url).href, store = typeof caches !== 'undefined' ? await caches.open('toma-data').catch(() => null) : null;
  try { const r = await fetch(url); if (!r.ok) throw new Error('no stays file'); const copy = r.clone(); const data = await r.json(); store?.put(url, copy).catch(() => {}); return data; }
  catch (e) { const hit = await store?.match(url).catch(() => null); if (hit) return hit.json(); throw e; }
};
/** Tests (and the picker, if it ever needs another source) replace how the file is read: (country) → the parsed file. */
export const setStaysLoader = (fn) => { loader = fn; cache.clear(); };
const cache = new Map(); // country → Promise<rows[]> (kept in memory: a second search never reads the file again, so a lost connection does not matter)

const num = (v) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Number(v) : null);
function rowsOf(file) {
  const f = Array.isArray(file?.f) ? file.f : STAYS_FIELDS, ix = Object.fromEntries(f.map((k, i) => [k, i]));
  return (Array.isArray(file?.r) ? file.r : []).map((r) => {
    const g = (k) => (ix[k] == null ? '' : r[ix[k]] ?? '');
    const name = toLatin(String(g('name'))).trim(); if (!name) return null;
    const street = toLatin(String(g('street'))).trim(), town = toLatin(String(g('town'))).trim(), stars = num(g('stars'));
    return { id: `osm:${g('id')}`, name, type: String(g('type') || ''), stars: stars !== null && stars >= 1 && stars <= 5 ? stars : null, street, town, lat: num(g('lat')), lng: num(g('lng')), phone: String(g('phone') || ''), web: String(g('web') || ''), source: 'osm', _n: fold(name), _w: fold(name).split(/[^a-z0-9]+/).filter(Boolean), _t: fold(town) };
  }).filter(Boolean);
}
const load = (country) => { if (!cache.has(country)) cache.set(country, loader(country).then(rowsOf).then((rows) => { if (!rows.length) cache.delete(country); return rows; }).catch((e) => { cache.delete(country); throw e; })); return cache.get(country); }; // an empty / broken file is not remembered: the next search tries again

/** Is the list for this country available right now (loaded before, or loadable)? */
export async function staysReady(country = 'rs') { try { return (await load(country)).length > 0; } catch { return false; } }

/**
 * searchStays('hotel plan', { country: 'rs', limit: 20 }) → [{ id:'osm:node/123', name, type, stars (number|null), street, town, lat, lng (number|null), phone, web, source:'osm' }]
 * Ranked: the name STARTS with the query (0) → a word of the name starts with it (1) → the town starts with it / the name contains it (2); then more stars, then A–Z.
 * Diacritics and case do not matter ("djordje" finds "Đorđe"). The file missing or unreadable → [].
 */
export async function searchStays(query, { country = 'rs', limit = 20 } = {}) {
  let rows; try { rows = await load(country); } catch { return []; }
  const q = fold(query); if (q.length < 2) return [];
  const words = q.split(/[^a-z0-9]+/).filter(Boolean); // the same split as the names' words: a pasted "Hotel Moskva, Beograd" works
  const scored = [];
  for (const r of rows) {
    let rank = -1;
    if (r._n.startsWith(q)) rank = 0;
    else if (words.every((w) => r._w.some((x) => x.startsWith(w)))) rank = 1;
    else if (r._t.startsWith(q) || r._n.includes(q) || words.every((w) => r._n.includes(w) || r._t.startsWith(w))) rank = 2;
    if (rank >= 0) scored.push([rank, r]);
  }
  scored.sort((a, b) => a[0] - b[0] || (b[1].stars ?? 0) - (a[1].stars ?? 0) || a[1].name.localeCompare(b[1].name, 'sr-Latn'));
  return scored.slice(0, Math.max(0, limit | 0)).map(([, { _n, _w, _t, ...r }]) => r);
}
