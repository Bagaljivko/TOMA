// N5 — "Prikupi podatke": the agency's OWN Google Form. TOMA only (1) lists the questions + a notice to paste into the form,
// (2) learns two entry ids from a pre-filled link and builds one link per group (trip + group names only — never a traveler's data),
// (3) maps the columns of the response sheet (exported as CSV / Excel) onto import fields.
// Answers live in the agency's own Google Forms / Sheets; TOMA only builds the pre-filled link (trip and group names) and reads, on this device,
// the CSV / Excel file the planner imports. It sends no traveler data anywhere.
import { local } from './store.js';
import { t } from './i18n.js';
import { norm } from './importer.js';
import { DICTS } from './i18n.js';
const DICTS_FQ = DICTS;

export const TOKENS = { group: 'GRUPA', trip: 'PUTOVANJE' }; // typed into the two questions when the agency makes the pre-filled link
/** Minimum questions per audience — 'minor' (parents fill for a child: schools, families) or 'adult' (seniors, staff). `req` = mark as required. */
export const QUESTION_SETS = {
  minor: [['group', true], ['firstName', true], ['lastName', true], ['gender', true], ['birthDate', true], ['guardianName', true], ['guardianPhone', true], ['pickup', true], ['health', true], ['note', false], ['consent', true]],
  adult: [['group', true], ['firstName', true], ['lastName', true], ['gender', true], ['birthDate', true], ['phone', true], ['guardianName', true], ['guardianPhone', true], ['pickup', true], ['health', true], ['note', false], ['consent', true]],
};
export const setFor = (groupKind) => (groupKind === 'seniors' || groupKind === 'company' ? 'adult' : 'minor');
export const questionTitle = (set, field) => t(`fq.${set}.${field}`);
/** The consent question is a checkbox in the form, not data TOMA imports — its title must never be guessed as a column (it contains the word 'zdravlju'). */
export const isConsentHeader = (h) => { const x = norm(h); return !!x && ['sr', 'en'].some((l) => ['minor', 'adult'].some((set) => { const w = norm(String(DICTS_FQ[l][`fq.${set}.consent`] || '').replace(/\s*\(.*\)\s*$/, '')); return w && x.startsWith(w); })); }; // with or without the '(obavezno)' the agency may drop
/** The data notice for the form: the agency's own details, the retention it typed (a placeholder when empty). */
export const noticeText = (set, { agency, phone, email, days, trip }) => t(`fn.${set}`, { agency: agency || t('fn.ph.agency'), phone: phone || t('fn.ph.phone'), email: email ? t('fn.ph.email', { e: email }) : '', trip: trip || t('fn.ph.trip'), days: String(days || '').trim() || t('fn.ph.days') });

/** Every title we ever suggest (both audiences, both languages) → import field. Headers that match are mapped exactly; the rest fall back to the loose guess. */
export function mapHeaders(headers, dicts) {
  const titles = new Map();
  for (const lang of ['sr', 'en']) for (const set of Object.keys(QUESTION_SETS)) for (const [f] of QUESTION_SETS[set]) { const v = dicts[lang][`fq.${set}.${f}`]; if (v) titles.set(norm(v), f); }
  return headers.map((h) => (isConsentHeader(h) ? '' : titles.get(norm(h)) || ''));
}

/** A pre-filled link the agency pasted → { ok, base, entries: { group, trip } } or { ok: false, error, missing }. Never fetches anything. */
export function parsePrefill(raw) {
  let u;
  try { u = new URL(String(raw).trim()); } catch { return { ok: false, error: 'url', missing: [] }; }
  if (u.hostname === 'forms.gle') return { ok: false, error: 'short', missing: [] };
  if (u.hostname !== 'docs.google.com' || !/^\/forms\//.test(u.pathname)) return { ok: false, error: 'host', missing: [] };
  if (/\/edit\b/.test(u.pathname)) return { ok: false, error: 'edit', missing: [] }; // an edit link gives control of the form — never keep it
  if (!/\/viewform\b/.test(u.pathname)) return { ok: false, error: 'view', missing: [] };
  const entries = {};
  for (const [k, v] of u.searchParams) { if (!/^entry\.\d+$/.test(k)) continue; for (const [what, tok] of Object.entries(TOKENS)) if (v.trim().toUpperCase() === tok) entries[what] = k; }
  const missing = ['group'].filter((w) => !entries[w]); // the trip question is optional
  if (missing.length) return { ok: false, error: 'tokens', missing };
  return { ok: true, base: `${u.origin}${u.pathname}`, entries };
}
/** One link per group: the form + group name + trip name. Nothing else is ever put in a link. */
export function buildLink(form, { group, trip }) {
  const q = new URLSearchParams({ usp: 'pp_url', [form.entries.group]: group || '', ...(form.entries.trip ? { [form.entries.trip]: trip || '' } : {}) });
  return `${form.base}?${q}`;
}
export const getForm = (store = local) => store.get('intake-form', null);
export const saveForm = (f, store = local) => store.set('intake-form', f);
export const clearForm = (store = local) => store.set('intake-form', null);
