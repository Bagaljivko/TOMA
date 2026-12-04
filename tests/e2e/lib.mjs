// Browser-test harness (shared by tests/e2e/specs/*): the server under test, one browser, t() and expect(), screen sizes.
// Split out of run.mjs (TESTING.md gap T2). The tests themselves live in specs/, one file per area.
// Browser tests (Playwright, Chromium):  node tests/e2e/run.mjs [--built]
//   --built  tests the copy exactly as deployed (same steps as .github/workflows/deploy.yml: ?v= URLs + minify)
import { createRequire } from 'node:module';
import { mkdtempSync, cpSync, writeFileSync } from 'node:fs';
export { mkdtempSync, cpSync, writeFileSync };
import { tmpdir } from 'node:os';
export { tmpdir };
import { join, dirname } from 'node:path';
export { join, dirname };
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
export { execSync };
import { serve } from './serve.mjs';
export { serve };
import { buildCopy } from './build.mjs';
import { createFakeDrive, installDrive, deviceInit } from './fakedrive.mjs';
export { createFakeDrive, installDrive, deviceInit };
import { installGoogle } from './fakegoogle.mjs';
export { installGoogle };

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const require = createRequire(join(ROOT, 'package.json'));
export const { chromium, devices } = require('playwright');
export const built = process.argv.includes('--built');
export const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

export { buildCopy };

export const APP_DIR = built ? (process.env.TOMA_E2E_BUILT_DIR || buildCopy()) : ROOT; // the build under test (the 'new version' in the update tests)
export const srv = await serve(APP_DIR);
export const browser = await chromium.launch();
export const results = [];
export let realSheetHits = 0;
export const LIST = process.argv.includes('--list');
export const SPEC = process.argv.find((a) => a.startsWith('--spec='))?.slice(7);
// Parallel runs (tests/e2e/parallel.mjs): E2E_PHASE=parallel skips tests tagged { serial: true } (timing: frame rate, update timing); E2E_PHASE=serial runs ONLY those; unset = all, in order (the default and the release gate).
export const PHASE = process.env.E2E_PHASE || 'all';
let specName = '';
export const setSpec = (n) => { specName = n; };
export async function t(name, opts, fn) {
  if (only && !name.includes(only)) return;
  const serial = opts.serial === true; opts = { ...opts }; delete opts.serial; // a timing-sensitive test: runs alone, after the parallel batch (a copy: a shared options object keeps its tag for the next test)
  if ((PHASE === 'parallel' && serial) || (PHASE === 'serial' && !serial)) return;
  if (LIST) { results.push(['list', `${specName}: ${serial ? '[serial] ' : ''}${name}`, 0]); return; }
  const ctx = await browser.newContext({ ...opts, serviceWorkers: opts.sw ? 'allow' : 'block' });
  await ctx.route('https://script.google.com/**', (r) => { realSheetHits++; r.abort(); }); // tests never write to the real feedback Sheet
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })); // address search: never the real service in tests
  delete opts.sw;
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); // base map: no network in tests
  const page = await ctx.newPage();
  // A closed sheet gives its history entry back ~80 ms later (ui.js); an address change made before that step lands is undone by it — the same race
  // flaked four different specs under load. Every goto first waits (≤ 3 s) while no sheet is open but the current entry is still a closed sheet's.
  const goto = page.goto.bind(page);
  page.goto = async (url, o) => { await page.waitForFunction(() => document.querySelector('.sheet-back:not(.out)') || !history.state?.tomaSheet, null, { timeout: 3000 }).catch(() => {}); return goto(url, o); };
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const t0 = Date.now();
  try {
    await fn(page, ctx);
    if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
    results.push(['ok', name, Date.now() - t0, '', specName]);
  } catch (e) { const at = await Promise.race([page.evaluate(() => location.hash).catch(() => '?'), new Promise((r) => setTimeout(() => r('? (the page does not answer)'), 3000))]); const waitingFor = (e.message.match(/waiting for (locator\([^\n]*\)|[^\n]*)/) || [])[1]; const line = ((e.stack || '').match(/specs\/([\w.-]+:\d+)/) || [])[1]; results.push(['FAIL', name, Date.now() - t0, `${e.message.split('\n')[0]}${waitingFor ? ` — waiting for ${waitingFor.slice(0, 160)}` : ''} [at ${at}${line ? ` · ${line}` : ''}]`, specName]); }
  await ctx.close();
}
export const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
export const DESK = { viewport: { width: 1440, height: 900 } };
export const PHONE = { ...devices['iPhone 13'] };
export const hash = (page, re) => page.waitForFunction((src) => new RegExp(src).test(location.hash), re.source, { timeout: 8000 });
export const errCount = (page) => page.locator('[data-act=onlyIssues] b').innerText().then(Number);
// Scroll speed (P7 and the long-screens test): scrolls the element marked data-fps-el from top to bottom in a fixed time, once to warm up
// (first-time layout / content-visibility work is not what a person feels), then `windows` measured passes. The result is the MEDIAN, so one
// hiccup of the machine does not fail a run, while code that is really slower fails every pass (a planted 20 ms scroll handler still fails).
// Frames are counted over the real elapsed time, not the nominal one. The 55 fps / 2 slow frames thresholds stay with the callers.
const scrollFpsOnce = (page, { windows = 3, dur = 1200 } = {}) => page.evaluate(async ({ windows, dur }) => {
  const el = document.querySelector('[data-fps-el]');
  if (!el) return null;
  const max = el.scrollHeight - el.clientHeight;
  const pass = () => new Promise((done) => {
    let frames = 0, slow = 0, last = performance.now(); const t0 = last;
    const step = (now) => { frames++; if (frames > 1 && now - last > 34) slow++; last = now; const k = Math.min(1, (now - t0) / dur); el.scrollTop = max * k; if (k < 1) requestAnimationFrame(step); else done({ fps: (frames - 1) / ((now - t0) / 1000), slow }); };
    requestAnimationFrame(step);
  });
  const settle = () => new Promise((r) => setTimeout(r, 150));
  el.scrollTop = 0; await settle(); await pass(); // warm-up
  const runs = [];
  for (let i = 0; i < windows; i++) { el.scrollTop = 0; await settle(); runs.push(await pass()); }
  const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  return { fps: Math.round(med(runs.map((r) => r.fps))), slow: med(runs.map((r) => r.slow)), all: runs.map((r) => Math.round(r.fps)), scrolled: Math.round(el.scrollTop) };
}, { windows, dur });
/** Frame rate while scrolling: up to five batches (it stops at the first good one), the best one counts — a machine busy with something else slows a
 *  batch or two for no reason of the app's (Podaci → putnici, ~58 fps at 6×, fell to 53 in one release verify), a real regression is slow in every batch
 *  (the planted 20 ms scroll handler stays at ~45 fps in all five). */
