// Koga obavestiti (plan 6.8) — one list of everyone who holds an out-of-date version of what was sent, each with the same
// 'send again' sheet as before (which now says "changed" in its message and remembers what it sent). Logic: src/changes.js.
import { get, update, events } from '../store.js';
import { t, tn } from '../i18n.js';
import { esc, icon, sheet, fmtAgo } from '../ui.js';
import { pkgSig, driverPackage } from '../share.js';
import { tellItems, toldPatch } from '../changes.js';
import { linkStale, parentsSheet, markParentsSent } from './groups.js';
import { guideStale, guideLinkSheet } from './guideui.js';
import { sendSheet } from './routes.js';

const driverSig = (vehicleId, leg) => { try { const p = driverPackage(vehicleId, { leg }); return p ? pkgSig(p) : null; } catch { return null; } };
export const whoToTell = () => tellItems({ driverSig, parentsStale: linkStale, guideStale });

/** The calm row on Pregled: what is out of date, counted by kind. */
export function tellTip({ skipParents = false } = {}) {
  const items = whoToTell().filter((i) => !(skipParents && i.kind === 'parents'));
  if (!items.length) return null;
  return { ic: 'chat', sev: 'calm', text: tn('tell.pregled', items.length), act: t('tell.open'), go: '#/pregled?tell=1' };
}

const KINDS = [['driver', 'tell.k.driver'], ['back', 'tell.k.back'], ['guide', 'tell.k.guide'], ['parents', 'tell.k.parents']];

/** 'Obavešten telefonom': the planner told them another way — the current version counts as sent (a cancelled sheet is simply forgotten). */
function markTold(kind, id, legId, role, holder) {
  if (kind === 'parents') { const g = get(id); if (g) markParentsSent(g); return; }
  const rec = kind === 'back' ? get(legId) : get(id), v = get(id), sig = driverSig(id, kind === 'back' ? rec : null);
  if (!rec) return;
  update(rec.id, toldPatch(rec, v || {}, sig, role, Date.now(), holder)); // the old holder and the new driver are separate marks (see changes.js)
}

export function tellSheet() {
  const s = sheet({ title: t('tell.title'), sub: t('tell.sub'), size: 'md', className: 'tell-sheet', body: '<div data-tell></div>', actions: [{ label: t('common.close'), kind: 'ghost' }], onClose: () => { events.removeEventListener('change', draw); if (/tell=1/.test(location.hash)) history.replaceState(null, '', location.href.replace(/\?tell=1/, '')); } }); // Back / reload must not reopen it
  const draw = () => {
    const items = whoToTell();
    s.body.querySelector('[data-tell]').innerHTML = items.length
      ? KINDS.map(([k, key]) => { const list = items.filter((i) => i.kind === k); return list.length ? `<div class="sec-h"><h3>${esc(t(key))}</h3></div><div class="tell-list">${list.map((i) => `<div class="tell-row"><span class="tell-n"><b>${esc(i.name)}</b><small>${esc([i.sub, i.replaced ? t('tell.replaced') : i.cancelled ? t('tell.cancelled') : i.at ? t('tell.sent', { ago: fmtAgo(i.at) }) : i.kind === 'driver' || i.kind === 'back' ? t('tell.notSent') : ''].filter(Boolean).join(' · '))}</small>${k === 'guide' ? '' : `<button type="button" class="btn small ghost tell-mark" data-mark="${k}" data-id="${esc(i.id)}" data-role="${esc(i.role || 'new')}" ${i.holder ? `data-holder="${esc(i.holder)}"` : ''} ${i.legId ? `data-leg="${esc(i.legId)}"` : ''}>${esc(t(i.cancelled ? 'tell.markCancelled' : 'tell.mark'))}</button>`}</span>${i.cancelled ? '' : `<button type="button" class="btn" data-kind="${k}" data-id="${esc(i.id)}" ${i.legId ? `data-leg="${esc(i.legId)}"` : ''}>${icon('chat')}<span>${esc(t(k === 'guide' ? 'tell.update' : 'tell.again'))}</span></button>`}</div>`).join('')}</div>` : ''; }).join('') + `<p class="hint">${esc(t('tell.hint'))}</p>`
      : `<p class="dash-ok">${icon('check')}<span>${esc(t('tell.none'))}</span></p>`;
  };
  draw();
  events.addEventListener('change', draw); // the list follows what is sent, while the sheet is open
  s.body.addEventListener('click', (e) => {
    const m = e.target.closest('[data-mark]');
    if (m) { markTold(m.dataset.mark, m.dataset.id, m.dataset.leg, m.dataset.role, m.dataset.holder); return; }
    const b = e.target.closest('[data-kind]'); if (!b) return;
    const { kind, id, leg } = b.dataset;
    if (kind === 'driver' || kind === 'back') sendSheet(id, leg || null);
    else if (kind === 'guide') guideLinkSheet(get(id));
    else parentsSheet(get(id));
  });
  return s;
}
