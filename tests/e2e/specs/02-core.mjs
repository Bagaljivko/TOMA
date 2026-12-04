// Core screens: render, rooms, palette, groups, data, phone, offline, privacy.
/* eslint-disable no-unused-vars */
import { t, expect, only, srv, browser, devices, chromium, ROOT, require, built, APP_DIR, DESK, PHONE, hash, errCount, realSheetHits, serve, createFakeDrive, installDrive, deviceInit, installGoogle, mkdtempSync, cpSync, writeFileSync, tmpdir, join, dirname, execSync } from '../lib.mjs';

await t('all screens render (desktop)', { ...DESK }, async (page) => {
  await page.goto(srv.base); await page.locator('.v-pregled .dash-hero').waitFor();
  for (const r of ['rute', 'grupe', 'sobe', 'podaci', 'podesavanja']) {
    await page.goto(srv.base + '#/' + r);
    await page.locator(`.v-${r} .vh h1`).waitFor();
  }
  await page.goto(srv.base + '#/rute');
  await page.locator('.vcard').first().waitFor();
  expect(await page.locator('.vcard').count() === 6, 'six vehicles');
  expect((await page.locator('.v-rute > .kpis .kpi.bad b').innerText()) === '2', 'two unserved');
  await page.locator('.leaflet-container').waitFor();
  expect(await page.locator('.pin').count() > 5, 'stop markers on map');
  await page.locator('.leaflet-container.has-basemap canvas.maplibregl-canvas').waitFor({ timeout: 10000 }); // Serbian-Latin vector base map
});

await t('rooms: drag & drop, live warnings, undo, context menu', { ...DESK }, async (page) => {
  await page.setViewportSize({ width: 1440, height: 1700 });
  await page.goto(srv.base + '#/sobe');
  await page.locator('.room').first().waitFor();
  expect(await errCount(page) === 2, 'starts with 2 errors');
  const chip = page.locator('[data-room="rm_vrh_213"] .pchip').first(); // the child whose family is in 302
  const target = page.locator('[data-room="rm_vrh_302"]');
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const a = await chip.boundingBox(), b = await target.boundingBox();
  await page.mouse.move(a.x + 20, a.y + a.height / 2); await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + 30, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(150);
  expect(await page.locator('[data-room="rm_vrh_302"] .pchip').count() === 5, 'child joined the family room');
  expect(await errCount(page) === 1, 'family reunited, 213 fixed; 302 now over capacity');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  expect(await errCount(page) === 2, 'undo restores');
  await page.locator('[data-room="rm_vrh_301"] .pchip').first().click({ button: 'right' });
  await page.locator('.ctx').waitFor();
  expect(await page.locator('.ctx-row').count() >= 3, 'menu items');
  await page.keyboard.press('Escape');
  await page.locator('[data-side=rules]').click();
  await page.locator('[data-rule="rul_capacity"] .switch').click(); await page.waitForTimeout(100);
  expect(await errCount(page) === 1, 'disabling a rule removes its warnings');
});

await t('palette, keyboard and language', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/rute');
  await page.locator('.vcard').first().waitFor();
  await page.keyboard.press('Control+k');
  await page.locator('[data-pal]').fill('Nordtek'); await page.keyboard.press('Enter');
  await hash(page, /#\/grupe\/grp_nord/);
  await page.locator('.sheet-back').waitFor({ state: 'detached' }); // palette fully closed (keys are ignored while a sheet is open)
  await page.keyboard.press('4'); await hash(page, /#\/sobe/);
  await page.keyboard.press('?'); await page.locator('.kbd-grid').waitFor(); await page.keyboard.press('Escape');
  await page.goto(srv.base + '#/podesavanja/izgled-i-jezik');
  await page.locator('[data-seg=lang] [data-v=en]').click();
  await page.locator('.nav-it[data-nav=rute]').filter({ hasText: 'Routes' }).waitFor();
  await page.reload();
  await page.locator('.nav-it[data-nav=rute]').filter({ hasText: 'Routes' }).waitFor();
});

await t('groups: edit passenger keeps who/when', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe/grp_por');
  await page.locator('.pax-tbl tbody tr[data-p]').first().click(); // traveler rows (family header rows sit between them)
  const first = page.locator('.pax-form [data-f=firstName]');
  await first.fill('Teodora');
  await page.locator('.pax-form .form-f .primary').click();
  await page.locator('.pax-tbl tbody tr[data-p]').first().filter({ hasText: 'Teodora' }).waitFor();
  expect(/Ana Jovanović/.test(await page.locator('.pax-form .meta').innerText()), 'updatedBy shown');
  await page.reload();
  await page.locator('.pax-tbl tbody tr[data-p]').first().filter({ hasText: 'Teodora' }).waitFor(); // persisted in IndexedDB
});

