// MI.13 — ONE consent for every Gemini feature (notes and call summaries, the record flow, list import, paste, suggestions), given once on this device
// when the Gemini key is set up in Settings (or on the first AI use of someone who already had a key). Only { v, at } is kept — no names, no file names.
// Device-only (never synced). Withdrawing it (Settings › Gemini) turns the AI features off until it is given again. Raise GEMINI_CONSENT_V when the text changes.
import { local } from './store.js';

export const GEMINI_CONSENT_V = 4; // 1 = the old per-feature notices; 2 = one consent (voice summaries, the contacts kept for them); 4 = the recording is also kept in the planner's own Drive until the trip is archived; 3 = also the recording of the planner's own voice goes to Gemini (VB)
export const CHANNELS = ['file', 'paste', 'voice']; // kept for the callers: the channel no longer matters
const KEY = 'gemini-consent';
export function hasConsent(_channel, store = local) { const c = store.get(KEY, null); return !!c && c.v === GEMINI_CONSENT_V; }
export function giveConsent(_channel, store = local, now = Date.now()) { store.set(KEY, { v: GEMINI_CONSENT_V, at: now }); }
export function withdrawConsent(store = local) { store.set(KEY, null); for (const ch of CHANNELS) store.set(`gemini-consent-${ch}`, null); }
/** Settings: take the consent back — the AI features stay off until it is given again. */
export function withdrawChannel(_channel, store = local) { withdrawConsent(store); }
