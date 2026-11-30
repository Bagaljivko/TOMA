// Dani putovanja (plan 6.4) — the pieces of screen for the trip day by day: the day strip in Rute, a day without driving,
// the return before it is made, a day trip as a list, the 'Izlet' sheet, the vehicle for the way home, and the
// 'Program po danima' card on Pregled. The logic is in src/days.js; Rute (views/routes.js) puts the pieces in place.
import { live } from '../cancel.js';
import { all, get, create, createMany, update, updateMany, remove, removeMany } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast, fmtNum, fmtClock, fmtDur, fmtDate, confirmSheet } from '../ui.js';
import { planSummary, groupColor, vehicleColor } from '../model.js';
import { tripDays, tripInfo, returnInfo, reverseRoutes, outSig, defaultReturnStart, parseStay, parseClock, fmtStay, pickVehicles } from '../days.js';
import { searchPlaces } from '../geo.js';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const noon = (d) => d + 'T12:00';
const vNo = (v) => `V${(v.order ?? 0) + 1}`;
/** 'Pet 11.' */
export const dayShort = (d) => cap(fmtDate(noon(d.date), { weekday: 'short', day: 'numeric' }).replace(',', '')).replace(/(\d)$/, '$1.');
export const dayKind = (d) => t('day.k.' + d.kind);
/** 'ned, 13. decembar 2026. · Povratak' — the line under the screen title */
export const daySub = (d) => [fmtDate(noon(d.date)), d.kind === 'trip' ? d.trip.name || dayKind(d) : d.kind === 'free' ? t('day.sub.free') : dayKind(d)].join(' · ');

/** The day strip: the app's segmented control, one two-line button per day. */
export function daysHtml(days, on) {
  if (days.length < 2) return '';
  return `<div class="seg dy-seg" role="radiogroup" aria-label="${esc(t('day.strip'))}">${days.map((d) => `<button type="button" role="radio" aria-checked="${d.i === on}" class="${d.i === on ? 'on' : ''}" data-day="${d.i}" data-kind="${d.kind}"><small>${esc(dayShort(d))}</small><span>${esc(dayKind(d))}</span></button>`).join('')}</div>`;
}

/** A day at the destination with nothing planned. */
export function freeHtml(day) {
  return `<div class="sec dy-empty" data-dy="free">
    <p class="muted dy-lead">${esc(t('day.free'))}</p>
    <button type="button" class="set-row btnrow dy-add" data-act="addTrip" data-date="${esc(day.date)}"><span class="set-ic">${icon('route')}</span><span class="set-t"><b>${esc(t('day.addTrip'))}</b><small>${esc(t('day.addTripSub'))}</small></span><span class="al-chev">${icon('chevR')}</span></button>
    <p class="hint">${esc(t('day.auto'))}</p></div>`;
}

/** The return day before the return exists. */
export function returnEmptyHtml() {
  const used = new Set(all('group').map((g) => g.hotelId).filter(Boolean));
  const outs = all('hotel', (h) => used.has(h.id) && TIME.test(h.checkOut || '')).map((h) => h.checkOut).sort();
  return `<div class="sec dy-empty" data-dy="back">
    <div class="sec-h"><h2>${esc(t('day.k.back'))}</h2><span class="tag">${esc(t('day.notMade'))}</span></div>
    <label class="al-row dy-leave"><span class="al-l"><b>${esc(t('day.leave'))}</b><small>${esc(outs[0] ? t('day.leaveHint', { t: outs[0] }) : t('day.leaveNoHint'))}</small></span><input class="al-num" type="text" inputmode="numeric" maxlength="5" data-ret-start value="${esc(defaultReturnStart())}" aria-label="${esc(t('day.leave'))}"></label>
    <button type="button" class="btn primary wide dy-make" data-act="makeReturn">${icon('spark')}<span>${esc(t('day.make'))}</span></button>
    <p class="hint">${esc(t('day.makeHint'))}</p><p class="hint">${esc(t('day.oneSource'))}</p></div>`;
}

