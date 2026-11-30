// Zaključavanje (plan 6.6): what Optimizuj must not change on a vehicle — its travelers, its stop order. A lock button
// on every vehicle card in Rute opens this sheet; the optimiser's side is in src/optimize.js and src/solver.js.
import { live } from '../cancel.js';
import { all, get, update } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet } from '../ui.js';
import { driverOf } from '../schema.js';

const vNo = (v) => `V${(v.order ?? 0) + 1}`;
/** '' | 'all' | 'pax' | 'order' */
export const lockOf = (v) => (v?.lockPax && v?.lockOrder ? 'all' : v?.lockPax ? 'pax' : v?.lockOrder ? 'order' : '');
/** The small neutral tag that says what is locked (zaključano / putnici / redosled). */
export const lockTag = (kind) => (kind ? `<span class="tag lk-tag" data-lock-tag="${kind}">${icon('lock')}${esc(t('lk.t.' + kind))}</span>` : '');
/** The lock button beside a vehicle card. */
export const lockBtn = (v) => `<button type="button" class="btn lk-btn ${lockOf(v) ? 'on' : ''}" data-lock="${v.id}" aria-pressed="${!!lockOf(v)}" aria-label="${esc(t('lk.btn', { v: v.name }))}" title="${esc(t('lk.title'))}">${icon(lockOf(v) ? 'lock' : 'unlock')}</button>`;

export function lockSheet(v) {
  if (!v) return;
  const n = all('passenger', live((p) => p.vehicleId === v.id)).length, drv = driverOf(v);
  const row = (k, on) => `<label class="set-row lk-row"><span class="set-t"><b>${esc(t('lk.' + k))}</b><small>${esc(t(`lk.${k}Sub`))}</small></span><span class="switch-row"><input type="checkbox" data-lk="${k}" ${on ? 'checked' : ''}><span class="switch"></span></span></label>`;
  const s = sheet({
    title: t('lk.title'), sub: [vNo(v), v.name, tn('pax.count', n)].join(' · '), size: 'md', className: 'lk-sheet',
    body: `<p class="muted lk-lead">${esc(t('lk.lead'))}</p>
      ${row('pax', v.lockPax)}${row('order', v.lockOrder)}
      <p class="note">${icon('user')}<span>${esc(drv ? t('lk.driver', { n: drv.name }) : t('lk.noDriver'))}</span></p>
      <p class="hint">${esc(t('lk.stays'))}</p>`,
    actions: [{ label: t('lk.unlockAll'), kind: 'ghost', onClick: () => { if (get(v.id)?.lockPax || get(v.id)?.lockOrder) update(v.id, { lockPax: false, lockOrder: false }); } }, { label: t('lk.done'), kind: 'primary' }],
  });
  s.body.addEventListener('change', (e) => { const k = e.target.dataset.lk; if (k) update(v.id, { [k === 'pax' ? 'lockPax' : 'lockOrder']: e.target.checked }); });
}
