// Planner copy (plan 3d) — groundwork: the .toma file a planner sends a colleague. Screens wait for the mockup OK.
// A copy carries the whole trip (plan, groups, travelers, vehicles, routes, places, hotels, rooms, staff, rules) and
// never the Gemini key, sync settings or device data. Reading checks every record type before anything is used.
import { all as sAll } from './store.js';

export const COPY_V = 1;
export const COPY_TYPES = ['plan', 'group', 'passenger', 'vehicle', 'route', 'leg', 'place', 'hotel', 'roomType', 'room', 'staff', 'rule', 'payment', 'note', 'task']; // note / task = call notes, meeting summaries and their tasks (plan E1 / MI); payment = the planner's own money record (plan 6.7); leg = return trip + day trips (plan 6.4)
const META = ['rev', 'createdBy', 'updatedBy', 'createdAt', 'updatedAt', 'deleted', 'guideLink', 'sentSig', 'sentAt', 'sentTo', 'sentOld', 'parentsLinkSig', 'parentsLinkAt']; // guideLink: the guide list's Drive file + key stay with the planner who made it; sentSig / sentAt / parentsLink*: what THIS device sent (plan 6.8) — a colleague's device did not send it

async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }

/** The copy as data (whitelisted types only, store metadata dropped — the receiving device stamps its own). */
const MONEY = { plan: ['currency'], group: ['price', 'rates'], passenger: ['price', 'kept'] }; // payment data per record type (plan 6.7); free-text notes are not scrubbed
export function buildCopy({ from = '', db = { all: sAll }, now = Date.now(), noPay = false } = {}) {
  const records = COPY_TYPES.filter((type) => !(noPay && type === 'payment')).flatMap((type) => db.all(type)).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !META.includes(k) && !(noPay && MONEY[r.type]?.includes(k)))));
  const plan = records.find((r) => r.type === 'plan');
  return { app: 'toma', k: 'copy', v: COPY_V, at: now, from, trip: plan?.name || '', ...(noPay ? { noPay: true } : {}), records };
}

/** data → gzip bytes for a .toma file */
export async function packCopy(copy) { return pipe(new TextEncoder().encode(JSON.stringify(copy)), new CompressionStream('gzip')); }

/** .toma bytes → { trip, from, at, counts, records }. Throws { code: 'bad' | 'newer' }. */
export async function readCopy(bytes) {
  let o;
  try { o = JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')))); }
  catch { throw Object.assign(new Error('not a TOMA copy'), { code: 'bad' }); }
  if (!o || o.app !== 'toma' || o.k !== 'copy' || !Array.isArray(o.records)) throw Object.assign(new Error('not a TOMA copy'), { code: 'bad' });
  if (o.v > COPY_V) throw Object.assign(new Error('newer'), { code: 'newer' });
  const records = o.records.filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && COPY_TYPES.includes(r.type))
    .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !META.includes(k))));
  if (records.filter((r) => r.type === 'plan').length !== 1) throw Object.assign(new Error('no plan'), { code: 'bad' });
  const counts = Object.fromEntries(COPY_TYPES.map((t) => [t, records.filter((r) => r.type === t).length]));
  return { trip: String(o.trip || ''), from: String(o.from || ''), at: Number(o.at) || 0, noPay: o.noPay === true, counts, records };
}

/**
 * New ids for every record, with every reference rewritten (groupId, pickupId, wantsWith, route stops…): lets a copy sit
 * next to the receiver's own data later (N9 several trips) without ever colliding. Any string equal to an old id is a reference.
 */
export function remapIds(records, newId = (type) => `${type.slice(0, 3)}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-3)}`) {
  const map = new Map(records.map((r) => [r.id, newId(r.type)]));
  const walk = (v) => (typeof v === 'string' ? map.get(v) ?? v : Array.isArray(v) ? v.map(walk) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)])) : v);
  return records.map((r) => walk(r));
}
