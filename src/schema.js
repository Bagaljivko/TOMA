// Record types and their fields — one place that says what a traveler, staff member, hotel, vehicle… is.
// Used for validation (forms, imports, sync) and to build profile forms. Every record also carries the store fields
// id / type / createdAt / createdBy / updatedAt / updatedBy / rev (see store.js) — not listed here.
//
// Profiles (live across plans): staff, hotel, vehicle — and passenger, which today is the traveler *in this plan*
// (a later step can split it into person + booking without changing the screens: they only use these fields).
import { get } from './store.js';

const s = (o = {}) => ({ kind: 'string', ...o });
const n = (o = {}) => ({ kind: 'number', ...o });
const ref = (to, o = {}) => ({ kind: 'ref', to, ...o });
const list = (of, o = {}) => ({ kind: 'list', of, ...o });

export const ROLES = ['guide', 'driver', 'coordinator'];
export const LANGS = ['sr', 'en', 'de', 'ru', 'fr', 'it', 'hu'];
export const VEHICLE_FEATURES = ['wc', 'wifi', 'ac', 'usb', 'wheelchair', 'fridge'];
export const HOTEL_AMENITIES = ['pool', 'spa', 'parking', 'restaurant', 'wifi', 'accessible', 'kids'];

export const SCHEMA = {
  passenger: {
    firstName: s({ required: true, max: 60 }), lastName: s({ required: true, max: 60 }),
    gender: s({ required: true, oneOf: ['m', 'f'] }), age: n({ required: true, min: 0, max: 110, int: true }), // 0 = infant; unknown age is empty, never 0
    phone: s({ phone: true }), groupId: ref('group', { required: true }), pickupId: ref('place'),
    vehicleId: ref('vehicle'), roomId: ref('room'), familyId: s(), wantsWith: list(ref('passenger')), tags: list(s({ max: 40 })), note: s({ max: 500 }),
    // for emergencies and border papers (plan 6.1) — the planner and that group's guide only; never in driver / parent links
    birthDate: s({ date: true, past: true }), docNo: s({ max: 30 }), guardianName: s({ max: 80 }), guardianPhone: s({ phone: true }), health: s({ max: 300 }),
    cancelled: s({ date: true }), cancelNote: s({ max: 200 }), kept: n({ min: 0, max: 100000000 }), // cancelled on this date (plan 6.7); kept = what the agency keeps of what was paid (empty = 0 = full refund) — never in a link
    price: n({ min: 0, max: 100000000 }), // own price for this traveler (plan 6.7; 0 = gratis); empty = the group's price — planner's team only, never in a link
  },
  // The agency's own hotel catalogue (unscoped, like contact): a place the agency knows, not a booking. Usage ("Korišćen n×") is derived from the trips' hotels, never stored.
  hotelcat: {
    name: s({ required: true, max: 80 }), city: s({ max: 60 }), stars: n({ min: 1, max: 5, int: true }), address: s({ max: 120 }),
    lat: n({ min: -90, max: 90 }), lng: n({ min: -180, max: 180 }), phone: s({ phone: true }), email: s({ email: true }), contact: s({ max: 80 }), notes: s({ max: 500 }),
    favorite: n({ min: 0, max: 1, int: true }), source: s({ oneOf: ['manual', 'osm', 'web', 'trip'] }), osmId: s({ max: 30 }), mergedInto: ref('hotelcat'),
  },
  staff: {
    name: s({ required: true, max: 80 }), role: s({ required: true, oneOf: ROLES }), phone: s({ phone: true }), email: s({ email: true }),
    photo: s(), languages: list(s({ oneOf: LANGS })), license: s({ max: 20 }), note: s({ max: 500 }),
  },
  hotel: {
    name: s({ required: true, max: 80 }), stars: n({ min: 1, max: 5, int: true }), address: s({ max: 120 }),
    lat: n({ min: -90, max: 90 }), lng: n({ min: -180, max: 180 }), // no location yet = "lokacija nije postavljena" until the planner places the pin
    checkIn: s({ time: true }), checkOut: s({ time: true }), phone: s({ phone: true }), email: s({ email: true }), contact: s({ max: 80 }),
    photo: s(), blurb: s({ max: 200 }), amenities: list(s({ oneOf: HOTEL_AMENITIES })),
    catalogId: ref('hotelcat'), // where this trip hotel came from in the agency's catalogue (kept for "Korišćen n×"; a plan copy drops it)
    photoCredit: s({ max: 200 }), photoPage: s({ max: 300 }), // a photo taken "sa interneta" (Wikimedia Commons): author + licence, and its page
    allotStatus: s({ oneOf: ['asked', 'confirmed'] }), optionUntil: s({ date: true }), // room allotment (plan 6.3): what the hotel has said, and until when it holds the rooms
  },
  vehicle: {
    name: s({ required: true, max: 60 }), kind: s({ required: true, oneOf: ['bus', 'midibus', 'minibus', 'van'] }), plate: s({ required: true, plate: true }),
    seats: n({ required: true, min: 1, max: 90, int: true }), driverId: ref('staff'), year: n({ min: 1980, max: 2100, int: true }),
    features: list(s({ oneOf: VEHICLE_FEATURES })), depot: s({ max: 80 }),
  },
  /** Pickup place — where travelers board. No location yet is allowed: routes skip it and say why until it is pinned. */
  place: { name: s({ required: true, max: 80 }), kind: s({ oneOf: ['pickup', 'rest'] }), city: s({ max: 60 }), address: s({ max: 120 }), lat: n({ min: -90, max: 90 }), lng: n({ min: -180, max: 180 }) },
  /** The trip itself (Putovanje): what every screen and every shared sheet shows. arriveBy = latest arrival at the hotel (Optimizuj). */
  plan: {
    name: s({ required: true, max: 120 }), destination: s({ max: 120 }), date: s({ date: true }), returnDate: s({ date: true }),
    arriveBy: s({ time: true }), startFrom: s({ time: true }), agency: s({ max: 80 }), agencyPhone: s({ phone: true }), photo: s(),
    // for the parents' page (plan 3b): return time + place, how early to come, licence, packing list, notes
    currency: s({ oneOf: ['RSD', 'EUR'] }), // one currency per trip (plan 6.7)
    returnTime: s({ time: true }), returnPlace: s({ max: 120 }), earlyMin: n({ min: 0, max: 120, int: true }), agencyLicense: s({ max: 40 }), agencyLogo: s({ max: 2800 }), agencyColor: s({ oneOf: ['toma', 'crimson', 'plum', 'indigo', 'blue', 'teal', 'green', 'slate'] }), brandDriver: s({ oneOf: ['1'] }), packing: s({ max: 1500 }), notesParents: s({ max: 1500 }),
  },
  /** A payment or a refund for one traveler (plan 6.7). One payment for several travelers = several records with the same batch. Planner's team only. */
  payment: { paxId: ref('passenger', { required: true }), groupId: ref('group', { required: true }), kind: s({ required: true, oneOf: ['in', 'refund'] }), amount: n({ required: true, min: 0.01, max: 1000000000 }), date: s({ date: true }), note: s({ max: 200 }), batch: s({ max: 40 }) },
  /** A call note or a meeting summary (plan E1 / MI.1) — text only; the pasted raw notes of a meeting are never stored. */
  note: { kind: s({ required: true, oneOf: ['call', 'meeting', 'field'] }), text: s({ required: true, max: 3000 }), who: s({ max: 80 }), contactId: ref('contact'), groupId: ref('group'), at: n({ min: 0 }) },
  /** Who a call was with (plan MI.10): FOUR fields and nothing else — not a CRM. Third-party personal data: erasable, never in a link or a template, in a planner copy only with its warning. */
  contact: { name: s({ required: true, max: 80 }), org: s({ max: 80 }), email: s({ email: true }), phone: s({ phone: true }) },
  /** A task from a note, a meeting summary or typed by hand (plan MI.2) — never part of "Spremnost putovanja". */
  task: { title: s({ required: true, max: 200 }), due: s({ date: true }), groupId: ref('group'), noteId: ref('note'), doneAt: n({ min: 0 }), source: s({ oneOf: ['manual', 'note', 'ai', 'promise'] }), contactId: ref('contact'), who: s({ max: 80 }) }, // a promise: who it was for (a contact and / or the name as spoken)
  /** What the planner prepared / opened in a messaging app (plan N3) — kind, audience, channel, time. No text, no names. */
  comm: { groupId: ref('group', { required: true }), kind: s({ required: true, oneOf: ['dayBefore', 'change', 'confirm', 'return', 'emergency'] }), audience: s({ required: true, oneOf: ['parents', 'guide'] }), channel: s({ required: true, oneOf: ['viber', 'whatsapp', 'sms', 'copy'] }), at: n({ required: true, min: 0 }) },
  /** A status from the road (plan N4): left / arrived / late / problem for a vehicle or a guide's group — recorded by the planner (pasted tag or a tap). */
  status: { kind: s({ required: true, oneOf: ['left', 'arrived', 'late', 'problem'] }), vehicleId: ref('vehicle'), groupId: ref('group'), at: n({ required: true, min: 0 }), min: n({ min: 0, max: 600, int: true }), eta: s({ time: true }), reportedAt: s({ time: true }), why: s({ max: 12 }), dir: s({ oneOf: ['out', 'back'] }), src: s({ oneOf: ['paste', 'manual'] }) },
  group: {
    name: s({ required: true, max: 120 }), kind: s({ required: true, oneOf: ['school', 'seniors', 'families', 'company', 'individual'] }),
    code: s({ max: 8 }), price: n({ min: 0, max: 100000000 }), rates: { kind: 'rates' }, // price per person + installments [{ date, amount }] (plan 6.7); the last installment is always the rest
    hotelId: ref('hotel'), guideId: ref('staff'), contact: s({ max: 80 }), contactPhone: s({ phone: true }), nights: n({ min: 0, max: 60, int: true }), photo: s(),
  },
};

