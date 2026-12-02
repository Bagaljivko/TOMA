// Speed and weight gate — the shared parts (plan: user's standing rule 2026-12-02, "always run fast and smooth ... It can't be slow or buggy ever", "Best to be light weight").
// Budgets live in tests/e2e/perf-budgets.json (one place); every measured number is appended to tests/e2e/perf-ledger.json.
// Measurements: iPhone 13 (390x844), CPU throttled through CDP (Emulation.setCPUThrottlingRate), medians of 3 runs, NO retries. Run on the BUILT copy only (the release artifact).
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT, APP_DIR, browser, devices, srv } from './lib.mjs';

export const PHONE = { ...devices['iPhone 13'] };
export const BUDGETS = JSON.parse(readFileSync(join(ROOT, 'tests/e2e/perf-budgets.json'), 'utf8'));
const LEDGER = join(ROOT, 'tests/e2e/perf-ledger.json');
export const FAST3G = { offline: false, latency: 562.5, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 }; // the DevTools "Fast 3G" profile
export const median = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
export const RUNS = 3;

/** One page in a fresh context: phone profile, CPU slowed `rate`×, optionally Fast 3G, service worker blocked unless asked. */
export async function phonePage({ rate = 1, net = false, sw = 'block' } = {}) {
  const ctx = await browser.newContext({ ...PHONE, serviceWorkers: sw });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  if (rate !== 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  if (net) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', FAST3G); }
  return { ctx, page, cdp };
}
export const slow = (ctx, page, rate) => ctx.newCDPSession(page).then((c) => c.send('Emulation.setCPUThrottlingRate', { rate }));
/** Milliseconds from the navigation to the app being ready (main.js sets __tomaBoot.done). */
export const bootMs = (page) => page.waitForFunction(() => window.__tomaBoot?.done, null, { timeout: 120000 }).then(() => page.evaluate(() => performance.now()));
export const settle = (page) => page.evaluate(async () => { await document.fonts.ready; for (let i = 0; i < 6; i++) await new Promise((r) => requestAnimationFrame(r)); });
/** Starts watching (in the page) for `sel` to be visible AND painted twice; the promise gives performance.now() then. Start it BEFORE the tap. */
export const readyAfter = (page, sel) => page.evaluate((s) => new Promise((res) => {
  const ok = () => { const e = document.querySelector(s); if (e && e.getBoundingClientRect().height > 0) { requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now()))); return true; } return false; };
  if (ok()) return; const mo = new MutationObserver(() => { if (ok()) mo.disconnect(); }); mo.observe(document.documentElement, { childList: true, subtree: true });
}), sel);
/** Event Timing: the longest click / pointerup handling + next paint seen so far. Install once per page, before the taps. */
export const watchEvents = (page) => page.evaluate(() => { window.__ev = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__ev.push([e.name, Math.round(e.duration)]); }).observe({ type: 'event', durationThreshold: 16, buffered: true }); window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: true }); } catch { /* no longtask support */ } });
export const tapMs = (page) => page.evaluate(() => Math.max(0, ...window.__ev.filter((e) => /^(pointerup|click)$/.test(e[0])).map((e) => e[1])));

/** Compare a measured number with its budget: { name, value, max, ok }. Budgets marked record_only never fail. */
export function judge(name, value) {
  const b = BUDGETS.metrics[name]; if (!b) throw new Error(`no budget for ${name}`);
  return { name, value, max: b.max ?? null, ok: b.record_only || b.max == null || value <= b.max, record_only: !!b.record_only, target: b.target ?? null };
}
/** Append the numbers of this run to the ledger (kept: the last 100 runs). */
export function record(entry) {
  let l = { v: 1, runs: [] }; try { l = { ...l, ...JSON.parse(readFileSync(LEDGER, 'utf8')) }; } catch { /* first run */ }
  l.runs = [...l.runs, { at: new Date().toISOString(), version: (/const CACHE = "toma-v(\d+)"/.exec(readFileSync(join(APP_DIR, 'sw.js'), 'utf8')) || [])[1] || '', ...entry }].slice(-100);
  writeFileSync(LEDGER, JSON.stringify(l, null, 1) + '\n');
}

