// The agency's hotel catalogue — pure logic (no DOM, no store): matching, derived usage, search sections, duplicates, merging.
// A catalogue record (type 'hotelcat', unscoped, planId 'agency') is a place the agency knows; a trip's `hotel` is a booking-side copy that may carry
// `catalogId`. Usage ("Korišćen n×", "Nedavno korišćeni") is DERIVED from the trips' hotels — a stored counter would lose increments when two devices write.
export const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj').replace(/[^a-z0-9]+/g, ' ').trim();
/** A name without the word "hotel" and the filler words, for matching "Palisad" with "Hotel Palisad Zlatibor". */
export const key = (name) => fold(name).replace(/^(hotel|hotela|hostel|resort|apartmani|vila)\s+/, '').trim();
const words = (s) => key(s).split(' ').filter(Boolean);

/** Follow `mergedInto` to the keeper (a loop or a missing record ends at the last known one). */
export function resolve(id, byId) {
  let cur = byId.get(id), n = 0;
  while (cur && cur.mergedInto && byId.has(cur.mergedInto) && n++ < 8) cur = byId.get(cur.mergedInto);
  return cur || null;
}
/** The catalogue as the person sees it: merged-away records are hidden. */
export const live = (catalog) => catalog.filter((c) => !c.deleted && !c.mergedInto);

/** Is this trip hotel the same place as that catalogue entry? Same `catalogId`, else the same name (and the same town when both have one). */
export function sameStay(h, c, cities = []) {
  if (h.catalogId) return h.catalogId === c.id;
  if (key(h.name) !== key(c.name)) return false;
  // a trip hotel has an address, not a town: it is another place only when the address names a DIFFERENT known town and not this entry's
  const addr = fold(h.address || ''), mine = fold(c.city || '');
  if (addr && mine && !addr.includes(mine) && cities.some((x) => fold(x) !== mine && addr.includes(fold(x)))) return false;
  const a = fold(h.city || ''); return !a || !mine || a === mine;
}
/** The town of a trip hotel from its address ("Kneza Miloša 1, Zlatibor" → "Zlatibor"; a plain town stays); '' when it looks like a street only. */
export const townOf = (address) => { const last = String(address || '').split(',').pop().trim(); return last && !/\d/.test(last) ? last : ''; };
/**
 * Usage per live catalogue id from the trips' hotels: { n: number of distinct trips, last: newest trip date (YYYY-MM-DD or '') }.
 * tripHotels: every trip's hotel records (allTrips('hotel')); dateOf(planId) → the trip's start date.
 */
export function usage(catalog, tripHotels, dateOf = () => '', ownerOf = (h) => h.planId || '') {
  const byId = new Map(catalog.map((c) => [c.id, c])), shown = live(catalog), cities = [...new Set(shown.map((c) => c.city).filter(Boolean))], out = new Map(shown.map((c) => [c.id, { n: 0, trips: new Set(), last: '' }]));
  for (const h of tripHotels) {
    if (h.deleted) continue;
    const via = h.catalogId ? resolve(h.catalogId, byId) : null, c = via && out.has(via.id) ? via : shown.find((x) => sameStay(h, x, cities));
    if (!c) continue;
    const u = out.get(c.id), pid = ownerOf(h) || '', d = dateOf(pid) || '';
    if (!u.trips.has(pid)) { u.trips.add(pid); u.n++; }
    if (d > u.last) u.last = d;
  }
  return new Map([...out].map(([id, u]) => [id, { n: u.n, last: u.last }]));
}

/** Rank a free-text query against names (prefix first, then whole word, then substring) and places. 0 = no match. */
export function score(q, name, place = '') {
  const f = fold(q); if (!f) return 1;
  const n = fold(name), k = key(name), p = fold(place);
  if (n.startsWith(f) || k.startsWith(f)) return 4;
  if (words(name).some((w) => w.startsWith(f)) || f.split(' ').every((w) => n.split(' ').some((x) => x.startsWith(w)))) return 3;
  if (n.includes(f)) return 2;
  if (p.includes(f)) return 1.5;
  return 0;
}
/**
 * The sections of "Dodaj hotel". Inputs: live catalogue, usage map, the current trip's hotels (inTrip), a place filter ('' = all), the query.
 * → { inTrip: [catalogue entries already in this trip], recent: [...], favorites: [...], results: [...], places: [{ place, n }] }
 * With a query, only `results` is filled (every match, best first); without one, `recent` (newest 4) and `favorites` (the rest of the stars).
 */
