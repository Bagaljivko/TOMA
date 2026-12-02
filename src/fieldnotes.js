// V1a — the guide's field notes ("Beleške sa puta"): a head count, an incident or a note, written on the guide's phone and reported to the office
// by a PREPARED message (Viber / WhatsApp / SMS / copy) that ends with a tag the planner's TOMA can read back (V1b). Like the driver's statuses (FA.2):
// nothing is sent from here and the page never says "sent" — the guide marks a note "Javljeno" by hand.
// Device-only (`local`, key view-notes-<plan key>): never synced, in no link, no planner copy. It is wiped together with the plan (viewer.js wipe).
// No audio, no AI, no account. Pure logic over an injectable store — unit-tested.
import { local } from './store.js';
import { t } from './i18n.js';

export const NOTE_KINDS = ['count', 'incident', 'note'];
export const TROUBLES = ['breakdown', 'accident', 'medical', 'other']; // a kind of trouble — the same list as the driver's 'Problem'
export const MAX_NOTES = 60, MAX_TEXT = 600;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const KEY = (k) => `view-notes-${k}`;
export const NOTES_PREFIX = 'view-notes-';
const clean = (v, n) => String(v ?? '').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, n); // letters, digits, _ and - only
/** Free text: control and bidi characters out, one line of spaces, capped. */
export const cleanText = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]+/g, ' ').replace(/\[/g, '(').replace(/\]/g, ')').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT); // square brackets out: the words can never hold a tag of their own
export const hhmmOf = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const int = (v, max) => { const x = Number(v); return v !== null && v !== undefined && v !== '' && Number.isFinite(x) && x >= 0 && x <= max ? Math.floor(x) : null; }; // empty or too big is refused, never turned into 0 or 999

const read = (key, store) => { const l = store.get(KEY(key), []); return Array.isArray(l) ? l : []; };
const write = (key, list, store) => store.set(KEY(key), list.slice(-MAX_NOTES));
export const notes = (key, store = local) => read(key, store).slice().sort((a, b) => b.at - a.at);
/** How many notes the office has not been told about yet (the guide marks them by hand). */
export const untold = (key, store = local) => read(key, store).filter((x) => x.state !== 'told').length;

/**
 * A new note → the saved note, or null when there is nothing to save.
 * count: { n, of, stop? } · incident: { why, text? } · note: { text }. The words of a count are made here, in the guide's language.
 */
export function addNote(key, { kind, n, of, stop, why, text }, { now = Date.now(), store = local } = {}) {
  if (!NOTE_KINDS.includes(kind)) return null;
  const rec = { id: `fn_${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind, at: now, state: 'saved' };
  if (kind === 'count') {
    const a = int(n, 999), b = int(of, 999);
    if (a == null || b == null || b < 1 || a > b) return null;
    Object.assign(rec, { n: a, of: b }); if (stop) rec.stop = cleanText(stop).slice(0, 60);
    rec.text = t('fn.countText', { n: a, of: b }) + (rec.stop ? ` (${rec.stop})` : '');
  } else if (kind === 'incident') {
    const tx = cleanText(text);
    if (!TROUBLES.includes(why)) return null;
    Object.assign(rec, { why, text: tx });
  } else { rec.text = cleanText(text); if (!rec.text) return null; }
  write(key, [...read(key, store), rec], store);
  return rec;
}
export const setTold = (key, id, told, store = local) => { const l = read(key, store), i = l.findIndex((x) => x.id === id); if (i < 0) return null; l[i] = { ...l[i], state: told ? 'told' : 'saved' }; write(key, l, store); return l[i]; };
export const removeNote = (key, id, store = local) => write(key, read(key, store).filter((x) => x.id !== id), store);
export const noteLine = (x) => (x.kind === 'incident' ? [t('st.p.' + x.why), x.text].filter(Boolean).join(': ') : x.text);

/**
 * The prepared message for the office. head = group · trip. Ends with the tag  [TOMA/1 note who=<group> at=HH:MM kind=count n=37 of=40]
 * — the planner's TOMA reads it back (V1b). The tag carries letters, digits, _ and - only; the free text is the readable part above it.
 */
export function buildNoteMessage(x, { grp = '', trip = '' } = {}) {
  const head = [cleanText(grp), cleanText(trip)].filter(Boolean).join(' · ');
  const at = hhmmOf(x.at), who = clean(grp, 30) || 'vodic'; // the tag never has an empty name
  const bits = [`kind=${x.kind}`];
  if (x.kind === 'count') bits.push(`n=${x.n}`, `of=${x.of}`); else if (x.kind === 'incident') bits.push(`why=${clean(x.why, 12)}`);
  const tag = `[TOMA/1 note who=${who} at=${TIME.test(at) ? at : '00:00'} ${bits.join(' ')}]`;
  const body = x.kind === 'incident' ? t('fn.m.incident', { what: t('st.p.' + x.why) }) + (x.text ? ` ${x.text}` : '') : x.kind === 'count' ? noteLine(x) : x.text;
  return [head ? `${head}:` : '', body, '', tag].filter((l, i) => l !== '' || i > 0).join('\n').replace(/^\n+/, '');
}

/**
 * V1b — the planner pastes the guide's message. → { kind, who, at, n, of, why, text } or null (anything that is not a valid note tag).
 * The TAG is checked field by field; the words are the guide's and untrusted: brackets, control and bidi characters out, capped. For a count the text is made
 * here from the numbers, never taken from the pasted words. The planner still sees everything and confirms before a note is made.
 */
export function parseFieldNote(text) {
  const raw = String(text ?? '').replace(/[\u00a0\u2007\u202f]/g, ' ');
  const m = /\[TOMA\/1\s+note((?:\s+[a-z]+=[^\s\]]*)*)\s*\]/.exec(raw);
  if (!m) return null;
  const f = Object.fromEntries([...m[1].matchAll(/\s([a-z]+)=([^\s\]]*)/g)].map((x) => [x[1], x[2]]));
  if (!NOTE_KINDS.includes(f.kind)) return null;
  const who = clean(f.who, 30); if (!who) return null;
  const out = { kind: f.kind, who, at: TIME.test(f.at || '') ? f.at : '', n: null, of: null, why: '', text: '' };
  const lines = raw.slice(0, m.index).split('\n').map((l) => l.trim()).filter(Boolean);
  const hd = lines.findIndex((l) => / · .*:$|^[^:]{1,80}:$/.test(l)); if (lines.length > 1 && hd >= 0) lines.splice(hd, 1); // the 'group · trip:' line (a forwarder may put a word before it)
  let body = cleanText(lines.join(' '));
  if (f.kind === 'count') {
    const a = /^\d{1,3}$/.test(f.n || '') ? Number(f.n) : null, b = /^\d{1,3}$/.test(f.of || '') ? Number(f.of) : null;
    if (a == null || b == null || b < 1 || a > b) return null;
    Object.assign(out, { n: a, of: b, text: t('fn.countText', { n: a, of: b }) });
  } else if (f.kind === 'incident') {
    if (!TROUBLES.includes(f.why)) return null;
    out.why = f.why; const mm = /Incident:[^.]*\.\s*/i.exec(body); if (mm) body = body.slice(mm.index + mm[0].length); // what follows the builder's own line
    out.text = [t('st.p.' + f.why), body].filter(Boolean).join(': ');
  } else { if (!body) return null; out.text = body; }
  return out;
}
