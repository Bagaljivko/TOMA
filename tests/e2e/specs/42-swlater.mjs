// Service worker, staged precache (speed release): the INSTALL downloads only the core; the sample photos and the map library (LATER in sw.js) are filled at idle, one file at a time,
// and the next release COPIES the unchanged ones from the previous cache instead of downloading them again. A copy of the app is served so its worker can be 'released' again.
/* eslint-disable no-unused-vars */
import { t, expect, browser, APP_DIR, DESK, serve, mkdtempSync, cpSync, writeFileSync, tmpdir, join } from '../lib.mjs';
import { readFileSync } from 'node:fs';

// After SKIP_WAITING the app reloads itself into the new worker (controllerchange); an explicit page.reload() at the same moment can be aborted (ERR_ABORTED) — so reload, ignore that, and wait until the page is back.
const reloaded = async (page) => { await page.reload().catch(() => {}); const t0 = Date.now(); for (;;) { try { if (await page.evaluate(() => !!window.__toma)) return; } catch { /* the page is navigating */ } if (Date.now() - t0 > 60000) throw new Error('the page did not come back after the release'); await page.waitForTimeout(300); } };

await t('service worker: the install fetches only the core, the photos and the map library follow at idle, and a new release copies them from the old cache without downloading', { ...DESK, serial: true }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'toma-swl-')); cpSync(APP_DIR, dir, { recursive: true });
  const app = await serve(dir), hits = []; app.on('request', (req) => hits.push(req.url));
  const swText = () => readFileSync(join(dir, 'sw.js'), 'utf8');
  const later = Object.keys(JSON.parse('{' + /const LATER = \{([\s\S]*?)\};/.exec(swText())[1].replace(/,\s*$/, '') + '}'));
  expect(later.length >= 20 && later.some((f) => /vendor\/maplibre\/maplibre-gl\.js$/.test(f)) && later.some((f) => /img\/places\/[^/]+-600\.webp$/.test(f)) && !later.some((f) => /^src\//.test(f)), 'the idle list holds photos and the map library, no code: ' + later.length);
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'allow' });
  // waitForFunction does not wait for an async function (the Promise counts as true): poll inside the page instead
  const until = (page, fn, arg, ms = 120000) => page.evaluate(async ({ src, arg, ms }) => { const f = (0, eval)(`(${src})`), t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f(arg)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; }, { src: fn.toString(), arg, ms });
  const hitsOf = (re, from = 0) => hits.slice(from).filter((u) => re.test(u)).length;
  try {
    await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); await ctx.route('https://script.google.com/**', (r) => r.abort());
    const page = await ctx.newPage();
    await page.goto(app.base + '#/pregled'); await page.waitForFunction(() => window.__toma && navigator.serviceWorker.controller, null, { timeout: 60000 });
    const cacheState = () => page.evaluate(async () => { const names = (await caches.keys()).filter((k) => /^toma-v\d+$/.test(k)); const out = {}; for (const n of names) { const keys = (await (await caches.open(n)).keys()).map((r) => r.url); out[n] = { later: keys.filter((u) => /\?h=[0-9a-f]{8}$/.test(u)).length, all: keys.length }; } return out; });
    // 1) right after the start the map library has not been downloaded for the precache (the install took the core only)
    expect(hitsOf(/vendor\/maplibre\/maplibre-gl\.js/) === 0, 'install did not fetch the map library: ' + hitsOf(/maplibre-gl\.js/));
    // 2) at idle the whole LATER list arrives in the cache, each file once
    expect(await until(page, async (n) => { const names = (await caches.keys()).filter((k) => /^toma-v\d+$/.test(k)); for (const k of names) { const keys = (await (await caches.open(k)).keys()).filter((r) => /\?h=[0-9a-f]{8}$/.test(r.url)); if (keys.length >= n) return true; } return false; }, later.length), 'the idle fill finished (every file of LATER is in the cache)');
    expect(hitsOf(/vendor\/maplibre\/maplibre-gl\.js/) === 1, 'the map library was fetched exactly once, at idle: ' + hitsOf(/maplibre-gl\.js/));
    const before = await cacheState(), oldName = Object.keys(before)[0];
    // 3) a new release: only the version number of the worker changes (the files in LATER are byte for byte the same)
    const mark = hits.length;
    writeFileSync(join(dir, 'sw.js'), swText().replace(/const CACHE = "toma-v(\d+)"/, (m, n) => `const CACHE = "toma-v${+n + 1}"`));
    const newName = oldName.replace(/\d+$/, (n) => String(+n + 1));
    await page.evaluate(async () => { const reg = await navigator.serviceWorker.getRegistration(); await reg.update(); });
    expect(await until(page, async () => !!(await navigator.serviceWorker.getRegistration()).waiting, null, 60000), 'the new worker is installed and waiting');
    await page.evaluate(async () => { (await navigator.serviceWorker.getRegistration()).waiting.postMessage('SKIP_WAITING'); });
    expect(await until(page, (nn) => caches.has(nn), newName, 30000), 'the new cache exists');
    await reloaded(page);
    expect(await until(page, async ([nn, n]) => { if (!(await caches.has(nn))) return false; const keys = (await (await caches.open(nn)).keys()).filter((r) => /\?h=[0-9a-f]{8}$/.test(r.url)); return keys.length >= n; }, [newName, later.length]), 'the new cache is complete');
    expect(hitsOf(/vendor\/maplibre\/|img\/places\/[^/]+\.(jpe?g|webp)(\?|$)/, mark) === 0, 'the new release downloaded none of the photos or the map library — it copied them: ' + hits.slice(mark).filter((u) => /maplibre|img\/places/.test(u)).join(', '));
    expect(await until(page, async (on) => !(await caches.has(on)), oldName, 30000), 'the old cache is deleted afterwards');
  } finally { await ctx.close(); app.close(); }
});

