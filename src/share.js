// Sharing a plan (step 12) — first slice: the driver sheet (plan 3a).
// One function per audience builds a package from a WHITELIST of fields; the package travels inside the link
// (fragment → never sent to any server), compressed: JSON → deflate-raw → base64url, with a version and an expiry.
// Driver gets: trip, date, vehicle, stops (name, place, address, pin, time, who boards — full names, user's choice
// 2026-11-28 — how many get off), the guides' and agency's phones. Never: travelers' phones, ages, notes, tags, rooms.
import { all, get } from './store.js';
import { routeInfo } from './model.js';

export const SHARE_V = 1;

// ---------------- encoding ----------------
const b64u = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (s) => { const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/')); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; };
async function pipe(bytes, stream) { const r = new Blob([bytes]).stream().pipeThrough(stream); return new Uint8Array(await new Response(r).arrayBuffer()); }

/** Package → "1.<base64url>" */
export async function encodePkg(pkg) {
  const z = await pipe(new TextEncoder().encode(JSON.stringify(pkg)), new CompressionStream('deflate-raw'));
  return `${SHARE_V}.${b64u(z)}`;
}
/** "1.<base64url>" → package. Throws { code: 'bad' | 'newer' }. */
export async function decodePkg(s) {
  const m = /^(\d+)\.([\w-]+)$/.exec(String(s || '').trim());
  if (!m) throw Object.assign(new Error('bad link'), { code: 'bad' });
  if (+m[1] > SHARE_V) throw Object.assign(new Error('newer'), { code: 'newer' });
  let raw;
  try { raw = JSON.parse(new TextDecoder().decode(await pipe(unb64u(m[2]), new DecompressionStream('deflate-raw')))); }
  catch { throw Object.assign(new Error('bad link'), { code: 'bad' }); }
  return clean(raw);
}

// A link can be forged by anyone: every field is checked and coerced to the type the viewer expects (F1, agent check).
export const KINDS = ['drv', 'trv'];
const str = (v, max = 300) => (typeof v === 'string' ? v.slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : Number.isFinite(+v) && v !== '' && v !== null && typeof v !== 'object' ? +v : NaN);
const int = (v) => { const n = num(v); return Number.isFinite(n) ? Math.round(n) : 0; };
const strs = (v, max) => (Array.isArray(v) ? v.slice(0, 500).map((x) => str(x, max)) : []);
const date = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
function clean(p) {
  const bad = () => { throw Object.assign(new Error('bad link'), { code: 'bad' }); };
  if (!p || typeof p !== 'object' || Array.isArray(p)) bad();
  if (!KINDS.includes(p.k)) throw Object.assign(new Error('newer'), { code: p.k ? 'newer' : 'bad' });
  if (p.k === 'trv') return cleanTrv(p, bad);
  if (!Array.isArray(p.veh) || !Array.isArray(p.s)) bad();
  return {
    v: int(p.v), k: p.k, id: str(p.id, 80), exp: date(p.exp), trip: str(p.trip, 120), date: date(p.date), ag: str(p.ag, 80), ap: str(p.ap, 30),
    veh: [str(p.veh[0], 10), str(p.veh[1], 60), str(p.veh[2], 20)], drv: str(p.drv, 80),
    g: Array.isArray(p.g) ? p.g.slice(0, 10).map((x) => (Array.isArray(x) ? [str(x[0], 80), str(x[1], 30)] : ['', ''])) : [],
    s: p.s.slice(0, 60).map((x) => (Array.isArray(x) ? [['p', 'r', 'd'].includes(x[0]) ? x[0] : 'p', str(x[1], 120), str(x[2], 60), str(x[3], 120), num(x[4]), num(x[5]), int(x[6]), strs(x[7], 120), Math.max(0, int(x[8]))] : ['p', '', '', '', NaN, NaN, 0, [], 0])),
  };
}

// ---------------- the driver package ----------------
const r5 = (x) => (Number.isFinite(x) ? Math.round(x * 1e5) / 1e5 : null);
const addDays = (d, n) => { const t = new Date(d + 'T12:00'); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); };
const fullName = (p) => `${p.firstName} ${p.lastName}`.trim();

