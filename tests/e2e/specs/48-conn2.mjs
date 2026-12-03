// Povezivanja v2 (approved by the user): 14 / 4 / 8 items, the desktop map fits 1440 × 900, the animated loop, the phone teaser and full-screen map, the sheets with Primer / Kako radi / Gde još, and the "Uskoro" chip.
import { t, expect, srv, PHONE, DESK } from '../lib.mjs';

const go = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(900); };

await t('Povezivanja (desktop 1440×900): no legend bar; DANAS / SUTRA captions; 14 · 4 · 11; the whole map fits without scrolling; the hub sits between the column extents; no two nodes overlap; the direction key is at the bottom centre', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  const m = await page.evaluate(() => {
    const map = document.querySelector('.cn-mapslot .cn-map'), r = map.getBoundingClientRect();
    const nodes = [...map.querySelectorAll('.cn-n')].map((e) => { const b = e.getBoundingClientRect(); return { id: e.dataset.cn, l: b.left, r: b.right, t: b.top, b: b.bottom, side: b.left > r.left + 560 ? 'r' : 'l' }; });
    const hub = map.querySelector('.cn-hub').getBoundingClientRect(), key = map.querySelector('.cn-keyrow .cn-dirs').getBoundingClientRect();
    let overlap = 0; for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) { const a = nodes[i], b = nodes[j]; if (a.l < b.r && b.l < a.r && a.t < b.b - 1 && b.t < a.b - 1) overlap++; }
    const top = Math.min(...nodes.map((n) => n.t)), bot = Math.max(...nodes.map((n) => n.b));
    return { legend: document.querySelector('.cn-leg') ? 'bar' : 'none', caps: [...map.querySelectorAll('.cn-cap')].map((e) => e.innerText.trim()), heads: [...map.querySelectorAll('.cn-gh')].map((e) => e.innerText.replace(/\s+/g, ' ').trim()), n: nodes.length, left: nodes.filter((n) => n.side === 'l').length, overlap, mapBottom: r.bottom, vh: innerHeight, hubMid: (hub.top + hub.bottom) / 2, colMid: (top + bot) / 2, keyMid: (key.left + key.right) / 2, mapMid: (r.left + r.right) / 2, keyBottom: key.bottom };
  });
  expect(m.legend === 'none', 'the separate legend bar is gone at ≥ 1120');
  expect(m.caps.join() === 'DANAS,SUTRA' && /Radi danas\s*14/.test(m.heads[0]) && /Na čekanju\s*4.*Ideje\s*11/.test(m.heads[1]), 'captions and counts: ' + JSON.stringify([m.caps, m.heads]));
  expect(m.n === 29 && m.left === 14, `29 nodes, 14 on the left (${m.n}, ${m.left})`);
  expect(m.overlap === 0, 'no two nodes overlap');
  expect(m.mapBottom <= m.vh && m.keyBottom <= m.vh, `the map fits the window without scrolling: bottom ${Math.round(m.mapBottom)} of ${m.vh}`);
  expect(Math.abs(m.hubMid - m.colMid) <= 10, `the hub is centred between the column extents: ${Math.round(m.hubMid)} vs ${Math.round(m.colMid)}`);
  expect(Math.abs(m.keyMid - m.mapMid) <= 4, 'the direction key is at the bottom centre');
});

