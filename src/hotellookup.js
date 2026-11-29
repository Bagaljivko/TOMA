// Hotel "from the internet" (plans 4.2–4.4) — groundwork: candidates and fields from OpenStreetMap, gap-filling from the web
// through Gemini with Google Search (only values that come with a source), a free photo from Wikimedia Commons with author
// and licence. Screens (review sheet) wait for the mockup OK.
// Hard rules: coordinates never come from AI (only OSM or the planner's pin); a phone or e-mail is kept only if it looks
// right and has a source; when OSM and the web disagree, both are shown and the planner chooses.
import { searchPlaces, toLatin } from './geo.js';

const PHONE = /^\+?[\d\s/()-]{6,20}$/, EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const STAY = /hotel|hostel|guest_house|motel|apartment|chalet|resort/;
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
const site = (u) => (typeof u === 'string' && /^https?:\/\//.test(u) ? u : '');

/** OSM search for a hotel by name (+ town): places to stay first. */
export async function hotelCandidates(q, opts = {}) {
  const res = await searchPlaces(q, { ...opts, extratags: true });
  return [...res.filter((r) => STAY.test(r.kind)), ...res.filter((r) => !STAY.test(r.kind))];
}

/** One OSM result → review fields [{ key, value, src: 'OSM' }]. */
export function osmFields(r) {
  const f = [], add = (key, value) => { if (value !== '' && value != null) f.push({ key, value, src: 'OSM' }); };
  add('address', [r.street, r.city].filter(Boolean).join(', '));
  if (Number.isFinite(r.lat) && Number.isFinite(r.lng)) add('location', { lat: r.lat, lng: r.lng });
  const stars = parseInt(r.tags?.stars, 10); if (stars >= 1 && stars <= 5) add('stars', stars);
  if (PHONE.test(r.tags?.phone || '')) add('phone', r.tags.phone);
  if (EMAIL.test(r.tags?.email || '')) add('email', r.tags.email);
  add('website', site(r.tags?.website));
  return f;
}

/** The prompt for Gemini with Google Search: only what is still missing, JSON out, nothing invented. */
/** Ask Gemini (with Google Search) for the fields still missing. `generate` is gemini.js's generate(). → fields (may be empty) */
export async function groundedLookup(name, city, missing, { generate }) {
  if (!missing.length) return [];
  const { data } = await generate({ contents: [{ role: 'user', parts: [{ text: groundedPrompt(name, city, missing) }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0, maxOutputTokens: 1024 } });
  return groundedFields(data).filter((f) => missing.includes(f.key));
}

export const groundedPrompt = (name, city, missing) => `Find official information about the accommodation "${name}"${city ? ` in ${city}` : ''}, Serbia/region. Return ONLY JSON with these keys if you find them on a reliable page (the hotel's own site preferred): ${missing.join(', ')}. Use "HH:MM" for checkIn/checkOut. If not found, omit the key. Never guess. Never give coordinates.`;

/**
 * Gemini answer (with Google Search grounding) → fields [{ key, value, src: host, url }]. Values without a grounding source
 * are dropped; coordinates are ignored even if present; formats are checked.
 */
export function groundedFields(resp) {
  const cand = resp?.candidates?.[0], text = (cand?.content?.parts || []).map((p) => p.text || '').join('');
  const chunks = (cand?.groundingMetadata?.groundingChunks || []).map((c) => c?.web).filter((w) => site(w?.uri));
  const urls = chunks.map((w) => w.uri);
  if (!urls.length) return [];
  let o = {}; try { o = JSON.parse((text.match(/\{[\s\S]*\}/) || ['{}'])[0]); } catch { return []; }
  const ok = { checkIn: (v) => TIME.test(v), checkOut: (v) => TIME.test(v), phone: (v) => PHONE.test(v), email: (v) => EMAIL.test(v), website: (v) => !!site(v), description: (v) => typeof v === 'string' && v.length > 3 && v.length < 300 };
  // Gemini's grounding links are Google redirect addresses; the chunk title carries the real site name ("palisad.rs").
  const title = String(chunks[0].title || '').trim().toLowerCase().replace(/^www\./, '');
  const src = (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(title) ? title : host(urls[0])) || 'web';
  return Object.entries(ok).filter(([k, test]) => typeof o[k] === 'string' && test(o[k].trim())).map(([k]) => ({ key: k, value: k === 'description' ? toLatin(o[k].trim()) : o[k].trim(), src, url: urls[0] }));
}

/** OSM first; the web only fills gaps; when both have a different value, both are offered. */
export function mergeFields(osm, web) {
  const out = [], seen = new Set();
  for (const f of osm) {
    const w = web.find((x) => x.key === f.key);
    out.push(w && String(w.value).replace(/\s/g, '') !== String(f.value).replace(/\s/g, '') ? { key: f.key, options: [f, w] } : f);
    seen.add(f.key);
  }
  for (const w of web) if (!seen.has(w.key) && w.key !== 'location') out.push(w);
  return out;
}

/** A free photo of the hotel/place from Wikimedia Commons (author + licence for the credits), or null. */
export async function commonsPhoto(q, { fetchFn = (...a) => fetch(...a) } = {}) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=5&gsrsearch=${encodeURIComponent(q)}&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1200`;
  let j; try { const r = await fetchFn(url); if (!r.ok) return null; j = await r.json(); } catch { return null; }
  const pages = Object.values(j?.query?.pages || {}).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
  for (const p of pages) {
    const ii = p.imageinfo?.[0], m = ii?.extmetadata || {};
    if (!ii?.thumburl || !/\.(jpe?g|png|webp)$/i.test(ii.url || '')) continue;
    const strip = (h) => toLatin(String(h || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim());
    const licence = strip(m.LicenseShortName?.value);
    if (!/^(CC|Public domain|PD)/i.test(licence)) continue; // only free licences
    return { url: ii.thumburl, page: ii.descriptionurl || '', author: strip(m.Artist?.value) || 'Wikimedia Commons', licence, title: strip(p.title).replace(/^File:/, '') };
  }
  return null;
}
