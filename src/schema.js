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
  },
  staff: {
    name: s({ required: true, max: 80 }), role: s({ required: true, oneOf: ROLES }), phone: s({ phone: true }), email: s({ email: true }),
    photo: s(), languages: list(s({ oneOf: LANGS })), license: s({ max: 20 }), note: s({ max: 500 }),
  },
  hotel: {
    name: s({ required: true, max: 80 }), stars: n({ min: 1, max: 5, int: true }), address: s({ required: true, max: 120 }),
    lat: n({ required: true, min: -90, max: 90 }), lng: n({ required: true, min: -180, max: 180 }),
    checkIn: s({ time: true }), checkOut: s({ time: true }), phone: s({ phone: true }), email: s({ email: true }), contact: s({ max: 80 }),
    photo: s(), blurb: s({ max: 200 }), amenities: list(s({ oneOf: HOTEL_AMENITIES })),
  },
  vehicle: {
    name: s({ required: true, max: 60 }), kind: s({ required: true, oneOf: ['bus', 'midibus', 'minibus', 'van'] }), plate: s({ required: true, plate: true }),
    seats: n({ required: true, min: 1, max: 90, int: true }), driverId: ref('staff'), year: n({ min: 1980, max: 2100, int: true }),
    features: list(s({ oneOf: VEHICLE_FEATURES })), depot: s({ max: 80 }),
  },
  group: {
    name: s({ required: true, max: 120 }), kind: s({ required: true, oneOf: ['school', 'seniors', 'families', 'company', 'individual'] }),
    code: s({ max: 8 }), hotelId: ref('hotel'), guideId: ref('staff'), contact: s({ max: 80 }), contactPhone: s({ phone: true }), nights: n({ min: 0, max: 60, int: true }), photo: s(),
  },
};

const PHONE = /^\+?[\d\s/()-]{6,20}$/, EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/, PLATE = /^[A-ZČĆŠŽĐ]{2}\s?\d{3,4}-?[A-ZČĆŠŽĐ]{2}$/;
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
      if (f.plate && !PLATE.test(v.toUpperCase())) out.push({ field, code: 'plate' });
    } else if (f.kind === 'number') {
      if (typeof v !== 'number' || Number.isNaN(v)) return out.push({ field, code: 'type' });
      if ((f.min != null && v < f.min) || (f.max != null && v > f.max)) out.push({ field, code: 'range' });
      if (f.int && !Number.isInteger(v)) out.push({ field, code: 'int' });
    } else if (f.kind === 'ref') {
      const r = lookup(v);
      if (!r || r.deleted || r.type !== f.to) out.push({ field, code: 'ref' });
    } else if (f.kind === 'list') {
      if (!Array.isArray(v)) return out.push({ field, code: 'type' });
      v.forEach((x) => { const before = out.length; check(field, { ...f.of, required: true }, x); if (out.length > before + 1) out.length = before + 1; });
    }
  };
  for (const [field, f] of Object.entries(def)) check(field, f, rec[field]);
  return out;
}

/** The vehicle's driver as a staff profile (falls back to the old free-text fields of early sample data). */
export function driverOf(v, lookup = get) {
  const d = v?.driverId ? lookup(v.driverId) : null;
  return d && !d.deleted ? d : v?.driver ? { name: v.driver, phone: v.driverPhone || '', role: 'driver' } : null;
}
