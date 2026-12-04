// Sobe — hotels, room types and the room board (who sleeps where). Drag & drop passengers between rooms
// (mouse: drag; touch: press and hold, then drag), undo, live rule warnings and the editable "Pravila" panel.
import { live } from '../cancel.js';
import { all, get, update, updateMany, undoStep, undoDepth, local } from '../store.js';
import { t, tn } from '../i18n.js';
import { assignRooms, placeUnassigned, evaluate } from '../rooming.js';
import { pimg, esc, icon, fmtNum, fullName, layout, sheet, menu, toast, resizer, isTyping, haptic, coarse, seg, onSeg, modKey, sheetOpen, meBtn } from '../ui.js';
import { kitchenSheet } from './kitchenui.js';
import { allotHtml, allotSheet, numbersSheet } from './allotui.js';
import { roomNo, hasNumber } from '../allotment.js';
import { switchHtml, deskListHtml, hotelPickSheet, bindSearch, CARDS_MAX } from './hotelswitch.js';
import { addHotelHook } from '../hotelhook.js';
import './hotelcatui.js'; // registers the "Dodaj hotel" sheet with the hook
const calmScroll = () => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'); // scrolling respects the reduced-motion setting
import { occupancy, roomChecks, worst, groupColor } from '../model.js';

let root, app, hotelId = local.get('rm-hotel', 'htl_vrh'), side = 'issues', groupFilter = '', onlyIssues = false, selPax = null, hlRooms = new Set();
let occ = null, checks = null;

