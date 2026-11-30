// MI.10 — 'who was it with': the short pick list and the 'Novi kontakt' sheet. A contact has four fields and nothing else (src/contacts.js); no list screen,
// no search, no history — a contact shows up only here, when a letter is about to be written, and is erased here or on the privacy page.
import { all, get, create, update, removeMany, restore } from '../store.js';
import { t } from '../i18n.js';
import { esc, icon, sheet, toast } from '../ui.js';
import { matchContacts, pickList } from '../contacts.js';
import { validEmail } from '../followup.js';

const first = (name) => String(name || '').trim().split(/\s+/)[0] || '';
/** What the row shows: { kind: 'chosen' | 'matched' | 'several' | 'none' | 'bare', contact?, list?, name? } — computed, never stored. */
export function whoState(x) {
  if (x.contactId && get(x.contactId)) return { kind: 'chosen', contact: get(x.contactId) };
  if (x.noContact || !x.spoken?.name) return { kind: 'bare' };
  const m = matchContacts(x.spoken, all('contact'));
  if (m.kind === 'matched') return { kind: 'matched', contact: m.list[0] };
  if (m.kind === 'several') return { kind: 'several', list: m.list, name: first(x.spoken.name) };
  return { kind: 'none', name: x.spoken.name };
}
/** The people to choose from when the planner says 'Nije on?' or 'Izaberi': contacts that fit the spoken first name (newest first, at most four). */
export function candidates(x) {
  const m = matchContacts({ name: first(x.spoken?.name || '') }, all('contact'));
  return m.list.length ? m.list : pickList(all('contact'));
}

/** 'S kim ste razgovarali?' — radio list of the matching names + 'Neko drugi — novi kontakt'. onChoose(contact) opens the mail; onNew() opens the new-contact sheet. */
export function pickSheet({ list, preselect, onChoose, onNew }) {
  let sel = preselect || list[0]?.id;
  const draw = () => list.map((c) => `<div class="rc-pick-row"><label class="rc-pick-l"><input type="radio" name="rcw" value="${esc(c.id)}" ${c.id === sel ? 'checked' : ''}><span class="rc-pick-t"><b>${esc(c.name)}</b><small>${esc([c.org, c.email].filter(Boolean).join(' · '))}</small></span></label><button type="button" class="icon-btn" data-del="${esc(c.id)}" aria-label="${esc(t('rc.contact.delete'))}" title="${esc(t('rc.contact.delete'))}">${icon('trash')}</button></div>`).join('');
  const s = sheet({ title: t('rc.pick.title'), size: 'sm', className: 'rc-pick', body: `<div data-list>${draw()}</div><button type="button" class="btn wide" data-other>${icon('plus')}<span>${esc(t('rc.pick.other'))}</span></button>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('rc.pick.go'), kind: 'primary', onClick: () => { const c = get(sel); if (!c) return false; onChoose(c); } }] });
  s.body.addEventListener('change', (e) => { if (e.target.name === 'rcw') sel = e.target.value; });
  s.body.addEventListener('click', (e) => {
    if (e.target.closest('[data-other]')) { s.close(); onNew(); return; }
    const d = e.target.closest('[data-del]');
    if (d) { const gone = removeMany([d.dataset.del]); const i = list.findIndex((c) => c.id === d.dataset.del); if (i >= 0) list.splice(i, 1); if (sel === d.dataset.del) sel = list[0]?.id; s.body.querySelector('[data-list]').innerHTML = draw(); toast(t('rc.contact.deleted'), { ms: 8000, action: t('common.undo'), onAction: () => restore(gone) }); }
  });
  return s;
}

/** 'Novi kontakt' (or an existing one when its e-mail is missing): prefilled from what was said; only the e-mail has to be typed. onSave(contact) opens the mail. */
export function contactSheet({ spoken = {}, contact = null, onSave }) {
  const s = sheet({ title: t(contact ? 'rc.contact.edit' : 'rc.contact.title'), size: 'sm', className: 'rc-contact',
    body: `<label class="fld"><span>${esc(t('rc.c.name'))}</span><input data-name type="text" maxlength="80" autocomplete="off" value="${esc(contact?.name ?? spoken.name ?? '')}"></label>
      <label class="fld"><span>${esc(t('rc.c.org'))}</span><input data-org type="text" maxlength="80" autocomplete="off" value="${esc(contact?.org ?? spoken.org ?? '')}"></label>
      <label class="fld"><span>${esc(t('rc.c.email'))}</span><input data-email type="email" inputmode="email" maxlength="120" autocomplete="off" value="${esc(contact?.email ?? '')}"></label>
      <label class="fld"><span>${esc(t('rc.c.phone'))}</span><input data-phone type="tel" inputmode="tel" maxlength="30" autocomplete="off" value="${esc(contact?.phone ?? '')}"></label>
      <p class="hint">${esc(t('rc.c.privacy'))}</p>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('rc.c.save'), kind: 'primary', onClick: () => {
      const v = (k) => s.body.querySelector(`[data-${k}]`).value.trim(), name = v('name'), email = v('email');
      if (!name) { s.body.querySelector('[data-name]').classList.add('bad'); toast(t('rc.c.needName')); return false; }
      if (email && !validEmail(email)) { s.body.querySelector('[data-email]').classList.add('bad'); toast(t('rc.c.badEmail')); return false; }
      const f = { name, org: v('org') || undefined, email: email || undefined, phone: v('phone') || undefined };
      onSave(contact ? update(contact.id, { ...f, org: f.org ?? '', email: f.email ?? '', phone: f.phone ?? '' }) : create('contact', f));
    } }] });
  return s;
}
