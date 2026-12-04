// Branding (N8): the agency sets a logo + colour in the trip sheet; the guide's list carries both, the parents' page the colour
// (name + colour, no picture: the link is a QR code), the driver's sheet only when the planner switches it on. The colour must read in light and dark.
/* eslint-disable no-unused-vars */
import { deflateSync } from 'node:zlib';
import { t, expect, srv, browser, DESK, PHONE } from '../lib.mjs';

const crc = (b) => { let c, x = ~0; for (const v of b) { c = (x ^ v) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; x = (x >>> 8) ^ c; } return ~x >>> 0; };
const chunk = (type, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4); data.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
const png = (w, h, rgb) => { // a wide dark wordmark-like logo on a transparent background
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const row = Buffer.alloc(1 + w * 4); for (let x = 0; x < w; x++) if (x > 6 && x < w - 6) row.set([...rgb, 255], 1 + x * 4);
  const raw = Buffer.concat(Array.from({ length: h }, (_, y) => (y > 8 && y < h - 8 ? row : Buffer.alloc(1 + w * 4))));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
const rgb = (s) => s.match(/\d+/g).slice(0, 3).map(Number);

async function planner() {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('plan').length);
  return { ctx, page, errs };
}
const viewer = async (scheme, hashOf) => {
  const ctx = await browser.newContext({ ...PHONE, colorScheme: scheme, serviceWorkers: 'block' }); const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(srv.base + 'v.html#' + hashOf); await page.locator('.vw-top').waitFor();
  return { ctx, page, errs };
};
const openTrip = async (page) => { await page.waitForFunction(() => !document.querySelector('.trip-sheet')); await page.evaluate(async () => (await import('./src/views/trip.js')).tripSheet()); await page.locator('.trip-sheet').waitFor(); };
const link = (page, kind, id) => page.evaluate(async ([k, i]) => { const S = await import('./src/share.js'); const p = k === 'trv' ? S.travelerPackage(i) : k === 'drv' ? S.driverPackage(i) : S.guidePackage(i); return { p, d: k === 'gd' ? '' : 'd=' + (await S.encodePkg(p)) }; }, [kind, id]);

await t('branding (N8): logo made small on this device, colour from the fixed set; the guide\'s list carries both, the parents\' link only the colour, the driver\'s sheet nothing until switched on', {}, async () => {
  const { ctx, page, errs } = await planner();
  await page.evaluate(async () => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { agency: 'Agencija Sunce' }); (await import('./src/views/trip.js')).tripSheet(); });
  const sh = page.locator('.trip-sheet'); await sh.waitFor();
  expect(await sh.locator('.br-strip .vw-logo').count() === 1 && (await sh.locator('.br-strip').innerText()).includes('Agencija Sunce'), 'the preview strip shows the agency name');
  await sh.locator('[data-logo-file]').setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: png(400, 120, [20, 30, 60]) });
  await sh.locator('.br-strip .vw-logo img[src^="data:image/"]').waitFor();
  const small = await sh.locator('.br-strip .vw-logo img').evaluate((i) => ({ n: i.getAttribute('src').length, w: i.naturalWidth, h: i.naturalHeight }));
  expect(small.n <= 2800 && small.w <= 64 && small.w > small.h, 'logo made small on the device, wide shape kept: ' + JSON.stringify(small));
  await sh.locator('[data-sw=blue]').click();
  expect(await sh.locator('[data-sw=blue]').getAttribute('aria-checked') === 'true' && await sh.locator('[data-sw=toma]').getAttribute('aria-checked') === 'false', 'one colour chosen');
  expect(await sh.locator('[data-sw=blue]').evaluate((e) => e.offsetHeight) >= 44, 'swatches are 44 px targets'); // layout height, not the drawn box: a just-tapped swatch can still be :active / animating (scale < 1) for a moment on a busy machine
  await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  const plan = await page.evaluate(() => window.__toma.store.all('plan')[0]);
  expect(plan.agencyColor === 'blue' && plan.agencyLogo.startsWith('data:image/') && !plan.brandDriver, 'saved on the plan');
  const pk = await page.evaluate(async () => { const S = await import('./src/share.js'), st = window.__toma.store; const v = st.all('route')[0].vehicleId, g = st.all('group')[0].id; return { gd: S.guidePackage(g), trv: S.travelerPackage(g), drv: S.driverPackage(v) }; });
  expect(pk.gd.ac === 'blue' && pk.gd.lg === plan.agencyLogo, 'the guide\'s list: colour + logo');
  expect(pk.trv.ac === 'blue' && !('lg' in pk.trv), 'the parents\' link: colour only, no picture');
  expect(!('ac' in pk.drv) && !('lg' in pk.drv), 'the driver\'s sheet stays neutral by default');
  await openTrip(page);
  await sh.locator('input[data-f=brandDriver]').evaluate((i) => i.click()); await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  const drv = await page.evaluate(async () => (await import('./src/share.js')).driverPackage(window.__toma.store.all('route')[0].vehicleId));
  expect(drv.ac === 'blue' && !('lg' in drv), 'switched on: the driver\'s sheet gets the colour, never the picture');
  await openTrip(page);
  await sh.locator('[data-act=logoDel]').click(); await sh.locator('[data-sw=""]').click(); await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  const gone = await page.evaluate(async () => { const S = await import('./src/share.js'), st = window.__toma.store; const g = S.guidePackage(st.all('group')[0].id); return 'ac' in g || 'lg' in g; });
  expect(!gone, 'removing the logo and colour returns the plain pages');
  expect(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();
});

