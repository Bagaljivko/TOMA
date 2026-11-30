// Starting a trip (N9): from nothing, from a planner copy / template (always as a NEW trip — nothing is replaced any more),
// and the check that no older build is looking at the same Drive folder when a second trip appears.
import { all, allTrips, trips, createMany, setTrip, local, deviceId, newTripOrder, startTrip } from './store.js';
import { oldDevices } from './trips.js';
import { remapIds } from './plancopy.js';

/** Fields of a plan record that belong to the trip it came from, not to the one being made. */
export const PLAN_DROP = ['archived', 'archivedAt', 'summary', 'order', 'trip', 'planId'];

/**
 * Older builds know one trip and show every record of the folder (Optimizuj would even rewrite routes of both). While Drive
 * sync is on, a second trip is only made when every device that wrote a file has announced a version with trips.
 * → [{ dev, label }] of the devices still to update ([] = free to go; never blocks without sync or on the first trip).
 */
export function blockedByOldDevices() {
  if (!trips().length) return [];
  const listed = local.get('sync-devices', []);
  if (!Array.isArray(listed) || !listed.length) return [];
  return oldDevices(listed, allTrips('device'), deviceId(), Date.now()).map((d) => ({ dev: d.dev, label: d.label || d.dev }));
}

/** Records from a copy / template → a new trip (fresh ids, every record stamped with the new trip), made current. Returns the plan. */
export function openAsNewTrip(records, { name = '', date = '', back = '' } = {}) {
  const fresh = remapIds(records), plan = fresh.find((r) => r.type === 'plan');
  const ok = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);
  const head = { ...Object.fromEntries(Object.entries(plan).filter(([k]) => !PLAN_DROP.includes(k))), trip: 1, order: newTripOrder(), ...(name ? { name } : {}), ...(ok(date) ? { date } : {}), ...(ok(date) && ok(back) && back >= date ? { returnDate: back } : {}) };
  createMany([head, ...fresh.filter((r) => r !== plan).map((r) => ({ ...r, planId: plan.id }))]);
  setTrip(plan.id);
  return all('plan')[0];
}

/** An empty trip with a name (and dates when known). */
export const blankTrip = ({ name, date = '', back = '' }) => startTrip({ name, agency: all('plan')[0]?.agency || '', date, returnDate: back, ...(all('plan')[0]?.currency ? { currency: all('plan')[0].currency } : {}) });
