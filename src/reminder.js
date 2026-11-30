// Poruka-podsetnik (plan 5.5): the message a planner sends a group (parents, seniors…) — written from the plan, edited,
// then copied or opened in Viber / WhatsApp / SMS. TOMA never sends anything itself.
// buildReminder() is pure (unit-tested); reminderFor() gathers the group's data from the store.
import { live } from './cancel.js';
import { all, get } from './store.js';
import { t, getLang } from './i18n.js';
import { routeInfo, hhmm } from './model.js';

const day = (d) => (d ? new Intl.DateTimeFormat(getLang() === 'en' ? 'en-GB' : 'sr-Latn-RS', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T00:00')) : '');

/**
 * data = { trip, date, returnDate, agency, agencyPhone, kind ('school'…), stops: [{ place, time }], vehicles: [string], guide: { name, phone } | null }
 * type = 'dayBefore' | 'change'
 */
export function buildReminder(data, type = 'dayBefore') {
  const L = [];
  L.push(t(data.kind === 'school' ? 'rem.hi.school' : 'rem.hi'), '');
  L.push(t(type === 'change' ? 'rem.change' : 'rem.tomorrow', { trip: data.trip, day: day(data.date) || t('rem.noDate') }), '');
  if (data.stops.length) for (const s of data.stops) L.push(`• ${s.place} — ${s.time}`);
  else L.push(t('rem.noRoutes'));
  L.push('');
  for (const v of data.vehicles) L.push(t('rem.vehicle', { v }));
  if (data.guide) L.push(t('rem.guide', { name: data.guide.name, phone: data.guide.phone || '' }).replace(/,\s*$/, ''));
  if (data.returnDate && type !== 'change') L.push(t('rem.return', { day: day(data.returnDate) }));
  if (type !== 'change') L.push('', t(data.kind === 'school' ? 'rem.bring.school' : 'rem.bring'));
  else L.push('', t('rem.thanks'));
  const ag = [data.agency, data.agencyPhone].filter(Boolean).join(', ');
  if (ag) L.push(t('rem.agency', { a: ag }));
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** The group's own pickups (with times), vehicles and guide, from the current routes. */
export function reminderData(g) {
  const plan = all('plan')[0] || {};
  const pax = all('passenger', live((p) => p.groupId === g.id)), mine = new Set(pax.map((p) => p.id));
  const stops = [], vehicles = [];
  for (const r of all('route')) {
    const info = routeInfo(r);
    const here = info.stops.filter((s) => s.kind === 'pickup' && s.board.some((p) => mine.has(p.id)));
    if (!here.length) continue;
    const v = info.vehicle;
    if (v) vehicles.push([`V${(v.order ?? 0) + 1}`, v.name, v.plate].filter(Boolean).join(' · '));
    for (const s of here) stops.push({ place: [s.place.city, s.place.name].filter(Boolean).join(', '), time: hhmm(s.arrive), at: s.arrive });
  }
  stops.sort((a, b) => a.at - b.at);
  const guide = get(g.guideId);
  return { trip: plan.name || '', date: plan.date, returnDate: plan.returnDate, agency: plan.agency, agencyPhone: plan.agencyPhone, kind: g.kind, stops, vehicles, guide: guide ? { name: guide.name, phone: guide.phone } : null };
}

export const reminderFor = (g, type) => buildReminder(reminderData(g), type);

/** Links that open the user's own app with the text filled in. */
export const shareLinks = (text) => {
  const q = encodeURIComponent(text);
  return { viber: `viber://forward?text=${q}`, whatsapp: `https://wa.me/?text=${q}`, sms: `sms:?&body=${q}` };
};
