// 'Isprobaj TOMA' (user decision 2026-12-01, "the honest version"): the sample agency is real data of a fictional agency — every feature works on it. This file is only the frame around it:
// a permanent small 'Primer' marker, 'Vrati primer' (back to the starting state), 'Izađi iz primera' and (the floating 24-hour banner is gone: the DEMO row at the top of Pregled is the way out).
import { demoMode, setDemo, local, sampleEdits, isSample, currentTrip } from './store.js';
import { t } from './i18n.js';
import { confirmSheet, esc, toast } from './ui.js';
import { seedAll } from './demo.js';
import { startTour } from './tour.js';
import { looksReal } from './realnum.js';

const SINCE = 'primer-since', LATER = 'primer-later', DAY = 864e5;
const go = () => { location.hash = '#/pregled'; location.reload(); };
/** Back to the starting state: three fictional trips plus the Zlatibor weekend, today's dates. Real data (its own database) is never touched. */
export async function resetPrimer() {
  if (!(await confirmSheet({ title: t('ex.resetT'), text: t('ex.resetText'), ok: t('ex.resetOk') }))) return;
  await setDemo(true, seedAll); // the sample records go and a fresh set comes in (real records are never touched; the sample is device-only, so nothing happens in Drive)
  local.set(SINCE, Date.now()); local.set(LATER, 0); go();
}
/** 'Isprobaj TOMA' (About, Pregled, Ctrl+K): in the sample → the walkthrough; in real work → switch to the sample first (real data lives in its own database and is never touched), then the walkthrough starts. */
export async function tryPrimer(goTo = (h) => { location.hash = h; }) {
  if (demoMode()) { goTo('#/pregled'); startTour(goTo, 'primer'); return; }
  await setDemo(true, seedAll); local.set(SINCE, Date.now()); local.set(LATER, 0); local.set('primer-tour', 1);
  location.hash = '#/pregled'; location.reload();
}
/** Leave the sample for real work: an empty trip, the real data space. The sample can be brought back in Podešavanja → Napredno. */
export async function leavePrimer({ ask = true } = {}) {
  const edits = sampleEdits(); // what was made INSIDE the sample goes with it
  if (ask && !(await confirmSheet({ title: t('ex.leaveT'), text: t('ex.leaveText') + (edits ? ' ' + t('sm.offEdits', { n: edits }) : ''), ok: t('ex.leaveOk') }))) return; // the ✕ in the DEMO row leaves at once: nothing is lost (the sample stays in its own database and comes back from Podešavanja → Napredno)
  await setDemo(false, seedAll); go();
}
/** A real phone number or JMBG typed into the sample is a mistake worth a quiet word: the sample is not where real people's data belongs (it can be shown on a projector). One hint per visit. */
let warned = false;
function onTyped(e) {
  if (warned || !isSample(currentTrip())) return; // only inside a SAMPLE trip: real trips are where real numbers belong
  const el = e.target; if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName) || el.type === 'password' || el.hasAttribute('data-own')) return;
  if (!looksReal(el.value)) return;
  warned = true;
  toast(t('ex.realNo'), { action: t('ex.back'), onAction: leavePrimer, ms: 8000 });
}
/** Call once after the app has started. */
export function startPrimer() {
  if (!demoMode()) { local.del(SINCE); local.del(LATER); return; } // the 24 h count starts again whenever the sample is switched on
  document.querySelectorAll('.primer-pill').forEach((p) => p.remove()); // the floating "Primer" marker is gone (user: "Take out primer"); the strips, file names and the sample note stay
  if (local.get('primer-tour', 0)) { local.del('primer-tour'); setTimeout(() => startTour((h) => { location.hash = h; }, 'primer'), 700); } // right after 'Isprobaj TOMA' switched the sample on
  document.addEventListener('change', onTyped, true); // a value the person typed and left
}
