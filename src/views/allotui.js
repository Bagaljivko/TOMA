// Kontingent (plan 6.3) — the screens: the per-type table in the hotel card (Sobe), the sheet where the planner types how
// many rooms of each type the hotel holds, and the sheet for room numbers once the hotel sends them.
// The logic is in src/allotment.js. 'Pošalji upit hotelu' sends room counts only — never a traveler's name.
import { live } from '../cancel.js';
import { markOut } from '../demomark.js';
import { all, get, create, createMany, update, updateMany, removeMany } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast, menu, fmtNum, fmtDate, seg, onSeg } from '../ui.js';
import { dateRange } from '../model.js';
import { allotment, allotmentRows, allotmentChanges, allotmentText, suggestAllotment, parseNumbers, floorOf, roomNo, hasNumber, MAX_ROOMS } from '../allotment.js';
import { shareLinks } from '../reminder.js';
import { go } from '../nav.js';

const minus = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n));
const kindName = (k) => t('roomKind.' + k);
const guestsOf = (hotelId) => all('passenger', live((p) => get(p.groupId)?.hotelId === hotelId));
const nights = () => { const p = all('plan')[0] || {}; return p.date ? Math.max(1, Math.round((new Date((p.returnDate || p.date) + 'T12:00') - new Date(p.date + 'T12:00')) / 864e5) || 1) : 0; };

/** The table inside the hotel card (and inside the hotel sheet on a phone). `button`: show 'Izmeni kontingent' under it. */
export function allotHtml(hotelId, { button = true } = {}) {
  const h = get(hotelId);
  if (!h) return '';
  const a = allotment(hotelId), st = h.allotStatus;
  const tag = [st && t('al.tag.' + st), h.optionUntil && t('al.option', { d: fmtDate(h.optionUntil + 'T12:00', { day: 'numeric', month: 'short' }) })].filter(Boolean).join(' · ');
  const row = (r) => `<tr data-type="${r.type.id}"><td>${esc(kindName(r.type.kind))}${r.type.pricePerBed ? `<small>${fmtNum(r.type.pricePerBed)} € · ${esc(r.type.board || '')}</small>` : ''}</td><td class="num" data-c="held">${r.held}</td><td class="num ${r.used > r.held ? 'bad' : ''}" data-c="used">${r.used}</td><td class="num ${r.free < 0 ? 'bad' : ''}" data-c="free">${minus(r.free)}</td></tr>`;
  return `<div class="al" data-allot="${esc(hotelId)}">
    <div class="sec-h al-h"><h3>${esc(t('al.title'))}</h3>${tag ? `<span class="tag" data-al-tag>${esc(tag)}</span>` : ''}</div>
    <table class="tbl compact types"><thead><tr><th>${esc(t('hotel.type'))}</th><th class="num">${esc(t(st ? 'al.held.' + st : 'hotel.rooms'))}</th><th class="num">${esc(t('al.used'))}</th><th class="num">${esc(t('al.free'))}</th></tr></thead><tbody>
      ${a.rows.map(row).join('')}
      ${a.rows.length > 1 ? `<tr class="al-sum"><td>${esc(t('al.total'))}</td><td class="num">${a.held}</td><td class="num">${a.used}</td><td class="num">${minus(a.free)}</td></tr>` : ''}
    </tbody></table>
    ${a.over.map((r) => `<p class="note al-over">${icon('warn')}<span>${esc(t('al.over', { kind: kindName(r.type.kind), used: r.used, held: r.held }))}</span></p>`).join('')}
    ${a.rooms ? `<button type="button" class="set-row btnrow al-nums" data-act="allotNumbers"><span class="set-ic">${icon('bed')}</span><span class="set-t"><b>${esc(t('al.numbers'))}</b><small>${esc(a.pending ? t('al.numbersPending', { n: a.pending, all: a.rooms }) : t('al.numbersAll'))}</small></span><span class="al-chev">${icon('chevR')}</span></button>` : ''}
    ${a.pending ? `<p class="hint">${esc(t('al.pendingHint'))}</p>` : ''}
    ${button ? `<button type="button" class="btn wide" data-act="allotEdit">${icon('edit')}<span>${esc(t('al.edit'))}</span></button>` : ''}
  </div>`;
}

