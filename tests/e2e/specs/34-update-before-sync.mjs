// N9k — update BEFORE sync: when a newer version exists at start, the page switches to it and reloads before the sync starts, so an outdated page never
// writes to the shared Drive folder. A copy of the app is served; its service worker is changed after the first load (= a new release).
import { t, expect, browser, devices, APP_DIR, DESK, createFakeDrive, installDrive, deviceInit, serve, mkdtempSync, cpSync, writeFileSync, tmpdir, join } from '../lib.mjs';
import { readFileSync } from 'node:fs';

await t('update before sync: a page that finds a newer version at start reloads into it BEFORE the sync starts (no sync from the outdated page); with no newer version the sync starts at once', { ...DESK, serial: true }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'toma-ubs-')); cpSync(APP_DIR, dir, { recursive: true });
  const app = await serve(dir), d = createFakeDrive();
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'allow' });
  try {
    await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); await ctx.route('https://script.google.com/**', (r) => r.abort());
    await installDrive(ctx, d, 'ubs'); await ctx.addInitScript(deviceInit('ubs')); await ctx.addInitScript(() => localStorage.setItem('toma-gate-cap', '60000'));
    const page = await ctx.newPage();
    await page.goto(app.base + '#/pregled'); await page.waitForFunction(() => window.__toma && navigator.serviceWorker.controller, null, { timeout: 60000 });
    await page.reload(); await page.waitForFunction(() => window.__toma, null, { timeout: 60000 });
    await page.waitForFunction(() => JSON.parse(sessionStorage.getItem('toma-sync-docs') || '[]').length >= 1, null, { timeout: 12000 });
    const before = await page.evaluate(() => JSON.parse(sessionStorage.getItem('toma-sync-docs')));
    expect(before.length >= 1 && new Set(before).size === before.length, 'no newer version: the sync started: ' + JSON.stringify(before));
    // a new release: the service worker file changes (bytes differ → the browser sees a newer worker)
    const vOld = await page.evaluate(async () => Math.max(...(await caches.keys()).filter((k) => /^toma-v\d+$/.test(k)).map((k) => +k.slice(6))));
    const sw = readFileSync(join(dir, 'sw.js'), 'utf8'); writeFileSync(join(dir, 'sw.js'), sw.replace(/const CACHE = "toma-v(\d+)"/, (m, n) => `const CACHE = "toma-v${+n + 1}"`) + '\n// next release\n');
    await page.waitForTimeout(2500); // the first syncs settle
    const n0 = before.length, docs0 = new Set(before), w0 = d.writes.length;
    await page.evaluate(() => sessionStorage.removeItem('toma-upd-at'));
    await page.reload();
    // the document that found the update must reload into the new version without ever starting a sync
    // normally the start-up gate switches; on a heavily loaded machine the browser's own update check can win the race and the worker swaps itself first — then the page still ends up on the new version and wrote nothing
    let viaGate = false; const t0 = Date.now();
    while (Date.now() - t0 < 60000) {
      viaGate = await page.evaluate(() => JSON.parse(sessionStorage.getItem('toma-gate-log') || '[]').some(([, r]) => r === true)).catch(() => false);
      if (viaGate || (await page.evaluate(async (v) => (await caches.keys()).includes('toma-v' + (v + 1)), vOld).catch(() => false))) break;
      await page.waitForTimeout(250);
    }
    expect(d.writes.length === w0, 'the page that found the update wrote NOTHING to Drive: ' + w0 + ' → ' + d.writes.length);
    await page.waitForFunction((n) => JSON.parse(sessionStorage.getItem('toma-sync-docs') || '[]').length > n && !!window.__toma, n0, { timeout: 60000 }); // … and the new page started the sync
    const after = await page.evaluate(() => JSON.parse(sessionStorage.getItem('toma-sync-docs')));
    const cache = await page.evaluate(async () => (await caches.keys()).filter((k) => /^toma-v\d+$/.test(k)).map((k) => +k.slice(6)));
    expect(cache.includes(vOld + 1), 'the new version is installed (cache v' + (vOld + 1) + '): ' + JSON.stringify(cache));
    if (viaGate) {
      expect(after.length === n0 + 1, 'exactly ONE more sync start — the new page; the page that found the update never synced: ' + JSON.stringify([before, after]));
      const log = await page.evaluate(() => JSON.parse(sessionStorage.getItem('toma-gate-log') || '[]')); expect(log.filter(([, r]) => r === true).length === 1 && !after.includes(log.find(([, r]) => r === true)[0]), 'the page that decided to switch is not among the pages that synced: ' + JSON.stringify(log));
    }
    if (viaGate) { const again = await page.evaluate(() => sessionStorage.getItem('toma-upd-at')); expect(!!again && Date.now() - Number(again) < 60000, 'the switch was recorded (one automatic switch a minute at most)'); }
  } finally { await ctx.close(); app.close(); }
});

