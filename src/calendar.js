// Calendar handoff (user rule, 2026-11-30): "add to calendar" opens the person's CALENDAR APP, it never just downloads a file — across the whole app.
//  • calLinks(event): a Google Calendar template link, an Outlook link and the .ics text, from one event description.
//  • driverEvent / travelerEvent: the events of the two sheets. PRIVACY: nothing here ever carries a link to the sheet, a #fragment or a token
//    (a driver's link holds the boarding passengers' names), no passenger name, and — in the Google / Outlook links — no phone number.
//  • The choice of calendar is made in views/calui.js (platform menu, remembered with `local`).
import { driverIcs, stamp } from './share.js';
import { CAL_TZ } from './config.js';
import { hhmm } from './model.js';

const iso = (s) => `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(9, 11)}:${s.slice(11, 13)}:${s.slice(13, 15)}`;
/** "+02:00" — the trip zone's offset around that date. */
export function tzOffset(date, tz = CAL_TZ) {
  try {
    const v = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'longOffset' }).formatToParts(new Date(`${date}T12:00:00Z`)).find((p) => p.type === 'timeZoneName')?.value || 'GMT';
    return v === 'GMT' ? '+00:00' : v.slice(3);
  } catch { return '+01:00'; }
}
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

/**
 * ev: { uid, date, startMin, endMin, title, location, lines (safe to put in a web link), icsLines (extra lines for the .ics only), alarms, alarmText, seq }
 * → { google, outlook, ics }
 */
export function calLinks(ev) {
  const end = Math.max(ev.endMin, ev.startMin + 30), s = stamp(ev.date, ev.startMin), e = stamp(ev.date, end), off = tzOffset(ev.date);
  const details = cut((ev.lines || []).join('\n'), 1200), q = encodeURIComponent;
  const google = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${q(cut(ev.title, 200))}&dates=${s}/${e}&ctz=${q(CAL_TZ)}&location=${q(cut(ev.location || '', 200))}&details=${q(details)}`;
  const outlook = `https://outlook.live.com/calendar/0/deeplink/compose?path=${q('/calendar/action/compose')}&rru=addevent&subject=${q(cut(ev.title, 200))}&startdt=${q(iso(s) + off)}&enddt=${q(iso(e) + off)}&location=${q(cut(ev.location || '', 200))}&body=${q(details)}`;
  const ics = driverIcs({ uid: ev.uid, date: ev.date, title: ev.title, location: ev.location || '', description: [...(ev.lines || []), ...(ev.icsLines || [])].join('\n'), startMin: ev.startMin, endMin: end, alarmText: ev.alarmText || ev.title, alarms: ev.alarms || [60], seq: ev.seq || 0 });
  return { google, outlook, ics };
}

const place = (s) => [s.name, s.address, s.city].filter(Boolean).join(', ');
/** The driver's entry: first stop to last. `stops`: [{ min, name, city, address, kind, board: [names] }] — only the number boarding is used, never a name. */
export function driverEvent(pkg, stops, t, { today = '' } = {}) {
  const first = stops.find((s) => s.kind === 'pickup') || stops[0], last = stops.at(-1), veh = pkg.veh?.[0] || '';
  const lines = stops.map((s) => `${hhmm(s.min)} ${s.name}${s.city ? ', ' + s.city : ''}${s.kind === 'pickup' && s.board?.length ? ` (+${s.board.length})` : ''}`);
  const icsLines = [...(pkg.g || []).filter(([, ph]) => ph).map(([n, ph]) => `${t('vw.guideL')}: ${n} ${ph}`), pkg.ap ? `${t('vw.agency')}: ${pkg.ag ? pkg.ag + ' ' : ''}${pkg.ap}` : ''].filter(Boolean);
  return { uid: `drv-${pkg.id || `${veh}-${pkg.date || ''}`}`.replace(/[^\w.-]/g, '_'), date: pkg.date || today, startMin: first.min, endMin: last.min, title: t('vw.calTitle', { veh, trip: pkg.trip }), location: place(first), lines, icsLines,
    alarmText: t('vw.calAlarm', { veh, stop: first.name, time: hhmm(first.min) }), alarms: [60] };
}
/** The parents' / travelers' entry: starts at the meeting time (departure minus the early minutes) at the traveler's own stop. */
export function travelerEvent(pkg, stop, t, { part = 'depart' } = {}) {
  const early = Number(pkg.early) || 0;
  if (part === 'return') {
    const m = /^(\d{1,2}):(\d{2})/.exec(pkg.rt || ''), min = m ? +m[1] * 60 + +m[2] : 21 * 60;
    return { uid: `${pkg.id}.back`.replace(/[^\w.-]/g, '_'), date: pkg.rd, startMin: min, endMin: min + 30, title: t('trv.calBack', { trip: pkg.trip }), location: pkg.rp || '', lines: [t('trv.calBackAt', { t: pkg.rt || '' })].filter(Boolean), alarms: [60], alarmText: t('trv.calBack', { trip: pkg.trip }) };
  }
  const start = stop.min - early;
  const lines = [early ? `${t('trv.early', { n: early })}` : '', ...pkg.s.map(([name, city, , , , min]) => `${hhmm(min)} ${name}${city ? ', ' + city : ''}`), pkg.rd ? `${t('trv.return')}: ${[pkg.rd, pkg.rt].filter(Boolean).join(' ')}${pkg.rp ? ', ' + pkg.rp : ''}` : ''].filter(Boolean);
  return { uid: String(pkg.id || 'trv').replace(/[^\w.-]/g, '_'), date: pkg.date, startMin: start, endMin: stop.min + 30, title: t('trv.calTitle', { trip: pkg.trip }), location: place(stop), lines,
    alarms: [60, start + 240], alarmText: t('trv.calAlarm', { stop: stop.name, time: hhmm(stop.min) }) };
}
