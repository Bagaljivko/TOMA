// Sharing a plan (step 12) — first slice: the driver sheet (plan 3a).
// One function per audience builds a package from a WHITELIST of fields; the package travels inside the link
// (fragment → never sent to any server), compressed: JSON → deflate-raw → base64url, with a version and an expiry.
// Driver gets: trip, date, vehicle, stops (name, place, address, pin, time, who boards — full names, user's choice
// 2026-11-28 — how many get off), the guides' and agency's phones. Never: travelers' phones, ages, notes, tags, rooms.
import { live } from './cancel.js';
import { all, get, isSample } from './store.js';
import { routeInfo } from './model.js';
import { driverOf } from './schema.js';
import { roomNo } from './allotment.js';
import { returnFor } from './days.js';
import { swatch, validLogo } from './brand.js';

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
export const KINDS = ['drv', 'trv', 'gd'];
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
  if (p.k === 'gd') return cleanGd(p, bad);
  if (!Array.isArray(p.veh) || !Array.isArray(p.s)) bad();
  return {
    v: int(p.v), k: p.k, id: str(p.id, 80), at: Math.max(0, int(p.at)), exp: date(p.exp), trip: str(p.trip, 120), date: date(p.date), ag: str(p.ag, 80), ap: str(p.ap, 30),
    veh: [str(p.veh[0], 10), str(p.veh[1], 60), str(p.veh[2], 20)], drv: str(p.drv, 80),
    g: Array.isArray(p.g) ? p.g.slice(0, 10).map((x) => (Array.isArray(x) ? [str(x[0], 80), str(x[1], 30)] : ['', ''])) : [],
    s: p.s.slice(0, 60).map((x) => (Array.isArray(x) ? [['p', 'r', 'd'].includes(x[0]) ? x[0] : 'p', str(x[1], 120), str(x[2], 60), str(x[3], 120), num(x[4]), num(x[5]), int(x[6]), strs(x[7], 120), Math.max(0, int(x[8]))] : ['p', '', '', '', NaN, NaN, 0, [], 0])),
    ...cleanBrand(p), ...(p.demo ? { demo: 1 } : {}),
  };
}

export { clean as cleanPkg };

// ---------------- the driver package ----------------
const r5 = (x) => (Number.isFinite(x) ? Math.round(x * 1e5) / 1e5 : null);
const addDays = (d, n) => { const t = new Date(d + 'T12:00'); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); };
// branding (N8): colour = a swatch id; the logo only where it fits (the guide's encrypted list). Nothing is added when not set, so unbranded links stay as they were.
const brandOf = (plan, { logo = false, colour = true } = {}) => ({ ...(colour && swatch(plan.agencyColor) ? { ac: plan.agencyColor } : {}), ...(logo && validLogo(plan.agencyLogo) ? { lg: plan.agencyLogo } : {}) });
const cleanBrand = (p, logo = false) => ({ ...(swatch(p.ac) ? { ac: p.ac } : {}), ...(logo && validLogo(p.lg) ? { lg: p.lg } : {}) });
const fullName = (p) => `${p.firstName} ${p.lastName}`.trim();

/**
 * Whitelisted driver sheet for one vehicle. Stop: [kind 'p'|'r'|'d', name, city, address, lat, lng, minutes, [boarding names], dropping]
 * exp = return date (or departure) + 3 days; the viewer wipes itself after that.
 */