await t('Povezivanja: the loop — orange pulses travel the solid lines; it pauses when the page is hidden; under reduced motion everything is static', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja'); await page.waitForTimeout(800);
  const pos = () => page.evaluate(() => [...document.querySelectorAll('.cn-mapslot .cn-pulse')].map((g) => g.getAttribute('transform') || '').join('|'));
  const a = await pos(); await page.waitForTimeout(700); const b = await pos();
  expect(a !== b, 'the pulses move');
  const n = await page.evaluate(() => document.querySelectorAll('.cn-mapslot .cn-pulse').length);
  expect(n === 14 + 6, `one pulse per solid line, two on the six two-way ones (drive, login, xls, forms, gem, link): ${n}`);
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
  await page.waitForTimeout(300); const c = await pos(); await page.waitForTimeout(700); const d = await pos();
  expect(c === d, 'hidden page: the loop stops');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange', { bubbles: true })); });
  await page.waitForTimeout(700); expect((await pos()) !== d, 'visible again: it runs again');
});
await t('Povezivanja: prefers-reduced-motion — no pulses, no breathing ring, nothing moves', { ...DESK, reducedMotion: 'reduce' }, async (page) => {
  await go(page, '#/podesavanja/povezivanja'); await page.waitForTimeout(600);
  const r = await page.evaluate(() => { const m = document.querySelector('.cn-mapslot .cn-map'); return { st: m.classList.contains('static'), pulse: getComputedStyle(m.querySelector('.cn-pulse')).display, br: getComputedStyle(m.querySelector('.cn-br')).animationName, ring: getComputedStyle(m.querySelector('.cn-ring')).display, t: [...m.querySelectorAll('.cn-pulse')].map((g) => g.getAttribute('transform')).join('') }; });
  expect(r.st && r.pulse === 'none' && r.br === 'none' && r.ring === 'none' && r.t === '', 'static: ' + JSON.stringify(r));
});
await t('Povezivanja: a node opens its sheet with its blocks (Šta je to / Primer iz prakse / U TOMI / Šta TOMA ne radi / Sledeći korak); "Roditelji prate put" opens the Uskoro sheet', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  await page.locator('.cn-mapslot [data-cn=link]').first().click(); const s = page.locator('.sheet'); await s.waitFor();
  const txt = await s.innerText();
  expect(/Šta je to/i.test(txt) && /Primer iz prakse/i.test(txt) && /U TOMI/i.test(txt) && /Šta TOMA ne radi \(još\)/i.test(txt) && /Sledeći korak/i.test(txt) && /Veče pred Zlatibor/.test(txt), 'link: the blocks are there: ' + txt.replace(/\n/g, ' | ').slice(0, 200));
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.locator('.cn-mapslot [data-cn=live]').first().click(); await s.waitFor();
  const lt = await s.innerText();
  expect(/Roditelji prate put uživo/.test(lt) && /Uskoro · posle prelaska na novi hosting/.test(lt) && /Kako će raditi/i.test(lt) && /Roditelji u svakom trenutku/i.test(lt) && /Šta je potrebno/i.test(lt) && /Ovo još ne radi\. Kad bude spremno, uključuješ ga za svako putovanje posebno\./.test(lt), 'the live sheet says what it will do');
  expect(await s.locator('.lp-art').count() === 1 && await s.locator('.lp-need li').count() === 4, 'illustration and the four needs');
});
await t('Grupe: the quiet dashed "USKORO · Roditelji prate put uživo" chip under the action buttons opens the same sheet (phone and desktop)', { ...PHONE }, async (page) => {
  await go(page, '#/grupe/grp_por');
  const chip = page.locator('.lp-chip'); await chip.waitFor();
  expect(/USKORO/.test(await chip.innerText()) && /Roditelji prate put uživo/.test(await chip.innerText()), 'the chip says what it is');
  expect((await chip.evaluate((e) => getComputedStyle(e).borderTopStyle)) === 'dashed', 'dashed, quiet');
  await chip.tap(); await page.locator('.sheet .lp-art').waitFor();
  expect(/Roditelji prate put uživo/.test(await page.locator('.sheet').innerText()), 'the sheet opens');
});
await t('Povezivanja (phone, portrait): a teaser card instead of a shrunken map; "Otvori" / a tap opens a full-screen map that opens fit-to-screen; double-tap zooms in and back; a node opens its sheet; ✕ closes', { ...PHONE }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  const tz = page.locator('.cn-tease'); await tz.waitFor();
  expect(await page.locator('.cn-mapslot').evaluate((e) => getComputedStyle(e).display) === 'none' && /Mapa povezivanja/.test(await tz.innerText()) && /Okreni telefon — ili dodirni ovde/.test(await tz.innerText()) && /Otvori/.test(await tz.innerText()), 'the teaser card: title, hint, Otvori');
  const h = await tz.evaluate((e) => e.getBoundingClientRect().height); expect(h >= 180 && h <= 220, 'about 200 px tall: ' + h);
  expect(await page.locator('.cn-lists').evaluate((e) => getComputedStyle(e).display) !== 'none', 'the lists stay below');
  await tz.tap(); const ov = page.locator('.cn-ov'); await ov.waitFor();
  expect(/Povezivanja/.test(await ov.locator('.cn-ov-t').innerText()) && await ov.locator('.cn-ov-x').count() === 1 && /dvaput tapni/.test(await ov.locator('.cn-ov-h').innerText()), 'the pill, the ✕ and the hint');
  const scale = () => ov.locator('.cn-ov-pan').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a);
  const fit = await scale(); const vw = await page.evaluate(() => innerWidth), vh = await page.evaluate(() => innerHeight);
  expect(Math.abs(fit - Math.min(vw / 1120, vh / 812)) < 0.01, `opens fit-to-screen: ${fit.toFixed(3)}`);
  const view = ov.locator('.cn-ov-view'); const bb = await view.boundingBox();
  await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + 20); await page.waitForTimeout(80); await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + 20); await page.waitForTimeout(250);
  const zoomed = await scale(); expect(zoomed > fit * 1.8, `double-tap zooms in: ${zoomed.toFixed(2)}`);
  await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + 20); await page.waitForTimeout(80); await page.touchscreen.tap(bb.x + bb.width / 2, bb.y + 20); await page.waitForTimeout(250);
  expect(Math.abs((await scale()) - fit) < 0.01, 'double-tap again goes back to the fit view');
  await ov.locator('[data-cn=drive]').first().dispatchEvent('click'); await page.locator('.sheet').first().waitFor(); await page.waitForTimeout(300);
  expect(await page.locator('.sheet').count() === 1 && /Google Drive/.test(await page.locator('.sheet').innerText()), 'a node opens one sheet');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await ov.locator('.cn-ov-x').tap(); await ov.waitFor({ state: 'detached' });
});
await t('Povezivanja (phone, landscape): the full-screen map opens by itself; rotating back to portrait closes it', { ...PHONE, viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  await page.locator('.cn-ov').waitFor({ timeout: 4000 });
  expect(await page.locator('.cn-ov .cn-map').count() === 1, 'the overlay with the whole map is open');
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500);
  expect(await page.locator('.cn-ov').count() === 0, 'back to portrait: the overlay is closed');
});
await t('Povezivanja (tablet 1024×768, light and dark; phone dark): lists in two columns, no map, nothing overflows; every item opens a sheet that fits', { ...DESK, viewport: { width: 1024, height: 768 } }, async (page) => {
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme }); await go(page, '#/podesavanja/povezivanja');
    const r = await page.evaluate(() => ({ map: getComputedStyle(document.querySelector('.cn-mapslot')).display, cols: getComputedStyle(document.querySelector('.cn-lists')).gridTemplateColumns.split(' ').length, over: document.documentElement.scrollWidth > innerWidth + 1, n: document.querySelectorAll('.cn-lists .cn-r').length }));
    expect(r.map === 'none' && r.cols === 2 && !r.over && r.n === 29, `${scheme}: ${JSON.stringify(r)}`);
  }
  await page.locator('.cn-lists [data-cn=osig]').first().click(); const s = page.locator('.sheet'); await s.waitFor();
  const fit = await s.evaluate((e) => { const b = e.getBoundingClientRect(); return b.bottom <= innerHeight + 1 && b.right <= innerWidth + 1; });
  expect(fit && /Spisak za osiguranje/.test(await s.innerText()) && /Osiguravaču/.test(await s.innerText()), 'a new item opens a sheet that fits');
});