export function sections(catalog, use, inTripHotels, { q = '', place = '' } = {}) {
  const shown = live(catalog), cities = [...new Set(shown.map((c) => c.city).filter(Boolean))], inTrip = shown.filter((c) => inTripHotels.some((h) => sameStay(h, c, cities)));
  const placeOf = (c) => c.city || '', inPlace = (c) => !place || fold(placeOf(c)) === fold(place);
  const counts = new Map(); shown.forEach((c) => { const p = placeOf(c); if (p) counts.set(p, (counts.get(p) || 0) + 1); });
  const places = [...counts].map(([p, n]) => ({ place: p, n })).sort((a, b) => b.n - a.n || a.place.localeCompare(b.place, 'sr'));
  const u = (c) => use.get(c.id) || { n: 0, last: '' };
  if (fold(q)) {
    const results = shown.filter(inPlace).map((c) => [c, score(q, c.name, placeOf(c))]).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || u(b[0]).n - u(a[0]).n || a[0].name.localeCompare(b[0].name, 'sr')).map(([c]) => c);
    return { inTrip, recent: [], favorites: [], results, places };
  }
  const pool = shown.filter(inPlace), recent = pool.filter((c) => u(c).last).sort((a, b) => u(b).last.localeCompare(u(a).last) || u(b).n - u(a).n).slice(0, 4), seen = new Set(recent.map((c) => c.id));
  const favorites = pool.filter((c) => c.favorite && !seen.has(c.id)).sort((a, b) => u(b).n - u(a).n || a.name.localeCompare(b.name, 'sr'));
  return { inTrip, recent, favorites, results: [], places };
}

/** Possible duplicates among live entries: the same place (or one of them has no town) whose names match after dropping "Hotel" — or one name contains the other. → [[a, b], …] */
export function duplicates(catalog) {
  // two names can only be "the same hotel" when they share their first word, so entries are bucketed by it first (linear, not every pair: a catalogue can hold hundreds)
  const shown = live(catalog), out = [], buckets = new Map();
  const info = shown.map((c) => ({ c, k: key(c.name), city: fold(c.city || '') }));
  for (const x of info) { if (!x.k) continue; const first = x.k.split(' ')[0]; (buckets.get(first) || buckets.set(first, []).get(first)).push(x); }
  for (const list of buckets.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.city && b.city && a.city !== b.city) continue;
    if (a.k === b.k || a.k.startsWith(b.k + ' ') || b.k.startsWith(a.k + ' ')) out.push([a.c, b.c]);
  }
  return out;
}
const BLANK = (v) => v === undefined || v === null || v === '' || (typeof v === 'number' && Number.isNaN(v));
const FILL = ['city', 'stars', 'address', 'lat', 'lng', 'phone', 'email', 'contact', 'notes'];
/**
 * Merge `losers` into `keeper`: the keeper's blank fields are filled from the losers (first loser wins), a favorite stays a favorite;
 * each loser gets `mergedInto` (no tombstone: reads follow the chain, a later edit from another device just brings it back); trip hotels that pointed at a loser
 * point at the keeper (only the ones passed in — the caller leaves archived trips, which are read-only, to the chain).
 * → { keeperPatch, loserPatches: [[id, patch]], repoint: [[hotelId, { catalogId }]] }
 */
export function mergePlan(keeper, losers, tripHotels = []) {
  const keeperPatch = {};
  for (const f of FILL) if (BLANK(keeper[f])) { const l = losers.find((x) => !BLANK(x[f])); if (l) keeperPatch[f] = l[f]; }
  if (!keeper.favorite && losers.some((l) => l.favorite)) keeperPatch.favorite = 1;
  const ids = new Set(losers.map((l) => l.id));
  return { keeperPatch, loserPatches: losers.map((l) => [l.id, { mergedInto: keeper.id }]), repoint: tripHotels.filter((h) => h.catalogId && ids.has(h.catalogId)).map((h) => [h.id, { catalogId: keeper.id }]) };
}
/** What a trip hotel takes from the catalogue: place data and the reception's phone / e-mail — never the agency's private notes, contact person or favorite. */
export function tripHotelFields(c) {
  const f = { name: c.name, catalogId: c.id };
  for (const k of ['stars', 'address', 'lat', 'lng', 'phone', 'email']) if (!BLANK(c[k])) f[k] = c[k];
  if (c.city && !f.address) f.address = c.city;
  return f;
}
/** A catalogue entry from a row of the offline list (K's `searchStays`) or from a web / OSM candidate. */
export function entryFromStay(r, source = 'osm') {
  const e = { name: String(r.name || '').slice(0, 80), source };
  const town = r.town || r.city; if (town) e.city = String(town).slice(0, 60);
  if (Number.isInteger(r.stars) && r.stars >= 1 && r.stars <= 5) e.stars = r.stars;
  if (r.street) e.address = String(r.street).slice(0, 120);
  if (Number.isFinite(r.lat) && Number.isFinite(r.lng)) { e.lat = r.lat; e.lng = r.lng; }
  if (r.phone) e.phone = r.phone;
  if (typeof r.id === 'string' && /^osm:/.test(r.id)) e.osmId = r.id.slice(0, 30);
  return e;
}
