// Rute — map with one colour per vehicle, numbered stops, stop list with ETAs and load, plan summary.
// Desktop: vehicles + stops | map | groups + unserved (resizable). Tablet: list | map. Phone: map + draggable sheet.
import { all, get, update, undoTop, local, isSample, currentTrip } from '../store.js';
import { markOut } from '../demomark.js';
import { t, tn } from '../i18n.js';
import { esc, icon, fmtNum, fmtClock, fmtDur, fmtDate, fullName, layout, sheet, menu, bindMenu, toast, resizer, isTyping, haptic, sheetOpen, meBtn, closeTopSheet } from '../ui.js';
import { openPreview } from '../preview.js';
import { planSummary, vehicleColor, groupColor, unservedReason } from '../model.js';
import { loadLeaflet, addBaseMap } from '../map.js';
import { driverOf } from '../schema.js';
import { propose, apply, pathKm } from '../optimize.js';
import { navItems, navigate, navBtn } from './navui.js';
import { shareButton, nativeShare, copyForViber } from './sendhelp.js';
import { driverPackage, encodePkg, viewerUrl, pkgSig, demoPkg } from '../share.js';
import { isChange, sentPatch } from '../changes.js';
import { go } from '../nav.js';
import { tripDays, tripInfo, returnInfo, backOrderOk, parseClock } from '../days.js';
import { lockOf, lockTag, lockBtn, lockSheet } from './locksui.js';
import { statusTagHtml, statusPlannerSheet } from './statusui.js';
const calmScroll = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'); // scrolling respects the reduced-motion setting
import { daysHtml, daySub, freeHtml, returnEmptyHtml, returnNotesHtml, returnFootHtml, makeReturn, remakeReturn, setReturnStart, changeVehicleSheet, tripHtml, tripSheet } from './daysui.js';

/** A hotel or place without its map pin yet (plan 1.3/1.4) is listed but never drawn — Leaflet refuses an empty location. */
const hasLoc = (p) => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

let dragPax = null;
let hooked = false, root, app, map = null, layers = null, sel = local.get('rt-sel', null), tab = 'vehicles', snap = 'peek', sum = null, focusStop = null;
// the trip day by day (plan 6.4): which day is on screen and what it holds
let dayI = 0, days = [], day = null, mode = 'out', trip = null, ret = null, fitKey = '';
const hasRoutes = () => mode === 'out' || (mode === 'back' && ret?.made); // a day shown as vehicles + stops
const isBack = (r) => r.route.kind === 'back';