/** Kontingent: how many rooms of each type the hotel holds. */
export function allotSheet(hotelId) {
  const h = get(hotelId);
  if (!h) return;
  const rows = allotmentRows(hotelId), guests = guestsOf(hotelId), nn = nights();
  let status = h.allotStatus || (allotment(hotelId).rooms ? 'confirmed' : 'asked');
  const offered = rows.filter((r) => r.typeId).map((r) => r.beds);
  const maxAge = all('rule').find((r) => r.key === 'kidsWithAdult')?.params?.maxAge ?? 12;
  const sug = guests.length ? suggestAllotment({ travelers: guests, sizes: offered.length ? offered : [2, 3, 4], maxAge }) : new Map();
  const s = sheet({
    title: t('al.sheet'), sub: [h.name, guests.length && tn('dx.guests', guests.length), nn && tn('dx.nights', nn)].filter(Boolean).join(' · '), size: 'md', className: 'al-sheet',
    body: `<div class="al-rows">${rows.map((r, i) => `<div class="al-row" data-i="${i}" data-beds="${r.beds}">
        <span class="al-l"><b>${esc(kindName(r.kind))}</b><small>${esc([tn('al.bedsN', r.beds), r.price ? `${fmtNum(r.price)} €` : '', r.price ? r.board : ''].filter(Boolean).join(' · '))}</small></span>
        <span class="al-step"><button type="button" class="btn al-b" data-step="-1" aria-label="${esc(t('al.less', { kind: kindName(r.kind) }))}">−</button><input class="al-n" type="text" inputmode="numeric" maxlength="3" value="${r.n}" aria-label="${esc(t('al.count', { kind: kindName(r.kind) }))}"><button type="button" class="btn al-b" data-step="1" aria-label="${esc(t('al.more', { kind: kindName(r.kind) }))}">+</button></span></div>`).join('')}</div>
      <div data-dyn></div>
      <div class="al-row al-st"><span class="al-l"><b>${esc(t('al.status'))}</b><small>${esc(t('al.statusHint'))}</small></span>${seg('alst', [['asked', t('al.st.asked')], ['confirmed', t('al.st.confirmed')]], status)}</div>
      <label class="al-row"><span class="al-l"><b>${esc(t('al.optionUntil'))}</b><small>${esc(t('al.optionHint'))}</small></span><input class="al-date" type="date" data-option value="${esc(h.optionUntil || '')}"></label>`,
    actions: [{ label: t('al.send'), onClick: () => { send(); return false; } }, { label: t('common.save'), kind: 'primary', onClick: save }],
  });
  const B = s.body;
  const read = () => { B.querySelectorAll('.al-row[data-i]').forEach((el) => { rows[+el.dataset.i].n = Math.max(0, Math.min(MAX_ROOMS, parseInt(el.querySelector('.al-n').value, 10) || 0)); }); };
  const dyn = () => {
    read();
    B.querySelectorAll('.al-row[data-i]').forEach((el) => { el.querySelector('[data-step="-1"]').disabled = rows[+el.dataset.i].n <= 0; });
    const rooms = rows.reduce((x, r) => x + r.n, 0), beds = rows.reduce((x, r) => x + r.n * r.beds, 0);
    const differs = [...sug].some(([b, n]) => (rows.filter((r) => r.beds === b).reduce((x, r) => x + r.n, 0)) !== n) || rows.some((r) => r.n && !sug.has(r.beds));
    const list = [...sug].filter(([, n]) => n).map(([b, n]) => `${n} × ${kindName(rows.find((r) => r.beds === b)?.kind || 'double')}`).join(' · ');
    B.querySelector('[data-dyn]').innerHTML = `<div class="cp-kpis al-kpis"><span><small>${esc(t('al.k.rooms'))}</small><b data-k="rooms">${rooms}</b></span><span><small>${esc(t('al.k.beds'))}</small><b data-k="beds">${beds}</b></span><span><small>${esc(t('al.k.guests'))}</small><b data-k="guests">${guests.length}</b></span></div>
      ${beds < guests.length ? `<p class="note al-over" data-short>${icon('warn')}<span>${esc(t('al.short', { n: guests.length - beds }))}</span></p>` : ''}
      ${list && differs ? `<div class="note al-sug" data-sug>${icon('spark')}<span>${esc(t('al.suggest', { list }))}</span><button type="button" class="btn small" data-act="applySug">${esc(t('al.apply'))}</button></div>` : ''}`;
  };
  dyn();
  onSeg(B, 'alst', (v) => { status = v; });
  B.addEventListener('input', (e) => { if (e.target.matches('.al-n')) { e.target.value = e.target.value.replace(/\D/g, ''); dyn(); } });
  B.addEventListener('click', (e) => {
    const st = e.target.closest('[data-step]');
    if (st) { const inp = st.parentElement.querySelector('.al-n'); inp.value = String(Math.max(0, Math.min(MAX_ROOMS, (parseInt(inp.value, 10) || 0) + Number(st.dataset.step)))); dyn(); return; }
    if (e.target.closest('[data-act=applySug]')) {
      B.querySelectorAll('.al-row[data-i]').forEach((el) => { const r = rows[+el.dataset.i]; el.querySelector('.al-n').value = String(rows.find((x) => x.beds === r.beds) === r ? (sug.get(r.beds) || 0) : 0); });
      dyn();
    }
  });

  function save() {
    read();
    const before = allotment(hotelId), ch = allotmentChanges(hotelId, rows);
    const ids = new Map();
    let order = Math.max(-1, ...all('roomType').map((x) => x.order ?? 0));
    const board = all('roomType', (x) => x.hotelId === hotelId)[0]?.board || '';
    for (const nt of ch.newTypes) ids.set(nt.kind, create('roomType', { hotelId, kind: nt.kind, beds: nt.beds, board, allot: nt.allot, order: ++order }).id);
    if (ch.typePatches.length) updateMany(ch.typePatches);
    let ro = Math.max(0, ...all('room').map((r) => r.order ?? 0));
    if (ch.newRooms.length) createMany(ch.newRooms.map((r) => ({ type: 'room', hotelId, typeId: r.typeId || ids.get(r.kind), number: '', floor: null, beds: r.beds, slot: r.slot, order: ++ro })));
    if (ch.removeRooms.length) removeMany(ch.removeRooms);
    const option = B.querySelector('[data-option]').value || '', patch = {};
    if (h.allotStatus !== status) patch.allotStatus = status;
    if ((h.optionUntil || '') !== option) patch.optionUntil = option;
    if (Object.keys(patch).length) update(hotelId, patch);
    const kept = rows.filter((r) => r.typeId).reduce((x, r) => x + Math.max(0, (before.rows.find((y) => y.type.id === r.typeId)?.used || 0) - r.n), 0);
    toast(kept ? t('al.kept', { n: kept }) : t('al.saved'));
  }
  function send() {
    read();
    const plan = all('plan')[0] || {};
    const text = markOut(allotmentText(hotelId, rows, { when: [plan.date && dateRange(plan.date, plan.returnDate), nn && tn('dx.nights', nn)].filter(Boolean).join(' · ') }));
    const links = shareLinks(text), r = B.closest('.sheet').querySelector('.sheet-f .btn').getBoundingClientRect(); /* out:ok — text was marked by markOut() where it is built (line above) */
    menu([
      { label: t('kt.mail'), icon: 'file', onClick: () => go(`mailto:${encodeURIComponent(h.email || '')}?subject=${encodeURIComponent(t('al.msgTitle', { hotel: h.name }))}&body=${encodeURIComponent(text)}`) }, /* out:ok — text marked where built / not message text */
      { label: 'Viber', icon: 'chat', onClick: () => go(links.viber) },
      { label: 'WhatsApp', icon: 'chat', onClick: () => go(links.whatsapp) },
      { label: t('kt.copy'), icon: 'text', onClick: async () => { try { await navigator.clipboard.writeText(text); toast(t('rem.copied')); } catch { toast(t('rem.selectCopy')); } } }, /* out:ok — text marked where built / not message text */
    ], { x: r.left, y: r.top - 190, title: t('al.send') });
  }
}

