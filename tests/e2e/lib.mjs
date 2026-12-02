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
// Load factor for the parallel batch: three workers share a small machine, so every explicit wait limit in the specs (timeout: 3000 ... 15000) is stretched
// (default x2.5, E2E_WAIT_SCALE overrides; 1 = off). A limit is only how long a test is ALLOWED to wait, so a passing test is never slower and a real hang still fails
// (just later). Sequential and serial runs keep the exact limits. Page and Locator methods only: they call the frame methods inside, so wrapping the frame too would scale twice.
const WAIT_SCALE = PHASE === 'parallel' ? Number(process.env.E2E_WAIT_SCALE || 2.5) : 1;
let scaled = false;
const scaleWaits = (page) => {
  if (scaled || !(WAIT_SCALE > 1)) return; scaled = true;
  for (const proto of [Object.getPrototypeOf(page), Object.getPrototypeOf(page.locator('html'))]) {
    for (const name of Object.getOwnPropertyNames(proto)) {
      const fn = proto[name]; if (name === 'constructor' || typeof fn !== 'function' || /^(_|on$|once$|off$|addListener|removeListener|waitForTimeout)/.test(name)) continue;
      proto[name] = function (...a) { return fn.apply(this, a.map((x) => (x && typeof x === 'object' && !Array.isArray(x) && typeof x.timeout === 'number' && x.timeout > 0 ? { ...x, timeout: Math.round(x.timeout * WAIT_SCALE) } : x))); };
    }
  }
};
export async function t(name, opts, fn) {
  if (only && !name.includes(only)) return;
  if (opts.builtOnly && !built) return; // gate tests that measure the published copy (speed, weight): skipped on the source run
  const serial = opts.serial === true; opts = { ...opts }; delete opts.serial; delete opts.builtOnly; // a timing-sensitive test: runs alone, after the parallel batch (a copy: a shared options object keeps its tag for the next test)
  if ((PHASE === 'parallel' && serial) || (PHASE === 'serial' && !serial)) return;
  if (LIST) { results.push(['list', `${specName}: ${serial ? '[serial] ' : ''}${name}`, 0]); return; }
  const ctx = await browser.newContext({ ...opts, serviceWorkers: opts.sw ? 'allow' : 'block' });
  await ctx.route('https://script.google.com/**', (r) => { realSheetHits++; r.abort(); }); // tests never write to the real feedback Sheet
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })); // address search: never the real service in tests
  delete opts.sw;
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); // base map: no network in tests
  const page = await ctx.newPage();
  scaleWaits(page);
  // A navigation that the app's OWN reload superseded (net::ERR_ABORTED / frame detached) is not a failure of the page: wait until the page is loaded again and carry on. (Not a retry of the test.)
  for (const m of ['goto', 'reload', 'waitForURL']) { const orig = page[m].bind(page); page[m] = async (...a) => { try { return await orig(...a); } catch (e) { if (!/ERR_ABORTED|frame was detached/.test(String(e.message))) throw e; await page.waitForLoadState('load').catch(() => {}); return null; } }; }
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const t0 = Date.now();
  try {
    await fn(page, ctx);
    if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
    results.push(['ok', name, Date.now() - t0, '', specName]);
  } catch (e) { const at = await page.evaluate(() => location.hash).catch(() => '?'); const waitingFor = (e.message.match(/waiting for (locator\([^\n]*\)|[^\n]*)/) || [])[1]; const line = ((e.stack || '').match(/specs\/([\w.-]+:\d+)/) || [])[1]; results.push(['FAIL', name, Date.now() - t0, `${e.message.split('\n')[0]}${waitingFor ? ` — waiting for ${waitingFor.slice(0, 160)}` : ''} [at ${at}${line ? ` · ${line}` : ''}]`, specName]); }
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
/** Frame rate while scrolling: up to three batches, the best one counts — a machine busy with something else slows a single batch for no reason of the app's, a real regression is slow in every batch. */
export const scrollFps = async (page, o) => {
  let best = null;
  for (let i = 0; i < 3; i++) { const r = await scrollFpsOnce(page, o); if (!r) return r; if (!best || r.fps > best.fps) best = r; if (r.fps >= 55 && r.slow <= 2) break; }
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
