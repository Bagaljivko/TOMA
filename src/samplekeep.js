// SM D7, "Zadrži kao moje": turn one SAMPLE trip (and everything inside it) into normal records. Pure: store.js reads the records, applies this, writes the result.
// New ids (the seed ids are identical on every device, so a converted record must not keep them), `sample` dropped, every link between the records rewritten to the new ids,
// the sample agency's branding replaced by the person's own (a converted trip never prints as the sample agency). Agency-wide sample records the trip points at (a contact,
// a catalogue hotel) come along, so nothing is left pointing at a record that Off will delete.
import { UNSCOPED } from './trips.js';

export const BRAND_CLEAR = ['agencyHex', 'agencyLogoHd', 'agencyContact']; // the sample agency's exact blue, sharp logo and contact line (docsui: shown only for the sample agency)
export const BRAND_OWN = ['agency', 'agencyLogo', 'agencyColor']; // replaced by the person's own (empty when there is none)

const strings = (v, out = []) => { if (typeof v === 'string') out.push(v); else if (Array.isArray(v)) v.forEach((x) => strings(x, out)); else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out)); return out; };
const remapWith = (map) => { const re = (v) => (typeof v === 'string' ? (map.get(v) ?? v) : Array.isArray(v) ? v.map(re) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, re(x)])) : v); return re; };

/** The person's own agency branding: the first real (non-sample) plan that names an agency. */
export const ownBrandOf = (plans) => { const p = (plans || []).find((x) => x && !x.deleted && x.sample !== true && x.agency); return p ? Object.fromEntries(BRAND_OWN.map((k) => [k, p[k] || ''])) : {}; };

/**
 * records: every sample record (live and tombstones); tripId: the sample trip to keep; ownerOf(rec) → the trip a record belongs to; idFor(type) → a new id.
 * → { out: new records (no rev / timestamps: the store stamps them), map: old id → new id, removed: every old id that was taken in }
 */
export function planKeep({ records, tripId, ownerOf, ownBrand = {}, idFor }) {
  const byId = new Map(records.map((r) => [r.id, r]));
  const chosen = new Map();
  for (const r of records) {
    if (r.deleted) continue;
    if (r.type === 'plan' ? r.id === tripId : !UNSCOPED.includes(r.type) && ownerOf(r) === tripId) chosen.set(r.id, r);
  }
  for (let grew = true; grew;) { // agency-wide sample records that a chosen record names
    grew = false;
    for (const r of [...chosen.values()]) for (const v of strings(r)) { const o = byId.get(v); if (o && !o.deleted && !chosen.has(o.id) && o.type !== 'plan' && UNSCOPED.includes(o.type)) { chosen.set(o.id, o); grew = true; } }
  }
  const map = new Map([...chosen.values()].map((r) => [r.id, idFor(r.type)])), remap = remapWith(map);
  const out = [...chosen.values()].map((r) => {
    const { sample, id, rev, createdAt, createdBy, updatedAt, updatedBy, ...f } = r;
    const n = { ...remap(f), id: map.get(id) };
    if (r.type === 'plan') { for (const k of BRAND_CLEAR) n[k] = ''; for (const k of BRAND_OWN) n[k] = ownBrand[k] || ''; n.trip = 1; }
    return n;
  });
  // the tombstones of deleted records of that trip go with it (they are sample records too)
  const gone = [...byId.values()].filter((r) => r.deleted && (r.sample === true)).map((r) => r.id);
  return { out, map, removed: [...chosen.keys(), ...gone.filter((id) => !chosen.has(id))] };
}
