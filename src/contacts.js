// MI.10 — who the call was with. A contact has FOUR fields (name, org, email, phone) and nothing else: not a CRM — no list screen, no search, no history.
// The model only returns the name TEXT it heard in the planner's own words (followup.js checks it against the notes); it never sees a stored contact.
// Matching a spoken name to a stored contact is done HERE, on the device: a full name that fits one contact is a match; the same name twice, a first name
// alone or a surname alone gives a short pick list (newest first, at most four) — never a silent guess.
import { caseForm, fold } from './notes.js';

export const CONTACT_FIELDS = ['name', 'org', 'email', 'phone'];
export const MAX_PICK = 4;
const words = (x) => fold(x).split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
const newest = (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0);
export const pickList = (list) => list.slice().sort(newest).slice(0, MAX_PICK);
const hasWord = (contact, w) => words(contact.name).some((cw) => caseForm(w, cw) || caseForm(cw, w));

/** → { kind: 'matched' | 'several' | 'none', list: [contact…] } — `list` is the match (1) or the pick list (≤ 4, newest first). */
export function matchContacts(spoken, contacts = []) {
  const ws = words(spoken?.name || '');
  if (!ws.length) return { kind: 'none', list: [] };
  const fits = contacts.filter((c) => ws.every((w) => hasWord(c, w)));
  if (!fits.length) return { kind: 'none', list: [] };
  if (ws.length >= 2) {
    if (fits.length === 1) return { kind: 'matched', list: fits };
    const org = words(spoken.org || ''); // the firm said in the call tells two of the same name apart
    const byOrg = org.length ? fits.filter((c) => org.every((w) => words(c.org || '').some((o) => o === w || o.startsWith(w) || w.startsWith(o)))) : [];
    if (byOrg.length === 1) return { kind: 'matched', list: byOrg };
    return { kind: 'several', list: pickList(fits) };
  }
  return { kind: 'several', list: pickList(fits) }; // a first name or a surname alone: the planner confirms with one tap
}
