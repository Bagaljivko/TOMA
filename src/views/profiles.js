// Podaci → Profili: everyone and everything the agency works with — travelers, staff (guides, drivers), hotels, vehicles.
// Cards with photos, search, and an edit sheet built from schema.js (same validation as imports and sync).
// Travelers are edited in Grupe (their group context lives there); the card opens that editor.
import { live } from '../cancel.js';
import { all, get, create, update, remove } from '../store.js';
import { t, tn } from '../i18n.js';
import { pimg, esc, icon, sheet, toast, fullName, confirmSheet } from '../ui.js';
import { loadLeaflet, addBaseMap } from '../map.js';
import { searchPlaces } from '../geo.js';
import { navBtn, navigate } from './navui.js';
import { field } from '../fields.js';
import { SCHEMA, validate, driverOf, ROLES, LANGS, VEHICLE_FEATURES, HOTEL_AMENITIES } from '../schema.js';
import { hotelWeb } from './hotelweb.js';
import { catalogListHtml, catFiltersHtml, catBarHtml } from './hotelcatui.js';
import { live as liveCat } from '../hotelcat.js';
import { vehicleColor, groupColor } from '../model.js';

export const TABS = [['putnici', 'passenger', 'users'], ['osoblje', 'staff', 'user'], ['hoteli', 'hotel', 'hotel'], ['katalog', 'hotelcat', 'hotel'], ['vozila', 'vehicle', 'bus'], ['mesta', 'place', 'pin']];
const initials = (name) => String(name || '?').split(/\s+/).map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const avatar = (rec, name) => (rec.photo ? `<img class="pf-av" src="${esc(rec.photo)}" alt="" loading="lazy">` : `<span class="pf-av ini">${esc(initials(name))}</span>`);

export function profilesHtml(tab, q) {
  const f = (q || '').trim().toLowerCase();
  const counts = { putnici: all('passenger', live()).length, osoblje: all('staff').length, hoteli: all('hotel').length, katalog: liveCat(all('hotelcat')).length, vozila: all('vehicle').length, mesta: all('place', isPickup).length };
  const type = TABS.find(([k]) => k === tab)?.[1] || 'passenger';
  return `<div class="pf">
    <div class="pf-tools">
      <div class="chips scroll-x" role="tablist">${TABS.map(([k, , ic]) => `<button type="button" role="tab" aria-selected="${k === tab}" class="chip ${k === tab ? 'on' : ''}" data-prof-tab="${k}">${icon(ic)}${esc(t('pf.tab.' + k))} <i>${counts[k]}</i></button>`).join('')}</div>
      <label class="search">${icon('search')}<input type="search" data-prof-q value="${esc(q || '')}" placeholder="${esc(t('pf.search'))}" aria-label="${esc(t('pf.search'))}"></label>
      ${type === 'passenger' ? '' : `<button type="button" class="btn primary" data-prof-new="${type}">${icon('plus')}<span>${esc(t('pf.new.' + type))}</span></button>`}
    </div>
    ${type === 'place' ? `<p class="hint pf-hint">${esc(t('pf.placesHint'))}</p>` : ''}${type === 'hotelcat' ? `<p class="hint pf-hint">${esc(t('hc.hint'))}</p><div data-slot="catfil">${catFiltersHtml()}</div>` : ''}
    <div class="pf-list pf-l-${type}" data-slot="pflist">${listHtml(type, f)}</div>${type === 'hotelcat' ? `<div data-slot="catbar">${catBarHtml()}</div>` : ''}
  </div>`;
}

