// Address search for pickup places and hotels (plan 4.1) — OpenStreetMap's Nominatim, free and without an account.
//  • Only the typed place text is sent (never travelers' data). The browser sends TOMA's address as Referer.
//  • Nominatim's rules: at most 1 request per second, no search-as-you-type, cache results → one shared queue + a device cache.
//  • Names always in Serbian Latin: OSM's Latin name when there is one, otherwise converted from Cyrillic.
//  • Coordinates only ever come from here or from the planner's pin — never guessed.
import { local } from './store.js';

const URL_ = 'https://nominatim.openstreetmap.org/search';
const COUNTRIES = 'rs,ba,me,hr,mk'; // where Serbian agencies pick travelers up

const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š' };
/** Serbian Cyrillic → Latin (Љ→Lj, Њ→Nj, Џ→Dž; all-caps words stay all caps). */
export function toLatin(s) {
  return String(s ?? '').replace(/[Ѐ-ӿ]+/g, (word) => {
    const caps = word.length > 1 && word === word.toUpperCase();
    return [...word].map((ch) => {
      const low = ch.toLowerCase(), lat = CYR[low];
      if (lat == null) return ch;
      if (ch === low) return lat;
      return caps ? lat.toUpperCase() : lat[0].toUpperCase() + lat.slice(1);
    }).join('');
  });
}

const latinName = (r) => {
  const n = r.namedetails || {};
  return n['name:sr-Latn'] || n['name:sr_Latn'] || toLatin(n.name || r.name || String(r.display_name || '').split(',')[0]);
};
const addr = (a = {}) => ({
  street: toLatin([a.road || a.pedestrian || a.square, a.house_number].filter(Boolean).join(' ')),
  city: toLatin(a.city || a.town || a.village || a.municipality || ''),
  area: toLatin(a.suburb || a.city_district || a.quarter || ''),
});

/** One result as TOMA uses it. */
export function parseResult(r) {
  const a = addr(r.address), lat = Number(r.lat), lng = Number(r.lon);
  const x = r.extratags || {};
  const tags = { stars: x.stars || '', phone: x.phone || x['contact:phone'] || '', email: x.email || x['contact:email'] || '', website: x.website || x['contact:website'] || '' };
  return { name: latinName(r), street: a.street, city: a.city, area: a.area, kind: toLatin(r.type || r.addresstype || ''), lat, lng, tags };
}

// ---- one queue for every request: ≥ 1 s apart -------------------------------------------------------------------
let last = 0, chain = Promise.resolve();
const defaults = { fetchFn: (...a) => fetch(...a), now: () => Date.now(), sleep: (ms) => new Promise((r) => setTimeout(r, ms)), gapMs: 1100 };
function queued(fn, o) {
  const run = async () => { const wait = last + o.gapMs - o.now(); if (wait > 0) await o.sleep(wait); last = o.now(); return fn(); };
  const p = chain.then(run, run);
  chain = p.catch(() => {});
  return p;
}
export function _resetQueue() { last = 0; chain = Promise.resolve(); } // tests

const key = (q) => toLatin(String(q)).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Search for a place. Resolves to up to 5 results (may be empty). Errors carry .code: 'offline' | 'rate' | 'network'.
 * Results are cached on this device by the normalised text, so the same text is never asked twice.
 */
export async function searchPlaces(q, opts = {}) {
  const o = { ...defaults, ...opts };
  if (!key(q)) return [];
  const k = key(q) + (opts.extratags ? '#x' : '');
  const cache = o.cache || local.get('geo-cache', {});
  if (cache[k]) return cache[k];
  if (typeof navigator !== 'undefined' && navigator.onLine === false && !opts.fetchFn) throw Object.assign(new Error('offline'), { code: 'offline' });
  const url = `${URL_}?format=jsonv2&addressdetails=1&namedetails=1${opts.extratags ? '&extratags=1' : ''}&limit=5&countrycodes=${COUNTRIES}&accept-language=sr-Latn,sr,en&q=${encodeURIComponent(q)}`;
  const r = await queued(() => o.fetchFn(url, { headers: { Accept: 'application/json' } }).catch(() => { throw Object.assign(new Error('network'), { code: 'network' }); }), o);
  if (r.status === 429) throw Object.assign(new Error('rate'), { code: 'rate' });
  if (!r.ok) throw Object.assign(new Error('http ' + r.status), { code: 'network' });
  const out = (await r.json()).map(parseResult).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lng));
  if (!o.cache) { const all = local.get('geo-cache', {}); all[k] = out; const ks = Object.keys(all); if (ks.length > 300) delete all[ks[0]]; local.set('geo-cache', all); } else cache[k] = out;
  return out;
}