await t('Povezivanja: "Šta treba" shows only a real requirement (never "Ništa"); built-in features say "Pre ovoga"; ideas say "Razmatramo:", decided items "Sledeći korak:"', { ...PHONE }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  const sheetText = async (id) => { await page.locator(`.cn-lists [data-cn="${id}"]`).first().click(); await page.locator('.sheet .cn-x').waitFor(); const x = await page.locator('.sheet').innerText(); await page.keyboard.press('Escape'); await page.locator('.sheet').waitFor({ state: 'detached' }); return x; };
  for (const id of ['nav', 'xls', 'osm', 'etur', 'msg']) { const x = await sheetText(id); expect(!/Ništa/.test(x), `${id}: no "Ništa" row`); }
  expect(/Prvo uradi/i.test(await sheetText('etur')), 'etur: "Prvo uradi"');
  const g = await sheetText('gem'); expect(/Šta treba/i.test(g) && /Tvoj ključ/.test(g), 'gem: a real requirement stays');
  expect(/Razmatramo:/.test(await sheetText('eturista')) && !/Sledeći korak/.test(await sheetText('eturista')), 'an idea says "Razmatramo:"');
  expect(/Sledeći korak:/.test(await sheetText('etur')) && /Razmatramo:/.test(await sheetText('mup')), 'a working item says "Sledeći korak:", an undecided one "Razmatramo:"');
});


