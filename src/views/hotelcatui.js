// The agency's hotel catalogue: "Katalog hotela" (Podaci → Profili) and the "Dodaj hotel" sheet of Sobe (user: "ok go with the hotel mockups").
// Logic lives in src/hotelcat.js (pure). Order of the search: the agency's catalogue → the offline list of places to stay (src/stays.js) → "Traži na internetu" → add by hand.
import { all, allTrips, create, createMany, update, updateMany, get, tripOf } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, menu, toast, confirmSheet, fmtDate, layout } from '../ui.js';
import { live, usage, sections, duplicates, mergePlan, tripHotelFields, entryFromStay, sameStay, townOf, key, fold } from '../hotelcat.js';
import { hotelWeb } from './hotelweb.js';
import { setAddHotel } from '../hotelhook.js';

const FALLBACK_ATTR = 'Podaci o smeštaju © OpenStreetMap saradnici, ODbL';
/** The offline list of places to stay is another module (src/stays.js); until it exists the picker simply has no list rows. */
let staysP = null; // imported once (a missing file is not asked for again on every open)
async function stays() { try { return await (staysP ||= import('../stays.js')); } catch { return { searchStays: async () => [], staysReady: async () => false, STAYS_ATTRIBUTION: FALLBACK_ATTR }; } }

const catalog = () => all('hotelcat');
const dateOf = (pid) => allTrips('plan').find((p) => p.id === pid)?.date || '';
const useMap = () => usage(catalog(), allTrips('hotel'), dateOf, (h) => tripOf(h.id)); // the trip that owns the hotel (older home-trip hotels carry no planId)
const cityList = () => [...new Set(live(catalog()).map((c) => c.city).filter(Boolean))];
/** Hotels of trips that can still be written to (an archived trip is read-only: a batch that touches it is refused whole). */
const writable = (h) => !allTrips('plan').find((p) => p.id === tripOf(h.id))?.archived;
const month = (d) => (d ? fmtDate(d, { month: 'short', year: 'numeric' }) : '');
const stars = (n) => (n ? '★'.repeat(n) : '');
let dupMemo = { sig: '', ids: new Set() };
const dupIds = () => { const cat = catalog(), sig = cat.map((c) => `${c.id}${c.rev || ''}`).join('|'); if (sig !== dupMemo.sig) { const s = new Set(); duplicates(cat).forEach(([a, b]) => { s.add(a.id); s.add(b.id); }); dupMemo = { sig, ids: s }; } return dupMemo.ids; }; // recomputed only when the catalogue changed
const usedText = (u, long = false) => (u?.n ? t(long ? 'hc.usedLong' : 'hc.used', { n: u.n, d: month(u.last) }) : t(long ? 'hc.usedNever' : 'hc.never'));

