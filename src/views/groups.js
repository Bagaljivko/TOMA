// Grupe i putnici — groups (kind, hotel, contact, pickups) and their passengers with tags:
// family, child/age, gender, "wants to be with", free tags (diet, mobility…), note.
// Desktop: groups | passengers | passenger editor. Tablet: groups | passengers (+ sheet). Phone: list → group → sheet.
import { markNote, markOut } from '../demomark.js';
import { live, isCancelled } from '../cancel.js';
import { field, formData } from '../fields.js';
import { all, get, create, update, updateMany, removeMany, restore, undoTop, currentUser, local, pageSpace, dump, isSample } from '../store.js';
import { hostedParentsUrl, revokeHostedParents } from '../hosted.js';
import { t, tn } from '../i18n.js';
import { sampleTagHtml, pimg, esc, icon, fullName, layout, sheet, bindMenu, menu, toast, modKey, resizer, isTyping, fmtAgo, seg, onSeg, confirmSheet, meBtn, fmtDate, closeTopSheet } from '../ui.js';
import { groupColor, groupPax, groupStatus, vehicleColor, hhmm, dateRange, planSummary } from '../model.js';
import { validate } from '../schema.js';
import { openProfile } from './profiles.js';
import { commsSheet } from './commsui.js';
import { shareButton, nativeShare, copyForViber } from './sendhelp.js';
import { travelerPackage, encodePkg, viewerUrl, pkgSig, sameSig, demoPkg } from '../share.js';
import { qrSvg } from '../feedback.js';
import { openPreview, closePreview, previewLinks, firstMinOf } from '../preview.js';
import { packingTemplate } from './trip.js';
import { go } from '../nav.js';
import { ageOn } from '../docs.js';
import { roomNo } from '../allotment.js';
import { guideLinkSheet, guideStale } from './guideui.js';
import { paySheet } from './payui.js';
import { cancelSheet, restoreTraveler } from './cancelui.js';
import { notesSheet } from './notesui.js';
import { sampleNudge } from '../samplewarn.js';
import { statusPlannerSheet, statusTagHtml } from './statusui.js';
import { paymentIdsOf, groupStanding } from '../payments.js';

const KINDS = ['school', 'seniors', 'families', 'company', 'individual'];
const PRESET_TAGS = ['vođa grupe', 'vegetarijanac', 'alergija', 'otežano kretanje', 'dečje sedište', 'prizemlje'];
const selIds = new Set(); let lastSel = null; // desktop: travelers ticked for a bulk action
let root, app, gid = null, pid = null, q = '', pq = '', filter = 'all', ofilter = 'all', cxOpenFor = null;

let qRaf = 0, pqRaf = 0;
const view = {
  id: 'grupe',
  mount(el, ctx) {
    root = el; app = ctx;
    for (const ev of ['input', 'change', 'click']) el.addEventListener(ev, (e) => { if (e.target.closest?.('[data-slot=editor] .pax-form') && !e.target.closest('[data-act=cancel], button[type=submit]')) edDirty = true; }, true);
    el.addEventListener('focusout', () => { if (editorPending) setTimeout(() => { const slot = root?.querySelector('[data-slot=editor]'); if (editorPending && !edDirty && !(slot && slot.contains(document.activeElement))) { editorPending = false; drawEditor(); } }, 60); }); // only when focus has left the form altogether (its own Save / picker buttons keep it) // the redraw held back while typing happens when the field is left
    el.innerHTML = `
      <header class="vh">
        <button type="button" class="icon-btn back" data-act="back" aria-label="${esc(t('groups.all'))}" title="${esc(t('groups.all'))}" hidden>${icon('chevL')}</button>
        <div class="vh-t"><h1 data-slot="title">${esc(t('nav.groups'))}</h1><p class="sub" data-slot="sub"></p></div>
        <div class="vh-a">
          <button type="button" class="btn only-phone" data-act="editGroup" hidden>${icon('edit')}<span>${esc(t('group.edit'))}</span></button>
          <button type="button" class="btn" data-act="newPax" title="${esc(t('groups.newPax'))}">${icon('plus')}<span>${esc(t('groups.newPax'))}</span></button>
          <button type="button" class="btn primary" data-act="newGroup" title="${esc(t('groups.new'))} (N)">${icon('plus')}<span>${esc(t('groups.new'))}</span></button>
          ${meBtn()}
        </div>
      </header>
      <div class="panes">
        <aside class="pane side" data-pane="left"><div class="pane-tools"><label class="search">${icon('search')}<input type="search" data-q placeholder="${esc(t('groups.search'))}" aria-label="${esc(t('groups.search'))}"></label></div><div class="pane-scroll" data-slot="groups"></div></aside>
        <div class="gutter" data-g="left"></div>
        <div class="pane main-pane"><div class="pane-scroll" data-slot="detail"></div></div>
        <div class="gutter" data-g="right"></div>
        <aside class="pane side" data-pane="right"><div class="pane-scroll" data-slot="editor"></div></aside>
      </div>`;
    resizer(el.querySelector('[data-g=left]'), el.querySelector('[data-pane=left]'), { key: 'groups-left', min: 260, max: 520, fallback: 310 });
    resizer(el.querySelector('[data-g=right]'), el.querySelector('[data-pane=right]'), { key: 'groups-right', min: 300, max: 560, dir: -1, fallback: 330 });
    el.addEventListener('click', onClick);
    el.addEventListener('input', (e) => {
      // once per frame at most, however fast the keys come (the list is rebuilt from the latest text)
      if (e.target.matches('[data-q]')) { q = e.target.value; cancelAnimationFrame(qRaf); qRaf = requestAnimationFrame(drawGroups); }
      if (e.target.matches('[data-pq]')) { pq = e.target.value; cancelAnimationFrame(pqRaf); pqRaf = requestAnimationFrame(drawPax); }
    });
    el.addEventListener('keydown', (e) => {
      const row = e.target.closest('[data-p]');
      if (!row) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const rows = [...root.querySelectorAll('[data-p]')]; rows[rows.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus(); e.preventDefault(); }
      if (e.key === 'Enter') openPax(row.dataset.p);
    });
    onSeg(el, 'gview', (v) => { local.set('groups-view', v); if (!gid) root.querySelector('[data-slot=detail]').innerHTML = overviewHtml(); });
    bindMenu(el, '[data-g-id]', (n) => groupMenu(get(n.dataset.gId)), (n) => get(n.dataset.gId)?.name);
    bindMenu(el, '[data-p]', (n) => paxMenu(get(n.dataset.p)), (n) => fullName(get(n.dataset.p) || {}));
  },
  show(params, query) {
    if ((params[0] || null) !== gid) { selIds.clear(); lastSel = null; }
    gid = params[0] && get(params[0]) ? params[0] : null; // no group → the trip overview (all layouts)
    pid = query.get('p') || (gid && pid && get(pid)?.groupId === gid ? pid : null);
    this.render();
    if (pid && layout() !== 'desktop') { const id = pid; requestAnimationFrame(() => editSheet(get(id))); }
    const once = (k) => { const on = query.get(k) === '1'; if (on) { const [path, q = ''] = location.hash.split('?'), sp = new URLSearchParams(q); sp.delete(k); history.replaceState(null, '', `${location.pathname}${location.search}${path}${sp.toString() ? '?' + sp : ''}`); } return on; }; // a one-shot Pregled link: it must not come back on reload or a language switch
    if (!gid && once('new')) requestAnimationFrame(() => groupSheet()); // Pregled (3 koraka) → "Grupa ručno"
    if (gid && once('parents')) { const id = gid; requestAnimationFrame(() => parentsSheet(get(id))); } // Pregled → "Pošalji ponovo"
    if (gid && once('pay')) { const id = gid; requestAnimationFrame(() => paySheet(id)); } // Pregled → overdue payments
    if (gid && once('glink')) { const id = gid; requestAnimationFrame(() => guideLinkSheet(get(id))); } // the screen guide → "Otvori u TOMI" on the guide's list
    if (gid && query.get('guide') === '1') { const id = gid; requestAnimationFrame(() => guideSheet(get(id))); } // Pregled → "Dodeli"/
  },
  layoutChanged() { this.render(); },
  render() {
    if (!root) return;
    const ph = layout() === 'phone';
    const g = gid && get(gid);
    root.classList.toggle('has-detail', !!g);
    root.classList.toggle('ov', !g);
    root.querySelector('[data-act=back]').hidden = !g;
    root.querySelector('[data-act=newPax]').hidden = !g;
    root.querySelector('.vh [data-act=editGroup]').hidden = !(ph && g);
    root.querySelector('[data-act=newGroup]').hidden = !!(ph && g);
    root.querySelector('[data-slot=title]').textContent = ph && g ? g.name : t('nav.groups');
    const pax = all('passenger', live());
    root.querySelector('[data-slot=sub]').textContent = ph && g ? `${tn('pax.count', groupPax(g.id).length)} · ${get(g.hotelId)?.name || ''}` : t('groups.sub', { g: all('group').length, p: pax.length });
    drawGroups();
    root.querySelector('[data-slot=detail]').innerHTML = g ? detailHtml(g) : overviewHtml();
    drawPax();
    if (typingInEditor()) editorPending = true; else { editorPending = false; drawEditor(); } // never redraw the inline form under the finger that is typing in it (a sync pull, another tab, a vehicle change used to put the stored value back and drop the focus)
  },
  keys(e) {
    if (!isTyping(e) && gid && layout() === 'desktop') {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'a') { root.querySelectorAll('.pax-tbl tbody tr[data-p]').forEach((r) => selIds.add(r.dataset.p)); drawPax(); return true; }
      if (e.key === 'Escape' && selIds.size) { selIds.clear(); drawPax(); return true; }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selIds.size && !e.ctrlKey && !e.metaKey) { bulkDel(); return true; }
      if ((e.key === 'm' || e.key === 'M') && selIds.size && !e.ctrlKey && !e.metaKey && !e.altKey) { bulkMove(); return true; }
    }
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return false;
    if (e.key === 'n' || e.key === 'N') { groupSheet(); return true; }
    if (e.key === '/') { root.querySelector(gid ? '[data-pq]' : '[data-q]')?.focus(); return true; }
    if (e.key === 'Escape' && pid) { pid = null; drawEditor(); drawPax(); return true; }
    return false;
  },
};
export default view;

