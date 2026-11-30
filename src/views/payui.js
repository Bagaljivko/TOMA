// Uplate (plan 6.7) — the screens: a group's payments (one figure, filters, a row per traveler), 'Upiši uplatu' for one or
// several travelers at once, a traveler's own sheet (payments, 'Povraćaj', own price / gratis), 'Cena i rate' and the
// prepared 'Podsetnik za uplatu'. The logic is in src/payments.js. The planner's own record — "evidencija, nije račun" —
// it never goes into a driver / guide / parent link.
import { all, get, create, createMany, update, removeMany, restore, events, newId } from '../store.js';
import { t, tn, getLang } from '../i18n.js';
import { esc, icon, sheet, toast, seg, onSeg, fullName, fmtDate } from '../ui.js';
import { groupStanding, standing, money, parseAmount, schedule, splitEqual, suggestFor, suggestRates, orderRates, roundTo, reminderText, reminderItems, currencyOf, priceOf, CURRENCIES, MAX_RATES, todayIso, unitOf } from '../payments.js';
import { shareLinks } from '../reminder.js';
import { go } from '../nav.js';

/** An amount as the planner reads it: 960.000 (not 960000); parseAmount reads it back. */
const numTxt = (v) => (v ? new Intl.NumberFormat(getLang() === 'en' ? 'en-GB' : 'sr-Latn-RS', { maximumFractionDigits: 2 }).format(v) : '');
const plan = () => all('plan')[0] || {};
const cur = () => currencyOf(plan());
const dshort = (d) => (d ? fmtDate(d + 'T12:00', { day: 'numeric', month: 'short' }) : '');
const stateTag = (r) => (r.state === 'late' ? `<span class="tag late">${esc(t('pay.st.late'))}</span>` : r.state === 'paid' ? `<span class="tag soft">${icon('check')}${esc(t('pay.st.paid'))}</span>` : r.state === 'free' ? `<span class="tag soft">${esc(t('pay.st.free'))}</span>`
  : r.state === 'cancelled' ? `<span class="tag soft">${esc(t('pay.st.cancelled'))}</span>` : r.state === 'noprice' ? `<span class="tag soft">${esc(t('pay.st.noprice'))}</span>` : '');
const ORDER = { late: 0, open: 1, noprice: 2, paid: 3, free: 4, cancelled: 5 };

/** What a row says under the name: paid of price, and what comes next. */
function rowLine(r, c) {
  if (r.state === 'noprice') return r.paid ? t('pay.paidOnly', { paid: money(r.paid, c) }) : t('pay.noPriceLine');
  if (r.state === 'free') return t('pay.freeLine');
  if (r.state === 'cancelled') return [t('pay.cancelLine', { kept: money(r.price, c), paid: money(r.paid, c) }), r.over ? t('pay.cancelRefund', { sum: money(r.over, c) }) : r.remaining ? t('pay.cancelOwes', { sum: money(r.remaining, c) }) : ''].filter(Boolean).join(' · ');
  const a = t('pay.paidOf', { paid: money(r.paid, c), price: money(r.price, c) });
  if (r.state === 'late') return t('pay.lateSince', { d: dshort(r.lateSince), sum: money(r.overdue, c) }); // one line; paid-of-price is in the traveler's own sheet
  if (r.next) return `${a} · ${t('pay.nextRate', { d: dshort(r.next.date) })}`;
  return a;
}

