// Kopija plana za drugog planera (plan 3d) — the card on Podaci, the save sheet and the open sheet. The file is built by
// src/plancopy.js (whitelisted records, never the Gemini key). Since N9 a copy or template opens as a NEW trip next to the
// others — nothing is replaced, so sync no longer blocks it. A backup kept by an earlier version can still be brought back
// (it opens as a new trip too).
import { all, local, currentUser } from '../store.js';
import { openAsNewTrip, blockedByOldDevices } from '../tripnew.js';
import { t } from '../i18n.js';
import { esc, icon, sheet, toast, confirmSheet, fmtDate } from '../ui.js';
import { buildCopy, buildTemplate, packCopy, readCopy } from '../plancopy.js';
import { fileName } from './docsui.js';

const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const backup = () => local.get('copy-backup', null);
const when = (ts) => fmtDate(ts, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export function copyCardHtml() {
  const bk = backup();
  return `<section class="sec dx-card cp-card" data-copy>
    <div class="dx-row"><span class="dx-ic">${icon('users')}</span>
      <div class="dx-t"><b>${esc(t('cp.title'))}</b><small class="muted">${esc(t('cp.desc'))}</small></div>
      <div class="dx-a"><button type="button" class="btn small" data-act="copySend">${icon('upload')}<span>${esc(t('cp.send'))}</span></button>
      <label class="btn small">${icon('download')}<span>${esc(t('cp.open'))}</span><input type="file" hidden accept=".toma,application/octet-stream,application/gzip" data-act="copyOpen"></label></div></div>
    ${bk ? `<div class="dx-row"><span class="dx-ic">${icon('undo')}</span><div class="dx-t"><b>${esc(t('cp.backup'))}</b><small class="muted">${esc(t('cp.backupFrom', { trip: bk.trip, when: when(bk.at) }))}</small></div><div class="dx-a"><button type="button" class="btn small" data-act="copyBackup">${icon('undo')}<span>${esc(t('cp.restore'))}</span></button></div></div>` : ''}
  </section>`;
}

/** Click / change handling for the card; returns true when it was ours. */
export function copyClick(e, rerender) {
  if (e.target.closest('[data-act=copySend]')) { saveSheet(); return true; }
  if (e.target.closest('[data-act=copyBackup]')) { restoreBackup(rerender); return true; }
  return false;
}
export function copyChange(e, rerender) {
  const inp = e.target.closest('input[data-act=copyOpen]');
  if (!inp) return false;
  const f = inp.files?.[0]; inp.value = '';
  if (f) openFile(f, rerender);
  return true;
}

async function fileBytes(tpl, noPay = false) {
  const plan = all('plan')[0] || {};
  const bytes = await packCopy(tpl ? buildTemplate({ from: currentUser().name, ...tpl }) : buildCopy({ from: currentUser().name, noPay }));
  return { bytes, name: `${fileName(`${plan.name || 'TOMA'}${tpl ? ' - ' + t('tp.badge') : ''}`)}.toma` };
}

function saveSheet() {
  const plan = all('plan')[0] || {};
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([new Uint8Array(1)], 'x.toma', { type: 'application/octet-stream' })] });
  const s = sheet({
    title: t('cp.title'), sub: [plan.name, t('cp.counts', { g: all('group').length, p: all('passenger').length })].filter(Boolean).join(' · '), size: 'sm', className: 'cp-sheet',
    body: `<p class="muted">${esc(t('cp.what'))}</p>
      <ul class="cp-list"><li>${icon('check')}${esc(t('cp.has1'))}</li><li>${icon('check')}${esc(t('cp.has2'))}</li><li class="no">${icon('x')}${esc(t('cp.not'))}</li></ul>
      <div class="cp-btns"><button type="button" class="btn" data-act="copySave">${icon('download')}<span>${esc(t('cp.save'))}</span></button>${canShare ? `<button type="button" class="btn" data-act="copyShare">${icon('chat')}<span>${esc(t('cp.share'))}</span></button>` : ''}</div>
      <label class="switch-row"><input type="checkbox" data-nopay><span class="switch"></span><span>${esc(t('cp.noPay'))}</span></label>
      <p class="hint caution" data-cpwarn>${icon('lock')} ${esc(t('cp.warn'))}</p>
      <div class="tp-box" data-tpl><b>${esc(t('tp.title'))}</b><p class="muted">${esc(t('tp.hint'))}</p>
        <ul class="cp-list"><li>${icon('check')}${esc(t('tp.has'))}</li><li class="no">${icon('x')}${esc(t('tp.not'))}</li></ul>
        <label class="switch-row"><input type="checkbox" data-tp="names" checked><span class="switch"></span><span>${esc(t('tp.names'))}</span></label>
        <label class="switch-row"><input type="checkbox" data-tp="phones" checked><span class="switch"></span><span>${esc(t('tp.phones'))}</span></label>
        <div class="cp-btns"><button type="button" class="btn" data-act="tplSave">${icon('download')}<span>${esc(t('tp.save'))}</span></button></div></div>`,
    actions: [{ label: t('common.close'), kind: 'ghost' }],
  });
  s.body.addEventListener('change', (e) => { if (e.target.matches('[data-nopay]')) s.body.querySelector('[data-cpwarn]').lastChild.textContent = ' ' + t(e.target.checked ? 'cp.warnLean' : 'cp.warn'); });
  s.body.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-act=copySave],[data-act=copyShare],[data-act=tplSave]');
    if (!b) return;
    const isTpl = b.dataset.act === 'tplSave';
    const { bytes, name } = await fileBytes(isTpl ? { keepGroupNames: !!s.body.querySelector('[data-tp=names]')?.checked, clearStaffPhones: !!s.body.querySelector('[data-tp=phones]')?.checked } : null, !isTpl && !!s.body.querySelector('[data-nopay]')?.checked);
    if (b.dataset.act === 'copyShare') {
      try { await navigator.share({ files: [new File([bytes], name, { type: 'application/octet-stream' })], title: name }); return; } catch (err) { if (err?.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    a.download = name; a.click(); // not added to the page, so the app's link router never sees it
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(t(isTpl ? 'tp.saved' : 'cp.saved'));
  });
}

