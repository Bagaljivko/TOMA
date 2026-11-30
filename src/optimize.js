// "Optimizuj": runs the solver on the current plan, compares with what is there now, applies on request (with undo).
import { live } from './cancel.js';
import { all, get, create, update, updateMany, remove } from './store.js';
import { solve, km, routeTime, startTime } from './solver.js';

const place = (id) => get(id);
/** Length along stops and their road shapes — the same way the route screen measures. */
export function pathKm(stops) {
  let d = 0;
  for (let i = 1; i < stops.length; i++) {
    const a = place(stops[i - 1].ref), b = place(stops[i].ref);
    if (!a || !b || !Number.isFinite(a.lat) || !Number.isFinite(b.lat)) continue; // a place without its pin adds no distance
    const pts = [[a.lat, a.lng], ...(stops[i].via || []), [b.lat, b.lng]];
    for (let k = 1; k < pts.length; k++) d += km(pts[k - 1], pts[k]);
  }
  return d * 1.08;
}

export function propose(options = {}) {
  const plan = all('plan')[0] || {};
  const pax = all('passenger', live());
  const travelers = pax.map((p) => ({ id: p.id, pickupId: p.pickupId, hotelId: get(p.groupId)?.hotelId, familyId: p.familyId }));
  const places = new Map([...all('place'), ...all('hotel')].map((p) => [p.id, p]));
  const routes = all('route');
  const legs = routes.flatMap((r) => r.stops.slice(1).map((s, i) => ({ from: r.stops[i].ref, to: s.ref, via: s.via })));
  // Locks (plan 6.6) — what Optimizuj must not change:
  //  · lockPax: the vehicle's travelers stay in it and nobody is added. It and its people are taken out of the puzzle;
  //    with lockOrder as well its route is left exactly as it is, otherwise only its stop order is worked out again.
  //  · lockOrder alone: travelers may come and go, the stops it already has keep the planner's order.
  const vehicles = all('vehicle'), fixed = vehicles.filter((v) => v.lockPax), fixedIds = new Set(fixed.map((v) => v.id));
  const opts = { arriveBy: options.arriveBy || plan.arriveBy || '11:00', earliest: options.earliest || plan.startFrom || '05:00' };
  const routeOf = (v) => routes.find((r) => r.vehicleId === v.id);
  const keepOrder = vehicles.filter((v) => v.lockOrder && !v.lockPax && routeOf(v)).map((v) => { const st = routeOf(v).stops; return { vehicleId: v.id, order: st.filter((s) => s.kind !== 'rest').map((s) => s.ref), rests: st.map((s, i) => (s.kind === 'rest' && i ? { ref: s.ref, after: st[i - 1].ref } : null)).filter(Boolean) }; });
  const hasLoc = (id) => { const x = places.get(id); return !!x && Number.isFinite(x.lat) && Number.isFinite(x.lng); };
  /** A locked route as it is, with its times worked out again (arrive by / earliest start) — the stops are not touched. */
  const asItIs = (v, cur, mine, locked) => {
    const seq = cur.stops.filter((s) => hasLoc(s.ref)), t = seq.length > 1 ? routeTime(seq, (id) => [places.get(id).lat, places.get(id).lng], (ref) => mine.filter((p) => p.pickupId === ref).length) : { minutes: 0, km: 0 };
    const when = seq.length > 1 ? startTime(t.minutes, opts.arriveBy, opts.earliest) : { start: cur.start, late: false };
    return { vehicleId: v.id, start: when.start, stops: cur.stops, km: pathKm(cur.stops), minutes: t.minutes, load: mine.length, seats: v.seats, late: when.late, locked };
  };
  const issues = []; // what a lock leaves wrong — said in the panel, never fixed behind the planner's back
  const res = solve({ vehicles: vehicles.filter((v) => !fixedIds.has(v.id)), travelers: travelers.filter((t) => !fixedIds.has(get(t.id)?.vehicleId)), places, legs, options: { ...opts, keepOrder } });
  for (const v of fixed) {
    const mine = pax.filter((p) => p.vehicleId === v.id), cur = routeOf(v);
    for (const p of mine) res.assign.set(p.id, v.id); // nobody leaves a locked vehicle, whatever else happens
    if (!mine.length) continue; // locked and empty: kept out of the plan
    if (mine.length > v.seats) issues.push({ kind: 'over', v: v.id, n: mine.length, seats: v.seats });
    if (v.lockOrder && cur) {
      // the stops stay; whoever boards at a place that is not on them would be left standing — say so
      const stops = new Set(cur.stops.filter((s) => s.kind === 'pickup').map((s) => s.ref)), off = mine.filter((p) => !stops.has(p.pickupId)).length;
      if (off) issues.push({ kind: 'noStop', v: v.id, n: off });
      res.routes.push(asItIs(v, cur, mine, 'all')); continue;
    }
    // more people than seats: the solver would drop a stop to make it fit — keep the route as it is instead
    const own = mine.length > v.seats && cur ? null : solve({ vehicles: [v], travelers: travelers.filter((t) => get(t.id)?.vehicleId === v.id), places, legs, options: opts }).routes[0];
    if (own) res.routes.push({ ...own, load: mine.length, locked: 'pax' });
    else if (cur) res.routes.push(asItIs(v, cur, mine, 'pax')); // nothing to route (no locations yet), or too full: as it is
  }
  // a family with someone in a locked vehicle and someone outside cannot be kept together by the solver
  const famIn = new Set(pax.filter((p) => p.familyId && fixedIds.has(p.vehicleId)).map((p) => p.familyId));
  const split = new Set(pax.filter((p) => p.familyId && famIn.has(p.familyId) && res.assign.get(p.id) !== pax.find((q) => q.familyId === p.familyId && fixedIds.has(q.vehicleId)).vehicleId).map((p) => p.familyId)).size;
  if (split) issues.push({ kind: 'family', n: split });
  res.issues = issues;
  res.timesChanged = res.routes.some((r) => (routeOf({ id: r.vehicleId })?.start || '') !== r.start); // same plan, new times (a changed 'arrive by' or 'earliest start')
  for (const p of pax) if (!res.assign.has(p.id)) res.assign.set(p.id, null);
  res.orderLost = keepOrder.map((k) => k.vehicleId).filter((id) => !res.routes.some((r) => r.vehicleId === id && r.locked === 'order')); // order locked, but the vehicle no longer drives those stops
  res.locked = res.routes.filter((r) => r.locked).length; res.late = res.routes.filter((r) => r.late).length; res.options = opts;
  res.keepRoutes = new Set(fixed.map((v) => v.id)); // a locked vehicle's route is never removed, even when it has no travelers
  const usedNow = new Set(pax.map((p) => p.vehicleId).filter((v) => v && routes.some((r) => r.vehicleId === v)));
  const before = { km: routes.reduce((s, r) => s + pathKm(r.stops), 0), vehicles: usedNow.size, unserved: pax.filter((p) => !p.vehicleId || !usedNow.has(p.vehicleId)).length };
  const after = { km: res.routes.reduce((s, r) => s + pathKm(r.stops), 0), vehicles: res.routes.length, unserved: res.unserved.length };
  const moved = pax.filter((p) => (res.assign.get(p.id) || null) !== (p.vehicleId || null)).length;
  return { res, before, after, moved };
}