// ---------------- the group's payments ----------------
export function paySheet(groupId) {
  const g0 = get(groupId);
  if (!g0) return;
  let filter = 'all';
  const s = sheet({
    title: t('pay.title'), sub: `${g0.name} · ${tn('pax.count', all('passenger', (p) => p.groupId === groupId).length)}`, size: 'md', className: 'pay-sheet',
    body: '<div data-pay></div>',
    actions: [{ label: t('pay.remind'), onClick: () => { remindSheet(groupId); return false; } }, { label: t('pay.add'), kind: 'primary', onClick: () => { paymentSheet(groupId); return false; } }],
    onClose: () => events.removeEventListener('change', draw),
  });
  const B = s.body;
  function draw() {
    const g = get(groupId);
    if (!g) { s.close(); return; }
    const st = groupStanding(g), c = st.cur, F = [['all', t('filter.all'), st.rows.length], ['late', t('pay.f.late'), st.late], ['open', t('pay.f.open'), st.rows.filter((r) => r.remaining > 0).length], ['paid', t('pay.f.paid'), st.done], ...(st.rows.some((r) => r.state === 'cancelled') ? [['cancelled', t('pay.f.cancelled'), st.rows.filter((r) => r.state === 'cancelled').length]] : [])];
    const list = st.rows.filter((r) => filter === 'all' || (filter === 'late' && r.state === 'late') || (filter === 'open' && r.remaining > 0) || (filter === 'paid' && (r.state === 'paid' || r.state === 'free')) || (filter === 'cancelled' && r.state === 'cancelled'))
      .sort((a, b) => ORDER[a.state] - ORDER[b.state]);
    const sch = schedule(g);
    const priceLine = g.price != null && g.price !== '' ? [t('pay.perPerson', { sum: money(g.price, c) }), sch.length > 1 ? tn('pay.rates', sch.length) : sch.length ? t('pay.oneRate') : ''].filter(Boolean).join(' · ') : t('pay.notSet');
    B.querySelector('[data-pay]').innerHTML = `
      ${st.hasPrice ? `<div class="pay-fig"><small>${esc(t('pay.left'))}</small><b data-left>${esc(money(st.remaining, c))}</b>
        <span class="bar"><i style="width:${st.pct}%"></i></span>
        <p>${esc(t('pay.paidOf', { paid: money(st.paid, c), price: money(st.total, c) }))}${st.late ? ` · ${esc(t('pay.lateN', { n: st.late, sum: money(st.overdue, c) }))}` : ''}</p></div>`
        : `<p class="note">${icon('info')}<span>${esc(t('pay.empty'))}</span></p>`}
      <button type="button" class="set-row btnrow" data-act="price"><span class="set-ic">${icon('edit')}</span><span class="set-t"><b>${esc(t('pay.price'))}</b><small>${esc(priceLine)}</small></span>${icon('chevR', 'dim')}</button>
      ${st.rows.length ? `<div class="chips scroll-x pay-chips">${F.map(([k, l, n]) => `<button type="button" class="chip ${filter === k ? 'on' : ''}" data-f="${k}">${esc(l)} <i>${n}</i></button>`).join('')}</div>
      <div class="pay-list" role="list">${list.map((r) => `<button type="button" class="pay-row" role="listitem" data-pax="${r.p.id}"><span class="pay-n"><b>${esc(fullName(r.p))}</b><small>${esc(rowLine(r, c))}</small></span>${stateTag(r)}${icon('chevR', 'dim')}</button>`).join('') || `<p class="hint">${esc(t('common.noResults'))}</p>`}</div>`
        : `<p class="hint">${esc(t('pay.noPax'))}</p>`}
      <p class="hint pay-evid">${esc(t('pay.evid'))}</p>`;
  }
  draw();
  events.addEventListener('change', draw);
  B.addEventListener('click', (e) => {
    const f = e.target.closest('[data-f]'); if (f) { filter = f.dataset.f; draw(); return; }
    if (e.target.closest('[data-act=price]')) { priceSheet(groupId); return; }
    const r = e.target.closest('[data-pax]'); if (r) travelerSheet(r.dataset.pax);
  });
  return s;
}