await t('branding (N8): the pages — name + tile in the strip, the colour on the main button, readable in light AND dark; unbranded pages unchanged; a forged link cannot smuggle a picture or CSS', {}, async () => {
  const { ctx, page } = await planner();
  const { drv, trv, gd, plain } = await page.evaluate(async () => {
    const S = await import('./src/share.js'), st = window.__toma.store, g = st.all('group')[0].id, v = st.all('route')[0].vehicleId;
    const out = { plain: await S.encodePkg(S.driverPackage(v)) };
    st.update(st.all('plan')[0].id, { agency: 'Agencija Sunce', agencyColor: 'blue', brandDriver: '1', agencyLogo: 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJ'.repeat(2) });
    out.drv = await S.encodePkg(S.driverPackage(v)); out.trv = await S.encodePkg(S.travelerPackage(g)); out.gd = S.guidePackage(g);
    return out;
  });
  const fills = { light: ['rgb(29, 111, 209)', 'rgb(255, 255, 255)'], dark: ['rgb(106, 174, 255)', 'rgb(10, 10, 11)'] };
  for (const scheme of ['light', 'dark']) {
    const V = await viewer(scheme, 'd=' + trv);
    const r = await V.page.evaluate(() => { const top = document.querySelector('.vw-top'), b = document.querySelector('.vw-calls .btn, .btn.primary'); const prim = document.querySelector('.btn.primary'); return { brand: top.classList.contains('brand'), name: top.querySelector('.vw-who b')?.textContent, tile: top.querySelector('.vw-logo')?.textContent, img: !!top.querySelector('.vw-logo img'), bg: prim ? getComputedStyle(prim).backgroundColor : null, fg: prim ? getComputedStyle(prim).color : null, overflow: document.documentElement.scrollWidth > innerWidth }; });
    expect(r.brand && r.name === 'Agencija Sunce' && r.tile === 'AS' && !r.img, `${scheme}: parents' strip shows the name and the initials tile, no picture: ` + JSON.stringify(r));
    expect(!r.overflow, scheme + ': no sideways scroll');
    const cal = V.page.locator('.btn.primary'); if (await cal.count()) { const c = await cal.first().evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b).color]); expect(c[0] === fills[scheme][0] && c[1] === fills[scheme][1], `${scheme}: button colour ${c.join(' on ')}`); }
    await V.ctx.close();
  }
  for (const scheme of ['light', 'dark']) { // the driver: branded only because the planner switched it on; the main button takes the colour
    const V = await viewer(scheme, 'd=' + drv);
    const c = await V.page.locator('.vw-go').evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b).color]);
    expect(c[0] === fills[scheme][0] && c[1] === fills[scheme][1], `${scheme}: driver's main button ${c.join(' on ')}`);
    expect((await V.page.locator('.vw-top .vw-who b').innerText()) === 'Agencija Sunce', 'the driver sees the agency name');
    await V.ctx.close();
  }
  const P = await viewer('light', 'd=' + plain);
  expect(await P.page.locator('.vw-top.brand').count() === 0 && await P.page.locator('.vw-top > img[src="icons/icon.svg"]').count() === 1, 'an unbranded link looks exactly as before');
  const bg = await P.page.locator('.vw-go').evaluate((b) => getComputedStyle(b).backgroundColor); expect(bg !== fills.light[0], 'the neutral ink button when no colour: ' + bg);
  await P.ctx.close();
  // the guide's list carries the picture: the sealed file is opened by the viewer (here: the package straight into the viewer's storage)
  const forged = await page.evaluate(async (g) => { const S = await import('./src/share.js'); return S.encodePkg({ ...JSON.parse(JSON.stringify(g)), k: 'trv', s: [], pk: [], ac: 'blue;background:url(//evil.test/x)', lg: 'data:image/png;base64,AAAAAAAAAAAAAAAAAAAAAA==' }); }, gd);
  const F = await viewer('light', 'd=' + forged);
  expect(await F.page.locator('.vw-top.brand').count() === 0 && await F.page.locator('.vw-logo').count() === 0, 'a forged colour / picture in the link is ignored');
  await F.ctx.close(); await ctx.close();
});