// ---------------- trip overview (no group open) ----------------
function overviewHtml() {
  const plan = all('plan')[0] || {}, groups = all('group'), sum = planSummary();
  const st = new Map(groups.map((g) => [g.id, groupStatus(g, sum.routes)]));
  const range = dateRange(plan.date, plan.returnDate);
  const warnN = [...st.values()].filter((s) => s.level !== 'ok').length, noGuideN = [...st.values()].filter((s) => s.noGuide).length;
  const hotels = new Set(groups.map((g) => g.hotelId)).size;
  const starts = sum.routes.filter((r) => r.riders.length).map((r) => ({ at: r.start, c: vehicleColor(r.vehicle), v: r.vehicle })).sort((a, b) => a.at - b.at);
  const lo = starts[0]?.at ?? 0, hi = starts.at(-1)?.at ?? lo, span = Math.max(30, hi - lo);
  const F = [['all', t('filter.all'), groups.length], ['warn', t('groups.f.warn'), warnN], ['noguide', t('groups.f.noGuide'), noGuideN]];
  const list = groups.filter((g) => ofilter === 'all' || (ofilter === 'warn' && st.get(g.id).level !== 'ok') || (ofilter === 'noguide' && st.get(g.id).noGuide));
  const statusLabel = (s) => (s.level === 'bad' ? tn('groups.st.noBus', s.noBus) : s.noRoom ? tn('groups.st.noRoom', s.noRoom) : s.noGuide ? t('groups.st.noGuide') : t('groups.st.ok'));
  return `<div class="gov">
    <section class="trip-strip" aria-label="${esc(plan.name || '')}">
      <div class="ts-t"><b>${esc(plan.name || '')}</b><small>${range ? `${esc(range)} · ` : ''}${esc(tn('groups.hotels', hotels))} · ${esc(tn('groups.vehicles', sum.used))} · ${esc(tn('pax.count', sum.pax.length))}</small></div>
      <div class="ts-deps"><div class="th-deps" aria-hidden="true">${starts.map((x) => `<i style="left:${((x.at - lo) / span) * 100}%;--c:${x.c}" title="${esc(x.v?.name || '')} ${hhmm(x.at)}"></i>`).join('')}</div>${starts.length ? `<span class="th-cap">${esc(t('groups.departures'))} ${hhmm(lo)} — ${hhmm(hi)}</span>` : `<span class="th-cap">${esc(t('groups.noDepartures'))}</span>`}</div>
    </section>
    <div class="ov-head"><h2>${esc(t('nav.groupsShort'))}</h2><span class="ov-n">${groups.length}</span>
      <div class="chips scroll-x">${F.map(([k, l, n]) => `<button type="button" class="chip ${ofilter === k ? 'on' : ''}" data-ofilter="${k}">${esc(l)} <i>${n}</i></button>`).join('')}</div>
      ${seg('gview', [['list', t('groups.v.list')], ['cards', t('groups.v.cards')]], gview())}</div>
    ${gview() === 'cards' ? `<div class="gcards" role="list">${list.map((g) => cardHtml(g, st.get(g.id), statusLabel)).join('') || `<p class="hint">${esc(t('common.noResults'))}</p>`}</div>` : ''}
    <div class="tix" role="list" ${gview() === 'cards' ? 'hidden' : ''}>
      <div class="tix-h" aria-hidden="true"><span>${esc(t('groups.col.code'))}</span><span>${esc(t('groups.col.group'))}</span><span>${esc(t('groups.col.dep'))}</span><span>${esc(t('groups.col.pax'))}</span><span>${esc(t('groups.col.vehicle'))}</span><span>${esc(t('groups.col.hotel'))}</span><span>${esc(t('groups.col.guide'))}</span><span>${esc(t('groups.col.status'))}</span></div>
      ${list.map((g) => {
        const s = st.get(g.id), hotel = get(g.hotelId);
        const cities = [...new Set(s.pax.map((p) => get(p.pickupId)?.city).filter(Boolean))];
        return `<a class="tix-row lvl-${s.level}" role="listitem" href="#/grupe/${g.id}" data-g-id="${g.id}" style="--c:${groupColor(g)}">
          <span class="tix-code"><b>${esc(g.code || '')}</b><small>${esc(t('group.kind.' + g.kind))}</small></span>
          <span class="tix-name">${g.photo ? `<img ${pimg(g.photo, '64px')} alt="" loading="lazy" decoding="async">` : `<i class="tix-ph"></i>`}<span><b>${esc(g.name)}</b>${sampleTagHtml(g, t('sm.tag'), t('sm.tagHint'))}<small>${esc(cities.join(', '))} → ${esc(hotel?.name || '—')}</small></span></span>
          <span class="tix-dep"><small>${esc(t('groups.col.dep'))}</small>${hhmm(s.departure)}</span>
          <span class="tix-pax"><small>${esc(t('groups.col.pax'))}</small>${s.pax.length}</span>
          <span class="tix-veh">${s.vehicles.map((v) => `<i class="vmini" style="--c:${vehicleColor(v)}" title="${esc(v.name)}">V${v.order + 1}</i>`).join('') || '<span class="muted">—</span>'}</span>
          <span class="tix-hotel">${esc(hotel?.name || '—')}</span>
          <span class="tix-guide" data-act="pickGuide" data-gid="${g.id}" title="${esc(s.guide ? t('guide.change') : t('guide.assign'))}">${s.guide ? `${s.guide.photo ? `<img src="${esc(s.guide.photo)}" alt="" loading="lazy">` : `<i class="avatar sm">${esc(s.guide.name.split(' ').map((x) => x[0]).join(''))}</i>`}<span>${esc(s.guide.name)}</span>` : `<i class="tix-noguide">+</i><span class="warn-t">${esc(t('groups.st.noGuide'))}</span>`}</span>
          <span class="tix-status st-${s.level}"><i></i>${esc(statusLabel(s))}</span>
        </a>`;
      }).join('') || `<p class="hint">${esc(t('common.noResults'))}</p>`}
    </div>
  </div>`;
}

// Grupe as photo cards (designer D5) — the Lista/Kartice choice is remembered on the device
const gview = () => (local.get('groups-view', 'list') === 'cards' ? 'cards' : 'list');
function cardHtml(g, s, statusLabel) {
  const hotel = get(g.hotelId), cities = [...new Set(s.pax.map((p) => get(p.pickupId)?.city).filter(Boolean))];
  return `<a class="gpc lvl-${s.level}" role="listitem" href="#/grupe/${g.id}" data-g-id="${g.id}" style="--c:${groupColor(g)}">
    <span class="gc-ph">${g.photo ? `<img ${pimg(g.photo, '(max-width: 600px) 50vw, 280px')} alt="" loading="lazy" decoding="async">` : ''}<span class="gc-shade"></span><span class="glass gc-pill">${esc(g.code || '')} · ${esc(t('group.kind.' + g.kind))}${g.sample === true ? ' · ' + esc(t('sm.tag')) : ''}</span><b>${esc(g.name)}</b></span>
    <span class="gc-b"><small>${esc(cities.join(', '))} → ${esc(hotel?.name || '—')}</small>
      <span class="gc-n"><span><b>${s.pax.length}</b> ${esc(tn('groups.kpi.pax', s.pax.length))}</span><span><b class="mono">${hhmm(s.departure)}</b> ${esc(t('groups.col.dep').toLowerCase())}</span></span>
      <span class="gc-f"><span class="tix-guide" data-act="pickGuide" data-gid="${g.id}">${s.guide ? `${s.guide.photo ? `<img src="${esc(s.guide.photo)}" alt="" loading="lazy">` : ''}<span>${esc(s.guide.name)}</span>` : `<i class="tix-noguide">+</i><span class="warn-t">${esc(t('groups.st.noGuide'))}</span>`}</span><span class="tix-status st-${s.level}"><i></i>${esc(statusLabel(s))}</span></span></span>
  </a>`;
}

