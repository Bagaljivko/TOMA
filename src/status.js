// Statusi sa puta (plan N4, FA.2): "Krenuli / Stigli / Kasnimo / Problem" — a driver or guide taps a button on their page and gets a
// PREPARED message for the office (Viber / WhatsApp / SMS / copy) — never an automatic report, never "sent". The message ends with a
// short machine-readable tag, so the planner can paste it into TOMA and the vehicle's status is recorded without typing ("javljanje").
// No server: the tag is plain text. Pure builders / parser (unit-tested); the screens are views/statusui.js (viewer) and views/routes.js.
import { all, get } from './store.js';
import { t } from './i18n.js';

export const KINDS = ['left', 'arrived', 'late', 'problem'];
export const LATE_MIN = [10, 20, 30, 45, 60];
export const REASONS = ['traffic', 'breakdown', 'border', 'rest', 'other']; // for 'late'
export const PROBLEMS = ['breakdown', 'accident', 'medical', 'other'];       // for 'problem' — a kind of trouble, never a name or a diagnosis
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const clean = (v, n) => String(v ?? '').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, n); // letters, digits, _ and - only: whatever arrives in a pasted tag stays harmless

/** minutes of the day → HH:MM (wraps past midnight). */
export const hm = (min) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export const toMin = (hhmm) => (TIME.test(hhmm || '') ? Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) : null);

/**
 * The message. d = { kind, who ('V1' for a vehicle, the group's name for a guide), label (what the office reads: 'V1 · Setra S 516 HD'), trip,
 * at ('HH:MM' now), place (where: the last stop), plannedEnd ('HH:MM'), min (delay), reason }.
 * Ends with the tag  [TOMA/1 late who=V1 at=06:10 min=20 eta=07:30 why=traffic]  — the office's TOMA reads it back.
 */
export function buildStatus(d) {
  const at = TIME.test(d.at || '') ? d.at : '', lines = [];
  const head = [d.label, d.trip].filter(Boolean).join(' · ');
  let eta = '';
  if (d.kind === 'left') lines.push(t('st.m.left', { at: at || '—' }));
  else if (d.kind === 'arrived') lines.push(t('st.m.arrived', { at: at || '—' }) + (d.place ? ` (${d.place})` : ''));
  else if (d.kind === 'late') {
    const base = toMin(d.plannedEnd);
    eta = base != null && Number.isFinite(d.min) ? hm(base + d.min) : '';
    lines.push(t('st.m.late', { min: d.min }) + (d.reason ? ` (${t('st.r.' + d.reason)})` : '') + '.' + (eta ? ` ${t('st.m.eta', { eta })}` : ''));
  } else lines.push(t('st.m.problem', { what: t('st.p.' + (d.reason || 'other')) }), t(d.reason === 'accident' || d.reason === 'medical' ? 'st.m.callNow' : 'st.m.callMe'));
  const tag = `[TOMA/1 ${d.kind} who=${clean(d.who, 30)}${at ? ` at=${at}` : ''}${d.kind === 'late' && Number.isFinite(d.min) ? ` min=${d.min}` : ''}${eta ? ` eta=${eta}` : ''}${d.reason ? ` why=${clean(d.reason, 12)}` : ''}${d.dir === 'back' ? ' dir=back' : ' dir=out'}]`;
  return [head ? `${head}:` : '', ...lines, '', tag].filter((x, i) => x !== '' || i > 0).join('\n').replace(/^\n+/, '');
}

/** A pasted message → { kind, who, at, min, eta, why } or null (anything that is not a valid TOMA tag). Everything is checked. */
export function parseStatus(text) {
  // phones and Viber turn spaces into non-breaking ones, wrap lines inside the tag, add quotes: any whitespace between the parts is fine
  const m = /\[TOMA\/1\s+(left|arrived|late|problem)((?:\s+[a-z]+=[^\s\]]*)*)\s*\]/.exec(String(text ?? '').replace(/[\u00a0\u2007\u202f]/g, ' '));
  if (!m) return null;
  const f = Object.fromEntries([...m[2].matchAll(/\s([a-z]+)=([^\s\]]*)/g)].map((x) => [x[1], x[2]]));
  const out = { kind: m[1], who: clean(f.who, 30), at: TIME.test(f.at || '') ? f.at : '', min: null, eta: TIME.test(f.eta || '') ? f.eta : '', why: clean(f.why, 12), dir: f.dir === 'back' ? 'back' : 'out' };
  if (/^\d{1,3}$/.test(f.min || '')) out.min = Math.min(600, Number(f.min));
  if (!out.who) return null;
  return out;
}

