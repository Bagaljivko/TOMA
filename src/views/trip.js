// Putovanje — the trip's own details (name, destination, dates, latest arrival, agency). One sheet, opened from the
// Pregled header pencil or the "Dodaj podatke o putovanju" card. Saved through store.js with the same rules as imports/sync.
import { all, update } from '../store.js';
import { t } from '../i18n.js';
import { esc, sheet, toast } from '../ui.js';
import { validate } from '../schema.js';

const FIELDS = ['name', 'destination', 'date', 'returnDate', 'returnTime', 'returnPlace', 'arriveBy', 'earlyMin', 'agency', 'agencyPhone', 'agencyLicense', 'packing', 'notesParents'];
/** Packing list to start from when the trip has none yet (edited per trip). */
export const packingTemplate = (school) => t(school ? 'trv.pk.school' : 'trv.pk.default');
/** True when the trip still lacks what the screens and shared sheets need. */
export const tripIncomplete = (plan) => !plan?.date;

export function tripSheet() {
  const plan = all('plan')[0];
  if (!plan) return;
  const f = (k, label, type = 'text', extra = '') => `<label class="fld" data-fld="${k}"><span>${esc(label)}</span><input name="${k}" type="${type}" value="${esc(plan[k] ?? (k === 'arriveBy' ? '11:00' : k === 'earlyMin' ? '15' : ''))}" ${extra} autocomplete="off"><em class="fld-err" hidden></em></label>`;
  const school = all('group').some((g) => g.kind === 'school');
  const area = (k, label, val, rows = 4) => `<label class="fld" data-fld="${k}"><span>${esc(label)}</span><textarea name="${k}" rows="${rows}">${esc(val)}</textarea><em class="fld-err" hidden></em></label>`;
  const s = sheet({
    title: t('trip.title'), sub: t('trip.sub'), size: 'md', className: 'trip-sheet',
    body: `<form class="form" data-trip novalidate>
      ${f('name', t('trip.name') + ' *', 'text', `placeholder="${esc(t('trip.namePh'))}"`)}
      ${f('destination', t('trip.destination'), 'text', `placeholder="${esc(t('trip.destinationPh'))}"`)}
      <div class="row2">${f('date', t('trip.date') + ' *', 'date')}${f('returnDate', t('trip.returnDate'), 'date')}</div>
      <div class="row2">${f('returnTime', t('trip.returnTime'), 'time')}${f('returnPlace', t('trip.returnPlace'), 'text', `placeholder="${esc(t('trip.returnPlacePh'))}"`)}</div>
      <div class="row2">${f('arriveBy', t('trip.arriveBy'), 'time')}${f('earlyMin', t('trip.earlyMin'), 'number', 'min="0" max="120" inputmode="numeric"')}</div>
      <p class="hint">${esc(t('trip.arriveByHint'))}</p>
      <div class="row2">${f('agency', t('trip.agency'))}${f('agencyPhone', t('trip.agencyPhone'), 'tel')}</div>
      ${f('agencyLicense', t('trip.agencyLicense'), 'text', `placeholder="${esc(t('trip.agencyLicensePh'))}"`)}
      <p class="hint">${esc(t('trip.agencyHint'))}</p>
      <h3 class="form-sec">${esc(t('trip.forParents'))}</h3>
      ${area('packing', t('trip.packing'), plan.packing ?? packingTemplate(school), 5)}
      ${area('notesParents', t('trip.notesParents'), plan.notesParents || '', 4)}
      <p class="hint">${esc(t('trip.notesHint'))}</p>
    </form>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: () => save() }],
  });
  const form = s.body.querySelector('form');
  form.addEventListener('submit', (e) => { e.preventDefault(); if (save() !== false) s.close(); });
  function save() {
    const out = Object.fromEntries(FIELDS.map((k) => [k, form.elements[k].value.trim()]));
    out.earlyMin = out.earlyMin === '' ? 15 : Number(out.earlyMin);
    const errs = validate('plan', out);
    if (!out.date) errs.unshift({ field: 'date', code: 'required' }); // a trip without a departure date can't be planned
    form.querySelectorAll('.fld-err').forEach((x) => { x.hidden = true; x.closest('.fld').classList.remove('bad'); });
    if (errs.length) {
      errs.forEach((e) => { const fl = form.querySelector(`[data-fld="${e.field}"]`), m = fl?.querySelector('.fld-err'); if (m && m.hidden) { m.textContent = t('val.' + e.code); m.hidden = false; fl.classList.add('bad'); } });
      form.querySelector('.fld.bad input')?.focus();
      return false;
    }
    update(plan.id, out);
    toast(t('common.saved'));
    return true;
  }
}
