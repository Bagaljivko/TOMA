// Manifest screenshots (install dialog on Android / desktop): node scripts/screenshots.mjs
// Needs the internet (real map tiles from tiles.openfreemap.org). Light theme, Serbian, sample plan.
import { createRequire } from 'node:module';
import { serve } from '../tests/e2e/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const srv = await serve(new URL('..', import.meta.url).pathname);
const browser = await chromium.launch();
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true };
const DESK = { viewport: { width: 1440, height: 900 } };
const shots = [
  ['phone-routes.png', '#/rute', PHONE, true],
  ['phone-groups.png', '#/grupe', PHONE],
  ['phone-rooms.png', '#/sobe', PHONE],
  ['desktop-routes.png', '#/rute', DESK, true],
  ['desktop-groups.png', '#/grupe', DESK],
];
for (const [file, hash, opts, map] of shots) {
  const ctx = await browser.newContext({ ...opts, colorScheme: 'light', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(srv.base + hash);
  await page.evaluate(() => document.fonts.ready);
  if (map) { await page.waitForFunction(() => document.querySelector('.leaflet-container.has-basemap'), null, { timeout: 20000 }); await page.waitForTimeout(4000); }
  else await page.waitForTimeout(1200); // photos + intro fade
  await page.screenshot({ path: new URL(`../screenshots/${file}`, import.meta.url).pathname }); // then: convert to .webp (see manifest)
  await ctx.close(); console.log(file);
}
await browser.close(); srv.close();