// ---------------- html ----------------
function drawGroups() {
  const f = q.trim().toLowerCase();
  const groups = all('group').filter((g) => !f || g.name.toLowerCase().includes(f) || groupPax(g.id).some((p) => fullName(p).toLowerCase().includes(f)));
  root.querySelector('[data-slot=groups]').innerHTML = `<div class="list">${groups.map((g) => {
    const pax = groupPax(g.id), kids = pax.filter((p) => p.age < 18).length, fams = new Set(pax.map((p) => p.familyId).filter(Boolean)).size;
    const cities = [...new Set(pax.map((p) => get(p.pickupId)?.city).filter(Boolean))];
    return `<button type="button" class="gcard ${g.id === gid ? 'on' : ''}" data-g-id="${g.id}" style="--c:${groupColor(g)}">
      <span class="gbar"></span>
      <span class="gmain"><span class="gtop"><span class="tag soft">${esc(t('group.kind.' + g.kind))}</span>${sampleTagHtml(g, t('sm.tag'), t('sm.tagHint'))}<b class="gcount">${pax.length}</b></span>
        <b class="gname">${esc(g.name)}</b>
        <small>${icon('pin')}${esc(cities.join(', '))} → ${esc(get(g.hotelId)?.name || '—')}</small>
        <span class="gstats">${kids ? `<span>${icon('child')}${esc(tn('groups.kids', kids))}</span>` : ''}${fams ? `<span>${icon('family')}${esc(tn('groups.families', fams))}</span>` : ''}<span>${icon('user')}${esc(g.contact)}</span></span>
      </span></button>`;
  }).join('') || `<p class="hint">${esc(t('common.noResults'))}</p>`}</div>`;
}
function detailHtml(g) {
  const pax = groupPax(g.id);
  const kids = pax.filter((p) => p.age < 18).length, fams = new Set(pax.map((p) => p.familyId).filter(Boolean)).size;
  const avg = pax.length ? Math.round(pax.reduce((s, p) => s + p.age, 0) / pax.length) : 0;
  const noRoom = pax.filter((p) => !p.roomId).length, noBus = pax.filter((p) => !p.vehicleId).length;
  const pk = new Map(); pax.forEach((p) => pk.set(p.pickupId, (pk.get(p.pickupId) || 0) + 1));
  const F = [['all', t('filter.all'), pax.length], ['family', t('filter.family'), pax.filter((p) => p.familyId).length], ['child', t('filter.child'), kids], ['m', t('filter.m'), pax.filter((p) => p.gender === 'm').length], ['f', t('filter.f'), pax.filter((p) => p.gender === 'f').length], ['wants', t('filter.wants'), pax.filter((p) => p.wantsWith?.length).length], ['tags', t('filter.tags'), pax.filter((p) => p.tags?.length).length], ['noroom', t('filter.noRoom'), noRoom]];
  return `<div class="gdetail" style="--c:${groupColor(g)}">
    ${g.photo ? `<div class="gd-banner">
      <img ${pimg(g.photo, '100vw')} alt="" decoding="async"><span class="th-shade"></span>
      <span class="glass th-pill"><i></i>${esc(g.code || '')} · ${esc(t('group.kind.' + g.kind))}</span>
      <div class="gd-b-t"><h2>${esc(g.name)}</h2><p>${icon('user')} ${esc(g.contact)}${g.contactPhone ? ` · <a href="tel:${esc(g.contactPhone.replace(/\s/g, ''))}">${esc(g.contactPhone)}</a>` : ''}</p></div>
      ${get(g.guideId) ? `<button type="button" class="glass gd-guide" data-act="pickGuide" title="${esc(t('guide.change'))}">${get(g.guideId).photo ? `<img src="${esc(get(g.guideId).photo)}" alt="">` : ''}<span><small>${esc(t('groups.col.guide'))}</small><b>${esc(get(g.guideId).name)}</b></span></button>`
        : `<button type="button" class="glass gd-guide add" data-act="pickGuide"><i>${icon('plus')}</i><span><small>${esc(t('groups.st.noGuide'))}</small><b>${esc(t('guide.assign'))}</b></span></button>`}
      <button type="button" class="btn glass-btn only-wide" data-act="editGroup">${icon('edit')}<span>${esc(t('common.edit'))}</span></button>
    </div>` : `<div class="gd-head only-wide"><span class="gbar"></span><div><span class="tag soft">${esc(t('group.kind.' + g.kind))}</span><h2>${esc(g.name)}</h2><p class="muted">${icon('user')} ${esc(g.contact)}${g.contactPhone ? ` · <a href="tel:${esc(g.contactPhone.replace(/\s/g, ''))}">${esc(g.contactPhone)}</a>` : ''}</p></div><button type="button" class="btn ${get(g.guideId) ? '' : 'primary'}" data-act="pickGuide">${icon('user')}<span>${esc(get(g.guideId) ? get(g.guideId).name : t('guide.assign'))}</span></button><button type="button" class="btn" data-act="editGroup">${icon('edit')}<span>${esc(t('common.edit'))}</span></button></div>`}
    <div class="stats">
      <div><b>${pax.length}</b><small>${esc(t('groups.stat.pax'))}</small></div>
      <div><b>${kids}</b><small>${esc(t('groups.stat.kids'))}</small></div>
      <div><b>${fams}</b><small>${esc(t('groups.stat.families'))}</small></div>
      <div><b>${avg}</b><small>${esc(t('groups.stat.avgAge'))}</small></div>
      ${noRoom ? `<div class="warn"><b>${noRoom}</b><small>${esc(t('groups.stat.noRoom'))}</small></div>` : ''}
      ${noBus ? `<div class="bad"><b>${noBus}</b><small>${esc(t('groups.stat.noBus'))}</small></div>` : ''}
    </div>
    <div class="trip">
      <div class="trip-col"><small>${esc(t('groups.pickups'))}</small>${[...pk].map(([id, n]) => { const p = get(id); return `<span class="trip-pt">${icon('pin')}<span><b>${esc(p?.name || '?')}</b><em>${esc(p?.city || '')}</em></span><i>${n}</i></span>`; }).join('')}</div>
      <span class="trip-arrow">${icon('chevR')}</span>
      <div class="trip-col"><small>${esc(t('groups.destination'))}</small><span class="trip-pt">${icon('hotel')}<span><b>${esc(get(g.hotelId)?.name || '—')}</b><em>${esc(t('groups.nights', { n: g.nights || 2 }))}</em></span></span></div>
    </div>
    <div class="gd-acts"><button type="button" class="btn small" data-act="parents">${icon('link')}<span>${esc(t(g.kind === 'school' ? 'trv.title' : 'trv.titleAdult'))}</span></button><button type="button" class="btn small" data-act="guideLink">${icon('user')}<span>${esc(t('gl.title'))}</span></button><button type="button" class="btn small" data-act="remind">${icon('chat')}<span>${esc(t('com.title'))}</span></button><button type="button" class="btn small" data-act="pay">${icon('wallet')}<span>${esc(t('pay.title'))}</span></button><button type="button" class="btn small" data-act="notes">${icon('list')}<span>${esc(t('nt.title'))}</span></button>${groupStanding(g).late ? `<span class="tag late" data-pay-late>${esc(t('pay.st.late'))}</span>` : ''}${statusTagHtml({ groupId: g.id })}${linkStale(g) ? `<span class="tag warn" data-stale>${esc(t('trv.stale'))}</span>` : ''}${guideStale(g) ? `<span class="tag warn" data-gl-stale>${esc(t('gl.staleTag'))}</span>` : ''}</div>
    <div class="lp-row"><button type="button" class="lp-chip" data-act="liveSoon"><b>${esc(t('lp.badge'))}</b><span>${esc(t('lp.title'))}</span></button></div>
    <div class="ptools"><label class="search">${icon('search')}<input type="search" data-pq value="${esc(pq)}" placeholder="${esc(t('groups.searchPax'))}" aria-label="${esc(t('groups.searchPax'))}"></label>
      <div class="chips scroll-x">${F.map(([k, l, n]) => `<button type="button" class="chip ${filter === k ? 'on' : ''}" data-filter="${k}">${esc(l)} <i>${n}</i></button>`).join('')}</div></div>
    <div data-slot="pax"></div>
  </div>`;
}
function matches(p) {
  const f = pq.trim().toLowerCase();
  if (f && !`${fullName(p)} ${(p.tags || []).join(' ')} ${get(p.pickupId)?.city || ''}`.toLowerCase().includes(f)) return false;
  return filter === 'all' || (filter === 'family' && p.familyId) || (filter === 'child' && p.age < 18) || (filter === 'm' && p.gender === 'm') || (filter === 'f' && p.gender === 'f') || (filter === 'wants' && p.wantsWith?.length) || (filter === 'tags' && p.tags?.length) || (filter === 'noroom' && !p.roomId);
}
function drawPax() {
  const slot = root.querySelector('[data-slot=pax]');
  if (!slot || !gid) return;
  const pax = groupPax(gid).filter(matches);
  const famName = new Map();
  pax.forEach((p) => { if (p.familyId && !famName.has(p.familyId)) famName.set(p.familyId, p.lastName); });
  const tagHtml = (p) => [
    p.familyId ? `<span class="tag fam" title="${esc(t('tag.family'))}">${icon('family')}${esc(famName.get(p.familyId) || '')}</span>` : '',
    p.age < 18 ? `<span class="tag kid">${icon('child')}${esc(t('tag.childAge', { n: p.age }))}</span>` : '',
    p.wantsWith?.length ? `<span class="tag want" title="${esc(p.wantsWith.map((id) => fullName(get(id) || {})).join(', '))}">${icon('link')}${esc(p.wantsWith.map((id) => get(id)?.firstName || '?').join(', '))}</span>` : '',
    ...(p.tags || []).map((x) => `<span class="tag">${esc(x)}</span>`),
  ].join('');
  if (layout() === 'phone') {
    slot.innerHTML = `<div class="list">${pax.map((p) => `<button type="button" class="prow ${p.id === pid ? 'on' : ''}" data-p="${p.id}"><span class="avatar ${p.gender}">${esc(p.firstName[0] + p.lastName[0])}</span><span class="pmain"><b>${esc(fullName(p))}</b><small>${p.age} · ${esc(t('pax.g.' + p.gender))} · ${esc(get(p.pickupId)?.city || '')}${p.roomId ? ` · ${esc(roomNo(get(p.roomId)))}` : ''}</small><span class="tags">${tagHtml(p)}</span></span>${icon('chevR', 'dim')}</button>`).join('') || `<p class="hint">${esc(t('common.noResults'))}</p>`}</div>`;
    slot.insertAdjacentHTML('beforeend', goneHtml());
    return;
  }
  const row = (p) => `<tr data-p="${p.id}" tabindex="0" class="${p.id === pid ? 'on' : ''} ${selIds.has(p.id) ? 'sel' : ''}"><td><input type="checkbox" class="pax-sel" data-sel="${p.id}" aria-label="${esc(t('bulk.select'))}" ${selIds.has(p.id) ? 'checked' : ''}><span class="avatar sm ${p.gender}">${esc(p.firstName[0] + p.lastName[0])}</span><b>${esc(fullName(p))}</b></td><td class="num">${p.age}</td><td class="ell" title="${esc(get(p.pickupId)?.name || '')}">${esc(get(p.pickupId)?.city || '')}</td><td><span class="tags">${tagHtml(p)}</span></td><td>${p.roomId ? esc(roomNo(get(p.roomId))) : `<span class="tag bad">${esc(t('filter.noRoom'))}</span>`}</td><td>${p.vehicleId ? `V${(get(p.vehicleId)?.order ?? 0) + 1}` : '<span class="tag bad">—</span>'}</td></tr>`;
  const cols = 6;
  const famHead = (fam, list) => `<tr class="fam-h"><td colspan="${cols}">${fam ? `${icon('family')}<b>${esc(t('groups.family', { name: famName.get(fam) || '' }))}</b> <span>· ${esc(tn('groups.persons', list.length))}${[...new Set(list.map((p) => roomNo(get(p.roomId))).filter(Boolean))].length ? ` · ${esc(t('pax.room').toLowerCase())} ${esc([...new Set(list.map((p) => roomNo(get(p.roomId))).filter(Boolean))].join(', '))}` : ''}</span>` : `<b>${esc(t('groups.noFamily'))}</b> <span>· ${esc(tn('groups.persons', list.length))}</span>`}</td></tr>`;
  for (const id of [...selIds]) if (!pax.some((p) => p.id === id)) selIds.delete(id); // a filter or another group never keeps hidden rows ticked
  slot.innerHTML = bulkBar() + `<div class="tbl-wrap"><table class="tbl pax-tbl"><thead><tr><th>${esc(t('pax.name'))}</th><th class="num">${esc(t('pax.ageShort'))}</th><th>${esc(t('pax.pickup'))}</th><th>${esc(t('pax.tags'))}</th><th>${esc(t('pax.room'))}</th><th>${esc(t('pax.vehicleShort'))}</th></tr></thead><tbody>
    ${familyBlocks(pax).map(([fam, list]) => (fam ? famHead(fam, list) : (list.length && pax.some((p) => p.familyId) ? famHead(null, list) : '')) + list.map((p) => row(p)).join('')).join('')}
  </tbody></table></div>${pax.length ? '' : `<p class="hint">${esc(t('common.noResults'))}</p>`}`;
  slot.insertAdjacentHTML('beforeend', goneHtml());
}
/** The bar over the table while travelers are ticked: how many, move to a group, delete (with undo), clear. Desktop only; nothing shows with no tick. */
function bulkBar() {
  if (!selIds.size) return '';
  return `<div class="bulk" role="toolbar" aria-label="${esc(t('bulk.bar'))}"><b>${esc(tn('bulk.n', selIds.size))}</b><span class="bulk-a"><button type="button" class="btn" data-act="bulkMove">${icon('users')}<span>${esc(t('bulk.move'))}</span><kbd>M</kbd></button><button type="button" class="btn" data-act="bulkDel">${icon('trash')}<span>${esc(t('bulk.del'))}</span><kbd>Del</kbd></button><button type="button" class="btn ghost" data-act="bulkClear">${esc(t('bulk.clear'))}<kbd>Esc</kbd></button></span></div>`;
}
function toggleSel(id, range = false) {
  const ids = [...root.querySelectorAll('.pax-tbl tbody tr[data-p]')].map((r) => r.dataset.p);
  if (range && lastSel && ids.includes(lastSel)) { const a = ids.indexOf(lastSel), b = ids.indexOf(id); for (const x of ids.slice(Math.min(a, b), Math.max(a, b) + 1)) selIds.add(x); }
  else if (selIds.has(id)) selIds.delete(id); else selIds.add(id);
  lastSel = id; drawPax();
}
function bulkMove(e) {
  const to = all('group').filter((x) => x.id !== gid);
  const r = (e?.target?.closest?.('button') || root.querySelector('[data-act=bulkMove]'))?.getBoundingClientRect();
  menu(to.map((x) => ({ label: x.name, icon: 'users', onClick: () => {
    const ids = [...selIds], prev = ids.map((id) => ({ id, p: get(id) })).filter((x) => x.p);
    updateMany(ids.map((id) => [id, { groupId: x.id, roomId: null, vehicleId: null }])); // a room and a seat belong to the old group
    selIds.clear(); toast(tn('bulk.moved', ids.length, { g: x.name }), { action: t('common.undo'), ms: 6000, onAction: () => { if (!undoTop(ids)) updateMany(prev.map(({ id, p }) => [id, { groupId: p.groupId, roomId: p.roomId ?? null, vehicleId: p.vehicleId ?? null }])); } });
  } })), { x: r ? r.left : 400, y: r ? r.bottom + 4 : 300, title: t('bulk.move') });
}
async function bulkDel() {
  const ids = [...selIds]; if (!ids.length) return;
  if (!(await confirmSheet({ title: tn('bulk.delAsk', ids.length), text: t('bulk.delBody', { k: modKey() + '+Z' }), ok: t('bulk.del'), danger: true }))) return;
  const gone = removeMany(ids); selIds.clear(); drawPax();
  toast(tn('bulk.deleted', gone.length), { action: t('common.undo'), ms: 8000, onAction: () => { if (!undoTop(gone.map((x) => x.id))) restore(gone); } });
}
/** 'Otkazali (N)': travelers who dropped out — greyed, collapsed, never deleted; tap opens the editor, 'Vrati' puts them back. */
function goneHtml() {
  const gone = all('passenger', (p) => p.groupId === gid && isCancelled(p)).sort((a, b) => fullName(a).localeCompare(fullName(b), 'sr'));
  if (!gone.length) return '';
  return `<section class="cx-sec" data-cx-sec><button type="button" class="cx-h" data-act="cxToggle" aria-expanded="${cxOpenFor === gid}">${icon('chevR')}<span>${esc(t('cx.sectionN', { n: gone.length }))}</span></button>
    <div class="cx-list" ${cxOpenFor === gid ? '' : 'hidden'}>${gone.map((p) => `<div class="cx-row" data-p="${p.id}" tabindex="0"><span class="avatar sm ${p.gender}">${esc((p.firstName || '?')[0] + (p.lastName || '')[0])}</span><span class="cx-t"><b>${esc(fullName(p))}</b><small>${esc([t('cx.row.on', { d: fmtDate(p.cancelled, { day: 'numeric', month: 'short', year: 'numeric' }) }), p.cancelNote].filter(Boolean).join(' · '))}</small></span><button type="button" class="btn small ghost" data-act="cxRestore" data-id="${p.id}">${esc(t('cx.restore'))}</button></div>`).join('')}</div></section>`;
}
/** Travelers grouped by family (families first, in name order), then everyone travelling alone. */
function familyBlocks(pax) {
  const fam = new Map(), single = [];
  for (const p of pax) { if (p.familyId) { if (!fam.has(p.familyId)) fam.set(p.familyId, []); fam.get(p.familyId).push(p); } else single.push(p); }
  const blocks = [...fam.entries()].sort((a, b) => a[1][0].lastName.localeCompare(b[1][0].lastName, 'sr'));
  if (single.length) blocks.push([null, single]);
  return blocks;
}
/** Desktop inspector: who this traveler is at a glance, above the edit form. */
function inspectorHtml(p) {
  const v = get(p.vehicleId), r = get(p.roomId), famN = p.familyId ? groupPax(p.groupId).filter((x) => x.familyId === p.familyId).length : 0;
  const route = v ? all('route').find((x) => x.vehicleId === v.id) : null;
  const tile = (k, val, cls = '') => `<div class="pi-t ${cls}"><small>${esc(k)}</small><b>${esc(val)}</b></div>`;
  return `<section class="pinsp">
    <div class="pi-h"><span class="avatar">${esc(p.firstName[0] + p.lastName[0])}</span><div><b>${esc(fullName(p))}</b><small>${esc([p.age != null ? t('tag.childAge', { n: p.age }) : '', get(p.pickupId)?.city, get(p.pickupId)?.name].filter(Boolean).join(' · '))}</small></div></div>
    <div class="pi-g">${tile(t('pax.room'), r ? roomNo(r) : t('filter.noRoom'), r ? '' : 'bad')}${tile(t('pax.vehicleShort'), v ? `V${v.order + 1}${route ? ' · ' + route.start : ''}` : '—', v ? '' : 'bad')}${tile(t('tag.family'), famN ? `${p.lastName} (${famN})` : '—')}${tile(t('pax.phone'), p.phone || '—')}</div>
    <div class="pi-a"><a class="btn small" href="#/sobe" data-go-rooms>${icon('bed')}<span>${esc(t('groups.m.inRooms'))}</span></a>${p.phone ? `<a class="btn small ghost" href="tel:${esc(p.phone.replace(/\s/g, ''))}">${icon('phone')}<span>${esc(t('groups.m.call'))}</span></a>` : ''}</div>
  </section>`;
}
let editorPending = false, edDirty = false; // edDirty: the inline form holds values that are not saved yet (any control: text, select, tag, gender) — it is not redrawn under them, only after Save / Cancel
const typingInEditor = () => { if (edDirty && layout() === 'desktop' && pid && root?.querySelector('[data-slot=editor]')?.dataset.edPid === pid) return true; const slot = root?.querySelector('[data-slot=editor]'), a = document.activeElement; return !!(layout() === 'desktop' && pid && slot && slot.dataset.edPid === pid && a && slot.contains(a) && a.matches?.('textarea, input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit])')); }; // text fields only: a select / tick is a discrete choice whose result the rest of the panel must show
function drawEditor() {
  edDirty = false; // a fresh form: nothing unsaved
  const slot = root.querySelector('[data-slot=editor]');
  slot.dataset.edPid = pid || ''; // (not data-p: that attribute means "a traveler row" to the click handlers)
  if (layout() !== 'desktop') { slot.innerHTML = ''; return; }
  const p = pid && get(pid);
  if (!p) { slot.innerHTML = `<div class="empty-state">${icon('user')}<p>${esc(t('groups.pickPax'))}</p><small class="muted">${esc(t('groups.pickPaxHint'))}</small></div>`; return; }
  slot.innerHTML = inspectorHtml(p);
  slot.append(paxForm(p, { inline: true }));
}

