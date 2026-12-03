// Navigacija on screen (plan 5.1): the button, the menu items and the one-time iPhone choice. Logic lives in nav.js.
import { t } from '../i18n.js';
import { esc, icon, sheet, toast } from '../ui.js';
import { openNav, navLinks, go, platform, addressText } from '../nav.js';

const hasLoc = (p) => !!p && Number.isFinite(p.lat) && Number.isFinite(p.lng);

/** iPhone: Apple Mape / Google Maps / Waze, remembered unless unticked. Resolves to { app, remember } or null. */
export function chooseApp() {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({
      title: t('nav.choose'), sub: t('nav.chooseSub'), size: 'sm', className: 'nav-choose',
      onClose: () => { if (!done) resolve(null); },
      body: `<div class="nav-apps">${[['apple', t('nav.app.apple')], ['google', 'Google Maps'], ['waze', 'Waze']].map(([k, l]) => `<button type="button" class="btn wide" data-app="${k}">${icon('map')}<span>${esc(l)}</span></button>`).join('')}</div>
        <label class="switch-row nav-remember"><input type="checkbox" data-remember checked><span class="switch"></span><span>${esc(t('nav.remember'))}</span></label>
        <p class="hint">${esc(t('nav.changeLater'))}</p>`,
    });
    s.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-app]'); if (!b) return;
      done = true; const remember = s.body.querySelector('[data-remember]').checked; s.close(); resolve({ app: b.dataset.app, remember });
    });
  });
}

export const navigate = (p) => (hasLoc(p) ? openNav(p, { choose: chooseApp }) : toast(t('pf.noLoc')));

export async function copyAddress(p) {
  try { await navigator.clipboard.writeText(addressText(p)); toast(t('nav.copied')); } catch { toast(addressText(p)); } /* out:ok — text marked where built / not message text */
}

/** Menu items for a stop / hotel / place: desktop gets Google Maps + Waze, phones one "Navigacija" (their own app). */
export function navItems(p) {
  if (!hasLoc(p)) return [];
  const L = navLinks(p);
  const items = platform() === 'desktop'
    ? [{ label: t('nav.google'), icon: 'map', onClick: () => go(L.google, true) }, { label: t('nav.waze'), icon: 'route', onClick: () => go(L.waze, true) }]
    : [{ label: t('nav.go'), icon: 'map', onClick: () => navigate(p) }];
  return [...items, { label: t('nav.copy'), icon: 'link', onClick: () => copyAddress(p) }];
}

/** Small map button (stop rows, sheets). */
export const navBtn = (attrs) => `<button type="button" class="btn small ghost nav-btn" ${attrs} title="${esc(t('nav.go'))}" aria-label="${esc(t('nav.go'))}">${icon('map')}</button>`;
