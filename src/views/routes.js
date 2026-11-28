// Rute — map with one colour per vehicle, numbered stops, stop list with ETAs and load, plan summary.
// Desktop: vehicles + stops | map | groups + unserved (resizable). Tablet: list | map. Phone: map + draggable sheet.
import { all, get, update, local } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, fmtNum, fmtClock, fmtDur, fmtDate, fullName, layout, sheet, menu, bindMenu, toast, resizer, isTyping, haptic, sheetOpen, meBtn } from '../ui.js';
import { planSummary, vehicleColor, groupColor, unservedReason } from '../model.js';
import { loadLeaflet, addBaseMap } from '../map.js';
import { driverOf } from '../schema.js';
import { propose, apply, pathKm } from '../optimize.js';
import { navItems, navigate, navBtn } from './navui.js';
import { driverPackage, encodePkg, viewerUrl } from '../share.js';
import { go } from '../nav.js';

/** A hotel or place without its map pin yet (plan 1.3/1.4) is listed but never drawn — Leaflet refuses an empty location. */
const hasLoc = (p) => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

let hooked = false, root, app, map = null, layers = null, sel = local.get('rt-sel', null), tab = 'vehicles', snap = 'peek', sum = null, focusStop = null;

const view = {
  id: 'rute',
  mount(el, ctx) {
    root = el; app = ctx;
    if (map) { map.remove(); map = null; }
    el.innerHTML = `
      <header class="vh">
        <div class="vh-t"><h1>${esc(t('nav.routes'))}</h1><p class="sub" data-slot="sub"></p></div>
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
    bindMenu(el, '[data-veh]', vehicleMenu, (n) => get(n.dataset.veh)?.name);
    bindMenu(el, '[data-stop]', stopMenu, (n) => stopOf(n)?.place?.name);
    bindMenu(el, '[data-pax]', paxMenu, (n) => fullName(get(n.dataset.pax) || {}));
    phoneSheet(el.querySelector('.psheet'));
  },
  async show(params, query) {
    this.render();
    if (query?.get('o')) { history.replaceState(null, '', '#/rute'); requestAnimationFrame(() => optimize()); } // from an import: straight to the proposal
    await initMap();
    requestAnimationFrame(() => map?.invalidateSize());
  },
  render() {
    if (!root) return;
    sum = planSummary();
    if (sel && !sum.routes.some((r) => r.vehicle?.id === sel)) sel = null;
    const plan = all('plan')[0];
    root.querySelector('[data-slot=sub]').textContent = plan ? [plan.date && fmtDate(plan.date), plan.name].filter(Boolean).join(' · ') : '';
    root.querySelector('[data-slot=kpis]').innerHTML = kpis();
    root.querySelector('[data-slot=kpis2]').innerHTML = kpis(true);
    root.querySelector('[data-slot=chips]').innerHTML = chips();
    root.querySelector('[data-slot=tabs]').innerHTML = [['vehicles', t('routes.tab.vehicles')], ['stops', t('routes.tab.stops')], ['groups', t('routes.tab.groups')]].map(([k, l]) => `<button type="button" role="tab" aria-selected="${tab === k}" data-tab="${k}">${esc(l)}${k === 'groups' && sum.unserved.length ? ` <i class="dot-badge">${sum.unserved.length}</i>` : ''}</button>`).join('');
    const ph = layout() === 'phone';
    root.querySelector('[data-slot=left]').innerHTML = ph ? '' : vehiclesHtml() + stopsHtml();
    root.querySelector('[data-slot=right]').innerHTML = ph ? '' : groupsHtml();
    root.querySelector('[data-slot=phone]').innerHTML = !ph ? '' : tab === 'vehicles' ? vehiclesHtml() : tab === 'stops' ? stopsHtml() : groupsHtml();
    drawMap();
    if (focusStop) { root.querySelector(`[data-stop="${focusStop}"]`)?.scrollIntoView({ block: 'nearest' }); }
  },
  layoutChanged() { this.render(); requestAnimationFrame(() => map?.invalidateSize()); },
  keys(e) {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return false;
    const ids = sum?.routes.map((r) => r.vehicle.id) || [];
    if (e.key === ']') { select(ids[(ids.indexOf(sel) + 1) % ids.length]); return true; }
    if (e.key === '[') { select(ids[(ids.indexOf(sel) - 1 + ids.length) % ids.length] || ids.at(-1)); return true; }
    if (e.key === 'f' || e.key === 'F') { fit(); return true; }
    if (e.key === 'o' || e.key === 'O') { optimize(); return true; }
    if (e.key === 'Escape' && sel) { select(null); return true; }
    return false;
  },
};

// ---------------- html ----------------
function kpis(compact = false) {
  const s = sum;
  const items = [
    ['route', t('routes.kpi.km'), `${fmtNum(s.km)} km`],
    ['clock', t('routes.kpi.time'), fmtDur(s.driveMin), t('routes.kpi.lastArrival', { time: fmtClock(s.lastArrival) })],
    ['bus', t('routes.kpi.vehicles'), `${s.used} / ${s.vehicles.length}`, t('routes.kpi.seats', { n: s.seats })],
    ['users', t('routes.kpi.pax'), `${s.served} / ${s.pax.length}`],
    ['warn', t('routes.kpi.unserved'), String(s.unserved.length), '', s.unserved.length ? 'bad' : 'good', 'unserved'],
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
  return `<div class="sec"><div class="sec-h"><h2>${esc(t('routes.vehicles'))}</h2><span class="muted">${esc(t('routes.vehiclesUsed', { n: sum.used, of: sum.vehicles.length }))}</span></div>
    <div class="list">${sum.routes.map((r) => {
      const v = r.vehicle, c = vehicleColor(v);
      return `<button type="button" class="vcard ${sel === v.id ? 'on' : ''}" data-veh="${v.id}" style="--c:${c}">
        <span class="vbadge">${esc(shortName(v))}</span>
        <span class="vmain"><b>${esc(v.name)}</b><small>${esc(v.plate)} · ${esc(driverOf(v)?.name || '—')}</small>
          <span class="vstats"><span>${icon('route')}${fmtNum(r.km)} km</span><span>${icon('clock')}${fmtClock(r.start)}–${fmtClock(r.end)}</span><span>${icon('pin')}${r.stops.length}</span></span></span>
        <span class="vload"><b>${r.maxLoad}<small>/${v.seats}</small></b>${loadBar(r.maxLoad, v.seats)}</span>
      </button>`;
    }).join('')}
    ${unused.map((v) => `<button type="button" class="vcard idle" data-veh="${v.id}" style="--c:${vehicleColor(v)}"><span class="vbadge">${esc(shortName(v))}</span><span class="vmain"><b>${esc(v.name)}</b><small>${esc(v.plate)} · ${esc(t('routes.reserve'))}</small></span><span class="vload"><b>0<small>/${v.seats}</small></b>${loadBar(0, v.seats)}</span></button>`).join('')}</div></div>`;
}
function stopsHtml() {
  const list = sel ? sum.routes.filter((r) => r.vehicle.id === sel) : sum.routes;
  if (!list.length) return '';
  return list.map((r) => {
    const v = r.vehicle, c = vehicleColor(v);
    return `<div class="sec stops" style="--c:${c}"><div class="sec-h"><h2><i class="sw"></i>${esc(sel ? t('routes.stopsOf', { v: v.name }) : `${shortName(v)} · ${v.name}`)}</h2><span class="muted">${fmtNum(r.km)} km · ${fmtDur(r.minutes)}</span><button type="button" class="btn small" data-send="${v.id}">${icon('link')}<span>${esc(t('drv.send'))}</span></button></div>
      <ol class="stoplist">${r.stops.map((s) => `<li class="stop ${s.kind} ${focusStop === `${r.route.id}:${s.n}` ? 'focus' : ''}" data-stop="${r.route.id}:${s.n}" tabindex="0">
        <span class="spin-n">${s.kind === 'rest' ? icon('coffee') : s.kind === 'drop' ? icon('hotel') : s.n}</span>
        <span class="smain"><b>${esc(s.place.name)}</b><small>${esc(s.place.city || s.place.address || '')}${s.leg ? ` · ${fmtNum(s.leg)} km` : ''}</small></span>
        <span class="seta"><b>${fmtClock(s.arrive)}</b><small>${s.kind === 'rest' ? esc(t('routes.restMin', { n: 25 })) : s.kind === 'drop' ? esc(t('routes.arrival')) : esc(t('routes.departs', { time: fmtClock(s.depart) }))}</small></span>
        ${navBtn(`data-nav-stop="${r.route.id}:${s.n}"`)}
        <span class="sflow">${s.board.length ? `<em class="up">+${s.board.length}</em>` : ''}${s.drop.length ? `<em class="down">−${s.drop.length}</em>` : ''}${!s.board.length && !s.drop.length ? '<em class="none">·</em>' : ''}</span>
        <span class="sload" title="${esc(t('routes.loadAfter'))}"><b>${s.load}/${v.seats}</b>${loadBar(s.load, v.seats)}</span>
      </li>`).join('')}</ol></div>`;
  }).join('');
}
function groupsHtml() {
  const groups = all('group');
  return `${sum.unserved.length ? `<div class="sec"><div class="sec-h"><h2 class="bad">${icon('warn')}${esc(t('routes.unservedTitle'))}</h2><span class="muted">${sum.unserved.length}</span></div>
    <p class="hint">${esc(t('routes.unservedHint'))}</p>
    <div class="list">${sum.unserved.map((p) => `<button type="button" class="prow" data-pax="${p.id}"><span class="avatar">${esc(p.firstName[0] + p.lastName[0])}</span><span class="pmain"><b>${esc(fullName(p))}</b><small><em class="why" data-why="${unservedReason(p)}">${esc(t('routes.why.' + unservedReason(p)))}</em> · ${esc(get(p.groupId)?.name || '')}</small></span>${icon('chevR', 'dim')}</button>`).join('')}</div></div>` : ''}
    <div class="sec"><div class="sec-h"><h2>${esc(t('routes.groups'))}</h2></div><div class="list">${groups.map((g) => {
      const pax = sum.pax.filter((p) => p.groupId === g.id);
      const vs = [...new Set(pax.map((p) => p.vehicleId).filter(Boolean))].map(get).filter(Boolean);
      return `<button type="button" class="grow" data-group="${g.id}" style="--c:${groupColor(g)}"><i class="sw"></i><span class="gmain"><b>${esc(g.name)}</b><small>${esc(tn('pax.count', pax.length))} · ${esc(get(g.hotelId)?.name || '')}</small></span><span class="vdots">${vs.map((v) => `<i style="--c:${vehicleColor(v)}" title="${esc(v.name)}">${esc(shortName(v))}</i>`).join('')}</span></button>`;
    }).join('')}</div></div>`;
}

// ---------------- interactions ----------------
function stopOf(node) { const [rid, n] = node.dataset.stop.split(':'); const r = sum.routes.find((x) => x.route.id === rid); return r?.stops[+n - 1] && { ...r.stops[+n - 1], info: r }; }
function select(id) { sel = id || null; local.set('rt-sel', sel); if (sel && layout() === 'phone' && tab === 'vehicles') tab = 'stops'; focusStop = null; rerender(); fit(); }
function rerender() { view.render(); }
function onClick(e) {
  const sb = e.target.closest('[data-send]');
  if (sb) { e.stopPropagation(); sendSheet(sb.dataset.send); return; }
  const nb = e.target.closest('[data-nav-stop]');
  if (nb) { e.stopPropagation(); const st = stopOf(nb.closest('[data-stop]') || { dataset: { stop: nb.dataset.navStop } }); if (st) navigate(st.place); return; }
  const b = e.target.closest('[data-act],[data-sel],[data-veh],[data-stop],[data-tab],[data-pax],[data-group]');
  if (!b) return;
  if (b.dataset.act === 'fit') fit();
  else if (b.dataset.act === 'optimize') optimize();
  else if (b.dataset.act === 'unserved') { if (layout() === 'phone') { tab = 'groups'; setSnap('half'); rerender(); } else root.querySelector('[data-pane=right] .sec')?.scrollIntoView({ behavior: 'smooth' }); }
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
  return [
    { label: t('routes.m.showRoute'), icon: 'map', onClick: () => select(v.id) },
    { label: t('routes.m.vehicle'), icon: 'bus', onClick: () => vehicleSheet(v) },
    { label: t('drv.send'), icon: 'link', onClick: () => sendSheet(v.id) },
    { label: t('routes.m.callDriver'), icon: 'phone', onClick: () => { location.href = `tel:${(driverOf(v)?.phone || '').replace(/\s/g, '')}`; } },
  ];
}
function stopMenu(node) {
  const s = stopOf(node); if (!s) return [];
  const stops = s.info.route.stops, i = s.n - 1;
  const move = (d) => { const arr = [...stops]; [arr[i], arr[i + d]] = [arr[i + d], arr[i]]; update(s.info.route.id, { stops: arr }); toast(t('routes.reordered')); };
  return [
    { label: t('routes.m.showOnMap'), icon: 'pin', onClick: () => focusOn(s) },
    { label: t('routes.m.paxAtStop'), icon: 'users', onClick: () => stopSheet(s), disabled: !s.board.length && !s.drop.length },
    ...navItems(s.place),
    '-',
    { label: t('routes.m.up'), icon: 'arrowUp', hint: 'Alt ↑', disabled: i === 0 || s.kind === 'drop', onClick: () => move(-1) },
    { label: t('routes.m.down'), icon: 'arrowDown', hint: 'Alt ↓', disabled: i >= stops.length - 2 || s.kind === 'drop', onClick: () => move(1) },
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
    const prev = p.vehicleId;
    update(p.id, { vehicleId: b.dataset.to }); s.close();
    toast(t('routes.assigned', { name: fullName(p), v: get(b.dataset.to).name }), { action: t('common.undo'), onAction: () => update(p.id, { vehicleId: prev }) });
  });
}

// Real optimisation: the solver runs in a few milliseconds, so there is no waiting screen — straight to the proposal.
function optimize() {
  if (sheetOpen()) return;
  const pr = propose();
  const { before: b, after: a } = pr;
  if (!pr.moved && a.unserved === b.unserved && Math.abs(a.km - b.km) < 1) { toast(t('opt.already')); return; } // nothing to improve
  const delta = (x, y, unit = '', better = 'down') => { const d = y - x; const good = better === 'down' ? d < 0 : d > 0; return d === 0 ? '' : `<em class="${good ? 'good' : 'bad'}">${d > 0 ? '+' : '−'}${fmtNum(Math.abs(Math.round(d)))}${unit}</em>`; };
  const rows = pr.res.routes.map((r) => { const v = get(r.vehicleId); return `<li><span class="vbadge" style="--c:${vehicleColor(v)}">V${v.order + 1}</span><span class="opt-v"><b>${esc(v.name)}</b><small>${esc(r.stops.filter((x) => x.kind === 'pickup').map((x) => get(x.ref)?.city || get(x.ref)?.name).filter((x, k, arr) => arr.indexOf(x) === k).join(' → '))} → ${esc(r.stops.filter((x) => x.kind === 'drop').map((x) => get(x.ref)?.name.replace(/^Hotel\s+/, '')).join(', '))}</small></span><span class="opt-n"><b>${r.load}/${r.seats}</b><small>${esc(r.start)} · ${fmtNum(Math.round(pathKm(r.stops)))} km</small></span></li>`; }).join('');
  const preview = drawPreview(pr.res.routes); // the proposal on the map, dashed, while the panel is open
  sheet({
    title: t('opt.title'), sub: t('opt.sub', { p: sum.pax.length, v: sum.vehicles.length }), size: 'md', className: 'opt-panel', onClose: () => preview(),
    body: `<div class="opt-kpis">
        <div><small>${esc(t('opt.km'))}</small><b>${fmtNum(Math.round(a.km))}</b><span>${esc(t('opt.was', { v: fmtNum(Math.round(b.km)) }))} ${delta(b.km, a.km, ' km')}</span></div>
        <div><small>${esc(t('opt.vehicles'))}</small><b>${a.vehicles}</b><span>${esc(t('opt.was', { v: b.vehicles }))} ${delta(b.vehicles, a.vehicles)}</span></div>
        <div class="${a.unserved ? 'bad' : ''}"><small>${esc(t('opt.unserved'))}</small><b>${a.unserved}</b><span>${esc(t('opt.was', { v: b.unserved }))} ${delta(b.unserved, a.unserved)}</span></div>
      </div>
      <p class="hint">${esc(tn('opt.moved', pr.moved))} · ${esc(t('opt.rules'))}</p>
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
  layers = L.layerGroup().addTo(map);
  map.on('click', () => { if (focusStop) { focusStop = null; rerender(); } });
  drawMap();
  fit(false);
  if (location.hostname === '127.0.0.1') window.__tomaMap = map; // tests only
  addBaseMap(map); // Serbian-Latin vector base map, loads after the routes are visible
}
function drawMap() {
  if (!map || !sum) return;
  const L = window.L;
  layers.clearLayers();
  const mk = (lat, lng, html, cls, z = 0) => L.marker([lat, lng], { icon: L.divIcon({ className: '', html, iconSize: null }), zIndexOffset: z, keyboard: false });
  const casing = document.documentElement.classList.contains('is-dark') ? '#111113' : '#fff';
  for (const r of sum.routes) {
    const on = !sel || sel === r.vehicle.id, c = vehicleColor(r.vehicle);
    L.polyline(r.path, { color: casing, weight: on ? 8 : 5, opacity: on ? 0.9 : 0.35, interactive: false }).addTo(layers);
    L.polyline(r.path, { color: c, weight: on ? 5 : 3, opacity: on ? 0.95 : 0.3 }).addTo(layers).on('click', (e) => { L.DomEvent.stop(e); select(r.vehicle.id); });
    if (!on) continue;
    r.stops.forEach((s) => {
      if (s.kind === 'drop') return;
      const id = `${r.route.id}:${s.n}`;
      const html = `<div class="pin ${s.kind} ${focusStop === id ? 'focus' : ''}" style="--c:${c}">${s.kind === 'rest' ? icon('coffee') : s.n}</div>`;
      mk(s.place.lat, s.place.lng, html, '', focusStop === id ? 1000 : 0).addTo(layers)
        .bindTooltip(`<b>${esc(s.place.name)}</b><br>${fmtClock(s.arrive)} · ${s.board.length ? `+${s.board.length} · ` : ''}${esc(t('routes.loadShort', { n: s.load, of: r.vehicle.seats }))}`, { direction: 'top', offset: [0, -14] })
        .on('click', (e) => { L.DomEvent.stop(e); focusOn({ ...s, info: r }); });
    });
  }
  for (const hgl of all('hotel').filter(hasLoc)) mk(hgl.lat, hgl.lng, `<div class="pin hotel">${icon('hotel')}</div>`, '', 500).addTo(layers).bindTooltip(`<b>${esc(hgl.name)}</b>`, { direction: 'top', offset: [0, -16] });
  const byPlace = new Map();
  sum.unserved.forEach((p) => byPlace.set(p.pickupId, (byPlace.get(p.pickupId) || 0) + 1));
  for (const [pid, n] of byPlace) { const pl = get(pid); if (hasLoc(pl)) mk(pl.lat, pl.lng, `<div class="pin unserved">${n}</div>`, '', 800).addTo(layers).bindTooltip(esc(t('routes.unservedAt', { n, city: pl.city })), { direction: 'bottom', offset: [0, 14] }).on('click', () => { if (layout() === 'phone') { tab = 'groups'; setSnap('half'); rerender(); } }); }
}
function fit(anim = true) {
  if (!map || !sum) return;
  const pts = (sel ? sum.routes.filter((r) => r.vehicle.id === sel) : sum.routes).flatMap((r) => r.path);
  if (!pts.length) return;
  const ph = layout() === 'phone';
  map.fitBounds(pts, { paddingTopLeft: [24, ph ? 70 : 24], paddingBottomRight: [24, ph ? 200 : 24], animate: anim, maxZoom: 13 });
}

// ---------------- phone sheet (peek / half / full) ----------------
function setSnap(s) { snap = s; root.querySelector('.psheet').dataset.snap = s; }
function phoneSheet(el) {
  const head = el.querySelector('.psheet-h');
  let y0 = 0, h0 = 0, active = false, moved = false;
  const heights = () => ({ peek: 150, half: innerHeight * 0.52, full: innerHeight * 0.86 });
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; active = true; moved = false; y0 = e.clientY; h0 = el.getBoundingClientRect().height; el.style.transition = 'none'; head.setPointerCapture(e.pointerId); });
  head.addEventListener('pointermove', (e) => { if (!active) return; const dy = y0 - e.clientY; if (Math.abs(dy) > 4) moved = true; el.style.height = `${Math.max(110, Math.min(innerHeight * 0.92, h0 + dy))}px`; });
  const up = () => {
    if (!active) return; active = false; el.style.transition = '';
    const hNow = el.getBoundingClientRect().height, H = heights();
    el.style.height = '';
    if (!moved) { setSnap(snap === 'peek' ? 'half' : 'peek'); return; }
    setSnap(Object.entries(H).sort((a, b) => Math.abs(a[1] - hNow) - Math.abs(b[1] - hNow))[0][0]);
    haptic(6);
  };
  head.addEventListener('pointerup', up); head.addEventListener('pointercancel', up);
}

