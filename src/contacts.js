// MI.10 — who the call was with. A contact has FOUR fields (name, org, email, phone) and nothing else: not a CRM — no list screen, no search, no history.
// The model only returns the name TEXT it heard in the planner's own words (followup.js checks it against the notes); it never sees a stored contact.
// Matching a spoken name to a stored contact is done HERE, on the device: a full name that fits one contact is a match; the same name twice, a first name
// alone or a surname alone gives a short pick list (newest first, at most four) — never a silent guess.
import { caseForm, fold } from './notes.js';
import { toLatin } from './translit.js';

export const CONTACT_FIELDS = ['name', 'org', 'email', 'phone'];
export const MAX_PICK = 4;
const words = (x) => fold(toLatin(String(x || ''))).split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
const newest = (a, b) => (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
const sameKey = (c) => [words(c.name).join(' '), words(c.org || '').join(' '), String(c.email || '').trim().toLowerCase(), String(c.phone || '').replace(/\D/g, '')].join('|');
/** The same person saved twice (once per trip, before contacts were shared) is one: the newest copy. A different e-mail or phone is a different person. */
export function dedupe(list) { const seen = new Map(); for (const c of list.slice().sort(newest)) { const k = sameKey(c); if (!seen.has(k)) seen.set(k, c); } return [...seen.values()]; }
export const pickList = (list) => dedupe(list).slice(0, MAX_PICK);

// A spoken word fits a stored one when it IS it or a Serbian case of it — never the other way round. A spoken first name that is the stored first name + "a"
// ('Jovana' for a stored 'Jovan') may be the woman's name: it fits, but never as a silent match (see `exact`).
const hasWord = (contact, w) => words(contact.name).some((cw) => caseForm(w, cw) && (w === cw || w !== cw.slice(0, -1))); // the bare stem ('Jovan' for 'Jovana') is another name
const exact = (contact, ws) => { const cw = words(contact.name); return ws.every((w) => cw.includes(w) || w !== cw[0] + 'a'); };

/** → { kind: 'matched' | 'several' | 'none', list: [contact…] } — `list` is the match (1) or the pick list (≤ 4, newest first). */
export function matchContacts(spoken, contacts = []) {
  const ws = words(spoken?.name || '');
  if (!ws.length) return { kind: 'none', list: [] };
  const fits = dedupe(contacts.filter((c) => ws.every((w) => hasWord(c, w))));
  if (!fits.length) return { kind: 'none', list: [] };
  if (ws.length >= 2) {
    if (fits.length === 1 && exact(fits[0], ws)) return { kind: 'matched', list: fits };
    const org = words(spoken.org || ''); // the firm said in the call tells two of the same name apart
    const byOrg = org.length ? fits.filter((c) => org.every((w) => words(c.org || '').some((o) => o === w || o.startsWith(w) || w.startsWith(o)))) : [];
    if (byOrg.length === 1 && exact(byOrg[0], ws)) return { kind: 'matched', list: byOrg };
    return { kind: 'several', list: pickList(fits) };
  }
  return { kind: 'several', list: pickList(fits) }; // a first name or a surname alone: the planner confirms with one tap
}