// ---------------------------------------------------------------- Katalog hotela (the tab)
export const catState = { sel: new Set(), place: '', stars: 0, noloc: false, fav: false, selecting: false }; // selecting: the phone / tablet selection mode (long-press a row, or the "Izaberi" chip)
const filtered = (f = '') => {
  const use = useMap();
  return live(catalog()).filter((c) => (!f || fold(`${c.name} ${c.city || ''} ${c.address || ''}`).includes(fold(f))) && (!catState.place || fold(c.city || '') === fold(catState.place)) && (!catState.stars || (c.stars || 0) >= catState.stars)
    && (!catState.noloc || !(Number.isFinite(c.lat) && Number.isFinite(c.lng))) && (!catState.fav || c.favorite)).map((c) => [c, use.get(c.id)]).sort((a, b) => a[0].name.localeCompare(b[0].name, 'sr'));
};
const hasLoc = (c) => Number.isFinite(c.lat) && Number.isFinite(c.lng);
/** The filter chips above the list (desktop table and phone list share them). */
export function catFiltersHtml() {
  const shown = live(catalog()), places = new Set(shown.map((c) => c.city).filter(Boolean));
  const noLoc = shown.filter((c) => !hasLoc(c)).length, favs = shown.filter((c) => c.favorite).length;
  const chip = (act, on, label, extra = '') => `<button type="button" class="chip ${on ? 'on' : ''}" data-cat-fil="${act}" aria-pressed="${on}">${label}${extra}</button>`;
  return `<div class="hc-fil chips scroll-x">${chip('place', !!catState.place, esc(t('hc.f.place', { p: catState.place || t('hc.f.all') })) + icon('chevD'))}
    ${chip('stars', !!catState.stars, esc(catState.stars ? `${catState.stars}★+` : t('hc.f.stars')) + icon('chevD'))}
    ${noLoc ? chip('noloc', catState.noloc, `${icon('warn')}${esc(t('hc.f.noloc'))} <small>${noLoc}</small>`) : ''}${favs ? chip('fav', catState.fav, `${icon('star')}${esc(t('hc.f.fav'))} <small>${favs}</small>`) : ''}
    ${layout() !== 'desktop' ? chip('select', catState.selecting, `${icon('check')}${esc(t('hc.select'))}`) : ''}</div>`;
}
/** Drop selected ids that the current search / filters hide. */
export function pruneSel(q = '') { const vis = new Set(filtered(q).map(([c]) => c.id)); [...catState.sel].forEach((id) => { if (!vis.has(id)) catState.sel.delete(id); }); }
/** The unmatched trip hotels offer ("U putovanjima ima hotela koji nisu u katalogu"). */
const unmatched = () => { const shown = live(catalog()), cities = cityList(), seen = new Set(), out = []; for (const h of allTrips('hotel')) { if (h.catalogId || shown.some((c) => sameStay(h, c, cities))) continue; const k = `${key(h.name)}|${fold(h.city || h.address || '')}`; if (seen.has(k) || !key(h.name)) continue; seen.add(k); out.push(h); } return out; };
export function catalogListHtml(f = '') {
  const rows = filtered(f), dup = dupIds(), um = unmatched(), table = layout() === 'desktop';
  const pick = !table && catState.selecting;
  const hint = um.length && !f ? `<div class="hc-import"><span>${icon('info')}${esc(t('hc.fromTrips', { n: um.length }))}</span><button type="button" class="btn small" data-cat-act="fromTrips">${esc(t('hc.fromTripsGo'))}</button></div>` : '';
  if (!rows.length) return `${hint}<p class="hint">${esc(catalog().length ? t('common.noResults') : t('hc.empty'))}</p>`;
  const star = (c) => `<button type="button" class="hc-star ${c.favorite ? 'on' : ''}" data-cat-fav="${c.id}" aria-pressed="${!!c.favorite}" aria-label="${esc(t('hc.f.fav'))}: ${esc(c.name)}">${icon('star')}</button>`;
  const here = all('hotel'), cities = cityList(), addBtn = (c) => (here.some((h) => sameStay(h, c, cities)) ? `<span class="hc-in" title="${esc(t('hc.pick.inTrip'))}">${icon('check')}</span>` : `<button type="button" class="icon-btn hc-add" data-cat-add="${c.id}" aria-label="${esc(t('hc.toTrip'))}: ${esc(c.name)}" title="${esc(t('hc.toTrip'))}">${icon('plus')}</button>`); // phone / tablet: one hotel at a time from its row
  const dupTag = (c) => (dup.has(c.id) ? `<span class="tag warn">${esc(t(table ? 'hc.dup' : 'hc.dupQ'))}</span>` : '');
  if (table) return `${hint}<div class="tbl-wrap hc-wrap"><table class="tbl hc-tbl"><thead><tr><th><input type="checkbox" data-cat-all ${rows.length && rows.every(([c]) => catState.sel.has(c.id)) ? 'checked' : ''} aria-label="${esc(t('hc.all'))}"></th><th>${esc(t('hc.c.name'))}</th><th>${esc(t('hc.c.city'))}</th><th>★</th><th>${esc(t('hc.c.used'))}</th><th>${esc(t('hc.c.contact'))}</th><th>${esc(t('hc.c.loc'))}</th><th></th></tr></thead><tbody>${rows.map(([c, u]) => `<tr data-prof="${c.id}" class="${catState.sel.has(c.id) ? 'sel' : ''}">
    <td><input type="checkbox" data-cat-sel="${c.id}" ${catState.sel.has(c.id) ? 'checked' : ''} aria-label="${esc(c.name)}"></td><td><button type="button" class="linkbtn hc-open" data-prof="${c.id}"><b>${esc(c.name)}</b></button> ${dupTag(c)}</td><td>${esc(c.city || '')}</td><td class="hc-st">${stars(c.stars)}</td><td>${esc(usedText(u))}</td><td class="mono">${esc(c.phone || '')}</td>
    <td>${hasLoc(c) ? `<span class="hc-loc">${icon('pin')}${esc(t('hc.onMap'))}</span>` : `<span class="tag warn">${esc(t('hc.noLoc'))}</span>`}</td><td>${star(c)}</td></tr>`).join('')}</tbody></table></div>`;
  const byPlace = new Map(); rows.forEach(([c, u]) => { const p = c.city || '—'; (byPlace.get(p) || byPlace.set(p, []).get(p)).push([c, u]); });
  return `${hint}${[...byPlace].map(([p, list]) => `<section class="hc-grp"><h3>${esc(p)}<em>${list.length}</em></h3><div class="hc-list">${list.map(([c, u]) => `<div class="hc-r ${catState.sel.has(c.id) ? 'sel' : ''}" data-prof="${c.id}" data-cat-row="${c.id}">${pick ? `<input type="checkbox" class="hc-pick-cb" data-cat-sel="${c.id}" ${catState.sel.has(c.id) ? 'checked' : ''} aria-label="${esc(c.name)}">` : `<span class="hc-ico">${icon('hotel')}</span>`}<span class="tx"><button type="button" class="linkbtn hc-open" data-prof="${c.id}"><b>${esc(c.name)} <small class="hc-st">${stars(c.stars)}</small></b></button><small>${esc(usedText(u, true))}</small></span>${dupTag(c)}${pick ? '' : addBtn(c)}${star(c)}</div>`).join('')}</div></section>`).join('')}`;
}
/** Selection bar (floating): shows with ≥1 row ticked. */
export function catBarHtml() {
  const n = catState.sel.size; if (!n && !catState.selecting) return '';
  const picked = [...catState.sel].map(get).filter(Boolean), canMerge = picked.length >= 2;
  const like = canMerge && picked.every((c) => fold(c.city || '') === fold(picked[0].city || '')) ? t('hc.selNote') : '';
  return `<div class="hc-bar" role="toolbar" aria-label="${esc(t('hc.sel', { n }))}"><b>${esc(n ? t('hc.sel', { n }) : t('hc.selNone'))}</b>${like ? `<small>${esc(like)}</small>` : ''}<button type="button" class="btn small" data-cat-act="toTrip" ${n ? '' : 'disabled'}>${icon('plus')}${esc(t('hc.toTrip'))}</button><button type="button" class="btn small" data-cat-act="merge" ${canMerge ? '' : 'disabled'}>${icon('link')}${esc(t('hc.merge'))}</button><button type="button" class="icon-btn" data-cat-act="clear" aria-label="${esc(t('hc.clear'))}" title="${esc(t('hc.clear'))}">${icon('x')}</button></div>`;
}
/** Click handling for the tab; returns true when it handled the event. redraw() rebuilds the list and the bar. */
export function catClick(e, redraw, q = '') {
  const one = e.target.closest('[data-cat-add]');
  if (one) { e.stopPropagation(); const c = get(one.dataset.catAdd); if (c) { const n = addToTrip([c]); toast(n ? `${t('hc.pick.added')}: ${c.name}` : t('hc.pick.inTrip')); } redraw(); return true; }
  const rowTap = catState.selecting && layout() !== 'desktop' && e.target.closest('[data-cat-row]') && !e.target.closest('[data-cat-fav],[data-cat-sel],[data-cat-add]');
  if (rowTap) { e.stopPropagation(); const id = e.target.closest('[data-cat-row]').dataset.catRow; catState.sel.has(id) ? catState.sel.delete(id) : catState.sel.add(id); redraw(); return true; } // selection mode: a tap on a row toggles it (it does not open the hotel)
  const sel = e.target.closest('[data-cat-sel]'), fav = e.target.closest('[data-cat-fav]'), fil = e.target.closest('[data-cat-fil]'), act = e.target.closest('[data-cat-act]'), all_ = e.target.closest('[data-cat-all]');
  if (sel) { e.stopPropagation(); sel.checked ? catState.sel.add(sel.dataset.catSel) : catState.sel.delete(sel.dataset.catSel); redraw(); return true; }
  if (all_) { const ids = filtered(q).map(([c]) => c.id); if (all_.checked) ids.forEach((i) => catState.sel.add(i)); else ids.forEach((i) => catState.sel.delete(i)); redraw(); return true; } // only the rows the search and filters show
  if (fav) { e.stopPropagation(); const c = get(fav.dataset.catFav); if (c) { update(c.id, { favorite: c.favorite ? 0 : 1 }); fav.classList.toggle('on'); fav.setAttribute('aria-pressed', String(!c.favorite)); } return true; } // the store change redraws the list once; the star answers at once
  if (fil) {
    const a = fil.dataset.catFil;
    if (a === 'select') { catState.selecting = !catState.selecting; if (!catState.selecting) catState.sel.clear(); }
    else if (a === 'noloc') catState.noloc = !catState.noloc; else if (a === 'fav') catState.fav = !catState.fav;
    else if (a === 'place') { const ps = [...new Set(live(catalog()).map((c) => c.city).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'sr')); const r = fil.getBoundingClientRect(); menu([{ label: t('hc.f.all'), icon: 'pin', onClick: () => { catState.place = ''; redraw(); } }, ...ps.map((p) => ({ label: p, icon: 'pin', onClick: () => { catState.place = p; redraw(); } }))], { x: r.left, y: r.bottom }); return true; }
    else if (a === 'stars') { const r = fil.getBoundingClientRect(); menu([[0, t('hc.f.all')], ...[3, 4, 5].map((n) => [n, `${n}★+`])].map(([n, l]) => ({ label: l, icon: 'star', onClick: () => { catState.stars = n; redraw(); } })), { x: r.left, y: r.bottom }); return true; }
    redraw(); return true;
  }
  if (act) {
    const a = act.dataset.catAct, picked = () => [...catState.sel].map(get).filter(Boolean);
    if (a === 'clear') { catState.sel.clear(); catState.selecting = false; redraw(); }
    else if (a === 'toTrip') { const n = addToTrip(picked()); catState.sel.clear(); catState.selecting = false; toast(t('hc.pick.added') + ` · ${n}`); redraw(); }
    else if (a === 'merge') mergeSheet(picked(), () => { catState.sel.clear(); catState.selecting = false; redraw(); });
    else if (a === 'fromTrips') { const um = unmatched(); const made = createMany(um.map((h) => ({ type: 'hotelcat', planId: 'agency', source: 'trip', name: h.name, ...(townOf(h.address) ? { city: townOf(h.address) } : {}), ...(h.stars ? { stars: h.stars } : {}), ...(h.address ? { address: h.address } : {}), ...(Number.isFinite(h.lat) && Number.isFinite(h.lng) ? { lat: h.lat, lng: h.lng } : {}) })));
      toast(t('hc.fromTripsDone', { n: made.length })); redraw(); }
    return true;
  }
  return false;
}
/** Selected catalogue entries → this trip's hotels (place data only; skips ones the trip already has). Returns how many were added. */
function addToTrip(entries) {
  const here = all('hotel'), cities = cityList(), fresh = entries.filter((c) => !here.some((h) => sameStay(h, c, cities)));
  if (!fresh.length) return 0;
  createMany(fresh.map((c, i) => ({ type: 'hotel', ...tripHotelFields(c), stars: c.stars || 3, address: c.address || c.city || '', checkIn: '14:00', checkOut: '10:00', amenities: [], order: here.length + i })));
  return fresh.length;
}
function mergeSheet(picked, done) {
  if (picked.length < 2) return;
  const use = useMap(); let keeper = [...picked].sort((a, b) => (use.get(b.id)?.n || 0) - (use.get(a.id)?.n || 0) || a.name.length - b.name.length)[0].id;
  const s = sheet({ title: t('hc.merge'), sub: t('hc.merge.pick'), size: 'sm', className: 'hc-merge',
    body: `<div class="hc-pickk" role="radiogroup">${picked.map((c) => `<button type="button" class="set-row btnrow" role="radio" aria-checked="${c.id === keeper}" data-keep="${c.id}"><span class="set-ic">${icon(c.id === keeper ? 'check' : 'hotel')}</span><div class="set-t"><b>${esc(c.name)}</b><small>${esc([c.city, usedText(use.get(c.id), true)].filter(Boolean).join(' · '))}</small></div></button>`).join('')}</div><p class="hint">${esc(t('hc.merge.text'))}</p>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('hc.merge.ok'), kind: 'primary', onClick: () => go() }] });
  s.body.addEventListener('click', (e) => { const b = e.target.closest('[data-keep]'); if (!b) return; keeper = b.dataset.keep; s.body.querySelectorAll('[data-keep]').forEach((x) => { const on = x.dataset.keep === keeper; x.setAttribute('aria-checked', on); x.querySelector('.set-ic').innerHTML = icon(on ? 'check' : 'hotel'); }); });
  function go() {
    const k = picked.find((c) => c.id === keeper), losers = picked.filter((c) => c.id !== keeper), plan = mergePlan(k, losers, allTrips('hotel').filter(writable)); // archived trips are read-only: they follow the chain when read
    const pairs = [...(Object.keys(plan.keeperPatch).length ? [[k.id, plan.keeperPatch]] : []), ...plan.loserPatches, ...plan.repoint];
    // the app-wide undo journal leaves agency records out, so the merge keeps its own way back: the touched fields as they were
    const back = pairs.map(([id, patch]) => [id, Object.fromEntries(Object.keys(patch).map((f) => [f, get(id)?.[f] ?? '']))]), res = updateMany(pairs);
    toast(t('hc.merge.done', { name: k.name }), { action: t('common.undo'), ms: 8000, onAction: () => { updateMany(back); done?.(); } });
    done?.(); return res;
  }
}

// ---------------------------------------------------------------- "Dodaj hotel" (the sheet of Sobe)
export async function openHotelPicker({ onAdded } = {}) {
  const picked = new Map(); // key → { c } (catalogue entry) | { stay } (a row of the offline list)
  let q = '', place = '', staysRows = [], statusOffline = false;
  let st = { searchStays: async () => [], staysReady: async () => false, STAYS_ATTRIBUTION: FALLBACK_ATTR }; // the offline list loads in the background: the sheet opens at once
  stays().then((m) => { st = m; });
  const s = sheet({ title: t('hc.pick.title'), sub: t('hc.pick.sub', { n: tn('hc.count', live(catalog()).length) }), size: 'lg', className: 'hc-pick',
    body: `<label class="search big">${icon('search')}<input type="search" data-hc-q placeholder="${esc(t('hc.search'))}" aria-label="${esc(t('hc.search'))}" autocomplete="off"></label><div data-hc-body></div>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('hc.pick.add', { n: 0 }), kind: 'primary', onClick: () => addPicked() }] });
  const box = s.body.querySelector('[data-hc-body]'), addBtn = () => s.body.closest('.sheet')?.querySelector('.sheet-f .btn.primary');
  const row = (c, u, extra = {}) => { const k = c.id || extra.key, on = picked.has(k) || extra.inTrip; return `<button type="button" class="hc-pr ${on ? 'on' : ''}" data-hc-pick="${esc(k)}" aria-pressed="${!!on}" ${extra.inTrip ? 'disabled' : ''}><span class="hc-ck">${on ? icon('check') : ''}</span><span class="tx"><b>${esc(c.name)} <small class="hc-st">${stars(c.stars)}</small></b><small>${esc([c.city || c.town || '', extra.src === 'osm' ? t('hc.pick.osmRow') : usedText(u, true)].filter(Boolean).join(' · '))}</small></span></button>`; };
  function draw() {
    const cat = catalog(), use = useMap(), here = all('hotel'), sec = sections(cat, use, here, { q, place });
    const cities = cityList(), mine = (c) => here.some((h) => sameStay(h, c, cities));
    const sect = (title, list, ic = '') => (list.length ? `<section class="hc-sec"><h3>${ic}${esc(title)}</h3><div>${list.map((c) => row(c, use.get(c.id), { inTrip: mine(c) })).join('')}</div></section>` : '');
    const inTrip = sec.inTrip.length ? `<div class="hc-intrip"><span>${esc(t('hc.pick.inTrip'))}</span>${sec.inTrip.map((c) => `<span class="chip on">${icon('check')}${esc(c.name.replace(/^Hotel\s+/, ''))}</span>`).join('')}</div>` : '';
    const chips = sec.places.length ? `<div class="hc-places chips scroll-x">${sec.places.map((p) => `<button type="button" class="chip ${fold(place) === fold(p.place) ? 'on' : ''}" data-hc-place="${esc(p.place)}" aria-pressed="${fold(place) === fold(p.place)}">${icon('pin')}${esc(p.place)} <small>${p.n}</small></button>`).join('')}</div>` : '';
    const osm = staysRows.filter((r) => !cat.some((c) => c.osmId === r.id) && !live(cat).some((c) => key(c.name) === key(r.name) && (!c.city || !r.town || fold(c.city) === fold(r.town))));
    const results = q ? `${sect(t('hc.pick.results'), sec.results)}${osm.length ? `<section class="hc-sec"><h3>${esc(t('hc.pick.osm'))}</h3><div>${osm.map((r) => row({ name: r.name, stars: r.stars, town: r.town }, null, { key: `osm:${r.id}`, src: 'osm' })).join('')}</div></section><p class="hint hc-attr">${esc(st.STAYS_ATTRIBUTION || FALLBACK_ATTR)}</p>` : ''}${!sec.results.length && !osm.length ? `<p class="hint">${esc(statusOffline ? t('hc.pick.noList') : t('hc.pick.none'))}</p>` : ''}` : `${sect(t('hc.pick.recent'), sec.recent, icon('clock'))}${sect(t('hc.pick.fav'), sec.favorites, icon('star'))}${!sec.recent.length && !sec.favorites.length ? `<p class="hint">${esc(cat.length ? t('hc.pick.nothing') : t('hc.empty'))}</p>` : ''}`;
    box.innerHTML = `${inTrip}${chips}${results}<button type="button" class="hc-web" data-hc-act="web">${icon('globe')}<span><b>${esc(t('hc.pick.web'))}</b><small>${esc(t('hc.pick.webSub'))}</small></span>${icon('chevR')}</button><button type="button" class="hc-manual" data-hc-act="manual">${icon('plus')}${esc(t('hc.pick.manual'))}</button>`;
    const b = addBtn(); if (b) { b.textContent = picked.size ? tn('hc.pick.addN', picked.size) : t('hc.pick.add0'); b.disabled = !picked.size; }
  }
  draw();
  let timer = 0;
  s.body.addEventListener('input', (e) => {
    if (!e.target.matches('[data-hc-q]')) return; q = e.target.value; draw();
    clearTimeout(timer); timer = setTimeout(async () => { // the offline list answers after a pause (it loads on demand)
      if (q.trim().length < 2) { staysRows = []; return draw(); }
      try { const m = await stays(); st = m; statusOffline = !(await m.staysReady()); staysRows = await m.searchStays(q, { limit: 12 }); } catch { staysRows = []; }
      draw();
    }, 180);
  });
  s.body.addEventListener('click', (e) => {
    const pk = e.target.closest('[data-hc-pick]'), pl = e.target.closest('[data-hc-place]'), act = e.target.closest('[data-hc-act]');
    if (pk) { const k = pk.dataset.hcPick; if (picked.has(k)) picked.delete(k); else picked.set(k, k.startsWith('osm:') ? { stay: staysRows.find((r) => `osm:${r.id}` === k) } : { c: get(k) }); draw(); }
    else if (pl) { place = fold(place) === fold(pl.dataset.hcPlace) ? '' : pl.dataset.hcPlace; draw(); }
    else if (act?.dataset.hcAct === 'web') { const name = q.trim() || ''; hotelWeb({ name, address: '', current: {}, isNew: true, apply: async (take) => { const e0 = { name, source: 'web', ...(take.address ? { address: String(take.address).slice(0, 120) } : {}), ...(take.stars ? { stars: take.stars } : {}), ...(take.phone ? { phone: take.phone } : {}), ...(take.email ? { email: take.email } : {}), ...(take.location ? { lat: take.location.lat, lng: take.location.lng } : {}) }; const c = create('hotelcat', { ...e0, planId: 'agency' }); addToTrip([c]); s.close(); toast(t('hc.pick.added')); onAdded?.(); } }); }
    else if (act?.dataset.hcAct === 'manual') { s.close(); import('./profiles.js').then((m) => m.openProfile('hotelcat', (h) => { location.hash = h; }, (c) => { if (c) { addToTrip([c]); onAdded?.(); } })); }
  });
  function addPicked() {
    const entries = [];
    for (const v of picked.values()) entries.push(v.c || create('hotelcat', { ...entryFromStay(v.stay), planId: 'agency' }));
    const n = addToTrip(entries.filter(Boolean)); toast(`${t('hc.pick.added')} · ${n}`); onAdded?.(); return true;
  }
  s.body.querySelector('[data-hc-q]')?.focus();
  return s;
}
setAddHotel(() => openHotelPicker());