// ---------------- passenger form ----------------
function paxForm(p, { inline = false, onDone } = {}) {
  const isNew = !p.id;
  const groupMates = groupPax(p.groupId).filter((x) => x.id !== p.id);
  const fams = [...new Map([...groupMates, ...(p.familyId ? [p] : [])].filter((x) => x.familyId).map((x) => [x.familyId, x.lastName])).entries()]; // the traveler's own family stays an option even when the others cancelled
  const places = all('place', (x) => (x.kind || 'pickup') === 'pickup');
  const d = { ...p, wantsWith: [...(p.wantsWith || [])], tags: [...(p.tags || [])] };
  const by = p.updatedBy === currentUser().id ? currentUser().name : p.updatedBy === 'seed' ? t('meta.import') : p.updatedBy;
  const form = document.createElement('form');
  form.className = 'form pax-form';
  form.innerHTML = `
    ${inline ? `<div class="form-h"><span class="avatar lg ${d.gender}">${esc((d.firstName || '?')[0] + (d.lastName || '')[0])}</span><div><h2>${esc(fullName(d) || t('groups.newPax'))}</h2><p class="muted">${esc(get(d.groupId)?.name || '')}</p></div></div>` : ''}
    <div class="row2"><label class="fld"><span>${esc(t('pax.firstName'))}</span><input data-f="firstName" required value="${esc(d.firstName || '')}" autocomplete="off"></label>
    <label class="fld"><span>${esc(t('pax.lastName'))}</span><input data-f="lastName" required value="${esc(d.lastName || '')}" autocomplete="off"></label></div>
    <div class="row2"><label class="fld"><span>${esc(t('pax.age'))}</span><input data-f="age" type="number" min="0" max="110" inputmode="numeric" value="${esc(d.age ?? '')}"></label>
    <div class="fld"><span>${esc(t('pax.gender'))}</span>${seg('gender', [['f', t('pax.gender.f')], ['m', t('pax.gender.m')]], d.gender || 'f')}</div></div>
    <label class="fld"><span>${esc(t('pax.phone'))}</span><input data-f="phone" type="text" inputmode="tel" value="${esc(d.phone || '')}"></label>
    <label class="fld"><span>${esc(t('pax.pickup'))}</span><select data-f="pickupId" data-pickup><option value="">${esc(t('pax.noPickup'))}</option>${places.map((x) => `<option value="${x.id}" ${x.id === d.pickupId ? 'selected' : ''}>${esc([x.city, x.name].filter(Boolean).join(' — '))}</option>`).join('')}<option value="__new">${esc(t('pax.newPickup'))}</option></select></label>
    <label class="fld"><span>${esc(t('pax.family'))}</span><select data-f="familyId"><option value="">${esc(t('pax.noFamily'))}</option>${fams.map(([id, ln]) => `<option value="${id}" ${id === d.familyId ? 'selected' : ''}>${esc(t('pax.familyOf', { name: ln }))}</option>`).join('')}<option value="__new">${esc(t('pax.newFamily'))}</option></select></label>
    <div class="fld"><span>${esc(t('pax.wantsWith'))}</span><div class="chips wrap" data-wants></div>
      <select data-add-want><option value="">${esc(t('pax.addWants'))}</option>${groupMates.map((x) => `<option value="${x.id}">${esc(fullName(x))}</option>`).join('')}</select></div>
    <div class="fld"><span>${esc(t('pax.tags'))}</span><div class="chips wrap" data-tags></div>
      <div class="add-tag"><input data-new-tag placeholder="${esc(t('pax.newTag'))}" autocomplete="off"><button type="button" class="btn small" data-act="addTag">${icon('plus')}</button></div></div>
    <label class="fld"><span>${esc(t('pax.note'))}</span><textarea data-f="note" rows="2">${esc(d.note || '')}</textarea></label>
    ${isNew ? '' : `<button type="button" class="set-row btnrow" data-act="cancelPax"><span class="set-ic">${icon('x')}</span><span class="set-t"><b>${esc(t('cx.rowTitle'))}</b><small>${esc(isCancelled(d) ? t('cx.row.on', { d: fmtDate(d.cancelled, { day: 'numeric', month: 'short', year: 'numeric' }) }) : t('pay.cancel.rowOff'))}</small></span>${icon('chevR')}</button>`}
    <fieldset class="pax-emerg"><legend>${esc(t('pax.emerg'))}</legend>
      <div class="row2"><label class="fld"><span>${esc(t('pax.birthDate'))}</span><input data-f="birthDate" type="date" max="${new Date().toISOString().slice(0, 10)}" value="${esc(d.birthDate || '')}"></label>
      <label class="fld"><span>${esc(t('pax.docNo'))}</span><input data-f="docNo" maxlength="30" placeholder="${esc(t('pax.docNoPh'))}" value="${esc(d.docNo || '')}" autocomplete="off"></label></div>
      <div class="row2"><label class="fld"><span>${esc(t('pax.guardian'))}</span><input data-f="guardianName" maxlength="80" value="${esc(d.guardianName || '')}" autocomplete="off"></label>
      <label class="fld"><span>${esc(t('pax.guardianPhone'))}</span><input data-f="guardianPhone" type="text" inputmode="tel" value="${esc(d.guardianPhone || '')}"></label></div>
      <label class="fld"><span>${esc(t('pax.health'))}</span><input data-f="health" maxlength="300" placeholder="${esc(t('pax.healthPh'))}" value="${esc(d.health || '')}" autocomplete="off"></label>
      <p class="hint">${icon('lock')} ${esc(t('pax.emergHint'))}</p>
    </fieldset>
    ${isNew ? '' : `<p class="meta">${icon('clock')} ${esc(t('meta.changed', { who: by, when: fmtAgo(p.updatedAt) }))}<br><small>ID ${esc(p.id)} · ${esc(t('meta.created', { who: p.createdBy === 'seed' ? t('meta.import') : p.createdBy }))}</small></p>`}
    ${inline ? `<div class="form-f"><button type="button" class="btn ghost" data-act="cancel">${esc(t('common.cancel'))}</button><button type="submit" class="btn primary">${esc(t('common.save'))}</button></div>` : ''}`;
  const drawChips = () => {
    form.querySelector('[data-wants]').innerHTML = d.wantsWith.map((id) => `<span class="chip on">${esc(fullName(get(id) || {}))}<button type="button" data-rm-want="${id}" aria-label="${esc(t('common.remove'))}">${icon('x')}</button></span>`).join('') || `<small class="muted">${esc(t('pax.noWants'))}</small>`;
    form.querySelector('[data-tags]').innerHTML = [...new Set([...PRESET_TAGS, ...d.tags])].map((x) => `<button type="button" class="chip ${d.tags.includes(x) ? 'on' : ''}" data-tag="${esc(x)}">${d.tags.includes(x) ? icon('check') : ''}${esc(x)}</button>`).join('');
  };
  drawChips();
  onSeg(form, 'gender', (v) => { d.gender = v; });
  let lastPickup = d.pickupId || '';
  form.addEventListener('change', (e) => {
    const pk = e.target.closest('[data-pickup]');
    if (!pk) return;
    if (pk.value !== '__new') { lastPickup = pk.value; return; }
    const pick = (v) => { pk.value = v; pk.dispatchEvent(new Event('change', { bubbles: true })); }; // 'change' keeps the desktop picker's label in step (D9)
    pick(lastPickup); // until the new place is saved
    openProfile('place', app.go, (rec) => { pk.querySelector('option[value="__new"]').insertAdjacentHTML('beforebegin', `<option value="${rec.id}">${esc([rec.city, rec.name].filter(Boolean).join(' — '))}</option>`); pick(rec.id); });
  });
  form.addEventListener('change', (e) => { if (e.target.matches('[data-add-want]') && e.target.value) { if (!d.wantsWith.includes(e.target.value)) d.wantsWith.push(e.target.value); e.target.value = ''; drawChips(); } });
  form.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-rm-want]'); if (rm) { d.wantsWith = d.wantsWith.filter((x) => x !== rm.dataset.rmWant); drawChips(); return; }
    const tg = e.target.closest('[data-tag]'); if (tg) { const x = tg.dataset.tag; d.tags = d.tags.includes(x) ? d.tags.filter((y) => y !== x) : [...d.tags, x]; drawChips(); return; }
    if (e.target.closest('[data-act=addTag]')) { const inp = form.querySelector('[data-new-tag]'); const x = inp.value.trim(); if (x && !d.tags.includes(x)) d.tags.push(x); inp.value = ''; drawChips(); }
    if (e.target.closest('[data-act=cancel]')) { pid = null; drawEditor(); drawPax(); }
    if (e.target.closest('[data-act=cancelPax]')) { cancelSheet(p.id); }
  });
  form.querySelector('[data-new-tag]').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); form.querySelector('[data-act=addTag]').click(); } });
  form.noValidate = true; // TOMA's own messages (schema.js, Serbian/English) instead of the browser's
  form.save = () => {
    const fd = formData(form);
    let familyId = fd.get('familyId') || null;
    if (familyId === '__new') familyId = `fam_${Date.now().toString(36)}`;
    const ageRaw = String(fd.get('age') ?? '').trim().replace(',', '.');
    const data = { firstName: fd.get('firstName').trim(), lastName: fd.get('lastName').trim(), age: ageRaw === '' ? null : Number(ageRaw), gender: d.gender || 'f', phone: fd.get('phone').trim(), pickupId: fd.get('pickupId') || null, familyId, wantsWith: d.wantsWith, tags: d.tags, note: fd.get('note').trim() };
    const em = (k) => String(fd.get(k) ?? '').trim();
    Object.assign(data, { birthDate: em('birthDate') || null, docNo: em('docNo'), guardianName: em('guardianName'), guardianPhone: em('guardianPhone'), health: em('health') });
    if (data.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(data.birthDate)) { const a = ageOn({ birthDate: data.birthDate }, all('plan')[0]?.date || new Date().toISOString().slice(0, 10)); if (a != null && a >= 0) data.age = a; } // age follows the date of birth (on the trip date)
    // validate exactly like imports and sync do (an empty age is NOT 0 — that would make an adult a "child" for the room rules)
    const errs = validate('passenger', { ...d, ...data, groupId: d.groupId || p.groupId, phone: data.phone || undefined, birthDate: data.birthDate || undefined, guardianPhone: data.guardianPhone || undefined }).filter((x) => ['firstName', 'lastName', 'age', 'phone', 'birthDate', 'docNo', 'guardianPhone', 'health'].includes(x.field));
    form.querySelectorAll('.fld-err').forEach((x) => x.remove()); form.querySelectorAll('.fld.bad').forEach((x) => x.classList.remove('bad'));
    if (errs.length) {
      for (const e of errs) { const inp = field(form, e.field), fld = inp?.closest('.fld'); if (!fld || fld.querySelector('.fld-err')) continue; fld.classList.add('bad'); fld.insertAdjacentHTML('beforeend', `<em class="fld-err">${esc(t('val.' + e.code))}</em>`); }
      form.querySelector('.fld.bad input')?.focus();
      return false;
    }
    let rec;
    if (isNew) rec = create('passenger', { ...d, ...data, roomId: null, vehicleId: null, order: 999 });
    else rec = update(p.id, data);
    // keep "wants to be with" symmetric
    for (const id of data.wantsWith) { const o = get(id); if (o && !(o.wantsWith || []).includes(rec.id)) update(id, { wantsWith: [...(o.wantsWith || []), rec.id] }); }
    for (const id of (p.wantsWith || []).filter((x) => !data.wantsWith.includes(x))) { const o = get(id); if (o) update(id, { wantsWith: (o.wantsWith || []).filter((x) => x !== rec.id) }); }
    toast(isNew ? t('groups.paxAdded', { name: fullName(rec) }) : t('common.saved'));
    sampleNudge(); // first traveler saved in the sample plan: one calm sheet
    onDone?.(rec);
    return rec;
  };
  form.addEventListener('submit', (e) => { e.preventDefault(); const r = form.save(); if (r) { if (inline) edDirty = false; pid = r.id; } });
  return form;
}
function editSheet(p) {
  if (!p) return;
  const form = paxForm(p);
  sheet({ title: p.id ? fullName(p) : t('groups.newPax'), sub: get(p.groupId)?.name, size: 'md', body: form,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: () => (form.save() ? undefined : false) }],
    onClose: () => { if (pid && layout() !== 'desktop') { pid = null; const to = `#/grupe/${gid}`; if (location.hash !== to) history.replaceState(null, '', to); } }, noBack: !!pid }); // no URL change when there is none to make (the browser reads one after typing as a submission)
}
function openPax(id) {
  pid = id;
  if (layout() === 'desktop') { drawPax(); drawEditor(); root.querySelector('[data-slot=editor] input')?.focus({ preventScroll: true }); }
  else editSheet(get(id));
}

