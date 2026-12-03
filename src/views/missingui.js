// N6 — "Šta još nedostaje": who lacks what, in the order to chase it, grouped by the contact to call. Computed on open, never stored.
import { live } from '../cancel.js';
import { markOut } from '../demomark.js';
import { all, get } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast } from '../ui.js';
import { missingData, MISSING_ORDER } from '../missing.js';

const whatText = (codes) => codes.map((c) => t(`mi.c.${c}`)).join(', ');
export function missingSummary(groupId) { return missingData(all('passenger', live()), { groupId }); }

export function missingSheet({ go } = {}) {
  const m = missingData(all('passenger', live())), plan = all('plan')[0] || {};
  const everyone = m.total > 10 ? MISSING_ORDER.filter((c) => m.counts[c] === m.total) : []; // lacking for all: said once, not on every row
  const own = (p) => p.codes.filter((c) => !everyone.includes(c));
  const listed = m.people.filter((p) => own(p).length);
  const chips = MISSING_ORDER.filter((c) => m.counts[c]).map((c) => `<span class="tag">${esc(t(`mi.c.${c}`))} · ${m.counts[c]}</span>`).join('');
  const row = (p) => `<li data-mi-row="${esc(p.id)}"><div><b>${esc(p.name)}</b> <small class="muted">${esc(get(p.groupId)?.name || '')}</small><br><small>${esc(whatText(own(p)))}</small></div>${p.contact ? `<a class="btn small ghost" href="tel:${esc(p.contact.replace(/[^\d+]/g, ''))}" aria-label="${esc(p.contact)}">${icon('phone')}</a>` : ''}</li>`;
  const PAGE = 30;
  const s = sheet({
    title: t('mi.title'), sub: m.total ? tn('mi.people', m.total) : t('mi.sub'), size: 'md', className: 'mi-sheet',
    body: m.total ? `<div class="chips wrap">${chips}</div>${everyone.length ? `<p class="mi-all" data-mi-all><b>${esc(t('mi.all', { what: whatText(everyone) }))}</b></p>` : ''}<ul class="mi-list">${listed.slice(0, PAGE).map(row).join('')}</ul>${listed.length > PAGE ? `<button type="button" class="btn small" data-mi-more>${esc(t('mi.more', { n: listed.length - PAGE }))}</button>` : ''}` : `<p class="hint" data-mi-none>${icon('check')} ${esc(t('mi.none'))}</p>`,
    actions: [{ label: t('common.close') }, ...(m.total ? [{ label: t('mi.copy'), kind: 'primary', onClick: async () => {
      const text = m.people.map((p) => t('mi.msg', { trip: plan.name || '', what: whatText(p.codes), name: p.name, agency: plan.agency || '' })).join('\n\n'); // everyone, not only the first rows
      try { await navigator.clipboard.writeText(markOut(text)); toast(t('mi.copied')); } catch { toast(t('rem.selectCopy')); }
      return false;
    } }] : [])],
  });
  s.body.querySelector('[data-mi-more]')?.addEventListener('click', (e) => { s.body.querySelector('.mi-list').insertAdjacentHTML('beforeend', listed.slice(PAGE).map(row).join('')); e.currentTarget.remove(); });
  return s;
}
