// Trip Health (plan N1) + driver hours (plan 6.5) — groundwork: one list of everything that keeps a trip from being ready,
// with severity, counts, a fix target and a score. Screens wait for the mockup OK.
// Pure functions (healthItems, healthScore, driverHours) are unit-tested; gatherHealth() reads the current plan.
// Driver-hour limits (AETR / EU 561/2006) — confirmed values (user, 2026-11-28: assume the agency agrees), still a setting:
// 4 h 30 of driving → a 45-minute break, or split as at least 15 min and later at least 30 min (in that order; pauses under
// 15 min don't count); 9 h of driving a day, 10 h allowed twice a week.
import { live } from './cancel.js';

export const DRIVER_RULES = { maxContinuous: 270, minBreak: 45, splitFirst: 15, splitSecond: 30, maxDaily: 540, maxDailyExtended: 600 };

/**
 * Driving time for one route (routeInfo): continuous driving between real breaks, the longest stretch, the total — and what
 * breaks the rules. Issues carry sev: 'bad' (not allowed) or 'warn' (allowed only sometimes — 10 h days twice a week).
 */
export function driverHours(info, rules = DRIVER_RULES) {
  let stretch = 0, longest = 0, total = 0, part = false;
  const stops = info?.stops || [];
  for (let i = 1; i < stops.length; i++) {
    const drive = Math.max(0, stops[i].arrive - stops[i - 1].depart);
    total += drive; stretch += drive; longest = Math.max(longest, stretch);
    const pause = Math.max(0, (stops[i].depart ?? stops[i].arrive) - stops[i].arrive);
    if (pause >= rules.minBreak || (part && pause >= rules.splitSecond)) { stretch = 0; part = false; }
    else if (pause >= rules.splitFirst) part = true;
  }
  const issues = [];
  if (longest > rules.maxContinuous) issues.push({ key: 'aetr.continuous', sev: 'bad', vars: { min: Math.round(longest), max: rules.maxContinuous } });
  if (total > rules.maxDaily) issues.push({ key: 'aetr.daily', sev: total > rules.maxDailyExtended ? 'bad' : 'warn', vars: { min: Math.round(total), max: rules.maxDaily } });
  return { total: Math.round(total), longest: Math.round(longest), issues };
}

/**
 * input = { unserved: [{ id, name, reason }], noRoom: [{ id }], roomIssues: [{ key, severity, roomIds, paxIds }], unpinnedPlaces: [{ id, name, riders }],
 *           unpinnedHotels: [{ id, name }], noGuide: [{ id, name }], stale: [{ id, name }], driver: [{ vehicleId, key, sev, vars }],
 *           missingDocs: [{ id }], minorsNoParentPhone: [{ id }] }
 * → items [{ key, sev: 'bad' | 'warn', count, ids, go }] — critical first.
 */
export function healthItems(x = {}) {
  const items = [];
  const add = (key, sev, list, go) => { if (list?.length) items.push({ key, sev, count: list.length, ids: list.map((i) => i.id ?? i.vehicleId), go }); };
  add('h.unserved', 'bad', x.unserved, '#/rute');
  add('h.roomError', 'bad', (x.roomIssues || []).filter((i) => i.severity === 'error').map((i, k) => ({ id: i.roomIds?.[0] || k })), '#/sobe');
  add('h.driver', 'bad', (x.driver || []).filter((d) => d.sev !== 'warn'), '#/rute');
  add('h.noRoom', 'warn', x.noRoom, '#/sobe?a=1');
  add('h.unpinnedPlace', 'warn', x.unpinnedPlaces, '#/podaci/profili/mesta');
  add('h.unpinnedHotel', 'warn', x.unpinnedHotels, '#/podaci/profili/hoteli');
  add('h.driverLong', 'warn', (x.driver || []).filter((d) => d.sev === 'warn'), '#/rute');
  add('h.roomWarn', 'warn', (x.roomIssues || []).filter((i) => i.severity === 'warn').map((i, k) => ({ id: i.roomIds?.[0] || k })), '#/sobe');
  add('h.noGuide', 'warn', x.noGuide, '#/grupe');
  add('h.stale', 'warn', x.stale, '#/grupe');
  add('h.missingDocs', 'warn', x.missingDocs, '#/grupe');
  add('h.minorsNoParent', 'warn', x.minorsNoParentPhone, '#/grupe');
  return items;
}

/** 100 = ready. Each kind of critical problem costs 15, each kind of warning 5 — counts are shown next to it, not hidden in it. */
export const healthScore = (items) => Math.max(0, 100 - items.reduce((s, i) => s + (i.sev === 'bad' ? 15 : 5), 0));

/**
 * The current plan → input for healthItems. Synchronous: the screen passes what it already has
 * ({ all, get } from the store, model.js as M, and groups.js's linkStale). Missing document numbers / parents' phones
 * are counted once the trip uses those fields (someone has one) — before that they'd flag every traveler of every trip.
 */
export function healthInput({ all, get, M, linkStale = () => false }) {
  const sum = M.planSummary(), occ = M.occupancy(), checks = M.roomChecks(occ);
  const pin = (x) => x && Number.isFinite(x.lat) && Number.isFinite(x.lng);
  const pax = all('passenger', live());
  const riders = (placeId) => pax.filter((p) => p.pickupId === placeId).length;
  const usesDocs = pax.some((p) => p.docNo), usesParents = pax.some((p) => p.guardianPhone);
  let stale = [];
  try { stale = all('group').filter((g) => linkStale(g)).map((g) => ({ id: g.id, name: g.name })); } catch {}
  return {
    unserved: sum.unserved.map((p) => ({ id: p.id, name: `${p.firstName} ${p.lastName}`, reason: M.unservedReason(p) })),
    roomIssues: checks.issues,
    noRoom: occ.unassigned.map((p) => ({ id: p.id })),
    unpinnedPlaces: all('place', (x) => (x.kind || 'pickup') === 'pickup' && !pin(x) && riders(x.id) > 0).map((x) => ({ id: x.id, name: x.name, riders: riders(x.id) })),
    unpinnedHotels: all('hotel', (h) => !pin(h) && all('group', (g) => g.hotelId === h.id).length).map((h) => ({ id: h.id, name: h.name })),
    noGuide: all('group', (g) => !get(g.guideId)).map((g) => ({ id: g.id, name: g.name })),
    stale,
    driver: sum.routes.flatMap((r) => driverHours(r).issues.map((i) => ({ vehicleId: r.vehicle?.id, name: r.vehicle?.name, ...i }))),
    missingDocs: usesDocs ? pax.filter((p) => !p.docNo || !p.birthDate).map((p) => ({ id: p.id, groupId: p.groupId })) : [],
    minorsNoParentPhone: usesParents ? pax.filter((p) => (p.age ?? 99) < 18 && !p.guardianPhone).map((p) => ({ id: p.id, groupId: p.groupId })) : [],
  };
}

/** The same, loading what it needs (for code outside the screens). */
export async function gatherHealth() {
  const S = await import('./store.js'), M = await import('./model.js');
  let linkStale; try { ({ linkStale } = await import('./views/groups.js')); } catch {}
  return healthInput({ all: S.all, get: S.get, M, linkStale });
}
