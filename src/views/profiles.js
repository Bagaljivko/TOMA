// Podaci → Profili: everyone and everything the agency works with — travelers, staff (guides, drivers), hotels, vehicles.
// Cards with photos, search, and an edit sheet built from schema.js (same validation as imports and sync).
// Travelers are edited in Grupe (their group context lives there); the card opens that editor.
import { all, get, create, update } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast, fullName } from '../ui.js';
import { SCHEMA, validate, driverOf, ROLES, LANGS, VEHICLE_FEATURES, HOTEL_AMENITIES } from '../schema.js';
import { vehicleColor, groupColor } from '../model.js';

export const TABS = [['putnici', 'passenger', 'users'], ['osoblje', 'staff', 'user'], ['hoteli', 'hotel', 'hotel'], ['vozila', 'vehicle', 'bus']];
const initials = (name) => String(name || '?').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const avatar = (rec, name) => (rec.photo ? `<img class="pf-av" src="${esc(rec.photo)}" alt="" loading="lazy">` : `<span class="pf-av ini">${esc(initials(name))}</span>`);

export function profilesHtml(tab, q) {
  const f = (q || '').trim().toLowerCase();
  const counts = { putnici: all('passenger').length, osoblje: all('staff').length, hoteli: all('hotel').length, vozila: all('vehicle').length };
  const type = TABS.find(([k]) => k === tab)?.[1] || 'passenger';
  return `<div class="pf">
    <div class="pf-tools">
      <div class="chips scroll-x" role="tablist">${TABS.map(([k, , ic]) => `<button type="button" role="tab" aria-selected="${k === tab}" class="chip ${k === tab ? 'on' : ''}" data-prof-tab="${k}">${icon(ic)}${esc(t('pf.tab.' + k))} <i>${counts[k]}</i></button>`).join('')}</div>
      <label class="search">${icon('search')}<input type="search" data-prof-q value="${esc(q || '')}" placeholder="${esc(t('pf.search'))}" aria-label="${esc(t('pf.search'))}"></label>
      ${type === 'passenger' ? '' : `<button type="button" class="btn primary" data-prof-new="${type}">${icon('plus')}<span>${esc(t('pf.new.' + type))}</span></button>`}
    </div>
    <div class="pf-list pf-l-${type}" data-slot="pflist">${listHtml(type, f)}</div>
  </div>`;
}

export function listHtml(type, f = '') {
  const hit = (...xs) => !f || xs.join(' ').toLowerCase().includes(f);
  if (type === 'passenger') {
    const rows = all('passenger').filter((p) => hit(fullName(p), (p.tags || []).join(' '), get(p.groupId)?.name, get(p.pickupId)?.city));
    return rows.slice(0, 300).map((p) => { const g = get(p.groupId); return `<button type="button" class="pf-row" data-prof="${p.id}">
      <span class="pf-av ini ${p.gender}">${esc(initials(fullName(p)))}</span>
      <span class="pf-main"><b>${esc(fullName(p))}</b><small>${esc(tn('pf.age', p.age))} · ${esc(get(p.pickupId)?.city || '—')}</small></span>
      <span class="pf-grp" style="--c:${groupColor(g)}">${esc(g?.code || '')}</span>
      <span class="pf-tags">${(p.tags || []).slice(0, 2).map((x) => `<span class="tag">${esc(x)}</span>`).join('')}</span>
    </button>`; }).join('') || empty();
  }
  if (type === 'staff') {
    const rows = all('staff').filter((s) => hit(s.name, t('role.' + s.role), (s.languages || []).join(' ')));
    return rows.map((s) => {
      const groups = all('group', (g) => g.guideId === s.id), veh = all('vehicle', (v) => v.driverId === s.id);
      const job = [...groups.map((g) => g.code), ...veh.map((v) => `V${v.order + 1}`)].join(' · ');
      return `<button type="button" class="pf-card" data-prof="${s.id}">${avatar(s, s.name)}
        <span class="pf-main"><b>${esc(s.name)}</b><small><span class="pf-role r-${s.role}">${esc(t('role.' + s.role))}</span>${job ? ` · ${esc(job)}` : ''}</small>
        <span class="pf-langs">${(s.languages || []).map((l) => `<i>${esc(l.toUpperCase())}</i>`).join('')}${s.license ? `<i>${esc(t('pf.license'))} ${esc(s.license)}</i>` : ''}</span></span></button>`;
    }).join('') || empty();
  }
  if (type === 'hotel') {
    return all('hotel').filter((h) => hit(h.name, h.address)).map((h) => {
      const beds = all('room', (r) => r.hotelId === h.id).reduce((s, r) => s + r.beds, 0);
      return `<button type="button" class="pf-hotel" data-prof="${h.id}">${h.photo ? `<img src="${esc(h.photo)}" alt="" loading="lazy">` : ''}<span class="hpc-shade"></span>
        <span class="pf-ht"><b>${esc(h.name)}</b><small>${'★'.repeat(h.stars || 0)} · ${esc(tn('pf.beds', beds))}</small></span>
        <span class="pf-am">${(h.amenities || []).map((a) => `<i>${esc(t('am.' + a))}</i>`).join('')}</span></button>`;
    }).join('') || empty();
  }
  return all('vehicle').filter((v) => hit(v.name, v.plate, driverOf(v)?.name)).map((v) => `<button type="button" class="pf-card" data-prof="${v.id}">
    <span class="vbadge" style="--c:${vehicleColor(v)}">V${v.order + 1}</span>
    <span class="pf-main"><b>${esc(v.name)}</b><small><span class="mono">${esc(v.plate)}</span> · ${esc(tn('pf.seats', v.seats))} · ${esc(driverOf(v)?.name || t('pf.noDriver'))}</small>
    <span class="pf-langs">${(v.features || []).map((x) => `<i>${esc(t('vf.' + x))}</i>`).join('')}</span></span></button>`).join('') || empty();
}
const empty = () => `<p class="hint">${esc(t('common.noResults'))}</p>`;