await t('update before sync: a second tab that switches to the newer version makes the first (old) tab reload too — an outdated tab never keeps syncing with old code', { ...DESK, serial: true }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'toma-ubs2-')); cpSync(APP_DIR, dir, { recursive: true });
  const app = await serve(dir), d = createFakeDrive();
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'allow' });
  try {
    await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); await ctx.route('https://script.google.com/**', (r) => r.abort());
    await installDrive(ctx, d, 'ubs2'); await ctx.addInitScript(deviceInit('ubs2')); await ctx.addInitScript(() => localStorage.setItem('toma-gate-cap', '60000'));
    const A = await ctx.newPage(); await A.goto(app.base + '#/pregled'); await A.waitForFunction(() => window.__toma && navigator.serviceWorker.controller, null, { timeout: 60000 });
    await A.reload(); await A.waitForFunction(() => window.__toma, null, { timeout: 60000 });
    await A.evaluate(() => { window.__oldTab = 1; });
    const sw = readFileSync(join(dir, 'sw.js'), 'utf8'); writeFileSync(join(dir, 'sw.js'), sw.replace(/const CACHE = "toma-v(\d+)"/, (m, n) => `const CACHE = "toma-v${+n + 1}"`) + '\n// next release\n');
    const B = await ctx.newPage(); await B.goto(app.base + '#/pregled'); // opening a second tab: its gate switches to the new version
    await B.waitForFunction(() => JSON.parse(sessionStorage.getItem('toma-gate-log') || '[]').some(([, r]) => r === true), null, { timeout: 60000 });
    try { await A.waitForFunction(() => !window.__oldTab && !!window.__toma, null, { timeout: 60000 }); } // the old tab reloaded into the new version
    catch (e) { const st = await A.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return JSON.stringify({ active: r?.active?.state, waiting: r?.waiting?.state, installing: r?.installing?.state, ctl: navigator.serviceWorker.controller?.state, hidden: document.hidden, sheets: document.querySelectorAll('.sheet-back').length, bar: !document.getElementById('updateBar')?.hidden }); }).catch((x) => 'no state: ' + x.message); throw new Error(e.message.split('\n')[0] + ' — state of the old tab: ' + st); }
    expect(true, 'the first tab reloaded');
  } finally { await ctx.close(); app.close(); }
});

await t('update before sync: a tab that was FIRST loaded without a worker (the first claim is not an update) still reloads when another tab later switches to a newer version', { ...DESK, serial: true }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'toma-ubs3-')); cpSync(APP_DIR, dir, { recursive: true });
  const app = await serve(dir), d = createFakeDrive();
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'allow' });
  try {
    await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); await ctx.route('https://script.google.com/**', (r) => r.abort());
    await installDrive(ctx, d, 'ubs3'); await ctx.addInitScript(deviceInit('ubs3')); await ctx.addInitScript(() => localStorage.setItem('toma-gate-cap', '60000'));
    const A = await ctx.newPage(); await A.goto(app.base + '#/pregled'); await A.waitForFunction(() => window.__toma && navigator.serviceWorker.controller, null, { timeout: 60000 });
    await A.evaluate(() => { window.__oldTab = 1; });
    const sw = readFileSync(join(dir, 'sw.js'), 'utf8'); writeFileSync(join(dir, 'sw.js'), sw.replace(/const CACHE = "toma-v(\d+)"/, (m, n) => `const CACHE = "toma-v${+n + 1}"`) + '\n// next release\n');
    const B = await ctx.newPage(); await B.goto(app.base + '#/pregled'); // opening a second tab: its gate switches to the new version
    await B.waitForFunction(() => JSON.parse(sessionStorage.getItem('toma-gate-log') || '[]').some(([, r]) => r === true), null, { timeout: 60000 });
    try { await A.waitForFunction(() => !window.__oldTab && !!window.__toma, null, { timeout: 60000 }); } // the old tab reloaded into the new version
    catch (e) { const st = await A.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return JSON.stringify({ active: r?.active?.state, waiting: r?.waiting?.state, installing: r?.installing?.state, ctl: navigator.serviceWorker.controller?.state, hidden: document.hidden, sheets: document.querySelectorAll('.sheet-back').length, bar: !document.getElementById('updateBar')?.hidden }); }).catch((x) => 'no state: ' + x.message); throw new Error(e.message.split('\n')[0] + ' — state of the old tab: ' + st); }
    expect(true, 'the first tab reloaded');
  } finally { await ctx.close(); app.close(); }
});
