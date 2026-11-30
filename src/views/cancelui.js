// 'Otkazao' sheet (E17 / E38): a traveler drops out — date, optional reason, what the agency keeps (payments) — and the undo.
// Used from the traveler's payments sheet and from the group page. Everything through the store; nothing else is touched, so the
// undo gives the seat and the room back as they were.
import { roomNo } from '../allotment.js';
import { all, get, update } from '../store.js';
import { t } from '../i18n.js';
import { esc, sheet, toast, seg, onSeg, fullName } from '../ui.js';
import { parseAmount, money, priceOf, currencyOf, todayIso } from '../payments.js';
import { live, isCancelled, cancelPatch, restorePatch } from '../cancel.js';

/** Undo: back in the group with the old seat and room — unless that room or vehicle is gone meanwhile (then none, the lists show 'no room' again). */
export function restoreTraveler(id) {
  const p = get(id); if (!p) return;
  update(id, { ...restorePatch(), ...(p.roomId && !get(p.roomId) ? { roomId: null } : {}), ...(p.vehicleId && !get(p.vehicleId) ? { vehicleId: null } : {}) });
}

export function cancelSheet(paxId, { onDone } = {}) {
  const p = get(paxId);
  if (!p) return;
  const c = currencyOf(all('plan')[0] || {});
  let on = isCancelled(p);
  const room = get(p.roomId), veh = get(p.vehicleId), frees = [room && t('cx.room', { r: roomNo(room) }), veh && t('cx.seat', { v: (veh.order ?? 0) + 1 })].filter(Boolean).join(', ');
  const s = sheet({
    title: t('pay.cancel.title'), sub: fullName(p), size: 'sm', className: 'pay-sheet cx-sheet',
    body: `${seg('cmode', [['no', t('pay.cancel.seg.travels')], ['yes', t('pay.cancel.seg.cancelled')]], on ? 'yes' : 'no')}
      <div data-cx>
        <label class="fld"><span>${esc(t('cx.date'))}</span><input data-cxdate type="date" value="${esc(isCancelled(p) ? p.cancelled : todayIso())}"></label>
        <label class="fld"><span>${esc(t('cx.note'))}</span><input data-cxnote maxlength="200" autocomplete="off" placeholder="${esc(t('cx.notePh'))}" value="${esc(p.cancelNote || '')}"></label>
        <label class="fld"><span>${esc(t('cx.kept'))} (${esc(c === 'EUR' ? '€' : t('pay.dinShort'))})</span><input data-keptv type="text" inputmode="decimal" autocomplete="off" placeholder="${esc(t('pay.cancel.keptPh'))}" value="${Number.isFinite(p.kept) && p.kept > 0 ? esc(String(p.kept)) : ''}"></label>
        <p class="hint">${esc(t('pay.cancel.hint'))}</p>
        ${frees ? `<p class="hint" data-frees><b>${esc(t('cx.frees', { what: frees }))}</b></p>` : ''}
      </div><p class="hint">${esc(t('cx.hint'))}</p>`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t('common.save'), kind: 'primary', onClick: save }],
  });
  const B = s.body, show = () => { B.querySelector('[data-cx]').hidden = !on; };
  show(); onSeg(B, 'cmode', (v) => { on = v === 'yes'; show(); });
  function save() {
    if (!on) { restoreTraveler(paxId); toast(t('cx.restored')); onDone?.(); return; }
    const date = B.querySelector('[data-cxdate]').value, txt = B.querySelector('[data-keptv]').value.trim(), kept = txt === '' ? 0 : parseAmount(txt);
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) { B.querySelector('[data-cxdate]').classList.add('bad'); toast(t('cx.invalidDate')); return false; }
    if (kept == null) { B.querySelector('[data-keptv]').classList.add('bad'); toast(t('pay.err.amount')); return false; }
    const top = priceOf(p, get(p.groupId));
    if (top != null && kept > top) { B.querySelector('[data-keptv]').classList.add('bad'); toast(t('pay.err.keptMore', { sum: money(top, c) })); return false; } // a typo (120000 for 12000) would become a debt
    update(paxId, cancelPatch({ date: date || (isCancelled(p) ? p.cancelled : ''), note: B.querySelector('[data-cxnote]').value, kept }));
    toast(t('pay.saved.cancel')); onDone?.();
    if (room) { const left = all('passenger', live((x) => x.roomId === room.id)); if (left.length === 1) setTimeout(() => toast(t('cx.alone', { r: roomNo(room) }), { ms: 5000 }), 600); } // a room-mate left alone at the hotel
  }
}
