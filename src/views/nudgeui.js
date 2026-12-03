// MI.5 — the short chat nudge on the call card (design E + three steps + G1, picked by the user 2026-12-01). The e-mail stays the only orange action; after "Poslato? Da" the card says
// "✓ E-mail poslat · 10:12 — čeka odgovor" and shows YOUR OWN outgoing message as a dashed draft ("Kratka poruka · nije e-mail"), the channel switch (last used per contact on this device)
// and a dark pill "Otvori Viber ↗" (no hint line). After the tap: "otvoreno u Viberu · 10:14" (never "poslato") and "E-mail ✓ · Poruka ✓ · Odgovor?" with "Stigao je odgovor? Da / Još ne".
import { local } from '../store.js';
import { markOut } from '../demomark.js';
import { all } from '../store.js';
import { live } from '../cancel.js';
import { t, getLang } from '../i18n.js';
import { esc, icon, toast } from '../ui.js';
import { getTake, markNudge, markReply, markAskEmail } from '../takes.js';
import { whoState } from './whoui.js';
import { platform, go } from '../nav.js';
import { nudgeText, askEmailText, nudgeHandoff, handoffMode, nudgeState, quietHint, NUDGE_CHANNELS } from '../nudge.js';

const LABEL = { viber: 'Viber', whatsapp: 'WhatsApp', sms: 'SMS' };
const clock = (ms) => new Date(ms).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' });
const contactOf = (x) => { const w = whoState(x); return w.kind === 'matched' || w.kind === 'chosen' ? w.contact : null; };
const chans = () => { const v = local.get('nudge-ch', {}); return v && typeof v === 'object' ? v : {}; };
export const channelFor = (contact) => (NUDGE_CHANNELS.includes(chans()[contact?.id || '']) ? chans()[contact.id] : 'viber'); // the last channel used for this person, device-only; default Viber
const remember = (contact, ch) => { if (contact?.id) local.set('nudge-ch', { ...chans(), [contact.id]: ch }); };
const names = () => [...all('passenger', live(() => true)).map((p) => `${p.firstName || ''} ${p.lastName || ''}`.trim()), ...all('contact', live(() => true)).map((c) => c.name || '')].filter(Boolean);
const words = (x) => ({ signer: local.get('user', null)?.name || '', agency: all('plan')[0]?.agency || '', lang: getLang() === 'en' ? 'en' : 'sr', hook: x?.hook || null, names: names() }); // FU.2: the call's topic / the one thing to confirm, guarded again in nudgeText
export const nudgeBody = (x) => nudgeText(words(x));

/** The status + draft + switch + pill block for a card whose e-mail was marked as sent. '' when there is nothing to show. */
export function nudgeHtml(x, now = Date.now()) {
  if (x?.letter && !x.sent && x.askedEmailAt) return `<div class="rt-nudge" data-nudge="${esc(x.id)}"><p class="rt-steps">${esc(t('mi5.askedAt', { t: clock(x.askedEmailAt) }))}</p></div>`;
  if (!x?.sent || !x.letter) return '';
  const contact = contactOf(x), st = nudgeState(x, contact, now), ch = channelFor(contact), id = esc(x.id);
  const steps = (m, r) => `<p class="rt-steps" data-steps>${esc(t('mi5.s.email'))} ✓ · ${esc(t('mi5.s.msg'))}${m ? ' ✓' : ''} · ${esc(t('mi5.s.reply'))}${r === 'yes' ? ' ✓' : r === 'no' ? ' –' : '?'}</p>`;
  if (st.step === 'done') return `<div class="rt-nudge" data-nudge="${id}">${steps(!!x.nudge, x.replied === true ? 'yes' : 'no')}</div>`;
  if (st.step === 'reply') {
    return `<div class="rt-nudge" data-nudge="${id}">${steps(true)}<div class="rt-out solid"><small>${esc(t('mi5.opened.' + x.nudge.ch, { t: clock(x.nudge.at) }))}</small></div>
      <p class="rt-ask">${esc(t('mi5.replyQ'))}<button type="button" data-rt="replyYes" data-take="${id}">${esc(t('rt.yes'))}</button><button type="button" data-rt="replyNo" data-take="${id}">${esc(t('rt.notYet'))}</button></p></div>`;
  }
  const head = `<p class="rt-steps" data-steps>${esc(x.sentAt ? t(st.canNudge ? 'mi5.sentAt' : 'mi5.sentPlain', { t: clock(x.sentAt) }) : t('mi5.sentNoTime'))}</p>`; // "čeka odgovor" only while a message can still follow; an older take has no time
  if (!st.canNudge) return `<div class="rt-nudge" data-nudge="${id}">${head}</div>`;
  const sw = NUDGE_CHANNELS.map((c) => `<button type="button" role="radio" tabindex="${c === ch ? 0 : -1}" aria-checked="${c === ch}" aria-label="${esc(LABEL[c])}" title="${esc(LABEL[c])}" class="rt-ch${c === ch ? ' on' : ''}" data-rt="nudgeCh" data-ch="${c}" data-take="${id}">${icon(c)}</button>`).join('');
  return `<div class="rt-nudge" data-nudge="${id}">${head}<div class="rt-out"><small>${esc(t('mi5.draft'))}</small><p>${esc(nudgeBody(x))}</p></div>
    <div class="rt-nudge-row"><div class="rt-chs" role="radiogroup" aria-label="${esc(t('mi5.via'))}">${sw}</div><button type="button" class="rt-open" data-rt="nudgeOpen" data-take="${id}">${esc(t('mi5.open', { ch: LABEL[ch] }))}</button></div>
    ${quietHint(now) ? `<p class="rt-late">${esc(t('mi5.late'))}</p>` : ''}</div>`;
}