/** Above the return's vehicles: out of date / people without a way home. */
export function returnNotesHtml(ret) {
  const start = ret.routes[0]?.route.start || '';
  return `<label class="al-row dy-leave dy-restart"><span class="al-l"><b>${esc(t('day.leave'))}</b><small>${esc(t('day.leaveAll'))}</small></span><input class="al-num" type="text" inputmode="numeric" maxlength="5" data-ret-restart value="${esc(start)}" aria-label="${esc(t('day.leave'))}"></label>
    ${ret.stale ? `<div class="note al-over dy-plain dy-stale" data-dy-stale>${icon('warn')}<span>${esc(t('day.stale'))}</span><button type="button" class="btn small" data-act="remakeReturn">${esc(t('day.remake'))}</button></div>` : ''}
    ${ret.left.length ? `<p class="note al-over" data-dy-left>${icon('warn')}<span>${esc(tn('day.left', ret.left.length))}</span></p>` : ''}`;
}
export const returnFootHtml = (ret) => `<p class="hint dy-foot">${esc(t('day.fromOut'))}${ret.stale ? '' : ` <button type="button" class="link" data-act="remakeReturn">${esc(t('day.remake'))}</button>`}</p>`;

/** Make (or make again) the way home from the outbound routes. → how many vehicles drive home */
export function makeReturn(start) {
  const routes = all('route').filter((r) => all('passenger', live((p) => p.vehicleId === r.vehicleId)).length);
  const legs = reverseRoutes(routes, start, outSig());
  if (!legs.length) return 0;
  // one leg per set of travelers, under a fixed id: two devices that both make the return end up with the same records, not doubles
  const planId = all('plan')[0]?.id, sent = (id) => { const o = get(id); return o && o.sentSig ? { sentSig: o.sentSig, sentAt: o.sentAt, sentTo: o.sentTo, sentOld: o.sentOld } : {}; }, // making it again keeps what was sent (plan 6.8)
    fresh = legs.map((l, i) => ({ id: `leg_b_${l.paxOf}`, type: 'leg', planId, order: i, ...l, ...sent(`leg_b_${l.paxOf}`) })), keep = new Set(fresh.map((l) => l.id));
  const old = all('leg', (l) => l.kind === 'back' && !keep.has(l.id)).map((l) => l.id);
  if (old.length) removeMany(old);
  createMany(fresh);
  return legs.length;
}
/** A new time for leaving the hotel on a return that is already made (every vehicle). → false when it is not a time */
export function setReturnStart(text) {
  const start = parseClock(text);
  if (!start) return false;
  const ch = all('leg', (l) => l.kind === 'back' && l.start !== start).map((l) => [l.id, { start }]);
  if (ch.length) updateMany(ch);
  return true;
}
export async function remakeReturn() {
  const cur = all('leg', (l) => l.kind === 'back');
  if (!(await confirmSheet({ title: t('day.remakeT'), text: t('day.remakeQ'), ok: t('day.remake') }))) return;
  const n = makeReturn(cur[0]?.start || defaultReturnStart());
  toast(n ? tn('day.made', n) : t('day.noOut'));
}

/** Which bus drives a return leg — the travelers stay the same. */
export function changeVehicleSheet(leg, riders) {
  const busy = new Set(all('leg', (l) => l.kind === 'back' && l.id !== leg.id).map((l) => l.vehicleId));
  const list = all('vehicle').filter((v) => !busy.has(v.id));
  const s = sheet({ title: t('day.changeT'), sub: t('day.changeHint'), size: 'sm', className: 'dy-change',
    body: `<div class="list">${list.map((v) => `<button type="button" class="vcard ${v.id === leg.vehicleId ? 'on' : ''}" data-to="${v.id}" style="--c:${vehicleColor(v)}"><span class="vbadge">${esc(vNo(v))}</span><span class="vmain"><b>${esc(v.name)}</b><small>${esc(t('day.seatsFor', { s: v.seats, n: riders }))}</small></span>${v.seats < riders ? `<span class="tag">${esc(t('day.tooSmall'))}</span>` : ''}</button>`).join('')}</div>` });
  s.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-to]'); if (!b) return;
    const prev = leg.vehicleId; s.close();
    if (b.dataset.to === prev) return;
    update(leg.id, { vehicleId: b.dataset.to });
    toast(t('day.changed', { v: get(b.dataset.to).name }), { action: t('common.undo'), onAction: () => update(leg.id, { vehicleId: prev }) });
  });
}