async function openFile(file, rerender) {
  let copy;
  try { copy = await readCopy(new Uint8Array(await file.arrayBuffer())); }
  catch (err) { toast(t(err.code === 'newer' ? 'cp.e.newer' : 'cp.e.bad'), { kind: 'bad' }); return; }
  const c = copy.counts;
  const s = sheet({
    title: t(copy.template ? 'tp.openTitle' : 'cp.openTitle'), sub: [file.name, copy.from && t('cp.from', { name: copy.from })].filter(Boolean).join(' · '), size: 'sm', className: 'cp-open',
    body: `${copy.trip ? `<p class="cp-trip"><b>${esc(copy.trip)}</b></p>` : ''}
      <div class="cp-kpis"><span><small>${esc(t('cp.k.groups'))}</small><b>${c.group}</b></span><span><small>${esc(t(copy.template ? 'tp.k.hotels' : 'cp.k.pax'))}</small><b>${copy.template ? c.hotel : c.passenger}</b></span><span><small>${esc(t('cp.k.veh'))}</small><b>${c.vehicle}</b></span></div>
      ${copy.noPay ? `<p class="note warn">${icon('warn')} ${esc(t('cp.leanOpen'))}</p>` : ''}
      <p class="note">${icon('info')} ${esc(t(copy.template ? 'tp.replace' : 'cp.replace'))}</p>${copy.template ? `<p class="hint">${esc(t('tp.note'))}</p><label class="fld"><span>${esc(t('tp.date'))}</span><input type="date" data-tpdate></label><label class="fld"><span>${esc(t('tp.date2'))}</span><input type="date" data-tpdate2></label>` : ''}`,
    actions: [{ label: t('common.cancel'), kind: 'ghost' }, { label: t(copy.template ? 'tp.openBtn' : 'cp.openBtn'), kind: 'primary', onClick: async () => {
      const old = blockedByOldDevices();
      if (old.length) { toast(t('tr.oldText', { list: old.map((d) => d.label).join(', ') }), { kind: 'bad', ms: 9000 }); return false; }
      const date = s.body.querySelector('[data-tpdate]')?.value || '', back = s.body.querySelector('[data-tpdate2]')?.value || '';
      openAsNewTrip(copy.records, copy.template ? { date, back } : {});
      toast(copy.template ? t(date ? 'tp.openedDate' : 'tp.opened', { trip: copy.trip }) : t('cp.opened', { trip: copy.trip }));
      rerender();
    } }],
  });
}

async function restoreBackup(rerender) {
  const bk = backup();
  if (!bk) return;
  const ok = await confirmSheet({ title: t('cp.restoreT'), text: t('cp.restoreText', { trip: bk.trip, when: when(bk.at) }), ok: t('cp.restore') });
  if (!ok) return;
  const old = blockedByOldDevices();
  if (old.length) { toast(t('tr.oldText', { list: old.map((d) => d.label).join(', ') }), { kind: 'bad', ms: 9000 }); return; }
  try { const copy = await readCopy(unb64(bk.b64)); openAsNewTrip(copy.records); local.del('copy-backup'); toast(t('cp.restored')); rerender(); }
  catch { toast(t('cp.e.bad'), { kind: 'bad' }); }
}