const view = {
  id: 'sobe',
  mount(el, ctx) {
    root = el; app = ctx;
    bindSearch(el, swCtx, () => hotelId, true); // the desktop list's search
    el.innerHTML = `
      <header class="vh">
        <div class="vh-t"><h1>${esc(t('nav.rooms'))}</h1><p class="sub" data-slot="sub"></p></div>
        <div class="vh-a">
          <button type="button" class="btn icon-only-phone" data-act="undo" title="${esc(t('rooms.undo'))} (${modKey()}+Z)" disabled>${icon('undo')}<span>${esc(t('common.undo'))}</span></button>
          <button type="button" class="btn primary icon-only-phone" data-act="auto" title="${esc(t('rooms.auto'))} (A)">${icon('spark')}<span>${esc(t('rooms.auto'))}</span></button>
          <button type="button" class="btn only-narrow icon-only-phone" data-act="rules" title="${esc(t('rooms.rules'))}">${icon('rules')}<span>${esc(t('rooms.rules'))}</span></button>
          ${meBtn()}
        </div>
      </header>
      <div class="hs-wrap" data-slot="hotelrow"></div>
      <div class="strip" data-slot="strip"></div>
      <div class="panes">
        <aside class="pane side" data-pane="left"><div class="pane-scroll" data-slot="left"></div></aside>
        <div class="gutter" data-g="left"></div>
        <div class="pane board-pane"><div class="board-tools" data-slot="tools"></div><div class="pane-scroll board" data-slot="board"></div></div>
        <div class="gutter" data-g="right"></div>
        <aside class="pane side" data-pane="right"><div class="tabs" role="tablist" data-slot="sidetabs"></div><div class="pane-scroll" data-slot="right"></div></aside>
      </div>`;
    resizer(el.querySelector('[data-g=left]'), el.querySelector('[data-pane=left]'), { key: 'rooms-left', min: 310, max: 480, fallback: 320 } /* 310: the four-column type table (kontingent) must fit */);
    resizer(el.querySelector('[data-g=right]'), el.querySelector('[data-pane=right]'), { key: 'rooms-right', min: 260, max: 520, dir: -1, fallback: 320 });
    el.addEventListener('click', onClick);
    el.addEventListener('dblclick', (e) => { const c = e.target.closest('[data-pax]'); if (c) paxActions(get(c.dataset.pax)); });
    el.addEventListener('contextmenu', (e) => {
      const c = e.target.closest('[data-pax]'), r = e.target.closest('[data-room]');
      if (!c && !r) return;
      e.preventDefault();
      if (coarse()) return; // touch: handled by press-and-hold
      if (c) { selectPax(c.dataset.pax); menu(paxItems(get(c.dataset.pax)), { x: e.clientX, y: e.clientY, title: fullName(get(c.dataset.pax)) }); }
      else menu(roomItems(get(r.dataset.room)), { x: e.clientX, y: e.clientY, title: roomTitle(get(r.dataset.room)) });
    });
    el.addEventListener('change', onChange);
    onSeg(el, 'hotel', (v) => setHotel(v));
    dnd(el);
  },
  show(params, query) {
    this.render();
    if (query?.get('a')) { history.replaceState(null, '', '#/sobe'); requestAnimationFrame(() => autoSheet()); }
    const rid = query?.get('room'); // Pregled → "Prikaži sobu": that room, highlighted, with its problem
    if (rid && get(rid)) { history.replaceState(null, '', '#/sobe'); const i = checks.issues.find((x) => x.roomIds.includes(rid)) || { roomIds: [rid], paxIds: [] }; requestAnimationFrame(() => showIssue(i)); }
  },
  layoutChanged() { this.render(); },
  render() {
    if (!root) return;
    occ = occupancy(); checks = roomChecks(occ);
    const hotels = all('hotel');
    if (!get(hotelId)) hotelId = hotels[0]?.id;
    const hotel = get(hotelId);
    const rooms = all('room', (r) => r.hotelId === hotelId);
    const used = rooms.reduce((s, r) => s + (occ.byRoom.get(r.id)?.length || 0), 0), beds = rooms.reduce((s, r) => s + r.beds, 0);
    root.querySelector('[data-slot=sub]').textContent = hotel ? t('rooms.subH', { hotel: hotel.name.replace(/^Hotel\s+/, ''), used, beds, rooms: tn('rooms.n', rooms.length) }) : '';
    const hotelRow = root.querySelector('[data-slot=hotelrow]'); hotelRow.innerHTML = layout() === 'desktop' ? '' : switchHtml(swCtx(), hotelId); // desktop has the cards / list in the left pane
    root.querySelector('[data-act=undo]').disabled = !undoDepth();
    const n = { error: 0, warn: 0, info: 0 };
    checks.issues.forEach((i) => n[i.severity]++);
    root.querySelector('[data-slot=strip]').innerHTML = `${layout() === 'phone' ? `<button type="button" class="pill" data-act="hotelInfo">${icon('hotel')}<span>${esc(t('rooms.hotelInfo'))}</span></button>` : ''}
      <button type="button" class="pill ${occ.unassigned.length ? 'warn' : ''}" data-act="unassigned">${icon('user')}<b>${occ.unassigned.length}</b><span>${esc(t('rooms.noRoom'))}</span></button>
      <button type="button" class="pill ${n.error ? 'bad' : ''}" data-act="onlyIssues" aria-pressed="${onlyIssues}" title="${esc(t(onlyIssues ? 'hs.clearFilter' : 'rooms.onlyIssues'))}">${icon('error')}<b>${n.error}</b><span>${esc(t('sev.errors'))}${onlyIssues ? ` · ${esc(t('hs.onlyThose'))}` : ''}</span>${onlyIssues ? icon('x') : ''}</button>
      <button type="button" class="pill ${n.warn ? 'warn' : ''}" data-act="issues" data-sev="warn">${icon('warn')}<b>${n.warn}</b><span>${esc(t('sev.warns'))}</span></button>
      <button type="button" class="pill" data-act="issues" data-sev="info">${icon('info')}<b>${n.info}</b><span>${esc(t('sev.infos'))}</span></button>
      <button type="button" class="pill" data-act="kitchen">${icon('coffee')}<span>${esc(t('kt.title'))}</span></button>`;
    const groups = all('group').filter((g) => all('passenger', live((p) => p.groupId === g.id && get(p.roomId)?.hotelId === hotelId)).length);
    root.querySelector('[data-slot=tools]').innerHTML = `<div class="chips scroll-x"><button type="button" class="chip ${!groupFilter ? 'on' : ''}" data-gf="">${esc(t('rooms.allGroups'))}</button>${groups.map((g) => `<button type="button" class="chip ${groupFilter === g.id ? 'on' : ''}" data-gf="${g.id}" style="--c:${groupColor(g)}"><i class="sw"></i>${esc(shortGroup(g))}</button>`).join('')}</div>`;
    root.querySelector('[data-slot=board]').innerHTML = boardHtml(rooms);
    const narrow = layout() !== 'desktop';
    root.querySelector('[data-slot=left]').innerHTML = hotelPickHtml(hotels) + hotelHtml(hotel, rooms) + (narrow && layout() === 'phone' ? '' : unassignedHtml());
    root.querySelector('[data-slot=sidetabs]').innerHTML = [['issues', t('rooms.issues'), checks.issues.length], ['rules', t('rooms.rules'), 0]].map(([k, l, c]) => `<button type="button" role="tab" aria-selected="${side === k}" data-side="${k}">${esc(l)}${c ? ` <i class="dot-badge">${c}</i>` : ''}</button>`).join('');
    root.querySelector('[data-slot=right]').innerHTML = narrow ? '' : side === 'issues' ? issuesHtml() : rulesHtml();
    markRelated();
  },
  keys(e) {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return false;
    if ((e.key === 'a' || e.key === 'A') && !e.ctrlKey && !e.metaKey) { autoSheet(); return true; }
    if (e.key === 'h' || e.key === 'H') { const hs = all('hotel'); if (hs.length > 1) setHotel(hs[(hs.findIndex((x) => x.id === hotelId) + 1) % hs.length].id); return true; }
    if (!selPax) return false;
    const p = get(selPax);
    if ((e.key === 'Delete' || e.key === 'Backspace') && p?.roomId) { move([p], null); return true; }
    if (e.key === 'm' || e.key === 'M' || e.key === 'Enter') { moveSheet([p]); return true; }
    if (e.key === 'Escape') { selPax = null; markRelated(); return true; }
    return false;
  },
};
export default view;