const view = {
  id: 'rute',
  mount(el, ctx) {
    root = el; app = ctx;
    if (map) { map.remove(); map = null; }
    el.innerHTML = `
      <header class="vh">
        <div class="vh-t"><h1>${esc(t('nav.routes'))}</h1><p class="sub" data-slot="sub"></p></div>
        <div class="days" data-slot="days"></div>
        <div class="vh-a">
          <button type="button" class="btn icon-only-phone" data-act="fit" title="${esc(t('routes.fit'))} (F)">${icon('fit')}<span>${esc(t('routes.fit'))}</span></button>
          <button type="button" class="btn primary" data-act="optimize" title="${esc(t('routes.optimize'))} (O)">${icon('spark')}<span>${esc(t('routes.optimize'))}</span></button>
          ${meBtn()}
        </div>
      </header>
      <div class="kpis" data-slot="kpis"></div>
      <div class="panes">
        <aside class="pane side" data-pane="left"><div class="pane-scroll" data-slot="left"></div></aside>
        <div class="gutter" data-g="left"></div>
        <div class="pane map-pane"><div class="map" id="routeMap" aria-label="${esc(t('routes.map'))}"></div><div class="map-chips" data-slot="chips"></div></div>
        <div class="gutter" data-g="right"></div>
        <aside class="pane side" data-pane="right"><div class="pane-scroll" data-slot="right"></div></aside>
      </div>
      <section class="psheet" data-snap="peek" aria-label="${esc(t('routes.list'))}">
        <div class="psheet-h"><div class="sheet-grab"></div><div class="kpis compact" data-slot="kpis2"></div>
          <div class="tabs" role="tablist" data-slot="tabs"></div></div>
        <div class="psheet-b" data-slot="phone"></div>
      </section>`;
    resizer(el.querySelector('[data-g=left]'), el.querySelector('[data-pane=left]'), { key: 'routes-left', min: 300, max: 560, fallback: 380 });
    resizer(el.querySelector('[data-g=right]'), el.querySelector('[data-pane=right]'), { key: 'routes-right', min: 240, max: 480, dir: -1, fallback: 300 });
    if (!hooked) { hooked = true; addEventListener('pane-resize', () => map?.invalidateSize()); }
    el.addEventListener('click', onClick);
    el.addEventListener('change', (e) => { if (e.target.matches('[data-ret-restart]')) { if (!setReturnStart(e.target.value)) { e.target.classList.add('bad'); toast(t('day.badTime')); } } });
    el.addEventListener('input', (e) => { if (e.target.matches('[data-ret-start], [data-ret-restart]')) e.target.classList.remove('bad'); });
    // desktop: drag an unserved traveler onto a vehicle card (the same rule as the "assign" menu: the vehicle must stop at the traveler's pickup)
    el.addEventListener('dragstart', (e) => { const n = e.target.closest?.('[data-pax][draggable]'); if (!n) return; e.dataTransfer.setData('text/plain', n.dataset.pax); e.dataTransfer.effectAllowed = 'move'; dragPax = n.dataset.pax; el.classList.add('dragging-pax'); });
    el.addEventListener('dragend', () => { dragPax = null; el.classList.remove('dragging-pax'); el.querySelectorAll('.vcard.drop').forEach((x) => x.classList.remove('drop')); });
    el.addEventListener('dragover', (e) => { const v = dragPax && e.target.closest?.('.vcard[data-veh]'); if (!v) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; el.querySelectorAll('.vcard.drop').forEach((x) => x !== v && x.classList.remove('drop')); v.classList.add('drop'); });
    el.addEventListener('drop', (e) => { const v = dragPax && e.target.closest?.('.vcard[data-veh]'); if (!v) return; e.preventDefault(); const p = get(dragPax); dragPax = null; el.classList.remove('dragging-pax'); v.classList.remove('drop'); if (p) assignTo(p, v.dataset.veh); });
    bindMenu(el, '[data-veh]', vehicleMenu, (n) => get(n.dataset.veh)?.name);
    bindMenu(el, '[data-stop]', stopMenu, (n) => stopOf(n)?.place?.name);
    bindMenu(el, '[data-pax]', paxMenu, (n) => fullName(get(n.dataset.pax) || {}));
    phoneSheet(el.querySelector('.psheet'));
  },
  async show(params, query) {
    const d = query?.get('d'); // Pregled › Program po danima opens a day
    if (d != null && /^\d+$/.test(d)) { dayI = +d; sel = null; focusStop = null; history.replaceState(null, '', '#/rute'); if (layout() === 'phone' && snap === 'peek') snap = 'half'; }
    this.render(); sheetBox();
    if (d != null) root.querySelector('.psheet').dataset.snap = snap;
    if (query?.get('o')) { history.replaceState(null, '', '#/rute'); if (dayI) { dayI = 0; sel = null; focusStop = null; this.render(); } requestAnimationFrame(() => optimize()); } // from an import: straight to the proposal — on the departure day, whichever day was open last
    if (query?.get('send') === '1') { history.replaceState(null, '', '#/rute'); const v = all('vehicle').sort((x, y) => (x.order ?? 0) - (y.order ?? 0))[0]; if (v) requestAnimationFrame(() => sendSheet(v.id)); } // the screen guide → "Otvori u TOMI" on the driver's link (first vehicle)
    await initMap();
    if (!view.skipped) requestAnimationFrame(() => map?.invalidateSize()); // a visit that kept the drawing has the same window size: nothing to re-measure
  },
  render() {
    if (!root) return;
    days = tripDays();
    if (dayI >= days.length) dayI = 0;
    day = days[dayI] || null; mode = day?.kind || 'out';
    trip = mode === 'trip' ? tripInfo(day.trip) : null; ret = mode === 'back' ? returnInfo() : null;
    const out = planSummary();
    sum = mode === 'out' ? out
      : mode === 'back' && ret.made ? { ...out, routes: ret.routes, unserved: [], km: ret.routes.reduce((x, r) => x + r.km, 0), driveMin: ret.routes.reduce((x, r) => x + r.minutes, 0), lastArrival: ret.end, firstStart: ret.start, used: ret.routes.filter((r) => r.riders.length).length, seats: ret.routes.reduce((x, r) => x + (r.vehicle?.seats || 0), 0), served: ret.routes.reduce((x, r) => x + r.riders.length, 0) }
        : { ...out, routes: [], unserved: [] };
    if (sel && !sum.routes.some((r) => r.vehicle?.id === sel)) sel = null;
    const plan = all('plan')[0];
    root.classList.toggle('has-days', days.length > 1); root.dataset.mode = mode;
    root.querySelector('[data-slot=days]').innerHTML = daysHtml(days, dayI);
    root.querySelector('[data-slot=sub]').textContent = days.length > 1 ? daySub(day) : plan ? [plan.date && fmtDate(plan.date), plan.name].filter(Boolean).join(' · ') : '';
    const ob = root.querySelector('[data-act=optimize]'); ob.disabled = mode !== 'out'; ob.title = mode === 'out' ? `${t('routes.optimize')} (O)` : t('day.onlyOut');
    const showKpis = hasRoutes() || mode === 'trip';
    root.querySelector('[data-slot=kpis]').hidden = !showKpis; root.querySelector('[data-slot=kpis2]').hidden = !showKpis; root.querySelector('[data-slot=tabs]').hidden = !hasRoutes();
    root.querySelector('[data-slot=kpis]').innerHTML = showKpis ? kpis() : '';
    root.querySelector('[data-slot=kpis2]').innerHTML = showKpis ? kpis(true) : '';
    root.querySelector('[data-slot=chips]').innerHTML = hasRoutes() ? chips() : '';
    root.querySelector('[data-slot=tabs]').innerHTML = [['vehicles', t('routes.tab.vehicles')], ['stops', t('routes.tab.stops')], ['groups', t('routes.tab.groups')]].map(([k, l]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-tab="${k}">${esc(l)}${k === 'groups' && sum.unserved.length ? ` <i class="dot-badge">${sum.unserved.length}</i>` : ''}</button>`).join('');
    const ph = layout() === 'phone';
    const other = hasRoutes() ? '' : mode === 'trip' ? tripHtml(trip) : mode === 'back' ? returnEmptyHtml() : freeHtml(day); // a day that is not vehicles + stops
    const notes = mode === 'back' && ret.made ? returnNotesHtml(ret) : '', foot = mode === 'back' && ret.made ? returnFootHtml(ret) : '';
    root.querySelector('[data-slot=left]').innerHTML = ph ? '' : other || notes + vehiclesHtml() + stopsHtml() + foot;
    root.querySelector('[data-slot=right]').innerHTML = ph || !hasRoutes() ? '' : groupsHtml();
    root.querySelector('[data-slot=phone]').innerHTML = !ph ? '' : other || (tab === 'vehicles' ? notes + vehiclesHtml() + foot : tab === 'stops' ? stopsHtml() + foot : groupsHtml());
    // a day without groups on the right gives that room to the map; a day whose drawing changed is brought into view
    const noRight = !ph && !hasRoutes(), was = root.classList.contains('no-right');
    root.classList.toggle('no-right', noRight);
    const key = [dayI, mode, trip?.leg.id || '', trip?.path.length || 0, ret?.made ? ret.routes.length : -1].join('|');
    drawMap();
    if (key !== fitKey || noRight !== was) { const first = fitKey === ''; fitKey = key; if (!first) requestAnimationFrame(() => { map?.invalidateSize(); fit(false); }); }
    if (focusStop) { root.querySelector(`[data-stop="${focusStop}"]`)?.scrollIntoView({ block: 'nearest' }); }
    // many days: the chosen one is brought into view — last, once the header (title line, buttons) has its final widths
    const seg = root.querySelector('.dy-seg'), on = seg?.querySelector('.on');
    if (on && seg.scrollWidth > seg.clientWidth) { const sr = seg.getBoundingClientRect(), or = on.getBoundingClientRect(); seg.scrollLeft = Math.max(0, or.left - sr.left + seg.scrollLeft - (sr.width - or.width) / 2); }
  },
  layoutChanged() { this.render(); sheetBox(); requestAnimationFrame(() => map?.invalidateSize()); },
  keys(e) {
    if (isTyping(e) || e.metaKey || e.ctrlKey) return false;
    if (e.altKey) { // Alt ↑ / Alt ↓ move the selected stop (the menu shows these keys)
      if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false;
      const node = root.querySelector('.stop.focus') || document.activeElement?.closest?.('[data-stop]'); if (!node) return false;
      const it = stopMenu(node).find((x) => x.hint === (e.key === 'ArrowUp' ? 'Alt ↑' : 'Alt ↓'));
      if (it && !it.disabled) it.onClick();
      return true;
    }
    const ids = sum?.routes.map((r) => r.vehicle.id) || [];
    if (e.key === ']') { select(ids[(ids.indexOf(sel) + 1) % ids.length]); return true; }
    if (e.key === '[') { select(ids[(ids.indexOf(sel) - 1 + ids.length) % ids.length] || ids.at(-1)); return true; }
    if (e.key === 'f' || e.key === 'F') { fit(); return true; }
    if (e.key === 'o' || e.key === 'O') { if (mode === 'out') optimize(); return true; }
    if (e.key === 'Escape' && sel) { select(null); return true; }
    return false;
  },
};

// ---------------- html ----------------
function kpis(compact = false) {
  const s = sum;
  const items = mode === 'trip' ? [
    ['route', t('routes.kpi.km'), `${fmtNum(Math.round(trip.km))} km`],
    ['clock', t('routes.kpi.time'), fmtDur(trip.driveMin), `${fmtClock(trip.start)}–${fmtClock(trip.back)}`],
    ['bus', t('routes.kpi.vehicles'), `${trip.vehicles.length} / ${s.vehicles.length}`, t('routes.kpi.seats', { n: trip.seats })],
    ['users', t('routes.kpi.pax'), `${trip.pax} / ${trip.seats}`, '', trip.short ? 'bad' : ''],
  ] : [
    ['route', t('routes.kpi.km'), `${fmtNum(s.km)} km`],
    ['clock', t('routes.kpi.time'), fmtDur(s.driveMin), t('routes.kpi.lastArrival', { time: fmtClock(s.lastArrival) })],
    ['bus', t('routes.kpi.vehicles'), `${s.used} / ${s.vehicles.length}`, t('routes.kpi.seats', { n: s.seats })],
    ['users', t('routes.kpi.pax'), `${s.served} / ${s.pax.length}`],
    ...(mode === 'out' ? [['warn', t('routes.kpi.unserved'), String(s.unserved.length), '', s.unserved.length ? 'bad' : 'good', 'unserved']] : []),
  ];
  return items.map(([ic, label, val, hint, tone = '', act = '']) => `<${act ? 'button type="button" data-act="' + act + '"' : 'div'} class="kpi ${tone}">${compact ? '' : `<span class="kpi-ic">${icon(ic)}</span>`}<span class="kpi-t"><small>${esc(label)}</small><b>${esc(val)}</b>${hint && !compact ? `<em>${esc(hint)}</em>` : ''}</span></${act ? 'button' : 'div'}>`).join('');
}
function chips() {
  return `<button type="button" class="chip ${!sel ? 'on' : ''}" data-sel="">${esc(t('routes.all'))}</button>` + sum.routes.map((r) => `<button type="button" class="chip ${sel === r.vehicle.id ? 'on' : ''}" data-sel="${r.vehicle.id}" style="--c:${vehicleColor(r.vehicle)}"><i class="sw"></i>${esc(shortName(r.vehicle))}</button>`).join('');
}
const shortName = (v) => `V${(v.order ?? 0) + 1}`;
function loadBar(load, seats) {
  const pct = Math.min(100, (load / Math.max(1, seats)) * 100);
  return `<span class="load ${load > seats ? 'over' : ''}"><span style="width:${pct}%"></span></span>`;
}
function vehiclesHtml() {
  const unused = sum.vehicles.filter((v) => !sum.routes.some((r) => r.vehicle.id === v.id && r.riders.length));
  const locks = mode === 'out'; // locks belong to the departure day — the one Optimizuj works on
  const wrap = (v, card) => (locks ? `<div class="vrow">${card}${lockBtn(v)}</div>` : card);
  return `<div class="sec"><div class="sec-h"><h2>${esc(t('routes.vehicles'))}</h2><span class="muted">${esc(t('routes.vehiclesUsed', { n: sum.used, of: sum.vehicles.length }))}</span></div>
    <div class="list">${sum.routes.map((r) => {
      const v = r.vehicle, c = vehicleColor(v);
      return wrap(v, `<button type="button" class="vcard ${sel === v.id ? 'on' : ''}" data-veh="${v.id}" style="--c:${c}">
        <span class="vbadge">${esc(shortName(v))}</span>
        <span class="vmain"><b>${esc(v.name)}</b><small>${esc(v.plate)} · ${esc(driverOf(v)?.name || '—')}</small>
          <span class="vstats"><span>${icon('route')}${fmtNum(r.km)} km</span><span>${icon('clock')}${fmtClock(r.start)}–${fmtClock(r.end)}</span><span>${icon('pin')}${r.stops.length}</span>${locks ? lockTag(lockOf(v)) : ''}${statusTagHtml({ vehicleId: v.id, dir: mode === 'back' ? 'back' : 'out' })}</span></span>
        <span class="vload"><b>${r.maxLoad}<small>/${v.seats}</small></b>${loadBar(r.maxLoad, v.seats)}</span>
      </button>`);
    }).join('')}
    ${unused.map((v) => wrap(v, `<button type="button" class="vcard idle" data-veh="${v.id}" style="--c:${vehicleColor(v)}"><span class="vbadge">${esc(shortName(v))}</span><span class="vmain"><b>${esc(v.name)}</b><small>${esc(v.plate)} · ${esc(t('routes.reserve'))}</small>${locks && lockOf(v) ? `<span class="vstats">${lockTag(lockOf(v))}</span>` : ''}</span><span class="vload"><b>0<small>/${v.seats}</small></b>${loadBar(0, v.seats)}</span></button>`)).join('')}</div></div>`;
}
function stopsHtml() {
  const list = sel ? sum.routes.filter((r) => r.vehicle.id === sel) : sum.routes;
  if (!list.length) return '';
  return list.map((r) => {
    const v = r.vehicle, c = vehicleColor(v), back = isBack(r);
    const sub = (s, i) => (s.kind === 'rest' ? t('routes.restMin', { n: 25 }) : !back ? (s.kind === 'drop' ? t('routes.arrival') : t('routes.departs', { time: fmtClock(s.depart) }))
      : s.kind === 'pickup' ? t('routes.departs', { time: fmtClock(s.depart) }) : i === r.stops.length - 1 ? t('routes.arrival') : tn('day.getOff', s.drop.length));
    return `<div class="sec stops ${back ? 'dy-backlist' : ''}" style="--c:${c}"><div class="sec-h"><h2><i class="sw"></i>${esc(back && sel ? t('day.backOf', { v: v.name }) : sel ? t('routes.stopsOf', { v: v.name }) : `${shortName(v)} · ${v.name}`)}</h2><span class="muted">${fmtNum(r.km)} km · ${fmtDur(r.minutes)}</span><button type="button" class="btn small" data-send="${v.id}" ${back ? `data-leg="${r.route.id}"` : ''}>${icon('link')}<span>${esc(t('drv.send'))}</span></button></div>
      <ol class="stoplist">${r.stops.map((s, i) => `<li class="stop ${back ? (s.kind === 'pickup' ? 'drop' : s.kind === 'drop' ? 'pickup' : s.kind) : s.kind} ${focusStop === `${r.route.id}:${s.n}` ? 'focus' : ''}" data-stop="${r.route.id}:${s.n}" tabindex="0">
        <span class="spin-n">${s.kind === 'rest' ? icon('coffee') : pinNo(r, s) || icon('hotel')}</span>
        <span class="smain"><b>${esc(s.place.name)}</b><small>${esc(s.place.city || s.place.address || '')}${s.leg ? ` · ${fmtNum(s.leg)} km` : ''}</small></span>
        <span class="seta"><b>${fmtClock(s.arrive)}</b><small>${esc(sub(s, i))}</small></span>
        ${navBtn(`data-nav-stop="${r.route.id}:${s.n}"`)}
        <span class="sflow">${s.board.length ? `<em class="up">+${s.board.length}</em>` : ''}${s.drop.length ? `<em class="down">−${s.drop.length}</em>` : ''}${!s.board.length && !s.drop.length ? '<em class="none">·</em>' : ''}</span>
        <span class="sload" title="${esc(t('routes.loadAfter'))}"><b>${s.load}/${v.seats}</b>${loadBar(s.load, v.seats)}</span>
      </li>`).join('')}</ol></div>`;
  }).join('');
}
/** The number on a stop: its place in line on the way out; on the way home the drop-offs are counted (the hotel has its own sign). 0 = no number. */
function pinNo(r, s) {
  if (!isBack(r)) return s.kind === 'drop' ? 0 : s.n;
  return s.kind === 'drop' ? r.stops.filter((x) => x.kind === 'drop' && x.n <= s.n).length : 0;
}
function groupsHtml() {
  const groups = all('group');
  return `${sum.unserved.length ? `<div class="sec"><div class="sec-h"><h2 class="bad">${icon('warn')}${esc(t('routes.unservedTitle'))}</h2><span class="muted">${sum.unserved.length}</span></div>
    <p class="hint">${esc(t('routes.unservedHint'))}</p>
    <div class="list">${sum.unserved.map((p) => `<button type="button" class="prow" data-pax="${p.id}" ${layout() === 'desktop' ? 'draggable="true"' : ''}><span class="avatar">${esc(p.firstName[0] + p.lastName[0])}</span><span class="pmain"><b>${esc(fullName(p))}</b><small><em class="why" data-why="${unservedReason(p)}">${esc(t('routes.why.' + unservedReason(p)))}</em> · ${esc(get(p.groupId)?.name || '')}</small></span>${icon('chevR', 'dim')}</button>`).join('')}</div></div>` : ''}
    <div class="sec"><div class="sec-h"><h2>${esc(t('routes.groups'))}</h2></div><div class="list">${groups.map((g) => {
      const pax = sum.pax.filter((p) => p.groupId === g.id);
      const vs = [...new Set(pax.map((p) => p.vehicleId).filter(Boolean))].map(get).filter(Boolean);
      return `<button type="button" class="grow" data-group="${g.id}" style="--c:${groupColor(g)}"><i class="sw"></i><span class="gmain"><b>${esc(g.name)}</b><small>${esc(tn('pax.count', pax.length))} · ${esc(get(g.hotelId)?.name || '')}</small></span><span class="vdots">${vs.map((v) => `<i style="--c:${vehicleColor(v)}" title="${esc(v.name)}">${esc(shortName(v))}</i>`).join('')}</span></button>`;
    }).join('')}</div></div>`;
}

// ---------------- interactions ----------------
function stopOf(node) { const [rid, n] = node.dataset.stop.split(':'); const r = sum.routes.find((x) => x.route.id === rid); return r?.stops[+n - 1] && { ...r.stops[+n - 1], info: r }; }
function setDay(i) {
  if (i === dayI) return;
  const slide = layout() === 'phone' && snap === 'peek'; // the list comes up so the day's content shows
  dayI = i; sel = null; focusStop = null; if (slide) setSnap('half'); rerender(); fit();
  if (slide) setTimeout(() => fit(false), 320); // once the list has stopped sliding, fit above it
}
function select(id) { sel = id || null; local.set('rt-sel', sel); if (sel && layout() === 'phone' && tab === 'vehicles') tab = 'stops'; focusStop = null; rerender(); fit(); }
function rerender() { view.render(); }
function onClick(e) {
  const sb = e.target.closest('[data-send]');
  if (sb) { e.stopPropagation(); sendSheet(sb.dataset.send, sb.dataset.leg); return; }
  const db = e.target.closest('[data-day]');
  if (db) { setDay(+db.dataset.day); return; }
  const lb = e.target.closest('[data-lock]');
  if (lb) { e.stopPropagation(); lockSheet(get(lb.dataset.lock)); return; }
  const nb = e.target.closest('[data-nav-stop]');
  if (nb) { e.stopPropagation(); const st = stopOf(nb.closest('[data-stop]') || { dataset: { stop: nb.dataset.navStop } }); if (st) navigate(st.place); return; }
  const b = e.target.closest('[data-act],[data-sel],[data-veh],[data-stop],[data-tab],[data-pax],[data-group]');
  if (!b) return;
  if (b.dataset.act === 'fit') fit();
  else if (b.dataset.act === 'optimize') { if (mode === 'out') optimize(); }
  else if (b.dataset.act === 'addTrip') tripSheet({ date: b.dataset.date });
  else if (b.dataset.act === 'editTrip') tripSheet({ date: get(b.dataset.leg).date, leg: get(b.dataset.leg) });
  else if (b.dataset.act === 'makeReturn') {
    const inp = b.closest('[data-dy]').querySelector('[data-ret-start]'), start = parseClock(inp.value);
    if (!start) { inp.classList.add('bad'); toast(t('day.badTime')); return; }
    const n = makeReturn(start);
    toast(n ? tn('day.made', n) : t('day.noOut'));
  }
  else if (b.dataset.act === 'remakeReturn') remakeReturn();
  else if (b.dataset.act === 'unserved') { if (layout() === 'phone') { tab = 'groups'; setSnap('half'); rerender(); } else root.querySelector('[data-pane=right] .sec')?.scrollIntoView({ behavior: calmScroll() }); }
  else if (b.dataset.sel !== undefined) select(b.dataset.sel);
  else if (b.dataset.veh) select(sel === b.dataset.veh ? null : b.dataset.veh);
  else if (b.dataset.tab) { tab = b.dataset.tab; if (snap === 'peek') setSnap('half'); rerender(); }
  else if (b.dataset.stop) { const s = stopOf(b); if (s) focusOn(s); }
  else if (b.dataset.pax) paxSheet(get(b.dataset.pax));
  else if (b.dataset.group) app.go(`#/grupe/${b.dataset.group}`);
}
function focusOn(s) {
  focusStop = `${s.info.route.id}:${s.n}`;
  if (sel !== s.info.vehicle.id) { sel = s.info.vehicle.id; local.set('rt-sel', sel); }
  rerender();
  map?.flyTo([s.place.lat, s.place.lng], Math.max(map.getZoom(), 12), { duration: 0.5 });
  if (layout() === 'phone') setSnap('peek');
}
function vehicleMenu(node) {
  const v = get(node.dataset.veh);
  const br = mode === 'back' ? sum.routes.find((r) => r.vehicle.id === v.id) : null; // on the return day: this vehicle's way home
  return [
    { label: t('routes.m.showRoute'), icon: 'map', onClick: () => select(v.id) },
    { label: t('routes.m.vehicle'), icon: 'bus', onClick: () => vehicleSheet(v) },
    mode === 'out' ? { label: t('lk.menu'), icon: 'lock', onClick: () => lockSheet(v) } : null,
    br ? { label: t('day.changeVehicle'), icon: 'bus', onClick: () => changeVehicleSheet(br.route, br.riders.length) } : null,
    mode === 'back' && !br ? null : { label: t('drv.send'), icon: 'link', onClick: () => sendSheet(v.id, br?.route.id) },
    { label: t('st.p.menu'), icon: 'chat', onClick: () => statusPlannerSheet({ vehicleId: v.id, dir: mode === 'back' ? 'back' : 'out' }) },
    { label: t('routes.m.callDriver'), icon: 'phone', onClick: () => { location.href = `tel:${(driverOf(v)?.phone || '').replace(/\s/g, '')}`; } },
  ];
}
function stopMenu(node) {
  const s = stopOf(node); if (!s) return [];
  const stops = s.info.route.stops, i = s.idx ?? s.n - 1; // idx: its place in the stored list (a stop without a location is not on screen, but it is in the list)
  const swapped = (d) => { const arr = [...stops]; if (!arr[i + d]) return null; [arr[i], arr[i + d]] = [arr[i + d], arr[i]]; return arr; };
  const move = (d) => { update(s.info.route.id, { stops: swapped(d) }); toast(t('routes.reordered')); };
  const backNo = (d) => { const arr = swapped(d); return !arr || !backOrderOk(arr); };
  return [
    { label: t('routes.m.showOnMap'), icon: 'pin', onClick: () => focusOn(s) },
    { label: t('routes.m.paxAtStop'), icon: 'users', onClick: () => stopSheet(s), disabled: !s.board.length && !s.drop.length },
    ...navItems(s.place),
    '-',
    // way out: the hotel stays last; way home: the hotel stays first
    { label: t('routes.m.up'), icon: 'arrowUp', hint: 'Alt ↑', disabled: isBack(s.info) ? s.kind === 'pickup' || backNo(-1) : i === 0 || s.kind === 'drop', onClick: () => move(-1) },
    { label: t('routes.m.down'), icon: 'arrowDown', hint: 'Alt ↓', disabled: isBack(s.info) ? s.kind === 'pickup' || backNo(1) : i >= stops.length - 2 || s.kind === 'drop', onClick: () => move(1) },
  ];
}
function paxMenu(node) {
  const p = get(node.dataset.pax);
  return [
    { label: t('routes.m.assign'), icon: 'bus', onClick: () => assignSheet(p) },
    { label: t('routes.m.openGroup'), icon: 'users', onClick: () => app.go(`#/grupe/${p.groupId}`) },
  ];
}

function vehicleSheet(v) {
  const r = sum.routes.find((x) => x.vehicle.id === v.id);
  sheet({ title: v.name, sub: `${v.plate} · ${t('vehicle.kind.' + v.kind)}`, body: `<dl class="facts">
    <dt>${esc(t('vehicle.seats'))}</dt><dd>${v.seats}</dd>
    <dt>${esc(t('vehicle.driver'))}</dt><dd>${esc(driverOf(v)?.name || '—')}<br><a href="tel:${esc((driverOf(v)?.phone || '').replace(/\s/g, ''))}">${esc(driverOf(v)?.phone || '')}</a></dd>
    <dt>${esc(t('vehicle.depot'))}</dt><dd>${esc(v.depot)}</dd>
    <dt>${esc(t('routes.kpi.km'))}</dt><dd>${r ? `${fmtNum(r.km)} km · ${fmtDur(r.minutes)}` : '—'}</dd>
    <dt>${esc(t('routes.kpi.pax'))}</dt><dd>${r ? r.riders.length : 0} / ${v.seats}</dd></dl>`, actions: [{ label: t('common.close'), kind: 'ghost' }] });
}
function stopSheet(s) {
  const row = (p, sign) => `<li class="prow static"><span class="avatar">${esc(p.firstName[0] + p.lastName[0])}</span><span class="pmain"><b>${esc(fullName(p))}</b><small>${esc(get(p.groupId)?.name || '')}</small></span><em class="${sign === '+' ? 'up' : 'down'}">${sign}</em></li>`;
  sheet({ title: s.place.name, sub: `${fmtClock(s.arrive)} · ${s.info.vehicle.name}`, body: `<ul class="list plain">${s.board.map((p) => row(p, '+')).join('')}${s.drop.map((p) => row(p, '−')).join('')}</ul>` });
}
function paxSheet(p) {
  const g = get(p.groupId), pk = get(p.pickupId);
  sheet({ title: fullName(p), sub: g?.name, body: `<dl class="facts"><dt>${esc(t('pax.pickup'))}</dt><dd>${esc(pk ? `${pk.name}, ${pk.city}` : '—')}</dd><dt>${esc(t('pax.phone'))}</dt><dd>${esc(p.phone || '—')}</dd><dt>${esc(t('pax.vehicle'))}</dt><dd class="bad">${esc(t('routes.noVehicle'))}</dd></dl>`,
    actions: [{ label: t('routes.m.openGroup'), kind: 'ghost', onClick: () => app.go(`#/grupe/${p.groupId}`) }, { label: t('routes.m.assign'), kind: 'primary', onClick: () => { assignSheet(p); } }] });
}
function assignSheet(p) {
  const options = sum.routes.filter((r) => r.route.stops.some((s) => s.ref === p.pickupId));
  const s = sheet({ title: t('routes.assignTitle', { name: fullName(p) }), size: 'sm', body: options.length ? `<div class="list">${options.map((r) => `<button type="button" class="vcard" data-to="${r.vehicle.id}" style="--c:${vehicleColor(r.vehicle)}"><span class="vbadge">${esc(shortName(r.vehicle))}</span><span class="vmain"><b>${esc(r.vehicle.name)}</b><small>${esc(t('routes.freeSeats', { n: r.vehicle.seats - r.maxLoad }))}</small></span>${r.vehicle.seats - r.maxLoad <= 0 ? `<span class="tag bad">${esc(t('routes.full'))}</span>` : ''}</button>`).join('')}</div><p class="hint">${esc(t('routes.assignHint'))}</p>` : `<p class="muted">${esc(t('routes.noRouteHere'))}</p>` });
  s.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-to]'); if (!b) return;
    s.close(); assignTo(p, b.dataset.to);
  });
}
/** Put a traveler in a vehicle (menu or drag and drop): only a vehicle that stops at the traveler's pickup; one undo. */
function assignTo(p, vehicleId) {
  const r = sum.routes.find((x) => x.vehicle.id === vehicleId);
  if (!r || !r.route.stops.some((s) => s.ref === p.pickupId)) { toast(t('routes.notAtPickup', { v: get(vehicleId)?.name || '' }), { kind: 'bad' }); return; }
  const prev = p.vehicleId;
  update(p.id, { vehicleId });
  toast(t('routes.assigned', { name: fullName(p), v: get(vehicleId).name }), { action: t('common.undo'), onAction: () => { if (!undoTop([p.id])) update(p.id, { vehicleId: prev }); } });
}