// ---------------- group form ----------------
function groupSheet(g = null) {
  const d = g || { kind: 'school', hotelId: all('hotel')[0]?.id, nights: 2 };
  const body = `<form class="form" data-gform>
    <label class="fld"><span>${esc(t('group.name'))}</span><input data-f="name" required value="${esc(d.name || '')}" placeholder="${esc(t('group.namePh'))}"></label>
    <div class="row2"><label class="fld"><span>${esc(t('group.kind'))}</span><select data-f="kind">${KINDS.map((k) => `<option value="${k}" ${k === d.kind ? 'selected' : ''}>${esc(t('group.kind.' + k))}</option>`).join('')}</select></label>
    <label class="fld"><span>${esc(t('group.nights'))}</span><input data-f="nights" type="number" min="0" max="30" value="${esc(d.nights ?? 2)}"></label></div>
    <label class="fld"><span>${esc(t('groups.destination'))}</span><select data-f="hotelId">${all('hotel').map((h) => `<option value="${h.id}" ${h.id === d.hotelId ? 'selected' : ''}>${esc(h.name)}</option>`).join('')}</select></label>
    <div class="row2"><label class="fld"><span>${esc(t('group.contact'))}</span><input data-f="contact" value="${esc(d.contact || '')}"></label>
    <label class="fld"><span>${esc(t('pax.phone'))}</span><input data-f="contactPhone" type="text" inputmode="tel" value="${esc(d.contactPhone || '')}"></label></div>
  </form>`;
  sheet({ title: g ? t('group.edit') : t('groups.new'), size: 'md', body, actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: (s) => {
    const f = s.body.querySelector('[data-gform]');
    if (!f.reportValidity()) return false;
    const fd = Object.fromEntries(formData(f));
    fd.nights = Number(fd.nights) || 0;
    if (g) { update(g.id, fd); toast(t('common.saved')); }
    else { const n = create('group', { ...fd, planId: all('plan')[0]?.id, order: all('group').length }); toast(t('groups.created')); app.go(`#/grupe/${n.id}`); }
  } }] });
}
function groupMenu(g) {
  return [
    { label: t('groups.m.open'), icon: 'users', onClick: () => app.go(`#/grupe/${g.id}`) },
    { label: t('common.edit'), icon: 'edit', onClick: () => groupSheet(g) },
    { label: get(g.guideId) ? t('guide.change') : t('guide.assign'), icon: 'user', onClick: () => guideSheet(g) },
    { label: t(g.kind === 'school' ? 'trv.title' : 'trv.titleAdult'), icon: 'link', onClick: () => parentsSheet(g) },
    { label: t(g.kind === 'school' ? 'pv.menu' : 'pv.menuAdult'), icon: 'mobile', onClick: () => previewGroup(g) },
    { label: t('com.title'), icon: 'chat', onClick: () => commsSheet(g) },
    { label: t('st.p.menu'), icon: 'bus', onClick: () => statusPlannerSheet({ groupId: g.id }) },
    { label: t('groups.m.addPax'), icon: 'plus', onClick: () => { gid = g.id; editSheet({ groupId: g.id, gender: 'f', pickupId: groupPax(g.id)[0]?.pickupId }); } },
    '-',
    { label: t('groups.m.delete'), icon: 'trash', danger: true, onClick: async () => { if (await confirmSheet({ title: t('groups.m.delete'), text: t('groups.deleteText', { name: g.name }), ok: t('common.delete'), danger: true })) deleteGroup(g); } },
  ];
}
// ---------------- Stranica za roditelje (plan 3b) ----------------
const pkgFor = (g) => { const p = travelerPackage(g.id, { packingFallback: packingTemplate(g.kind === 'school').split('\n').map((x) => x.replace(/^[-•*]\s*/, '').trim()).filter(Boolean) }); return p; };
/** The planner told this group some other way (a phone call): the current version counts as sent (plan 6.8). */
export const markParentsSent = (g) => { const k = pkgFor(g); update(g.id, { parentsLinkAt: Date.now(), parentsLinkSig: pkgSig(k), parentsLinkMin: firstMinOf(k) ?? null }); };
/** The link sent to this group went out of date (times, places, dates, texts changed since). */
export const linkStale = (g) => { try { return !!(g?.parentsLinkSig && !sameSig(pkgFor(g), g.parentsFile?.sig || g.parentsLinkSig)); } catch { return false; } }; // with a short link the page that parents see is the Drive file: it is outdated when ITS content differs

