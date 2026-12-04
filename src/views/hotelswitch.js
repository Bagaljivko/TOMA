// Sobe — the adaptive hotel switch (user: "ok go with the hotel mockups"; design: docs/design-handoff/hotels).
//  · 1 hotel: no switch (a plain line in the header).  · 2–5 hotels: chips "Palisad 68/76" with a red / amber dot when something is wrong;
//    hotels without rooms come last and muted under "Još bez soba (n)"; "+ Dodaj hotel".
//  · 6 or more: ONE chip "Palisad · 3 od 12 ▾" and a "3 sa problemom" shortcut → a sheet with a search, "Sa problemom" first, then grouped by place.
//  · desktop (left pane): up to 4 hotels as photo cards, more as a compact list with a search above it.
// The functions only draw; rooms.js owns the state. ctx = { hotels, load(id)→{taken,cap,rooms}, bad(id)→{err,warn,unseated} }.
import { t, tn } from '../i18n.js';
import { esc, icon, sheet } from '../ui.js';

export const CHIPS_MAX = 5; // 2–5 hotels: chips; 6+: one chip + sheet
export const CARDS_MAX = 4; // desktop: up to 4 cards, more = list with search
const short = (h) => String(h.name || '').replace(/^Hotel\s+/, '');
const fold = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'dj');
const place = (h) => h.city || String(h.address || '').split(',').pop().trim() || '';
const problems = (b) => b.err + b.warn + b.unseated;
const dot = (b) => (b.err ? '<i class="hs-dot err" aria-hidden="true"></i>' : b.warn || b.unseated ? '<i class="hs-dot warn" aria-hidden="true"></i>' : '');
export const splitHotels = (ctx) => ({ withRooms: ctx.hotels.filter((h) => ctx.load(h.id).rooms > 0), empty: ctx.hotels.filter((h) => ctx.load(h.id).rooms === 0) });
export const problemHotels = (ctx) => ctx.hotels.filter((h) => problems(ctx.bad(h.id)) > 0);
const detail = (h, ctx) => {
  const b = ctx.bad(h.id), l = ctx.load(h.id);
  return [place(h), l.rooms === 0 && t('hs.noRoomsRow'), b.err && tn('hs.err', b.err), b.warn && tn('hs.warn', b.warn), b.unseated && t('hs.unseated', { n: b.unseated })].filter(Boolean).join(' · ');
};
const aria = (h, ctx) => { const l = ctx.load(h.id); return [t('rooms.hotelN', { n: h.name }).replace(/^Hotel Hotel/, 'Hotel'), l.rooms ? t('hs.beds', { a: l.taken, b: l.cap }) : t('hs.noRoomsRow'), detail(h, ctx)].filter(Boolean).join(', '); };

