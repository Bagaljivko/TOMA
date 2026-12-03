// N9l — "Tačke vraćanja": the list of this device's restore points (date, what was in it) with "Vrati". Restoring asks first, keeps the state it replaces (so it can be undone from the toast)
// and says how many records changed. Nothing here is synced or sent anywhere.
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, toast, confirmSheet, fmtDate } from '../ui.js';
import { listSnapshots, restoreSnapshot, takeSnapshot, clearAllSnapshots } from '../restorepoints.js';

const when = (at) => `${fmtDate(at, { day: 'numeric', month: 'short' })}, ${new Date(at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
const what = (m) => [m.counts?.group ? tn('rp.groups', m.counts.group) : '', m.counts?.passenger ? tn('rp.pax', m.counts.passenger) : ''].filter(Boolean).join(' · ') || tn('rp.records', m.total); // what the planner knows (groups, travelers); the raw record count only when there is neither

export function openRestorePoints() {
  const s = sheet({ title: t('rp.title'), sub: t('rp.sub'), size: 'sm', className: 'rp-sheet', body: '<div data-rp></div>', actions: [{ label: t('common.close'), kind: 'ghost' }] });
  const box = s.body.querySelector('[data-rp]');
  async function draw() {
    const list = await listSnapshots();
    box.innerHTML = `<p class="note">${icon('lock')} ${esc(t('rp.note'))}</p>${list.length ? `<div class="set-group">${list.map((m) => `<div class="set-row" data-rp-row="${esc(m.id)}"><span class="set-ic">${icon('clock')}</span><div class="set-t"><b>${esc(when(m.at))}</b><small>${esc(t('rp.why.' + m.reason))}</small><small>${esc(what(m))}</small></div><button type="button" class="btn small" data-rp-restore="${esc(m.id)}">${esc(t('rp.restore'))}</button></div>`).join('')}</div>` : `<p class="hint" data-rp-none>${esc(t('rp.none'))}</p>`}<button type="button" class="link" data-rp-now>${icon('plus')} ${esc(t('rp.now'))}</button>${list.length ? `<button type="button" class="link" data-rp-clear>${icon('trash')} ${esc(t('rp.clear'))}</button>` : ''}`;
  }
  async function restore(id, m) {
    if (!(await confirmSheet({ title: t('rp.confirmT'), text: t('rp.confirm', { when: when(m.at), what: what(m) }), ok: t('rp.restore') }))) return;
    try {
      const { restored, undoId } = await restoreSnapshot(id);
      toast(tn('rp.done', restored), { ms: 10000, ...(undoId ? { action: t('common.undo'), onAction: async () => { try { await restoreSnapshot(undoId); toast(t('rp.undone')); } catch { toast(t('rp.failed'), { kind: 'bad' }); } draw(); } } : {}) });
    } catch { toast(t('rp.failed'), { kind: 'bad' }); }
    draw();
  }
  box.addEventListener('click', async (e) => {
    const r = e.target.closest('[data-rp-restore]'), now = e.target.closest('[data-rp-now]'), clr = e.target.closest('[data-rp-clear]');
    if (r) { const m = (await listSnapshots()).find((x) => x.id === r.dataset.rpRestore); if (m) restore(r.dataset.rpRestore, m); else draw(); }
    else if (clr) { if (await confirmSheet({ title: t('rp.clearT'), text: t('rp.clearText'), ok: t('rp.clear'), danger: true })) { await clearAllSnapshots(); toast(t('rp.cleared')); draw(); } }
    else if (now) { const m = await takeSnapshot('manual', { force: true }); toast(t(m ? 'rp.saved' : 'rp.failed'), m ? {} : { kind: 'bad' }); draw(); }
  });
  draw();
}
