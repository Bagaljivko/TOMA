// Planner copy (plan 3d) — groundwork: the .toma file a planner sends a colleague. Screens wait for the mockup OK.
// A copy carries the whole trip (plan, groups, travelers, vehicles, routes, places, hotels, rooms, staff, rules) and
// never the Gemini key, sync settings or device data. Reading checks every record type before anything is used.
import { all as sAll } from './store.js';

export const COPY_V = 1;
export const COPY_TYPES = ['plan', 'group', 'passenger', 'vehicle', 'route', 'leg', 'place', 'hotel', 'roomType', 'room', 'staff', 'rule', 'payment', 'note', 'task']; // note / task = call notes, meeting summaries and their tasks (plan E1 / MI); payment = the planner's own money record (plan 6.7); leg = return trip + day trips (plan 6.4)
const META = ['contactId', 'rev', 'createdBy', 'updatedBy', 'createdAt', 'updatedAt', 'deleted', 'guideLink', 'sentSig', 'sentAt', 'sentTo', 'sentOld', 'parentsLinkSig', 'parentsLinkAt', 'parentsLinkMin', 'parentsFile', 'catalogId']; // contactId: contacts are the planner's own shared address book, never part of a trip file (a note keeps the spoken name, not the link); guideLink: the guide list's Drive file + key stay with the planner who made it; sentSig / sentAt / parentsLink*: what THIS device sent (plan 6.8) — a colleague's device did not send it

async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }

/** The copy as data (whitelisted types only, store metadata dropped — the receiving device stamps its own). */
const MONEY = { plan: ['currency', 'summary'], group: ['price', 'rates'], passenger: ['price', 'kept'] }; // payment data per record type (plan 6.7); plan.summary = the analytics figures kept at archive time (N10) is money too; free-text notes are not scrubbed
export function buildCopy({ from = '', db = { all: sAll }, now = Date.now(), noPay = false } = {}) {
  const records = COPY_TYPES.filter((type) => !(noPay && type === 'payment')).flatMap((type) => db.all(type)).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !META.includes(k) && !(noPay && MONEY[r.type]?.includes(k)))));
  const plan = records.find((r) => r.type === 'plan');
  return { app: 'toma', k: 'copy', v: COPY_V, at: now, from, trip: plan?.name || '', ...(noPay ? { noPay: true } : {}), records };
}

// Save as template (N7): the same file, scrubbed — the structure of the trip to start the next one from, never a traveler.
// ONE scrub function serves both building and reading, so the two lists cannot drift (tech & privacy review).
export const TEMPLATE_DROP_TYPES = ['passenger', 'payment', 'note', 'task', 'contact', 'leg', 'hotelcat']; // leg = the way home (remade in one tap from the outbound routes) + dated day trips
const TEMPLATE_DROP_FIELDS = {
  plan: ['date', 'returnDate', 'optimizedAt', 'summary', 'archived', 'archivedAt'], // a template starts a fresh, active trip with no figures
  group: ['contact', 'contactPhone', 'price', 'rates', 'photo'], // photo: could show children
  vehicle: ['lockPax', 'lockOrder'], // locks are about this trip's travelers
  hotel: ['allotStatus', 'optionUntil', 'contact'], // contact is a person's name
  roomType: ['pricePerBed'], // last year's price must not carry silently
  staff: ['note', 'photo'],
};
const TEMPLATE_STAFF_PRIVATE = ['phone', 'email']; // default: cleared — drivers and guides change, and a colleague may not be entitled to their numbers

/** Pickup places only individual / family groups use — often someone's home — never go into a template. Needs the travelers, so it is worked out on save. */
export function homePlaceIds(records) {
  const kind = new Map(records.filter((r) => r.type === 'group').map((g) => [g.id, g.kind]));
  const home = new Set(), other = new Set();
  for (const p of records.filter((r) => r.type === 'passenger' && r.pickupId)) (['individual', 'families'].includes(kind.get(p.groupId)) ? home : other).add(p.pickupId);
  for (const id of other) home.delete(id); // a stop a school / company / seniors group also uses is public
  return home;
}

/** Scrub records into template records. opts: keepGroupNames (default true; individual groups are always renamed), clearStaffPhones (default true), dropPlaces (ids). */
export function scrubTemplate(records, { keepGroupNames = true, clearStaffPhones = true, dropPlaces = [] } = {}) {
  const gone = new Set(dropPlaces), droppedIds = new Set(records.filter((r) => TEMPLATE_DROP_TYPES.includes(r.type)).map((r) => r.id));
  let n = 0;
  const out = records.filter((r) => !TEMPLATE_DROP_TYPES.includes(r.type) && !gone.has(r.id)).map((r) => {
    const drop = new Set([...(TEMPLATE_DROP_FIELDS[r.type] || []), ...(r.type === 'staff' && clearStaffPhones ? TEMPLATE_STAFF_PRIVATE : [])]);
    const o = Object.fromEntries(Object.entries(r).filter(([k, v]) => !drop.has(k) && (k === 'id' || typeof v !== 'string' || !droppedIds.has(v))));
    for (const [k, v] of Object.entries(o)) if (Array.isArray(v) && k !== 'stops') o[k] = v.filter((x) => typeof x !== 'string' || !droppedIds.has(x)); // no leftover id of a dropped traveler
    if (r.type === 'group' && (!keepGroupNames || r.kind === 'individual' || r.kind === 'families')) o.name = `${r.code || r.kind} ${++n}`;
    if (r.type === 'route') { let afterGone = false; o.stops = []; for (const st of r.stops || []) { if (gone.has(st.ref)) { afterGone = true; continue; } o.stops.push(afterGone ? { ...st, via: [] } : st); afterGone = false; } } // the road shape from a dropped stop goes too
    return o;
  });
  return out.filter((r) => r.type !== 'route' || r.stops.some((s) => s.kind === 'pickup')); // a route that is only the hotel is nothing to start from
}

/** The template as data: a copy with `tpl: 1`, no travelers. */
export function buildTemplate({ from = '', db = { all: sAll }, now = Date.now(), ...opts } = {}) {
  const c = buildCopy({ from, db, now });
  return { ...c, tpl: 1, records: scrubTemplate(c.records, { ...opts, dropPlaces: [...homePlaceIds(c.records)] }) };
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
  const template = o.tpl === 1;
  let records = o.records.filter((r) => r && typeof r === 'object' && typeof r.id === 'string' && COPY_TYPES.includes(r.type))
    .map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !META.includes(k))));
  if (template) {
    if (records.some((r) => TEMPLATE_DROP_TYPES.includes(r.type))) throw Object.assign(new Error('template with travelers'), { code: 'bad' }); // tampered or wrong-origin file
    records = scrubTemplate(records, { clearStaffPhones: false });
  } // a relabelled full copy cannot carry travelers in through the template door
  if (records.filter((r) => r.type === 'plan').length !== 1) throw Object.assign(new Error('no plan'), { code: 'bad' });
  const counts = Object.fromEntries(COPY_TYPES.map((t) => [t, records.filter((r) => r.type === t).length]));
  return { template, trip: String(o.trip || ''), from: String(o.from || ''), at: Number(o.at) || 0, noPay: o.noPay === true, counts, records };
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
