// OP1.2 — the two questions after a call, asked ON THE CARD instead of in popups (user, Option 1):
//   "Koja Ana?"        several contacts fit the spoken name → rows; a tap picks one and the e-mail opens ("Neko drugi" goes to the next question)
//   "Kome ide e-mail?" no contact, or one without an address → ONE field for the address (name / school / phone behind "Izmeni"), "Otvori bez adrese", one privacy line.
// Nothing is saved before the rep taps; the address stays on this phone (and in the plan like any contact) and goes nowhere but the rep's own mail app.
import { all, get, create, update } from '../store.js';
import { markOut, markLetter } from '../demomark.js';
import { t } from '../i18n.js';
import { esc, toast } from '../ui.js';
import { getTake, setContact, takeMail, markOpened } from '../takes.js';
import { openMail } from './recui.js';
import { whoState, candidates } from './whoui.js';
import { validEmail } from '../followup.js';

let ask = null; // { id, kind: 'who' | 'email' }
export const asking = () => ask;
export const openAsk = (id, kind) => { ask = { id, kind }; };
export const closeAsk = () => { ask = null; };

const contactOf = (x) => { const w = whoState(x); return w.kind === 'matched' || w.kind === 'chosen' ? w.contact : null; };
/** The inline question for this card, or ''. */
export function askHtml(x) {
  if (!ask || ask.id !== x.id || x.sent || x.state !== 'ready') return ''; // an e-mail already marked sent needs no question
  const id = esc(x.id);
  if (ask.kind === 'who') {
    const list = candidates(x).slice(0, 5), w = whoState(x), who = w.name || String(x.spoken?.name || '').split(/\s+/)[0] || '';
    return `<div class="rt-askbox" data-askbox="${id}"><h4>${esc(t('rt.askWho', { n: who }))}</h4><ul class="rt-askrows">${list.map((c) => `<li><button type="button" data-rt="askPick" data-take="${id}" data-c="${esc(c.id)}"><b>${esc(c.name)}</b>${c.org ? `<small>${esc(c.org)}</small>` : ''}</button></li>`).join('')}<li><button type="button" class="other" data-rt="askOther" data-take="${id}">${esc(t('rt.askOther'))}</button></li></ul></div>`;
  }
  const c = contactOf(x), spoken = x.spoken || {};
  return `<div class="rt-askbox" data-askbox="${id}"><h4>${esc(t('rt.askMail'))}</h4>
    <input data-ask-email type="text" inputmode="email" maxlength="120" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(t('rt.askMailPh'))}" aria-label="${esc(t('rt.askMail'))}" value="${esc(c?.email || '')}">
    <details class="rt-askedit"><summary>${esc(t('rt.askEdit'))}</summary>
      <label class="fld"><span>${esc(t('rc.c.name'))}</span><input data-ask-name type="text" maxlength="80" autocomplete="off" value="${esc(c?.name ?? spoken.name ?? '')}"></label>
      <label class="fld"><span>${esc(t('rc.c.org'))}</span><input data-ask-org type="text" maxlength="80" autocomplete="off" value="${esc(c?.org ?? spoken.org ?? '')}"></label>
      <label class="fld"><span>${esc(t('rc.c.phone'))}</span><input data-ask-phone type="text" inputmode="tel" maxlength="30" autocomplete="off" value="${esc(c?.phone ?? '')}"></label></details>
    <div class="rt-askgo"><button type="button" class="rt-act rt-mail" data-rt="askSend" data-take="${id}"><span>${esc(t('rc.mail'))}</span></button><button type="button" class="rt-asklink" data-rt="askNoAddr" data-take="${id}">${esc(t('rt.askNone'))}</button></div>
    <p class="rt-askpriv">${esc(t('rt.askPriv'))} <a href="#/podesavanja/podaci-i-privatnost">${esc(t('rt.askPrivMore'))}</a></p></div>`;
}

/** data-rt = askPick | askOther | askSend | askNoAddr. open(kind, id) is the app's own take action (takeAct). → true when handled (the screen redraws). */
export function askClick(k, b, root, open, takeAct) {
  const id = b.dataset.take, x = getTake(id); if (!x) return false;
  const opts = { update, getNote: (i) => get(i) };
  if (k === 'askPick') { const c = get(b.dataset.c); if (!c) return false; setContact(id, c, opts); if (c.email) { closeAsk(); open(); } else openAsk(id, 'email'); return true; }
  if (k === 'askOther') { openAsk(id, 'email'); return true; }
  if (k === 'askNoAddr') { // the e-mail opens WITHOUT an address; a contact the rep already chose / matched stays on the call
    const c = contactOf(x); closeAsk();
    if (c) { const m = takeMail(markLetter(x), ''); if (m.tooLong) { navigator.clipboard?.writeText(markOut(`${x.letter.subject}\n\n${x.letter.body}`)).then(() => toast(t('rc.long'), { ms: 7000 })).catch(() => {}); } else { markOpened(id); openMail(m.url); } }
    else { setContact(id, null, { ...opts, none: true }); open(); }
    return true; }
  if (k === 'askSend') {
    const box = root.querySelector(`[data-askbox="${CSS.escape(id)}"]`), v = (n) => box?.querySelector(`[data-ask-${n}]`)?.value.trim() || '';
    const email = v('email'), name = v('name') || x.spoken?.name || '';
    if (!email || !validEmail(email)) { box?.querySelector('[data-ask-email]')?.classList.add('bad'); toast(t(email ? 'rc.c.badEmail' : 'rt.askNeed')); return false; }
    if (!name) { box.querySelector('.rt-askedit').open = true; box.querySelector('[data-ask-name]')?.classList.add('bad'); toast(t('rc.c.needName')); return false; }
    const have = contactOf(x), f = { name, org: v('org') || undefined, email, phone: v('phone') || undefined };
    const c = have ? update(have.id, { ...f, org: f.org ?? '', phone: f.phone ?? '' }) : create('contact', f);
    setContact(id, c, opts); closeAsk(); open(); return true;
  }
  return false;
}
