// Automatic room assignment — pure (no store access), deterministic, unit-tested.
//
// Per hotel (each traveler sleeps in their group's hotel):
//  1. Units that must share a room: a family (split into room-sized parts only if no room is big enough — every child
//     ≤ maxAge keeps an adult), and pairs that asked to be together ("želi sa") when they are compatible
//     (same group; same gender from 12 years on).
//  2. Pools: units are pooled by group and, for those 12+, by gender — rooms never mix groups or genders (rules
//     groupsSeparate / genderSeparate), families excepted.
//  3. Packing: families first into the smallest room that fits; then each pool fills rooms whose size it can use fully
//     (largest such room first, first-fit decreasing), so empty beds stay few. Travelers tagged for the ground floor or
//     reduced mobility get the lowest floor available.
//  4. Whoever does not fit stays without a room (never over capacity) and is reported.

const LOW = ['prizemlje', 'otežano kretanje'];

/**
 * @param {object} p
 * @param {Array} p.rooms     [{ id, hotelId, beds, floor, number }]
 * @param {Array} p.travelers [{ id, groupId, hotelId, familyId, gender, age, wantsWith, tags }]
 * @param {object} [p.options] { maxAge: 12 }
 * @returns {{ assign: Map<id, roomId|null>, unassigned: string[] }}
 */
export function assignRooms({ rooms, travelers, options = {} }) {
  const maxAge = options.maxAge ?? 12;
  const assign = new Map(travelers.map((t) => [t.id, null]));
  const byHotel = new Map();
  for (const t of travelers) { if (!t.hotelId) continue; if (!byHotel.has(t.hotelId)) byHotel.set(t.hotelId, []); byHotel.get(t.hotelId).push(t); }
  for (const [hotelId, people] of byHotel) {
    const free = rooms.filter((r) => r.hotelId === hotelId && r.beds > 0).sort((a, b) => a.beds - b.beds || a.floor - b.floor || String(a.number).localeCompare(String(b.number), undefined, { numeric: true }));
    if (!free.length) continue;
    const maxBeds = Math.max(...free.map((r) => r.beds));
    const units = buildUnits(people, maxBeds, maxAge);
    const low = (u) => u.some((t) => (t.tags || []).some((x) => LOW.includes(x)));
    const take = (size, wantLow) => { // smallest room that fits; low floor first when needed
      const fits = free.filter((r) => r.beds >= size);
      if (!fits.length) return null;
      const best = fits.reduce((a, b) => (a.beds !== b.beds ? (a.beds < b.beds ? a : b) : wantLow ? (a.floor <= b.floor ? a : b) : (a.floor >= b.floor ? a : b)));
      free.splice(free.indexOf(best), 1);
      return best;
    };
    const put = (room, us) => { for (const u of us) for (const t of u) assign.set(t.id, room.id); };
    // families (and family parts) — one room each
    for (const u of units.filter((x) => x.family).sort((a, b) => b.length - a.length)) { const r = take(u.length, low(u)); if (r) put(r, [u]); }
    // pools: group × gender (kids under 12 without family go with their group's pool by gender too)
    const pools = new Map();
    for (const u of units.filter((x) => !x.family)) { const k = `${u[0].groupId}|${u[0].gender}`; if (!pools.has(k)) pools.set(k, []); pools.get(k).push(u); }
    for (const [, pool] of [...pools].sort((a, b) => b[1].length - a[1].length)) {
      // low-floor people first so they get the ground-floor rooms
      pool.sort((a, b) => (low(b) - low(a)) || b.length - a.length);
      while (pool.length) {
        const left = pool.reduce((s, u) => s + u.length, 0);
        // ground floor / reduced mobility: choose among the lowest-floor rooms first
        const lowest = Math.min(...free.map((r) => r.floor));
        const cand = low(pool[0]) && free.some((r) => r.floor === lowest && r.beds >= pool[0].length) ? free.filter((r) => r.floor === lowest) : free;
        const sizes = [...new Set(cand.map((r) => r.beds))].sort((a, b) => b - a);
        const size = sizes.find((b) => b <= left && b >= pool[0].length) ?? sizes.filter((b) => b >= pool[0].length).sort((a, b) => a - b)[0];
        if (size == null) break;
        const room = cand === free ? take(size, low(pool[0])) : (() => { const r = cand.find((x) => x.beds === size); free.splice(free.indexOf(r), 1); return r; })();
        if (!room) break;
        const inRoom = []; let used = 0;
        for (let i = 0; i < pool.length && used < room.beds; i++) if (used + pool[i].length <= room.beds) { inRoom.push(pool[i]); used += pool[i].length; pool.splice(i, 1); i--; }
        put(room, inRoom);
      }
    }
  }
  return { assign, unassigned: travelers.filter((t) => !assign.get(t.id)).map((t) => t.id) };
}

function buildUnits(people, maxBeds, maxAge) {
  const units = [], fam = new Map(), single = [];
  for (const t of people) { if (t.familyId) { if (!fam.has(t.familyId)) fam.set(t.familyId, []); fam.get(t.familyId).push(t); } else single.push(t); }
  for (const members of fam.values()) {
    if (members.length <= maxBeds) { units.push(Object.assign([...members], { family: true })); continue; }
    // too big for any room: split into parts, each child ≤ maxAge with an adult
    const adults = members.filter((t) => t.age >= 18).sort((a, b) => b.age - a.age), others = members.filter((t) => t.age < 18).sort((a, b) => a.age - b.age);
    const parts = Math.ceil(members.length / maxBeds), out = Array.from({ length: parts }, () => []);
    adults.forEach((a, i) => out[i % parts].push(a));
    for (const c of others) { const tgt = out.filter((p) => p.length < maxBeds && (c.age > maxAge || p.some((x) => x.age >= 18))).sort((a, b) => a.length - b.length)[0] || out.sort((a, b) => a.length - b.length)[0]; tgt.push(c); }
    out.filter((p) => p.length).forEach((p) => units.push(Object.assign(p, { family: true })));
  }
  // "želi sa": compatible people who asked for each other become one unit (pairs, chains up to 3)
  const byId = new Map(single.map((t) => [t.id, t])), used = new Set();
  const ok = (a, b) => a.groupId === b.groupId && (a.gender === b.gender || (a.age < 12 && b.age < 12));
  for (const t of single) {
    if (used.has(t.id)) continue;
    const u = [t]; used.add(t.id);
    for (const id of t.wantsWith || []) { const q = byId.get(id); if (q && !used.has(q.id) && ok(t, q) && u.length < 3) { u.push(q); used.add(q.id); } }
    units.push(u);
  }
  return units;
}

