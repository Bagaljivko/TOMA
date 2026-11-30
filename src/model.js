// Derived data for the views: route timings and loads, plan summary, room rule checks.
// Stage 1 has no optimizer — routes come from the sample plan — but everything shown on screen is computed from the
// stored records, so edits (moving a passenger to another room or vehicle) are reflected immediately.
import { live, isCancelled } from './cancel.js';
import { all, get } from './store.js';
import { roomNo as roomName } from './allotment.js';

// One muted category palette for vehicles and groups (bars, dots, map lines). No red: red means "error" in TOMA.
export const CATEGORY = ['#4C6EDB', '#D9773F', '#8B63C9', '#C45A86', '#5E9B48', '#B48A2C', '#2E93A3', '#6E7F96']; // indigo, terracotta, plum, rose, moss, ochre, teal, slate
export const VEHICLE_COLORS = CATEGORY;
export const GROUP_COLORS = { school: CATEGORY[0], seniors: CATEGORY[5], families: CATEGORY[3], company: CATEGORY[2], individual: CATEGORY[6] };
export const vehicleColor = (v) => v?.color || VEHICLE_COLORS[(v?.order ?? 0) % VEHICLE_COLORS.length];
export const groupColor = (g) => g?.color || GROUP_COLORS[g?.kind] || '#64748b';

const R = 6371;
export function km([a, b], [c, d]) {
  const rad = Math.PI / 180, x = Math.sin(((c - a) * rad) / 2), y = Math.sin(((d - b) * rad) / 2);
  return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * rad) * Math.cos(c * rad) * y * y));
}
export const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
const at = (rec) => (rec && Number.isFinite(rec.lat) && Number.isFinite(rec.lng) ? [rec.lat, rec.lng] : null); // no map pin yet → skipped

/** Road distance and driving time between two points, as every screen estimates them (straight line × road factor; town vs. open road). */
export const roadKm = (a, b) => km(a, b) * 1.08;
export const driveMin = (leg) => (leg / (leg < 20 ? 32 : 76)) * 60;

/**
 * One vehicle's route with arrival times, boarding/drop-off and load after each stop.
 * A return leg (plan 6.4: kind 'back', see src/days.js) runs the other way: everyone boards at their hotel, gets off at
 * their own pickup place, and whoever is left gets off at the last stop. paxOf = whose travelers it carries (the vehicle
 * they came with), so the bus that drives home can be a different one.
 */
export function routeInfo(route) {
  const vehicle = get(route.vehicleId), back = route.kind === 'back';
  const riders = all('passenger', live((p) => p.vehicleId === (route.paxOf || route.vehicleId)));
  const hotelOf = (p) => get(p.groupId)?.hotelId;
  const hotelStops = back ? new Set(route.stops.filter((s) => s.kind === 'pickup').map((s) => s.ref)) : null;
  let firstPickup = true;
  let clock = toMin(route.start), dist = 0, load = 0, prev = null;
  const onboard = new Set(), path = [], stops = [];
  route.stops.forEach((s, i) => {
    const place = get(s.ref), here = at(place);
    if (!here) return;
    let leg = 0;
    if (prev) {
      const pts = [prev, ...(s.via || []), here];
      for (let k = 1; k < pts.length; k++) leg += km(pts[k - 1], pts[k]);
      leg *= 1.08; // road vs. straight-line factor
      path.push(...pts.slice(1));
      clock += driveMin(leg); // city vs. highway
    } else path.push(here);
    dist += leg;
    const arrive = clock;
    const last = i === route.stops.length - 1;
    let board, drop;
    if (back) { // home: board at the hotel (whoever has no hotel on this leg boards at its first one), off at the own pickup place
      board = s.kind === 'pickup' ? riders.filter((p) => !onboard.has(p) && (hotelOf(p) === s.ref || (firstPickup && !hotelStops.has(hotelOf(p))))) : [];
      if (s.kind === 'pickup') firstPickup = false;
      drop = s.kind === 'drop' ? [...onboard].filter((p) => last || p.pickupId === s.ref) : [];
    } else {
      board = s.kind === 'pickup' ? riders.filter((p) => p.pickupId === s.ref) : [];
      drop = s.kind === 'drop' ? [...onboard].filter((p) => last || hotelOf(p) === s.ref) : [];
    }
    board.forEach((p) => onboard.add(p)); drop.forEach((p) => onboard.delete(p));
    load = onboard.size;
    clock += s.kind === 'pickup' ? 6 + board.length * 0.2 : s.kind === 'rest' ? 25 : back && !last ? 3 + drop.length * 0.1 : 0;
    stops.push({ ...s, n: stops.length + 1, idx: i, place, arrive, depart: clock, board, drop, load, leg });
    prev = here;
  });
  const maxLoad = Math.max(0, ...stops.map((s) => s.load));
  return { route, vehicle, stops, path, km: dist, minutes: (stops.at(-1)?.arrive ?? toMin(route.start)) - toMin(route.start), start: toMin(route.start), end: stops.at(-1)?.arrive ?? 0, riders, maxLoad };
}