export function listHtml(type, f = '') {
  if (type === 'hotelcat') return catalogListHtml(f);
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
      return `<button type="button" class="pf-hotel" data-prof="${h.id}">${h.photo ? `<img ${pimg(h.photo, '(max-width: 600px) 50vw, 280px')} alt="" loading="lazy">` : ''}<span class="hpc-shade"></span>
        <span class="pf-ht"><b>${esc(h.name)}</b><small>${'★'.repeat(h.stars || 0)} · ${esc(tn('pf.beds', beds))}</small>${hasLoc(h) ? '' : `<span class="tag warn" data-noloc>${esc(t('pf.noLoc'))}</span>`}</span>
        <span class="pf-am">${(h.amenities || []).map((a) => `<i>${esc(t('am.' + a))}</i>`).join('')}</span></button>`;
    }).join('') || empty();
  }
  if (type === 'place') {
    const rows = all('place', isPickup).filter((x) => hit(x.name, x.city, x.address)).sort((a, b) => hasLoc(a) - hasLoc(b) || String(a.city || '').localeCompare(String(b.city || '')) || a.name.localeCompare(b.name));
    return rows.map((x) => { const n = all('passenger', live((p) => p.pickupId === x.id)).length; return `<button type="button" class="pf-row pf-place" data-prof="${x.id}">
      <span class="pf-av ini ${hasLoc(x) ? '' : 'warn'}">${icon(hasLoc(x) ? 'pin' : 'warn')}</span>
      <span class="pf-main"><b>${esc(x.name)}</b><small>${esc([x.city, x.address].filter(Boolean).join(' · ') || '—')}</small></span>
      <span class="pf-grp">${esc(tn('pax.count', n))}</span>
      <span class="pf-tags">${hasLoc(x) ? `<span class="tag">${esc(t('pf.hasLoc'))}</span>` : `<span class="tag warn" data-noloc>${esc(t('pf.noLoc'))}</span>`}</span>
    </button>`; }).join('') || empty();
  }
  return all('vehicle').filter((v) => hit(v.name, v.plate, driverOf(v)?.name)).map((v) => `<button type="button" class="pf-card" data-prof="${v.id}">
    <span class="vbadge" style="--c:${vehicleColor(v)}">V${v.order + 1}</span>
    <span class="pf-main"><b>${esc(v.name)}</b><small><span class="mono">${esc(v.plate)}</span> · ${esc(tn('pf.seats', v.seats))} · ${esc(driverOf(v)?.name || t('pf.noDriver'))}</small>
    <span class="pf-langs">${(v.features || []).map((x) => `<i>${esc(t('vf.' + x))}</i>`).join('')}</span></span></button>`).join('') || empty();
}
const empty = () => `<p class="hint">${esc(t('common.noResults'))}</p>`;
const isPickup = (x) => (x.kind || 'pickup') === 'pickup';
export const hasLoc = (x) => !!x && Number.isFinite(x.lat) && Number.isFinite(x.lng);

// ---------------- edit sheet (staff / hotel / vehicle) ----------------
const FORMS = {
  staff: [['name'], ['role', 'select', ROLES, 'role.'], ['phone', 'tel'], ['parentsPhone', 'check'], ['email', 'email'], ['languages', 'multi', LANGS], ['license'], ['note', 'area']],
  hotel: [['photo', 'photo'], ['name'], ['stars', 'number'], ['web', 'web'], ['address'], ['loc', 'pin'], ['checkIn', 'time'], ['checkOut', 'time'], ['phone', 'tel'], ['email', 'email'], ['contact'], ['blurb', 'area'], ['amenities', 'multi', HOTEL_AMENITIES, 'am.']],
  place: [['name'], ['city'], ['address'], ['loc', 'pin']],
  hotelcat: [['name'], ['city'], ['stars', 'number'], ['web', 'web'], ['address'], ['loc', 'pin'], ['phone', 'tel'], ['email', 'email'], ['contact'], ['notes', 'area'], ['favorite', 'check']],
  vehicle: [['name'], ['kind', 'select', ['bus', 'midibus', 'minibus', 'van'], 'vehicle.kind.'], ['plate'], ['seats', 'number'], ['year', 'number'], ['driverId', 'driver'], ['features', 'multi', VEHICLE_FEATURES, 'vf.'], ['depot']],
};
const NEW = {
  staff: () => ({ name: '', role: 'guide', languages: ['sr'], order: all('staff').length }),
  hotel: () => ({ name: '', stars: 3, address: '', checkIn: '14:00', checkOut: '10:00', amenities: [], order: all('hotel').length }), // no default location: the planner places the pin
  place: () => ({ name: '', city: '', address: '', kind: 'pickup' }),
  hotelcat: () => ({ name: '', city: '', stars: 3, address: '', source: 'manual', planId: 'agency' }), // an agency-wide record: no trip (planId 'agency' keeps older builds from giving it to the home trip)
  vehicle: () => ({ name: '', kind: 'bus', plate: '', seats: 50, features: [], order: all('vehicle').length }),
};

