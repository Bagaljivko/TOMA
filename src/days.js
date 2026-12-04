// The trip day by day (plan 6.4): the outbound day (today's routes), days at the destination — free, or with a day trip
// (izlet: from the hotel to one or more places and back) — and the return day (the way home, made from the outbound
// routes in one tap and then edited like them).
//
// Stored as records of type 'leg', so every screen that reads 'route' keeps meaning "the outbound day":
//   { kind: 'back', vehicleId, paxOf, start: 'HH:MM', stops: [{ ref, kind: 'pickup' (hotel) | 'rest' | 'drop', via? }], src }
//   { kind: 'trip', date, name, start, hotelId, places: [{ name, address, lat, lng, stay (min) }], groupIds, vehicleIds, note }
// Plain logic over records (db = { all, get }), unit-tested; the screens are in views/daysui.js and views/routes.js.
import { live } from './cancel.js';
import { all, get } from './store.js';
import { toMin, roadKm, driveMin, routeInfo, hhmm } from './model.js';

export const MAX_DAYS = 31; // a typing slip in the dates must not draw a year of days
const addDays = (d, n) => { const t = new Date(d + 'T12:00'); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const at = (p) => (p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? [p.lat, p.lng] : null);

/**
 * → [{ i, date, kind: 'out' | 'free' | 'trip' | 'back', trip }] from the departure date to the return date.
 * No return date → the outbound day only. Return on the departure day (a one-day trip) → that date twice: out, back.
 */
export function tripDays(db = { all, get }) {
  const plan = db.all('plan')[0];
  if (!plan || !DATE.test(plan.date || '')) return [];
  const days = [{ date: plan.date, kind: 'out' }];
  const end = DATE.test(plan.returnDate || '') && plan.returnDate >= plan.date ? plan.returnDate : '';
  if (end) {
    const trips = db.all('leg', (l) => l.kind === 'trip');
    for (let d = addDays(plan.date, 1), n = 0; d < end && n < MAX_DAYS; d = addDays(d, 1), n++) { const trip = trips.find((x) => x.date === d) || null; days.push({ date: d, kind: trip ? 'trip' : 'free', trip }); }
    days.push({ date: end, kind: 'back' });
  }
  return days.map((d, i) => ({ i, trip: null, ...d }));
}

export const backLegs = (db = { all, get }) => db.all('leg', (l) => l.kind === 'back' && db.get(l.vehicleId));

/** On the way home the hotel(s) stay first and the last stop is a drop-off (whoever is still on board gets off there). */
export const backOrderOk = (stops) => { const firstOther = stops.findIndex((s) => s.kind !== 'pickup'); return stops.length > 1 && stops.at(-1).kind === 'drop' && stops[0].kind === 'pickup' && !stops.slice(Math.max(0, firstOther)).some((s) => s.kind === 'pickup'); };

/** Day trips keep their place in the trip when its dates move: shifted with the departure date; the ones that fall outside are returned to be removed. */
export function shiftTrips(trips, oldDate, newDate, newReturn) {
  const delta = DATE.test(oldDate || '') && DATE.test(newDate || '') ? Math.round((new Date(newDate + 'T12:00') - new Date(oldDate + 'T12:00')) / 864e5) : 0;
  const moved = [], dropped = [];
  for (const l of trips) {
    const date = delta && DATE.test(l.date || '') ? addDays(l.date, delta) : l.date;
    if (!DATE.test(newDate || '') || !DATE.test(newReturn || '') || !(date > newDate && date < newReturn)) dropped.push(l.id);
    else if (date !== l.date) moved.push([l.id, { date }]);
  }
  return { moved, dropped };
}

/** Fingerprint of the outbound routes — a return made from them is out of date once it changes. */
export function outSig(db = { all, get }) {
  // built from what the records say (names, places on the map), not from their ids: a planner copy gives every record a new id and must keep the same fingerprint
  const what = (id) => { const x = db.get(id); return x ? [x.name || '', x.plate || '', Number.isFinite(x.lat) ? x.lat.toFixed(4) : '', Number.isFinite(x.lng) ? x.lng.toFixed(4) : ''].join('~') : '?'; };
  const txt = JSON.stringify(db.all('route').map((r) => [what(r.vehicleId), (r.stops || []).map((s) => `${s.kind[0]}${what(s.ref)}`)]));
  let h = 5381;
  for (let i = 0; i < txt.length; i++) h = ((h << 5) + h + txt.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * The way home from the outbound routes: same vehicles, the stops in reverse — the hotel first (boarding), rest stops,
 * then each pickup place as a drop-off. The road points between two stops are turned around with them.
 */
export function reverseRoutes(routes, start, src = '') {
  return routes.filter((r) => r.vehicleId && (r.stops || []).length > 1).map((r) => {
    const st = r.stops, stops = [];
    for (let i = st.length - 1; i >= 0; i--) {
      const s = st[i], via = i < st.length - 1 && Array.isArray(st[i + 1].via) && st[i + 1].via.length ? [...st[i + 1].via].reverse() : null;
      stops.push({ ref: s.ref, kind: s.kind === 'drop' ? 'pickup' : s.kind === 'pickup' ? 'drop' : s.kind, ...(via ? { via } : {}) });
    }
    return { kind: 'back', vehicleId: r.vehicleId, paxOf: r.vehicleId, start: parseClock(start) || '10:00', stops, src };
  });
}

/** When to leave the hotel on the way home, as a first guess: the earliest check-out among the hotels in use, else 10:00. */
export function defaultReturnStart(db = { all, get }) {
  const used = new Set(db.all('group').map((g) => g.hotelId).filter(Boolean));
  const outs = db.all('hotel', (h) => used.has(h.id) && TIME.test(h.checkOut || '')).map((h) => h.checkOut).sort();
  return outs[0] || '10:00';
}

/** A clock time as people type it on a phone keypad: '10:00', '9:30', '930', '9.30', '9,30', '10' → 'HH:MM'; anything else → ''. */
export function parseClock(text) {
  const s = String(text ?? '').trim();
  const m = /^(\d{1,2})[:.,\s]?([0-5]\d)$/.exec(s) || /^(\d{1,2})$/.exec(s);
  if (!m || +m[1] > 23) return '';
  return `${m[1].padStart(2, '0')}:${m[2] || '00'}`;
}

/** '2 h', '2h 30', '1:30', '90 min', '90' → minutes (0…24 h); anything else → null. */
export function parseStay(text) {
  const s = String(text ?? '').trim().toLowerCase().replace(',', '.');
  if (!s) return 0;
  let m;
  if ((m = /^(\d{1,2}):([0-5]\d)$/.exec(s))) return clamp(+m[1] * 60 + +m[2]);
  if ((m = /^(\d+(?:\.\d+)?)\s*(h|sat[a-z]*|č|c)\s*(?:(\d{1,2})\s*(?:m|min)?)?$/.exec(s))) return clamp(Math.round(+m[1] * 60) + (+m[3] || 0));
  if ((m = /^(\d+)\s*(m|min|minuta)?$/.exec(s))) return clamp(+m[1]);
  return null;
}
const clamp = (n) => Math.max(0, Math.min(24 * 60, Math.round(n)));
export const fmtStay = (min) => { const m = Math.max(0, Math.round(min || 0)), h = Math.floor(m / 60), r = m % 60; return h && r ? `${h} h ${r} min` : h ? `${h} h` : `${r} min`; };

/**
 * A day trip with its times: hotel → each place (arrival, stay) → hotel.
 * A place without a location is listed but skipped in the driving (its stay still counts).
 */
export function tripInfo(leg, db = { all, get }) {
  const hotel = db.get(leg.hotelId) || null, home = at(hotel);
  const start = toMin(TIME.test(leg.start || '') ? leg.start : '09:00');
  let clock = start, dist = 0, drive = 0, prev = home;
  const path = home ? [home] : [], stops = [];
  (leg.places || []).forEach((p, i) => {
    const here = at(p);
    let d = 0;
    if (here && prev) { d = roadKm(prev, here); const m = driveMin(d); clock += m; drive += m; }
    if (here) { path.push(here); prev = here; }
    dist += d;
    const stay = clamp(Number(p.stay) || 0);
    stops.push({ n: i + 1, place: p, located: !!here, arrive: here && (home || i) ? clock : here ? clock : null, stay, leg: d });
    clock += stay;
  });
  if (home && prev && prev !== home) { const d = roadKm(prev, home), m = driveMin(d); dist += d; drive += m; clock += m; path.push(home); }
  const groups = (leg.groupIds || []).map((id) => db.get(id)).filter(Boolean), gset = new Set(groups.map((g) => g.id));
  const vehicles = (leg.vehicleIds || []).map((id) => db.get(id)).filter(Boolean);
  const pax = db.all('passenger', live((p) => gset.has(p.groupId))).length, seats = vehicles.reduce((s, v) => s + (v.seats || 0), 0);
  return { leg, hotel, start, back: clock, km: dist, driveMin: drive, path, stops, groups, vehicles, pax, seats, short: Math.max(0, pax - seats), missing: stops.filter((s) => !s.located).length };
}

/** The fewest vehicles (largest first) that seat `pax` people — the first guess in the day-trip sheet. */
export function pickVehicles(vehicles, pax) {
  const out = []; let seats = 0;
  for (const v of [...vehicles].sort((a, b) => (b.seats || 0) - (a.seats || 0) || (a.order ?? 0) - (b.order ?? 0))) { if (seats >= pax) break; out.push(v.id); seats += v.seats || 0; }
  return out;
}

/** The return as a whole: legs with times, when it leaves and ends, whether the outbound changed since it was made. */
export function returnInfo(db = { all, get }, info = routeInfo) {
  const legs = backLegs(db), routes = legs.map((l) => info(l));
  if (!routes.length) return { made: false, routes: [], stale: false };
  const sig = outSig(db), last = routes.reduce((a, b) => (b.end > a.end ? b : a));
  const carried = new Set(legs.map((l) => l.paxOf || l.vehicleId));
  const left = db.all('passenger', live((p) => p.vehicleId && !carried.has(p.vehicleId))); // came with a vehicle that has no way home
  return { made: true, routes, stale: legs.some((l) => l.src && l.src !== sig), start: Math.min(...routes.map((r) => r.start)), end: last.end, lastPlace: last.stops.at(-1)?.place || null, left };
}

/**
 * Return time and place for one group — the single source for the parents' page and the guide's list once the return
 * is made (before that: what the trip details say). Several drop-off places → the earliest time, the places in order.
 */
export function returnFor(groupId, db = { all, get }, info = routeInfo) {
  const plan = db.all('plan')[0] || {}, legs = backLegs(db);
  if (!legs.length) return { time: plan.returnTime || '', place: plan.returnPlace || '', made: false };
  const mine = new Set(db.all('passenger', live((p) => p.groupId === groupId)).map((p) => p.id));
  const drops = [];
  for (const l of legs) for (const s of info(l).stops) if (s.drop.some((p) => mine.has(p.id))) drops.push({ min: s.arrive, name: [s.place.name, s.place.city].filter(Boolean).join(', ') });
  if (!drops.length) return { time: '', place: '', made: true }; // made, but nobody of this group rides home yet: say nothing rather than a time typed before (it is no longer on screen)
  drops.sort((a, b) => a.min - b.min);
  return { time: hhmm(drops[0].min), place: [...new Set(drops.map((d) => d.name))].join(' · ').slice(0, 120), made: true };
}