/**
 * Gentle mode: everyone keeps their room; only travelers without a room are placed — first next to their family or their
 * own group and gender where beds are free, otherwise in an empty room (smallest that fits). Never over capacity,
 * never mixing groups or genders. → { assign, unassigned }
 */
export function placeUnassigned({ rooms, travelers, options = {} }) {
  const maxAge = options.maxAge ?? 12;
  const assign = new Map(travelers.map((t) => [t.id, t.roomId || null]));
  const inRoom = new Map(rooms.map((r) => [r.id, []]));
  for (const t of travelers) if (t.roomId && inRoom.has(t.roomId)) inRoom.get(t.roomId).push(t);
  const todo = travelers.filter((t) => !t.roomId || !inRoom.has(t.roomId));
  const byHotel = new Map();
  for (const t of todo) { if (!t.hotelId) continue; if (!byHotel.has(t.hotelId)) byHotel.set(t.hotelId, []); byHotel.get(t.hotelId).push(t); }
  for (const [hotelId, people] of byHotel) {
    const hr = rooms.filter((r) => r.hotelId === hotelId);
    if (!hr.length) continue;
    const units = buildUnits(people, Math.max(...hr.map((r) => r.beds)), maxAge).sort((a, b) => b.length - a.length);
    for (const u of units) {
      const fam = u[0].familyId, g = u[0].groupId;
      const fits = (r) => r.beds - inRoom.get(r.id).length >= u.length;
      const ok = (r) => { const o = inRoom.get(r.id); if (!o.length) return true; if (fam && o.some((x) => x.familyId === fam)) return true; if (o.some((x) => x.groupId !== g)) return false; const big = [...o, ...u].filter((x) => x.age >= 12); return !big.some((a) => big.some((b) => a.gender !== b.gender && !(a.familyId && a.familyId === b.familyId))) && (!u.some((x) => x.age <= maxAge) || [...o, ...u].some((x) => x.age >= 18)); };
      const score = (r) => { const o = inRoom.get(r.id); return (fam && o.some((x) => x.familyId === fam) ? 1000 : 0) + (o.length ? 100 : 0) - (r.beds - o.length - u.length) * 2 - r.floor * 0.1; };
      const cand = hr.filter((r) => fits(r) && ok(r)).sort((a, b) => score(b) - score(a))[0];
      if (!cand) continue;
      for (const t of u) { assign.set(t.id, cand.id); inRoom.get(cand.id).push(t); }
    }
  }
  return { assign, unassigned: travelers.filter((t) => !assign.get(t.id)).map((t) => t.id) };
}

/** Rule check on a proposed assignment (same rules as the room board): counts by severity + empty beds. */
export function evaluate({ rooms, travelers, assign, maxAge = 12 }) {
  const byRoom = new Map(rooms.map((r) => [r.id, []]));
  for (const t of travelers) { const r = assign.get(t.id); if (r && byRoom.has(r)) byRoom.get(r).push(t); }
  let errors = 0, warns = 0, infos = 0, empty = 0;
  const dets = [];
  for (const room of rooms) {
    const o = byRoom.get(room.id);
    if (!o.length) continue;
    empty += Math.max(0, room.beds - o.length);
    if (o.length > room.beds) { errors++; dets.push({ key: 'capacity', vars: { room: room.number, n: o.length, beds: room.beds } }); }
    if (o.some((p) => p.age <= maxAge) && !o.some((p) => p.age >= 18)) { errors++; dets.push({ key: 'kidsWithAdult', vars: { room: room.number, age: maxAge } }); }
    const big = o.filter((p) => p.age >= 12);
    if (big.some((a) => big.some((b) => a.gender !== b.gender && !(a.familyId && a.familyId === b.familyId)))) warns++;
    if (new Set(o.map((p) => p.groupId)).size > 1) warns++;
  }
  const fam = new Map();
  for (const t of travelers) if (t.familyId && assign.get(t.id)) { if (!fam.has(t.familyId)) fam.set(t.familyId, new Set()); fam.get(t.familyId).add(assign.get(t.id)); }
  const details = dets;
  for (const [f, s] of fam) if (s.size > 1) { errors++; const m = travelers.find((x) => x.familyId === f); details.push({ key: 'familyTogether', vars: { family: m?.lastName || '', rooms: [...s].map((id) => rooms.find((r) => r.id === id)?.number).join(', ') } }); }
  const ids = new Map(travelers.map((t) => [t.id, t])), seen = new Set();
  for (const t of travelers) for (const q of t.wantsWith || []) { const k = [t.id, q].sort().join('|'); if (seen.has(k) || !ids.has(q)) continue; seen.add(k); const a = assign.get(t.id), b = assign.get(q); if (a && b && a !== b) infos++; }
  return { errors, warns, infos, empty, details, unassigned: travelers.filter((t) => !assign.get(t.id)).length };
}