export function planSummary() {
  const vehicles = all('vehicle');
  const routes = all('route').map(routeInfo);
  const pax = all('passenger', live());
  const unserved = pax.filter((p) => !p.vehicleId || !routes.some((r) => r.vehicle?.id === p.vehicleId));
  const used = routes.filter((r) => r.riders.length);
  return {
    vehicles, routes, pax, unserved,
    km: routes.reduce((s, r) => s + r.km, 0),
    driveMin: routes.reduce((s, r) => s + r.minutes, 0),
    lastArrival: Math.max(0, ...routes.map((r) => r.end)),
    firstStart: Math.min(...routes.map((r) => r.start)),
    used: used.length, seats: used.reduce((s, r) => s + (r.vehicle?.seats || 0), 0), served: pax.length - unserved.length,
  };
}

/**
 * Why a traveler has no seat — the same checks the route solver makes, in its order:
 * noPickup (no pickup place, or it has no location) · noHotel (group without a hotel with a location) ·
 * noVehicles (no vehicle with seats) · family (family bigger than the largest vehicle) · noSeat (not placed yet / no room left).
 */
export function unservedReason(p) {
  const hasLoc = (x) => x && Number.isFinite(x.lat) && Number.isFinite(x.lng);
  if (!hasLoc(get(p.pickupId))) return 'noPickup';
  if (!hasLoc(get(get(p.groupId)?.hotelId))) return 'noHotel';
  const maxSeats = Math.max(0, ...all('vehicle').map((v) => v.seats || 0));
  if (!maxSeats) return 'noVehicles';
  if (p.familyId && all('passenger', live((x) => x.familyId === p.familyId)).length > maxSeats) return 'family';
  return 'noSeat';
}

// ---------------- rooms ----------------
export function occupancy() {
  const byRoom = new Map(all('room').map((r) => [r.id, []]));
  const unassigned = [];
  for (const p of all('passenger', live())) { if (p.roomId && byRoom.has(p.roomId)) byRoom.get(p.roomId).push(p); else unassigned.push(p); }
  return { byRoom, unassigned };
}

/**
 * Check the room plan against the enabled rules (placeholders are skipped).
 * → { issues: [{ key, severity, roomIds, paxIds, vars }], byRoom: Map(roomId → issues[]) }
 */
