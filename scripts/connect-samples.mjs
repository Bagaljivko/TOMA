// "Preuzmi primer" files for the Povezivanja explanation cards: REAL files from TOMA's own exporters, run on the SAMPLE plan (fictional names, no ID numbers), saved to img/explain/samples/.
// Run at release:  node scripts/connect-samples.mjs      (Playwright from the tests; no network)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../tests/e2e/serve.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadChromium = () => createRequire(join(ROOT, 'package.json'))('playwright').chromium; // only the generator needs a browser; the unit tests just read SAMPLES (CI has no playwright)
/** card id → the files its "Preuzmi primer" offers: { file, how: ['xlsx', exporter key] | ['template', kind] } */
export const SAMPLES = {
  etur: [{ file: 'rooming-lista-primer.xlsx', how: ['xlsx', 'rooming'] }],
  xls: [{ file: 'spisak-putnika-primer.xlsx', how: ['xlsx', 'all'] }, { file: 'sablon-uvoza-primer.csv', how: ['template', 'passengers'] }],
  mail: [{ file: 'lista-za-kuhinju-primer.xlsx', how: ['xlsx', 'kitchen'] }],
  'g-dokumenti': [{ file: 'putnicka-lista-po-vozilu-primer.xlsx', how: ['xlsx', 'manifest'] }, { file: 'lista-stanica-primer.xlsx', how: ['xlsx', 'stops'] }], // the screen guide's documents (K); the other four files above are shared
};
export async function makeSamples(out = join(ROOT, 'img', 'explain', 'samples'), lang = 'sr') {
  mkdirSync(out, { recursive: true });
  const srv = await serve(ROOT), browser = await loadChromium().launch(), done = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('toma-lang', JSON.stringify(l)); } catch { /* ignore */ } }, lang);
    const page = await ctx.newPage();
    await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma?.store.all('group').length, null, { timeout: 30000 }); await page.waitForTimeout(600);
    for (const list of Object.values(SAMPLES)) for (const s of list) {
      const [kind, key] = s.how;
      if (kind === 'xlsx') { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator(`[data-dx-xlsx=${key}]`).first().click()]); await dl.saveAs(join(out, s.file)); }
      else { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator(`[data-template=${key}]`).first().evaluate((e) => e.click())]); await dl.saveAs(join(out, s.file)); }
      done.push([s.file, statSync(join(out, s.file)).size]);
    }
  } finally { await browser.close(); await srv.close?.(); }
  return done;
}
if (process.argv[1] && process.argv[1].endsWith('connect-samples.mjs')) { console.log((await makeSamples()).map((x) => x.join(' ')).join('\n')); process.exit(0); }