/** 'Soba 204' — or just 'Dvokrevetna 3' while the hotel has not sent a number. */
const roomTitle = (r) => (hasNumber(r) ? t('rooms.roomN', { n: roomNo(r) }) : roomNo(r));
const shortGroup = (g) => ({ school: t('group.kind.school'), seniors: t('group.kind.seniors'), families: t('group.kind.families'), company: t('group.kind.company'), individual: t('group.kind.individual') }[g.kind] || g.name);

// ---------------- html ----------------
function chip(p) {
  const g = get(p.groupId);
  const marks = `${p.familyId ? icon('family', 'mk') : ''}${p.wantsWith?.length ? icon('link', 'mk') : ''}`;
  return `<span class="pchip ${p.gender}" data-pax="${p.id}" style="--c:${groupColor(g)}" tabindex="0" role="button" aria-label="${esc(fullName(p))}">
    <i class="g">${p.gender === 'f' ? esc(t('pax.f1')) : esc(t('pax.m1'))}</i><span class="nm">${esc(p.firstName)} ${esc(p.lastName[0])}.</span>${p.age < 18 ? `<em class="age">${p.age}</em>` : ''}${marks}</span>`;
}
function boardHtml(rooms) {
  const floors = new Map();
  // rooms still waiting for a number (allotment) and numbered rooms without a floor get their own sections, after the floors
  const key = (r) => (!hasNumber(r) ? 'wait' : r.floor == null ? 'none' : r.floor);
  [...rooms].sort((a, b) => (typeof key(a) === 'string') - (typeof key(b) === 'string') || (key(a) === 'none') - (key(b) === 'none')).forEach((r) => { const k = key(r); if (!floors.has(k)) floors.set(k, []); floors.get(k).push(r); });
  let html = '';
  for (const [floor, list] of floors) {
    const cards = list.map((r) => {
      const people = occ.byRoom.get(r.id) || [];
      const iss = checks.byRoom.get(r.id) || [];
      if (onlyIssues && !iss.some((i) => i.severity === 'error')) return ''; // the Greške pill filters by errors, as its label says
      const w = worst(iss), type = get(r.typeId);
      const dim = groupFilter && !people.some((p) => p.groupId === groupFilter);
      const dots = Array.from({ length: Math.max(r.beds, people.length) }, (_, i) => `<i class="${i < people.length ? (i >= r.beds ? 'x' : 'f') : ''}"></i>`).join('');
      return `<div class="room ${w} ${dim ? 'dim' : ''} ${hlRooms.has(r.id) ? 'hl' : ''} ${!people.length ? 'empty' : ''}" data-room="${r.id}" data-drop="${r.id}">
        <div class="room-h"><b>${esc(roomNo(r))}</b>${hasNumber(r) ? `<span class="rt">${esc(t('roomKind.' + type?.kind))}</span>` : ''}<span class="beds" title="${esc(t('rooms.bedsOf', { n: people.length, beds: r.beds }))}">${dots}</span>${w ? `<span class="rw ${w}" title="${esc(iss.map(issueText).join('\n'))}">${icon(w === 'error' ? 'error' : w === 'warn' ? 'warn' : 'info')}</span>` : ''}</div>
        <div class="room-b">${people.map(chip).join('') || `<span class="free">${esc(t('rooms.free'))}</span>`}</div></div>`;
    }).join('');
    if (cards.trim()) html += `<section class="floor" data-floor="${floor}"><h3>${esc(floor === 'wait' ? t('rooms.waiting') : floor === 'none' ? t('rooms.noFloor') : t('rooms.floor', { n: floor }))}</h3><div class="rooms">${cards}</div></section>`;
  }
  return html || `<div class="empty-state">${icon('check')}<p>${esc(t('rooms.noIssues'))}</p></div>`;
}
/** Hotel picker: one photo card per hotel with stars and beds taken (desktop/tablet left pane). */
function hotelPickHtml(hotels) {
  if (layout() !== 'desktop') return '';
  const addCard = `<button type="button" class="hs-add wide" data-hs="add">${icon('plus')}<span>${esc(t('hs.add'))}</span></button>`;
  if (hotels.length < 2) return addCard; // one hotel: no switch, only the way to add the next one
  if (hotels.length > CARDS_MAX) return deskListHtml(swCtx(), hotelId); // more than four: a compact list with a search above it

  return `<div class="hpick" role="radiogroup" aria-label="${esc(t('rooms.hotels'))}">${hotels.map((h) => {
    const { taken, cap } = hotelLoad(h.id);
    return `<button type="button" class="hpc ${h.id === hotelId ? 'on' : ''}" role="radio" aria-checked="${h.id === hotelId}" data-hotel="${h.id}" title="${esc(h.name)} (H)">
      ${h.photo ? `<img ${pimg(h.photo, '(max-width: 600px) 50vw, 280px')} alt="" loading="lazy" decoding="async">` : ''}<span class="hpc-shade"></span>
      <span class="hpc-t"><b>${esc(h.name.replace(/^Hotel\s+/, ''))}</b><small>${'★'.repeat(h.stars)} · ${taken}/${cap}</small></span></button>`;
  }).join('')}</div>${addCard}`;
}
/** What the hotel switch needs to know about every hotel (beds, rooms, problems). */
function swCtx() {
  const hotels = all('hotel'), bad = new Map(hotels.map((h) => [h.id, { err: 0, warn: 0, unseated: 0 }]));
  for (const i of checks.issues) for (const hid of new Set(i.roomIds.map((r) => get(r)?.hotelId))) { const b = bad.get(hid); if (b) { if (i.severity === 'error') b.err++; else if (i.severity === 'warn') b.warn++; } }
  for (const p of occ.unassigned) { const b = bad.get(get(p.groupId)?.hotelId); if (b) b.unseated++; }
  return { hotels, load: (id) => ({ ...hotelLoad(id), rooms: all('room', (r) => r.hotelId === id).length }), bad: (id) => bad.get(id) || { err: 0, warn: 0, unseated: 0 } };
}
function addHotel() { addHotelHook(); }
function hotelLoad(id) {
  const rooms = all('room', (r) => r.hotelId === id);
  return { taken: rooms.reduce((s, r) => s + (occ.byRoom.get(r.id)?.length || 0), 0), cap: rooms.reduce((s, r) => s + r.beds, 0) };
}
function hotelHtml(h, rooms, withPhoto = false, inSheet = false) {
  if (!h) return '';
  const { taken, cap } = hotelLoad(h.id), pct = cap ? Math.round((taken / cap) * 100) : 0;
  return `<div class="sec hotel-card">
    ${withPhoto && h.photo ? `<div class="hp-photo"><img ${pimg(h.photo, '100vw')} alt="" decoding="async"><span class="hpc-shade"></span></div>` : ''}
    <div class="hc-h"><div><h2>${esc(h.name)}</h2><p class="stars" aria-label="${esc(tn('hotel.stars', h.stars))}">${'★'.repeat(h.stars)}<span>${'★'.repeat(5 - h.stars)}</span></p></div></div>
    ${h.blurb ? `<p class="hp-blurb">${esc(h.blurb)}</p>` : ''}
    <div class="hp-load ${taken > cap ? 'over' : ''}"><div><span>${esc(t('hotel.bedsTaken'))}</span><b>${taken}<small>/${cap}</small></b></div><i style="--p:${Math.min(100, pct)}%"></i></div>
    <dl class="facts tight"><dt>${icon('pin')}</dt><dd>${esc(h.address)}</dd><dt>${icon('clock')}</dt><dd>${esc(t('hotel.checkInOut', { in: h.checkIn, out: h.checkOut }))}</dd>${h.phone || h.contact ? `<dt>${icon('phone')}</dt><dd>${h.phone ? `<a href="tel:${esc(h.phone.replace(/\s/g, ''))}">${esc(h.phone)}</a>` : ''}${h.phone && h.contact ? ' · ' : ''}${esc(h.contact || '')}</dd>` : ''}</dl>
    ${allotHtml(h.id, { button: !inSheet })}</div>`;
}
function unassignedHtml() {
  return `<div class="sec drop-zone" data-drop="none"><div class="sec-h"><h2>${esc(t('rooms.noRoom'))}</h2><span class="muted">${occ.unassigned.length}</span></div>
    ${occ.unassigned.length ? `<div class="chips wrap">${occ.unassigned.map(chip).join('')}</div>` : `<p class="hint">${esc(t('rooms.allPlaced'))}</p>`}
    <p class="hint">${esc(coarse() ? t('rooms.dragHintTouch') : t('rooms.dragHint'))}</p></div>`;
}
function issueText(i) { return t(`rule.${i.key}.issue`, i.vars); }
function issuesHtml() {
  if (!checks.issues.length) return `<div class="empty-state">${icon('check')}<p>${esc(t('rooms.noIssues'))}</p></div>`;
  return `<div class="list">${checks.issues.map((i, k) => { const hs = [...new Set(i.roomIds.map((r) => get(r)?.hotelId))]; return `<button type="button" class="issue ${i.severity}" data-issue="${k}">${icon(i.severity === 'error' ? 'error' : i.severity === 'warn' ? 'warn' : 'info')}<span><b>${esc(t(`rule.${i.key}.name`))}</b><small>${esc(issueText(i))}</small>${hs.length && !hs.includes(hotelId) ? `<em>${esc(get(hs[0])?.name || '')}</em>` : ''}</span></button>`; }).join('')}</div>`;
}
function rulesHtml() {
  const rules = all('rule');
  const sevOpt = (r) => ['error', 'warn', 'info'].map((s) => `<option value="${s}" ${r.severity === s ? 'selected' : ''}>${esc(t('sev.' + s))}</option>`).join('');
  return `<p class="hint">${esc(t('rules.intro'))}</p><div class="rules">${rules.map((r) => `<div class="rule ${r.placeholder ? 'ph' : ''} ${r.enabled ? '' : 'off'}" data-rule="${r.id}">
    <label class="switch-row"><input type="checkbox" data-rule-on ${r.enabled ? 'checked' : ''} ${r.placeholder ? 'disabled' : ''}><span class="switch"></span></label>
    <div class="rule-t"><b>${esc(t(`rule.${r.key}.name`))}</b><small>${esc(t(`rule.${r.key}.desc`, r.params || {}))}</small>
      ${r.placeholder ? `<span class="tag">${esc(t('common.soon'))}</span>` : `<div class="rule-c"><select data-rule-sev aria-label="${esc(t('rules.severity'))}">${sevOpt(r)}</select>${r.key === 'kidsWithAdult' ? `<label class="inline">${esc(t('rules.maxAge'))} <input type="number" min="1" max="17" value="${r.params?.maxAge ?? 12}" data-rule-age></label>` : ''}</div>`}</div></div>`).join('')}</div>`;
}