/** A day trip in Rute: hotel → places → hotel, with who goes and in what. */
export function tripHtml(ti) {
  const { leg, hotel } = ti;
  const li = (cls, n, name, small, time, sub) => `<li class="stop ${cls} dy-stop"><span class="spin-n">${n}</span><span class="smain"><b>${esc(name)}</b><small>${esc(small)}</small></span><span class="seta"><b>${esc(time)}</b><small>${esc(sub)}</small></span></li>`;
  return `<div class="sec stops dy-trip" style="--c:var(--text)" data-dy="trip" data-trip="${leg.id}">
    <div class="sec-h"><h2>${esc(leg.name || t('tr.title'))}</h2><span class="muted">${fmtNum(Math.round(ti.km))} km · ${fmtDur(ti.back - ti.start)}</span><button type="button" class="btn small" data-act="editTrip" data-leg="${leg.id}">${icon('edit')}<span>${esc(t('tr.edit'))}</span></button></div>
    <ol class="stoplist">
      ${hotel ? li('drop', icon('hotel'), hotel.name, hotel.address || '', fmtClock(ti.start), t('tr.departs')) : ''}
      ${ti.stops.map((s) => li('pickup', s.n, s.place.name, s.located ? [s.place.address, s.leg ? `${fmtNum(Math.round(s.leg))} km` : ''].filter(Boolean).join(' · ') : t('tr.noLoc'), s.arrive == null ? '—' : fmtClock(s.arrive), t('tr.stayOf', { t: fmtStay(s.stay) }))).join('')}
      ${hotel ? li('drop', icon('hotel'), hotel.name, '', fmtClock(ti.back), t('tr.return')) : ''}
    </ol>
    ${tripWhoHtml(ti)}
    ${ti.short ? `<p class="note al-over" data-dy-short>${icon('warn')}<span>${esc(t('tr.short', { n: ti.short }))}</span></p>` : ''}
    ${ti.missing ? `<p class="note al-over dy-plain" data-dy-missing>${icon('warn')}<span>${esc(tn('tr.missing', ti.missing))}</span></p>` : ''}
    ${leg.note ? `<p class="note">${icon('info')}<span>${esc(leg.note)}</span></p>` : ''}</div>`;
}
/** Under a place in the Izlet sheet: how far, how long, when the group gets there. */
const plSub = (x) => (x.located ? [x.leg ? `${fmtNum(Math.round(x.leg))} km · ${fmtDur(Math.round((x.leg / (x.leg < 20 ? 32 : 76)) * 60))}` : '', x.arrive != null ? t('tr.arrive', { t: fmtClock(x.arrive) }) : ''].filter(Boolean).join(' · ') : t('tr.noLoc'));
const tripWhoHtml = (ti) => `<p class="hint dy-who">${esc(t('tr.goes', { g: ti.groups.map((g) => g.name).join(', ') || t('tr.nobody') }))} · ${esc(tn('pax.count', ti.pax))} · ${esc(ti.vehicles.map(vNo).join(', ') || '—')} (${esc(t('tr.seats', { s: ti.seats, n: ti.pax }))})</p>`;