export const scrollFps = async (page, o) => {
  let best = null;
  for (let i = 0; i < 5; i++) { const r = await scrollFpsOnce(page, o); if (!r) return r; if (!best || r.fps > best.fps) best = r; if (r.fps >= 55 && r.slow <= 2) break; }
  return best;
};
// Wait until the screen has settled before MEASURING sizes: fonts loaded, then the page and every open sheet keep the same box for 4 frames in a row
// (a sheet slides in and text reflows when the font arrives — a size read in the middle of that is not the size a person sees). Gives up after 3 s.
export const settle = (page) => page.evaluate(async () => {
  await document.fonts.ready;
  const sig = () => document.documentElement.scrollHeight + '|' + [...document.querySelectorAll('.sheet, .psheet, .pay-price')].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); }).join(';');
  let same = 0, prev = '', t0 = performance.now();
  while (same < 4 && performance.now() - t0 < 3000) { await new Promise((r) => requestAnimationFrame(r)); const s = sig(); same = s === prev ? same + 1 : 0; prev = s; }
});

/** The three manual entries (call note, meeting summary, call summary) live in the Reci Tomi header menu ("Upiši ručno"). kind: 'call' | 'meeting' | 'callsum'. */
export const manual = async (page, kind) => {
  if (!/reci-tomi/.test(await page.evaluate(() => location.hash))) { await page.evaluate(() => { location.hash = '#/reci-tomi'; }); }
  const more = page.locator('.v-reci-tomi [data-rt=more]:visible'); await more.waitFor(); await more.click();
  await page.locator('.menu-row, .ctx-row').nth({ call: 0, meeting: 1, callsum: 2 }[kind]).click();
};
/** Wait until every sheet is gone AND has given its history entry back (ui.js: a closed sheet pops its own entry ~80 ms later with history.go(-n), and
 *  that step is asynchronous — an address change made before it lands is undone by it). Wait for this before changing the address after closing a sheet. */
export const sheetsSettled = (page, timeout = 10000) => page.waitForFunction(() => !document.querySelector('.sheet-back') && !history.state?.tomaSheet, null, { timeout });
/** Do something that makes the APP reload itself (the sample switch, "Vrati primer", leaving the walkthrough), then wait for the NEW page to be ready.
 *  waitForLoadState('load') right after the action is not enough: the old page is still 'load'ed until the app's own reload starts (flaky under load). */
export async function reloadBy(page, action, timeout = 30000) {
  const loaded = page.waitForEvent('load', { timeout });
  await action(); await loaded;
  await page.waitForFunction(() => window.__toma?.store, null, { timeout });
}