await t('branding (N8): the guide\'s list shows the logo on a white plate in both themes; a long agency name is cut with an ellipsis next to the offline tag', {}, async () => {
  const { ctx, page } = await planner();
  const code = await page.evaluate(async () => { const S = await import('./src/share.js'), st = window.__toma.store; st.update(st.all('plan')[0].id, { agency: 'Turistička agencija „Sunčani put“ Beograd d.o.o. — specijalizovana za školske ekskurzije', agencyColor: 'plum' }); const g = S.guidePackage(st.all('group')[0].id); g.lg = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAAUCAYAAACj+8z8AAAAFklEQVR4nO3BAQ0AAADCoPdPbQ8HFAAAAPwZP3gAAfV2BrQAAAAASUVORK5CYII='; return S.encodePkg(S.cleanPkg(g)); });
  for (const scheme of ['light', 'dark']) {
    const V = await viewer(scheme, 'd=' + code);
    const r = await V.page.evaluate(() => { const top = document.querySelector('.vw-top'), l = top.querySelector('.vw-logo'), b = top.querySelector('.vw-who b'), tag = top.querySelector('.tag'); return { img: !!l?.querySelector('img'), plate: l && getComputedStyle(l).backgroundColor, cut: b.scrollWidth > b.clientWidth, tag: !!tag && tag.getBoundingClientRect().right <= innerWidth, h: top.getBoundingClientRect().height, kids: [...top.children].map((c) => c.className + ':' + Math.round(c.getBoundingClientRect().height)).join(), overflow: document.documentElement.scrollWidth > innerWidth }; });
    expect(r.img && r.plate === 'rgb(255, 255, 255)' && r.cut && r.tag && !r.overflow && r.h < 80, `${scheme}: ` + JSON.stringify(r));
    await V.ctx.close();
  }
  await ctx.close();
});

await t('branding (N8, QA): a colour the app does not know never blocks Save; a name without letters never gives an empty tile; the editor preview follows light / dark', {}, async () => {
  const { ctx, page } = await planner();
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { agencyColor: 'orange', agencyLogo: 'javascript:1', agency: '!!! ---' }); });
  await openTrip(page);
  const sh = page.locator('.trip-sheet');
  await sh.locator('input[data-f=name]').fill('Nova tura');
  await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction(() => window.__toma.store.all('plan')[0].name === 'Nova tura', null, { timeout: 4000 });
  const p = await page.evaluate(() => window.__toma.store.all('plan')[0]);
  expect(!p.agencyColor && !p.agencyLogo, 'unknown colour and bad logo were cleared on Save: ' + JSON.stringify([p.agencyColor, p.agencyLogo]));
  await openTrip(page);
  await sh.locator('[data-sw=teal]').click();
  expect(await sh.locator('.br-strip .vw-logo.mono').count() === 0, 'no letters in the name: no empty coloured tile in the preview');
  await sh.locator('input[data-f=agency]').fill('Agencija Sunce');
  const bg = () => sh.locator('.br-btn').evaluate((b) => getComputedStyle(b).backgroundColor);
  const light = await bg(); await page.evaluate(() => document.documentElement.classList.add('is-dark')); const dark = await bg();
  expect(light === 'rgb(11, 122, 131)' && dark === 'rgb(60, 198, 208)', 'the preview button follows the theme: ' + light + ' / ' + dark);
  await ctx.close();
  const code = await (async () => { const c = await browser.newContext(); const q = await c.newPage(); await q.goto(srv.base + '#/pregled'); await q.waitForFunction(() => window.__toma?.store.all('plan').length); const r = await q.evaluate(async () => { const S = await import('./src/share.js'); const st = window.__toma.store; st.update(st.all('plan')[0].id, { agency: '!!! ---', agencyColor: 'teal' }); return S.encodePkg(S.travelerPackage(st.all('group')[0].id)); }); await c.close(); return r; })();
  const V = await viewer('light', 'd=' + code);
  expect(await V.page.locator('.vw-logo.mono').count() === 0 && await V.page.locator('.vw-top.brand .vw-logo img[src="icons/icon.svg"], .vw-top.brand > img').count() === 1, 'the page keeps the TOMA icon instead of an empty tile');
  await V.ctx.close();
});