/**
 * Whitelisted driver sheet for one vehicle. Stop: [kind 'p'|'r'|'d', name, city, address, lat, lng, minutes, [boarding names], dropping]
 * exp = return date (or departure) + 3 days; the viewer wipes itself after that.
 */
export function driverPackage(vehicleId, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const plan = all('plan')[0] || {}, v = get(vehicleId), route = all('route').find((r) => r.vehicleId === vehicleId);
  if (!v || !route) return null;
  const info = routeInfo(route), drv = get(v.driverId);
  const groups = [...new Set(info.riders.map((p) => p.groupId))].map(get).filter(Boolean);
  const guides = [...new Map(groups.map((g) => get(g.guideId)).filter(Boolean).map((s) => [s.id, [s.name, s.phone || '']])).values()];
  const K = { pickup: 'p', rest: 'r', drop: 'd' };
  return {
    v: SHARE_V, k: 'drv', id: `${v.id}.${plan.id || ''}`, exp: addDays(plan.returnDate || plan.date || today, 3),
    trip: plan.name || '', date: plan.date || '', ag: plan.agency || '', ap: plan.agencyPhone || '',
    veh: [`V${(v.order ?? 0) + 1}`, v.name || '', v.plate || ''], drv: drv?.name || v.driver || '', g: guides,
    s: info.stops.map((s) => [K[s.kind] || 'p', s.place.name || '', s.place.city || '', s.place.address || '', r5(s.place.lat), r5(s.place.lng), Math.round(s.arrive), s.board.map(fullName), s.drop.length]),
  };
}

const time = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : '');
function cleanTrv(p, bad) {
  if (!Array.isArray(p.s)) bad();
  const h = Array.isArray(p.h) ? p.h : null, gd = Array.isArray(p.gd) ? p.gd : null;
  return {
    v: int(p.v), k: 'trv', id: str(p.id, 80), at: Math.max(0, int(p.at)), exp: date(p.exp), trip: str(p.trip, 120), date: date(p.date), rd: date(p.rd), rt: time(p.rt), rp: str(p.rp, 120),
    ag: str(p.ag, 80), ap: str(p.ap, 30), lic: str(p.lic, 40), grp: str(p.grp, 120), gk: str(p.gk, 20), early: Math.min(120, Math.max(0, int(p.early))), tbd: p.tbd ? 1 : 0,
    s: p.s.slice(0, 20).map((x) => (Array.isArray(x) ? [str(x[0], 120), str(x[1], 60), str(x[2], 120), num(x[3]), num(x[4]), int(x[5])] : ['', '', '', NaN, NaN, 0])),
    h: h ? [str(h[0], 80), str(h[1], 120), str(h[2], 60), num(h[3]), num(h[4]), time(h[5])] : null,
    pk: strs(p.pk, 120).slice(0, 25), nt: str(p.nt, 1500), gd: gd ? [str(gd[0], 40), str(gd[1], 30)] : null,
    ph: typeof p.ph === 'string' && /^img\/[\w./-]+\.(jpe?g|png|webp)$/.test(p.ph) ? p.ph : '',
  };
}

/**
 * Parents' / travelers' page for one group (plan 3b). Whitelist: trip, dates, return time + place, the group's own pickup
 * places (one row per place, earliest time), hotel, packing list, notes, the guide's FIRST name (+ phone only when the
 * guide allowed it), agency + licence. Never: names, ages, phones of travelers, head counts, other groups' stops, rooms.
 */