// ---------------- one payment (or refund) for one or several travelers ----------------
export function paymentSheet(groupId, { pax: pre = [], refund = false } = {}) {
  const g = get(groupId);
  if (!g) return;
  const c = cur(), st = groupStanding(g), rows = st.rows, by = new Map(rows.map((r) => [r.p.id, r]));
  const sel = new Set(pre.filter((id) => by.has(id)));
  const amt = new Map(); // traveler id → typed amount text
  let totalTxt = '', mode = 'auto', q = '';
  const suggest = (id) => { const r = by.get(id); return r ? (refund ? r.over : suggestFor(r)) : 0; }; // a refund starts from what was overpaid
  const s = sheet({
    title: t(refund ? 'pay.refundT' : 'pay.addT'), sub: g.name, size: 'md', className: 'pay-sheet pay-add',
    body: `<div data-sel></div>
      <div class="pay-fields"><label class="fld"><span>${esc(t(refund ? 'pay.refundAmount' : 'pay.total'))} (${esc(c === 'EUR' ? '€' : t('pay.dinShort'))})</span><input data-total type="text" inputmode="decimal" autocomplete="off" placeholder="0"></label>
        <label class="fld"><span>${esc(t('pay.date'))}</span><input data-date type="date" value="${todayIso()}"></label></div>
      <label class="fld"><span>${esc(t('pay.noteL'))}</span><input data-note type="text" maxlength="200" autocomplete="off" placeholder="${esc(t('pay.notePh'))}"></label>
      <div data-split></div>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t(refund ? 'pay.saveRefund' : 'pay.save'), kind: 'primary', onClick: save }],
  });
  const B = s.body, totalEl = B.querySelector('[data-total]');
  const sum = () => [...sel].reduce((x, id) => x + (parseAmount(amt.get(id)) || 0), 0);
  const setTotal = () => { const v = sum(); totalEl.value = numTxt(roundTo(v, c)); };
  // mode: 'auto' = suggestions per traveler · 'total' = the planner typed the total (split equally) · 'rows' = amounts typed per person.
  // A changed selection never overwrites what was typed: new travelers get a suggestion, a typed total is re-split.
  const fill = () => {
    [...amt.keys()].forEach((id) => { if (!sel.has(id)) amt.delete(id); });
    if (mode === 'total') redistribute();
    else sel.forEach((id) => { if (mode === 'auto' || !amt.has(id)) amt.set(id, numTxt(suggest(id))); });
    if (mode !== 'total') setTotal();
  };
  const redistribute = () => { const v = splitEqual(parseAmount(totalTxt) || 0, sel.size, c); [...sel].forEach((id, i) => amt.set(id, numTxt(v[i]))); };
  function drawSel() {
    const shown = rows.filter((r) => !q || fullName(r.p).toLowerCase().includes(q.toLowerCase()));
    const fam = [...sel].some((id) => by.get(id)?.p.familyId);
    B.querySelector('[data-sel]').innerHTML = refund ? `<p class="pay-who"><b>${esc(fullName(by.get([...sel][0])?.p || {}))}</b><small>${esc((by.get([...sel][0])?.state === 'cancelled' ? rowLine(by.get([...sel][0]), c) : t('pay.paidOf', { paid: money(by.get([...sel][0])?.paid || 0, c), price: money(by.get([...sel][0])?.price || 0, c) })))}</small></p>`
      : `<div class="pay-who-h"><b>${esc(t('pay.who'))}</b><span class="chips scroll-x">${st.late ? `<button type="button" class="chip" data-quick="late">${esc(t('pay.q.late'))} <i>${st.late}</i></button>` : ''}${fam ? `<button type="button" class="chip" data-quick="family">${esc(t('pay.q.family'))}</button>` : ''}<button type="button" class="chip" data-quick="payers">${esc(t('pay.q.payers'))}</button><button type="button" class="chip" data-quick="owing">${esc(t('pay.q.owing'))}</button><button type="button" class="chip" data-quick="none">${esc(t('pay.q.none'))}</button></span></div>
      ${rows.length > 8 ? `<label class="search pay-search">${icon('search')}<input type="search" data-q value="${esc(q)}" placeholder="${esc(t('groups.searchPax'))}" aria-label="${esc(t('groups.searchPax'))}"></label>` : ''}
      <div class="pay-pick" role="group">${shown.map((r) => `<label class="pay-p ${sel.has(r.p.id) ? 'on' : ''}"><input type="checkbox" data-pick="${r.p.id}" ${sel.has(r.p.id) ? 'checked' : ''}><span class="pay-n"><b>${esc(fullName(r.p))}</b><small>${esc(r.state === 'cancelled' ? (r.over ? t('pay.cancelRefund', { sum: money(r.over, c) }) : r.remaining ? t('pay.cancelOwes', { sum: money(r.remaining, c) }) : t('pay.cancelSettled')) : r.state === 'noprice' ? t('pay.noPriceLine') : r.state === 'free' ? t('pay.freeLine') : r.remaining > 0 ? t('pay.remainingOf', { sum: money(r.remaining, c) }) : t('pay.st.paid'))}</small></span></label>`).join('')}</div>`;
  }
  function drawSplit() {
    const n = sel.size;
    B.querySelector('[data-split]').innerHTML = n > 1 ? `<div class="pay-split"><small>${esc(t('pay.split', { n }))}</small>${[...sel].map((id) => `<label class="pay-s"><span>${esc(fullName(by.get(id).p))}</span><input type="text" inputmode="decimal" data-amt="${id}" value="${esc(amt.get(id) ?? '')}" aria-label="${esc(fullName(by.get(id).p))}"></label>`).join('')}</div>` : '';
  }
  const redraw = () => { drawSel(); drawSplit(); };
  fill(); redraw();
  B.addEventListener('input', (e) => {
    if (e.target.matches('[data-q]')) { q = e.target.value; const pos = e.target.selectionStart; drawSel(); const i = B.querySelector('[data-q]'); i.focus(); i.setSelectionRange(pos, pos); return; }
    if (e.target.matches('[data-total]')) { totalTxt = e.target.value; mode = 'total'; if (sel.size === 1) amt.set([...sel][0], totalTxt); else { redistribute(); B.querySelectorAll('[data-amt]').forEach((i) => { i.value = amt.get(i.dataset.amt) ?? ''; }); } }
    if (e.target.matches('[data-amt]')) { amt.set(e.target.dataset.amt, e.target.value); mode = 'rows'; setTotal(); totalTxt = totalEl.value; }
  });
  B.addEventListener('change', (e) => {
    const p = e.target.closest('[data-pick]');
    if (p) { p.checked ? sel.add(p.dataset.pick) : sel.delete(p.dataset.pick); fill(); redraw(); }
  });
  B.addEventListener('click', (e) => {
    const qk = e.target.closest('[data-quick]');
    if (!qk) return;
    if (qk.dataset.quick === 'late') rows.filter((r) => r.state === 'late').forEach((r) => sel.add(r.p.id));
    else if (qk.dataset.quick === 'payers') rows.filter((r) => r.state === 'late' || r.state === 'open').forEach((r) => sel.add(r.p.id));
    else if (qk.dataset.quick === 'owing') rows.filter((r) => r.remaining > 0).forEach((r) => sel.add(r.p.id));
    else if (qk.dataset.quick === 'family') { const fs = new Set([...sel].map((id) => by.get(id)?.p.familyId).filter(Boolean)); rows.filter((r) => fs.has(r.p.familyId)).forEach((r) => sel.add(r.p.id)); }
    else { sel.clear(); mode = 'auto'; }
    fill(); redraw();
  });

  function save() {
    const ids = [...sel];
    const bad = (el, k) => { el?.classList.add('bad'); toast(t(k)); return false; };
    if (!ids.length) return bad(null, 'pay.err.who');
    const parts = ids.map((id) => ({ id, v: parseAmount(amt.get(id)) }));
    const miss = parts.find((x) => !x.v || x.v <= 0);
    if (miss) return bad(ids.length > 1 ? B.querySelector(`[data-amt="${miss.id}"]`) : totalEl, 'pay.err.amount');
    if (refund) { const r = by.get(ids[0]); if (parts[0].v > (r.state === 'cancelled' ? r.over : r.paid) + 1e-9) return bad(totalEl, 'pay.err.refundMore'); }
    const date = B.querySelector('[data-date]').value || todayIso(), note = B.querySelector('[data-note]').value.trim().slice(0, 200), batch = ids.length > 1 ? newId('payment') : undefined;
    createMany(parts.map((x) => ({ type: 'payment', groupId, paxId: x.id, kind: refund ? 'refund' : 'in', amount: x.v, date, note, ...(batch ? { batch } : {}) })));
    toast(refund ? t('pay.savedRefund') : tn('pay.saved', ids.length, { sum: money(parts.reduce((a, x) => a + x.v, 0), c) }));
  }
}

// ---------------- one traveler ----------------
export function travelerSheet(paxId) {
  const p0 = get(paxId);
  if (!p0) return;
  const s = sheet({
    title: fullName(p0), sub: `${get(p0.groupId)?.name || ''}`, size: 'md', className: 'pay-sheet',
    body: '<div data-pay></div>',
    actions: [{ label: t('pay.refund'), onClick: () => { paymentSheet(p0.groupId, { pax: [paxId], refund: true }); return false; } }, { label: t('pay.add'), kind: 'primary', onClick: () => { paymentSheet(p0.groupId, { pax: [paxId] }); return false; } }],
    onClose: () => events.removeEventListener('change', draw),
  });
  const B = s.body;
  function draw() {
    const p = get(paxId), g = p && get(p.groupId);
    if (!p || !g) { s.close(); return; }
    const c = cur(), pays = all('payment', (x) => x.paxId === paxId).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || 0) - (a.createdAt || 0)), r = standing(p, g, pays, todayIso(), c);
    const own = Number.isFinite(p.price), priceLine = own ? (p.price === 0 ? t('pay.freeLine') : t('pay.ownPrice', { sum: money(p.price, c) })) : r.price != null ? t('pay.groupPrice', { sum: money(r.price, c) }) : t('pay.notSet');
    B.querySelector('[data-pay]').innerHTML = `
      <div class="pay-fig sm"><small>${esc(t('pay.left'))}</small><b>${esc(r.price == null ? '—' : money(r.remaining, c))}</b>${r.price ? `<span class="bar"><i style="width:${Math.max(0, Math.min(100, Math.round((r.paid / r.price) * 100)))}%"></i></span>` : ''}
        <p>${esc(r.state === 'cancelled' ? [t('pay.cancelLine', { kept: money(r.price, c), paid: money(r.paid, c) }), r.over ? t('pay.cancelRefund', { sum: money(r.over, c) }) : r.remaining ? t('pay.cancelOwes', { sum: money(r.remaining, c) }) : t('pay.cancelSettled')].join(' · ') : r.price == null ? t('pay.noPriceLine') : t('pay.paidOf', { paid: money(r.paid, c), price: money(r.price, c) }))}${r.state === 'late' ? ` · <span class="pay-late">${esc(t('pay.lateSince', { d: dshort(r.lateSince), sum: money(r.overdue, c) }))}</span>` : r.next && r.state !== 'paid' ? ` · ${esc(t('pay.next', { d: dshort(r.next.date), sum: money(r.next.amount, c) }))}` : ''}${r.over && r.state !== 'cancelled' ? ` · ${esc(t('pay.over', { sum: money(r.over, c) }))}` : ''}</p></div>
      <button type="button" class="set-row btnrow" data-act="own"><span class="set-ic">${icon('edit')}</span><span class="set-t"><b>${esc(t('pay.travelerPrice'))}</b><small>${esc(priceLine)}</small></span>${icon('chevR', 'dim')}</button>
      <button type="button" class="set-row btnrow" data-act="cancel"><span class="set-ic">${icon('x')}</span><span class="set-t"><b>${esc(t('pay.cancel.row'))}</b><small>${esc(p.cancelled ? t('pay.cancel.rowOn', { kept: money(r.price, c) }) : t('pay.cancel.rowOff'))}</small></span>${icon('chevR', 'dim')}</button>
      <div class="sec-h"><h3>${esc(t('pay.history'))}</h3></div>
      ${pays.length ? `<ul class="pay-hist">${pays.map((x) => `<li><span class="pay-n"><b class="${x.kind === 'refund' ? 'pay-ref' : ''}">${x.kind === 'refund' ? '−' : '+'}${esc(money(x.amount, c))}</b><small>${esc([fmtDate(x.date + 'T12:00', { day: 'numeric', month: 'short', year: 'numeric' }), x.kind === 'refund' ? t('pay.refundTag') : '', x.batch ? t('pay.batchTag') : '', x.note].filter(Boolean).join(' · '))}</small></span><button type="button" class="icon-btn" data-del="${x.id}" aria-label="${esc(t('pay.delete'))}" title="${esc(t('pay.delete'))}">${icon('trash')}</button></li>`).join('')}</ul>` : `<p class="hint">${esc(t('pay.noHist'))}</p>`}
      <p class="hint pay-evid">${esc(t('pay.evid'))}</p>`;
  }
  draw();
  events.addEventListener('change', draw);
  B.addEventListener('click', (e) => {
    if (e.target.closest('[data-act=own]')) { ownPriceSheet(paxId); return; }
    if (e.target.closest('[data-act=cancel]')) { cancelSheet(paxId); return; }
    const d = e.target.closest('[data-del]');
    if (!d) return;
    const rec = get(d.dataset.del), mine = all('payment', (x) => x.paxId === paxId), net = (list) => list.reduce((x, y) => x + (y.kind === 'refund' ? -y.amount : y.amount), 0);
    if (rec && rec.kind !== 'refund' && net(mine.filter((x) => x.id !== rec.id)) < 0) { toast(t('pay.err.delPaid')); return; } // deleting it would leave refunds larger than what was paid
    const gone = removeMany([d.dataset.del]);
    toast(t('pay.deleted'), { action: t('common.undo'), ms: 8000, onAction: () => { restore(gone); } });
  });
  return s;
}

/** 'Otkazao': a traveler who cancels — what the agency keeps of what was paid (empty = 0 = full refund). Reversible. */
function cancelSheet(paxId) {
  const p = get(paxId);
  if (!p) return;
  const c = cur();
  let on = !!p.cancelled;
  const s = sheet({
    title: t('pay.cancel.title'), sub: fullName(p), size: 'sm', className: 'pay-sheet',
    body: `${seg('cmode', [['no', t('pay.cancel.seg.travels')], ['yes', t('pay.cancel.seg.cancelled')]], on ? 'yes' : 'no')}
      <label class="fld" data-kept><span>${esc(t('pay.cancel.keptL'))} (${esc(c === 'EUR' ? '€' : t('pay.dinShort'))})</span><input data-keptv type="text" inputmode="decimal" autocomplete="off" placeholder="${esc(t('pay.cancel.keptPh'))}" value="${Number.isFinite(p.kept) && p.kept > 0 ? esc(String(p.kept)) : ''}"></label>
      <p class="hint">${esc(t('pay.cancel.hint'))}</p>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: save }],
  });
  const B = s.body, sync = () => { B.querySelector('[data-kept]').hidden = !on; };
  sync(); onSeg(B, 'cmode', (v) => { on = v === 'yes'; sync(); });
  function save() {
    if (!on) { update(paxId, { cancelled: null, kept: null }); toast(t('pay.saved.restore')); return; }
    const txt = B.querySelector('[data-keptv]').value.trim(), kept = txt === '' ? 0 : parseAmount(txt);
    if (kept == null) { B.querySelector('[data-keptv]').classList.add('bad'); toast(t('pay.err.amount')); return false; }
    const g = get(p.groupId), top = priceOf(p, g);
    if (top != null && kept > top) { B.querySelector('[data-keptv]').classList.add('bad'); toast(t('pay.err.keptMore', { sum: money(top, c) })); return false; } // a typo (120000 for 12000) would become a debt
    update(paxId, { cancelled: typeof p.cancelled === 'string' ? p.cancelled : todayIso(), kept });
    toast(t('pay.saved.cancel'));
  }
}

