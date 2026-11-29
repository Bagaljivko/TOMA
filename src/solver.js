// Route solver — which vehicle picks up whom, in what order, and drops them at their hotel.
// Pure function (no store access) so it is fast, deterministic and unit-tested.
//
//  1. Units: travelers grouped by (pickup place, hotel). Families never split. A unit bigger than the largest vehicle is split
//     into chunks that fit (families stay whole).
//  2. Savings merge (Clarke–Wright): start with one route per unit; repeatedly merge the pair of routes that saves the most
//     kilometres, as long as every route can still get its own vehicle (exact check: sorted demands vs sorted seats).
//     While there are more routes than vehicles, merges are forced even when they cost kilometres.
//  3. Order: best order of pickups (exhaustive up to 7, otherwise nearest-neighbour + 2-opt), then hotels (closest first).
//  4. Vehicles: largest load gets the smallest vehicle that fits (keeps big coaches free and empty seats low).
//  5. Rest stop on long trips (> 150 km): inserted where it adds the least distance (at most 25 km detour).
//  6. Start time: so the last stop is reached by `arriveBy` (never before 05:00), rounded to 5 minutes.
// Distances are straight-line × 1.08 (no routing engine yet); road shapes known from earlier routes are reused for drawing.

const R = 6371;
export function km([a, b], [c, d]) {
  const r = Math.PI / 180, x = Math.sin(((c - a) * r) / 2), y = Math.sin(((d - b) * r) / 2);
  return 2 * R * Math.asin(Math.sqrt(x * x + Math.cos(a * r) * Math.cos(c * r) * y * y));
}
const ROAD = 1.08;
const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
export const hhmm = (min) => { const m = Math.round(min); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }; // round first — never HH:60

/**
 * @param {object} p
 * @param {Array} p.vehicles  [{ id, seats, order }]
 * @param {Array} p.travelers [{ id, pickupId, hotelId, familyId }]
 * @param {Map|object} p.places id → { lat, lng, kind } (pickups, hotels and rest stops)
 * @param {Array} [p.legs]    known road shapes: [{ from, to, via }]
 * @param {object} [p.options] { arriveBy: '11:00', restAfterKm: 150 }
 */
