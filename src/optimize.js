// "Optimizuj": runs the solver on the current plan, compares with what is there now, applies on request (with undo).
import { all, get, create, update, updateMany, remove } from './store.js';
import { solve, km } from './solver.js';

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
  const pax = all('passenger');
  const travelers = pax.map((p) => ({ id: p.id, pickupId: p.pickupId, hotelId: get(p.groupId)?.hotelId, familyId: p.familyId }));
  const places = new Map([...all('place'), ...all('hotel')].map((p) => [p.id, p]));
  const routes = all('route');
  const legs = routes.flatMap((r) => r.stops.slice(1).map((s, i) => ({ from: r.stops[i].ref, to: s.ref, via: s.via })));
  const res = solve({ vehicles: all('vehicle'), travelers, places, legs, options: { arriveBy: options.arriveBy || plan.arriveBy || '11:00' } });
  const usedNow = new Set(pax.map((p) => p.vehicleId).filter((v) => v && routes.some((r) => r.vehicleId === v)));
  const before = { km: routes.reduce((s, r) => s + pathKm(r.stops), 0), vehicles: usedNow.size, unserved: pax.filter((p) => !p.vehicleId || !usedNow.has(p.vehicleId)).length };
  const after = { km: res.routes.reduce((s, r) => s + pathKm(r.stops), 0), vehicles: res.routes.length, unserved: res.unserved.length };
  const moved = pax.filter((p) => (res.assign.get(p.id) || null) !== (p.vehicleId || null)).length;
  return { res, before, after, moved };
}

/** Writes the proposal into the plan. Returns undo(). */
export function apply({ res }) {
  const plan = all('plan')[0];
  const prevPax = all('passenger').map((p) => [p.id, p.vehicleId ?? null]);
  const prevRoutes = all('route').map((r) => ({ id: r.id, vehicleId: r.vehicleId, start: r.start, stops: r.stops, order: r.order, planId: r.planId }));
  const prevOpt = plan?.optimizedAt;
  updateMany(all('passenger').filter((p) => (res.assign.get(p.id) || null) !== (p.vehicleId || null)).map((p) => [p.id, { vehicleId: res.assign.get(p.id) || null }]));
  const created = [];
  res.routes.forEach((r, i) => {
    const cur = all('route').find((x) => x.vehicleId === r.vehicleId);
    const fields = { start: r.start, stops: r.stops.map(({ ref, kind, via }) => ({ ref, kind, via })), order: i };
    if (cur) update(cur.id, fields); else created.push(create('route', { planId: plan?.id, vehicleId: r.vehicleId, ...fields }).id);
  });
  const removed = all('route').filter((x) => !res.routes.some((r) => r.vehicleId === x.vehicleId));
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