// Real optimisation: the solver runs in a few milliseconds, so there is no waiting screen — straight to the proposal.
function optimize() {
  if (sheetOpen() || mode !== 'out') return;
  const pr = propose();
  const { before: b, after: a } = pr;
  if (!pr.moved && a.unserved === b.unserved && Math.abs(a.km - b.km) < 1 && !pr.res.timesChanged) { toast(t('opt.already')); return; } // nothing to improve (new times — a changed arrival or earliest start — are a change too)
  const delta = (x, y, unit = '', better = 'down') => { const d = y - x; const good = better === 'down' ? d < 0 : d > 0; return d === 0 ? '' : `<em class="${good ? 'good' : 'bad'}">${d > 0 ? '+' : '−'}${fmtNum(Math.abs(Math.round(d)))}${unit}</em>`; };
  const rows = pr.res.routes.map((r) => { const v = get(r.vehicleId); return `<li><span class="vbadge" style="--c:${vehicleColor(v)}">V${v.order + 1}</span><span class="opt-v"><b>${esc(v.name)}</b><small>${esc(r.stops.filter((x) => x.kind === 'pickup').map((x) => get(x.ref)?.city || get(x.ref)?.name).filter((x, k, arr) => arr.indexOf(x) === k).join(' → '))} → ${esc(r.stops.filter((x) => x.kind === 'drop').map((x) => get(x.ref)?.name.replace(/^Hotel\s+/, '')).join(', '))}</small></span><span class="opt-n"><b>${r.load}/${r.seats}</b><small>${esc(r.start)} · ${fmtNum(Math.round(pathKm(r.stops)))} km</small></span></li>`.replace('</small></span><span class="opt-n">', `</small>${lockTag(r.locked)}</span><span class="opt-n">`); }).join('');
  const preview = drawPreview(pr.res.routes); // the proposal on the map, dashed, while the panel is open
  sheet({
    title: t('opt.title'), sub: t('opt.sub', { p: sum.pax.length, v: sum.vehicles.length }), size: 'md', className: 'opt-panel', onClose: () => preview(),
    body: `<div class="opt-kpis">
        <div><small>${esc(t('opt.km'))}</small><b>${fmtNum(Math.round(a.km))}</b><span>${esc(t('opt.was', { v: fmtNum(Math.round(b.km)) }))} ${delta(b.km, a.km, ' km')}</span></div>
        <div><small>${esc(t('opt.vehicles'))}</small><b>${a.vehicles}</b><span>${esc(t('opt.was', { v: b.vehicles }))} ${delta(b.vehicles, a.vehicles)}</span></div>
        <div class="${a.unserved ? 'bad' : ''}"><small>${esc(t('opt.unserved'))}</small><b>${a.unserved}</b><span>${esc(t('opt.was', { v: b.unserved }))} ${delta(b.unserved, a.unserved)}</span></div>
      </div>
      <p class="hint">${esc(tn('opt.moved', pr.moved))} · ${esc(t('opt.rules', { from: pr.res.options.earliest, by: pr.res.options.arriveBy }))}</p>
      ${pr.res.locked ? `<p class="note" data-opt-locked>${icon('lock')}<span>${esc(tn('opt.locked', pr.res.locked))}</span></p>` : ''}
      ${pr.res.issues.map((x) => `<p class="note al-over" data-opt-issue="${x.kind}">${icon('warn')}<span>${esc(x.kind === 'family' ? tn('opt.i.family', x.n) : t('opt.i.' + x.kind, { v: shortName(get(x.v)), n: x.n, s: x.seats }))}</span></p>`).join('')}
      ${pr.res.orderLost.length ? `<p class="note al-over dy-plain" data-opt-orderlost>${icon('info')}<span>${esc(t('opt.orderLost', { v: pr.res.orderLost.map((id) => shortName(get(id))).join(', ') }))}</span></p>` : ''}
      ${pr.res.late ? `<p class="note al-over dy-plain" data-opt-late>${icon('warn')}<span>${esc(tn('opt.late', pr.res.late, { by: pr.res.options.arriveBy, from: pr.res.options.earliest }))}</span></p>` : ''}
      <ul class="opt-list">${rows}</ul>`,
    actions: [{ label: t('common.cancel') }, { label: t('opt.apply'), kind: 'primary', onClick: () => {
      const undo = apply(pr);
      sel = null; focusStop = null;
      toast(t('opt.applied'), { action: t('common.undo'), onAction: () => { undo(); toast(t('opt.undone')); }, ms: 8000 });
    } }],
  });
}