// ---------------- actions ----------------
function setHotel(id) { hotelId = id; local.set('rm-hotel', id); hlRooms.clear(); view.render(); root.querySelector('[data-slot=board]').scrollTop = 0; }
function move(people, roomId, { silent = false } = {}) {
  const changes = people.filter((p) => (p.roomId || null) !== (roomId || null));
  if (!changes.length) return;
  updateMany(changes.map((p) => [p.id, { roomId: roomId || null }]));
  if (roomId && get(roomId).hotelId !== hotelId) setHotel(get(roomId).hotelId);
  const label = changes.length > 1 ? tn('pax.count', changes.length) : fullName(changes[0]);
  if (!silent) toast(roomId ? t('rooms.moved', { who: label, room: roomNo(get(roomId)) }) : t('rooms.unassigned', { who: label }), { action: t('common.undo'), onAction: undo });
}
function undo() { // the app-wide undo stack (store.js): the same Ctrl+Z as every other screen
  if (undoStep()) toast(t('rooms.undone')); else toast(t('rooms.nothingToUndo'));
}
function selectPax(id) { selPax = id; markRelated(); }
function markRelated() {
  root.querySelectorAll('.pchip.sel, .pchip.rel').forEach((c) => c.classList.remove('sel', 'rel'));
  const p = selPax && get(selPax);
  if (!p) return;
  const rel = new Set(p.wantsWith || []);
  if (p.familyId) all('passenger', live((q) => q.familyId === p.familyId)).forEach((q) => rel.add(q.id));
  root.querySelectorAll('[data-pax]').forEach((c) => { if (c.dataset.pax === p.id) c.classList.add('sel'); else if (rel.has(c.dataset.pax)) c.classList.add('rel'); });
}
function family(p) { return p.familyId ? all('passenger', live((q) => q.familyId === p.familyId)) : [p]; }
function paxItems(p) {
  return [
    { label: t('rooms.m.moveTo'), icon: 'move', hint: 'M', onClick: () => moveSheet([p]) },
    p.familyId ? { label: t('rooms.m.moveFamily'), icon: 'family', onClick: () => moveSheet(family(p)) } : null,
    p.roomId ? { label: t('rooms.m.unassign'), icon: 'x', hint: 'Del', onClick: () => move([p], null) } : null,
    '-',
    { label: t('rooms.m.details'), icon: 'user', onClick: () => app.go(`#/grupe/${p.groupId}?p=${p.id}`) },
  ];
}
function roomItems(r) {
  const people = occ.byRoom.get(r.id) || [];
  return [
    { label: t('rooms.m.emptyRoom'), icon: 'trash', disabled: !people.length, onClick: () => move(people, null) },
    { label: t('rooms.m.showIssues'), icon: 'warn', disabled: !checks.byRoom.get(r.id), onClick: () => { side = 'issues'; layout() === 'desktop' ? view.render() : issuesSheet(); } },
  ];
}
function paxActions(p) {
  selectPax(p.id);
  const g = get(p.groupId), r = get(p.roomId);
  const tags = [p.age < 18 ? t('tag.child') : '', p.familyId ? t('tag.family') : '', ...(p.tags || [])].filter(Boolean);
  const s = sheet({ title: fullName(p), sub: `${g?.name || ''}`, size: 'sm', body: `<dl class="facts"><dt>${esc(t('pax.age'))}</dt><dd>${p.age} · ${esc(t('pax.gender.' + p.gender))}</dd><dt>${esc(t('pax.room'))}</dt><dd>${r ? esc(`${get(r.hotelId)?.name} · ${roomNo(r)}`) : `<span class="bad">${esc(t('rooms.noRoom'))}</span>`}</dd>${tags.length ? `<dt>${esc(t('pax.tags'))}</dt><dd>${tags.map((x) => `<span class="tag">${esc(x)}</span>`).join(' ')}</dd>` : ''}${p.wantsWith?.length ? `<dt>${esc(t('pax.wantsWith'))}</dt><dd>${p.wantsWith.map((id) => esc(fullName(get(id) || {}))).join(', ')}</dd>` : ''}</dl>
    <div class="menu-list">${paxItems(p).filter(Boolean).map((it, i) => (it === '-' ? '<hr>' : `<button type="button" class="menu-row" data-i="${i}">${icon(it.icon)}<span>${esc(it.label)}</span></button>`)).join('')}</div>` });
  const items = paxItems(p).filter(Boolean);
  s.body.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) { s.close(); items[+b.dataset.i].onClick(); } });
}
function moveSheet(people) {
  const hotels = all('hotel');
  const gid = people[0].groupId;
  let h = get(people[0].roomId)?.hotelId || get(get(gid)?.hotelId)?.id || hotelId;
  const s = sheet({ title: people.length > 1 ? t('rooms.moveN', { n: people.length }) : t('rooms.moveWho', { who: fullName(people[0]) }), size: 'md', body: '' });
  const draw = () => {
    const rooms = all('room', (r) => r.hotelId === h);
    s.body.innerHTML = `${seg('mh', hotels.map((x) => [x.id, x.name.replace(/^Hotel\s+/, '')]), h)}
      <div class="pick-rooms">${rooms.map((r) => { const ps = occ.byRoom.get(r.id) || []; const free = r.beds - ps.length; const same = ps.some((p) => p.groupId === gid); return `<button type="button" class="pick-room ${free >= people.length ? 'ok' : 'full'} ${same ? 'same' : ''} ${people.some((p) => p.roomId === r.id) ? 'cur' : ''}" data-to="${r.id}"><b>${esc(roomNo(r))}</b><small>${esc(hasNumber(r) ? t('roomKind.' + get(r.typeId)?.kind) : tn('al.bedsN', r.beds))}</small><em>${free > 0 ? esc(t('rooms.freeN', { n: free })) : esc(t('rooms.full'))}</em></button>`; }).join('')}</div>
      <button type="button" class="btn wide ghost" data-to="">${icon('x')}<span>${esc(t('rooms.m.unassign'))}</span></button>`;
  };
  draw();
  onSeg(s.body, 'mh', (v) => { h = v; draw(); });
  s.body.addEventListener('click', (e) => { const b = e.target.closest('[data-to]'); if (!b) return; s.close(); move(people, b.dataset.to || null); });
}
/** Phone: the hotel card as a sheet — 'Izmeni kontingent' in the footer, room numbers one tap away. */
function hotelSheet() {
  const h = get(hotelId);
  const s = sheet({ title: h.name, className: 'hotel-sheet', body: hotelHtml(h, all('room', (r) => r.hotelId === hotelId), true, true),
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('al.edit'), kind: 'primary', onClick: () => { setTimeout(() => allotSheet(hotelId), 0); } }] });
  s.body.addEventListener('click', (e) => { if (e.target.closest('[data-act=allotNumbers]')) { s.close(); numbersSheet(hotelId); } });
}
function issuesSheet(sev) {
  const s = sheet({ title: t('rooms.issues'), body: issuesHtml() });
  s.body.addEventListener('click', (e) => { const b = e.target.closest('[data-issue]'); if (b) { s.close(); showIssue(checks.issues[+b.dataset.issue]); } });
  if (sev) s.body.querySelector(`.issue.${sev}`)?.scrollIntoView({ block: 'start' });
}
function rulesSheet() {
  const s = sheet({ title: t('rooms.rules'), body: rulesHtml() });
  s.body.addEventListener('change', (e) => { onChange(e); s.body.innerHTML = rulesHtml(); });
}
function unassignedSheet() {
  const s = sheet({ title: t('rooms.noRoom'), sub: tn('pax.count', occ.unassigned.length), body: occ.unassigned.length ? `<div class="list">${occ.unassigned.map((p) => `<button type="button" class="prow" data-p="${p.id}"><span class="avatar">${esc(p.firstName[0] + p.lastName[0])}</span><span class="pmain"><b>${esc(fullName(p))}</b><small>${esc(get(p.groupId)?.name || '')}</small></span><span class="btn small">${esc(t('rooms.m.moveTo'))}</span></button>`).join('')}</div>` : `<p class="hint">${esc(t('rooms.allPlaced'))}</p>` });
  s.body.addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) { s.close(); moveSheet([get(b.dataset.p)]); } });
}
function showIssue(i) {
  hlRooms = new Set(i.roomIds);
  const hs = get(i.roomIds[0])?.hotelId;
  if (hs && hs !== hotelId) { hotelId = hs; local.set('rm-hotel', hs); }
  selPax = i.paxIds[0] || null;
  view.render();
  root.querySelector(`[data-room="${i.roomIds[0]}"]`)?.scrollIntoView({ block: 'center', behavior: calmScroll() });
  setTimeout(() => { hlRooms.clear(); root.querySelectorAll('.room.hl').forEach((r) => r.classList.remove('hl')); }, 2600);
}
function onClick(e) {
  const hsb = e.target.closest('[data-hs]');
  if (hsb) { const a = hsb.dataset.hs; if (a === 'add') addHotel(); else hotelPickSheet(swCtx, hotelId, { onPick: (id) => { setHotel(id); requestAnimationFrame(() => root.querySelector('.hs-one, .hs-chip.on')?.focus()); }, onAdd: addHotel, onlyProblems: a === 'problems' }); return; }
  const b = e.target.closest('[data-act],[data-gf],[data-side],[data-issue],[data-pax],[data-hotel]');
  if (!b) { if (selPax && !e.target.closest('.sheet')) { selPax = null; markRelated(); } return; }
  if (b.dataset.act === 'undo') undo();
  else if (b.dataset.act === 'auto') autoSheet();
  else if (b.dataset.act === 'rules') rulesSheet();
  else if (b.dataset.act === 'onlyIssues') { onlyIssues = !onlyIssues; view.render(); }
  else if (b.dataset.act === 'kitchen') kitchenSheet(hotelId);
  else if (b.dataset.act === 'hotelInfo') hotelSheet();
  else if (b.dataset.act === 'allotEdit') allotSheet(hotelId);
  else if (b.dataset.act === 'allotNumbers') numbersSheet(hotelId);
  else if (b.dataset.hotel) setHotel(b.dataset.hotel);
  else if (b.dataset.act === 'unassigned') { if (layout() === 'phone') unassignedSheet(); else root.querySelector('[data-drop=none]')?.scrollIntoView({ behavior: calmScroll() }); }
  else if (b.dataset.act === 'issues') { if (layout() === 'desktop') { side = 'issues'; view.render(); root.querySelector(`[data-slot=right] .issue.${b.dataset.sev}`)?.scrollIntoView({ block: 'nearest' }); } else issuesSheet(b.dataset.sev); }
  else if (b.dataset.gf !== undefined) { groupFilter = b.dataset.gf; view.render(); }
  else if (b.dataset.side) { side = b.dataset.side; view.render(); }
  else if (b.dataset.issue) showIssue(checks.issues[+b.dataset.issue]);
  else if (b.dataset.pax) { if (dragJustEnded) return; if (coarse()) paxActions(get(b.dataset.pax)); else selectPax(b.dataset.pax); }
}
function onChange(e) {
  const r = e.target.closest('[data-rule]'); if (!r) return;
  const rule = get(r.dataset.rule);
  if (e.target.matches('[data-rule-on]')) update(rule.id, { enabled: e.target.checked });
  if (e.target.matches('[data-rule-sev]')) update(rule.id, { severity: e.target.value });
  if (e.target.matches('[data-rule-age]')) update(rule.id, { params: { ...rule.params, maxAge: Math.max(1, Math.min(17, +e.target.value || 12)) } });
}

