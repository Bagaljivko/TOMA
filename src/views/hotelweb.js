// Hotel "sa interneta" (plans 4.2–4.4): the review sheet opened from the hotel form. Looks the hotel up by its name —
// OpenStreetMap for address / location / stars / phone, the planner's Gemini key with Google Search only for what is still
// missing (each value with its source, never coordinates), a free Wikimedia Commons photo with author + licence — and the
// planner ticks what to take. Only the hotel's name (and town) leave the device. Nothing is saved here: the ticked values
// go into the open hotel form, and the planner saves the hotel as usual.
import { t } from '../i18n.js';
import { esc, icon, sheet, toast } from '../ui.js';
import { hotelCandidates, osmFields, groundedLookup, mergeFields, commonsPhoto } from '../hotellookup.js';
import { geminiKey, generate } from '../gemini.js';
import { hasConsent } from '../consent.js';
import { geminiConsentSheet } from './gemconsent.js';
import { gemErr } from './settings.js';

const ROWS = ['photo', 'address', 'location', 'stars', 'phone', 'checkInOut', 'email', 'description'];
const WEB_KEYS = ['checkIn', 'checkOut', 'phone', 'email', 'description'];

/** The photo as a small JPEG kept with the hotel (works offline, no hot-linking); falls back to the address. */
async function smallPhoto(url, max = 900) {
  try {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.src = url; await img.decode();
    const k = Math.min(1, max / (img.naturalWidth || max)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } catch { return url; }
}

/**
 * name, address: what the form holds now · current: the form's values (to show "sada: …") · isNew: a new hotel
 * apply(take): called with the ticked values { address, location, stars, phone, email, checkIn, checkOut, description, photo }.
 */
export function hotelWeb({ name, address = '', current = {}, isNew = false, apply }) {
  if (!name) { toast(t('hw.needName')); return; }
  if (navigator.onLine === false) { toast(t('geo.offline')); return; }
  let found = null; // { fields: Map(row → { value, src, url, parts }), photo, note }
  const s = sheet({
    title: t('hw.title', { name }), sub: t('hw.sub'), size: 'md', className: 'hw-sheet',
    body: `<div class="hw-body" data-hw><p class="hw-wait">${icon('search')}<span>${esc(t('hw.searching'))}</span></p></div>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('hw.take'), kind: 'primary', disabled: true, onClick: () => take() }],
  });
  const box = s.body.querySelector('[data-hw]');
  const takeBtn = () => s.body.closest('.sheet')?.querySelector('.sheet-f .btn.primary');
  const alive = () => box.isConnected;

  (async () => {
    let cands = [];
    try { cands = await hotelCandidates([name, address.split(',').pop()].filter((x) => x && x.trim()).join(', ')); }
    catch (e) { if (alive()) box.innerHTML = `<p class="note warn">${icon('warn')} ${esc(t('geo.err.' + (e.code || 'network')))}</p>`; return; }
    if (!alive()) return;
    if (cands.length > 1) {
      box.innerHTML = `<p class="muted">${esc(t('hw.which'))}</p><div class="hw-cands">${cands.map((c, i) => `<button type="button" class="hw-cand" data-cand="${i}">${icon('hotel')}<span><b>${esc(c.name)}</b><small>${esc([c.street, c.city].filter(Boolean).join(', '))}</small></span></button>`).join('')}
        <button type="button" class="hw-cand quiet" data-cand="-1">${icon('x')}<span><b>${esc(t('hw.noneOfThese'))}</b></span></button></div><p class="hint">${esc(t('geo.credit'))}</p>`;
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-cand]'); if (b && !found) lookup(cands[+b.dataset.cand] || null); });
    } else lookup(cands[0] || null);
  })();

  async function lookup(osm) {
    box.innerHTML = `<p class="hw-wait">${icon('search')}<span>${esc(t(geminiKey() ? 'hw.searchingWeb' : 'hw.searchingPhoto'))}</span></p>`;
    const fromOsm = osm ? osmFields(osm) : [];
    const have = new Set(fromOsm.map((f) => f.key));
    let web = [], note = '';
    const city = osm?.city || address.split(',').pop().trim();
    const [webRes, photo] = await Promise.all([
      geminiKey() && (hasConsent() || await geminiConsentSheet()) ? groundedLookup(name, city, WEB_KEYS.filter((k) => !have.has(k)), { generate }).catch((e) => { note = gemErr(e); return []; }) : Promise.resolve([]),
      commonsPhoto([name, city].filter(Boolean).join(' ')),
    ]);
    web = webRes;
    if (!alive()) return;
    const merged = new Map(mergeFields(fromOsm, web).map((f) => [f.key, f]));
    const fields = new Map();
    for (const k of ['address', 'location', 'stars', 'phone', 'email', 'description']) if (merged.has(k)) fields.set(k, merged.get(k));
    const ci = merged.get('checkIn'), co = merged.get('checkOut');
    if (ci || co) fields.set('checkInOut', { key: 'checkInOut', value: `${ci?.value || '—'} / ${co?.value || '—'}`, src: (ci || co).src, url: (ci || co).url, parts: { checkIn: ci?.value, checkOut: co?.value } });
    found = { fields, photo, osm };
    draw(!geminiKey() ? t('hw.noKey') : note ? t('hw.webFailed', { why: note }) : !osm ? t('hw.noOsm') : '');
  }

  const show = (k, v) => (k === 'location' ? `${v.lat.toFixed(4)}, ${v.lng.toFixed(4)} · ${t('pf.pinSet')}` : k === 'stars' ? '★'.repeat(v) : String(v));
  const now = (k) => (k === 'checkInOut' ? '' : k === 'description' ? current.blurb : k === 'location' ? '' : current[k]);
  const srcTag = (f) => (f.url ? `<a class="tag hw-src" href="${esc(f.url)}" target="_blank" rel="noopener noreferrer">${esc(f.src)} ↗</a>` : `<span class="tag hw-src">${esc(f.src)}</span>`);

  function draw(note) {
    const { fields, photo } = found;
    const row = (k) => {
      if (k === 'photo') {
        if (!photo) return `<div class="hw-row off" data-row="photo"><input type="checkbox" disabled aria-label="${esc(t('hw.f.photo'))}"><span class="hw-t"><small>${esc(t('hw.f.photo'))}</small><b>${esc(t('geo.st.none'))}</b></span><span class="tag hw-src">—</span></div>`;
        return `<label class="hw-row hw-photo" data-row="photo"><input type="checkbox" data-take="photo" ${isNew || !current.photo ? 'checked' : ''}><img src="${esc(photo.url)}" alt=""><span class="hw-t"><small>${esc(t('hw.f.photo'))}</small><b>${esc(t('hw.photoBy', { author: photo.author }))}</b><small>${esc(photo.licence)}</small></span>${photo.page ? `<a class="tag hw-src" href="${esc(photo.page)}" target="_blank" rel="noopener noreferrer">Commons ↗</a>` : '<span class="tag hw-src">Commons</span>'}</label>`;
      }
      const f = fields.get(k), label = t('hw.f.' + k);
      if (!f) return `<div class="hw-row off" data-row="${k}"><input type="checkbox" disabled aria-label="${esc(label)}"><span class="hw-t"><small>${esc(label)}</small><b>${esc(t('geo.st.none'))}</b></span><span class="tag hw-src">—</span></div>`;
      if (f.options) { // OSM and the web disagree: both shown, the planner chooses
        return `<div class="hw-row" data-row="${k}"><input type="checkbox" data-take="${k}" aria-label="${esc(label)}"><span class="hw-t"><small>${esc(label)} · ${esc(t('hw.differ'))}</small>${f.options.map((o, i) => `<label class="hw-opt"><input type="radio" name="g${[...fields.keys()].indexOf(k)}" data-g="${k}" value="${i}" ${i ? '' : 'checked'}><b>${esc(show(k, o.value))}</b>${srcTag(o)}</label>`).join('')}</span></div>`;
      }
      const cur = now(k), differs = !isNew && cur != null && String(cur).trim() !== '' && String(cur).trim() !== String(f.value).trim();
      return `<label class="hw-row" data-row="${k}"><input type="checkbox" data-take="${k}" ${differs ? '' : 'checked'}><span class="hw-t"><small>${esc(label)}</small><b>${esc(show(k, f.value))}</b>${differs ? `<small class="hw-now">${esc(t('hw.now', { v: String(cur) }))}</small>` : ''}</span>${srcTag(f)}</label>`;
    };
    box.innerHTML = `${note ? `<p class="note hw-note">${icon('info')} ${esc(note)}</p>` : ''}<div class="hw-rows">${ROWS.map(row).join('')}</div><p class="hint">${esc(t('hw.credit'))}</p>`;
    const b = takeBtn(); if (b) b.disabled = !box.querySelector('[data-take]');
  }

  async function take() {
    if (!found) return false;
    const on = (k) => box.querySelector(`[data-take="${k}"]`)?.checked;
    const val = (k) => { const f = found.fields.get(k); if (!f) return undefined; return f.options ? f.options[+(box.querySelector(`[data-g="${k}"]:checked`)?.value || 0)].value : f.value; };
    const out = {};
    for (const k of ['address', 'location', 'stars', 'phone', 'email', 'description']) if (on(k)) out[k] = val(k);
    if (on('checkInOut')) Object.assign(out, found.fields.get('checkInOut').parts);
    if (on('photo') && found.photo) { const p = found.photo; out.photo = { url: await smallPhoto(p.url), credit: `Wikimedia Commons · ${p.author} · ${p.licence}`, page: p.page }; }
    if (!Object.keys(out).length) { toast(t('hw.nothing')); return false; }
    apply(out);
    toast(t('hw.taken'));
  }
}
