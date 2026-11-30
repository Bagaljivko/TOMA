// Documents (plans 5.2 / 5.3 / 6.2) — the rows behind every printed list and Excel export, built from the plan.
// Pure: they read through `db` ({ all, get }, the store by default), so unit tests can feed sample data.
// Columns that depend on 6.1 (date of birth, document number) stay empty until those fields exist, and are marked
// '— nedostaje' so the planner sees what to fill in before a border check.
// Tourist-tax bands — confirmed values (user, 2026-11-28: assume the agency agrees), still a setting: under 7 free,
// 7–15 half, 15+ full. The amount per night is set by each town (a setting, not built in).
import { live } from './cancel.js';
import { all as sAll, get as sGet } from './store.js';
import { t } from './i18n.js';
import { roomNo } from './allotment.js';

export const TAX_BANDS = { free: 7, half: 15 };
const store = { all: sAll, get: sGet };
const full = (p) => `${p.firstName || ''} ${p.lastName || ''}`.trim();
const fmtD = (d) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d.slice(8, 10)}. ${d.slice(5, 7)}. ${d.slice(0, 4)}.` : '');
const hhmm = (min) => { if (!Number.isFinite(min)) return ''; const m = Math.round(min); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };

/** Age on a date (from date of birth when known, else the stored age). */
export function ageOn(p, date) {
  if (p.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(p.birthDate) && date) {
    const [y, m, d] = p.birthDate.split('-').map(Number), [Y, M, D] = date.split('-').map(Number);
    return Y - y - (M < m || (M === m && D < d) ? 1 : 0);
  }
  return Number.isFinite(p.age) ? p.age : null;
}
/** 'free' | 'half' | 'full' | '' (unknown age) */
export function taxBand(age, bands = TAX_BANDS) { return age == null ? '' : age < bands.free ? 'free' : age < bands.half ? 'half' : 'full'; }

/** Passenger list for one vehicle (border/police): in boarding order, with what's still missing. */
export function manifest(vehicleId, db = store) {
  const v = db.get(vehicleId), route = db.all('route').find((r) => r.vehicleId === vehicleId);
  const order = new Map((route?.stops || []).map((s, i) => [s.ref, i]));
  const pax = db.all('passenger', live((p) => p.vehicleId === vehicleId)).sort((a, b) => (order.get(a.pickupId) ?? 99) - (order.get(b.pickupId) ?? 99) || full(a).localeCompare(full(b), 'sr'));
  const miss = t('doc.missing');
  const rows = pax.map((p, i) => [i + 1, full(p), fmtD(p.birthDate) || miss, p.docNo || miss, db.get(p.pickupId)?.name || '']);
  const kids = pax.filter((p) => (ageOn(p, db.all('plan')[0]?.date) ?? 99) < 18).length;
  return { title: t('doc.manifest', { v: v ? `V${(v.order ?? 0) + 1}` : '' }), vehicle: v, columns: [t('doc.c.no'), t('doc.c.name'), t('doc.c.dob'), t('doc.c.docNo'), t('doc.c.boards')], rows,
    total: pax.length, kids, adults: pax.length - kids, missing: pax.filter((p) => !p.birthDate || !p.docNo).length };
}

/** Stop list for one vehicle (driver on paper): time, place, address, who boards. */
export function stopList(vehicleId, info) {
  return { columns: [t('doc.c.time'), t('doc.c.place'), t('doc.c.address'), t('doc.c.boarding')],
    rows: (info?.stops || []).map((s) => [hhmm(s.arrive), s.place?.name || '', [s.place?.address, s.place?.city].filter(Boolean).join(', '), s.kind === 'pickup' ? s.board.map(full).join(', ') : s.kind === 'drop' ? `−${s.drop.length}` : ''] ) };
}

/** Rooming list for one hotel, room by room, with tourist-tax bands and totals (guests × nights). */
export function rooming(hotelId, { db = store, bands = TAX_BANDS } = {}) {
  const plan = db.all('plan')[0] || {}, h = db.get(hotelId);
  const rooms = db.all('room', (r) => r.hotelId === hotelId).sort((a, b) => roomNo(a, db).localeCompare(roomNo(b, db), 'sr', { numeric: true }));
  const rows = [], count = { free: 0, half: 0, full: 0, '': 0 };
  for (const r of rooms) {
    const guests = db.all('passenger', live((p) => p.roomId === r.id));
    guests.forEach((p, i) => {
      const band = taxBand(ageOn(p, plan.date), bands); count[band]++;
      rows.push([i ? '' : roomNo(r, db), i ? '' : (db.get(r.typeId)?.kind ? t('roomKind.' + db.get(r.typeId).kind) : ''), full(p), fmtD(p.birthDate), band ? t('doc.tax.' + band) : t('doc.missing')]);
    });
  }
  const nights = Math.max(1, Math.round((new Date((plan.returnDate || plan.date) + 'T12:00') - new Date(plan.date + 'T12:00')) / 864e5) || 1);
  const guests = rows.length;
  return { title: t('doc.rooming'), hotel: h, columns: [t('doc.c.room'), t('doc.c.type'), t('doc.c.guest'), t('doc.c.dob'), t('doc.c.tax')], rows, count, guests, nights, guestNights: guests * nights };
}

/**
 * Kitchen list per hotel: guests, vegetarians, allergies. Found in the travelers' tags ('vegetarijanac', 'alergija: gluten')
 * and in the health note (6.1). Ordinary notes never go to the kitchen.
 */
const VEG_TAG = /^veg(etarijan|an)/i, ALG_TAG = /^alergij/i;
export function kitchen(hotelId, db = store) {
  const groups = db.all('group', (g) => g.hotelId === hotelId);
  const ids = new Set(groups.map((g) => g.id));
  const pax = db.all('passenger', live((p) => ids.has(p.groupId)));
  const algTag = (p) => (p.tags || []).find((x) => ALG_TAG.test(x));
  const isVeg = (p) => (p.tags || []).some((x) => VEG_TAG.test(x)) || /vegetarijan|vegan/i.test(p.health || '');
  const isAlg = (p) => !!algTag(p) || /alergi/i.test(p.health || '');
  const what = (p) => (/alergi/i.test(p.health || '') ? p.health.trim() : String(algTag(p) || '').split(':').slice(1).join(':').trim());
  const rows = groups.map((g) => { const ps = pax.filter((p) => p.groupId === g.id); return [g.name, ps.length, ps.filter(isVeg).length, ps.filter(isAlg).length]; });
  const allergic = pax.filter(isAlg).map((p) => [full(p), what(p)]);
  return { columns: [t('doc.c.group'), t('doc.c.guests'), t('doc.c.veg'), t('doc.c.allergy')], rows, total: pax.length, veg: pax.filter(isVeg).length, allergy: allergic.length, allergic };
}

/** Every traveler (for Excel). */
export function allTravelers(db = store) {
  return { columns: [t('doc.c.name'), t('doc.c.age'), t('doc.c.group'), t('doc.c.boards'), t('doc.c.vehicle'), t('doc.c.room'), t('doc.c.tags')],
    rows: db.all('passenger', live()).map((p) => { const v = db.get(p.vehicleId); return [full(p), Number.isFinite(p.age) ? p.age : '', db.get(p.groupId)?.name || '', db.get(p.pickupId)?.name || '', v ? `V${(v.order ?? 0) + 1}` : '', roomNo(db.get(p.roomId), db), (p.tags || []).join(', ')]; }) };
}