/** Proposed routes as dashed lines over the (dimmed) current ones. Returns a function that removes them. */
function drawPreview(routes) {
  if (!map || !window.L) return () => {};
  const L = window.L, g = L.layerGroup().addTo(map);
  const pt = (p) => (hasLoc(p) ? [p.lat, p.lng] : null);
  for (const r of routes) {
    const v = get(r.vehicleId), coords = [];
    r.stops.forEach((s, i) => { if (i) coords.push(...(s.via || [])); const c = pt(get(s.ref)); if (c) coords.push(c); });
    if (coords.length > 1) L.polyline(coords, { color: vehicleColor(v), weight: 5, opacity: 0.95, dashArray: '10 8', className: 'opt-prev', interactive: false }).addTo(g);
  }
  const all = g.getLayers().flatMap((l) => l.getLatLngs());
  if (all.length && layout() !== 'phone') map.fitBounds(L.latLngBounds(all), { paddingTopLeft: [30, 60], paddingBottomRight: [Math.min(460, innerWidth * 0.44), 30] }); // keep the proposal out from under the panel
  root.querySelector('#routeMap')?.classList.add('previewing');
  return () => { g.remove(); root.querySelector('#routeMap')?.classList.remove('previewing'); };
}

// ---------------- map ----------------
async function initMap() {
  if (map) return;
  const L = await loadLeaflet();
  map = L.map(root.querySelector('#routeMap'), { zoomControl: false, attributionControl: true, preferCanvas: false });
  L.control.zoom({ position: 'topright' }).addTo(map);
  layers = L.layerGroup().addTo(map); pinLayers = new Map(); lineSig = ''; lineLayers = [];
  map.on('click', () => { if (focusStop) { focusStop = null; rerender(); } });
  drawMap();
  fit(false);
  if (location.hostname === '127.0.0.1') window.__tomaMap = map; // tests only
  addBaseMap(map); // Serbian-Latin vector base map, loads after the routes are visible
}
// The map is drawn incrementally (speed): lines are redrawn only when any of them changed (their stacking order matters); every pin is kept while its
// picture, tooltip and place are the same, so one edit no longer rebuilds the whole map. Click handlers look the current data up by key.
const psig = (p) => `${p.length}:${p[0]}:${p.at(-1)}:${Math.round(p.reduce((a, q, i) => a + (q[0] * 31 + q[1] * 17) * ((i % 7) + 1), 0) * 1e4)}`; // a path's identity
let pinLayers = new Map(), lineSig = '', lineLayers = [], pinActs = new Map();
function drawMap() {
  if (!map || !sum) return;
  const L = window.L;
  const mk = (lat, lng, html, cls, z = 0) => L.marker([lat, lng], { icon: L.divIcon({ className: '', html, iconSize: null }), zIndexOffset: z, keyboard: false });
  const casing = document.documentElement.classList.contains('is-dark') ? '#111113' : '#fff';
  const nextPins = new Map(); pinActs = new Map();
  const pin = (key, make, act) => { // keep the pin with this exact picture, or make it
    let n = 0; const base = key; while (nextPins.has(key)) key = `${base}#${++n}`; // two pins with the same picture (same place, same count) are both kept
    if (act) pinActs.set(key, act);
    let l = pinLayers.get(key); if (l) pinLayers.delete(key); else { l = make().addTo(layers); if (act) l.on('click', (e) => { L.DomEvent.stop(e); pinActs.get(key)?.(); }); }
    nextPins.set(key, l);
  };
  const lines = []; // [key, make]
  for (const r of sum.routes) {
    const on = !sel || sel === r.vehicle.id, c = vehicleColor(r.vehicle);
    lines.push([`c|${on}|${casing}|${psig(r.path)}`, () => L.polyline(r.path, { color: casing, weight: on ? 8 : 5, opacity: on ? 0.9 : 0.35, interactive: false }).addTo(layers)]);
    lines.push([`v|${on}|${c}|${r.vehicle.id}|${psig(r.path)}`, () => L.polyline(r.path, { color: c, weight: on ? 5 : 3, opacity: on ? 0.95 : 0.3 }).addTo(layers).on('click', (e) => { L.DomEvent.stop(e); select(r.vehicle.id); })]);
    if (!on) continue;
    r.stops.forEach((s) => {
      if (s.kind !== 'rest' && !pinNo(r, s)) return; // the hotel has its own pin
      const id = `${r.route.id}:${s.n}`;
      const html = `<div class="pin ${s.kind === 'rest' ? 'rest' : 'pickup'} ${focusStop === id ? 'focus' : ''}" style="--c:${c}">${s.kind === 'rest' ? icon('coffee') : pinNo(r, s)}</div>`;
      const tip = `<b>${esc(s.place.name)}</b><br>${fmtClock(s.arrive)} · ${s.board.length ? `+${s.board.length} · ` : ''}${esc(t('routes.loadShort', { n: s.load, of: r.vehicle.seats }))}`;
      pin(`s|${s.place.lat}|${s.place.lng}|${focusStop === id}|${html}|${tip}`,
        () => mk(s.place.lat, s.place.lng, html, '', focusStop === id ? 1000 : 0).bindTooltip(tip, { direction: 'top', offset: [0, -14] }),
        () => focusOn({ ...s, info: r }));
    });
  }
  if (trip) { // a day trip: one line from the hotel through the places and back
    const ink = document.documentElement.classList.contains('is-dark') ? '#EDEDEC' : '#161616';
    if (trip.path.length > 1) {
      lines.push([`t1|${casing}|${psig(trip.path)}`, () => L.polyline(trip.path, { color: casing, weight: 8, opacity: 0.9, interactive: false }).addTo(layers)]);
      lines.push([`t2|${ink}|${psig(trip.path)}`, () => L.polyline(trip.path, { color: ink, weight: 4, opacity: 0.9, interactive: false }).addTo(layers)]);
    }
    trip.stops.filter((s) => s.located).forEach((s) => { const html = `<div class="pin pickup" style="--c:${ink};color:${casing}">${s.n}</div>`, tip = `<b>${esc(s.place.name)}</b><br>${fmtClock(s.arrive)}`; pin(`ts|${s.place.lat}|${s.place.lng}|${html}|${tip}`, () => mk(s.place.lat, s.place.lng, html, '', 600).bindTooltip(tip, { direction: 'top', offset: [0, -14] })); });
  }
  const lsig = lines.map((l) => l[0]).join('~');
  if (lsig !== lineSig) { lineLayers.forEach((l) => layers.removeLayer(l)); lineLayers = lines.map((l) => l[1]()); lineSig = lsig; }
  for (const hgl of all('hotel').filter(hasLoc)) pin(`h|${hgl.lat}|${hgl.lng}|${hgl.name}`, () => mk(hgl.lat, hgl.lng, `<div class="pin hotel">${icon('hotel')}</div>`, '', 500).bindTooltip(`<b>${esc(hgl.name)}</b>`, { direction: 'top', offset: [0, -16] }));
  const byPlace = new Map();
  sum.unserved.forEach((p) => byPlace.set(p.pickupId, (byPlace.get(p.pickupId) || 0) + 1));
  for (const [pid, n] of byPlace) { const pl = get(pid); if (hasLoc(pl)) pin(`u|${pl.lat}|${pl.lng}|${n}|${pl.city}`, () => mk(pl.lat, pl.lng, `<div class="pin unserved">${n}</div>`, '', 800).bindTooltip(esc(t('routes.unservedAt', { n, city: pl.city })), { direction: 'bottom', offset: [0, 14] }), () => { if (layout() === 'phone') { tab = 'groups'; setSnap('half'); rerender(); } }); }
  pinLayers.forEach((l) => layers.removeLayer(l)); pinLayers = nextPins; // pins that are no longer drawn
}
function fit(anim = true) {
  if (!map || !sum) return;
  let pts = trip ? trip.path : (sel ? sum.routes.filter((r) => r.vehicle.id === sel) : sum.routes).flatMap((r) => r.path);
  if (!pts.length) pts = all('hotel').filter(hasLoc).map((h) => [h.lat, h.lng]); // a day without driving: the hotels
  if (!pts.length) return;
  const ph = layout() === 'phone';
  // phone: keep the drawing above the list — pad by what the sheet really covers (a day opened at half covers more than the peek)
  const mapR = root.querySelector('#routeMap').getBoundingClientRect(), sheetTop = root.querySelector('.psheet').getBoundingClientRect().top;
  const top = ph ? (hasRoutes() ? 70 : 24) : 24;
  const under = ph ? Math.max(24, Math.min(mapR.height - top - 80, mapR.bottom - sheetTop + 20)) : 24;
  map.fitBounds(pts, { paddingTopLeft: [24, top], paddingBottomRight: [24, under], animate: anim, maxZoom: 13 });
}