await t('branding: the pages show the brand name (SUPER KAMP, not "Super Tours d.o.o. —…"), the driver\'s sheet names the agency, and a light logo gets the agency colour behind it (at least 24 px tall)', {}, async () => {
  const { ctx, page } = await planner();
  const drv = await link(page, 'drv', 'veh_1'), trv = await link(page, 'trv', 'grp_skola');
  const d = await viewer('light', drv.d); const dTop = await d.page.locator('.vw-top').innerText();
  expect(/SUPER KAMP/.test(dTop) && !/Super Tours/.test(dTop) && (dTop.match(/TOMA/g) || []).length === 0, 'the driver sheet names the agency by its brand: ' + dTop.replace(/\n/g, ' | '));
  await d.ctx.close();
  const v = await viewer('light', trv.d); const pTop = await v.page.locator('.vw-top').innerText();
  expect(/SUPER KAMP/.test(pTop) && !/Super Tours/.test(pTop) && /\bSK\b/.test(pTop), 'the parents page: brand name and the SK tile: ' + pTop.replace(/\n/g, ' | '));
  await v.page.evaluate((src) => { const top = document.querySelector('.vw-top'); top.insertAdjacentHTML('afterbegin', '<span class="vw-logo" id="zz"><img src="' + src + '" alt=""></span>'); }, 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAAAYCAMAAAB9agt2AAAANlBMVEX////1qizqqitwmIz22yX09PTpSy7r0UnxXir31zb4+Pj7+/v39/f+/v7OyWUYe8AcebpunJPyHMPyAAAAAXRSTlMAQObYZgAAATRJREFUOMvtU9GOhCAMBLqItBbd///Zm1K81b2Y2/h4uSaWCnQ6nWoIf8xiuj6j03Jhj99r5MuTCU+6vEifQ6Vyp/levhQwSI90B8Aw5lhrvZtt+fOUYv1AxgtDPnysrkFmk6i7INIvMI+FwsKwk4bTBAALyuhBFOesC8JF1VJJbStkW7Qbv7cQQgtxjIDttqpj+eqLmFc/fZvjPJWXhFace42s3NEMIBuBHcD5Hc2G8ALYOSKbeoQNGXQGwIEBrXDIrw04zQFExZmPXgCI7EX6O2e8HL7Obd2oGEBNMcahgRrH7IIhUiHpHFyWswTrtq2tEkjEmOyXZO/XqYiRNxoLdgWF5V2/bQ30fEKAEtGAUegKiTLtE8gdTn3APwaAZqg19J7ge2c5D/8dhEx+Me+n/7bbFzNVDN4FI8pUAAAAAElFTkSuQmCC');
  await v.page.waitForFunction(() => document.querySelector('#zz')?.classList.contains('on-brand'), null, { timeout: 5000 });
  const h = await v.page.evaluate(() => Math.round(document.querySelector('#zz img').getBoundingClientRect().height));
  expect(h >= 24, 'the logo is at least 24 px tall: ' + h);
  await v.ctx.close(); await ctx.close();
});

await t('branding: renaming the sample agency, or replacing its logo, drops the sample\'s exact blue, sharp logo and office line (no SUPER KAMP letterhead under another name)', {}, async () => {
  for (const how of ['name', 'logo']) {
    const { ctx, page } = await planner();
    const before = await page.evaluate(() => { const p = window.__toma.store.all('plan')[0]; return p && { id: p.id, hex: p.agencyHex, hd: p.agencyLogoHd, c: p.agencyContact }; });
    expect(before && before.hex && before.hd && before.c, 'the sample plan starts with the brand assets');
    await openTrip(page);
    const sh = page.locator('.trip-sheet'); await sh.waitFor();
    if (how === 'name') await sh.locator('[data-f=agency]').fill('Agencija Sunce');
    else await sh.locator('[data-act=logoDel]').click();
    await sh.getByRole('button', { name: 'Sačuvaj' }).click();
    const p = await page.evaluate((id) => window.__toma.store.get(id), before.id);
    expect(!p.agencyHex && !p.agencyLogoHd && !p.agencyContact, how + ': brand assets dropped: ' + JSON.stringify([p.agencyHex, p.agencyLogoHd, p.agencyContact]));
    await ctx.close();
  }
});