const pinTag = (lat, lng) => (Number.isFinite(lat) ? `${lat.toFixed(5)}, ${lng.toFixed(5)} · ${t('pf.pinSet')}` : t('pf.noLoc'));
const photoHtml = (rec) => (rec.photo && rec.photoCredit ? `<img src="${esc(rec.photo)}" alt=""><small>${esc(rec.photoCredit)}${rec.photoPage ? ` · <a href="${esc(rec.photoPage)}" target="_blank" rel="noopener noreferrer">${esc(t('hw.source'))} ↗</a>` : ''}</small>` : '');
function fieldHtml(type, rec, [key, kind = 'text', opts = [], prefix = '']) {
  if (kind === 'photo') return `<figure class="pf-photo" data-photo ${rec.photo && rec.photoCredit ? '' : 'hidden'}>${photoHtml(rec)}</figure>`; // only photos taken "sa interneta" (they carry a credit)
  if (kind === 'web') return `<div class="pf-web"><button type="button" class="btn small" data-web>${icon('globe')}<span>${esc(t('hw.btn'))}</span></button><small class="hint">${esc(t('hw.btnHint'))}</small></div>`;
  if (kind === 'check') return `<label class="fld pf-check switch-row" data-fld="${key}"><input type="checkbox" data-f="${key}" ${rec[key] ? 'checked' : ''}><span class="switch"></span><span>${esc(t('pf.f.' + key))}<small>${esc(t('pf.f.' + key + 'Hint'))}</small></span></label>`;
  if (kind === 'pin') return `<div class="fld pf-pin" data-fld="lat"><span>${esc(t('pf.f.loc'))}</span>
    <div class="pin-search"><label class="search">${icon('search')}<input type="search" data-geo-q enterkeyhint="search" placeholder="${esc(t('geo.ph'))}" aria-label="${esc(t('geo.ph'))}" autocomplete="off"></label><button type="button" class="btn small" data-geo-go>${esc(t('geo.find'))}</button></div>
    <div class="geo-res" data-geo-res hidden></div>
    <div class="pin-map" data-pin-map data-lat="${rec.lat ?? ''}" data-lng="${rec.lng ?? ''}"></div>
    <small class="hint">${esc(t('pf.pinHint'))}</small><div class="pin-row"><span class="tag ${hasLoc(rec) ? '' : 'warn'}" data-pin-tag>${esc(pinTag(rec.lat, rec.lng))}</span>${navBtn('data-pin-nav')}</div><em class="fld-err" hidden></em></div>`;
  const v = rec[key], label = t('pf.f.' + key), req = SCHEMA[type][key]?.required ? ' *' : '';
  let input;
  if (kind === 'select') input = `<select data-f="${key}">${opts.map((o) => `<option value="${o}" ${o === v ? 'selected' : ''}>${esc(t(prefix + o))}</option>`).join('')}</select>`;
  else if (kind === 'driver') input = `<select data-f="${key}"><option value="">${esc(t('pf.noDriver'))}</option>${all('staff', (s) => s.role === 'driver').map((s) => `<option value="${s.id}" ${s.id === v ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>`;
  else if (kind === 'multi') input = `<span class="pf-multi">${opts.map((o) => `<label class="chip ${(v || []).includes(o) ? 'on' : ''}"><input type="checkbox" data-f="${key}" value="${o}" ${(v || []).includes(o) ? 'checked' : ''} hidden>${esc(prefix ? t(prefix + o) : o.toUpperCase())}</label>`).join('')}</span>`;
  else if (kind === 'area') input = `<textarea data-f="${key}" rows="2">${esc(v || '')}</textarea>`;
  else input = `<input data-f="${key}" type="${kind}" value="${esc(v ?? '')}" ${kind === 'number' ? 'inputmode="numeric"' : ''} autocomplete="off">`;
  return `<label class="fld" data-fld="${key}"><span>${esc(label)}${req}</span>${input}<em class="fld-err" hidden></em></label>`;
}

export function openProfile(id, go, onSaved) {
  const rec = id && get(id);
  if (rec?.type === 'passenger') { go(`#/grupe/${rec.groupId}?p=${rec.id}`); return; }
  const type = rec?.type || id; // id may be a type name for "new"
  if (!FORMS[type]) return;
  const data = rec ? { ...rec } : NEW[type]();
  const riders = type === 'place' && rec ? all('passenger', live((p) => p.pickupId === rec.id)) : [];
  const s = sheet({
    title: rec ? (rec.name || '') : t('pf.new.' + type), sub: type === 'place' && rec ? tn('pf.boardHere', riders.length) : t('pf.type.' + type), size: 'md', className: 'pf-sheet',
    body: `<form class="pf-form" novalidate>${FORMS[type].map((f) => fieldHtml(type, data, f)).join('')}${riders.length ? `<p class="hint">${esc(t('pf.ridersHere', { names: riders.slice(0, 6).map(fullName).join(', ') + (riders.length > 6 ? ' …' : '') }))}</p>` : ''}</form>`,
    actions: [...(type === 'place' && rec ? [{ label: t('common.delete'), kind: 'ghost', onClick: () => { delPlace(); return false; } }] : []), { label: t('common.cancel') }, { label: t('common.save'), kind: 'primary', onClick: () => save() }],
  });
  const pinEl = s.body.querySelector('[data-pin-map]');
  async function delPlace() {
    if (!(await confirmSheet({ title: t('pf.delPlace'), text: tn('pf.delPlaceText', riders.length, { name: rec.name }), ok: t('common.delete'), danger: true }))) return;
    remove(rec.id); s.close(); toast(t('pf.placeDeleted'));
  }
  const form = s.body.querySelector('form');
  const pinP = pinEl ? mountPin(pinEl, s.body.querySelector('[data-pin-tag]')) : null;
  if (pinEl) wireSearch(s.body, pinP, form);
  s.body.querySelector('[data-web]')?.addEventListener('click', () => hotelWeb({ name: field(form, 'name').value.trim(), address: field(form, 'address').value.trim(), current: read(), isNew: !rec, apply: fromWeb }));
  /** Ticked values from "Sa interneta" go into the form; the hotel is saved only when the planner saves it. */
  async function fromWeb(take) {
    const set = (k, v) => { if (v != null && field(form, k)) field(form, k).value = v; };
    set('address', take.address); set('stars', take.stars); set('phone', take.phone); set('email', take.email);
    set('checkIn', take.checkIn); set('checkOut', take.checkOut); set('blurb', take.description && String(take.description).slice(0, 200));
    if (take.location) {
      const pin = await pinP;
      if (pin) pin.set(take.location);
      else { pinEl.dataset.lat = take.location.lat.toFixed(6); pinEl.dataset.lng = take.location.lng.toFixed(6); const tag = s.body.querySelector('[data-pin-tag]'); tag.textContent = pinTag(take.location.lat, take.location.lng); tag.classList.remove('warn'); }
    }
    if (take.photo) { Object.assign(data, { photo: take.photo.url, photoCredit: take.photo.credit, photoPage: take.photo.page || '' }); const fig = s.body.querySelector('[data-photo]'); fig.innerHTML = photoHtml(data); fig.hidden = false; }
  }
  form.addEventListener('change', (e) => { if (e.target.type === 'checkbox') e.target.closest('.chip')?.classList.toggle('on', e.target.checked); });
  form.addEventListener('submit', (e) => { e.preventDefault(); if (save() !== false) s.close(); });
  function read() {
    const out = { ...data };
    for (const [key, kind] of FORMS[type]) {
      if (kind === 'photo' || kind === 'web') continue;
      if (kind === 'pin') { const la = parseFloat(pinEl.dataset.lat), ln = parseFloat(pinEl.dataset.lng); out.lat = Number.isFinite(la) ? la : null; out.lng = Number.isFinite(ln) ? ln : null; continue; }
      if (kind === 'check') { out[key] = !!field(form, key).checked; continue; }
      if (kind === 'multi') out[key] = [...form.querySelectorAll(`[data-f="${key}"]:checked`)].map((x) => x.value);
      else { const raw = field(form, key).value.trim(); out[key] = kind === 'number' ? (raw === '' ? null : Number(raw)) : raw || (kind === 'driver' ? null : ''); }
    }
    if (out.plate) out.plate = out.plate.toUpperCase();
    if (type === 'hotelcat') out.favorite = out.favorite ? 1 : 0; // the schema keeps it as 0 / 1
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
    if (fields.lat == null) { delete fields.lat; delete fields.lng; }
    const saved = rec ? update(rec.id, fields) : create(type, fields);
    toast(t('common.saved'));
    onSaved?.(saved);
    return true;
  }
}

/** Map with one draggable pin: tap the map or drag the pin. Writes data-lat/lng on the element (read() picks them up). */
async function mountPin(el, tag) {
  let L;
  try { L = await loadLeaflet(); } catch { el.innerHTML = `<p class="hint">${esc(t('pf.mapOffline'))}</p>`; return null; }
  if (!el.isConnected) return null;
  const la = parseFloat(el.dataset.lat), ln = parseFloat(el.dataset.lng), has = Number.isFinite(la);
  const map = L.map(el, { zoomControl: true, attributionControl: true }).setView(has ? [la, ln] : [44.0, 20.9], has ? 15 : 7); // no pin yet: Serbia
  addBaseMap(map);
  const pinIcon = L.divIcon({ className: 'pin-mk', html: '<i></i>', iconSize: [30, 30], iconAnchor: [15, 30] });
  let mk = null;
  const set = (ll, pan) => {
    el.dataset.lat = ll.lat.toFixed(6); el.dataset.lng = ll.lng.toFixed(6);
    if (!mk) { mk = L.marker(ll, { draggable: true, icon: pinIcon, keyboard: false }).addTo(map); mk.on('dragend', () => set(mk.getLatLng())); } else mk.setLatLng(ll);
    if (pan) map.panTo(ll);
    if (tag) { tag.textContent = pinTag(ll.lat, ll.lng); tag.classList.remove('warn'); }
  };
  if (has) set({ lat: la, lng: ln });
  map.on('click', (e) => set(e.latlng));
  setTimeout(() => map.invalidateSize(), 250); // the sheet animates open
  return { set: (ll) => { set(ll); map.setView(ll, 17); } };
}

/** Address search above the map (plan 4.1): Enter or "Traži" → up to 5 OpenStreetMap results → the chosen one sets the pin. */
function wireSearch(body, pinP, form) {
  const q = body.querySelector('[data-geo-q]'), res = body.querySelector('[data-geo-res]'), btn = body.querySelector('[data-geo-go]');
  if (!q) return;
  q.value = [field(form, 'name')?.value, field(form, 'city')?.value].filter((x) => x && x.trim()).join(', ');
  let found = [];
  const note = (txt) => { res.hidden = false; res.innerHTML = `<span class="geo-note">${esc(txt)}</span>`; };
  async function run() {
    const text = q.value.trim();
    if (!text) { q.focus(); return; }
    if (navigator.onLine === false) { note(t('geo.offline')); return; }
    btn.disabled = true; note(t('geo.searching'));
    try {
      found = await searchPlaces(text);
      res.innerHTML = found.length
        ? found.map((r, i) => `<button type="button" data-geo-i="${i}">${icon('pin')}<span><b>${esc(r.name)}</b><small>${esc([r.street, r.area, r.city].filter(Boolean).join(', '))}</small></span></button>`).join('') + `<span class="geo-note">${esc(t('geo.credit'))}</span>`
        : `<span class="geo-note">${esc(t('geo.none'))}</span>`;
      res.hidden = false;
    } catch (e) { note(t('geo.err.' + (e.code || 'network'))); }
    btn.disabled = false;
  }
  btn.addEventListener('click', run);
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(); } }); // never submits the profile form
  res.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-geo-i]'); if (!b) return;
    const r = found[+b.dataset.geoI], pin = await pinP;
    pin?.set({ lat: r.lat, lng: r.lng });
    const fill = (k, v) => { const el = field(form, k); if (el && !el.value.trim() && v) el.value = v; };
    fill('name', r.name); fill('city', r.city); fill('address', r.street);
    res.hidden = true;
  });
  body.querySelector('[data-pin-nav]')?.addEventListener('click', () => { const m = body.querySelector('[data-pin-map]'); navigate({ lat: parseFloat(m.dataset.lat), lng: parseFloat(m.dataset.lng), name: field(form, 'name')?.value || '' }); });
}
