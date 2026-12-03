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
// id: { hash, click?: a selector tapped first (opens a sheet), sel: the element the crop is anchored to ('html' = the window), ox / oy: offset from its top-left corner, phone?: a phone-sized window }
// The crop is CW × CH CSS px (aspect 472 : 340) taken at 2× and scaled to 472 × 340, so text keeps close to its real size. The sample plan only; no network.
const CW = 320, CH = Math.round(320 * 340 / 472);
/** Data a shot needs so it shows the screen WORKING, not its empty state (sample plan only, through the store). */
export const SEEDS = {
  kitchen: (page) => page.evaluate(() => { const S = window.__toma.store, P = S.all('passenger').filter((p) => p.roomId), keep = (p) => (p.tags || []).filter((x) => !/^veg|^alergij/i.test(x)); P.forEach((p, i) => { if (i % 9 === 0) S.update(p.id, { tags: [...keep(p), 'vegetarijanac'] }); else if (i % 17 === 3) S.update(p.id, { tags: [...keep(p), ['alergija: orašasti plodovi', 'alergija: gluten', 'alergija: laktoza'][i % 3]] }); }); }),
  take: (page) => page.evaluate(() => { const x = { id: 'tk_shot', state: 'ready', text: '', summary: '• Autobus potvrđen za utorak\n• Cena ostaje 85.000 din\n• Poslati ponudu do petka', spoken: { name: 'Ana Marković' }, letter: { subject: 'Hvala na razgovoru', body: 'Poštovani, hvala Vam na razgovoru.', nCheck: 0 }, card: { brief: 'Autobus za utorak', obstacles: [], budget: '', dates: [] }, doneAt: Date.now() - 60000, at: Date.now() - 60000, tripId: null }; localStorage.setItem('toma-takes', JSON.stringify([x])); dispatchEvent(new Event('toma-takes')); }),
  pay: (page) => page.evaluate(() => { const S = window.__toma.store, g = S.get('grp_skola'); const d = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10); if (g && !(g.rates || []).length) S.update(g.id, { price: 18000, rates: [{ date: d(-20), amount: 6000 }, { date: d(10), amount: 6000 }, { date: d(40), amount: 6000 }] }); }),
};
/** Shots of the parents' page (v.html), built from the sample's own package; `wx` keeps a forecast for the hotel so the weather card shows (no network is used). */
export const VIEWERS = {
  page: async (page, srv) => {
    const d = await page.evaluate(async () => { const S = await import('./src/share.js'); return S.encodePkg(S.travelerPackage('grp_skola')); });
    await page.goto(srv.base + 'v.html#d=' + d); await page.locator('.vw-top').waitFor();
  },
  wx: async (page, srv, lang) => {
    const link = await page.evaluate(async () => {
      const S = await import('./src/share.js'), day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10), p = S.travelerPackage('grp_skola'); // (not a demo package: a demo page keeps nothing, and the forecast is read from the device store)
      return { d: await S.encodePkg({ ...p, date: day(3), rd: day(5) }), h: p.h, day3: day(3) };
    });
    await page.goto(srv.base + 'v.html#d=' + link.d); await page.locator('.vw-top').waitFor();
    await page.evaluate(async ([lat, lng]) => {
      const { local } = await import('./src/store.js'), r2 = (x) => Math.round(x * 100) / 100, day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      const mk = (n, min, max, kind, rain) => ({ date: day(n), min, max, rain, kind }); // the shape daysOf() returns
      local.set(`wx-${r2(lat).toFixed(2)},${r2(lng).toFixed(2)}`, { days: [mk(3, -6, -1, 'snow', 3), mk(4, -8, -2, 'snow', 7), mk(5, -5, 0, 'part', 0)], at: Date.now(), exp: Date.now() + 36e5 });
    }, [link.h[3], link.h[4]]);
    await page.reload(); await page.locator('[data-wx]').waitFor({ timeout: 8000 });
    await page.evaluate(async (l) => { (await import('./src/i18n.js')).setLang(l); }, lang); await page.waitForTimeout(600); // the page follows the language of the picture
  },
};
export const SHOTS = {
  drive: { el: '.set-row:has-text("Google Drive")', hash: '#/podesavanja', sel: 'html', ox: 370, oy: 92 },
  login: { el: '.set-row:has-text("Ana Jovanović")', hash: '#/podesavanja', sel: 'html', ox: 370, oy: 178 },
  xls: { el: '.ucard[data-zone=passengers]', hash: '#/podaci', sel: 'html', ox: 255, oy: 10 },
  forms: { hash: '#/podaci', hide: '.ucard', sel: 'html', ox: 264, oy: 380, cw: 600 },
  gem: { hash: '#/podesavanja/gemini', sel: '.pane-scroll', ox: 0, oy: 0, cw: 520 },
  link: { hash: '#/grupe/grp_skola?parents=1', sel: '.sheet', ox: 0, oy: 0, cw: 390, phone: true },
  osm: { hash: '#/rute', sel: '.pane-scroll', ox: 0, oy: 0, cw: 520 },
  wiki: { el: '.hs-row', hash: '#/sobe', sel: 'html', ox: 250, oy: 140 },
  wx: { viewer: 'wx', el: '[data-wx]', hash: '#/grupe/grp_skola', sel: '[data-wx]', ox: 0, oy: 0, cw: 440 },
  etur: { el: '.dx-list > div:has-text("Rooming lista")', hash: '#/podaci', sel: 'html', ox: 262, oy: 285, cw: 440 },
  cal: { viewer: 'page', hash: '#/grupe/grp_skola', sel: '#vw', ox: 0, oy: 0, cw: 520 },
  msg: { el: '.sheet', hash: '#/grupe/grp_skola', click: '[data-act=remind], .gd-acts .btn:has-text("Poruke")', sel: '.sheet', ox: 0, oy: 0, cw: 560 },
  mail: { seed: 'kitchen', seedFirst: true, el: '.sheet', hash: '#/sobe', click: '[data-act=kitchen]', sel: '.sheet', ox: 0, oy: 0, cw: 440 },
  nav: { hash: '#/rute', sel: 'html', ox: 0, oy: 60, cw: 390, phone: true },
  // the screen guide (K): one picture per main screen, from the sample agency
  'g-pregled': { hash: '#/pregled', sel: 'html', ox: 264, oy: 470, cw: 500 },
  'g-grupe': { hash: '#/grupe', sel: 'html', ox: 256, oy: 200, cw: 640 },
  'g-rute': { hash: '#/rute', sel: 'html', ox: 256, oy: 186, cw: 560 },
  'g-sobe': { hash: '#/sobe', sel: 'html', ox: 575, oy: 150, cw: 700 },
  'g-reci': { seed: 'take', hash: '#/reci-tomi', sel: 'html', ox: 256, oy: 70, cw: 700 },
  'g-podaci': { hash: '#/podaci', sel: 'html', ox: 256, oy: 0, cw: 640 },
  'g-profili': { hash: '#/podaci/profili', sel: 'html', ox: 256, oy: 90, cw: 640 },
  'g-dokumenti': { hash: '#/podaci', sel: 'html', ox: 264, oy: 105, cw: 560 },
  'g-roditelji': { hash: '#/grupe/grp_skola?parents=1', sel: '.sheet', ox: 0, oy: 0, cw: 440 },
  'g-vodic': { hash: '#/grupe/grp_skola?glink=1', sel: '.sheet', ox: 0, oy: 0, cw: 440 },
  'g-vozac': { hash: '#/rute?send=1', sel: '.sheet', ox: 0, oy: 0, cw: 440 },
  'g-uplate': { hash: '#/grupe/grp_skola', seed: 'pay', click: '[data-act=pay]', sel: '.sheet', ox: 0, oy: 0, cw: 440 },
};
export async function makeShots(ids = Object.keys(SHOTS), out = join(ROOT, 'img', 'explain')) {
  mkdirSync(out, { recursive: true });
  const srv = await serve(ROOT), browser = await chromium.launch(), done = [], rz = await (await browser.newContext()).newPage();
  try {
    for (const lang of ['sr', 'en']) for (const dark of [false, true]) for (const phone of [false, true]) {
      const ctx = await browser.newContext(phone ? { ...devices['iPhone 13'], deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' } : { viewport: { width: 1280, height: 820 }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' });
      await ctx.addInitScript((l) => { try { localStorage.setItem('toma-lang', JSON.stringify(l)); localStorage.setItem('toma-theme', JSON.stringify('auto')); } catch { /* ignore */ } }, lang);
      const page = await ctx.newPage();
      for (const id of ids) {
        const c = SHOTS[id]; if (!!c.phone !== phone) continue;
        await page.goto(srv.base + c.hash); await page.waitForFunction(() => window.__toma?.store.all('group').length, null, { timeout: 30000 }); await page.waitForTimeout(700);
        if (c.viewer) { await VIEWERS[c.viewer](page, srv, lang); await page.waitForTimeout(500); }
        if (c.seedFirst) { await SEEDS[c.seed](page); await page.waitForTimeout(500); } // (data the opened sheet reads when it opens)
        if (c.click) { await page.locator(c.click).first().click(); await page.waitForTimeout(700); }
        if (c.seed && !c.seedFirst) { await SEEDS[c.seed](page); await page.waitForTimeout(500); }
        if (c.hide) { await page.addStyleTag({ content: `${c.hide} { visibility: hidden !important; }` }); await page.waitForTimeout(150); } // (what sits next to the crop and is not what the picture is about)
        let png = null;
        if (c.el) { const l = page.locator(c.el + ':visible').first(); if (await l.count()) { const b = await l.boundingBox(); if (b && b.width > 60 && b.height > 30 && b.width <= 700 && b.height <= 520) png = await l.screenshot({ type: 'png', scale: 'css' }); } } // a whole card, never cut through a word
        const box = await page.locator(c.sel + ':visible').first().boundingBox() || { x: 0, y: 0 };
        const vp = page.viewportSize();
        let clip;
        if (c.fit) { // the WHOLE element (+ padding), in the 472 : 340 frame, centred on it — nothing is cut mid-word; text is a little smaller instead
          const pad = c.pad ?? 14, A = W / H; let cw = (box.width || CW) + 2 * pad, ch = (box.height || CH) + 2 * pad;
          if (cw / ch < A) cw = ch * A; else ch = cw / A;
          if (cw > vp.width) { cw = vp.width; ch = cw / A; } if (ch > vp.height) { ch = vp.height; cw = ch * A; }
          clip = { x: Math.max(0, Math.min(box.x + (box.width || 0) / 2 - cw / 2, vp.width - cw)), y: Math.max(0, Math.min(box.y + (box.height || 0) / 2 - ch / 2, vp.height - ch)), width: cw, height: ch };
        } else { const cw = c.cw || CW, ch = Math.round(cw * H / W); clip = { x: Math.max(0, Math.min(box.x + c.ox, vp.width - cw)), y: Math.max(0, Math.min(box.y + c.oy, vp.height - ch)), width: cw, height: ch }; } // cw: a crop wider than the default 320 CSS px shows more of the screen at a smaller scale — keep text ≥ ~9 px
        const whole = !!png; png = png || await page.screenshot({ type: 'png', clip });
        const file = join(out, `${id}-${dark ? 'd' : 'l'}-${lang}.jpg`); writeFileSync(file, await toJpeg(rz, png, whole, dark));
        done.push([id, lang, dark ? 'd' : 'l', statSync(file).size]);
      }
      await ctx.close();
    }
  } finally { await browser.close(); await srv.close?.(); }
  return done;
}
/** PNG buffer → 472 × 340 JPEG buffer, scaled in a canvas (no image library needed). */
async function toJpeg(rz, png, contain = false, dark = false) {
  const url = 'data:image/png;base64,' + png.toString('base64');
  const b64 = await rz.evaluate(async ([u, w, h, contain, bg]) => { const im = new Image(); im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    if (contain) { x.fillStyle = bg; x.fillRect(0, 0, w, h); const k = Math.min(1, (w * 0.92) / im.width, (h * 0.92) / im.height) * (im.width < w * 0.5 ? Math.min(2, (w * 0.7) / im.width) : 1), dw = im.width * k, dh = im.height * k; x.drawImage(im, 0, 0, im.width, im.height, (w - dw) / 2, (h - dh) / 2, dw, dh); }
    else x.drawImage(im, 0, 0, im.width, im.height, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.74).split(',')[1]; }, [url, W, H, contain, dark ? '#17171a' : '#f1f0ea']);
  return Buffer.from(b64, 'base64');
}
if (process.argv[1] && process.argv[1].endsWith('connect-shots.mjs')) {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith('--')), r = await makeShots(ids.length ? ids : undefined);
  console.log(r.map((x) => x.join(' ')).join('\n')); process.exit(0);
}
