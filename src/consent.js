// MI.13 — ONE consent for every Gemini feature (notes and call summaries, the record flow, list import, paste, suggestions), given once on this device
// when the Gemini key is set up in Settings (or on the first AI use of someone who already had a key). Only { v, at } is kept — no names, no file names.
// Device-only (never synced). Withdrawing it (Settings › Gemini) turns the AI features off until it is given again. Raise GEMINI_CONSENT_V when the text changes.
import { local } from './store.js';

export const GEMINI_CONSENT_V = 4; // 1 = the old per-feature notices; 2 = one consent (voice summaries, the contacts kept for them); 4 = the recording is also kept in the planner's own Drive until the trip is archived; 3 = also the recording of the planner's own voice goes to Gemini (VB)
export const CHANNELS = ['file', 'paste', 'voice']; // kept for the callers: the channel no longer matters
const KEY = 'gemini-consent';
export function hasConsent(_channel, store = local) { const c = store.get(KEY, null); return !!c && c.v === GEMINI_CONSENT_V; }
export function giveConsent(_channel, store = local, now = Date.now()) { store.set(KEY, { v: GEMINI_CONSENT_V, at: now }); announce('give'); }
export function withdrawConsent(store = local) { store.set(KEY, null); for (const ch of CHANNELS) store.set(`gemini-consent-${ch}`, null); announce('withdraw'); }
/** What this device has recorded ({ v, at } or null) — for the sync with the key. */
export const getConsent = (store = local) => store.get(KEY, null);
/** Tell the sync wiring (src/syncwire.js) that the consent changed HERE, so it travels with the key ("key on all my devices"). */
function announce(change) { try { globalThis.dispatchEvent?.(new CustomEvent('toma-gemini-consent', { detail: { change } })); } catch { /* no window (unit tests) */ } }

// ---- the consent travels with the key (same switch): the key record carries { v, at } (given) or null (withdrawn); absent = this record never carried a consent ----
/** What to write into the synced key record after this device changed (change = 'give' | 'withdraw') or at start-up (change = ''). `rec` = the record's `consent` field (undefined | null | { v, at }), `mine` = this device's consent. → undefined (leave it) | null | { v, at }. */
export function consentOut(rec, mine, change = '') {
  if (change === 'withdraw') return rec ? null : undefined; // withdrawn here → withdrawn everywhere (nothing to say when the record carries no consent, or already says withdrawn)
  if (mine && mine.v === GEMINI_CONSENT_V && (!rec || rec.v !== GEMINI_CONSENT_V)) return { v: mine.v, at: mine.at }; // given here (or the text version was raised and answered here: ask once, then sync)
  return undefined;
}
/** What this device does with the synced record's consent: 'give' (same text version, not given here yet) | 'withdraw' (withdrawn on another device) | '' (nothing: an older / newer text version is never taken over — the person is asked once on this device). */
export function consentIn(rec, mine) {
  if (rec === null) return mine ? 'withdraw' : '';
  if (rec && rec.v === GEMINI_CONSENT_V && !(mine && mine.v === GEMINI_CONSENT_V)) return 'give';
  return '';
}
/** Settings: take the consent back — the AI features stay off until it is given again. */
export function withdrawChannel(_channel, store = local) { withdrawConsent(store); }
