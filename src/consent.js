// N6 — consent notice before a list photo / PDF / pasted text goes to Gemini (it can hold children's data).
// Asked once per device and per channel; asked again when the text version changes. Only { v, at } is kept — no names, no file names. Device-only (never synced).
import { local } from './store.js';

export const GEMINI_CONSENT_V = 1; // raise it when the text changes
export const CHANNELS = ['file', 'paste', 'voice']; // 'voice' = the record button (speech to the browser's recogniser, text to Gemini): one acknowledgment per device, revocable in Settings
export const VERSIONS = { voice: 2 }; // per channel: the voice acknowledgment v2 also says that contacts (third-party data) are kept
const ver = (ch) => VERSIONS[ch] || GEMINI_CONSENT_V;
const key = (ch) => `gemini-consent-${ch}`;
export function hasConsent(ch, store = local) { const c = store.get(key(ch), null); return !!c && c.v === ver(ch); }
export function giveConsent(ch, store = local, now = Date.now()) { store.set(key(ch), { v: ver(ch), at: now }); }
export function withdrawConsent(store = local) { for (const ch of CHANNELS) store.set(key(ch), null); }
/** Take one channel's consent back (Settings): the next use asks again. */
export function withdrawChannel(ch, store = local) { store.set(key(ch), null); }