// ---------------- drag & drop (pointer events: mouse, pen, touch) ----------------
let dragJustEnded = false;
function dnd(el) {
  let st = null;
  const board = () => el.querySelector('[data-slot=board]');
  el.addEventListener('pointerdown', (e) => {
    const c = e.target.closest('.pchip');
    if (!c || e.button > 0) return;
    st = { chip: c, id: c.dataset.pax, x: e.clientX, y: e.clientY, pid: e.pointerId, touch: e.pointerType !== 'mouse', active: false, timer: 0 };
    if (st.touch) st.timer = setTimeout(() => { if (st && !st.active) { start(); } }, 300);
  });
  el.addEventListener('pointermove', (e) => {
    if (!st || e.pointerId !== st.pid) return;
    const d = Math.hypot(e.clientX - st.x, e.clientY - st.y);
    if (!st.active) {
      if (st.touch) { if (d > 8) { clearTimeout(st.timer); st = null; } return; } // finger moved first → scrolling
      if (d < 5) return;
      start();
    }
    moveGhost(e.clientX, e.clientY);
  });
  // once a touch drag is active, stop the page from scrolling
  el.addEventListener('touchmove', (e) => { if (st?.active) e.preventDefault(); }, { passive: false });
  const end = (e) => {
    if (!st) return;
    clearTimeout(st.timer);
    const s = st; st = null;
    if (!s.active) return;
    cancelAnimationFrame(scrollRaf);
    s.ghost.remove(); s.chip.classList.remove('dragging'); document.body.classList.remove('dragging-pax');
    el.querySelectorAll('.drop-ok,.drop-full').forEach((x) => x.classList.remove('drop-ok', 'drop-full'));
    dragJustEnded = true; setTimeout(() => { dragJustEnded = false; }, 50);
    const tgt = e.type === 'pointerup' && dropAt(e.clientX, e.clientY);
    const p = get(s.id);
    if (!s.moved && s.touch) { paxActions(p); return; } // press-and-hold without moving → actions
    if (!tgt) return;
    const to = tgt.dataset.drop === 'none' ? null : tgt.dataset.drop;
    if ((p.roomId || null) !== to) { haptic(10); move([p], to); }
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);

  function start() {
    st.active = true; st.moved = false;
    haptic(14);
    try { st.chip.setPointerCapture(st.pid); } catch {}
    const r = st.chip.getBoundingClientRect();
    st.dx = st.x - r.left; st.dy = st.y - r.top;
    st.ghost = st.chip.cloneNode(true); st.ghost.classList.add('ghost'); st.ghost.style.width = `${r.width}px`;
    document.body.append(st.ghost);
    st.chip.classList.add('dragging'); document.body.classList.add('dragging-pax');
    selectPax(st.id);
    moveGhost(st.x, st.y);
  }
  let scrollRaf = 0, lastY = 0;
  function moveGhost(x, y) {
    if (!st?.ghost) return;
    if (Math.hypot(x - st.x, y - st.y) > 6) st.moved = true;
    st.ghost.style.transform = `translate(${x - st.dx}px, ${y - st.dy}px) rotate(-2deg)`;
    el.querySelectorAll('.drop-ok,.drop-full').forEach((n) => n.classList.remove('drop-ok', 'drop-full'));
    const tgt = dropAt(x, y);
    if (tgt) {
      const room = get(tgt.dataset.drop);
      const full = room && (occ.byRoom.get(room.id)?.length || 0) >= room.beds && get(st.id).roomId !== room.id;
      tgt.classList.add(full ? 'drop-full' : 'drop-ok');
    }
    lastY = y; cancelAnimationFrame(scrollRaf);
    const b = board(), br = b.getBoundingClientRect();
    const edge = (lastY < br.top + 60 ? -1 : lastY > br.bottom - 60 ? 1 : 0);
    if (edge) { const tick = () => { b.scrollTop += edge * 12; scrollRaf = requestAnimationFrame(tick); }; scrollRaf = requestAnimationFrame(tick); }
  }
  function dropAt(x, y) {
    const n = document.elementFromPoint(x, y);
    return n?.closest?.('[data-drop]') || null;
  }
}

