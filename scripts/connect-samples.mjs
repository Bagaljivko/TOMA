// "Preuzmi primer" files for the Povezivanja explanation cards: REAL files from TOMA's own exporters, run on the SAMPLE plan (fictional names, no ID numbers), saved to img/explain/samples/.
// Run at release:  node scripts/connect-samples.mjs      (Playwright from the tests; no network)
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../tests/e2e/serve.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const loadChromium = () => createRequire(join(ROOT, 'package.json'))('playwright').chromium; // only the generator needs a browser; the unit tests just read SAMPLES (CI has no playwright)
/** card id → the files its "Preuzmi primer" offers: { file, how: ['xlsx', exporter key] | ['pdf', exporter key] (the print view → page.pdf) | ['template', kind] } */
export const SAMPLES = {
  etur: [{ file: 'rooming-lista-primer.xlsx', how: ['xlsx', 'rooming'] }, { file: 'rooming-lista-primer.pdf', how: ['pdf', 'rooming'] }],
  xls: [{ file: 'spisak-putnika-primer.xlsx', how: ['xlsx', 'all'] }, { file: 'sablon-uvoza-primer.csv', how: ['template', 'passengers'] }],
  mail: [{ file: 'lista-za-kuhinju-primer.xlsx', how: ['xlsx', 'kitchen'] }, { file: 'lista-za-kuhinju-primer.pdf', how: ['pdf', 'kitchen'] }],
  'g-dokumenti': [{ file: 'putnicka-lista-po-vozilu-primer.xlsx', how: ['xlsx', 'manifest'] }, { file: 'lista-stanica-primer.xlsx', how: ['xlsx', 'stops'] }], // the screen guide's documents (K); the other four files above are shared
};
export async function makeSamples(out = join(ROOT, 'img', 'explain', 'samples'), lang = 'sr') {
  mkdirSync(out, { recursive: true });
  const srv = await serve(ROOT), browser = await loadChromium().launch(), done = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
    await ctx.addInitScript((l) => { try { localStorage.setItem('toma-lang', JSON.stringify(l)); } catch { /* ignore */ } }, lang);
    await ctx.clock.install({ time: new Date('2026-12-01T12:00:00') }); // the sample's trips are relative to today: pinned, the winter weekend leaves on a Friday (11 Dec), not on whatever day this runs
    const page = await ctx.newPage();
    await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma?.store.all('group').length, null, { timeout: 30000 }); await page.waitForTimeout(600);
    // the sample has problems planted ON PURPOSE for the first minutes in the app (a full room, someone without a room); a document that goes to a hotel must not carry them
    await page.evaluate(() => { const S = window.__toma.store; for (const h of S.all('hotel')) { const types = S.all('roomType', (x) => x.hotelId === h.id), rooms = S.all('room', (r) => r.hotelId === h.id), of = (r) => S.all('passenger', (p) => p.roomId === r.id && !p.deleted); for (const r of rooms) { const g = of(r).length, ty = S.get(r.typeId); if (ty && g > ty.beds) { const big = types.filter((x) => x.beds >= g).sort((a, b) => a.beds - b.beds)[0]; if (big) S.update(r.id, { typeId: big.id }); } } const gids = new Set(S.all('group', (g) => g.hotelId === h.id).map((g) => g.id)); for (const p of S.all('passenger', (q) => gids.has(q.groupId) && !q.roomId && !q.deleted)) { const open = rooms.filter((r) => { const ty = S.get(r.typeId); return ty && of(r).length < ty.beds && of(r).length > 0; }), withGroup = open.find((r) => of(r).some((q) => q.groupId === p.groupId)), free = withGroup || open[0] || rooms.find((r) => { const ty = S.get(r.typeId); return ty && of(r).length < ty.beds; }); if (free) S.update(p.id, { roomId: free.id }); } } });
    await page.waitForTimeout(300);
    for (const list of Object.values(SAMPLES)) for (const s of list) {
      const [kind, key] = s.how;
      if (kind === 'pdf') { await page.evaluate(() => { window.print = () => {}; }); await page.locator(`[data-dx-print=${key}]`).first().click(); await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' }); await page.waitForTimeout(500); await page.emulateMedia({ media: 'print' }); writeFileSync(join(out, s.file), await page.pdf({ format: 'A4', printBackground: true, preferCSSPageSize: true })); await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => document.querySelector('.print-doc')?.remove()); }
      else if (kind === 'xlsx') { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator(`[data-dx-xlsx=${key}]`).first().click()]); await dl.saveAs(join(out, s.file)); }
      else { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator(`[data-template=${key}]`).first().evaluate((e) => e.click())]); await dl.saveAs(join(out, s.file)); }
      done.push([s.file, statSync(join(out, s.file)).size]);
    }
  } finally { await browser.close(); await srv.close?.(); }
  return done;
}
if (process.argv[1] && process.argv[1].endsWith('connect-samples.mjs')) { console.log((await makeSamples()).map((x) => x.join(' ')).join('\n')); process.exit(0); }