// ---------------- phone sheet (peek / half / full) ----------------
function setSnap(s) { snap = s; root.querySelector('.psheet').dataset.snap = s; }
/** The map area's height, for the sheet's CSS (it slides instead of resizing). Cheap: read once per show / resize. */
function sheetBox() {
  const el = root?.querySelector('.psheet'); if (!el?.offsetParent) return;
  const c = el.offsetParent.clientHeight, px = `${c}px`; if (el.style.getPropertyValue('--pc') === px) return;
  el.style.transition = 'none'; el.style.setProperty('--pc', px); for (const [k, f] of [['--p92', 0.92], ['--p86', 0.86], ['--p52', 0.52]]) el.style.setProperty(k, `${Math.round(c * f)}px`); // whole pixels: a sheet on a fraction of a pixel draws blurry text
  el.getBoundingClientRect(); // a new map height moves the sheet at once (only a change of snap slides)
  requestAnimationFrame(() => { el.style.transition = ''; });
}
addEventListener('resize', () => sheetBox());
function phoneSheet(el) {
  const head = el.querySelector('.psheet-h');
  let y0 = 0, h0 = 0, active = false, moved = false;
  const clear = () => { const p = document.createElement('div'); p.style.cssText = 'position:absolute;visibility:hidden;height:var(--tab-clear)'; document.body.append(p); const c = p.getBoundingClientRect().height; p.remove(); return c; }; // the floating bar covers the foot of the sheet
  const heights = () => ({ peek: 162 + clear(), half: innerHeight * 0.52, full: innerHeight * 0.86 });
  // The sheet keeps its tallest height and slides with a transform (--off); what shows is the part above the bottom of the map area.
  const shown = () => el.offsetParent.getBoundingClientRect().bottom - el.getBoundingClientRect().top;
  let vis = 0;
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; active = true; moved = false; y0 = e.clientY; h0 = shown(); vis = h0; el.style.transition = 'none'; head.setPointerCapture(e.pointerId); });
  head.addEventListener('pointermove', (e) => { if (!active) return; const dy = y0 - e.clientY; if (Math.abs(dy) > 4) moved = true; vis = Math.max(110, Math.min(el.offsetHeight, h0 + dy)); el.style.setProperty('--off', `${el.offsetHeight - vis}px`); });
  const up = () => {
    if (!active) return; active = false; el.style.transition = '';
    const hNow = vis, H = heights();
    el.style.removeProperty('--off');
    if (!moved) { setSnap(snap === 'peek' ? 'half' : 'peek'); return; }
    setSnap(Object.entries(H).sort((a, b) => Math.abs(a[1] - hNow) - Math.abs(b[1] - hNow))[0][0]);
    haptic(6);
  };
  head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
}

