// "Pogledaj kao roditelj / vozač / vodič" — the planner looks at the REAL v.html page, the same one a link opens.
// One helper for every kind of page (parent, adult traveler, driver, guide): the caller hands over the package it would send.
//  · desktop (wide, mouse): a side panel with the real page in a phone frame + a big QR to open it on a real phone
//  · phone: the real page full screen, with a thin top bar "Primer · Nazad u TOMA"
// A preview keeps nothing on the device (the viewer runs from memory when the link says pv=1); from the sample the package is
// marked demo and valid one day.
import { t } from './i18n.js';
import { esc, icon, leaveTo } from './ui.js';
import { encodePkg, viewerUrl, demoPkg } from './share.js';
import { qrSvg } from './feedback.js';
import { demoMode } from './store.js';
import { hhmm } from './model.js';

export const firstMinOf = (pkg) => (pkg?.k === 'trv' ? pkg.s?.[0]?.[5] : pkg?.s?.[0]?.[6]);
const KEY = { parent: ['pv.strip', 'pv.stripReal'], adult: ['pv.stripAdult', 'pv.stripAdultReal'], driver: ['pv.stripDrv', 'pv.stripDrvReal'], guide: ['pv.stripGuide', 'pv.stripGuideReal'] };
export const previewWide = () => matchMedia('(min-width: 1440px) and (hover: hover) and (pointer: fine)').matches;

/** The link of a preview: `link` = what a parent would scan (no preview flags), `frame` = the same page for the frame (nothing kept, optional "was"). */
export async function previewLinks(pkg, { was = null, back = false } = {}) {
  const p = demoMode() ? demoPkg(pkg) : pkg, link = viewerUrl(await encodePkg(p));
  const flags = `&pv=1${back ? '&back=1' : ''}${Number.isFinite(was) && was !== firstMinOf(p) ? `&was=${was}` : ''}`;
  return { link, frame: link + flags, pkg: p };
}

let panel = null;
export const closePreview = () => { panel?.remove(); panel = null; document.body.classList.remove('has-pv'); };

/**
 * opts: { pkg, kind: 'parent'|'adult'|'driver'|'guide', was?: minutes the recipients last got, onSend?(app) — "Pošalji izmenu" }
 */
export async function openPreview({ pkg, kind = 'parent', was = null, onSend = null }) {
  if (!pkg) return;
  closePreview();
  const { link, frame, pkg: p } = await previewLinks(pkg, { was, back: !previewWide() });
  if (!previewWide()) { await leaveTo(frame); return; } // phone: the real page, full screen, with its own thin "Nazad u TOMA" bar
  let qr = ''; try { qr = await qrSvg(link, 4); } catch {}
  const moved = Number.isFinite(was) && Number.isFinite(firstMinOf(p)) && was !== firstMinOf(p);
  const [kd, kr] = KEY[kind] || KEY.parent;
  panel = document.createElement('aside');
  panel.className = 'pv-panel'; panel.setAttribute('role', 'complementary'); panel.setAttribute('aria-label', t('pv.menu'));
  panel.innerHTML = `
    <header class="pv-h"><span class="pv-strip">${esc(t(demoMode() ? kd : kr))}</span><button type="button" class="icon-btn" data-pv="close" aria-label="${esc(t('pv.close'))}" title="${esc(t('pv.close'))} (Esc)">${icon('x')}</button></header>
    <div class="pv-phone"><iframe title="${esc(t('pv.menu'))}" src="${esc(frame)}" loading="eager"></iframe></div>
    ${moved ? `<div class="pv-changed" role="status"><p>${icon('warn')} <span>${esc(t('pv.changed', { a: hhmm(was), b: hhmm(firstMinOf(p)) }))}</span></p>${onSend ? `<div class="pv-send"><button type="button" class="btn primary" data-pv="viber">${esc(t('pv.sendChange'))}</button><button type="button" class="btn" data-pv="whatsapp">${esc(t('pv.sendWa'))}</button></div>` : ''}</div>` : ''}
    <div class="pv-qr"><div class="qr-tile" data-qr>${qr}</div><div><b>${esc(t('pv.scan'))}</b><ul class="send-list">${['pv.l1', 'pv.l2', 'pv.l3'].map((k) => `<li>${icon('check')}<span>${esc(t(k))}</span></li>`).join('')}</ul></div></div>`;
  document.body.append(panel); document.body.classList.add('has-pv');
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pv]'); if (!b) return;
    if (b.dataset.pv === 'close') closePreview();
    else onSend?.(b.dataset.pv);
  });
  panel.querySelector('[data-pv=close]').focus?.();
  return panel;
}
// the panel goes away with the screen it belongs to; Esc closes it (also when the key is pressed inside the frame)
addEventListener('hashchange', closePreview);
addEventListener('keydown', (e) => { if (e.key === 'Escape' && panel && !e.defaultPrevented && !document.querySelector('.sheet-back, .sheet, .menu')) closePreview(); });
addEventListener('message', (e) => { if (e.origin === location.origin && e.data?.tomaPv === 'close') closePreview(); });