/**
 * 'V1' → the vehicle with that number (order + 1) — only when exactly one has it; a group's name → that group: the exact name first, else
 * the one group whose name starts with it. { vehicleId } | { groupId } | null. A name that fits two groups is never guessed.
 */
export function matchWho(who, db = { all, get }) {
  const x = String(who || '');
  const v = /^V(\d{1,2})$/i.exec(x);
  if (v) { const veh = db.all('vehicle').filter((q) => (q.order ?? 0) + 1 === Number(v[1])); return veh.length === 1 ? { vehicleId: veh[0].id } : null; }
  const fold = (s2) => String(s2 || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '');
  const key = fold(x), groups = db.all('group').filter((q) => fold(q.name));
  if (key.length < 3) return null;
  const exact = groups.filter((q) => fold(q.name) === key);
  if (exact.length) return exact.length === 1 ? { groupId: exact[0].id } : null;
  const g = groups.filter((q) => fold(q.name).startsWith(key));
  return g.length === 1 ? { groupId: g[0].id } : null;
}

/** What the planner sees: "Kasni 20 min · nova procena 07:30 · javljeno 06:10". */
export function statusText(s) {
  if (s.kind === 'left') return t('st.v.left', { at: s.reportedAt || '—' });
  if (s.kind === 'arrived') return t('st.v.arrived', { at: s.reportedAt || '—' });
  if (s.kind === 'late') return [Number.isFinite(s.min) ? t('st.v.late', { min: s.min }) : t('st.v.lateNoMin'), s.eta && t('st.v.eta', { eta: s.eta }), s.reportedAt && t('st.v.at', { at: s.reportedAt })].filter(Boolean).join(' · ');
  return [t('st.v.problem'), s.why && PROBLEMS.includes(s.why) ? t('st.p.' + s.why) : '', s.reportedAt && t('st.v.at', { at: s.reportedAt })].filter(Boolean).join(' · ');
}

/** When it was REPORTED (the time in the message on the day it was pasted), not when it was pasted — a later paste of an earlier report is not "the latest". */
export function reportedMs(s) {
  const m = toMin(s.reportedAt);
  if (m == null) return s.at || 0;
  const d = new Date(s.at); d.setHours(Math.floor(m / 60), m % 60, 0, 0);
  return d.getTime() > s.at + 6 * 3600e3 ? d.getTime() - 864e5 : d.getTime(); // reported "23:50" and pasted after midnight → yesterday
}
/** The same report pasted twice (same kind, who, direction, reported time and delay) is one record. */
export const isDuplicate = (rec, list) => list.some((x) => x.kind === rec.kind && (x.vehicleId || '') === (rec.vehicleId || '') && (x.groupId || '') === (rec.groupId || '') && (x.dir || 'out') === (rec.dir || 'out') && (x.reportedAt || '') === (rec.reportedAt || '') && (x.min ?? null) === (rec.min ?? null));

/** The latest status of a vehicle (or a group) that is still current (36 hours), for one direction — a status without one counts as the way out. */
export function latestStatus({ vehicleId = null, groupId = null, dir = null, now = Date.now(), db = { all, get } } = {}) {
  return db.all('status', (x) => (vehicleId ? x.vehicleId === vehicleId : groupId ? x.groupId === groupId : true) && now - (x.at || 0) < 36 * 3600e3 && (!dir || (x.dir || 'out') === dir))
    .sort((a, b) => reportedMs(b) - reportedMs(a))[0] || null;
}
/** Status records whose vehicle and group are both gone — swept. */
export const orphanStatuses = (db = { all, get }) => db.all('status').filter((x) => !(x.vehicleId && db.get(x.vehicleId)) && !(x.groupId && db.get(x.groupId)));
