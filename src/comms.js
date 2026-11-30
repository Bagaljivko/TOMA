// Komunikacija (plan N3): the messages a planner sends by hand from their own phone — day before, change, confirmation, return,
// emergency — for the parents / travelers of a group or for its guide, and a small log of what was prepared and sent where.
// TOMA never sends anything: it writes the text, the planner edits it, then it is opened in Viber / WhatsApp / SMS or copied.
// Pure builders over plain data (unit-tested); the sheet is in views/commsui.js. The log keeps NO text and NO names: kind, audience, channel, time.
import { all, get } from './store.js';
import { t, getLang } from './i18n.js';
import { buildReminder, reminderData } from './reminder.js';
import { returnFor } from './days.js';

export const KINDS = ['dayBefore', 'change', 'confirm', 'return', 'emergency'];
export const AUDIENCES = ['parents', 'guide'];
export const CHANNELS = ['viber', 'whatsapp', 'sms', 'copy'];
export const EMERGENCY_PLACEHOLDER = '[upiši šta se dogodilo]';

const day = (d) => (d ? new Intl.DateTimeFormat(getLang() === 'en' ? 'en-GB' : 'sr-Latn-RS', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T00:00')) : '');
const agencyLine = (d) => { const ag = [d.agency, d.agencyPhone].filter(Boolean).join(', '); return ag ? t('rem.agency', { a: ag }) : ''; };

/** reminderData + what the other messages need: the hotel, the way home for this group, who the group's contact is. */
export function commData(g, db = { all, get }) {
  const base = reminderData(g), hotel = db.get(g.hotelId), home = returnFor(g.id, db);
  return { ...base, group: g.name || '', hotel: hotel ? [hotel.name, hotel.city].filter(Boolean).join(', ') : '', returnTime: home.time, returnPlace: home.place, contact: g.contact || '' };
}

/** The greeting: parents / travelers as a group, or the guide by first name. */
function hello(d, audience) {
  if (audience === 'guide') { const first = String(d.guide?.name || '').trim().split(/\s+/)[0]; return first ? t('com.hi.guide', { name: first }) : t('com.hi.guideNoName'); }
  return t(d.kind === 'school' ? 'rem.hi.school' : 'rem.hi');
}

/**
 * data = commData(); kind ∈ KINDS; audience ∈ AUDIENCES → the text. Every fact comes from the plan; nothing is invented — what is not
 * known yet says so ("javljamo naknadno"). The emergency text has one line for the planner to fill in and carries no child's data.
 */
export function buildMessage(kind, audience, data, { what = EMERGENCY_PLACEHOLDER } = {}) {
  if (audience === 'parents' && (kind === 'dayBefore' || kind === 'change')) return buildReminder(data, kind);
  const L = [hello(data, audience), ''];
  if (kind === 'dayBefore' || kind === 'change') {
    L.push(t(kind === 'change' ? 'com.change.guide' : 'com.dayBefore.guide', { trip: data.trip, group: data.group, day: day(data.date) || t('rem.noDate') }), '');
    for (const s of data.stops) L.push(`• ${s.place} — ${s.time}`);
    if (!data.stops.length) L.push(t('rem.noRoutes'));
    if (data.hotel) L.push('', t('com.hotel', { h: data.hotel }));
  } else if (kind === 'confirm') {
    L.push(t(audience === 'guide' ? 'com.confirm.guide' : 'com.confirm', { trip: data.trip, group: data.group, day: day(data.date) || t('rem.noDate') }), '');
    for (const s of data.stops) L.push(`• ${s.place} — ${s.time}`);
    if (!data.stops.length) L.push(t('com.stopsTbd'));
    L.push('');
    if (data.hotel) L.push(t('com.hotel', { h: data.hotel }));
    if (data.returnDate) L.push(t('rem.return', { day: day(data.returnDate) }));
    L.push('', t('com.confirmAsk'));
  } else if (kind === 'return') {
    L.push(t('com.return', { trip: data.trip, group: data.group, day: day(data.returnDate || data.date) || t('rem.noDate') }), '');
    if (data.returnTime || data.returnPlace) L.push(t('com.returnWhen', { time: data.returnTime || '—', place: data.returnPlace || '—' }));
    else L.push(t('com.returnTbd'));
    if (data.hotel) L.push(t('com.leaveHotel', { h: data.hotel }));
  } else { // emergency: one line from the planner — never a child's name or health detail (the sheet says so)
    L.push(t('com.emergency', { trip: data.trip, group: data.group }), '', what || EMERGENCY_PLACEHOLDER);
  }
  L.push('', t(kind === 'change' || kind === 'emergency' ? 'rem.thanks' : 'com.regards')); // an apology-like "thanks for understanding" only after bad news
  const ag = agencyLine(data);
  if (ag) L.push(ag);
  return L.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * A phone as the number of a chat: "+381 (0)64 123 4567", "064/123-4567 ext 2", "0038164 1234567", "64 123 4567" (no trunk zero) and
 * landlines all become +381…; anything that is not a usable number → '' (the message then goes out as a forward with no recipient).
 */
export function chatNumber(phone) {
  let x = String(phone || '').replace(/\(0\)/g, '').split(/[a-z]/i)[0].replace(/[^\d+]/g, ''); // "(0)" and an extension ("ext 2", "lok. 12") are not part of the number
  if (x.startsWith('+')) x = '+' + x.slice(1).replace(/\+/g, '');
  else x = x.replace(/\+/g, '');
  let d;
  if (x.startsWith('+')) d = x.slice(1);
  else if (x.startsWith('00')) d = x.slice(2);
  else if (x.startsWith('0')) d = '381' + x.slice(1);
  else d = '381' + x; // a Serbian number typed without the trunk zero
  return /^\d{9,15}$/.test(d) ? '+' + d : '';
}

/** Links that open the planner's own app: for the guide straight to their number, for parents with no recipient (a group chat). */
export function sendLinks(text, phone = '') {
  const q = encodeURIComponent(text), plus = chatNumber(phone);
  return plus
    ? { viber: `viber://chat?number=${encodeURIComponent(plus)}&draft=${q}`, whatsapp: `https://wa.me/${plus.slice(1)}?text=${q}`, sms: `sms:${plus}?&body=${q}` }
    : { viber: `viber://forward?text=${q}`, whatsapp: `https://wa.me/?text=${q}`, sms: `sms:?&body=${q}` };
}

/** Log records of a group that no longer exists (deleted on another device, plan replaced) — swept so nothing outlives its group. */
export const orphanComms = (db = { all, get }) => db.all('comm').filter((x) => !db.get(x.groupId));

/** What was prepared / opened, newest first (one group, or all). The log keeps no text and no names. */
export function sentLog({ groupId = null, limit = 6, db = { all, get } } = {}) {
  return db.all('comm', (x) => !groupId || x.groupId === groupId).sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, limit);
}
/** The latest time each kind went out to an audience (for a row like "Podsetnik · poslato pre 2 h"). */
export function lastSent(groupId, db = { all, get }) {
  const m = new Map();
  for (const x of db.all('comm', (c) => c.groupId === groupId)) { const k = `${x.audience}:${x.kind}`; if (!m.has(k) || m.get(k) < x.at) m.set(k, x.at); }
  return m;
}
