// Manifest screenshots (install dialog on Android / desktop): node scripts/screenshots.mjs
import { createRequire } from 'node:module';
import { serve } from '../tests/e2e/serve.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const srv = await serve(new URL('..', import.meta.url).pathname);
const browser = await chromium.launch();
const shots = [
  ['phone-rooms.png', '#/sobe', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['phone-groups.png', '#/grupe/grp_por', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ['desktop-rooms.png', '#/sobe', { viewport: { width: 1440, height: 900 } }],
];
for (const [file, hash, opts] of shots) {
  const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.goto(srv.base + hash); await page.waitForTimeout(800);
  await page.screenshot({ path: new URL(`../screenshots/${file}`, import.meta.url).pathname });
  await ctx.close(); console.log(file);
}
await browser.close(); srv.close();