await t('service worker: a file that does not have the bytes the release promised (bad hash, 404) is never stored, the rest is still copied, and the OLD cache is kept until everything is in', { ...DESK, serial: true }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'toma-swl2-')); cpSync(APP_DIR, dir, { recursive: true });
  const app = await serve(dir);
  const swText = () => readFileSync(join(dir, 'sw.js'), 'utf8');
  const later = Object.keys(JSON.parse('{' + /const LATER = \{([\s\S]*?)\};/.exec(swText())[1].replace(/,\s*$/, '') + '}'));
  const until = (page, fn, arg, ms = 120000) => page.evaluate(async ({ src, arg, ms }) => { const f = (0, eval)(`(${src})`), t0 = Date.now(); while (Date.now() - t0 < ms) { if (await f(arg)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; }, { src: fn.toString(), arg, ms });
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'allow' });
  try {
    await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); await ctx.route('https://script.google.com/**', (r) => r.abort());
    const page = await ctx.newPage();
    await page.goto(app.base + '#/pregled'); await page.waitForFunction(() => window.__toma && navigator.serviceWorker.controller, null, { timeout: 60000 });
    const count = (name) => page.evaluate(async (n) => { if (!(await caches.has(n))) return -1; return (await (await caches.open(n)).keys()).filter((r) => /\?h=[0-9a-f]{8}$/.test(r.url)).length; }, name);
    expect(await until(page, async (n) => { for (const k of (await caches.keys()).filter((x) => /^toma-v\d+$/.test(x))) if ((await (await caches.open(k)).keys()).filter((r) => /\?h=[0-9a-f]{8}$/.test(r.url)).length >= n) return true; return false; }, later.length), 'the first fill finished');
    const oldName = (await page.evaluate(() => caches.keys())).find((k) => /^toma-v\d+$/.test(k)), newName = oldName.replace(/\d+$/, (n) => String(+n + 1));
    // a release whose list promises another hash for one photo than the file really has (a stale copy on the server): the new worker must not store it, nor delete the old cache
    const bad = later.find((f) => /kalemegdan-600\.webp$/.test(f));
    writeFileSync(join(dir, 'sw.js'), swText().replace(/const CACHE = "toma-v(\d+)"/, (m, n) => `const CACHE = "toma-v${+n + 1}"`).replace(new RegExp(`("${bad.replace(/[./]/g, '\\$&')}": ")[0-9a-f]{8}`), '$1deadbeef'));
    await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration()).update(); });
    expect(await until(page, async () => !!(await navigator.serviceWorker.getRegistration()).waiting, null, 60000), 'the new worker is waiting');
    await page.evaluate(async () => { (await navigator.serviceWorker.getRegistration()).waiting.postMessage('SKIP_WAITING'); });
    expect(await until(page, (nn) => caches.has(nn), newName, 30000), 'the new cache exists');
    await reloaded(page);
    expect(await until(page, async ([nn, n]) => { const keys = (await (await caches.open(nn)).keys()).filter((r) => /\?h=[0-9a-f]{8}$/.test(r.url)); return keys.length >= n; }, [newName, later.length - 1], 120000), 'all the other files were copied: ' + await count(newName));
    await page.waitForTimeout(6000); // time enough for a wrong clean-up to happen
    expect(await count(newName) === later.length - 1, 'the file with the wrong bytes was NOT stored: ' + await count(newName));
    expect(await page.evaluate((on) => caches.has(on), oldName), 'the old cache is still there while one file is missing');
  } finally { await ctx.close(); app.close(); }
});