export function solve({ vehicles, travelers, places, legs = [], options = {} }) {
  const P = places instanceof Map ? places : new Map(Object.entries(places));
  const at = (id) => { const p = P.get(id); return p && Number.isFinite(p.lat) && Number.isFinite(p.lng) ? [p.lat, p.lng] : null; }; // no map pin yet → not routable
  const dist = (a, b) => km(at(a), at(b)) * ROAD;
  const arriveBy = toMin(options.arriveBy || '11:00'), restAfter = options.restAfterKm ?? 150;
  const fleet = [...vehicles].filter((v) => v.seats > 0).sort((a, b) => b.seats - a.seats || a.order - b.order);
  const maxSeats = fleet[0]?.seats || 0;

  // 1. units ----------------------------------------------------------------------------------------------------
  const byKey = new Map();
  for (const t of travelers) {
    if (!at(t.pickupId) || !at(t.hotelId)) continue;
    const k = `${t.pickupId}|${t.hotelId}`;
    if (!byKey.has(k)) byKey.set(k, []);
    byKey.get(k).push(t);
  }
  let units = [];
  for (const [k, list] of byKey) {
    const [pickup, hotel] = k.split('|');
    const blocks = [], fam = new Map();
    for (const t of list) { if (t.familyId) { if (!fam.has(t.familyId)) { fam.set(t.familyId, []); blocks.push(fam.get(t.familyId)); } fam.get(t.familyId).push(t); } else blocks.push([t]); }
    let cur = [];
    for (const b of blocks.sort((x, y) => y.length - x.length)) {
      if (cur.length + b.length > maxSeats && cur.length) { units.push({ pickup, hotel, pax: cur }); cur = []; }
      cur = cur.concat(b);
    }
    if (cur.length) units.push({ pickup, hotel, pax: cur });
  }
  const unservedIds = [];
  units = units.filter((u) => { if (u.pax.length > maxSeats) { unservedIds.push(...u.pax.map((t) => t.id)); return false; } return true; }); // a family bigger than any vehicle

  // route helpers -----------------------------------------------------------------------------------------------
  const demand = (r) => r.reduce((s, u) => s + u.pax.length, 0);
  const pathLen = (seq) => { let s = 0; for (let i = 1; i < seq.length; i++) s += dist(seq[i - 1], seq[i]); return s; };
  function order(r) {
    const pickups = [...new Set(r.map((u) => u.pickup))], hotels = [...new Set(r.map((u) => u.hotel))];
    let best = null;
    const tryHotels = (ps) => {
      const last = ps[ps.length - 1];
      const hs = [...hotels].sort((a, b) => dist(last, a) - dist(last, b));
      const seq = [...ps, ...hs], len = pathLen(seq);
      if (!best || len < best.len - 1e-9) best = { seq, len, pickups: ps, hotels: hs };
    };
    if (pickups.length <= 7) permute(pickups, tryHotels);
    else tryHotels(twoOpt(nearest(pickups, hotels), hotels));
    return best;
  }
  function nearest(ps, hs) { // start at the pickup farthest from the hotels, then always the closest next
    const rest = [...ps], far = rest.reduce((a, b) => (dist(b, hs[0]) > dist(a, hs[0]) ? b : a));
    const out = [far]; rest.splice(rest.indexOf(far), 1);
    while (rest.length) { const last = out[out.length - 1]; const nx = rest.reduce((a, b) => (dist(last, b) < dist(last, a) ? b : a)); out.push(nx); rest.splice(rest.indexOf(nx), 1); }
    return out;
  }
  function twoOpt(ps, hs) {
    let seq = [...ps], improved = true;
    const len = (s) => pathLen([...s, hs[0]]);
    while (improved) { improved = false; for (let i = 0; i < seq.length - 1; i++) for (let j = i + 1; j < seq.length; j++) { const c = [...seq.slice(0, i), ...seq.slice(i, j + 1).reverse(), ...seq.slice(j + 1)]; if (len(c) < len(seq) - 1e-9) { seq = c; improved = true; } } }
    return seq;
  }
  const cost = (r) => order(r).len;
  const fits = (routes) => { // exact: one vehicle per route
    if (routes.length > fleet.length) return false;
    const d = routes.map(demand).sort((a, b) => b - a);
    return d.every((x, i) => x <= fleet[i].seats);
  };

  // 2. savings merge ----------------------------------------------------------------------------------------------
  let routes = units.map((u) => [u]);
  const costs = new Map(routes.map((r) => [r, cost(r)]));
  for (;;) {
    let best = null;
    const forced = routes.length > fleet.length;
    for (let i = 0; i < routes.length; i++) for (let j = i + 1; j < routes.length; j++) {
      const a = routes[i], b = routes[j], m = [...a, ...b];
      if (demand(m) > maxSeats) continue;
      const next = routes.filter((x) => x !== a && x !== b).concat([m]);
      if (!fits(next) && !(forced && next.length >= fleet.length)) continue;
      const cm = cost(m), saving = costs.get(a) + costs.get(b) - cm;
      if ((saving > 1e-6 || forced) && (!best || saving > best.saving)) best = { a, b, m, cm, saving };
    }
    if (!best) break;
    routes = routes.filter((x) => x !== best.a && x !== best.b).concat([best.m]);
    costs.set(best.m, best.cm);
  }
  // still more routes than vehicles (not enough seats overall): leave the smallest loads unserved
  routes.sort((a, b) => demand(b) - demand(a));
  while (routes.length && !fits(routes)) {
    // drop the route that blocks the match with the fewest travelers
    const r = routes.length > fleet.length ? routes.pop() : routes.splice(routes.findIndex((x, i) => demand(x) > fleet[i].seats), 1)[0];
    unservedIds.push(...r.flatMap((u) => u.pax.map((t) => t.id)));
  }

  // 3–6. vehicles, order, rest stop, start time --------------------------------------------------------------------
  const free = [...fleet].sort((a, b) => a.seats - b.seats || a.order - b.order);
  const legMap = new Map(legs.map((l) => [`${l.from}>${l.to}`, l.via || []]));
  const rests = [...P.entries()].filter(([, p]) => p.kind === 'rest').map(([id]) => id);
  const assign = new Map();
  const out = routes.sort((a, b) => demand(b) - demand(a)).map((r) => {
    const v = free.splice(free.findIndex((x) => x.seats >= demand(r)), 1)[0];
    const o = order(r);
    let seq = o.seq.map((ref, i) => ({ ref, kind: i < o.pickups.length ? 'pickup' : 'drop' }));
    if (rests.length && o.len > restAfter) {
      let bestIns = null;
      for (const rs of rests) for (let i = 1; i < seq.length; i++) { const extra = dist(seq[i - 1].ref, rs) + dist(rs, seq[i].ref) - dist(seq[i - 1].ref, seq[i].ref); if (!bestIns || extra < bestIns.extra) bestIns = { rs, i, extra }; }
      if (bestIns && bestIns.extra < (options.restDetourKm ?? 25)) seq.splice(bestIns.i, 0, { ref: bestIns.rs, kind: 'rest' });
    }
    seq = seq.map((s, i) => ({ ...s, via: i ? legMap.get(`${seq[i - 1].ref}>${s.ref}`) || [] : [] }));
    for (const u of r) for (const t of u.pax) assign.set(t.id, v.id);
    // duration, same model as the route screen (city 32 km/h under 20 km, highway 76 km/h; stops take time)
    let minutes = 0, total = 0;
    seq.forEach((s, i) => {
      if (i) { const pts = [at(seq[i - 1].ref), ...s.via, at(s.ref)]; let leg = 0; for (let k = 1; k < pts.length; k++) leg += km(pts[k - 1], pts[k]) * ROAD; total += leg; minutes += (leg / (leg < 20 ? 32 : 76)) * 60; }
      const n = s.kind === 'pickup' ? r.filter((u) => u.pickup === s.ref).reduce((x, u) => x + u.pax.length, 0) : 0;
      if (i < seq.length - 1) minutes += s.kind === 'pickup' ? 6 + n * 0.2 : s.kind === 'rest' ? 25 : 0;
    });
    const start = Math.max(5 * 60, Math.floor((arriveBy - minutes) / 5) * 5);
    return { vehicleId: v.id, start: hhmm(start), stops: seq, km: total, minutes, load: demand(r), seats: v.seats };
  });
  for (const t of travelers) if (!assign.has(t.id)) assign.set(t.id, null);
  return { routes: out, assign, unserved: [...new Set(unservedIds.concat(travelers.filter((t) => !assign.get(t.id)).map((t) => t.id)))], km: out.reduce((s, r) => s + r.km, 0) };
}

function permute(arr, f, k = 0) {
  if (k === arr.length) { f([...arr]); return; }
  for (let i = k; i < arr.length; i++) { [arr[k], arr[i]] = [arr[i], arr[k]]; permute(arr, f, k + 1); [arr[k], arr[i]] = [arr[i], arr[k]]; }
}