/** "Pogledaj kao roditelj": the real page of this group (side panel on a desktop, full screen on a phone). Warns when the departure changed since the last send. */
export function previewGroup(g) {
  const pkg = pkgFor(g);
  return openPreview({ pkg, kind: g.kind === 'school' ? 'parent' : 'adult', was: Number.isFinite(g.parentsLinkMin) ? g.parentsLinkMin : null,
    onSend: async (how) => {
      const { link } = await previewLinks(pkg), short = await hostedParentsUrl(get(g.id) || g, pkg, { space: pageSpace }), msg = encodeURIComponent(markOut(t('trv.msgChange', { grp: g.name, trip: pkg.trip, url: short || link })));
      markParentsSent(g); closePreview(); go(how === 'viber' ? `viber://forward?text=${msg}` : `https://wa.me/?text=${msg}`); /* out:ok — text marked where built / not message text */
    } });
}
export async function parentsSheet(g) {
  if (!g) return;
  const pkg = pkgFor(g), url = (await hostedParentsUrl(g, pkg, { space: pageSpace })) || viewerUrl(await encodePkg(isSample(g) ? demoPkg(pkg) : pkg)), adult = g.kind !== 'school'; // a short link kept on the planner's Drive when possible, else the self-contained one
  const mark = () => update(g.id, { parentsLinkAt: Date.now(), parentsLinkSig: pkgSig(pkg), parentsLinkMin: firstMinOf(pkg) ?? null });
  let qr = ''; try { qr = await qrSvg(url, 3); } catch {}
  const stale = linkStale(g);
  const s = sheet({
    title: t(adult ? 'trv.titleAdult' : 'trv.title'), sub: tn('pax.count', groupPax(g.id).length), size: 'sm', className: 'trv-sheet',
    body: `${stale ? `<p class="note warn" data-stale>${esc(t('trv.staleLong'))}</p>` : ''}${pkg.tbd ? `<p class="note">${esc(t('trv.tbdNote'))}</p>` : ''}
      <div class="trv-share"><div class="qr-tile" data-qr>${qr}</div>
      <ul class="send-list">${['trv.g.dates', 'trv.g.stops', 'trv.g.hotel', 'trv.g.phones'].map((k) => `<li>${icon('check')}<span>${esc(t(k))}</span></li>`).join('')}<li class="no">${icon('x')}<span>${esc(t(adult ? 'trv.g.noAdult' : 'trv.g.no'))}</span></li></ul></div>
      <div class="rem-apps two">${[['viber', 'Viber'], ['whatsapp', 'WhatsApp']].map(([k, l]) => `<button type="button" class="btn" data-share="${k}">${icon('chat')}<span>${l}</span></button>`).join('')}${shareButton()}</div>
      <button type="button" class="btn wide" data-act="preview">${icon('mobile')}<span>${esc(t(adult ? 'pv.menuAdult' : 'pv.menu'))}</span></button>
      <button type="button" class="btn wide" data-act="print">${icon('file')}<span>${esc(t('trv.print'))}</span></button>
      <p class="hint">${esc(t('trv.oneLink'))}</p>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('drv.copy'), kind: 'primary', onClick: () => { copy(); return false; } }],
  });
  async function copy() { mark(); try { await navigator.clipboard.writeText(url); toast(t('drv.copied')); } catch { toast(url); } } /* out:ok — text marked where built / not message text */
  s.body.addEventListener('click', (e) => {
    const b = e.target.closest('[data-share],[data-act=print],[data-act=preview]'); if (!b) return;
    if (b.dataset.act === 'preview') { closeTopSheet(); previewGroup(g); return; }
    if (b.dataset.act === 'print') { mark(); printNotice(pkg, url); return; }
    const plain = markOut(t(stale ? 'trv.msgChange' : 'trv.msg', { grp: g.name, trip: pkg.trip, url })), msg = encodeURIComponent(plain);
    if (b.dataset.share === 'native') { mark(); nativeShare(plain).then((r) => { if (r === false) toast(t('rem.selectCopy')); }); return; }
    if (b.dataset.share === 'viber') copyForViber(plain);
    mark(); go(b.dataset.share === 'viber' ? `viber://forward?text=${msg}` : `https://wa.me/?text=${msg}`); /* out:ok — text marked where built / not message text */
  });
}

