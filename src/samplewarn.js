// Sample-plan safety (agents' decision, 2026-12-01; the owner can override): with the PRIMER badge gone, the FIRST time the planner adds or edits a traveler
// — or records a call — while the sample plan is on, one calm sheet says so and offers a real trip. Remembered on this device with `local`; never again.
import { demoMode, setDemo, local, events as storeEvents } from './store.js';
import { t } from './i18n.js';
import { sheet } from './ui.js';
import { seedData } from './demo.js';

const KEY = 'sample-warned';
let armedAt = Infinity, open = false;
const due = () => demoMode() && !local.get(KEY, false) && Date.now() >= armedAt && !open;
/** Shows the sheet; resolves true when the planner chose to carry on in the sample. */
export function sampleSheet() {
  open = true; local.set(KEY, true);
  return new Promise((resolve) => {
    const s = sheet({ title: t('sw.title'), size: 'sm', className: 'sample-sheet', body: `<p>${t('sw.text')}</p>`,
      actions: [{ label: t('sw.stay'), onClick: () => { resolve(true); } }, { label: t('sw.new'), kind: 'primary', onClick: async () => { await setDemo(false, seedData); location.hash = '#/pregled'; location.reload(); resolve(false); } }],
      onClose: () => { open = false; resolve(true); } });
    return s;
  });
}
/** Call once after the app has started. Changes made while the app is starting (the sample itself being made) never count. */
export function armSampleGuard() {
  if (navigator.webdriver && !localStorage.getItem('toma-sampletest')) return; // automated browsers run on the sample plan all day (the guard has its own test)
  armedAt = Date.now() + 3000;
  storeEvents.addEventListener('change', (e) => { const d = e.detail || {}; if (!d.remote && d.types?.includes('passenger') && due()) sampleSheet(); });
  document.addEventListener('click', (e) => { // recording a call
    const b = e.target.closest?.('[data-rec]'); if (!b || !due() || b.dataset.sampleOk) return;
    e.preventDefault(); e.stopImmediatePropagation();
    sampleSheet().then((stay) => { if (stay) { b.dataset.sampleOk = '1'; b.click(); delete b.dataset.sampleOk; } });
  }, true);
}
