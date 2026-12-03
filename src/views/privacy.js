// Podešavanja › Podaci i privatnost (plan N2): where the data lives, who sees what in the shared links, a consent text for
// parents to copy, and deleting one traveler everywhere. The delete leaves only an empty marker (id + type), which sync
// carries to Drive and every team device so an old copy can't bring the traveler back.
import { STAYS_ATTRIBUTION } from '../stays.js';
import { markOut } from '../demomark.js';
import { all, allTrips, get, update, updateMany, removeMany, local, tripOf } from '../store.js';
import { paymentIdsOf } from '../payments.js';
import { mentionsOf, namesPerson } from '../notes.js';
import { dropWhere, sweepTranscripts } from '../transcripts.js';
import { textAll, textDel } from '../store.js';
import { eraseTakesOf, eraseTakeContacts } from '../takes.js';
import { t, tn } from '../i18n.js';
import { esc, icon, toast, confirmSheet, fmtDate } from '../ui.js';
import { guideLinkSheet } from './guideui.js';
const dropSnapshots = () => import('../restorepoints.js').then((m) => m.clearAllSnapshots()).catch(() => {}); // the restore points hold a copy of what is being erased: they go too (N9l)

let q = '';
const full = (p) => `${p.firstName || ''} ${p.lastName || ''}`.trim();
const norm = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj');

export function consentText() {
  const plan = all('plan')[0] || {};
  return t('pv.consent', { agency: plan.agency || t('pv.agencyX'), trip: plan.name || t('pv.tripX'), date: plan.date ? ` (${fmtDate(plan.date + 'T12:00', { day: 'numeric', month: 'long', year: 'numeric' })})` : '' });
}

const card = (title, body) => `<section class="pv-card"><h2>${esc(title)}</h2>${body}</section>`;
const ul = (keys) => `<ul>${keys.map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul>`;

export function privacyBody() {
  return `<div class="pv" data-privacy>
    ${card(t('pv.where'), ul(['pv.where.device', 'pv.where.dict', 'pv.where.drive', 'pv.where.gemini', 'pv.where.osm', 'pv.where.commons', 'pv.where.guide', 'pv.where.pay', 'pv.where.notes']))}
    <p class="hint pv-attr" data-stays-attr>${esc(STAYS_ATTRIBUTION)}</p>
    ${card(t('pv.links'), ul(['pv.links.driver', 'pv.links.parents', 'pv.links.guide', 'pv.links.expire']))}
    ${card(t('pv.consentT'), `<p class="muted">${esc(t('pv.consentHint'))}</p><pre class="pv-consent">${esc(consentText())}</pre><button type="button" class="btn" data-act="copyConsent">${icon('file')}<span>${esc(t('pv.copy'))}</span></button>`)}
    ${card(t('pv.hcat'), `<p class="muted">${esc(t('pv.hcatHint'))}</p><p data-hcat-n>${esc(t('pv.hcatN', { n: all('hotelcat').length }))}</p><div class="row-btns"><button type="button" class="btn" data-act="eraseHcatPeople" ${all('hotelcat').some((c) => c.contact || c.phone || c.email || c.notes) ? '' : 'disabled'}>${icon('user')}<span>${esc(t('pv.hcatPeople'))}</span></button><button type="button" class="btn danger" data-act="eraseHcat" ${all('hotelcat').length ? '' : 'disabled'}>${icon('trash')}<span>${esc(t('pv.hcatAll'))}</span></button></div>`)}
    ${card(t('pv.contacts'), `<p class="muted">${esc(t('pv.contactsHint'))}</p><p data-contacts-n>${esc(allTrips('contact').length ? t('pv.contactsN', { n: allTrips('contact').length }) : t('pv.contactsNone'))}</p><button type="button" class="btn danger" data-act="eraseContacts" ${all('contact').length ? '' : 'disabled'}>${icon('trash')}<span>${esc(t('pv.contactsAll'))}</span></button>`)}
    ${card(t('pv.texts'), `<p class="muted">${esc(t('pv.textsHint'))}</p><button type="button" class="btn danger" data-act="eraseTexts">${icon('trash')}<span>${esc(t('pv.textsAll'))}</span></button>`)}
    ${card(t('pv.erase'), `<p class="muted">${esc(t('pv.eraseHint'))}</p><label class="fld"><span>${esc(t('pv.find'))}</span><input data-erase-q type="search" autocomplete="off" placeholder="${esc(t('pv.findPh'))}" value="${esc(q)}"></label><div class="pv-hits" data-erase-hits>${hits()}</div>`)}
  </div>`;
}

function hits() {
  const n = norm(q.trim());
  if (n.length < 2) return '';
  const list = all('passenger', (p) => norm(full(p)).includes(n)).slice(0, 8);
  return list.length ? list.map((p) => `<div class="pv-hit"><span><b>${esc(full(p))}</b><small class="muted">${esc(get(p.groupId)?.name || '')}</small></span><button type="button" class="btn small pv-del" data-erase="${p.id}">${icon('trash')}<span>${esc(t('pv.eraseBtn'))}</span></button></div>`).join('') : `<p class="muted">${esc(t('pv.noHit'))}</p>`;
}