/** Printable notice (one A4 page, ink only): what the parents' page shows + QR to the latest version. */
async function printNotice(pkg, url) {
  document.querySelector('.print-doc')?.remove();
  let qr = ''; try { qr = await qrSvg(url, 4); } catch {}
  const day = (d) => (d ? fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const doc = document.createElement('section');
  doc.className = 'print-doc';
  doc.innerHTML = `<header class="pd-h"><div><small>${esc(pkg.ag || 'TOMA')}</small><h1>${esc(t(pkg.gk === 'school' ? 'trv.noticeTitle' : 'trv.noticeTitleAdult'))}</h1><p class="pd-trip"><b>${esc(pkg.trip)}</b> · ${esc(pkg.grp)}</p></div><figure class="pd-qr">${qr}<figcaption>${esc(t('trv.qrCap'))}</figcaption></figure></header>
    <table class="pd-tbl pd-dates"><tr><th>${esc(t('trip.date'))}</th><td>${esc(day(pkg.date))}</td></tr>${pkg.rd ? `<tr><th>${esc(t('trip.returnDate'))}</th><td>${esc([day(pkg.rd), pkg.rt && t('trv.approx', { t: pkg.rt }), pkg.rp].filter(Boolean).join(' · '))}</td></tr>` : ''}</table>
    <h2>${esc(t('trv.pickup'))}</h2>
    ${pkg.s.length ? `<table class="pd-tbl"><thead><tr><th>${esc(t('trv.time'))}</th><th>${esc(t('trv.place'))}</th><th>${esc(t('trv.address'))}</th></tr></thead><tbody>${pkg.s.map(([n, c, a, , , m]) => `<tr><td class="pd-t">${hhmm(m)}</td><td>${esc(n)}</td><td>${esc([a, c].filter(Boolean).join(', '))}</td></tr>`).join('')}</tbody></table>` : `<p>${esc(t('trv.tbd'))}</p>`}
    ${pkg.early ? `<p class="pd-early">${esc(t('trv.early', { n: pkg.early }))}</p>` : ''}
    ${pkg.h ? `<h2>${esc(t('trv.hotel'))}</h2><p>${esc(pkg.h[0])} — ${esc([pkg.h[1], pkg.h[2]].filter(Boolean).join(', '))}${pkg.h[5] ? ` · ${esc(t('trv.checkIn', { t: pkg.h[5] }))}` : ''}</p>` : ''}
    ${pkg.pk.length ? `<h2>${esc(t('trv.packing'))}</h2><ul class="pd-pack">${pkg.pk.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
    <p class="pd-med">${esc(t('trv.medNote'))}</p>
    ${pkg.nt ? `<h2>${esc(t('trv.notes'))}</h2><p class="pd-notes">${esc(pkg.nt)}</p>` : ''}
    <h2>${esc(t('trv.contacts'))}</h2><p>${pkg.gd?.[1] ? `${esc(t('trv.guide', { name: pkg.gd[0] }))}: <b>${esc(pkg.gd[1])}</b> · ` : ''}${esc(t('vw.agency'))}: <b>${esc(pkg.ap || '—')}</b></p>
    <footer class="pd-f">${esc([pkg.lic && t('trv.licence', { l: pkg.lic }), markNote(), t('trv.printed', { d: fmtDate(Date.now(), { day: 'numeric', month: 'long', year: 'numeric' }) }), t('vw.until', { d: fmtDate(pkg.exp, { day: 'numeric', month: 'long' }) })].filter(Boolean).join(' · '))}</footer>`;
  document.body.append(doc);
  const done = () => { doc.remove(); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  try { window.print(); } catch {}
}

/** Poruka-podsetnik (plan 5.5): text from the plan, editable, then copied or opened in the planner's own Viber / WhatsApp / SMS. */
/** Deletes the group and its travelers in one step; undo brings all of them back. */
export function deleteGroup(g) {
  const px = all('passenger', (p) => p.groupId === g.id).map((p) => p.id) /* every traveler, cancelled ones too */, noted = [...all('note', (x) => x.groupId === g.id), ...all('task', (x) => x.groupId === g.id), ...all('comm', (x) => x.groupId === g.id)].map((x) => x.id), gone = removeMany([g.id, ...px, ...paymentIdsOf(px), ...noted]);
  if (gid === g.id) app.go('#/grupe');
  toast(t('groups.deleted', { name: g.name }), { action: t('common.undo'), ms: 8000, onAction: () => { restore(gone); toast(t('groups.restored')); } });
  if (g.parentsFile) setTimeout(() => { const cur = dump().find((r) => r.id === g.id); if (!cur || cur.deleted) revokeHostedParents(g, { space: pageSpace }); }, 9000); // the parents' file on Drive goes with the group, after the undo window
}
function paxMenu(p) {
  return [
    { label: t('common.edit'), icon: 'edit', onClick: () => openPax(p.id) },
    { label: t('groups.m.inRooms'), icon: 'bed', onClick: () => app.go('#/sobe') },
    p.phone ? { label: t('groups.m.call'), icon: 'phone', onClick: () => { location.href = `tel:${p.phone.replace(/\s/g, '')}`; } } : null,
    { label: isCancelled(p) ? t('cx.restore') : t('cx.menu'), icon: 'x', onClick: () => cancelSheet(p.id) },
  ];
}
function onClick(e) {
  const sc = e.target.closest('[data-sel]'); if (sc) { toggleSel(sc.dataset.sel, e.shiftKey); return; } // the tick of a row
  const trow = e.target.closest('.pax-tbl tr[data-p]'); if (trow && layout() === 'desktop' && (e.ctrlKey || e.metaKey || e.shiftKey)) { e.preventDefault(); toggleSel(trow.dataset.p, e.shiftKey); return; } // Ctrl-click ticks, Shift-click ticks a range
  const b = e.target.closest('[data-act],[data-g-id],[data-filter],[data-ofilter],[data-p]');
  if (!b || b.closest('form')) return;
  if (b.dataset.act === 'newGroup') groupSheet();
  else if (b.dataset.act === 'newPax') { const g = get(gid); if (g) editSheet({ groupId: g.id, gender: 'f', pickupId: groupPax(g.id)[0]?.pickupId }); }
  else if (b.dataset.act === 'editGroup') groupSheet(get(gid));
  else if (b.dataset.act === 'remind') commsSheet(get(gid));
  else if (b.dataset.act === 'pay') paySheet(gid);
  else if (b.dataset.act === 'notes') notesSheet({ groupId: gid });
  else if (b.dataset.act === 'parents') parentsSheet(get(gid));
  else if (b.dataset.act === 'liveSoon') import('./connectui.js').then((m) => m.liveSheet()); // coming up: parents follow the trip live
  else if (b.dataset.act === 'guideLink') guideLinkSheet(get(gid));
  else if (b.dataset.act === 'pickGuide') { e.preventDefault(); e.stopPropagation(); guideSheet(get(b.dataset.gid || gid)); }
  else if (b.dataset.act === 'bulkMove') bulkMove(e);
  else if (b.dataset.act === 'bulkDel') bulkDel();
  else if (b.dataset.act === 'bulkClear') { selIds.clear(); drawPax(); }
  else if (b.dataset.act === 'cxToggle') { cxOpenFor = cxOpenFor === gid ? null : gid; b.setAttribute('aria-expanded', cxOpenFor === gid); b.nextElementSibling.hidden = cxOpenFor !== gid; }
  else if (b.dataset.act === 'cxRestore') { restoreTraveler(b.dataset.id); toast(t('cx.restored')); }
  else if (b.dataset.act === 'back') app.go('#/grupe');
  else if (b.dataset.ofilter) { ofilter = b.dataset.ofilter; root.querySelector('[data-slot=detail]').innerHTML = overviewHtml(); }
  else if (b.dataset.gId) { e.preventDefault(); if (b.dataset.gId !== gid) { filter = 'all'; pq = ''; pid = null; } app.go(`#/grupe/${b.dataset.gId}`); }
  else if (b.dataset.filter) { filter = b.dataset.filter; root.querySelectorAll('[data-filter]').forEach((x) => x.classList.toggle('on', x === b)); drawPax(); }
  else if (b.dataset.p) openPax(b.dataset.p);
}

// ---------------- guide picker: who leads this group (photo, languages, already busy?) ----------------
export function guideSheet(g) {
  if (!g) return;
  const guides = all('staff', (x) => x.role === 'guide');
  const busy = (id) => all('group', (x) => x.guideId === id && x.id !== g.id);
  const order = guides.slice().sort((a, b) => (a.id === g.guideId ? -1 : b.id === g.guideId ? 1 : 0) || busy(a.id).length - busy(b.id).length || a.name.localeCompare(b.name));
  const row = (x) => {
    const other = busy(x.id), on = x.id === g.guideId;
    return `<button type="button" class="gp-row ${on ? 'on' : ''}" data-guide="${x.id}" role="radio" aria-checked="${on}">
      ${x.photo ? `<img src="${esc(x.photo)}" alt="" loading="lazy">` : `<i class="avatar">${esc(x.name.split(' ').map((w) => w[0]).join('').slice(0, 2))}</i>`}
      <span class="gp-t"><b>${esc(x.name)}</b><small>${(x.languages || []).map((l) => `<em>${esc(l.toUpperCase())}</em>`).join('')}${other.length ? `<span class="gp-busy">${esc(t('guide.busy', { g: other.map((o) => o.code || o.name).join(', ') }))}</span>` : `<span class="gp-free">${esc(t('guide.free'))}</span>`}</small></span>
      <span class="gp-check">${on ? icon('check') : ''}</span></button>`;
  };
  const api = sheet({
    title: t('guide.title'), sub: g.name, size: 'sm',
    body: (el) => {
      el.innerHTML = guides.length ? `<div class="gp-list" role="radiogroup" aria-label="${esc(t('guide.title'))}">${order.map(row).join('')}</div>${g.guideId ? `<button type="button" class="btn ghost gp-none" data-guide="">${icon('x')}<span>${esc(t('guide.none'))}</span></button>` : ''}`
        : `<p class="muted">${esc(t('guide.empty'))}</p><a class="btn primary" href="#/podaci/profili/osoblje">${esc(t('guide.addStaff'))}</a>`;
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-guide]'); if (!b) return;
        const id = b.dataset.guide || null;
        update(g.id, { guideId: id });
        toast(id ? t('guide.done', { name: get(id).name, g: g.code || g.name }) : t('guide.removed'));
        api.close();
      });
    },
  });
  return api;
}