/** 'Izlet': name, when it leaves the hotel, the places with their stays, who goes, in which vehicles. */
export function tripSheet({ date, leg = null }) {
  const hotels = all('hotel', (h) => all('group', (g) => g.hotelId === h.id).length);
  if (!hotels.length) { toast(t('tr.noHotel')); return; }
  const st = leg
    ? { name: leg.name || '', start: leg.start || '09:30', hotelId: get(leg.hotelId) ? leg.hotelId : hotels[0].id, places: (leg.places || []).map((p) => ({ ...p })), groupIds: [...(leg.groupIds || [])], vehicleIds: [...(leg.vehicleIds || [])], note: leg.note || '' }
    : { name: '', start: '09:30', hotelId: hotels[0].id, places: [], groupIds: null, vehicleIds: null, note: '' };
  let autoVeh = !leg, found = [], msg = '', query = '';
  const groupsOf = () => all('group', (g) => g.hotelId === st.hotelId);
  const paxOf = (ids) => all('passenger', live((p) => ids.includes(p.groupId))).length;
  if (!st.groupIds) st.groupIds = groupsOf().map((g) => g.id);
  const info = () => tripInfo({ ...st, kind: 'trip', date });
  const s = sheet({
    title: t('tr.title'), sub: [fmtDate(noon(date), { weekday: 'short', day: 'numeric', month: 'long' }), get(st.hotelId)?.name].filter(Boolean).join(' · '), size: 'md', className: 'dy-sheet al-sheet', body: '',
    actions: leg ? [{ label: t('tr.delete'), kind: 'ghost', onClick: () => { del(); return false; } }, { label: t('common.save'), kind: 'primary', onClick: save }] : [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('tr.add'), kind: 'primary', onClick: save }],
  });
  const B = s.body;
  const keep = () => {
    for (const el of B.querySelectorAll('[data-f]')) st[el.dataset.f] = el.value;
    for (const el of B.querySelectorAll('[data-stay]')) { const p = st.places[+el.dataset.stay], m = parseStay(el.value); if (!p) continue; if (m != null) { p.stay = m; delete p.typed; } else p.typed = el.value; }
    const clock = parseClock(st.start); if (clock) st.start = clock;
    query = B.querySelector('[data-q]')?.value ?? query;
  };
  const draw = () => {
    if (autoVeh) st.vehicleIds = pickVehicles(all('vehicle'), paxOf(st.groupIds));
    const ti = info();
    B.innerHTML = `<label class="fld"><span>${esc(t('tr.name'))}</span><input type="text" data-f="name" maxlength="80" value="${esc(st.name)}" placeholder="${esc(t('tr.namePh'))}" autocomplete="off"></label>
      ${hotels.length > 1 ? `<label class="al-row dy-first"><span class="al-l"><b>${esc(t('tr.fromHotel'))}</b></span><select class="al-date" data-hotel>${hotels.map((h) => `<option value="${h.id}" ${h.id === st.hotelId ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select></label>` : ''}
      <label class="al-row ${hotels.length > 1 ? '' : 'dy-first'}"><span class="al-l"><b>${esc(t('day.leave'))}</b><small>${esc(get(st.hotelId)?.name || '')}</small></span><input class="al-num" type="text" inputmode="numeric" maxlength="5" data-f="start" value="${esc(st.start)}" aria-label="${esc(t('day.leave'))}"></label>
      <div class="sec-h dy-h"><h3>${esc(t('tr.places'))}</h3><span class="muted">${esc(t('tr.stay'))}</span></div>
      <div class="al-rows" data-places>${ti.stops.map((x, i) => `<div class="al-row" data-pl="${i}"><span class="al-l"><b>${i + 1} · ${esc(x.place.name)}</b><small data-pl-sub>${esc(plSub(x))}</small></span>
        <span class="dy-pl-a"><input class="al-num dy-stay ${x.place.typed != null ? 'bad' : ''}" type="text" maxlength="12" data-stay="${i}" value="${esc(x.place.typed ?? fmtStay(x.stay))}" aria-label="${esc(t('tr.stayLabel', { p: x.place.name }))}"><button type="button" class="btn dy-rm" data-rm="${i}" aria-label="${esc(t('tr.remove', { p: x.place.name }))}">${icon('x')}</button></span></div>`).join('')}</div>
      <div class="pin-search dy-search"><label class="search">${icon('search')}<input type="search" data-q enterkeyhint="search" placeholder="${esc(t('tr.searchPh'))}" aria-label="${esc(t('tr.searchPh'))}" autocomplete="off" value="${esc(query)}"></label><button type="button" class="btn small" data-act="find">${esc(t('geo.find'))}</button></div>
      <div class="geo-res" data-res ${found.length || msg || query.trim() ? '' : 'hidden'}>${found.map((r, i) => `<button type="button" data-geo-i="${i}">${icon('pin')}<span><b>${esc(r.name)}</b><small>${esc([r.street, r.area, r.city].filter(Boolean).join(', '))}</small></span></button>`).join('')}
        ${msg ? `<span class="geo-note">${esc(msg)}</span>` : ''}${query.trim() ? `<button type="button" data-act="addPlain">${icon('plus')}<span><b>${esc(t('tr.addPlain', { q: query.trim() }))}</b></span></button>` : ''}${found.length ? `<span class="geo-note">${esc(t('geo.credit'))}</span>` : ''}</div>
      <div class="al-row dy-backrow"><span class="al-l"><b>${esc(t('tr.backAt'))}</b><small>${esc(t('tr.computed'))}</small></span><b class="dy-back" data-back>${ti.stops.length ? fmtClock(ti.back) : '—'}</b></div>
      <div class="sec-h dy-h"><h3>${esc(t('tr.who'))}</h3><span class="muted" data-pax>${esc(tn('pax.count', ti.pax))}</span></div>
      <div class="chips wrap" data-groups>${groupsOf().map((g) => `<button type="button" class="chip ${st.groupIds.includes(g.id) ? 'on' : ''}" aria-pressed="${st.groupIds.includes(g.id)}" data-g="${g.id}" style="--c:${groupColor(g)}"><i class="sw"></i>${esc(g.name)} · ${paxOf([g.id])}</button>`).join('')}</div>
      <div class="sec-h dy-h"><h3>${esc(t('tr.vehicles'))}</h3><span class="muted" data-seats>${esc(t('tr.seats', { s: ti.seats, n: ti.pax }))}</span></div>
      <div class="chips wrap" data-vehicles>${all('vehicle').map((v) => `<button type="button" class="chip ${st.vehicleIds.includes(v.id) ? 'on' : ''}" aria-pressed="${st.vehicleIds.includes(v.id)}" data-v="${v.id}" style="--c:${vehicleColor(v)}"><i class="sw"></i>${esc(vNo(v))} · ${v.seats}</button>`).join('')}</div>
      ${ti.short ? `<p class="note al-over" data-short>${icon('warn')}<span>${esc(t('tr.short', { n: ti.short }))}</span></p>` : ''}
      <label class="fld dy-note"><span>${esc(t('tr.note'))}</span><input type="text" data-f="note" maxlength="300" value="${esc(st.note)}" autocomplete="off"></label>`;
  };
  draw();
  /** A time or a stay changed: the numbers follow, the fields stay where they are (a full redraw would eat the tap that ended the typing). */
  const soft = () => {
    keep();
    const ti = info();
    B.querySelectorAll('[data-pl]').forEach((row, i) => { if (ti.stops[i]) row.querySelector('[data-pl-sub]').textContent = plSub(ti.stops[i]); });
    B.querySelector('[data-back]').textContent = ti.stops.length ? fmtClock(ti.back) : '—';
    for (const el of B.querySelectorAll('[data-stay]')) { const p = st.places[+el.dataset.stay]; if (p && p.typed == null) el.value = fmtStay(p.stay); }
    const sEl = B.querySelector('[data-f="start"]'); if (parseClock(sEl.value)) sEl.value = st.start;
  };
  async function find() {
    keep();
    if (!query.trim()) return;
    if (navigator.onLine === false) { found = []; msg = t('geo.offline'); draw(); return; }
    msg = t('geo.searching'); found = []; draw();
    try { found = await searchPlaces(query); msg = found.length ? '' : t('geo.none'); } catch (e) { found = []; msg = t('geo.err.' + (e.code || 'network')); }
    if (B.isConnected) { keep(); draw(); }
  }
  const addPlace = (p) => { keep(); st.places.push({ stay: 60, ...p }); found = []; msg = ''; query = ''; draw(); B.querySelector(`[data-pl="${st.places.length - 1}"]`)?.scrollIntoView({ block: 'nearest' }); };
  B.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('[data-q]')) { e.preventDefault(); find(); } });
  B.addEventListener('input', (e) => { if (e.target.matches('.al-num')) e.target.classList.remove('bad'); });
  B.addEventListener('change', (e) => {
    if (e.target.matches('[data-hotel]')) { keep(); st.hotelId = e.target.value; st.groupIds = groupsOf().map((g) => g.id); draw(); }
    else if (e.target.matches('[data-stay]')) { e.target.classList.toggle('bad', parseStay(e.target.value) == null); soft(); } // a mistyped stay is kept as typed and marked — never quietly put back
    else if (e.target.matches('[data-f="start"]')) { e.target.classList.toggle('bad', !parseClock(e.target.value)); soft(); }
  });
  B.addEventListener('click', (e) => {
    const g = e.target.closest('[data-g]'), v = e.target.closest('[data-v]'), rm = e.target.closest('[data-rm]'), pick = e.target.closest('[data-geo-i]');
    if (g) { keep(); st.groupIds = st.groupIds.includes(g.dataset.g) ? st.groupIds.filter((x) => x !== g.dataset.g) : [...st.groupIds, g.dataset.g]; draw(); }
    else if (v) { keep(); autoVeh = false; st.vehicleIds = st.vehicleIds.includes(v.dataset.v) ? st.vehicleIds.filter((x) => x !== v.dataset.v) : [...st.vehicleIds, v.dataset.v]; draw(); }
    else if (rm) { keep(); st.places.splice(+rm.dataset.rm, 1); draw(); }
    else if (pick) { const r = found[+pick.dataset.geoI]; addPlace({ name: r.name, address: [r.street, r.city].filter(Boolean).join(', '), lat: r.lat, lng: r.lng }); }
    else if (e.target.closest('[data-act=find]')) find();
    else if (e.target.closest('[data-act=addPlain]')) { keep(); addPlace({ name: query.trim().slice(0, 80) }); }
  });

  function save() {
    const bad = [...B.querySelectorAll('[data-stay]')].filter((el) => parseStay(el.value) == null);
    B.querySelectorAll('.al-num.bad').forEach((el) => el.classList.remove('bad'));
    if (bad.length) { bad.forEach((el) => el.classList.add('bad')); toast(t('tr.badStay')); return false; }
    keep();
    if (!parseClock(st.start)) { B.querySelector('[data-f="start"]').classList.add('bad'); toast(t('day.badTime')); return false; }
    const name = st.name.trim() || st.places.map((p) => p.name).join(', ').slice(0, 80);
    if (!name) { toast(t('tr.need')); return false; }
    const fields = { kind: 'trip', date, name, start: parseClock(st.start), hotelId: st.hotelId, places: st.places.map((p) => ({ name: String(p.name || '').slice(0, 80), address: String(p.address || '').slice(0, 120), ...(Number.isFinite(p.lat) && Number.isFinite(p.lng) ? { lat: p.lat, lng: p.lng } : {}), stay: p.stay || 0 })), groupIds: st.groupIds, vehicleIds: st.vehicleIds, note: st.note.trim().slice(0, 300) };
    if (leg) update(leg.id, fields); else create('leg', { planId: all('plan')[0]?.id, ...fields });
    toast(t('tr.saved'));
  }
  async function del() {
    if (!(await confirmSheet({ title: t('tr.delete'), text: t('tr.deleteQ', { n: leg.name || t('tr.title') }), ok: t('tr.delete'), danger: true }))) return;
    remove(leg.id); s.close(); toast(t('tr.deleted'));
  }
}

/** Pregled: the trip day by day — one row per day, a neutral tag saying where it stands; a row opens that day in Rute. */
export function programHtml() {
  const days = tripDays();
  if (days.length < 2) return '';
  const plan = all('plan')[0] || {}, out = planSummary(), ret = returnInfo();
  const nights = Math.max(0, Math.round((new Date(noon(days.at(-1).date)) - new Date(noon(days[0].date))) / 864e5));
  const veh = (n) => `${n} ${tn('dash.vehicles', n)}`;
  const city = (p) => p?.city || p?.name || '';
  const row = (d) => {
    let title = dayKind(d), line = '', tag = '';
    if (d.kind === 'out') {
      const used = out.routes.filter((r) => r.riders.length);
      line = used.length ? [`${fmtClock(out.firstStart)} ${city(used.reduce((a, b) => (b.start < a.start ? b : a)).stops[0]?.place)} → ${fmtClock(out.lastArrival)} ${plan.destination || ''}`.trim(), veh(out.used)].join(' · ') : t('pg.noRoutes');
      tag = out.unserved.length ? t('pg.unserved', { n: out.unserved.length }) : used.length ? t('pg.ready') : '';
    } else if (d.kind === 'trip') {
      const ti = tripInfo(d.trip);
      title = `${dayKind(d)} · ${d.trip.name || ''}`;
      line = [`${fmtClock(ti.start)} – ${fmtClock(ti.back)}`, veh(ti.vehicles.length), tn('pax.count', ti.pax)].join(' · ');
      tag = ti.short ? t('pg.noSeats') : ti.missing ? t('pg.noLoc') : t('pg.ready');
    } else if (d.kind === 'back') {
      line = ret.made ? `${t('pg.fromHotel', { t: fmtClock(ret.start) })} → ${fmtClock(ret.end)} ${city(ret.lastPlace)}`.trim() : t('pg.backNone');
      tag = !ret.made ? t('day.notMade') : ret.stale || ret.left.length ? t('pg.check') : t('pg.ready');
    } else line = t('pg.free');
    const [wd, dn] = dayShort(d).split(' ');
    return `<a class="set-row btnrow dy-day" href="#/rute?d=${d.i}" data-day-row="${d.i}" data-kind="${d.kind}"><span class="set-ic dy-date"><small>${esc(wd.toLowerCase())}</small><b>${esc(dn)}</b></span><span class="set-t"><span class="dy-ttl"><b>${esc(title)}</b>${tag ? `<span class="tag" data-day-tag>${esc(tag)}</span>` : ''}</span><small>${esc(line)}</small></span></a>`;
  };
  return `<section class="dash-card dy-program" data-program><header><h2>${esc(t('pg.title'))}</h2><span class="muted dy-span">${esc([tn('pg.days', new Set(days.map((d) => d.date)).size), nights ? tn('dx.nights', nights) : ''].filter(Boolean).join(' · '))}</span></header>${days.map(row).join('')}</section>`;
}
