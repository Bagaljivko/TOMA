// MI.15 release 3 — the cleaned text of a recording (the rep's own spoken recap after a call), kept ON THIS PHONE ONLY, hidden behind "Ceo tekst snimka" on the call card.
// Always kept (user decision 2026-12-01: not a setting), until the trip is archived; deleted with the note; never synced, never in a copy / link / export.
// Safeguards (tech-privacy): stored only from the audio route, never when it names a traveler of the trip, long digit runs (phones, ID numbers) are scrubbed first;
// at most 100 per trip; leaves with the note, the trip's archive, an erased contact or an erased traveler. (Health words no longer matter — user decision 2026-12-01.)
import { local, textPut, textGet, textDel, textAll, getAny, demoMode, textDbName } from './store.js';
export { textDbName };
import { namesPerson } from './notes.js';

export const MAX_PER_TRIP = 100, MAX_CHARS = 20000;
/** The full text is always kept (user decision 2026-12-01: "why would that be a settings?"). The old on/off flag is forgotten. */
export const keepFullText = () => true;
export const forgetKeepSwitch = (store = local) => { try { store.del?.('keep-text'); store.set('keep-text', true); } catch { /* no storage */ } };

/** Phone numbers and ID numbers become "…": an international number (+381 …), a domestic one (0xx / 06x … in groups), any run of 9+ digits (JMBG, cards). Dates, years and amounts ("12 000 000", "2026-12-15") stay — they are what a planner comes back for. */
export const scrubDigits = (s) => String(s)
  .replace(/\+\d[\d ()\-\u00a0]{6,}\d/g, '…')
  .replace(/(?<![\d.])0\d{1,2}[ \/\-]?\d{3}[ \-]?\d{3,4}(?!\d)/g, '…')
  .replace(/\d{9,}/g, '…');

/** The text to store, or null when nothing may be stored (a named traveler, too short). people: [{ firstName, lastName }] of the trip's travelers. */
export function prepare(text, { people = [] } = {}) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.split(' ').length < 3) return null;
  if (people.some((p) => namesPerson(t, p))) return null;
  return scrubDigits(t).slice(0, MAX_CHARS);
}

/** Store (after `prepare`), keeping at most MAX_PER_TRIP per trip (the oldest of that trip go first). deps: { put, all, del, now }. → true when stored. */
export async function keepTranscript(noteId, text, { trip = '', people = [], put = textPut, all = textAll, del = textDel, now = Date.now } = {}) {
  const t = prepare(text, { people });
  if (!t || !noteId) return false;
  if (!(await put(noteId, { t, at: now(), trip }))) return false;
  const mine = (await all()).filter((x) => x.trip === trip).sort((a, b) => (a.at || 0) - (b.at || 0));
  for (const x of mine.slice(0, Math.max(0, mine.length - MAX_PER_TRIP))) await del(x.id);
  return true;
}

/** The text for the call card (null when there is none). */
export const transcriptOf = (noteId, get = textGet) => get(noteId).then((r) => r?.t || null).catch(() => null);

/** Drop what no longer has a reason to exist: the note is gone, or its trip is archived / gone. deps: { all, del, getAny }. → how many were dropped. */
export async function sweepTranscripts({ all = textAll, del = textDel, get = getAny, demo = demoMode } = {}) {
  let n = 0;
  if (demo()) return 0; // the sample plan has none of the real notes: never judge real texts by it
  for (const x of await all()) {
    const note = get(x.id), plan = x.trip ? get(x.trip) : null;
    if (!note || note.deleted || (x.trip && (!plan || plan.deleted || plan.archived))) { await del(x.id); n++; }
  }
  return n;
}
/** Every transcript of one trip (on archive), of notes linked to erased contacts, or of notes that name a traveler being erased. */
export async function dropWhere(pred, { all = textAll, del = textDel } = {}) { let n = 0; for (const x of await all()) if (pred(x)) { await del(x.id); n++; } return n; }