const PHONE = /^\+?[\d\s/()-]{6,20}$/, EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/, DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, PLATE = /^[A-ZČĆŠŽĐ]{2}\s?\d{3,4}-?[A-ZČĆŠŽĐ]{2}$/;
const empty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);

/** Field problems as [{ field, code }] — code is an i18n key suffix (val.required, val.range …). `lookup` resolves references. */
export function validate(type, rec, lookup = get) {
  const def = SCHEMA[type];
  if (!def) return [];
  const out = [];
  const check = (field, f, v) => {
    if (empty(v)) { if (f.required) out.push({ field, code: 'required' }); return; }
    if (f.kind === 'string') {
      if (typeof v !== 'string') return out.push({ field, code: 'type' });
      if (f.max && v.length > f.max) out.push({ field, code: 'tooLong' });
      if (f.oneOf && !f.oneOf.includes(v)) out.push({ field, code: 'oneOf' });
      if (f.phone && !PHONE.test(v)) out.push({ field, code: 'phone' });
      if (f.email && !EMAIL.test(v)) out.push({ field, code: 'email' });
      if (f.time && !TIME.test(v)) out.push({ field, code: 'time' });
      if (f.date && !DATE.test(v)) out.push({ field, code: 'date' });
      else if (f.past && v > new Date().toISOString().slice(0, 10)) out.push({ field, code: 'future' });
      if (f.plate && !PLATE.test(v.toUpperCase())) out.push({ field, code: 'plate' });
    } else if (f.kind === 'number') {
      if (typeof v !== 'number' || Number.isNaN(v)) return out.push({ field, code: 'type' });
      if ((f.min != null && v < f.min) || (f.max != null && v > f.max)) out.push({ field, code: 'range' });
      if (f.int && !Number.isInteger(v)) out.push({ field, code: 'int' });
    } else if (f.kind === 'ref') {
      const r = lookup(v);
      if (!r || r.deleted || r.type !== f.to) out.push({ field, code: 'ref' });
    } else if (f.kind === 'rates') { // installments [{ date, amount }] (plan 6.7) — at most 8, real dates and amounts
      if (!Array.isArray(v) || v.length > 8 || v.some((r) => !r || typeof r.date !== 'string' || !DATE.test(r.date) || typeof r.amount !== 'number' || !(r.amount >= 0))) out.push({ field, code: 'type' });
    } else if (f.kind === 'list') {
      if (!Array.isArray(v)) return out.push({ field, code: 'type' });
      v.forEach((x) => { const before = out.length; check(field, { ...f.of, required: true }, x); if (out.length > before + 1) out.length = before + 1; });
    }
  };
  for (const [field, f] of Object.entries(def)) check(field, f, rec[field]);
  if (type === 'plan' && DATE.test(rec.date || '') && DATE.test(rec.returnDate || '') && rec.returnDate < rec.date) out.push({ field: 'returnDate', code: 'order' });
  if (type === 'plan' && TIME.test(rec.startFrom || '') && TIME.test(rec.arriveBy || '') && rec.startFrom >= rec.arriveBy) out.push({ field: 'startFrom', code: 'startOrder' }); // nobody can arrive before they may leave
  return out;
}

/** The vehicle's driver as a staff profile (falls back to the old free-text fields of early sample data). */
export function driverOf(v, lookup = get) {
  const d = v?.driverId ? lookup(v.driverId) : null;
  return d && !d.deleted ? d : v?.driver ? { name: v.driver, phone: v.driverPhone || '', role: 'driver' } : null;
}