/** Own price or gratis for one traveler — kept behind one row, it is rare. */
function ownPriceSheet(paxId) {
  const p = get(paxId), g = p && get(p.groupId);
  if (!p || !g) return;
  const c = cur();
  let mode = Number.isFinite(p.price) ? (p.price === 0 ? 'free' : 'own') : 'group';
  const s = sheet({
    title: t('pay.travelerPrice'), sub: fullName(p), size: 'sm', className: 'pay-sheet',
    body: `${seg('pmode', [['group', t('pay.m.group')], ['own', t('pay.m.own')], ['free', t('pay.m.free')]], mode)}
      <p class="hint" data-hint></p>
      <label class="fld" data-own><span>${esc(t('pay.ownL'))} (${esc(c === 'EUR' ? '€' : t('pay.dinShort'))})</span><input data-price type="text" inputmode="decimal" autocomplete="off" value="${Number.isFinite(p.price) && p.price > 0 ? esc(numTxt(p.price)) : ''}"></label>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: save }],
  });
  const B = s.body, sync = () => { B.querySelector('[data-own]').hidden = mode !== 'own'; B.querySelector('[data-hint]').textContent = t('pay.mh.' + mode, { sum: g.price != null ? money(g.price, c) : '—' }); };
  sync(); onSeg(B, 'pmode', (v) => { mode = v; sync(); });
  function save() {
    let price = null;
    if (mode === 'free') price = 0;
    else if (mode === 'own') { price = parseAmount(B.querySelector('[data-price]').value); if (!price) { B.querySelector('[data-price]').classList.add('bad'); toast(t('pay.err.amount')); return false; } }
    update(paxId, { price });
    toast(t('pay.priceSaved'));
  }
}

// ---------------- Cena i rate ----------------
export function priceSheet(groupId) {
  const g = get(groupId);
  if (!g) return;
  let c = cur();
  const hasPay = all('payment').length > 0;
  let rates = schedule(g).map((r) => ({ date: r.date, amount: r.amount }));
  if (!rates.length) rates = [{ date: plan().date ? suggestRates(g.price || 0, 1, { tripDate: plan().date })[0].date : '', amount: 0 }];
  const s = sheet({
    title: t('pay.price'), sub: g.name, size: 'md', className: 'pay-sheet pay-price',
    body: `<label class="fld"><span>${esc(t('pay.priceL'))}</span><input data-price type="text" inputmode="decimal" autocomplete="off" value="${g.price != null ? esc(numTxt(g.price)) : ''}" placeholder="0"></label>
      ${hasPay ? `<p class="hint">${esc(t('pay.curFixed', { cur: c === 'EUR' ? 'EUR' : t('pay.dinShort') }))}</p>` : `<div class="pay-cur"><span>${esc(t('pay.cur'))}</span>${seg('pcur', CURRENCIES.map((x) => [x, x === 'EUR' ? 'EUR' : t('pay.dinShort')]), c)}</div>`}
      <div class="sec-h"><h3>${esc(t('pay.rateT'))}</h3></div>
      <div class="chips scroll-x pay-presets">${[[1, t('pay.preset1')], [2, t('pay.preset2')], [3, t('pay.preset3')], [4, t('pay.preset4')]].map(([n, l]) => `<button type="button" class="chip" data-preset="${n}">${esc(l)}</button>`).join('')}</div>
      <div data-rates></div>
      <button type="button" class="btn wide" data-act="addRate">${icon('plus')}<span>${esc(t('pay.addRate'))}</span></button>
      <p class="hint">${esc(t('pay.rateHint'))}</p>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: save }],
  });
  const B = s.body, priceEl = B.querySelector('[data-price]'), price = () => parseAmount(priceEl.value);
  const readRates = () => { B.querySelectorAll('[data-ri]').forEach((el) => { const r = rates[+el.dataset.ri]; r.date = el.querySelector('[data-rd]').value; const a = el.querySelector('[data-ra]'); if (!a.disabled) r.amount = parseAmount(a.value) ?? 0; }); };
  const rest = () => { const p = price() || 0; return Math.max(0, Math.round((p - rates.slice(0, -1).reduce((x, r) => x + (r.amount || 0), 0)) * 100) / 100); };
  function draw() {
    const n = rates.length;
    B.querySelector('[data-rates]').innerHTML = rates.map((r, i) => {
      const last = i === n - 1, label = n === 1 ? t('pay.rate.once') : i === 0 ? t('pay.rate.first') : last ? t('pay.rate.rest') : t('pay.rate.n', { n: i + 1 });
      return `<div class="pay-rate" data-ri="${i}"><span class="pay-rl">${esc(label)}</span>
        <input type="date" data-rd value="${esc(r.date || '')}" aria-label="${esc(t('pay.rate.date'))}">
        <input type="text" inputmode="decimal" data-ra value="${last ? numTxt(rest()) : numTxt(r.amount)}" ${last ? 'disabled' : ''} aria-label="${esc(t('pay.rate.amount'))}">
        <button type="button" class="icon-btn" data-rm="${i}" ${n < 2 ? 'hidden' : ''} aria-label="${esc(t('pay.rate.remove'))}">${icon('x')}</button></div>`;
    }).join('');
    B.querySelector('[data-act=addRate]').hidden = n >= MAX_RATES;
  }
  draw();
  B.addEventListener('change', (e) => { if (e.target.matches('[data-rd]')) { readRates(); rates.sort((a, b) => (a.date || '9').localeCompare(b.date || '9')); draw(); } }); // the latest date is always "the rest"
  B.addEventListener('input', (e) => { if (e.target.matches('[data-ra],[data-price]')) { readRates(); const last = B.querySelector('[data-ri]:last-child [data-ra]'); if (last) last.value = numTxt(rest()); } });
  if (!hasPay) onSeg(B, 'pcur', (v) => { c = v; });
  B.addEventListener('click', (e) => {
    const pre = e.target.closest('[data-preset]');
    if (pre) { const p = price(); if (!p) { priceEl.classList.add('bad'); toast(t('pay.err.price')); return; } rates = suggestRates(p, +pre.dataset.preset, { tripDate: plan().date || '', cur: c }); draw(); return; }
    if (e.target.closest('[data-act=addRate]')) { readRates(); const prev = rates.at(-1)?.date; rates.splice(rates.length - 1, 0, { date: prev || '', amount: 0 }); draw(); return; }
    const rm = e.target.closest('[data-rm]');
    if (rm) { readRates(); rates.splice(+rm.dataset.rm, 1); draw(); }
  });
  function save() {
    readRates();
    const p = price();
    if (p == null) { priceEl.classList.add('bad'); toast(t('pay.err.price')); return false; }
    if (rates.some((r) => !/^\d{4}-\d{2}-\d{2}$/.test(r.date || ''))) { toast(t('pay.err.date')); return false; }
    const out = orderRates(p, rates), typed = out.slice(0, -1).reduce((x, r) => x + r.amount, 0);
    if (typed > p + 1e-9) { toast(t('pay.err.rateSum')); return false; }
    if (plan().id && (plan().currency || 'RSD') !== c) update(plan().id, { currency: c });
    update(groupId, { price: p, rates: out });
    toast(t('pay.priceSaved'));
  }
}

