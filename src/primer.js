// 'Isprobaj TOMA' (user decision 2026-12-01, "the honest version"): the sample agency is real data of a fictional agency — every feature works on it. This file is only the frame around it:
// a permanent small 'Primer' marker, 'Vrati primer' (back to the starting state), 'Izađi iz primera' and a calm banner once the sample has been open for 24 hours.
import { demoMode, setDemo, local } from './store.js';
import { t } from './i18n.js';
import { confirmSheet, esc, toast } from './ui.js';
import { seedAll } from './demo.js';
import { startTour } from './tour.js';
import { looksReal } from './realnum.js';
import { clearSampleFolder } from './syncwire.js';

const SINCE = 'primer-since', LATER = 'primer-later', DAY = 864e5;
const go = () => { location.hash = '#/pregled'; location.reload(); };
/** Back to the starting state: three fictional trips plus the Zlatibor weekend, today's dates. Real data (its own database) is never touched. */
export async function resetPrimer() {
  if (!(await confirmSheet({ title: t('ex.resetT'), text: t('ex.resetText'), ok: t('ex.resetOk') }))) return;
  await clearSampleFolder(); // on a connected device the sample's Drive folder is trashed first (never the real folder); offline it just carries on
  await setDemo(true, seedAll); local.set(SINCE, Date.now()); local.set(LATER, 0); go();
}
/** 'Isprobaj TOMA' (About, Pregled, Ctrl+K): in the sample → the walkthrough; in real work → switch to the sample first (real data lives in its own database and is never touched), then the walkthrough starts. */
export async function tryPrimer(goTo = (h) => { location.hash = h; }) {
  if (demoMode()) { goTo('#/pregled'); startTour(goTo, 'primer'); return; }
  await setDemo(true, seedAll); local.set(SINCE, Date.now()); local.set(LATER, 0); local.set('primer-tour', 1);
  location.hash = '#/pregled'; location.reload();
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
/** A real phone number or JMBG typed into the sample is a mistake worth a quiet word: the sample is not where real people's data belongs (it can be shown on a projector). One hint per visit. */
let warned = false;
function onTyped(e) {
  if (warned || !demoMode()) return;
  const el = e.target; if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.type === 'password' || el.hasAttribute('data-own')) return;
  if (!looksReal(el.value)) return;
  warned = true;
  toast(t('ex.realNo'), { action: t('ex.back'), onAction: leavePrimer, ms: 8000 });
}
/** Call once after the app has started. */
export function startPrimer() {
  if (!demoMode()) { local.del(SINCE); local.del(LATER); return; } // the 24 h count starts again whenever the sample is switched on
  if (!document.querySelector('.primer-pill')) { const p = document.createElement('span'); p.className = 'primer-pill'; p.textContent = t('ex.pill'); p.title = t('ex.pillHint'); document.body.append(p); }
  if (local.get('primer-tour', 0)) { local.del('primer-tour'); setTimeout(() => startTour((h) => { location.hash = h; }, 'primer'), 700); } // right after 'Isprobaj TOMA' switched the sample on
  document.addEventListener('change', onTyped, true); // a value the person typed and left
  banner(); document.addEventListener('visibilitychange', () => { if (!document.hidden) banner(); }); // back to the app after a day: the banner appears (no timer needed)
}