/** Wire the page (call after it is in the DOM). */
export function privacyWire(root, rerender) {
  const box = root.querySelector('[data-privacy]');
  if (!box) return;
  box.addEventListener('input', (e) => { if (e.target.matches('[data-erase-q]')) { q = e.target.value; box.querySelector('[data-erase-hits]').innerHTML = hits(); } });
  box.addEventListener('click', async (e) => {
    if (e.target.closest('[data-act=copyConsent]')) {
      try { await navigator.clipboard.writeText(markOut(consentText())); toast(t('pv.copied')); } catch { toast(t('rem.selectCopy')); }
      return;
    }
    if (e.target.closest('[data-act=eraseTexts]')) {
      if (!(await confirmSheet({ title: t('pv.texts'), text: t('pv.textsConfirm'), ok: t('pv.textsAll'), danger: true }))) return;
      for (const x of await textAll()) await textDel(x.id);
      toast(t('pv.textsGone')); return;
    }
    if (e.target.closest('[data-act=eraseHcatPeople]')) { // the contact person, phone, e-mail and notes of every catalogue hotel — the hotels themselves stay
      const hs = all('hotelcat').filter((c) => c.contact || c.phone || c.email || c.notes); if (!hs.length) return;
      if (!(await confirmSheet({ title: t('pv.hcatPeople'), text: t('pv.hcatPeopleConfirm'), ok: t('pv.hcatPeople'), danger: true }))) return;
      updateMany(hs.map((c) => [c.id, { contact: '', phone: '', email: '', notes: '' }])); const snaps = dropSnapshots(); toast(t('pv.hcatGone')); rerender(); await snaps; return;
    }
    if (e.target.closest('[data-act=eraseHcat]')) {
      const ids = all('hotelcat').map((c) => c.id); if (!ids.length || !(await confirmSheet({ title: t('pv.hcat'), text: t('pv.hcatConfirm'), ok: t('pv.hcatAll'), danger: true }))) return;
      const shut = new Set(allTrips('plan', (p) => p.archived).map((p) => p.id)); // an archived trip is read-only: its hotels keep a dangling link, which reads simply ignore
      updateMany(allTrips('hotel', (h) => h.catalogId && !shut.has(tripOf(h.id))).map((h) => [h.id, { catalogId: '' }])); removeMany(ids, { force: true, erased: true }); const snaps = dropSnapshots(); toast(t('pv.hcatGone')); rerender(); await snaps; return;
    }
    if (e.target.closest('[data-act=eraseContacts]')) {
      const ids = allTrips('contact').map((c) => c.id); // every trip, archived ones too
      if (!ids.length || !(await confirmSheet({ title: t('pv.contacts'), text: t('pv.contactsConfirm'), ok: t('pv.contactsAll'), danger: true }))) return;
      const gone = new Set(ids), mine = (x) => gone.has(x.contactId);
      const linkedNotes = new Set(allTrips('note', mine).map((n) => n.id)); dropWhere((x) => linkedNotes.has(x.id)); // the kept full text of those calls names the person: it goes too
      updateMany([...allTrips('note', mine), ...allTrips('task', mine)].map((n) => [n.id, { contactId: '', who: '' }])); // the notes and tasks stay; the link to the person and the name spoken for them go
      eraseTakeContacts(); removeMany(ids, { force: true, erased: true }); const snaps = dropSnapshots(); toast(t('pv.contactsGone')); rerender(); await snaps; return;
    }
    const b = e.target.closest('[data-erase]');
    if (!b) return;
    const p = get(b.dataset.erase);
    if (!p) return;
    const plan = all('plan')[0] || {};
    if (plan.archived) { toast(t('tr.eraseArchived'), { kind: 'bad' }); return; } // the archive is read-only: say so instead of claiming an erase that did not happen
    const until = plan.returnDate || plan.date;
    const said = mentionsOf(p); // notes / tasks that name this traveler in free text go with them (plan MI)
    const ok = await confirmSheet({ title: t('pv.confirmT', { name: full(p) }), text: t('pv.confirm', { until: until ? fmtDate(new Date(new Date(until + 'T12:00').getTime() + 3 * 864e5), { day: 'numeric', month: 'long' }) : '—' }) + ' ' + t('pv.erase.reach') + (said.length ? ' ' + tn('pv.confirmNotes', said.length) + ' ' + said.slice(0, 4).map((id) => '„' + String(get(id)?.text || get(id)?.title || '').slice(0, 50) + '“').join(' · ') : ''), ok: t('pv.eraseBtn'), danger: true });
    if (!ok) return;
    for (const o of all('passenger', (x) => (x.wantsWith || []).includes(p.id))) update(o.id, { wantsWith: o.wantsWith.filter((id) => id !== p.id) });
    const grp = get(p.groupId);
    removeMany([p.id, ...paymentIdsOf([p.id]), ...said], { erased: true });
    dropWhere((x) => namesPerson(x.t || '', p)).then(() => sweepTranscripts()).catch(() => {}); // kept call texts that name the traveler (or belong to the notes just removed)
    const snaps = dropSnapshots(); // restore points hold the whole plan, the traveler included (N9l): cleared alongside, awaited at the end
    eraseTakesOf(p); // takes waiting on this phone (raw words, summary, letter) that name the traveler go too (MI.11)
    for (const k of local.keys('view-')) local.del(k); // pages this planner opened from a link on this device keep the whole list (names, health notes) — gone too; they come back when the link is opened again
    local.del('copy-backup'); // the 'before I opened a planner copy' backup holds the whole plan — health data and payments included — so it goes with the traveler
    q = '';
    toast(t('pv.erased', { name: full(p) }), grp?.guideLink ? { action: t('pv.erase.guide'), ms: 12000, onAction: () => guideLinkSheet(get(grp.id)) } : undefined); // the guide's list is a live link: offer to refresh or revoke it
    rerender();
    await snaps;
  });
}
