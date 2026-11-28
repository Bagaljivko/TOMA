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
  try { return JSON.parse(new TextDecoder().decode(await pipe(unb64u(m[2]), new DecompressionStream('deflate-raw')))); }
  catch { throw Object.assign(new Error('bad link'), { code: 'bad' }); }
}

// ---------------- the driver package ----------------
const r5 = (x) => Math.round(x * 1e5) / 1e5;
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
    v: SHARE_V, k: 'drv', exp: addDays(plan.returnDate || plan.date || today, 3),
    trip: plan.name || '', date: plan.date || '', ag: plan.agency || '', ap: plan.agencyPhone || '',
    veh: [`V${(v.order ?? 0) + 1}`, v.name || '', v.plate || ''], drv: drv?.name || v.driver || '', g: guides,
    s: info.stops.map((s) => [K[s.kind] || 'p', s.place.name || '', s.place.city || '', s.place.address || '', r5(s.place.lat), r5(s.place.lng), Math.round(s.arrive), s.board.map(fullName), s.drop.length]),
  };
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
const stamp = (date, min) => `${date.replace(/-/g, '')}T${String(Math.floor(min / 60) % 24).padStart(2, '0')}${String(Math.round(min % 60)).padStart(2, '0')}00`;

/**
 * Calendar entry for the driver: starts at the first stop, ends at the last, one alarm 1 hour before (user's choice).
 * Local ("floating") times — the phone's calendar shows them as the trip's local time. Returns the .ics text.
 */
export function driverIcs({ uid, date, title, location, description, startMin, endMin, alarmText, url, now = new Date() }) {
  const dt = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TOMA//vozac//SR', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
    `UID:${uid}@toma`, `DTSTAMP:${dt}`, `DTSTART:${stamp(date, startMin)}`, `DTEND:${stamp(date, Math.max(endMin, startMin + 30))}`,
    `SUMMARY:${icsEsc(title)}`, `LOCATION:${icsEsc(location)}`, `DESCRIPTION:${icsEsc(description)}`, ...(url ? [`URL:${url}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(alarmText)}`, 'TRIGGER:-PT1H', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
