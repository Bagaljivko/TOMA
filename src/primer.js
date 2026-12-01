// 'Isprobaj TOMA' (user decision 2026-12-01, "the honest version"): the sample agency is real data of a fictional agency — every feature works on it. This file is only the frame around it:
// a permanent small 'Primer' marker, 'Vrati primer' (back to the starting state), 'Izađi iz primera' and a calm banner once the sample has been open for 24 hours.
import { demoMode, setDemo, local } from './store.js';
import { t } from './i18n.js';
import { confirmSheet, esc } from './ui.js';
import { seedAll } from './demo.js';

const SINCE = 'primer-since', LATER = 'primer-later', DAY = 864e5;
const go = () => { location.hash = '#/pregled'; location.reload(); };
/** Back to the starting state: three fictional trips plus the Zlatibor weekend, today's dates. Real data (its own database) is never touched. */
export async function resetPrimer() {
  if (!(await confirmSheet({ title: t('ex.resetT'), text: t('ex.resetText'), ok: t('ex.resetOk') }))) return;
  await setDemo(true, seedAll); local.set(SINCE, Date.now()); local.set(LATER, 0); go();
}
/** Leave the sample for real work: an empty trip, the real data space. The sample can be brought back in Podešavanja → Napredno. */
export async function leavePrimer() {
  if (!(await confirmSheet({ title: t('ex.leaveT'), text: t('ex.leaveText'), ok: t('ex.leaveOk') }))) return;
  await setDemo(false, seedAll); go();
}
function banner() {
  if (document.querySelector('.primer-bar') || !demoMode()) return;
  const since = local.get(SINCE, 0), later = local.get(LATER, 0);
  if (!since) { local.set(SINCE, Date.now()); return; }
  if (Date.now() - since < DAY || Date.now() < later) return;
  const el = document.createElement('div');
  el.className = 'install-bar primer-bar'; el.setAttribute('role', 'status');
  el.innerHTML = `<span><b>${esc(t('ex.bannerT'))}</b><small>${esc(t('ex.bannerS'))}</small></span><button type="button" class="btn small primary" data-leave>${esc(t('ex.leave'))}</button><button type="button" class="btn small ghost" data-later>${esc(t('ex.later'))}</button>`;
  el.querySelector('[data-leave]').onclick = () => { el.remove(); leavePrimer(); };
  el.querySelector('[data-later]').onclick = () => { el.remove(); local.set(LATER, Date.now() + DAY); };
  document.body.append(el);
}
/** Call once after the app has started. */
export function startPrimer() {
  if (!demoMode()) { local.del(SINCE); local.del(LATER); return; } // the 24 h count starts again whenever the sample is switched on
  if (!document.querySelector('.primer-pill')) { const p = document.createElement('span'); p.className = 'primer-pill'; p.textContent = t('ex.pill'); p.title = t('ex.pillHint'); document.body.append(p); }
  banner(); document.addEventListener('visibilitychange', () => { if (!document.hidden) banner(); }); // back to the app after a day: the banner appears (no timer needed)
}
