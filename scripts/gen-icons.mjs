// PNG icons from the SVGs (Playwright/Chromium): npm run icons
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = new URL('../icons/', import.meta.url);
const jobs = [
  ['icon.svg', 'icon-192.png', 192, true], ['icon.svg', 'icon-512.png', 512, true],
  ['icon-maskable.svg', 'icon-maskable-192.png', 192], ['icon-maskable.svg', 'icon-maskable-512.png', 512],
  ['icon-maskable.svg', 'apple-touch-icon.png', 180], ['favicon.svg', 'favicon-32.png', 32, true],
];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [src, out, size, transparent] of jobs) {
  const svg = readFileSync(new URL(src, dir), 'utf8').replace('<svg ', `<svg width="${size}" height="${size}" `);
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  await page.screenshot({ path: new URL(out, dir).pathname, clip: { x: 0, y: 0, width: size, height: size }, omitBackground: !!transparent });
  console.log('icon', out);
}
await browser.close();
