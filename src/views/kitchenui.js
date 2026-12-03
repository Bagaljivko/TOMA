// Kuhinja (plan 5.4): what the hotel's kitchen needs for one hotel — guests per meal, vegetarians, allergies by name,
// per group — and 'Pošalji hotelu' (e-mail, Viber, WhatsApp, copy). Only counts and the names with an allergy leave the
// app: no phones, no parents, no other notes. Counts come from src/docs.js kitchen().
import { all, get } from '../store.js';
import { markOut } from '../demomark.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast, menu } from '../ui.js';
import { dateRange } from '../model.js';
import { kitchen } from '../docs.js';
import { shareLinks } from '../reminder.js';
import { go } from '../nav.js';

/** '3 veg. · 2 alerg.' — only what is not zero */
const diets = (v, a) => [v && t('kt.vegN', { n: v }), a && t('kt.algN', { n: a })].filter(Boolean).join(' · ');

/** The message for the hotel (plain text). */
export function kitchenText(hotelId) {
  const h = get(hotelId) || {}, plan = all('plan')[0] || {}, k = kitchen(hotelId);
  const L = [t('kt.msgTitle', { hotel: h.name || '' }), [plan.name, plan.date && dateRange(plan.date, plan.returnDate)].filter(Boolean).join(' · '), '',
    `${t('kt.guests')}: ${k.total}`, `${t('kt.veg')}: ${k.veg}`, `${t('kt.allergies')}: ${k.allergy}`];
  for (const [name, what] of k.allergic) L.push(`- ${name}${what ? `: ${what}` : ''}`);
  if (k.rows.length > 1) { L.push('', `${t('kt.byGroup')}:`); for (const [g, n, v, a] of k.rows) L.push(`- ${g}: ${n}${diets(v, a) ? ` (${diets(v, a)})` : ''}`); }
  const sign = [plan.agency, plan.agencyPhone].filter(Boolean).join(' · ');
  if (sign) L.push('', sign);
  return L.join('\n');
}

export function kitchenSheet(hotelId) {
  const h = get(hotelId);
  if (!h) return;
  const plan = all('plan')[0] || {}, k = kitchen(hotelId);
  const s = sheet({
    title: h.name, sub: [t('kt.title'), plan.date && dateRange(plan.date, plan.returnDate)].filter(Boolean).join(' · '), size: 'sm', className: 'kt-sheet',
    body: `<div class="cp-kpis"><span><small>${esc(t('kt.guests'))}</small><b>${k.total}</b></span><span><small>${esc(t('kt.veg'))}</small><b>${k.veg}</b></span><span><small>${esc(t('kt.allergies'))}</small><b>${k.allergy}</b></span></div>
      <h3 class="kt-h">${esc(t('kt.allergies'))}</h3>
      ${k.allergic.length ? `<ul class="kt-allergy">${k.allergic.map(([n, w]) => `<li><b>${esc(n)}</b>${w ? ` — ${esc(w)}` : ''}</li>`).join('')}</ul>` : `<p class="muted kt-allergy">${esc(t('kt.none'))}</p>`}
      <h3 class="kt-h">${esc(t('kt.byGroup'))}</h3>
      <ul class="kt-groups">${k.rows.map(([g, n, v, a]) => `<li><b>${esc(g)}</b><span>${esc([tn('dx.guests', n), diets(v, a)].filter(Boolean).join(' · '))}</span></li>`).join('') || `<li class="muted">${esc(t('kt.noGroups'))}</li>`}</ul>
      <p class="hint">${icon('lock')} ${esc(t('kt.privacy'))}</p>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('kt.send'), kind: 'primary', disabled: !k.total, onClick: () => { send(); return false; } }],
  });
  function send() {
    const text = markOut(kitchenText(hotelId)), links = shareLinks(text), r = s.body.closest('.sheet').querySelector('.sheet-f .btn.primary').getBoundingClientRect();
    menu([
      { label: t('kt.mail'), icon: 'file', onClick: () => go(`mailto:${encodeURIComponent(h.email || '')}?subject=${encodeURIComponent(t('kt.msgTitle', { hotel: h.name }))}&body=${encodeURIComponent(text)}`) }, /* out:ok — text marked where built / not message text */
      { label: 'Viber', icon: 'chat', onClick: () => go(links.viber) },
      { label: 'WhatsApp', icon: 'chat', onClick: () => go(links.whatsapp) },
      { label: t('kt.copy'), icon: 'text', onClick: async () => { try { await navigator.clipboard.writeText(text); toast(t('rem.copied')); } catch { toast(t('rem.selectCopy')); } } }, /* out:ok — text marked where built / not message text */
    ], { x: r.left, y: r.top - 190, title: t('kt.send') });
  }
}