await t('data: CSV upload → review → import', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci');
  await page.locator('.hist tbody tr').first().waitFor();
  const before = await page.locator('.hist tbody tr').count();
  const csv = 'Ime;Prezime;Godine;Pol;Telefon;Polazište\nMarta;Ilić;31;Ž;+381 64 111 2222;Slavija\nNenad;Pavić;45;M;;Zemun\n';
  await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'novi.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await hash(page, /pregled/);
  await page.locator('.rv-tbl tbody tr').nth(1).waitFor();
  expect(await page.locator('.rv-tbl td.warn').count() === 1, 'missing phone flagged');
  await page.locator('[data-act=import]').click();
  await hash(page, /#\/podaci$/);
  await page.locator('.sheet .opt-kpis').waitFor();
  expect((await page.locator('.sheet .opt-kpis b').first().innerText()) === '3', 'two travelers + their new group created');
  await page.locator('.hist tbody tr').nth(before).waitFor({ state: 'attached' });
  expect(await page.locator('.hist tbody tr').count() === before + 1, 'history grows');
  await page.locator('.sheet .btn.primary').click(); // → Optimizuj with the new travelers
  await hash(page, /#\/rute$/);
  await page.locator('.sheet-back:not(.out) .opt-kpis').filter({ hasText: 'km' }).waitFor();
  await page.locator('.sheet-back:not(.out) [data-close]').click();
  await page.goto(srv.base + '#/grupe');
  await page.locator('.tix-row').filter({ hasText: 'novi.csv' }).waitFor(); // the import group is in Grupe
});

await t('phone: tabs, bottom sheet, tap → actions', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/rute');
  await page.locator('.psheet').waitFor();
  await page.locator('.psheet [data-tab=stops]').tap();
  await page.locator('.psheet .stop').first().waitFor();
  await page.locator('.nav-it[data-nav=sobe]').tap(); await hash(page, /#\/sobe/);
  await page.locator('.pchip').first().tap();
  await page.locator('.sheet .menu-list').waitFor();
  await page.locator('.sheet [data-close]').tap();
  await page.locator('.nav-it[data-nav=grupe]').tap();
  await page.locator('.tix-row').first().tap();
  await page.locator('.v-grupe.has-detail .prow').first().waitFor();
  await page.locator('.v-grupe [data-act=back]').tap();
  await page.locator('.v-grupe.ov .trip-strip').waitFor();
});

await t('installable + works offline after first visit', { ...DESK, sw: true }, async (page, ctx) => {
  await page.goto(srv.base);
  const man = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  expect(man.display === 'standalone' && man.icons.some((i) => i.purpose === 'maskable'), 'manifest');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => page.reload());
  await page.waitForFunction(async () => (await caches.keys()).some((k) => k.startsWith('toma-v')));
  await ctx.setOffline(true);
  await page.reload();
  await page.locator('.dash-hero').waitFor(); // the dashboard, offline
  await page.goto(srv.base + '#/rute'); await page.locator('.vcard').first().waitFor();
  await page.goto(srv.base + '#/sobe'); await page.locator('.room').first().waitFor();
});

await t('privacy policy: own page, both languages, linked from Settings → About, offline', { ...DESK, sw: true }, async (page, ctx) => {
  await page.goto(srv.base + 'privacy.html?lang=en');
  await page.locator('article[lang=en] h1').filter({ hasText: 'Privacy policy' }).waitFor();
  expect(!(await page.locator('article[lang^=sr]').isVisible()), 'only English shown');
  expect(/mailto:/.test(await page.locator('article[lang=en] a[href^=mailto]').getAttribute('href')), 'contact email');
  await page.goto(srv.base + 'privacy.html?lang=sr');
  await page.locator('article[lang^=sr] h1').filter({ hasText: 'Politika privatnosti' }).waitFor();
  // follows the app language when no ?lang
  await page.goto(srv.base + '#/podesavanja/izgled-i-jezik');
  await page.locator('[data-seg=lang] [data-v=en]').click();
  await page.goto(srv.base + '#/podesavanja'); await page.locator('.about-link').click(); // Settings → About
  const href = await page.locator('[data-privacy]').getAttribute('href');
  expect(href === 'privacy.html?lang=en', 'settings link carries the app language');
  await page.goto(srv.base + 'privacy.html');
  await page.locator('article[lang=en] h1').waitFor();
  // service worker must serve the policy itself, not the app — also offline
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => (await caches.keys()).some((k) => k.startsWith('toma-v')));
  await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
  await ctx.setOffline(true);
  await page.reload();
  await page.locator('article[lang=en] h1').filter({ hasText: 'Privacy policy' }).waitFor();
  expect(!(await page.locator('#shell').count()), 'not the app shell');
});