export default view;

/** Pošalji vozaču (plan 3a): the driver's sheet as a link — only what the driver needs; Viber / WhatsApp / SMS / copy. */
async function sendSheet(vehicleId) {
  const pkg = driverPackage(vehicleId), v = get(vehicleId), drv = driverOf(v);
  if (!pkg) { toast(t('drv.noRoute')); return; }
  const url = viewerUrl(await encodePkg(pkg));
  const first = (drv?.name || '').split(' ')[0];
  const plan = all('plan')[0] || {};
  const msg = t('drv.msg', { name: first ? ' ' + first : '', trip: plan.name || '', date: plan.date ? fmtDate(plan.date, { weekday: 'short', day: 'numeric', month: 'long' }) : '', v: pkg.veh.filter(Boolean).join(' · '), url });
  const ph = String(drv?.phone || '').replace(/[^\d+]/g, ''), q = encodeURIComponent(msg);
  const s = sheet({
    title: t('drv.send'), sub: pkg.veh.filter(Boolean).join(' · '), size: 'sm', className: 'send-sheet',
    body: `${drv ? `<div class="set-row send-drv"><span class="avatar">${esc(drv.name.split(' ').map((x) => x[0]).join('').slice(0, 2))}</span><div class="set-t"><b>${esc(drv.name)}</b><small>${esc(t('role.driver'))}${drv.phone ? ' · ' + esc(drv.phone) : ''}</small></div></div>` : `<p class="hint">${esc(t('drv.noDriver'))}</p>`}
      <p class="hint">${esc(t('drv.gets'))}</p>
      <ul class="send-list"><li>${icon('check')}${esc(t('drv.g.stops'))}</li><li>${icon('check')}${esc(t('drv.g.names'))}</li><li>${icon('check')}${esc(t('drv.g.phones'))}</li><li class="no">${icon('x')}${esc(t('drv.g.no'))}</li></ul>
      <div class="rem-apps">${[['viber', 'Viber', 'chat'], ['whatsapp', 'WhatsApp', 'chat'], ['sms', 'SMS', 'phone']].map(([k, l, ic]) => `<button type="button" class="btn" data-share="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}</div>
      <p class="hint">${esc(t('drv.until', { d: fmtDate(pkg.exp, { day: 'numeric', month: 'long' }) }))}</p>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('drv.copy'), kind: 'primary', onClick: () => { copy(); return false; } }],
  });
  async function copy() { try { await navigator.clipboard.writeText(url); toast(t('drv.copied')); } catch { toast(url); } }
  s.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-share]'); if (!b) return;
    const L = { viber: `viber://forward?text=${q}`, whatsapp: `https://wa.me/${ph.replace(/^\+/, '')}?text=${q}`, sms: `sms:${ph}?&body=${q}` };
    go(L[b.dataset.share]);
  });
}