// ---------------- automatic room assignment ----------------
function autoSheet() {
  if (sheetOpen()) return;
  const rooms = all('room').map((r) => ({ ...r, number: roomNo(r), floor: r.floor ?? 99 })); // no number yet → its name; floor unknown → never picked as 'ground floor'
  const travelers = all('passenger', live()).map((p) => ({ ...p, hotelId: get(p.groupId)?.hotelId }));
  const maxAge = all('rule').find((r) => r.key === 'kidsWithAdult')?.params?.maxAge ?? 12;
  const before = evaluate({ rooms, travelers, assign: new Map(travelers.map((p) => [p.id, p.roomId || null])), maxAge });
  const plans = { gentle: placeUnassigned({ rooms, travelers, options: { maxAge } }), full: assignRooms({ rooms, travelers, options: { maxAge } }) };
  let mode = before.unassigned ? 'gentle' : 'full';
  const maxBeds = Math.max(...rooms.map((r) => r.beds));
  const bigFam = [...new Set(travelers.filter((p) => p.familyId).map((p) => p.familyId))].filter((f) => travelers.filter((p) => p.familyId === f).length > maxBeds).length;
  const cell = (k, a, b, bad) => `<div class="${a && bad ? 'bad' : ''}"><small>${esc(t('auto.' + k))}</small><b>${a}</b><span>${esc(t('opt.was', { v: b }))}${a !== b ? ` <em class="${a < b ? 'good' : 'bad'}">${a > b ? '+' : '−'}${Math.abs(a - b)}</em>` : ''}</span></div>`;
  const changesOf = (res) => travelers.filter((p) => (res.assign.get(p.id) || null) !== (p.roomId || null));
  const body = () => {
    const res = plans[mode], after = evaluate({ rooms, travelers, assign: res.assign, maxAge }), ch = changesOf(res);
    return `${seg('automode', [['gentle', t('auto.gentle')], ['full', t('auto.full')]], mode)}
      <p class="hint">${esc(t(mode === 'gentle' ? 'auto.gentleHint' : 'auto.fullHint'))}</p>
      <div class="opt-kpis">${cell('errors', after.errors, before.errors, true)}${cell('noRoom', after.unassigned, before.unassigned, true)}${cell('empty', after.empty, before.empty)}</div>
      <p class="hint">${esc(tn('auto.moves', ch.length))} · ${esc(t('auto.rules', { age: maxAge }))}</p>
      ${after.details.length ? `<ul class="imp-why">${after.details.slice(0, 4).map((d) => `<li>${esc(t('rule.' + d.key + '.issue', d.vars))}</li>`).join('')}</ul>` : ''}
      ${bigFam && mode === 'full' ? `<p class="note">${icon('info')} ${esc(tn('auto.bigFam', bigFam, { beds: maxBeds }))}</p>` : ''}
      ${after.warns || after.infos ? `<p class="hint">${esc(t('auto.left', { w: after.warns, i: after.infos }))}</p>` : ''}`;
  };
  const sh = sheet({
    title: t('auto.title'), sub: t('auto.sub'), size: 'md', body: body(),
    actions: [{ label: t('common.cancel') }, { label: t('opt.apply'), kind: 'primary', onClick: () => {
      const res = plans[mode], changes = changesOf(res);
      if (!changes.length) return;
      updateMany(changes.map((p) => [p.id, { roomId: res.assign.get(p.id) || null }]));
      toast(t('auto.applied'), { action: t('common.undo'), onAction: () => undo(), ms: 8000 });
    } }],
  });
  onSeg(sh.body, 'automode', (v) => { mode = v; sh.body.innerHTML = body(); });
}
