// Pictures for the Povezivanja explanations: a crop of the real screen from the SAMPLE plan (light and dark, sr and en), 472 × 340 JPEG each → img/explain/<id>-<l|d>-<sr|en>.jpg
// Run at release:  node scripts/connect-shots.mjs [id ...]      (needs the Playwright that tests use; makes no network calls, uses the sample plan)
import { createRequire } from 'node:module';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../tests/e2e/serve.mjs';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const { chromium, devices } = createRequire(join(ROOT, 'package.json'))('playwright');
export const W = 472, H = 340;
// id: [address, [selectors tried in order, the first visible one is cropped], phone?]  — a phone frame is used for what the driver / guide / parent sees
export const SHOTS = {
  drive: ['#/podesavanja/google-drive', ['.pane-scroll'], false, 760],
  login: ['#/podesavanja/google-drive', ['.pane-scroll'], false, 760],
  xls: ['#/podaci', ['.dropzone', '.data-drop', '.v-podaci .pane-scroll', '.pane-scroll']],
  forms: ['#/grupe', ['.gd-head', '.v-grupe .pane-scroll', '.pane-scroll']],
  gem: ['#/podesavanja/gemini', ['.set-card', '.pane-scroll']],
  link: ['#/grupe/grp_skola', ['.gd-head', '.pane-scroll'], true],
  osm: ['#/rute', ['.rt-card', '.v-rute .pane-scroll', '.pane-scroll']],
  wiki: ['#/sobe', ['.hotel-card', '.room-hotel', '.v-sobe .pane-scroll', '.pane-scroll']],
  wx: ['#/pregled', ['.wx', '.dash-weather', '.v-pregled .pane-scroll', '.pane-scroll']],
  etur: ['#/podaci', ['.dx-card', '.v-podaci .pane-scroll', '.pane-scroll']],
  cal: ['#/pregled', ['.dash-hero', '.pane-scroll'], false, 560],
  msg: ['#/grupe/grp_skola', ['.gd-head', '.pane-scroll']],
  mail: ['#/sobe', ['.hotel-card', '.v-sobe .pane-scroll', '.pane-scroll']],
  nav: ['#/rute', ['.rt-card', '.v-rute .pane-scroll', '.pane-scroll'], true],
};
export async function makeShots(ids = Object.keys(SHOTS), out = join(ROOT, 'img', 'explain')) {
  mkdirSync(out, { recursive: true });
  const srv = await serve(ROOT), browser = await chromium.launch(), done = [], rz = await (await browser.newContext()).newPage();
  try {
    for (const lang of ['sr', 'en']) for (const dark of [false, true]) {
      for (const phone of [false, true]) {
        const ctx = await browser.newContext(phone ? { ...devices['iPhone 13'], colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' } : { viewport: { width: 1280, height: 820 }, deviceScaleFactor: 1, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' });
        await ctx.addInitScript((l) => { try { localStorage.setItem('toma-lang', JSON.stringify(l)); localStorage.setItem('toma-theme', JSON.stringify('auto')); } catch { /* ignore */ } }, lang);
        const page = await ctx.newPage();
        for (const id of ids) {
          const [hash, sels, isPhone, cropW] = SHOTS[id]; if (!!isPhone !== phone) continue;
          await page.goto(srv.base + hash); await page.waitForFunction(() => window.__toma?.store.all('group').length, null, { timeout: 30000 }); await page.waitForTimeout(700);
          let box = null;
          for (const s of sels) { const l = page.locator(s + ':visible').first(); if (await l.count()) { box = await l.boundingBox(); if (box && box.height > 40) break; } }
          const file = join(out, `${id}-${dark ? 'd' : 'l'}-${lang}.jpg`);
          const clip = box ? { x: Math.max(0, box.x), y: Math.max(0, box.y), width: Math.min(box.width, cropW || (phone ? 390 : 1280)), height: Math.min(box.height, 4000) } : undefined;
          // crop to the picture's aspect (472 × 340), anchored at the top-left of the card, then scale to 472 wide
          const asp = W / H, w = clip ? clip.width : 1280, h = clip ? clip.height : 820, cw = Math.min(w, h * asp), ch = cw / asp;
          const c2 = clip ? { x: clip.x, y: clip.y, width: Math.max(1, Math.round(cw)), height: Math.max(1, Math.round(ch)) } : { x: 0, y: 0, width: 640, height: 460 };
          const buf = await page.screenshot({ type: 'png', clip: c2, scale: 'css' });
          writeFileSync(file, await toJpeg(rz, buf));
          done.push([id, lang, dark ? 'd' : 'l', statSync(file).size]);
        }
        await ctx.close();
      }
    }
  } finally { await browser.close(); await srv.close?.(); }
  return done;
}
/** PNG buffer → 472 × 340 JPEG buffer, scaled in a canvas (no image library needed). */
async function toJpeg(rz, png) {
  const url = 'data:image/png;base64,' + png.toString('base64');
  const b64 = await rz.evaluate(async ([u, w, h]) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, im.width, im.height, 0, 0, w, h); return c.toDataURL('image/jpeg', 0.72).split(',')[1]; }, [url, W, H]);
  return Buffer.from(b64, 'base64');
}
if (process.argv[1] && process.argv[1].endsWith('connect-shots.mjs')) {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--')), r = await makeShots(ids.length ? ids : undefined);
  console.log(r.map((x) => x.join(' ')).join('\n')); process.exit(0);
}