/** The "Pitaj za e-mail" state: a phone but no address (before the e-mail goes). → { label } or null. */
export function askEmailState(x, now = Date.now()) { const c = contactOf(x); return c && !x.sent && nudgeState(x, c, now).askEmail ? { contact: c } : null; }

/** → true when the chat app was opened / the text shared or copied (a cancelled share or a failed copy is NOT "opened"). */
async function handoff(x, contact, text, ch) {
  const os = platform(); text = markOut(text);
  if (handoffMode(os) === 'share') { // a desktop: the share sheet, else copy
    try { if (navigator.share) { await navigator.share({ text }); return true; } } catch (e) { if (e?.name === 'AbortError') return false; } /* out:ok — text marked where built / not message text */
    try { await navigator.clipboard.writeText(text); toast(t('mi5.copied')); return true; } catch { toast(t('rem.selectCopy')); return false; } /* out:ok — text marked where built / not message text */
  }
  const h = nudgeHandoff(ch, text, contact?.phone || '', os); /* out:ok — text is marked by markOut() at the top of handoff() */
  if (h.copy) { try { await navigator.clipboard.writeText(text); toast(t('mi5.copied'), { ms: 5000 }); } catch { /* the chat still opens */ } } /* out:ok — text marked where built / not message text */
  go(h.url); return true;
}
/** Click handler for data-rt="nudgeCh | nudgeOpen | replyYes | replyNo | askEmail". → true when handled (the screen redraws). */
export async function nudgeClick(k, b) {
  const id = b.dataset.take, x = getTake(id); if (!x) return false;
  const contact = contactOf(x);
  if (k === 'nudgeCh') { remember(contact, b.dataset.ch); return true; }
  if (k === 'nudgeOpen') { const ch = channelFor(contact); if (await handoff(x, contact, nudgeBody(x), ch)) { remember(contact, ch); markNudge(id, ch); } return true; }
  if (k === 'askEmail') { const ch = channelFor(contact); if (await handoff(x, contact, askEmailText(words(x)), ch)) markAskEmail(id); return true; }
  if (k === 'replyYes') { markReply(id, true); return true; }
  if (k === 'replyNo') { markReply(id, false); return true; }
  return false;
}

/** Arrow keys inside the channel switch (a radio group): move the choice and the focus. Call from a keydown listener. */
export function nudgeKey(e) {
  const b = e.target.closest?.('.rt-ch'); if (!b || !/^Arrow(Left|Right|Up|Down)$/.test(e.key)) return false;
  const list = [...b.parentElement.querySelectorAll('.rt-ch')], i = list.indexOf(b), n = list[(i + (/Left|Up/.test(e.key) ? -1 : 1) + list.length) % list.length];
  e.preventDefault(); n.click(); setTimeout(() => document.querySelector(`.rt-ch[data-ch="${n.dataset.ch}"]`)?.focus(), 60); return true;
}