/** Long-press a row (touch) → selection mode with that row selected. Returns true when the next click must be swallowed (it belongs to the press). */
let pressTimer = 0, pressed = false, pressAt = [0, 0];
export function catPress(e, redraw) {
  if (e.type === 'pointerdown') {
    clearTimeout(pressTimer); pressed = false;
    const row = e.pointerType !== 'mouse' && layout() !== 'desktop' && e.target.closest('[data-cat-row]');
    if (!row || e.target.closest('[data-cat-fav],[data-cat-sel],[data-cat-add]')) return false;
    const id = row.dataset.catRow; pressAt = [e.clientX, e.clientY];
    pressTimer = setTimeout(() => { pressed = true; catState.selecting = true; catState.sel.add(id); try { navigator.vibrate?.(15); } catch { /* not everywhere */ } redraw(); }, 450);
    return false;
  }
  if (e.type === 'pointermove' && Math.hypot(e.clientX - pressAt[0], e.clientY - pressAt[1]) < 10) return false; // finger jitter is not a scroll
  if (e.type === 'pointerup' || e.type === 'pointercancel' || e.type === 'pointermove' || e.type === 'scroll') { if (e.type !== 'pointerup' || !pressed) clearTimeout(pressTimer); return false; }
  if (e.type === 'click' && pressed) { pressed = false; e.stopPropagation(); e.preventDefault(); return true; }
  return false;
}
