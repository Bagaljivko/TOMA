// "Pogledaj kao vodič / roditelj / vozač" — the page a receiver would see, drawn locally from the planner's own data: no Drive upload, no link made.
// The package is handed to v.html through this device's storage (key `preview`); the viewer shows it with a thin top bar and never keeps it as a real sheet.
import { local } from './store.js';
import { encodePkg } from './share.js';

export const PREVIEW_KEY = 'preview';
/** Open the preview in a new tab. `demo`: the data is the sample (the bar says "Primer"). → true when a tab was opened. */
export async function openPreview(pkg, { demo = false, open = (u) => window.open(u, '_blank') } = {}) {
  try { local.set(PREVIEW_KEY, { p: await encodePkg(pkg), demo: !!demo, at: Date.now() }); } catch { return false; }
  const url = new URL('v.html', location.href).href.replace(/[?#].*$/, '') + '#pv=1';
  return !!(open(url) ?? true);
}
export const isPreviewHash = (h) => /[#&]pv=1\b/.test(h || '');