export function travelerPackage(groupId, { today = new Date().toISOString().slice(0, 10), packingFallback = [] } = {}) {
  const plan = all('plan')[0] || {}, g = get(groupId);
  if (!g) return null;
  const pax = all('passenger', (p) => p.groupId === g.id), mine = new Set(pax.map((p) => p.id));
  const byPlace = new Map();
  for (const r of all('route')) {
    const info = routeInfo(r);
    for (const st of info.stops) if (st.kind === 'pickup' && st.board.some((p) => mine.has(p.id))) { const cur = byPlace.get(st.place.id); if (!cur || st.arrive < cur.min) byPlace.set(st.place.id, { pl: st.place, min: st.arrive }); }
  }
  const s = [...byPlace.values()].sort((a, b) => a.min - b.min).map(({ pl, min }) => [pl.name || '', pl.city || '', pl.address || '', r5(pl.lat), r5(pl.lng), Math.round(min)]);
  const h = get(g.hotelId), guide = get(g.guideId);
  const pk = String(plan.packing || '').split('\n').map((x) => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
  return {
    v: SHARE_V, k: 'trv', id: `${g.id}.${plan.id || ''}`, at: Date.now(), exp: addDays(plan.returnDate || plan.date || today, 3),
    trip: plan.name || '', date: plan.date || '', rd: plan.returnDate || '', rt: plan.returnTime || '', rp: plan.returnPlace || '',
    ag: plan.agency || '', ap: plan.agencyPhone || '', lic: plan.agencyLicense || '', grp: g.name || '', gk: g.kind || '',
    early: Number.isFinite(plan.earlyMin) ? plan.earlyMin : 15, tbd: pax.some((p) => !p.vehicleId) ? 1 : 0, s,
    h: h ? [h.name || '', h.address || '', h.city || '', r5(h.lat), r5(h.lng), h.checkIn || ''] : null,
    pk: (pk.length ? pk : packingFallback).slice(0, 25), nt: plan.notesParents || '',
    gd: guide ? [String(guide.name || '').split(' ')[0], guide.parentsPhone ? guide.phone || '' : ''] : null,
    ph: /^img\//.test(g.photo || '') ? g.photo : '',
  };
}

/** Fingerprint of what a page shows (everything except when it was made) — tells the planner a sent link went out of date. */
export function pkgSig(pkg) {
  const { at, ...rest } = pkg || {};
  const t = JSON.stringify(rest); let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** The link the planner sends: same folder as the app, light page, package in the fragment. */
export const viewerUrl = (payload, base = location.href) => new URL('v.html', base).href.replace(/[?#].*$/, '') + '#d=' + payload;

// ---------------- what the driver taps ----------------
/** Google Maps directions through every stop, in order; split into parts of at most 9 stops (Maps' limit per link). */
export function routeLinks(points, per = 9) {
  const pts = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)).map((p) => `${p.lat},${p.lng}`);
  const out = [];
  for (let i = 0; i < pts.length; i += per) {
    const part = pts.slice(i, i + per), dest = part.at(-1), mid = part.slice(0, -1);
    const origin = i ? `&origin=${pts[i - 1]}` : ''; // later parts start where the previous one ended
    out.push(`https://www.google.com/maps/dir/?api=1${origin}&destination=${dest}${mid.length ? `&waypoints=${mid.join('%7C')}` : ''}&travelmode=driving`);
  }
  return out;
}

const icsEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
const fold = (line) => { const out = []; let cur = ''; for (const ch of line) { if (new TextEncoder().encode(cur + ch).length > 74) { out.push(cur); cur = ' ' + ch; } else cur += ch; } out.push(cur); return out.join('\r\n'); };
const stamp = (date, min) => { // minutes past midnight of `date`; 24:10 is 00:10 the next day
  const d = new Date(date + 'T12:00'); d.setDate(d.getDate() + Math.floor(min / 1440));
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}00`;
};

/**
 * Calendar entry for the driver: starts at the first stop, ends at the last, one alarm 1 hour before (user's choice).
 * Local ("floating") times — the phone's calendar shows them as the trip's local time. Returns the .ics text.
 */
export function driverIcs({ uid, date, title, location, description, startMin, endMin, alarmText, url, alarms = [60], now = new Date() }) {
  const dt = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TOMA//vozac//SR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${uid}@toma`, `DTSTAMP:${dt}`, `DTSTART:${stamp(date, startMin)}`, `DTEND:${stamp(date, Math.max(endMin, startMin + 30))}`,
    `SUMMARY:${icsEsc(title)}`, `LOCATION:${icsEsc(location)}`, `DESCRIPTION:${icsEsc(description)}`, ...(url ? [`URL:${url}`] : []),
    ...alarms.flatMap((m) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(alarmText)}`, `TRIGGER:-PT${Math.floor(m / 60) ? `${Math.floor(m / 60)}H` : ''}${m % 60 ? `${m % 60}M` : ''}`, 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