// ---------------- edit sheet (staff / hotel / vehicle) ----------------
const FORMS = {
  staff: [['name'], ['role', 'select', ROLES, 'role.'], ['phone', 'tel'], ['email', 'email'], ['languages', 'multi', LANGS], ['license'], ['note', 'area']],
  hotel: [['name'], ['stars', 'number'], ['address'], ['checkIn', 'time'], ['checkOut', 'time'], ['phone', 'tel'], ['email', 'email'], ['contact'], ['blurb', 'area'], ['amenities', 'multi', HOTEL_AMENITIES, 'am.']],
  vehicle: [['name'], ['kind', 'select', ['bus', 'midibus', 'minibus', 'van'], 'vehicle.kind.'], ['plate'], ['seats', 'number'], ['year', 'number'], ['driverId', 'driver'], ['features', 'multi', VEHICLE_FEATURES, 'vf.'], ['depot']],
};
const NEW = {
  staff: () => ({ name: '', role: 'guide', languages: ['sr'], order: all('staff').length }),
  hotel: () => ({ name: '', stars: 3, address: '', lat: 43.7225, lng: 19.6935, checkIn: '14:00', checkOut: '10:00', amenities: [], order: all('hotel').length }),
  vehicle: () => ({ name: '', kind: 'bus', plate: '', seats: 50, features: [], order: all('vehicle').length }),
};

function fieldHtml(type, rec, [key, kind = 'text', opts = [], prefix = '']) {
  const v = rec[key], label = t('pf.f.' + key), req = SCHEMA[type][key]?.required ? ' *' : '';
  let input;
  if (kind === 'select') input = `<select name="${key}">${opts.map((o) => `<option value="${o}" ${o === v ? 'selected' : ''}>${esc(t(prefix + o))}</option>`).join('')}</select>`;
  else if (kind === 'driver') input = `<select name="${key}"><option value="">${esc(t('pf.noDriver'))}</option>${all('staff', (s) => s.role === 'driver').map((s) => `<option value="${s.id}" ${s.id === v ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
  else if (kind === 'multi') input = `<span class="pf-multi">${opts.map((o) => `<label class="chip ${(v || []).includes(o) ? 'on' : ''}"><input type="checkbox" name="${key}" value="${o}" ${(v || []).includes(o) ? 'checked' : ''} hidden>${esc(prefix ? t(prefix + o) : o.toUpperCase())}</label>`).join('')}</span>`;
  else if (kind === 'area') input = `<textarea name="${key}" rows="2">${esc(v || '')}</textarea>`;
  else input = `<input name="${key}" type="${kind}" value="${esc(v ?? '')}" ${kind === 'number' ? 'inputmode="numeric"' : ''} autocomplete="off">`;
  return `<label class="fld" data-fld="${key}"><span>${esc(label)}${req}</span>${input}<em class="fld-err" hidden></em></label>`;
}

export function openProfile(id, go) {
  const rec = id && get(id);
  if (rec?.type === 'passenger') { go(`#/grupe/${rec.groupId}?p=${rec.id}`); return; }
  const type = rec?.type || id; // id may be a type name for "new"
  if (!FORMS[type]) return;
  const data = rec ? { ...rec } : NEW[type]();
  const s = sheet({
    title: rec ? (rec.name || '') : t('pf.new.' + type), sub: t('pf.type.' + type), size: 'md', className: 'pf-sheet',
    body: `<form class="pf-form" novalidate>${FORMS[type].map((f) => fieldHtml(type, data, f)).join('')}</form>`,
    actions: [{ label: t('common.cancel') }, { label: t('common.save'), kind: 'primary', onClick: () => save() }],
  });
  const form = s.body.querySelector('form');
  form.addEventListener('change', (e) => { if (e.target.type === 'checkbox') e.target.closest('.chip').classList.toggle('on', e.target.checked); });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (save() !== false) s.close(); });
  function read() {
    const out = { ...data };
    for (const [key, kind] of FORMS[type]) {
      if (kind === 'multi') out[key] = [...form.querySelectorAll(`[name="${key}"]:checked`)].map((x) => x.value);
      else { const raw = form.elements[key].value.trim(); out[key] = kind === 'number' ? (raw === '' ? null : Number(raw)) : raw || (kind === 'driver' ? null : ''); }
    }
    if (out.plate) out.plate = out.plate.toUpperCase();
    return out;
  }
  function save() {
    const out = read(), errs = validate(type, out);
    form.querySelectorAll('.fld-err').forEach((x) => { x.hidden = true; x.closest('.fld').classList.remove('bad'); });
    if (errs.length) {
      errs.forEach((e) => { const f = form.querySelector(`[data-fld="${e.field}"]`); if (!f) return; const m = f.querySelector('.fld-err'); if (m.hidden) { m.textContent = t('val.' + e.code); m.hidden = false; f.classList.add('bad'); } });
      form.querySelector('.fld.bad input, .fld.bad select, .fld.bad textarea')?.focus();
      return false;
    }
    const { id: _i, type: _t, createdAt, createdBy, updatedAt, updatedBy, rev, ...fields } = out;
    if (rec) update(rec.id, fields); else create(type, fields);
    toast(t('common.saved'));
    return true;
  }
}