await t('Povezivanja (phone, landscape): nothing inside the full-screen map uses backdrop-filter, filter or will-change, and a card opened from it has a plain scrim (GPU tile dropout: black holes in the map, blurred sheets)', { ...PHONE, viewport: { width: 844, height: 390 } }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  const slot = page.locator('.cn-mapslot'); const ov0 = page.locator('.cn-ov');
  if (!(await ov0.count())) { await page.locator('.cn-tease, [data-cn-ov]').first().click().catch(() => {}); }
  const bad = await page.evaluate(() => [...document.querySelectorAll('.cn-map, .cn-map *, .cn-ov, .cn-ov *')].map((e) => { const c = getComputedStyle(e); return { n: e.tagName + '.' + String(e.className?.baseVal ?? e.className).slice(0, 30), b: c.backdropFilter, f: c.filter, w: c.willChange }; }).filter((x) => (x.b && x.b !== 'none') || (x.f && x.f !== 'none') || (x.w && x.w !== 'auto')));
  expect(bad.length === 0, 'no GPU-heavy effects in the map: ' + JSON.stringify(bad.slice(0, 4)));
  await page.locator('.cn-map [data-cn]').first().dispatchEvent('click'); await page.locator('.sheet').waitFor();
  const scrim = await page.evaluate(() => { const b = document.querySelector('.sheet-back'), c = getComputedStyle(b); return { b: c.backdropFilter, w: c.webkitBackdropFilter }; });
  expect(scrim.b === 'none' && (scrim.w === 'none' || scrim.w === undefined), 'the card\'s scrim has no backdrop blur: ' + JSON.stringify(scrim));
});

await t('Povezivanja (phone): the map is a full-window overlay, never the Fullscreen API; a card opens on top of it and closing the card returns to the map; upright shows "Okreni telefon", landscape does not', { ...PHONE, hasTouch: true, isMobile: true }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  await page.locator('.cn-tease').tap(); const ov = page.locator('.cn-ov'); await ov.waitFor();
  expect(await page.evaluate(() => !document.fullscreenElement), 'no fullscreen element: the overlay is just a fixed full-window layer');
  expect(await ov.evaluate((e) => { const r = e.getBoundingClientRect(); return getComputedStyle(e).position === 'fixed' && r.width === innerWidth && r.height === innerHeight; }), 'it covers the whole window');
  expect(await ov.locator('.cn-ov-rot').isVisible() && /Okreni telefon za veću mapu/.test(await ov.locator('.cn-ov-rot').innerText()), 'upright: the rotate hint');
  await ov.locator('[data-cn]').first().dispatchEvent('click'); const sh = page.locator('.sheet'); await sh.waitFor(); await page.waitForTimeout(700); // (the sheet slides in)
  expect(await page.evaluate(() => { const s = document.querySelector('.sheet').getBoundingClientRect(), top = document.elementFromPoint(s.left + s.width / 2, s.top + 40); return !!top?.closest('.sheet') && !document.fullscreenElement; }), 'the card is on top of the map');
  await page.keyboard.press('Escape'); await page.locator('.sheet').waitFor({ state: 'detached' });
  expect(await page.locator('.cn-ov').count() === 1 && await page.evaluate(() => !document.fullscreenElement), 'closing the card returns to the map');
  await page.setViewportSize({ width: 844, height: 390 }); await page.waitForTimeout(400);
  if (await page.locator('.cn-ov').count()) expect(!(await page.locator('.cn-ov-rot').isVisible()), 'landscape: no rotate hint');
});

