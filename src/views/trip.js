// Putovanje — the trip's own details (name, destination, dates, latest arrival, agency). One sheet, opened from the
// Pregled header pencil or the "Dodaj podatke o putovanju" card. Saved through store.js with the same rules as imports/sync.
import { all, get, update, updateMany, removeMany, restore } from '../store.js';
import { packingToSave } from '../packing.js';
import { t, tn } from '../i18n.js';
import { esc, sheet, toast, fmtClock } from '../ui.js';
import { field } from '../fields.js';
import { returnInfo, shiftTrips } from '../days.js';
import { validate } from '../schema.js';
import { SWATCHES, swatch, validLogo, initials, makeLogo } from '../brand.js';

const FIELDS = ['name', 'destination', 'date', 'returnDate', 'returnTime', 'returnPlace', 'startFrom', 'arriveBy', 'earlyMin', 'agency', 'agencyPhone', 'agencyLicense', 'packing', 'notesParents'];
/** Packing list to start from when the trip has none yet (edited per trip). */
export const packingTemplate = (school) => t(school ? 'trv.pk.school' : 'trv.pk.default');
/** True when the trip still lacks what the screens and shared sheets need. */
export const tripIncomplete = (plan) => !plan?.date;

export function tripSheet() {
  const plan = all('plan')[0];
  if (!plan) return;
  const f = (k, label, type = 'text', extra = '') => `<label class="fld" data-fld="${k}"><span>${esc(label)}</span><input data-f="${k}" type="${type}" value="${esc(plan[k] ?? (k === 'arriveBy' ? '11:00' : k === 'startFrom' ? '05:00' : k === 'earlyMin' ? '15' : ''))}" ${extra} autocomplete="off"><em class="fld-err" hidden></em></label>`;
  const school = all('group').some((g) => g.kind === 'school');
  const home = returnInfo(); // plan 6.4: a return made in Rute is the one source of the return time and place
  const area = (k, label, val, rows = 4) => `<label class="fld" data-fld="${k}"><span>${esc(label)}</span><textarea data-f="${k}" rows="${rows}">${esc(val)}</textarea><em class="fld-err" hidden></em></label>`;
  const s = sheet({
    title: t('trip.title'), sub: t('trip.sub'), size: 'md', className: 'trip-sheet',
    body: `<form class="form" data-trip novalidate>
      ${f('name', t('trip.name') + ' *', 'text', `placeholder="${esc(t('trip.namePh'))}"`)}
      ${f('destination', t('trip.destination'), 'text', `placeholder="${esc(t('trip.destinationPh'))}"`)}
      <div class="row2">${f('date', t('trip.date') + ' *', 'date')}${f('returnDate', t('trip.returnDate'), 'date')}</div>
      ${home.made ? `<p class="hint" data-return-from>${esc(t('trip.returnFrom', { t: `${fmtClock(home.end)} · ${home.lastPlace?.city || home.lastPlace?.name || ''}` }))}</p><div hidden>` : ''}<div class="row2">${f('returnTime', t('trip.returnTime'), 'time')}${f('returnPlace', t('trip.returnPlace'), 'text', `placeholder="${esc(t('trip.returnPlacePh'))}"`)}</div>${home.made ? '</div>' : ''}
      <div class="row2">${f('startFrom', t('trip.startFrom'), 'time')}${f('arriveBy', t('trip.arriveBy'), 'time')}</div>
      <p class="hint">${esc(t('trip.arriveByHint'))}</p>
      <div class="row2">${f('earlyMin', t('trip.earlyMin'), 'number', 'min="0" max="120" inputmode="numeric"')}<span></span></div>
      <div class="row2">${f('agency', t('trip.agency'))}${f('agencyPhone', t('trip.agencyPhone'), 'tel')}</div>
      ${f('agencyLicense', t('trip.agencyLicense'), 'text', `placeholder="${esc(t('trip.agencyLicensePh'))}"`)}
      <p class="hint">${esc(t('trip.agencyHint'))}</p>
      <h3 class="form-sec">${esc(t('trip.brand'))}</h3>
      <div class="br-strip" data-brand-prev></div>
      <div class="br-logo"><button type="button" class="btn" data-act="logoPick">${esc(t('trip.logoPick'))}</button><button type="button" class="btn ghost" data-act="logoDel">${esc(t('trip.logoDel'))}</button><input type="file" accept="image/png,image/jpeg,image/webp" hidden data-logo-file></div>
      <div class="br-sw" role="radiogroup" aria-label="${esc(t('trip.color'))}" data-swatches>${SWATCHES.map((w) => `<button type="button" role="radio" class="br-dot" data-sw="${w.id}" aria-label="${esc(t('trip.color.' + w.id))}" title="${esc(t('trip.color.' + w.id))}" style="--sw-l:${w.l};--sw-d:${w.d}"></button>`).join('')}<button type="button" class="btn ghost small" data-sw="">${esc(t('trip.colorNone'))}</button></div>
      <label class="set-row lk-row"><span class="set-t"><b>${esc(t('trip.brandDriver'))}</b><small>${esc(t('trip.brandDriverSub'))}</small></span><span class="switch-row"><input type="checkbox" data-f="brandDriver" ${plan.brandDriver === '1' ? 'checked' : ''}><span class="switch"></span></span></label>
      <p class="hint">${esc(t('trip.brandHint'))}</p>
      <h3 class="form-sec">${esc(t('trip.forParents'))}</h3>
      ${area('packing', t('trip.packing'), plan.packing ?? packingTemplate(school), 5)}
      ${area('notesParents', t('trip.notesParents'), plan.notesParents || '', 4)}
      <p class="hint">${esc(t('trip.notesHint'))}</p>
    </form>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: () => save() }],
  });
  const form = s.body.querySelector('form');
  // branding (N8): the logo is made on this device (small picture), the colour is one of a fixed set — kept here until Save
  let logo = validLogo(plan.agencyLogo) ? plan.agencyLogo : '', color = swatch(plan.agencyColor) ? plan.agencyColor : ''; // a value from an older / newer version or a bad record must never block Save
  const paintBrand = () => {
    const w = swatch(color), name = field(form, 'agency').value.trim(), ini = initials(name), sw = w ? `--sw-l:${w.l};--sw-d:${w.d}` : '';
    const tile = logo ? `<span class="vw-logo"><img src="${esc(logo)}" alt=""></span>` : ini && w ? `<span class="vw-logo mono br-tile" style="${sw}">${esc(ini)}</span>` : '<span class="vw-logo"><img src="icons/icon.svg" alt=""></span>';
    s.body.querySelector('[data-brand-prev]').innerHTML = `${tile}<span class="vw-who"><b>${esc(name || 'TOMA')}</b><small>${esc(t('trip.brandPrev'))}</small></span>${w ? `<span class="br-btn" style="${sw}">${esc(t('trip.brandBtn'))}</span>` : ''}`; // colours by CSS, so the preview follows light / dark
    s.body.querySelectorAll('[data-sw]').forEach((b) => b.setAttribute('aria-checked', String((b.dataset.sw || '') === color)));
    s.body.querySelector('[data-act=logoDel]').hidden = !logo;
  };
  const fileIn = s.body.querySelector('[data-logo-file]');
  s.body.querySelector('[data-act=logoPick]').addEventListener('click', () => fileIn.click());
  s.body.querySelector('[data-act=logoDel]').addEventListener('click', () => { logo = ''; paintBrand(); });
  fileIn.addEventListener('change', async () => { const f = fileIn.files[0]; fileIn.value = ''; if (!f) return; const u = await makeLogo(f); if (u) { logo = u; paintBrand(); } else toast(t('trip.logoFail')); });
  s.body.querySelectorAll('[data-sw]').forEach((b) => b.addEventListener('click', () => { color = b.dataset.sw || ''; paintBrand(); }));
  field(form, 'agency').addEventListener('input', paintBrand);
  paintBrand();
  form.addEventListener('submit', (e) => { e.preventDefault(); if (save() !== false) s.close(); });
  function save() {
    const out = Object.fromEntries(FIELDS.map((k) => [k, field(form, k).value.trim()]));
    out.earlyMin = out.earlyMin === '' ? 15 : Number(out.earlyMin);
    out.packing = packingToSave(out.packing, plan.packing, packingTemplate(school)); // the untouched default is not saved: every group keeps the default for its own kind (school / adults)
    if (out.agency !== (plan.agency || '') || logo !== (plan.agencyLogo || '')) Object.assign(out, { agencyHex: '', agencyLogoHd: '', agencyContact: '' }); // the sample's exact blue, sharp logo and office line go with its name and logo
    out.agencyLogo = logo; out.agencyColor = color; out.brandDriver = field(form, 'brandDriver').checked ? '1' : '';
    const errs = validate('plan', out);
    if (!out.date) errs.unshift({ field: 'date', code: 'required' }); // a trip without a departure date can't be planned
    form.querySelectorAll('.fld-err').forEach((x) => { x.hidden = true; x.closest('.fld').classList.remove('bad'); });
    if (errs.length) {
      errs.forEach((e) => { const fl = form.querySelector(`[data-fld="${e.field}"]`), m = fl?.querySelector('.fld-err'); if (m && m.hidden) { m.textContent = t('val.' + e.code); m.hidden = false; fl.classList.add('bad'); } });
      form.querySelector('.fld.bad input')?.focus();
      return false;
    }
    const sh = shiftTrips(all('leg', (l) => l.kind === 'trip'), plan.date, out.date, out.returnDate), gone = sh.dropped.map((id) => ({ ...get(id) }));
    update(plan.id, out);
    if (sh.moved.length) updateMany(sh.moved);
    if (gone.length) { removeMany(sh.dropped); toast(tn('trip.tripsGone', gone.length), { action: t('common.undo'), onAction: () => restore(gone), ms: 9000 }); }
    else toast(t('common.saved'));
    return true;
  }
}