/** Writes the proposal into the plan. Returns undo(). */
export function apply({ res }) {
  const plan = all('plan')[0];
  const prevPax = all('passenger', live()).map((p) => [p.id, p.vehicleId ?? null]);
  const prevRoutes = all('route').map((r) => ({ id: r.id, vehicleId: r.vehicleId, start: r.start, stops: r.stops, order: r.order, planId: r.planId }));
  const prevOpt = plan?.optimizedAt;
  updateMany(all('passenger', live()).filter((p) => (res.assign.get(p.id) || null) !== (p.vehicleId || null)).map((p) => [p.id, { vehicleId: res.assign.get(p.id) || null }]));
  const created = [];
  res.routes.forEach((r, i) => {
    const cur = all('route').find((x) => x.vehicleId === r.vehicleId);
    if (r.locked === 'all' && cur) { if (cur.start !== r.start) update(cur.id, { start: r.start }); return; } // locked: the stops are not touched — only its start follows the trip's times
    const fields = { start: r.start, stops: r.stops.map(({ ref, kind, via }) => ({ ref, kind, via })), order: i };
    if (cur) update(cur.id, fields); else created.push(create('route', { planId: plan?.id, vehicleId: r.vehicleId, ...fields }).id);
  });
  const removed = all('route').filter((x) => !res.routes.some((r) => r.vehicleId === x.vehicleId) && !res.keepRoutes?.has(x.vehicleId));
  removed.forEach((x) => remove(x.id));
  if (plan) update(plan.id, { optimizedAt: Date.now() });
  return function undo() {
    updateMany(prevPax.filter(([id, v]) => (get(id)?.vehicleId ?? null) !== v).map(([id, v]) => [id, { vehicleId: v }]));
    created.forEach((id) => remove(id));
    for (const r of prevRoutes) {
      if (get(r.id)) update(r.id, { start: r.start, stops: r.stops, order: r.order });
      else create('route', { planId: r.planId, vehicleId: r.vehicleId, start: r.start, stops: r.stops, order: r.order });
    }
    if (plan) update(plan.id, { optimizedAt: prevOpt });
  };
}