// Touch gestures on the full-screen map: a card opens only on a real tap, one card at a time, a double-tap never opens one.
const touch = (page, sel, steps) => page.evaluate(([sel, steps]) => new Promise((done) => {
  const view = document.querySelector('.cn-ov-view'), n = document.querySelector(sel), r = n.getBoundingClientRect(); let x = r.left + r.width / 2, y = r.top + r.height / 2;
  const fire = (type, id, px, py) => (type === 'pointerdown' ? n : view).dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: px, clientY: py, bubbles: true, cancelable: true }));
  let i = 0; const run = () => { const s = steps[i++]; if (!s) return done(); if (s.wait) return setTimeout(run, s.wait); if (s.move) { x += s.move[0]; y += s.move[1]; } fire(s.t, s.id || 1, x, y); if (s.t === 'pointerup' && (s.id || 1) === 1) n.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); /* what the browser sends after a touch */ setTimeout(run, 16); }; run();
}), [sel, steps]);
const openMap = async (page) => { await go(page, '#/podesavanja/povezivanja'); await page.locator('.cn-tease').tap(); await page.locator('.cn-ov').waitFor(); await page.waitForTimeout(400); return '.cn-ov [data-cn="gem"]'; };
const cards = (page) => page.locator('.sheet.cn-sh').count();
await t('Povezivanja (touch phone): a pan that starts on a node opens nothing; a tap opens exactly one card; a second touch on another node while it is open leaves one card; a double-tap opens none and fits the map', { ...PHONE, hasTouch: true, isMobile: true }, async (page) => {
  const node = await openMap(page);
  await touch(page, node, [{ t: 'pointerdown' }, { t: 'pointermove', move: [30, 12] }, { t: 'pointermove', move: [30, 12] }, { t: 'pointerup' }, { wait: 600 }]);
  expect(await cards(page) === 0, 'a pan that starts on a node opens nothing');
  await touch(page, node, [{ t: 'pointerdown' }, { t: 'pointerdown', id: 2 }, { t: 'pointermove', id: 2, move: [20, 0] }, { t: 'pointerup', id: 2 }, { t: 'pointerup' }, { wait: 600 }]);
  expect(await cards(page) === 0, 'a two-finger gesture opens nothing');
  await touch(page, node, [{ t: 'pointerdown' }, { t: 'pointerup' }, { wait: 150 }, { t: 'pointerdown' }, { t: 'pointerup' }, { wait: 700 }]);
  expect(await cards(page) === 0, 'a double-tap on a node opens no card');
  await touch(page, node, [{ t: 'pointerdown' }, { t: 'pointerup' }, { wait: 800 }]);
  expect(await cards(page) === 1, 'a tap opens exactly one card');
  await page.evaluate(() => { const o = document.querySelector('.cn-ov [data-cn="msg"]'); o.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, pointerType: 'touch', bubbles: true })); document.querySelector('.cn-ov-view').dispatchEvent(new PointerEvent('pointerup', { pointerId: 3, pointerType: 'touch', bubbles: true })); o.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })); });
  await page.waitForTimeout(800);
  expect(await cards(page) === 1, 'touching another node while a card is open leaves exactly one card: ' + await cards(page));
});