// ---- weight ----
const size = (f) => statSync(f).size, gz = (f) => gzipSync(readFileSync(f), { level: 6 }).length;
const walk = (d) => (existsSync(d) ? readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; }) : []);
/** What the first load fetches: index.html, its stylesheet, fonts preloaded, main script and every modulepreload (as the built copy lists them). raw and gzip bytes. */
export function firstLoad(dir = APP_DIR) {
  const html = readFileSync(join(dir, 'index.html'), 'utf8');
  const hrefs = [...html.matchAll(/\b(?:href|src)="([^"#?]+)(?:\?[^"]*)?"/g)].map((m) => m[1]).filter((h) => !/^(https?:|data:|mailto:|#)/.test(h));
  const files = [...new Set(['index.html', ...hrefs])].filter((f) => existsSync(join(dir, f)) && statSync(join(dir, f)).isFile());
  return { files: files.length, raw: files.reduce((s, f) => s + size(join(dir, f)), 0), gzip: files.reduce((s, f) => s + gz(join(dir, f)), 0) };
}
/** The service worker's install precache (SHELL = the core): how many files and how many bytes every release downloads again at install. */
export function precache(dir = APP_DIR) {
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8'), shell = /const SHELL = \[([\s\S]*?)\];/.exec(sw)?.[1] || '';
  const files = [...shell.matchAll(/"([^"]+)"/g)].map((m) => m[1]).map((f) => (f === './' ? 'index.html' : f)).filter((f) => existsSync(join(dir, f)));
  return { files: files.length, raw: files.reduce((s, f) => s + size(join(dir, f)), 0), gzip: files.reduce((s, f) => s + gz(join(dir, f)), 0) };
}
/** The idle part (LATER: sample photos, the map library): filled after the app has started, copied from the previous cache when unchanged. */
export function laterCache(dir = APP_DIR) {
  const sw = readFileSync(join(dir, 'sw.js'), 'utf8'), block = /const LATER = \{([\s\S]*?)\};/.exec(sw)?.[1] || '';
  const files = [...block.matchAll(/"([^"]+)":\s*"[0-9a-f]+"/g)].map((m) => m[1]).filter((f) => existsSync(join(dir, f)));
  return { files: files.length, raw: files.reduce((s, f) => s + size(join(dir, f)), 0) };
}
/** Raster / vector images shipped in the app (not the store screenshots): [{ file, bytes, w, h }] — w / h read from the PNG or JPEG header when possible. */
export function images(dir = APP_DIR) {
  const out = [];
  for (const sub of ['img', 'icons']) for (const f of walk(join(dir, sub)).filter((x) => /\.(png|jpe?g|webp|gif|bmp|tiff?|svg|ico)$/i.test(x))) {
    const buf = readFileSync(f); let w = 0, h = 0;
    if (/\.png$/i.test(f) && buf.length > 24) { w = buf.readUInt32BE(16); h = buf.readUInt32BE(20); }
    else if (/\.jpe?g$/i.test(f)) { for (let i = 2; i + 9 < buf.length;) { if (buf[i] !== 0xff) { i++; continue; } const m = buf[i + 1]; if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) { h = buf.readUInt16BE(i + 5); w = buf.readUInt16BE(i + 7); break; } i += 2 + buf.readUInt16BE(i + 2); } }
    out.push({ file: f.slice(dir.length + 1), bytes: buf.length, w, h });
  }
  return out;
}
/** Everything under vendor/: a library nobody wrote down here is a new dependency without a size note. */
export const vendorFiles = (dir = APP_DIR) => walk(join(dir, 'vendor')).map((f) => ({ file: f.slice(dir.length + 1), bytes: size(f) }));
export { ROOT, APP_DIR, srv, browser };