/** Brojevi soba: paste the hotel's list or type a number per room. Guests stay where they are. */
export function numbersSheet(hotelId) {
  const h = get(hotelId);
  if (!h) return;
  const bedsOf = (r) => get(r.typeId)?.beds ?? r.beds;
  const rooms = all('room', (r) => r.hotelId === hotelId).sort((a, b) => bedsOf(a) - bedsOf(b) || (a.slot || 0) - (b.slot || 0) || (a.order ?? 0) - (b.order ?? 0));
  const pending = rooms.filter((r) => !hasNumber(r)), numbered = rooms.filter(hasNumber);
  const byRoom = new Map();
  for (const p of all('passenger', live())) if (p.roomId) { if (!byRoom.has(p.roomId)) byRoom.set(p.roomId, []); byRoom.get(p.roomId).push(p); }
  const who = (r) => (byRoom.get(r.id) || []).map((p) => `${(p.firstName || '')[0] || ''}. ${p.lastName || ''}`).join(', ') || t('rooms.free');
  let showAll = !pending.length;
  const typed = new Map(); // room id → what is in its box
  const row = (r) => `<label class="al-row" data-room="${r.id}"><span class="al-l"><b>${esc(hasNumber(r) ? kindName(get(r.typeId)?.kind) : roomNo(r))}</b><small>${esc(who(r))}</small></span><input class="al-num" type="text" maxlength="8" autocomplete="off" value="${esc(typed.get(r.id) ?? r.number ?? '')}" placeholder="${esc(t('al.n.ph'))}" aria-label="${esc(t('al.n.label', { room: roomNo(r) }))}"></label>`;
  const s = sheet({
    title: t('al.numbers'), sub: [h.name, pending.length ? tn('al.n.pending', pending.length) : t('al.numbersAll')].join(' · '), size: 'md', className: 'al-sheet al-numbers',
    body: `<label class="fld"><span>${esc(t('al.n.paste'))}</span><textarea rows="2" data-paste placeholder="${esc(t('al.n.pastePh'))}"></textarea></label>
      <button type="button" class="btn wide al-fill" data-act="fill">${icon('list')}<span>${esc(t('al.n.fill'))}</span></button>
      <div class="al-rows" data-rows></div><div data-more></div>
      <p class="hint">${esc(t('al.n.hint'))}</p>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('al.n.save'), kind: 'primary', onClick: save }],
  });
  const B = s.body;
  const keep = () => B.querySelectorAll('[data-room]').forEach((el) => typed.set(el.dataset.room, el.querySelector('.al-num').value));
  const draw = () => {
    B.querySelector('[data-rows]').innerHTML = [...pending, ...(showAll ? numbered : [])].map(row).join('');
    B.querySelector('[data-more]').innerHTML = !showAll && numbered.length ? `<button type="button" class="link" data-act="showAll">${esc(t('al.n.showAll', { n: numbered.length }))}</button>` : '';
  };
  draw();
  B.addEventListener('click', (e) => {
    if (e.target.closest('[data-act=showAll]')) { keep(); showAll = true; draw(); return; }
    if (!e.target.closest('[data-act=fill]')) return;
    const list = parseNumbers(B.querySelector('[data-paste]').value);
    if (!list.length) { toast(t('al.n.noList')); return; }
    const boxes = [...B.querySelectorAll('.al-num')].filter((x) => !x.value.trim());
    boxes.forEach((x, i) => { if (list[i]) x.value = list[i]; });
    if (list.length > boxes.length) toast(t('al.n.more', { n: list.length - boxes.length }));
  });
  B.addEventListener('input', (e) => { if (e.target.matches('.al-num')) e.target.classList.remove('bad'); });

  function save() {
    keep();
    const final = new Map(rooms.map((r) => [r.id, String(typed.has(r.id) && typed.get(r.id).trim() ? typed.get(r.id).trim().slice(0, 8) : r.number ?? '').trim()]));
    const seen = new Map();
    for (const [id, n] of final) {
      if (!n) continue;
      if (seen.has(n.toLowerCase())) {
        for (const x of [id, seen.get(n.toLowerCase())]) B.querySelector(`[data-room="${x}"] .al-num`)?.classList.add('bad');
        toast(t('al.n.dup', { n }));
        return false;
      }
      seen.set(n.toLowerCase(), id);
    }
    const changes = rooms.filter((r) => final.get(r.id) !== String(r.number ?? '').trim());
    if (!changes.length) { toast(t('al.n.nothing')); return false; }
    updateMany(changes.map((r) => { const n = final.get(r.id); return [r.id, { number: n, floor: floorOf(n) ?? r.floor ?? null }]; }));
    toast(tn('al.n.saved', changes.length));
  }
}
