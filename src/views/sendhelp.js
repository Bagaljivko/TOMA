// Viber cannot edit a forwarded text and SMS opens as a forward too (user's phone, 2026-12-03): next to the app buttons the sender sheets offer the phone's own
// share sheet ("Podeli…", where there is one) and, for Viber without a number, the text is copied first with a short note. Callers pass text already marked by markOut().
import { t } from '../i18n.js';
import { toast, icon, coarse } from '../ui.js';

export const canShare = () => typeof navigator.share === 'function' && coarse();
/** The "Podeli…" button (a phone with a share sheet only). */
export const shareButton = () => (canShare() ? `<button type="button" class="btn" data-share="native">${icon('upload')}<span>${t('rem.share')}</span></button>` : '');
/** The phone's own share sheet with the text; true when it was used. */
export async function nativeShare(text) { try { await navigator.share({ text }); return true; } catch (e) { return e?.name === 'AbortError' ? 'cancel' : false; } } /* out:ok — callers pass text already marked by markOut() */
/** Viber without a number opens as a forward: copy the text first so it can be pasted into the Viber group. */
export async function copyForViber(text) { try { await navigator.clipboard.writeText(text); toast(t('rem.pasteViber'), { ms: 6000 }); } catch { /* the chat still opens */ } } /* out:ok — callers pass text already marked by markOut() */