/** The row under the header (phone and tablet). */
export function switchHtml(ctx, hotelId) {
  const hs = ctx.hotels;
  if (hs.length < 2) return `<div class="hs-solo"><button type="button" class="hs-add" data-hs="add">${icon('plus')}<span>${esc(t('hs.add'))}</span></button></div>`; // one hotel: no switch, only the way to add the next one
  const cur = hs.find((h) => h.id === hotelId) || hs[0], idx = hs.indexOf(cur) + 1;
  if (hs.length > CHIPS_MAX) {
    const bad = problemHotels(ctx);
    return `<div class="hs-row hs-many"><button type="button" class="hs-one" data-hs="sheet" aria-haspopup="dialog" aria-label="${esc(t('hs.pickAria', { n: cur.name }))}">${icon('hotel')}<b>${esc(short(cur))}</b><span>${esc(t('hs.of', { a: idx, n: hs.length }))}</span>${icon('chevD')}</button>
      ${bad.length ? `<button type="button" class="hs-prob" data-hs="problems">${dot({ err: bad.some((h) => ctx.bad(h.id).err), warn: 1, unseated: 0 })}<span>${esc(t('hs.problems', { n: bad.length }))}</span></button>` : ''}</div>`;
  }
  const { withRooms, empty } = splitHotels(ctx);
  const chip = (h, muted) => { const l = ctx.load(h.id), on = h.id === cur.id; return `<button type="button" class="hs-chip ${on ? 'on' : ''} ${muted ? 'muted' : ''}" aria-pressed="${on}" data-hotel="${h.id}" aria-label="${esc(aria(h, ctx))}" title="${esc(h.name)}">${dot(ctx.bad(h.id))}<b>${esc(short(h))}</b>${l.rooms ? `<small>${l.taken}/${l.cap}</small>` : ''}</button>`; };
  return `<div class="hs-row" role="group" aria-label="${esc(t('rooms.hotels'))}">${withRooms.map((h) => chip(h, false)).join('')}${empty.length ? `<span class="hs-lbl">${esc(t('hs.noRooms', { n: empty.length }))}</span>${empty.map((h) => chip(h, true)).join('')}` : ''}<button type="button" class="hs-add" data-hs="add">${icon('plus')}<span>${esc(t('hs.add'))}</span></button></div>`;
}
const itemHtml = (h, ctx, cur) => { const l = ctx.load(h.id), on = h.id === cur; return `<button type="button" class="hs-item ${on ? 'on' : ''} ${l.rooms ? '' : 'muted'}" data-hotel="${h.id}" aria-current="${on}" aria-label="${esc(aria(h, ctx))}"><span class="hs-ck">${icon(on ? 'check' : 'hotel')}</span><span class="tx"><b>${esc(h.name)}</b><small>${esc(detail(h, ctx))}</small></span>${l.rooms ? `<span class="hs-n">${l.taken}/${l.cap}</span>` : ''}${dot(ctx.bad(h.id))}</button>`; };
/** Search + sections: "Sa problemom" first, then one group per place (a hotel without rooms stays in its place, muted). */
export function listHtml(ctx, cur, q = '') {
  const f = fold(q.trim()), hit = (h) => !f || fold(h.name).includes(f) || fold(place(h)).includes(f);
  const bad = ctx.hotels.filter((h) => problems(ctx.bad(h.id)) > 0 && hit(h)), badIds = new Set(bad.map((h) => h.id));
  const rest = ctx.hotels.filter((h) => !badIds.has(h.id) && hit(h)), byPlace = new Map();
  rest.forEach((h) => { const p = place(h) || '—'; (byPlace.get(p) || byPlace.set(p, []).get(p)).push(h); });
  const sec = (title, list, cls = '') => `<section class="hs-sec ${cls}"><h3>${esc(title)}<em>${list.length}</em></h3><div>${list.map((h) => itemHtml(h, ctx, cur)).join('')}</div></section>`;
  const out = [bad.length ? sec(t('hs.secProblem'), bad, 'bad') : '', ...[...byPlace.entries()].sort((a, b) => a[0].localeCompare(b[0], 'sr')).map(([p, l]) => sec(p, l))].join('');
  return out || `<p class="hint hs-none">${esc(t('hs.none'))}</p>`;
}
/** Desktop left pane: ≤4 photo cards (rooms.js draws them), more = a compact list with a search above. */
let deskQ = ''; // the desktop list keeps its search while the screen redraws (sync, another tab)
export function deskListHtml(ctx, cur) {
  return `<div class="hs-desk"><label class="search">${icon('search')}<input type="search" data-hs-q value="${esc(deskQ)}" placeholder="${esc(t('hs.search'))}" aria-label="${esc(t('hs.search'))}" autocomplete="off"></label><div class="hs-lst" data-hs-list>${listHtml(ctx, cur, deskQ)}</div><button type="button" class="hs-add wide" data-hs="add">${icon('plus')}<span>${esc(t('hs.add'))}</span></button></div>`;
}
export function bindSearch(box, ctx, getCur, remember = false) {
  box.addEventListener('input', (e) => { if (!e.target.matches('[data-hs-q]')) return; if (remember) deskQ = e.target.value; box.querySelector('[data-hs-list]').innerHTML = listHtml(ctx(), getCur(), e.target.value); });
}
/** The sheet of the 6+ switch. */
export function hotelPickSheet(ctx, cur, { onPick, onAdd, onlyProblems = false }) {
  const c = ctx(), used = c.hotels.reduce((s, h) => s + c.load(h.id).taken, 0), beds = c.hotels.reduce((s, h) => s + c.load(h.id).cap, 0);
  const s = sheet({ title: t('hs.title'), sub: `${tn('hs.count', c.hotels.length)} · ${t('hs.beds', { a: used, b: beds })}`, size: 'md', className: 'hs-sheet',
    body: `<label class="search big">${icon('search')}<input type="search" data-hs-q placeholder="${esc(t('hs.search'))}" aria-label="${esc(t('hs.search'))}" autocomplete="off"></label><div class="hs-lst" data-hs-list>${listHtml(c, cur)}</div>`,
    actions: [{ label: t('hs.add'), kind: 'ghost', onClick: () => { onAdd?.(); } }, { label: t('common.close'), kind: 'primary' }] });
  if (onlyProblems) s.body.querySelector('[data-hs-list] .hs-sec.bad')?.scrollIntoView({ block: 'start' });
  bindSearch(s.body, ctx, () => cur);
  s.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-hotel]'); if (!b) return;
    if (!ctx().hotels.some((h) => h.id === b.dataset.hotel)) { s.body.querySelector('[data-hs-list]').innerHTML = listHtml(ctx(), cur, s.body.querySelector('[data-hs-q]').value); return; } // that hotel was removed meanwhile
    s.close(); onPick(b.dataset.hotel);
  });
  return s;
}
