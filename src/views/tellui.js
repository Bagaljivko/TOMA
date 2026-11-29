// Koga obavestiti (plan 6.8) — one list of everyone who holds an out-of-date version of what was sent, each with the same
// 'send again' sheet as before (which now says "changed" in its message and remembers what it sent). Logic: src/changes.js.
import { get, update, events } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, fmtAgo } from '../ui.js';
import { pkgSig, driverPackage } from '../share.js';
import { tellItems } from '../changes.js';
import { linkStale, parentsSheet, markParentsSent } from './groups.js';
import { guideStale, guideLinkSheet } from './guideui.js';
import { sendSheet } from './routes.js';

const driverSig = (vehicleId, leg) => { try { const p = driverPackage(vehicleId, { leg }); return p ? pkgSig(p) : null; } catch { return null; } };
export const whoToTell = () => tellItems({ driverSig, parentsStale: linkStale, guideStale });

/** The calm row on Pregled: what is out of date, counted by kind. */
export function tellTip() {
  const items = whoToTell();
  if (!items.length) return null;
  return { ic: 'chat', sev: 'calm', text: tn('tell.pregled', items.length), act: t('tell.open'), go: '#/pregled?tell=1' };
}

const KINDS = [['driver', 'tell.k.driver'], ['back', 'tell.k.back'], ['guide', 'tell.k.guide'], ['parents', 'tell.k.parents']];

/** 'Obavešten telefonom': the planner told them another way — the current version counts as sent (a cancelled sheet is simply forgotten). */
function markTold(kind, id, legId) {
  if (kind === 'parents') { const g = get(id); if (g) markParentsSent(g); return; }
  const rec = kind === 'back' ? get(legId) : get(id), v = get(id), sig = driverSig(id, kind === 'back' ? rec : null);
  if (!rec) return;
  if (rec.sentTo && rec.sentTo !== v?.driverId && sig != null) update(rec.id, { sentTo: v?.driverId || null }); // the old driver was told — the new one still is not
  else update(rec.id, sig == null ? { sentSig: null, sentAt: null, sentTo: null } : { sentSig: sig, sentAt: Date.now(), sentTo: v?.driverId || null });
}

export function tellSheet() {
  const s = sheet({ title: t('tell.title'), sub: t('tell.sub'), size: 'md', className: 'tell-sheet', body: '<div data-tell></div>', actions: [{ label: t('common.close'), kind: 'ghost' }], onClose: () => { events.removeEventListener('change', draw); if (/tell=1/.test(location.hash)) history.replaceState(null, '', location.href.replace(/\?tell=1/, '')); } }); // Back / reload must not reopen it
  const draw = () => {
    const items = whoToTell();
    s.body.querySelector('[data-tell]').innerHTML = items.length
      ? KINDS.map(([k, key]) => { const list = items.filter((i) => i.kind === k); return list.length ? `<div class="sec-h"><h3>${esc(t(key))}</h3></div><div class="tell-list">${list.map((i) => `<div class="tell-row"><span class="tell-n"><b>${esc(i.name)}</b>${i.sub ? `<small>${esc(i.sub)}</small>` : ''}<small>${esc(i.replaced ? t('tell.replaced') : i.cancelled ? t('tell.cancelled') : i.at ? t('tell.sent', { ago: fmtAgo(i.at) }) : i.kind === 'driver' || i.kind === 'back' ? t('tell.notSent') : '')}</small>${k === 'guide' ? '' : `<button type="button" class="link tell-mark" data-mark="${k}" data-id="${esc(i.id)}" ${i.legId ? `data-leg="${esc(i.legId)}"` : ''}>${esc(t(i.cancelled ? 'tell.markCancelled' : 'tell.mark'))}</button>`}</span>${i.cancelled ? '' : `<button type="button" class="btn" data-kind="${k}" data-id="${esc(i.id)}" ${i.legId ? `data-leg="${esc(i.legId)}"` : ''}>${icon('chat')}<span>${esc(t(k === 'guide' ? 'tell.update' : 'tell.again'))}</span></button>`}</div>`).join('')}</div>` : ''; }).join('') + `<p class="hint">${esc(t('tell.hint'))}</p>`
      : `<p class="dash-ok">${icon('check')}<span>${esc(t('tell.none'))}</span></p>`;
  };
  draw();
  events.addEventListener('change', draw); // the list follows what is sent, while the sheet is open
  s.body.addEventListener('click', (e) => {
    const m = e.target.closest('[data-mark]');
    if (m) { markTold(m.dataset.mark, m.dataset.id, m.dataset.leg); return; }
    const b = e.target.closest('[data-kind]'); if (!b) return;
    const { kind, id, leg } = b.dataset;
    if (kind === 'driver' || kind === 'back') sendSheet(id, leg || null);
    else if (kind === 'guide') guideLinkSheet(get(id));
    else parentsSheet(get(id));
  });
  return s;
}
