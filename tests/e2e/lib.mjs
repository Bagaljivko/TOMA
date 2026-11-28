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
import { createFakeDrive, installDrive, deviceInit } from './fakedrive.mjs';
export { createFakeDrive, installDrive, deviceInit };
import { installGoogle } from './fakegoogle.mjs';
export { installGoogle };

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const require = createRequire(join(ROOT, 'package.json'));
export const { chromium, devices } = require('playwright');
export const built = process.argv.includes('--built');
export const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

export function buildCopy() {
  const out = mkdtempSync(join(tmpdir(), 'toma-built-'));
  for (const f of ['index.html', 'v.html', 'privacy.html', 'manifest.webmanifest', 'sw.js', '.nojekyll', 'src', 'icons', 'img', 'vendor', 'fonts', 'screenshots']) cpSync(join(ROOT, f), join(out, f), { recursive: true });
  execSync(`node scripts/version-urls.mjs ${out}`, { cwd: ROOT, stdio: 'inherit' });
  execSync(`npx --yes esbuild@0.24.2 $(find ${out}/src -name '*.js') --minify --target=es2022 --format=esm --outdir=${out}/src --outbase=${out}/src --allow-overwrite --log-level=warning`, { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
  execSync(`npx --yes esbuild@0.24.2 ${out}/src/styles.css --minify --outdir=${out}/src --allow-overwrite --log-level=warning`, { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
  return out;
}

export const APP_DIR = built ? buildCopy() : ROOT; // the build under test (the 'new version' in the update tests)
export const srv = await serve(APP_DIR);
export const browser = await chromium.launch();
export const results = [];
export let realSheetHits = 0;
export const LIST = process.argv.includes('--list');
export const SPEC = process.argv.find((a) => a.startsWith('--spec='))?.slice(7);
let specName = '';
export const setSpec = (n) => { specName = n; };
export async function t(name, opts, fn) {
  if (only && !name.includes(only)) return;
  if (LIST) { results.push(['list', `${specName}: ${name}`, 0]); return; }
  const ctx = await browser.newContext({ ...opts, serviceWorkers: opts.sw ? 'allow' : 'block' });
  await ctx.route('https://script.google.com/**', (r) => { realSheetHits++; r.abort(); }); // tests never write to the real feedback Sheet
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })); // address search: never the real service in tests
  delete opts.sw;
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); // base map: no network in tests
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const t0 = Date.now();
  try {
    await fn(page, ctx);
    if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
    results.push(['ok', name, Date.now() - t0]);
  } catch (e) { const at = await page.evaluate(() => location.hash).catch(() => '?'); const waitingFor = (e.message.match(/waiting for (locator\([^\n]*\)|[^\n]*)/) || [])[1]; results.push(['FAIL', name, Date.now() - t0, `${e.message.split('\n')[0]}${waitingFor ? ` — waiting for ${waitingFor.slice(0, 160)}` : ''} [at ${at}]`]); }
  await ctx.close();
}
export const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
export const DESK = { viewport: { width: 1440, height: 900 } };
export const PHONE = { ...devices['iPhone 13'] };
export const hash = (page, re) => page.waitForFunction((src) => new RegExp(src).test(location.hash), re.source, { timeout: 8000 });
export const errCount = (page) => page.locator('[data-act=issues][data-sev=error] b').innerText().then(Number);