export function driverPackage(vehicleId, { today = new Date().toISOString().slice(0, 10), leg = null } = {}) {
  const plan = all('plan')[0] || {}, v = get(vehicleId), route = leg || all('route').find((r) => r.vehicleId === vehicleId); // leg: the way home (plan 6.4) — its own sheet, dated the return day
  if (!v || !route) return null;
  const info = routeInfo(route), drv = get(v.driverId);
  const groups = [...new Set(info.riders.map((p) => p.groupId))].map(get).filter(Boolean);
  const guides = [...new Map(groups.map((g) => get(g.guideId)).filter(Boolean).map((s) => [s.id, [s.name, s.phone || '']])).values()];
  const K = { pickup: 'p', rest: 'r', drop: 'd' };
  return {
    v: SHARE_V, k: 'drv', id: `${v.id}.${plan.id || ''}${leg ? '.b' : ''}`, at: Date.now(), exp: addDays(plan.returnDate || plan.date || today, 3),
    trip: plan.name || '', date: (leg ? plan.returnDate : '') || plan.date || '', ag: plan.agency || '', ap: plan.agencyPhone || '',
    veh: [`V${(v.order ?? 0) + 1}`, v.name || '', v.plate || ''], drv: drv?.name || v.driver || '', g: guides,
    s: info.stops.map((s) => [K[s.kind] || 'p', s.place.name || '', s.place.city || '', s.place.address || '', r5(s.place.lat), r5(s.place.lng), Math.round(s.arrive), s.board.map(fullName), s.drop.length]),
    ...brandOf(plan, { colour: plan.brandDriver === '1' }), // a bus company that drives for several agencies sees a neutral sheet unless the planner switches branding on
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
    ...cleanBrand(p), ...(p.demo ? { demo: 1 } : {}),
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
  const pax = all('passenger', live((p) => p.groupId === g.id)), mine = new Set(pax.map((p) => p.id));
  const byPlace = new Map();
  for (const r of all('route')) {
    const info = routeInfo(r);
    for (const st of info.stops) if (st.kind === 'pickup' && st.board.some((p) => mine.has(p.id))) { const cur = byPlace.get(st.place.id); if (!cur || st.arrive < cur.min) byPlace.set(st.place.id, { pl: st.place, min: st.arrive }); }
  }
  const s = [...byPlace.values()].sort((a, b) => a.min - b.min).map(({ pl, min }) => [pl.name || '', pl.city || '', pl.address || '', r5(pl.lat), r5(pl.lng), Math.round(min)]);
  const h = get(g.hotelId), guide = get(g.guideId);
  const pk = String(plan.packing || '').split('\n').map((x) => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean);
  const home = returnFor(g.id); // once the return is made in Rute it is the one source; before that, the trip details
  return {
    v: SHARE_V, k: 'trv', id: `${g.id}.${plan.id || ''}`, at: Date.now(), exp: addDays(plan.returnDate || plan.date || today, 3),
    trip: plan.name || '', date: plan.date || '', rd: plan.returnDate || '', rt: home.time, rp: home.place,
    ag: plan.agency || '', ap: plan.agencyPhone || '', lic: plan.agencyLicense || '', grp: g.name || '', gk: g.kind || '',
    early: Number.isFinite(plan.earlyMin) ? plan.earlyMin : 15, tbd: pax.some((p) => !p.vehicleId) ? 1 : 0, s,
    h: h ? [h.name || '', h.address || '', h.city || '', r5(h.lat), r5(h.lng), h.checkIn || ''] : null,
    pk: (pk.length ? pk : packingFallback).slice(0, 25), nt: plan.notesParents || '',
    gd: guide ? [String(guide.name || '').split(' ')[0], guide.parentsPhone ? guide.phone || '' : ''] : null,
    ph: /^img\//.test(g.photo || '') ? g.photo : '',
    ...brandOf(plan), // colour only: the link is also a QR code and must stay short
  };
}

const hash = (obj) => { const t = JSON.stringify(obj); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
/** Fingerprint of what a page shows (everything except when it was made and when it expires) — tells the planner a sent link went out of date.
 *  The expiry is left out: on a plan without dates it moves every day, which is not a change anyone has to be told about. */
export function pkgSig(pkg) { const { at, exp, ...rest } = pkg || {}; return hash(rest); }
/** What versions up to 0.16 stored (the expiry was part of it) — a link sent back then must still compare equal to the same page. */
export function pkgSigLegacy(pkg) { const { at, ...rest } = pkg || {}; return hash(rest); }
export const sameSig = (pkg, stored) => !!stored && (pkgSig(pkg) === stored || pkgSigLegacy(pkg) === stored);

/** The link the planner sends: same folder as the app, light page, package in the fragment. */
/** A package made from the SAMPLE: marked demo, valid for one day only (the viewer shows a "Primer" strip and keeps nothing). */
export const demoPkg = (pkg, today = new Date().toISOString().slice(0, 10)) => ({ ...pkg, demo: 1, exp: addDays(today, 1) });
export const viewerUrl = (payload, base = location.href) => new URL('v.html', base).href.replace(/[?#].*$/, '') + '#d=' + payload;

// ---------------- what the driver taps ----------------
/** Google Maps directions through every stop, in order; split into parts of at most 9 stops (Maps' limit per link). */
export function routeLinks(points, per = 9) { /* out:ok — map route URLs, no message text */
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
export const stamp = (date, min) => { // minutes past midnight of `date`; 24:10 is 00:10 the next day
  const d = new Date(date + 'T12:00'); d.setDate(d.getDate() + Math.floor(min / 1440));
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}T${String(Math.floor(m / 60)).padStart(2, '0')}${String(m % 60).padStart(2, '0')}00`;
};

const VTZ = ['BEGIN:VTIMEZONE', 'TZID:Europe/Belgrade', 'BEGIN:DAYLIGHT', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'TZNAME:CEST', 'DTSTART:19700329T020000', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'END:DAYLIGHT',
  'BEGIN:STANDARD', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'TZNAME:CET', 'DTSTART:19701025T030000', 'RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU', 'END:STANDARD', 'END:VTIMEZONE'];
/**
 * One calendar entry as .ics text: starts at `startMin`, ends at `endMin` (at least 30 min), alarms `alarms` minutes before.
 * Times carry the trip's zone (Europe/Belgrade, with its VTIMEZONE) so they land at the right hour wherever the phone is.
 * `uid` is stable (the same entry added again replaces itself); `seq` goes up when the time changes. Nothing here may carry a link to the sheet:
 * a driver's link holds the boarding passengers' names (tests/calendar.test.mjs).
 */
export function driverIcs({ uid, date, title, location, description, startMin, endMin, alarmText, alarms = [60], seq = 0, now = new Date() }) {
  const dt = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TOMA//kalendar//SR', 'CALSCALE:GREGORIAN', ...VTZ, 'BEGIN:VEVENT',
    `UID:${uid}@toma`, `DTSTAMP:${dt}`, `SEQUENCE:${seq}`, `DTSTART;TZID=Europe/Belgrade:${stamp(date, startMin)}`, `DTEND;TZID=Europe/Belgrade:${stamp(date, Math.max(endMin, startMin + 30))}`,
    `SUMMARY:${icsEsc(title)}`, `LOCATION:${icsEsc(location)}`, `DESCRIPTION:${icsEsc(description)}`,
    ...alarms.flatMap((m) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(alarmText)}`, `TRIGGER:-PT${Math.floor(m / 60) ? `${Math.floor(m / 60)}H` : ''}${m % 60 ? `${m % 60}M` : ''}`, 'END:VALARM']),
    'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}


// ---------------- the guide's list (plan 3c) ----------------
// Too big and too sensitive for a link: the package is ENCRYPTED on this device and stored as a file on the planner's
// Drive (readable by anyone with the link — but it is only ciphertext). The key travels only after # in the link, which
// browsers never send to any server. The same file is updated in place, so the link stays the same; deleting it revokes.
function cleanGd(p, bad) {
  if (!Array.isArray(p.s) || !Array.isArray(p.p)) bad();
  const h = Array.isArray(p.h) ? p.h : null;
  return {
    ...(p.demo ? { demo: 1 } : {}), v: int(p.v), k: 'gd', id: str(p.id, 80), at: Math.max(0, int(p.at)), exp: date(p.exp), trip: str(p.trip, 120), date: date(p.date), rd: date(p.rd),
    ag: str(p.ag, 80), ap: str(p.ap, 30), grp: str(p.grp, 120), gn: str(p.gn, 80), gk: str(p.gk, 20), rt: time(p.rt), rp: str(p.rp, 120),
    s: p.s.slice(0, 80).map((x) => (Array.isArray(x) ? [['p', 'r', 'd'].includes(x[0]) ? x[0] : 'p', str(x[1], 120), str(x[2], 60), str(x[3], 120), num(x[4]), num(x[5]), int(x[6]), strs(x[7], 120), Math.max(0, int(x[8])), str(x[9], 10)] : ['p', '', '', '', NaN, NaN, 0, [], 0, ''])),
    h: h ? [str(h[0], 80), str(h[1], 120), str(h[2], 60), num(h[3]), num(h[4]), time(h[5]), str(h[6], 30)] : null,
    p: p.p.slice(0, 400).map((x) => (Array.isArray(x) ? [str(x[0], 120), Math.max(0, int(x[1])), str(x[2], 10), str(x[3], 120), str(x[4], 300), str(x[5], 80), str(x[6], 30), ['a', 'd'].includes(x[7]) ? x[7] : ''] : ['', 0, '', '', '', '', '', ''])),
    d: Array.isArray(p.d) ? p.d.slice(0, 6).map((x) => (Array.isArray(x) ? [str(x[0], 80), str(x[1], 30), str(x[2], 10)] : ['', '', ''])) : [],
    ...cleanBrand(p, true),
  };
}

/**
 * Whitelisted list for the guide of one group: the group's stops (who boards where), its travelers with room, pickup,
 * health note and parent/guardian (name + phone, for emergencies), hotel, drivers, agency. Never: other groups' travelers,
 * travelers' own phones, document numbers, dates of birth, ordinary notes.
 * Stop: [kind, name, city, address, lat, lng, minutes, [this group's names boarding], this group's count getting off, vehicle]
 * Traveler: [name, age, room, pickup, health, guardian, guardian's phone, flag 'a' allergy | 'd' diet | '']
 */
export function guidePackage(groupId, { today = new Date().toISOString().slice(0, 10) } = {}) {
  const plan = all('plan')[0] || {}, g = get(groupId);
  if (!g) return null;
  const pax = all('passenger', live((p) => p.groupId === g.id)).sort((a, b) => fullName(a).localeCompare(fullName(b), 'sr')), mine = new Set(pax.map((p) => p.id));
  const K = { pickup: 'p', rest: 'r', drop: 'd' }, stops = [], drivers = new Map();
  for (const r of all('route')) {
    const info = routeInfo(r);
    if (!info.riders.some((p) => mine.has(p.id))) continue;
    const label = `V${(info.vehicle?.order ?? 0) + 1}`, drv = driverOf(info.vehicle);
    if (drv) drivers.set(info.vehicle.id, [drv.name || '', drv.phone || '', label]);
    for (const st of info.stops) {
      const board = st.board.filter((p) => mine.has(p.id)), drop = st.drop.filter((p) => mine.has(p.id)).length;
      if (st.kind === 'pickup' && !board.length) continue; // other groups' stops are not the guide's business
      stops.push([K[st.kind] || 'p', st.place.name || '', st.place.city || '', st.place.address || '', r5(st.place.lat), r5(st.place.lng), Math.round(st.arrive), board.map(fullName), drop, label]);
    }
  }
  stops.sort((a, b) => a[6] - b[6]);
  const h = get(g.hotelId), guide = get(g.guideId);
  const special = (p) => (p.tags || []).filter((x) => /^(alergij|veg)/i.test(x)).join(', ');
  const flag = (p) => (/alergi/i.test(`${p.health || ''} ${special(p)}`) ? 'a' : /vegetarijan|vegan/i.test(`${p.health || ''} ${special(p)}`) ? 'd' : '');
  return {
    v: SHARE_V, k: 'gd', id: `${g.id}.${plan.id || ''}`, at: Date.now(), exp: addDays(plan.returnDate || plan.date || today, 3),
    trip: plan.name || '', date: plan.date || '', rd: plan.returnDate || '', ag: plan.agency || '', ap: plan.agencyPhone || '', grp: g.name || '', gn: guide?.name || '', gk: g.kind || '', rt: returnFor(g.id).time, rp: returnFor(g.id).place,
    s: stops,
    h: h ? [h.name || '', h.address || '', h.city || '', r5(h.lat), r5(h.lng), h.checkIn || '', h.phone || ''] : null,
    p: pax.map((p) => [fullName(p), Number.isFinite(p.age) ? p.age : 0, roomNo(get(p.roomId)), get(p.pickupId)?.name || '', p.health || special(p), p.guardianName || '', p.guardianPhone || '', flag(p)]),
    d: [...drivers.values()],
    ...(isSample(g) || isSample(plan) ? { demo: 1 } : {}), // made from sample records: the page says so and keeps nothing on the phone
    ...brandOf(plan, { logo: true }),
  };
}

export const newKey = () => b64u(crypto.getRandomValues(new Uint8Array(32)));
const aesKey = (key, use) => crypto.subtle.importKey('raw', unb64u(key), 'AES-GCM', false, [use]);
const SEAL_V = 1;
/** package + key → bytes for the Drive file: [format 1][12-byte nonce][AES-256-GCM of the compressed package] */
export async function sealPkg(pkg, key) {
  const z = await pipe(new TextEncoder().encode(JSON.stringify(pkg)), new CompressionStream('deflate-raw'));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(key, 'encrypt'), z));
  const out = new Uint8Array(1 + 12 + ct.length); out[0] = SEAL_V; out.set(iv, 1); out.set(ct, 13);
  return out;
}
/** bytes + key → checked package. Throws { code: 'bad' | 'newer' } (wrong key, changed file, not a TOMA list). */
export async function openPkg(bytes, key) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b.length < 30) throw Object.assign(new Error('bad file'), { code: 'bad' });
  if (b[0] > SEAL_V) throw Object.assign(new Error('newer'), { code: 'newer' });
  let raw;
  try {
    const z = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(1, 13) }, await aesKey(key, 'decrypt'), b.slice(13)));
    raw = JSON.parse(new TextDecoder().decode(await pipe(z, new DecompressionStream('deflate-raw'))));
  } catch { throw Object.assign(new Error('bad file'), { code: 'bad' }); }
  return clean(raw);
}
/** The part of the link after v.html: #g=<version>.<Drive file id>.<key> */
export const guideHash = (fileId, key) => `#g=${SHARE_V}.${fileId}.${key}`;
export const hostedHash = (fileId, key) => `#t=${SHARE_V}.${fileId}.${key}`; // the parents' page on Drive (same sealed file as the guide list, its own tag)
export function parseHostedHash(hash) {
  const m = /[#&]t=(\d+)\.([\w-]+)\.([\w-]{43})(?:&|$)/.exec(String(hash || ''));
  return m ? { v: +m[1], id: m[2], key: m[3] } : null;
}
export function parseGuideHash(hash) {
  const m = /[#&]g=(\d+)\.([\w-]+)\.([\w-]{43})(?:&|$)/.exec(String(hash || ''));
  return m ? { v: +m[1], id: m[2], key: m[3] } : null;
}
/** Download a shared guide list without signing in (the browser key only works from TOMA's address — sent as the page address, never the part after #). Throws { code: 'gone' | 'network' }. */
export async function fetchShared(fileId, apiKey, fetchFn = (...a) => fetch(...a)) {
  let r;
  try { r = await fetchFn(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&key=${encodeURIComponent(apiKey)}`, { referrerPolicy: 'no-referrer-when-downgrade', cache: 'no-store' }); }
  catch { throw Object.assign(new Error('network'), { code: 'network' }); }
  if (r.status === 404 || r.status === 410) throw Object.assign(new Error('gone'), { code: 'gone' }); // the planner revoked the link (file deleted)
  if (!r.ok) throw Object.assign(new Error('http ' + r.status), { code: 'network' });
  return new Uint8Array(await r.arrayBuffer());
}