export default view;

/** Pošalji vozaču (plan 3a): the driver's sheet as a link — only what the driver needs; Viber / WhatsApp / SMS / copy. */
export async function sendSheet(vehicleId, legId) {
  const leg = legId ? get(legId) : null; // the way home has its own sheet
  const pkg = driverPackage(vehicleId, { leg }), v = get(vehicleId), drv = driverOf(v);
  if (!pkg) { toast(t('drv.noRoute')); return; }
  const url = viewerUrl(await encodePkg(isSample(currentTrip()) ? demoPkg(pkg) : pkg)); // a sample trip's link says so (the page then marks what it sends PRIMER)
  const first = (drv?.name || '').split(' ')[0];
  const plan = all('plan')[0] || {};
  const rec = leg || v, changed = isChange(rec, v, pkgSig(pkg)); // 6.8: remember what was sent; a re-send says "changed"
  const mark = () => { if (rec) update(rec.id, sentPatch(rec, v, pkgSig(pkg))); }; // sentTo: who holds it — a driver replaced later is noticed
  const msg = t(changed ? 'drv.msgChange' : 'drv.msg', { name: first ? ' ' + first : '', trip: plan.name || '', date: pkg.date ? fmtDate(pkg.date, { weekday: 'short', day: 'numeric', month: 'long' }) : '', v: pkg.veh.filter(Boolean).join(' · '), url });
  const ph = String(drv?.phone || '').replace(/[^\d+]/g, ''), q = encodeURIComponent(markOut(msg));
  const s = sheet({
    title: t('drv.send'), sub: pkg.veh.filter(Boolean).join(' · '), size: 'sm', className: 'send-sheet',
    body: `${drv ? `<div class="set-row send-drv"><span class="avatar">${esc(drv.name.split(' ').map((x) => x[0]).join('').slice(0, 2))}</span><div class="set-t"><b>${esc(drv.name)}</b><small>${esc(t('role.driver'))}${drv.phone ? ' · ' + esc(drv.phone) : ''}</small></div></div>` : `<p class="hint">${esc(t('drv.noDriver'))}</p>`}
      <p class="hint">${esc(t('drv.gets'))}</p>
      <ul class="send-list"><li>${icon('check')}${esc(t('drv.g.stops'))}</li><li>${icon('check')}${esc(t('drv.g.names'))}</li><li>${icon('check')}${esc(t('drv.g.phones'))}</li><li class="no">${icon('x')}${esc(t('drv.g.no'))}</li></ul>
      <button type="button" class="btn wide" data-act="preview">${icon('mobile')}<span>${esc(t('pv.menuDrv'))}</span></button>
      <div class="rem-apps">${[['viber', 'Viber', 'chat'], ['whatsapp', 'WhatsApp', 'chat'], ['sms', 'SMS', 'phone']].map(([k, l, ic]) => `<button type="button" class="btn" data-share="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}${shareButton()}</div>
      <p class="hint">${esc(t('drv.until', { d: fmtDate(pkg.exp, { day: 'numeric', month: 'long' }) }))}</p>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('drv.copy'), kind: 'primary', onClick: () => { copy(); return false; } }],
  });
  async function copy() { mark(); try { await navigator.clipboard.writeText(url); toast(t('drv.copied')); } catch { toast(url); } } /* out:ok — text marked where built / not message text */
  s.body.addEventListener('click', (e) => {
    if (e.target.closest('[data-act=preview]')) { closeTopSheet(); openPreview({ pkg, kind: 'driver' }); return; } // "Pogledaj kao vozač": the driver's real page
    const b = e.target.closest('[data-share]'); if (!b) return;
    mark();
    if (b.dataset.share === 'native') { nativeShare(decodeURIComponent(q)).then((r) => { if (r === false) toast(t('rem.selectCopy')); }); return; }
    if (b.dataset.share === 'viber') copyForViber(decodeURIComponent(q));
    const L = { viber: `viber://forward?text=${q}`, whatsapp: `https://wa.me/${ph.replace(/^\+/, '')}?text=${q}`, sms: `sms:${ph}?&body=${q}` }; /* out:ok — text marked where built / not message text */
    go(L[b.dataset.share]);
  });
}