export function roomChecks(occ = occupancy()) {
  const rules = Object.fromEntries(all('rule').filter((r) => r.enabled && !r.placeholder).map((r) => [r.key, r]));
  const issues = [];
  const rooms = all('room');
  const push = (key, roomIds, paxIds, vars = {}) => issues.push({ key, severity: rules[key].severity, roomIds, paxIds, vars });
  const roomNo = (id) => roomName(get(id)) || '?';
  for (const room of rooms) {
    const occ0 = occ.byRoom.get(room.id) || [];
    if (!occ0.length) continue;
    if (rules.capacity && occ0.length > room.beds) push('capacity', [room.id], occ0.map((p) => p.id), { room: roomName(room), n: occ0.length, beds: room.beds });
    if (rules.kidsWithAdult) {
      const max = rules.kidsWithAdult.params?.maxAge ?? 12;
      if (occ0.some((p) => p.age <= max) && !occ0.some((p) => p.age >= 18)) push('kidsWithAdult', [room.id], occ0.filter((p) => p.age <= max).map((p) => p.id), { room: roomName(room), age: max });
    }
    if (rules.genderSeparate) {
      const big = occ0.filter((p) => p.age >= 12);
      const clash = big.some((a) => big.some((b) => a.gender !== b.gender && !(a.familyId && a.familyId === b.familyId)));
      if (clash) push('genderSeparate', [room.id], big.map((p) => p.id), { room: roomName(room) });
    }
    if (rules.groupsSeparate && new Set(occ0.map((p) => p.groupId)).size > 1) push('groupsSeparate', [room.id], occ0.map((p) => p.id), { room: roomName(room) });
  }
  if (rules.familyTogether) {
    const fam = new Map();
    for (const p of all('passenger', live())) if (p.familyId && p.roomId) { if (!fam.has(p.familyId)) fam.set(p.familyId, []); fam.get(p.familyId).push(p); }
    for (const [, members] of fam) {
      const rs = [...new Set(members.map((p) => p.roomId))];
      if (rs.length > 1) push('familyTogether', rs, members.map((p) => p.id), { family: members[0].lastName, rooms: rs.map(roomNo).join(', ') });
    }
  }
  if (rules.wantsWith) {
    const seen = new Set();
    for (const p of all('passenger', live())) for (const qid of p.wantsWith || []) {
      const q = get(qid), k = [p.id, qid].sort().join('|');
      if (!q || isCancelled(q) || seen.has(k) || !p.roomId || !q.roomId || p.roomId === q.roomId) continue;
      seen.add(k);
      push('wantsWith', [p.roomId, q.roomId], [p.id, q.id], { a: `${p.firstName} ${p.lastName}`, b: `${q.firstName} ${q.lastName}` });
    }
  }
  const order = { error: 0, warn: 1, info: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  const byRoom = new Map();
  for (const is of issues) for (const r of is.roomIds) { if (!byRoom.has(r)) byRoom.set(r, []); byRoom.get(r).push(is); }
  return { issues, byRoom };
}
export const worst = (list = []) => (list.some((i) => i.severity === 'error') ? 'error' : list.some((i) => i.severity === 'warn') ? 'warn' : list.length ? 'info' : '');

/** Passenger labels used across screens. */
export function paxTags(p) {
  const out = [];
  if (p.familyId) out.push({ k: 'family', ic: 'family' });
  if (p.age < 18) out.push({ k: 'child', ic: 'child' });
  if (p.wantsWith?.length) out.push({ k: 'wants', ic: 'link' });
  return out;
}
export const groupPax = (gid) => all('passenger', live((p) => p.groupId === gid));

// ---------------- groups overview ----------------
/** A group's readiness: when it leaves (first boarding), which vehicles, and what is missing (room, transport, guide). */
export function groupStatus(g, infos = all('route').map(routeInfo)) {
  const pax = groupPax(g.id), ids = new Set(pax.map((p) => p.id));
  const vehicles = [...new Set(pax.map((p) => p.vehicleId).filter(Boolean))].map((id) => get(id)).filter(Boolean).sort((a, b) => a.order - b.order);
  let departure = null;
  for (const r of infos) for (const s of r.stops) if (s.board.some((p) => ids.has(p.id))) departure = departure == null ? s.arrive : Math.min(departure, s.arrive);
  const noRoom = pax.filter((p) => !p.roomId).length, noBus = pax.filter((p) => !p.vehicleId).length;
  const guide = g.guideId ? get(g.guideId) : null;
  const level = noBus ? 'bad' : noRoom || !guide ? 'warn' : 'ok';
  return { pax, vehicles, departure, noRoom, noBus, guide, noGuide: !guide, level };
}
export const hhmm = (min) => { if (min == null) return '—'; const m = Math.round(min); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }; // round first: 899.6 is 15:00, never 14:60
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
/** "11.–13. XII 2026" (Serbian style, used in both languages: short and unambiguous). */
export function dateRange(from, to) {
  const a = new Date(from + 'T12:00'), b = new Date((to || from) + 'T12:00');
  if (isNaN(a)) return '';
  const sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
  return sameMonth ? `${a.getDate()}.–${b.getDate()}. ${ROMAN[a.getMonth()]} ${a.getFullYear()}` : `${a.getDate()}. ${ROMAN[a.getMonth()]} – ${b.getDate()}. ${ROMAN[b.getMonth()]} ${b.getFullYear()}`;
}
