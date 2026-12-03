// MI.5 — the short chat nudge that goes with the e-mail (user decisions 2026-12-01, UX + agency expert):
//  • the E-MAIL is the written confirmation and goes first; the nudge (Viber / WhatsApp / SMS) only points to it and asks for a written reply — never a summary of the call,
//    so no price, date, child or health detail can leak into a chat app;
//  • the rep taps, the chat app opens with the text ready, the rep picks / confirms and presses send there — nothing is ever sent by TOMA, and "opened" is never "sent";
//  • the offer is for the same local day as the e-mail; a soft hint (never a block) before 08:00, after 20:00 and on Sundays;
//  • no e-mail address but a phone → "Pitaj za e-mail" (a short message that asks for the address); no phone → the message button is still there (the rep picks the chat in the app, user 2026-12-03).
// Pure: no store, no DOM. The last channel per contact is a device preference kept by the screens with `local`.
import { sendLinks, chatNumber } from './links.js';
import { safeHook } from './fuhook.js';

export const NUDGE_CHANNELS = ['viber', 'whatsapp', 'sms'];
/** The closing (user, 2026-12-03): "Pozdrav, {first name}" / "Regards, {first name}" — no agency, no "Srdačan pozdrav"; with no name just "Pozdrav,". */
const closing = (signer = '', lang = 'sr') => { const first = String(signer || '').trim().split(/\s+/)[0] || ''; const w = lang === 'en' ? 'Regards,' : 'Pozdrav,'; return `\n${w}${first ? ' ' + first : ''}`; };
/** The nudge: short, formal "Vi", no call details, true whichever goes first. Wording checked by the agency expert (2026-12-01): the greeting is always the neutral "Poštovani," (the contact's gender is not known and the chat app shows who it goes to; the rep can edit the prefilled text), no "danas" (it may go out the next day), "spam (neželjenu poštu)", the closing "Pozdrav, {first name}" (user, 2026-12-03). */
export function nudgeText({ signer = '', lang = 'sr', hook = null, names = [] } = {}) {
  /* FU.2 (user request 2026-12-04, reverses part of the 2026-12-01 "no call details in chat"): the line may name the call's TOPIC and the ONE thing to confirm — nothing else. The privacy guard runs again
     here (no number, no name, no health word, no address) so a bad value can never reach a chat app; with nothing safe the text is exactly the generic one. */
  const { topic, ask } = hook ? safeHook(hook, { names }) : { topic: '', ask: '' };
  if (!topic && !ask) return lang === 'en'
    ? `Dear Sir or Madam, thank you for our conversation. An overview of everything we agreed has been sent to your e-mail address. Please read it and reply with a short confirmation. If it is not in your inbox, please check your spam folder.${closing(signer, 'en')}`
    : `Poštovani, hvala Vam na razgovoru. Na Vašu e-mail adresu poslat je pregled svega što smo dogovorili. Molim Vas da ga pročitate i odgovorite kratkom potvrdom. Ako poruke nema u prijemnom sandučetu, proverite spam (neželjenu poštu).${closing(signer, 'sr')}`;
  if (lang === 'en') return `Dear Sir or Madam, thank you for our conversation${topic ? ` about ${topic}` : ''}. We have sent you an e-mail with the overview. ${ask ? `When you have a moment, please let us know ${ask}.` : 'Please read it and reply with a short confirmation.'} If you do not see it, please check your spam folder.${closing(signer, 'en')}`;
  return `Poštovani, hvala Vam na razgovoru${topic ? ` o ${topic}` : ''}. Poslali smo Vam e-mail sa pregledom razgovora. ${ask ? `Kad stignete, javite nam ${ask}.` : 'Molim Vas da ga pročitate i odgovorite kratkom potvrdom.'} Ako ga ne vidite, proverite neželjenu poštu (spam).${closing(signer, 'sr')}`;
}
/** When there is a phone but no e-mail address: a short message that asks for the address (no first-person verb: gender-neutral for the rep). */
export function askEmailText({ signer = '', lang = 'sr' } = {}) {
  return lang === 'en'
    ? `Dear Sir or Madam, thank you for our conversation. Please send me your e-mail address so that we can send you a written confirmation of everything we agreed.${closing(signer, 'en')}`
    : `Poštovani, hvala Vam na razgovoru. Molim Vas da mi pošaljete Vašu e-mail adresu, kako bismo Vam poslali pisanu potvrdu svega što smo dogovorili.${closing(signer, 'sr')}`;
}

/**
 * What opens the chat app. Viber opens HER chat (viber://chat?number=&draft=) — the draft is unreliable on iPhone, so there the text is copied and the chat opens without it;
 * WhatsApp wa.me/<n>?text=; SMS sms:<n>?&body= (the "?&" form works on iPhone and Android). Without a usable phone: Viber forward / wa.me/?text= / sms:?&body= (the person picks the recipient).
 * → { url, copy } — copy:true means "copy the text first" (iPhone Viber). On a desktop the screens use share → copy instead (see handoffMode).
 */
export function nudgeHandoff(channel, text, phone = '', os = 'android') {
  const links = sendLinks(text, phone), plus = chatNumber(phone);
  if (channel === 'viber' && os === 'ios') return { url: plus ? `viber://chat?number=${encodeURIComponent(plus)}` : `viber://forward?text=${encodeURIComponent(text)}`, copy: !!plus };
  return { url: links[channel] || links.sms, copy: false };
}
/** 'app' (phone: open the chat app) or 'share' (desktop: the share sheet, else copy). */
export const handoffMode = (os) => (os === 'desktop' ? 'share' : 'app');

/** Same local day as the e-mail was marked sent ("hvala na razgovoru" is stale tomorrow). */
export function offerValid(sentAt, now = Date.now()) {
  if (!sentAt) return false;
  const a = new Date(sentAt), b = new Date(now);
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
/** A soft hint, never a block: before 08:00, from 20:00, and on Sundays. */
export function quietHint(now = Date.now()) { const d = new Date(now), h = d.getHours(); return h < 8 || h >= 20 || d.getDay() === 0; }

/**
 * Where a call is in the three steps. take: { sent, sentAt, nudge: { ch, at }, replied }, contact: { email, phone } | null.
 * → { step: 'email' | 'message' | 'reply' | 'done', canNudge, askEmail }
 */
export function nudgeState(take, contact, now = Date.now()) {
  const phone = !!chatNumber(contact?.phone), hasMail = !!String(contact?.email || '').trim();
  if (!take?.sent) return { step: 'email', canNudge: false, askEmail: phone && !hasMail };
  if (take.replied === true) return { step: 'done', canNudge: false, askEmail: false }; // "Još ne" keeps the question open
  if (take.nudge) return { step: 'reply', canNudge: false, askEmail: false };
  return { step: 'message', canNudge: offerValid(take.sentAt, now), askEmail: false };
}