// ---------------- Podsetnik za uplatu ----------------
export function remindSheet(groupId) {
  const g = get(groupId);
  if (!g) return;
  let names = false; // the safer text first: no names, no amounts per person (legal pointer)
  const s = sheet({
    title: t('pay.remind'), sub: g.name, size: 'md', className: 'rem-sheet pay-sheet',
    body: `<div class="rem-body">${seg('premnames', [['names', t('pay.rem.withNames')], ['plain', t('pay.rem.noNames')]], names ? 'names' : 'plain')}
      <p class="hint" data-hint></p>
      <textarea class="rem-text" data-rem rows="11" aria-label="${esc(t('pay.remind'))}"></textarea>
      <p class="hint">${esc(t('pay.rem.hint'))}</p>
      <div class="rem-apps">${[['viber', 'Viber', 'chat'], ['whatsapp', 'WhatsApp', 'chat'], ['sms', 'SMS', 'phone']].map(([k, l, ic]) => `<button type="button" class="btn" data-share="${k}">${icon(ic)}<span>${l}</span></button>`).join('')}</div></div>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }, { label: t('rem.copy'), kind: 'primary', onClick: () => { copy(); return false; } }],
  });
  const ta = s.body.querySelector('[data-rem]'), hint = s.body.querySelector('[data-hint]');
  const draw = () => { ta.value = reminderText(g, { names }); const n = reminderItems(g).items.length; hint.textContent = n ? (names ? tn('pay.rem.hNames', n) : t('pay.rem.hPlain')) : ''; };
  draw();
  onSeg(s.body, 'premnames', (v) => { names = v === 'names'; draw(); });
  async function copy() { try { await navigator.clipboard.writeText(ta.value); toast(t('rem.copied')); } catch { ta.select(); toast(t('rem.selectCopy')); } }
  s.body.addEventListener('click', (e) => { const b = e.target.closest('[data-share]'); if (b) go(shareLinks(ta.value)[b.dataset.share]); });
}
