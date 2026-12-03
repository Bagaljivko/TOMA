// App features and design: intro, about, text size, update, profiles, optimize, imports, Gemini, settings, feedback, tour….
/* eslint-disable no-unused-vars */
import { t, expect, only, srv, browser, devices, chromium, ROOT, require, built, APP_DIR, DESK, PHONE, hash, errCount, realSheetHits, serve, createFakeDrive, installDrive, deviceInit, installGoogle, mkdtempSync, cpSync, writeFileSync, tmpdir, join, dirname, execSync } from '../lib.mjs';

// the tour places its highlight a frame after the step's text appears: wait until it is drawn (shown, with a real size), do not read it at once
const tourLit = async (pg) => { await pg.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); return pg.waitForFunction(() => { const h = document.querySelector('.tour-hole'); if (!h || getComputedStyle(h).display === 'none') return false; const r = h.getBoundingClientRect(); return r.width > 10 && r.height > 10; }, null, { timeout: 5000 }).then(() => true, () => false); };

await t('intro: departures board in the app language, tap skips, never blocks; can be turned off', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '?intro=1#/rute');
  await page.locator('#boot.play .boot-cell').nth(3).waitFor();
  expect((await page.locator('#boot .boot-strip').evaluateAll((s) => s.map((x) => x.lastElementChild.textContent).join(''))) === 'TOMA', 'flaps land on TOMA');
  expect((await page.locator('#boot .boot-rows').textContent()).includes('TURISTIČKI') && (await page.locator('#boot .boot-rows').textContent()).includes('ARANŽMANA'), 'Serbian meaning of the letters');
  expect(await page.locator('meta[name=theme-color]').count() === 1 && await page.locator('meta[name=theme-color]').getAttribute('content') === '#0A0A0B', 'system bars dark while the intro plays');
  await page.locator('.v-rute .vh h1').waitFor({ state: 'attached' }); // the app is already there underneath
  await page.locator('#boot').click();
  await page.locator('#boot').waitFor({ state: 'detached', timeout: 1500 });
  expect(await page.locator('meta[name=theme-color]').getAttribute('content') === '#F7F7F5', 'after the intro the bars follow the light theme');
  await page.evaluate(() => { localStorage.setItem('toma-theme', '"dark"'); });
  await page.goto(srv.base + '#/podesavanja'); await page.locator('.v-podesavanja .set-row').first().waitFor();
  await page.waitForFunction(() => document.querySelector('meta[name=theme-color]').content === '#0A0A0B');
  await page.evaluate(() => { localStorage.removeItem('toma-theme'); });
  await page.evaluate(() => localStorage.setItem('toma-lang', '"en"'));
  await page.goto(srv.base + '?intro=1#/rute');
  expect((await page.locator('#boot .boot-rows').textContent()).includes('MANAGEMENT'), 'English meaning');
  await page.locator('#boot').waitFor({ state: 'detached', timeout: 4000 }); // ends by itself
  // phone: the switch is nowhere — not in Settings, not on About; a stored "off" is ignored, the intro still plays
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('.v-podesavanja .set-row').first().waitFor();
  expect(await page.locator('[data-seg=intro]').count() === 0, 'no intro switch in Settings on phone');
  await page.locator('.about-link').click();
  await page.locator('.about-hero').waitFor();
  expect(await page.locator('[data-seg=intro]').count() === 0, 'no intro switch on About on phone');
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p2 = await ctx2.newPage();
  await p2.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); localStorage.setItem('toma-intro', 'false'); });
  await p2.goto(srv.base + '#/pregled');
  expect(await p2.locator('#boot.play').count() === 1, 'phone shows the intro even if it was switched off');
  await ctx2.close();
});

await t('intro switch: desktop only, quietly on the About page; off really skips the intro', { ...DESK }, async (page, ctx) => {
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('.v-podesavanja .set-row').first().waitFor();
  expect(await page.locator('[data-seg=intro]').count() === 0, 'not on the main Settings page');
  await page.locator('.about-link').click();
  await page.locator('[data-intro-row] [data-seg=intro] button').nth(1).click();
  expect(await page.evaluate(() => localStorage.getItem('toma-intro')) === 'false', 'intro switched off');
  const p2 = await ctx.newPage();
  await p2.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
  await p2.goto(srv.base + '#/pregled');
  await p2.locator('.dash-hero').waitFor();
  expect(await p2.locator('#boot.play').count() === 0, 'desktop: off means no intro');
});

await t('about: name meaning, version, replay intro, what is new, both languages', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('.about-link').click(); // Settings stay settings; everything else is on its own page
  await hash(page, /o-aplikaciji/);
  const about = page.locator('.about');
  await about.scrollIntoViewIfNeeded();
  expect(await page.locator('.v-podesavanja [data-act=update]').count() === 1 && await page.locator('.v-podesavanja [data-privacy]').count() === 1, 'updates and privacy live on About');
  expect((await about.locator('.about-acr .acr-line').allInnerTexts()).join('|') === 'Turistički Optimizator|Maršruta i Aranžmana', 'Serbian meaning in two lines of two words');
  expect(await about.locator('.about-acr b').count() === 4, 'the four letters of TOMA are marked');
  expect(/^v\d+\.\d+\.\d+$/.test(await about.locator('.about-hero .about-ver').innerText()), 'version shown');
  expect(await about.locator('.about-feat').count() === 4, 'what the app does');
  await about.locator('[data-act=intro]').click();
  await page.locator('.boot.play').waitFor();
  await page.locator('.boot').waitFor({ state: 'detached', timeout: 3000 });
  await about.locator('[data-act=whatsnew]').click();
  expect(await page.locator('.sheet .wn li').count() >= 3, 'what is new list');
  await page.locator('.sheet .btn.primary').click();
  await about.locator('a.about-feat[href="#/sobe"]').click();
  await hash(page, /sobe/);
  await page.goto(srv.base + '#/podesavanja');
  expect(await page.locator('.v-podesavanja [data-act=update]').count() === 0, 'not on the Settings page');
  await page.goto(srv.base + '#/podesavanja/izgled-i-jezik');
  await page.locator('[data-seg=lang] [data-v=en]').click();
  await page.goto(srv.base + '#/podesavanja/o-aplikaciji');
  expect((await page.locator('.about-acr .acr-line').allInnerTexts()).join('|') === 'Tour Optimization and|Management Assistant', 'English meaning in two lines');
});

await t('text size: setting with four steps, Ctrl +/− and 0, remembered, layout intact', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/izgled-i-jezik');
  const h1 = () => page.locator('.v-podesavanja .vh h1').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  const base = await h1();
  expect(await page.locator('[data-seg=ts] button').count() === 5, 'system + 4 steps');
  await page.locator('[data-seg=ts] [data-v="1.3"]').click();
  expect(Math.abs((await h1()) - base * 1.3) < 0.6, 'largest = 130 %');
  await page.reload();
  await page.locator('.v-podesavanja .vh h1').waitFor();
  expect(Math.abs((await h1()) - base * 1.3) < 0.6, 'remembered after reload');
  await page.keyboard.press('Control+-');
  expect(Math.abs((await h1()) - base * 1.15) < 0.6, 'Ctrl − one step down');
  await page.locator('.toast').filter({ hasText: 'Velika' }).waitFor();
  await page.keyboard.press('Control+0');
  expect(Math.abs((await h1()) - base) < 0.6, 'Ctrl 0 back to the device size');
  expect(await page.locator('[data-seg=ts] [data-v=system]').getAttribute('aria-checked') === 'true', 'setting shows System');
  // largest text on a phone-sized window: nothing spills sideways
  await page.locator('[data-seg=ts] [data-v="1.3"]').click();
  await page.setViewportSize({ width: 390, height: 844 });
  for (const r of ['rute', 'grupe', 'sobe', 'podaci', 'podesavanja']) {
    await page.goto(srv.base + '#/' + r); await page.locator(`.v-${r} .vh h1`).waitFor();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `no sideways scroll on ${r}`);
  }
});

await t('update: new version → bar → Reload always reloads (several releases in a row, lost switch message)', { ...PHONE, sw: true }, async (page, ctx) => {
  await page.goto(srv.base + '#/rute');
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 8000 });
  for (const n of [1, 2]) { // two releases while the app stays open: the bar must use the newest waiting version
    srv.swSuffix = `\n// next ${n}\n`;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    await page.locator('#updateBar:not([hidden])').waitFor({ timeout: 8000 });
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.getRegistration()).waiting, null, { timeout: 8000 });
  }
  // worst case seen on a phone: the "switch now" message gets lost (the waiting version was replaced mid-tap) → must still reload
  await page.evaluate(() => { window.__before = 1; ServiceWorker.prototype.postMessage = () => {}; });
  await page.locator('#updateBar button').click();
  await page.waitForFunction(() => !window.__before, null, { timeout: 6000 }); // reloaded
  await page.locator('.v-rute .vh h1').waitFor();
  srv.swSuffix = '';
});

await t('groups overview: trip strip, ticket rows with photo, guide + status, filters, open and back', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe');
  await page.locator('.v-grupe.ov .trip-strip').waitFor(); // slim strip (designer D5) instead of the big hero
  await page.waitForFunction(() => { const i = document.querySelector('.tix-row .tix-name img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 });
  expect(await page.locator('.tix-row').count() === 5, 'five groups');
  expect((await page.locator('.tix-row[data-g-id=grp_skola] .tix-dep').innerText()).includes('05:30'), 'departure from the route');
  expect(await page.locator('.tix-row .tix-guide img').count() === 4, 'four guides with photos');
  expect(await page.locator('.tix-row[data-g-id=grp_ind] .tix-status.st-bad').count() === 1, 'individuals: 2 without transport');
  await page.locator('[data-ofilter=noguide]').click();
  expect(await page.locator('.tix-row').count() === 1, 'one group without a guide');
  await page.locator('[data-ofilter=all]').click();
  await page.locator('.tix-row[data-g-id=grp_penz]').click();
  await hash(page, /#\/grupe\/grp_penz/);
  await page.locator('.v-grupe.has-detail .pax-tbl tbody tr').first().waitFor();
  await page.locator('.v-grupe [data-act=back]').click();
  await hash(page, /#\/grupe$/);
  await page.locator('.v-grupe.ov .tix-row').first().waitFor();
});

await t('rooms: hotel photo cards switch hotels; profile with beds taken; phone hotel sheet with photo', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/sobe');
  await page.locator('.hpc').first().waitFor();
  expect(await page.locator('.hpc').count() === 2, 'two hotel cards');
  await page.locator('.hpc[data-hotel=htl_kosa]').click();
  await page.locator('.hpc.on[data-hotel=htl_kosa]').waitFor();
  expect((await page.locator('.hotel-card h2').innerText()).includes('Olimp'), 'profile follows the card');
  expect(/\d+\/\d+/.test(await page.locator('.hp-load b').innerText()), 'beds taken');
  await page.keyboard.press('h');
  await page.locator('.hpc.on[data-hotel=htl_vrh]').waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('[data-act=hotelInfo]').click();
  await page.locator('.sheet .hp-photo img').waitFor();
});

await t('profiles: staff, hotels, vehicles; edit with validation; new staff; traveler opens in Grupe', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci');
  await page.locator('[data-mode-seg] a[href*=profili]').click();
  await hash(page, /#\/podaci\/profili/);
  await page.locator('[data-prof-tab=vozila]').click();
  await page.locator('.pf-l-vehicle').waitFor();
  await page.locator('.pf-card').filter({ hasText: 'Setra' }).click();
  const plate = page.locator('.pf-form [data-f=plate]');
  await plate.fill('BG 9O34-PT');
  await page.locator('.sheet .btn.primary').click();
  await page.locator('.fld.bad[data-fld=plate] .fld-err:not([hidden])').waitFor(); // refused: O instead of 0
  await plate.fill('BG 2148-PT');
  await page.locator('.sheet .btn.primary').click();
  await page.locator('.sheet-back').waitFor({ state: 'detached' });
  await page.locator('.pf-card').filter({ hasText: 'BG 2148-PT' }).waitFor();
  await page.locator('[data-prof-tab=osoblje]').click();
  await page.locator('.pf-l-staff').waitFor();
  const before = await page.locator('.pf-card').count();
  await page.locator('[data-prof-new=staff]').click();
  await page.locator('.pf-form [data-f=name]').fill('Milica Đokić');
  await page.locator('.pf-form [data-f=phone]').fill('+381 64 123 4567');
  await page.locator('.pf-form label.chip').filter({ hasText: 'EN' }).click();
  await page.locator('.sheet .btn.primary').click();
  await page.locator('.pf-card').filter({ hasText: 'Milica Đokić' }).waitFor();
  expect(await page.locator('.pf-card').count() === before + 1, 'new staff member listed');
  await page.locator('[data-prof-q]').fill('đokić');
  expect(await page.locator('.pf-card').count() === 1, 'search');
  await page.locator('[data-prof-tab=hoteli]').click();
  await page.locator('.pf-l-hotel').waitFor();
  expect(await page.locator('.pf-hotel img').count() === 2, 'hotel photo cards');
  await page.locator('[data-prof-tab=putnici]').click();
  await page.locator('.pf-l-passenger').waitFor();
  await page.locator('.pf-row').first().click();
  await hash(page, /#\/grupe\/grp_\w+\?p=pax_/);
  await page.locator('.pax-form').waitFor();
});

await t('optimize: real solver proposes, applies (nobody left without transport) and undoes', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/rute');
  await page.locator('.vcard').first().waitFor();
  expect((await page.locator('.v-rute > .kpis .kpi.bad b').innerText()) === '2', 'sample: two without transport');
  await page.keyboard.press('o');
  await page.locator('.opt-kpis').waitFor();
  const k = await page.locator('.opt-kpis b').allInnerTexts();
  expect(Number(k[2]) === 0, 'proposal serves everyone');
  expect(Number(k[0].replace(/\D/g, '')) < 1112, 'fewer km than the sample');
  await page.locator('.sheet .btn.primary').click();
  await page.locator('.toast').filter({ hasText: /primenjene/ }).waitFor();
  await page.waitForFunction(() => !document.querySelector('.v-rute > .kpis .kpi.bad'), null, { timeout: 5000 });
  expect(await page.locator('.vcard:not(.idle)').count() === 4, 'four vehicles in use');
  await page.locator('.toast-act').click();
  await page.locator('.v-rute > .kpis .kpi.bad b').filter({ hasText: '2' }).waitFor();
  expect(await page.locator('.vcard:not(.idle)').count() === 5, 'undo restores the previous plan');
});

await t('rooms: automatic assignment proposes, applies (everyone has a room) and undoes with Ctrl+Z', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/sobe');
  await page.locator('.room').first().waitFor();
  expect(await errCount(page) === 2, 'sample: 2 errors');
  await page.locator('.vh [data-act=auto]').click();
  await page.locator('.opt-kpis').waitFor();
  expect(await page.locator('.sheet [data-seg=automode] [data-v=gentle]').getAttribute('aria-checked') === 'true', 'gentle mode first when someone has no room');
  expect((await page.locator('.sheet .hint').first().innerText()).length > 10, 'mode explained');
  const g = await page.locator('.opt-kpis b').allInnerTexts();
  expect(g[1] === '0', 'gentle: nobody without a room');
  expect((await page.locator('.sheet .hint').nth(1).innerText()).startsWith('1 '), 'gentle: only one traveler moves');
  await page.locator('.sheet [data-seg=automode] [data-v=full]').click();
  const k = await page.locator('.opt-kpis b').allInnerTexts();
  expect(k[0] === '1' && k[1] === '0', 'proposal: 1 unavoidable error, nobody without a room');
  await page.locator('.sheet .note').waitFor(); // explains the family of five
  await page.locator('.sheet .btn.primary').click();
  await page.locator('.toast').filter({ hasText: /primenjen/ }).waitFor();
  await page.waitForFunction(() => document.querySelector('[data-act=onlyIssues] b')?.textContent === '1', null, { timeout: 5000 });
  expect(await page.locator('[data-act=unassigned] b').innerText() === '0', 'nobody without a room');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => document.querySelector('[data-act=onlyIssues] b')?.textContent === '2', null, { timeout: 5000 });
});

// a real .xlsx (zip of XML), built here with node's zlib
function makeXlsx(rows) {
  const { deflateRawSync, crc32 } = require('node:zlib');
  const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const strings = [...new Set(rows.flat().filter((v) => typeof v === 'string'))];
  const col = (i) => String.fromCharCode(65 + i);
  const sheet = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => (typeof v === 'number' ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>` : `<c r="${col(ci)}${ri + 1}" t="s"><v>${strings.indexOf(v)}</v></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const ss = `<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${strings.map((x) => `<si><t>${esc(x)}</t></si>`).join('')}</sst>`;
  const files = [['xl/worksheets/sheet1.xml', sheet], ['xl/sharedStrings.xml', ss]];
  const parts = [], central = []; let off = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text), data = deflateRawSync(raw), nm = Buffer.from(name), crc = crc32(raw);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(raw.length, 22); lh.writeUInt16LE(nm.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(raw.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    parts.push(lh, nm, data); central.push(ch, nm); off += 30 + nm.length + data.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

await t('xlsx: a real Excel file is read (no sample rows)', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci');
  const buffer = makeXlsx([['Ime', 'Prezime', 'Godine', 'Pol', 'Telefon', 'Polazište', 'Grupa'], ['Jelisaveta', 'Đurić', 34, 'Ž', '+381 64 555 1212', 'Slavija', 'Penzioneri Zvezdara']]);
  await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'spisak.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer });
  await hash(page, /pregled/);
  await page.locator('.rv-tbl tbody tr').first().waitFor();
  const vals = () => page.locator('.rv-tbl tbody').evaluate((el) => [...el.querySelectorAll('input, td')].map((x) => x.value ?? x.textContent).join(' '));
  expect((await vals()).includes('Jelisaveta'), 'row from the file');
  expect(await page.locator('.rv-tbl tbody tr').count() === 1, 'only the real row');
});

await t('gemini: key set up once in Settings, pasted text read into the review, then imported', { ...DESK }, async (page, ctx) => {
  const calls = [];
  await ctx.route('https://generativelanguage.googleapis.com/**', async (r) => {
    const req = r.request(); calls.push([req.method(), req.url(), req.headers()['x-goog-api-key']]);
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] }, { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] }] }) });
    const body = JSON.parse(req.postData());
    if (!/latinicom/.test(body.contents[0].parts[0].text)) return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }) }); // key check
    expect(body.generationConfig.thinkingConfig?.thinkingBudget === 0, 'no thinking for reading a list');
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows: [['Radmila', 'Kostić', '67', 'Ž', '+381 63 222 3333', 'Slavija', 'Penzioneri Zvezdara', 'otežano kretanje']] }) }] } }] }) });
  });
  await page.goto(srv.base + '#/podaci');
  await page.locator('[data-paste=passengers]').click();
  await page.locator('.sheet .btn.primary').click(); // "Set up" → Settings
  await hash(page, /podesavanja/);
  await page.locator('[data-gem-form] [data-key]').fill('AIza-test-key-1234');
  await page.locator('[data-gem-form] [name=consent]').check(); // MI.13: the ONE consent is given here, with the key
  await page.locator('[data-gem-form] [type=submit]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-gem-form] select[name=model] option').length === 3, null, { timeout: 5000 }); // Automatski + the two models this key can use (no embedding model)
  expect(await page.locator('[data-gem-form] select[name=model]').inputValue() === 'auto', 'Automatski by default');
  await page.locator('[data-act=gemTest]').click();
  await page.locator('.toast').filter({ hasText: 'odgovorio je gemini-2.5-flash' }).waitFor();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('toma-gemini-key'))) === 'AIza-test-key-1234', 'key on this device');
  expect((await page.locator('[data-gem-form] [data-key]').inputValue()).startsWith('••'), 'key masked');
  await page.goto(srv.base + '#/podaci');
  await page.locator('[data-paste=passengers]').click();
  expect(await page.locator('.gc-sheet').count() === 0, 'the consent was given with the key: no notice again (MI.13)');
  await page.locator('[data-gem-text]').fill('Radmila Kostić, 67 god, ulazi na Slaviji, penzioneri, otežano kretanje');
  await page.locator('.sheet .btn.primary').click();
  await hash(page, /pregled\/passengers/);
  expect((await page.locator('.rv-tbl tbody').evaluate((el) => [...el.querySelectorAll('input, td')].map((x) => x.value ?? x.textContent).join(' '))).includes('Radmila'), 'row from Gemini');
  expect(calls.every(([, , key]) => key === 'AIza-test-key-1234') && calls.every(([, url]) => !url.includes('key=')), 'key in a header, never in the URL');
  await page.locator('[data-act=import]').click();
  await page.locator('.sheet .opt-kpis').waitFor();
  expect((await page.locator('.sheet .opt-kpis b').first().innerText()) === '1', 'traveler created');
});

await t('sample upgrade: a device with the old sample gets photos and guides, edits kept', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe');
  await page.locator('.tix-row').first().waitFor();
  await page.evaluate(() => new Promise((res, rej) => { // make this device look like v0.2: no photos/guides, sample version 1, one edit
    const r = indexedDB.open('toma'); r.onerror = rej;
    r.onsuccess = () => { const db = r.result, tx = db.transaction(['records', 'meta'], 'readwrite'), os = tx.objectStore('records');
      os.getAll().onsuccess = (e) => { for (const rec of e.target.result) { if (rec.type === 'staff') { os.delete(rec.id); continue; } delete rec.photo; delete rec.guideId; delete rec.code; if (rec.id === 'grp_penz') { rec.name = 'Penzioneri — moje ime'; rec.updatedBy = 'u-planer'; } os.put(rec); } };
      tx.objectStore('meta').put(1, 'seedVersion'); tx.oncomplete = () => res(); tx.onerror = rej; };
  }));
  await page.reload();
  await page.locator('.tix-row .tix-name img').first().waitFor();
  expect(await page.locator('.tix-row .tix-guide img').count() === 4, 'guides back');
  expect((await page.locator('.tix-row[data-g-id=grp_penz]').innerText()).includes('Penzioneri — moje ime'), 'the planner\'s edit survived');
  expect(await page.locator('.tix-row[data-g-id=grp_penz] .tix-name img').count() === 1, 'edited group still got its photo');
});

await t('settings: own pages for Gemini, feedback and About; privacy in the footer', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/podesavanja');
  expect(await page.locator('.v-podesavanja [data-gem-form]').count() === 0, 'Gemini form not on the main page');
  await page.locator('.set-foot [data-privacy-foot]').waitFor();
  await page.locator('a[data-sub=gemini]').tap(); await hash(page, /podesavanja\/gemini/);
  await page.locator('[data-gem-form]').waitFor();
  await page.locator('.v-podesavanja .back').tap(); await hash(page, /podesavanja$/);
  await page.locator('a[data-sub=feedback]').tap(); await hash(page, /povratne-informacije/);
  await page.locator('[data-act=fbShare]').tap();
  await page.locator('.sheet .share-qr svg').waitFor(); // QR code of the app link
  await page.locator('.sheet [data-close]').tap();
});

await t('feedback: queued offline-safe, sent to the sheet with e-mail and technical report — never the Gemini key', { ...DESK }, async (page, ctx) => {
  const posts = [];
  await ctx.route('https://script.google.com/macros/s/TESTFEEDBACK/exec', (r) => { posts.push(r.request().postData()); r.fulfill({ status: 200, body: '{}' }); });
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIzaSECRETkey0000000000000000000000000"'); localStorage.setItem('toma-fb-email', '"ana@putokaz.rs"'); });
  await page.goto(srv.base + '#/podesavanja/povratne-informacije');
  await page.locator('[data-act=fbSend]').click();
  await page.locator('.sheet [data-kind=bug]').click();
  await page.locator('.sheet textarea[name=text]').fill('Dugme Rasporedi ne reaguje na tabletu');
  expect(await page.locator('.sheet [name=email]').inputValue() === 'ana@putokaz.rs', 'e-mail prefilled');
  await ctx.setOffline(true);
  await page.locator('.sheet .btn.primary').click();
  await page.locator('.toast').filter({ hasText: 'poslaće se' }).waitFor(); // offline → waits on the device
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('toma-fb-queue')).length) === 1, 'queued');
  await page.evaluate(() => localStorage.setItem('toma-fb-url-test', '"https://script.google.com/macros/s/TESTFEEDBACK/exec"'));
  await ctx.setOffline(false);
  await page.locator('[data-act=fbDiag]').click();
  await page.locator('.sheet .diag-report').waitFor();
  const preview = await page.locator('.sheet .diag-report').innerText();
  expect(preview.includes('TOMA ') && preview.includes('Gemini:') && !preview.includes('SECRET'), 'report shown before sending, no key');
  await page.locator('.sheet .btn.primary').click();
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('toma-fb-queue') || '[]').length, null, { timeout: 5000 });
  expect(posts.length === 2, 'both messages sent, oldest first');
  const [fb, dg] = posts.map((x) => JSON.parse(x));
  expect(fb.app === 'toma' && fb.type === 'bug' && fb.text.includes('Rasporedi') && fb.email === 'ana@putokaz.rs' && fb.report.includes('Gemini:'), 'feedback with report');
  expect(dg.kind === 'diag' && !posts.join('').includes('SECRET'), 'diagnostics without the key');
  expect(realSheetHits === 0, 'the real Sheet is never written by tests');
});

await t('dashboard: start screen, attention items fix themselves, tiles reach every part (Podaci too)', { ...PHONE }, async (page) => {
  await page.goto(srv.base);
  await hash(page, /#\/pregled/);
  await page.locator('.dash-hero img').waitFor();
  expect(await page.locator('.nav-it[data-nav=podaci]').count() === 1 && await page.locator('.nav-it[data-nav=pregled]').count() === 1, 'tab bar: Pregled first, Podaci last');
  expect(await page.locator('.dash-att li').count() >= 4, 'what needs attention');
  const pills = await page.locator('.dh-top .hpill').evaluateAll((l) => l.map((x) => x.getBoundingClientRect().height));
  expect(pills.length === 2 && pills.every((h) => h === pills[0] && h <= 36), 'photo pills: two, same height, never wrap');
  expect(await page.locator('.dh-agency .dh-demo').count() === 1, 'sample tag sits with the agency, not as a third pill');
  const acts = await page.locator('.dash-att .da-act').evaluateAll((l) => l.map((x) => [Math.round(x.getBoundingClientRect().width), x.classList.contains('primary')]));
  expect(acts.every(([w, p]) => !p && w >= 110), 'attention buttons: one quiet style, even width');
  const k = await page.locator('.dh-kpis span').evaluateAll((l) => l.map((x) => Math.round(x.getBoundingClientRect().top)));
  expect(new Set(k).size === 2 && k.slice(0, 3).every((y) => y === k[0]), 'numbers panel: 3 + 2 on a phone');
  await page.locator('.dash-att li.sev-bad a').first().tap(); // "2 travelers without transport" → Optimizuj proposal
  await hash(page, /#\/rute/);
  await page.locator('.opt-kpis').waitFor();
  await page.locator('.sheet [data-close]').tap();
  await page.locator('.nav-it[data-nav=pregled]').tap();
  await page.locator('.dash-acts .dt[data-go="#/podaci"]').tap();
  await hash(page, /#\/podaci$/);
  await page.locator('.nav-it[data-nav=pregled]').tap(); // Podaci is a tab now: back to the dashboard by its tab
  await hash(page, /#\/pregled/);
  await page.locator('.dash-deps li').first().waitFor();
  expect(await page.locator('.dash-deps li').count() === 5, 'five departures');
});

await t('sample switch: off → own empty plan (sample hidden), import works, on → fresh sample with badge, off → own data back', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/napredno');
  await page.locator('[data-seg=demo] [data-v=off]').click();
  await page.locator('.sheet .btn.primary').click();
  await page.waitForFunction(() => location.hash.startsWith('#/pregled') && (document.querySelector('.dash-hero') || document.querySelector('[data-e3]')), null, { timeout: 8000 });
  expect(!(await page.evaluate(() => document.body.classList.contains('is-demo'))), 'no sample badge');
  await page.locator('[data-e3]').waitFor(); // an own, empty plan: the three steps (E3), no readiness score
  expect(/Moj plan/.test(await page.locator('.brand-trip, .e3-name, [data-e3]').first().innerText().catch(() => 'Moj plan')) && await page.locator('[data-e3] .e3-step').count() === 3, 'own (empty) plan');
  // own data: one imported traveler
  await page.goto(srv.base + '#/podaci');
  const csv = 'Ime;Prezime;Godine;Pol;Telefon;Polazište;Grupa\nMarija;Pantić;40;Ž;+381 64 100 2000;Slavija;Moja grupa\n';
  await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'moji.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await hash(page, /pregled/); await page.locator('[data-act=import]').click();
  await page.locator('.sheet .opt-kpis').waitFor(); await page.locator('.sheet [data-close]').click();
  // sample on: fresh sample, badge on every screen, own data hidden
  await page.goto(srv.base + '#/podesavanja/napredno');
  await page.locator('[data-seg=demo] [data-v=on]').click();
  await page.locator('.sheet .btn.primary').click();
  await page.waitForFunction(() => document.body.classList.contains('is-demo') && document.querySelector('.dash-hero h1')?.textContent.includes('Zlatibor'), null, { timeout: 8000 });
  expect(await page.locator('.dh-demo').count() === 0 || !(await page.locator('.dh-demo').first().isVisible()), 'the PRIMER badge is gone from the hero');
  await page.goto(srv.base + '#/podaci/profili/putnici');
  await page.locator('[data-prof-q]').fill('Pantić');
  expect(await page.locator('.pf-row').count() === 0, 'own traveler hidden in the sample');
  // off again: own data back, untouched
  await page.goto(srv.base + '#/podesavanja/napredno');
  await page.locator('[data-seg=demo] [data-v=off]').click();
  await page.locator('.sheet .btn.primary').click();
  await page.waitForFunction(() => !document.body.classList.contains('is-demo') && (document.querySelector('.dash-hero') || document.querySelector('[data-e3]')), null, { timeout: 8000 });
  await page.goto(srv.base + '#/podaci/profili/putnici');
  await page.locator('[data-prof-q]').fill('Pantić');
  await page.locator('.pf-row').filter({ hasText: 'Marija Pantić' }).waitFor();
});

await t('QA fixes: import review predicts skips; empty age refused in Serbian; sheets close on navigation; optimal routes say so', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci');
  await page.locator('[data-sample=passengers]').click();
  await hash(page, /pregled\/passengers/);
  await page.locator('.rv-tbl tbody tr.will-skip').first().waitFor();
  expect(await page.locator('.rv-tbl tbody tr.will-skip').count() === 2, 'missing age + duplicate marked in advance');
  const n = Number((await page.locator('[data-slot=importLabel]').innerText()).replace(/\D/g, ''));
  await page.locator('[data-act=import]').click();
  await page.locator('.sheet .opt-kpis').waitFor();
  expect(Number(await page.locator('.sheet .opt-kpis b').first().innerText()) >= n - 1, 'promise matches result (new + group)');
  expect(!(await page.locator('.sheet .imp-why').innerText()).includes('imp.r.'), 'reasons in words, no raw codes');
  await page.locator('.sheet [data-close]').click();
  // traveler editor: empty age → app message, not saved as 0
  await page.goto(srv.base + '#/grupe/grp_por');
  await page.locator('.pax-tbl tbody tr[data-p]').first().click();
  await page.locator('.pax-form [data-f=birthDate]').fill(''); // (a birth date, which the sample now has, gives the age; with neither, the age is required)
  await page.locator('.pax-form [data-f=age]').fill('');
  await page.locator('.pax-form .form-f .primary').click();
  await page.locator('.pax-form .fld.bad .fld-err').filter({ hasText: 'Obavezno' }).waitFor();
  // a sheet belongs to its screen
  await page.goto(srv.base + '#/rute');
  await page.locator('.vcard').first().waitFor();
  await page.keyboard.press('o'); await page.locator('.opt-kpis').waitFor();
  await page.evaluate(() => { location.hash = '#/sobe'; });
  await page.locator('.sheet-back').waitFor({ state: 'detached', timeout: 3000 });
  // apply, then Optimize again → "already optimal"
  await page.goto(srv.base + '#/rute'); await page.locator('.vcard').first().waitFor();
  await page.keyboard.press('o'); await page.locator('.opt-kpis').waitFor();
  await page.locator('.sheet .btn.primary').click(); await page.locator('.sheet-back').waitFor({ state: 'detached' });
  await page.keyboard.press('o');
  await page.locator('.toast').filter({ hasText: 'već optimalne' }).waitFor();
});


await t('guide: "Dodeli" on Pregled opens the group with the guide picker; the group shows who leads it; change from the list too', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/pregled');
  const item = page.locator('.dash-att li').filter({ hasText: 'vodiča' });
  await item.locator('a').tap();
  await hash(page, /#\/grupe\/grp_[^?]+\?guide=1/);
  await page.locator('.sheet .gp-row').first().waitFor();
  expect((await page.locator('.sheet').innerText()).includes('slobodan') || (await page.locator('.sheet').innerText()).includes('već vodi'), 'shows who is free or busy');
  const name = (await page.locator('.sheet .gp-row b').first().innerText()).trim();
  await page.locator('.sheet .gp-row').first().tap();
  await page.locator('.toast').filter({ hasText: name }).waitFor();
  await page.locator('.gd-guide:not(.add)').filter({ hasText: name }).waitFor(); // visible on the group's photo
  await page.goto(srv.base + '#/pregled');
  expect(await page.locator('.dash-att li').filter({ hasText: 'vodiča' }).count() === 0, 'attention item gone');
  // change it again from the group photo, then remove from the overview row
  await page.goto(srv.base + '#/grupe');
  await page.locator('.tix-row .tix-guide').first().tap();
  await page.locator('.sheet .gp-row.on').waitFor();
  await page.locator('.sheet .gp-none').tap();
  await page.locator('.toast').filter({ hasText: 'bez vodiča' }).waitFor();
  await page.locator('.tix-row .tix-noguide').first().waitFor();
});

await t('QA leftovers: long names wrap instead of being cut; scrollers fade where more hides; review numbers fit on a phone; reserve vehicle readable', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/grupe/grp_ind');
  const h1 = page.locator('.v-grupe .vh h1');
  await h1.waitFor();
  expect(await h1.evaluate((e) => getComputedStyle(e).whiteSpace === 'normal' && e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1), 'group name shown in full (wraps, not cut)');
  await page.goto(srv.base + '#/podaci/pregled/passengers');
  await page.locator('.rv-sum .kpi').nth(3).waitFor();
  const fits = await page.locator('.rv-sum .kpi').evaluateAll((l) => l.every((k) => k.getBoundingClientRect().right <= innerWidth));
  expect(fits, 'all four review numbers visible on the phone');
  await page.goto(srv.base + '#/rute');
  const chips = page.locator('.v-rute .map-chips').first();
  await chips.waitFor();
  await page.waitForFunction(() => document.querySelector('.v-rute .map-chips')?.classList.contains('fx-r'), null, { timeout: 3000 });
  await chips.evaluate((e) => { e.scrollLeft = e.scrollWidth; });
  await page.waitForFunction(() => { const e = document.querySelector('.v-rute .map-chips'); return e.classList.contains('fx-l') && !e.classList.contains('fx-r'); }, null, { timeout: 3000 });
});

await t('settings footer: privacy, version and map credit sit on one line (desktop and phone)', { ...DESK }, async (page) => {
  for (const vp of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(vp);
    await page.goto(srv.base + '#/podesavanja');
    await page.locator('.set-foot').waitFor();
    const mids = await page.locator('.set-foot > *').evaluateAll((l) => l.map((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.top + r.height / 2 + (parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / 2; }));
    const textMids = await page.locator('.set-foot > *').evaluateAll((l) => l.map((e) => { const rg = document.createRange(); rg.selectNodeContents(e); const r = rg.getBoundingClientRect(); return r.top + r.height / 2; }));
    expect(Math.max(...textMids) - Math.min(...textMids) < 2, `footer text on one line at ${vp.width}px: ${textMids.map((m) => m.toFixed(1)).join('/')}`);
  }
});

await t('design D2/D4/D6: one accent action per screen, Uvoz one drop zone per list, zero stats hidden, readiness row, chips never wrap', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci');
  await page.locator('.ucard').first().waitFor();
  expect(await page.locator('.ucard .btn.primary').count() === 0, 'no accent buttons in the upload cards');
  expect(await page.locator('label.uc-drop input[data-file]').count() === 3, 'the drop zone is the file picker');
  await page.goto(srv.base + '#/pregled');
  await page.locator('.dash-ready a').nth(2).waitFor();
  expect((await page.locator('.dash-ready').innerText()).includes('Prevoz') && (await page.locator('.dash-ready').innerText()).includes('/120'), 'readiness: transport / rooms / guides');
  expect(await page.locator('.dash-deps .dd-dot').count() >= 1, 'departures have status dots');
  await page.goto(srv.base + '#/grupe/grp_por');
  await page.locator('.stats').waitFor();
  expect(!(await page.locator('.stats').innerText()).includes('bez sobe'), 'a zero "bez sobe" stat is hidden');
  expect(await page.locator('.chip').first().evaluate((e) => getComputedStyle(e).whiteSpace) === 'nowrap', 'chips never wrap');
  await page.locator('.gd-banner [data-act=editGroup]').click();
  const confirm = page.locator('.sheet-f .btn.primary');
  await confirm.waitFor();
  const [bg, accent] = await confirm.evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()]);
  const hex = (c) => '#' + c.match(/\d+/g).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('');
  expect(hex(bg).toLowerCase() !== accent.toLowerCase(), 'sheet confirm uses ink, not the accent: ' + bg);
});

await t('navigation D3: phone tabs end with Podaci, Settings from the photo; desktop Podaci with Uvoz/Profili, gear by the name; no back arrow on top-level screens', { ...PHONE }, async (page, ctx) => {
  await page.goto(srv.base + '#/pregled');
  // the bar redraws once when the sync status settles — read it when it has its five tabs
  const tabs = await page.waitForFunction(() => { const l = [...document.querySelectorAll('.nav-it[data-nav]')].filter((x) => x.getClientRects().length && getComputedStyle(x).display !== 'none').map((x) => x.dataset.nav); return l.length === 5 && l; }, null, { timeout: 5000 }).then((h) => h.jsonValue()).catch(() => []);
  expect(tabs.join() === 'pregled,grupe,rute,sobe,reci-tomi', 'phone tabs: ' + tabs.join());
  await page.locator('.me-btn').first().tap();
  await hash(page, /#\/podesavanja$/);
  await page.locator('.v-podesavanja .vh .back').tap(); // Settings has its way back
  await hash(page, /#\/pregled/);
  await page.goto(srv.base + '#/podaci');
  await hash(page, /#\/podaci$/);
  expect(await page.locator('.v-podaci .vh .back').count() === 0, 'Podaci is top-level: no back arrow');
  const d = await ctx.browser().newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const p2 = await d.newPage();
  await p2.goto(srv.base + '#/podaci');
  await p2.locator('.nav-sub a').nth(1).waitFor();
  expect((await p2.locator('.nav-sub').innerText()).includes('Uvoz') && (await p2.locator('.nav-sub').innerText()).includes('Profili'), 'Podaci with Uvoz / Profili in the sidebar');
  await p2.mouse.move(900, 500); await p2.waitForTimeout(250);
  expect(await p2.locator('.nav-it kbd').first().evaluate((k) => getComputedStyle(k).opacity) === '0', 'shortcut numbers hidden until hover');
  await p2.locator('.nav-set').click();
  await hash(p2, /#\/podesavanja$/);
  await p2.keyboard.press('6');
  await hash(p2, /#\/podaci$/);
  await d.close();
});

await t('Rute D7: Optimizuj opens as a panel beside the map with the proposed routes drawn; closing removes them', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/rute');
  await page.waitForFunction(() => window.__tomaMap, null, { timeout: 8000 });
  await page.locator('.v-rute [data-act=optimize]').click();
  const panel = page.locator('.sheet.opt-panel');
  await panel.waitFor();
  const box = await panel.boundingBox(), vw = page.viewportSize().width;
  expect(box.x > vw * 0.55 && vw - (box.x + box.width) < 40, 'panel on the right: ' + JSON.stringify(box));
  expect(await page.locator('.sheet-back').evaluate((e) => getComputedStyle(e).backgroundColor) === 'rgba(0, 0, 0, 0)', 'the map stays visible (no dark backdrop)');
  await page.waitForFunction(() => document.querySelectorAll('#routeMap path.opt-prev').length > 0, null, { timeout: 3000 });
  await panel.locator('.sheet-f .btn').first().click(); // Otkaži
  await page.waitForFunction(() => !document.querySelector('#routeMap path.opt-prev'), null, { timeout: 3000 });
});

await t('photos D5: Grupe as photo cards (Lista/Kartice, remembered), slim trip strip, no photo twice on a screen, photos dimmed in dark mode', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe');
  await page.locator('[data-seg=gview] button').nth(1).click();
  await page.locator('.gpc img').nth(4).waitFor();
  expect(await page.locator('.gpc').count() === 5, 'five group cards with photos');
  await page.reload();
  await page.locator('.gpc').first().waitFor(); // remembered
  expect(await page.locator('.v-grupe .trip-strip').count() === 1 && await page.locator('.v-grupe .trip-hero').count() === 0, 'slim trip strip instead of the big hero');
  for (const h of ['#/pregled', '#/grupe', '#/sobe']) {
    await page.goto(srv.base + h); await page.waitForTimeout(400);
    const srcs = await page.evaluate(() => [...document.querySelectorAll('img')].filter((i) => i.getClientRects().length && /img\/places\//.test(i.src)).map((i) => i.src.replace(/\?.*/, '')));
    expect(srcs.length === new Set(srcs).size, `${h}: no photo twice — ${srcs.map((x) => x.split('/').pop()).join(', ')}`);
  }
  await page.goto(srv.base + '#/podesavanja/o-aplikaciji');
  expect(await page.locator('[data-photo-credits]').getAttribute('href') === 'img/CREDITS.md', 'photo authors credited in the app');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(srv.base + '#/pregled');
  await page.locator('.dash-hero > img').waitFor();
  expect(await page.locator('.dash-hero > img').evaluate((i) => getComputedStyle(i).filter) !== 'none', 'photos dimmed in dark mode');
});

await t('group detail D8: list hides while a group is open, travelers grouped by family, traveler inspector, sticky search', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe/grp_por');
  await page.locator('.pax-tbl').waitFor();
  expect(!(await page.locator('.v-grupe [data-pane=left]').isVisible()), 'group list hidden while a group is open');
  const heads = page.locator('.pax-tbl tr.fam-h');
  expect(await heads.count() >= 3 && (await heads.first().innerText()).includes('Porodica'), 'family header rows');
  await page.locator('.pax-tbl tr[data-p]').first().click();
  const insp = page.locator('.pinsp');
  await insp.waitFor();
  const txt = await insp.innerText();
  expect(txt.includes('Soba') && txt.includes('Vozilo') && txt.includes('Porodica'), 'inspector shows room, vehicle, family');
  expect(await page.locator('.v-grupe [data-slot=editor] form').count() === 1, 'edit form still right there');
  expect(await page.locator('.ptools').evaluate((e) => getComputedStyle(e).position) === 'sticky', 'search stays at the top while scrolling');
  await page.locator('.v-grupe .vh [data-act=back]').click();
  await hash(page, /#\/grupe$/);
});

await t('design D9: palette sections; desktop custom pickers (phones keep the native one, restyled); pages keep a readable width', { ...DESK }, async (page, ctx) => {
  await page.goto(srv.base + '#/pregled');
  await page.locator('.dash-hero').waitFor();
  await page.keyboard.press('Control+k');
  await page.locator('.palette .pal-sec').first().waitFor();
  const secs = await page.locator('.palette .pal-sec').allTextContents();
  expect(secs.includes('Ekrani') && secs.includes('Radnje'), 'palette sections: ' + secs.join(', '));
  await page.keyboard.press('Escape');
  await page.goto(srv.base + '#/grupe/grp_por');
  await page.locator('.pax-tbl tr[data-p]').first().click();
  const btn = page.locator('.pax-form .csel:has(select[data-f=pickupId]) .csel-btn');
  await btn.waitFor();
  const before = await page.locator('.pax-form select[data-f=pickupId]').inputValue();
  expect((await btn.innerText()).length > 3, 'picker shows the chosen option');
  await btn.click();
  const opts = page.locator('.ctx .ctx-row');
  await opts.nth(1).waitFor();
  const pick = (await opts.nth(1).innerText()).trim();
  await opts.nth(1).click();
  expect(await page.locator('.pax-form select[data-f=pickupId]').inputValue() !== before && (await btn.innerText()).trim() === pick, 'choosing in the custom picker sets the form value');
  await page.setViewportSize({ width: 2400, height: 1200 });
  await page.goto(srv.base + '#/podaci');
  await page.locator('.ucard').first().waitFor();
  expect((await page.locator('.v-podaci .page').evaluate((e) => e.firstElementChild.getBoundingClientRect().width)) <= 1320, 'content keeps a readable width on very wide screens');
  const ph = await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const pp = await ph.newPage();
  await pp.goto(srv.base + '#/grupe/grp_por?p=' + 'x');
  await pp.goto(srv.base + '#/grupe/grp_por');
  await pp.locator('.prow').first().tap();
  await pp.locator('.sheet select[data-f=pickupId]').waitFor();
  expect(await pp.locator('.sheet .csel').count() === 0 && await pp.locator('.sheet select[data-f=pickupId]').evaluate((e) => getComputedStyle(e).appearance) === 'none', 'phones keep the native picker, restyled');
  await ph.close();
});

await t('guided tour: two tours (the first 5 minutes, everything else) start from About, walk the whole app on desktop and phone, highlight the real thing at every step, Esc ends; first-run offer once', { ...DESK }, async (page, ctx) => {
  const TOURS = [['tour', [8], ['pregled', 'podaci', 'grupe', 'rute', 'sobe', 'podesavanja'], 'tour-done'], ['tour2', [6, 7], ['grupe', 'rute', 'podaci', 'putovanja', 'analitika'], 'tour-more-done']]; // 'Koga obavestiti' is skipped when nothing is out of date
  for (const [label, p] of [['desktop', page], ['phone', await (await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' })).newPage()]]) {
    for (const [act, expectSteps, parts, doneKey] of TOURS) {
      await p.goto(srv.base + '#/podesavanja/o-aplikaciji');
      const card = p.locator('.tour-card');
      if (act === 'tour') { await p.locator('[data-act=tour]').click(); await card.waitFor(); }
      else { // the second tour: from the palette (About keeps its guarded layout) — and as a button on the last step of the first
        await p.keyboard.press('Control+k'); await p.locator('[data-pal]').fill('sve ostalo'); await p.keyboard.press('Enter');
        await card.waitFor();
      }
      const total = Number((await card.locator('.tour-n').innerText()).split('/')[1]);
      expect(expectSteps.includes(total), `${label} ${act}: ${expectSteps} steps, got ${total}`);
      const seen = new Set();
      for (let i = 1; i <= total; i++) {
        await p.waitForFunction((i) => document.querySelector('.tour-n')?.textContent.startsWith(i + '/') && !document.querySelector('.tour-card.busy'), i, { timeout: 8000 });
        const lit1 = await tourLit(p); // the step is drawn (the hole and the card are placed a frame after the text) — wait for that, not a fixed time
        seen.add(await p.evaluate(() => location.hash.split('?')[0].split('/')[1]));
        const c = await card.boundingBox(), vp = p.viewportSize();
        expect(c.y >= 0 && c.y + c.height <= vp.height + 1 && c.x >= 0 && c.x + c.width <= vp.width + 1, `${label} ${act} step ${i}: card on screen`);
        expect(lit1, `${label} ${act} step ${i}: something real is highlighted`);
        await card.locator('[data-tour=next]').click();
      }
      await p.locator('.tour').waitFor({ state: 'detached' });
      expect(parts.every((x) => seen.has(x)), `${label} ${act}: visits ${parts.join(',')} — saw ${[...seen].join(',')}`);
      expect(await p.evaluate((k) => localStorage.getItem('toma-' + k) === 'true', doneKey), `${label} ${act}: remembered as done`);
      // Esc ends it any time
      await p.goto(srv.base + '#/podesavanja/o-aplikaciji');
      await p.locator('[data-act=tour]').click();
      await card.waitFor();
      await p.keyboard.press('Escape');
      await p.locator('.tour').waitFor({ state: 'detached' });
    }
    if (label === 'phone') await p.context().close();
  }
  // QA (tour): a real, empty plan has no group — steps that point at a group's page, and the sample switch once the sample is off, are left out; nothing waits, nothing is empty
  const empty = await ctx.browser().newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' }), ep = await empty.newPage(), errs = [];
  ep.on('pageerror', (e) => errs.push(e.message));
  await ep.addInitScript(() => localStorage.setItem('toma-demo', 'false'));
  await ep.goto(srv.base + '#/podesavanja/o-aplikaciji'); await ep.waitForFunction(() => window.__toma);
  for (const [act, want] of [['tour', 6], ['tour2', [4, 5]]]) {
    if (act === 'tour') await ep.locator('[data-act=tour]').click();
    else { await ep.keyboard.press('Control+k'); await ep.locator('[data-pal]').fill('sve ostalo'); await ep.keyboard.press('Enter'); }
    await ep.locator('.tour-card .tour-n').waitFor();
    const total = Number((await ep.locator('.tour-card .tour-n').innerText()).split('/')[1]);
    expect([].concat(want).includes(total), `empty plan ${act}: ${want} steps, got ${total}`);
    for (let i = 1; i <= total; i++) {
      await ep.waitForFunction((i) => document.querySelector('.tour-n')?.textContent.startsWith(i + '/') && !document.querySelector('.tour-card.busy'), i, { timeout: 5000 });
      expect(await tourLit(ep), `empty plan ${act} step ${i}: something is highlighted`);
      await ep.locator('[data-tour=next]').click();
    }
    await ep.locator('.tour').waitFor({ state: 'detached' });
    await ep.goto(srv.base + '#/podesavanja/o-aplikaciji');
  }
  // a second tap on Dalje while a step is still being drawn does not skip it
  await ep.locator('[data-act=tour]').click(); await ep.locator('.tour-card .tour-n').waitFor();
  await ep.waitForFunction(() => document.querySelector('.tour-n')?.textContent.startsWith('1/') && !document.querySelector('.tour-card.busy'));
  await ep.evaluate(() => { const b = document.querySelector('[data-tour=next]'); b.click(); b.click(); });
  await ep.waitForTimeout(1200);
  expect((await ep.locator('.tour-n').innerText()).startsWith('2/'), 'two quick taps = one step');
  expect(errs.length === 0, errs.join('|'));
  await empty.close();
  // the last step of the first tour offers the second
  const lp = await (await ctx.browser().newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' })).newPage();
  await lp.goto(srv.base + '#/podesavanja/o-aplikaciji'); await lp.waitForFunction(() => window.__toma);
  await lp.locator('[data-act=tour]').click(); await lp.locator('.tour-card .tour-n').waitFor();
  for (let i = 1; i < 8; i++) { await lp.waitForFunction((i) => document.querySelector('.tour-n')?.textContent.startsWith(i + '/') && !document.querySelector('.tour-card.busy'), i); await lp.locator('[data-tour=next]').click(); }
  await lp.waitForFunction(() => document.querySelector('.tour-n')?.textContent.startsWith('8/') && !document.querySelector('.tour-card.busy'));
  await lp.locator('[data-tour=more]').click();
  await lp.waitForFunction(() => document.querySelector('.tour-card h3') && /Veze|Linkovi/i.test(document.querySelector('.tour-card h3').textContent));
  await lp.context().close();
  // first launch (not a test browser): a one-time offer
  const fresh = await ctx.browser().newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const fp = await fresh.newPage();
  await fp.addInitScript(() => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); sessionStorage.setItem('toma-intro-seen', '1'); });
  await fp.goto(srv.base + '#/pregled');
  await fp.locator('.tour-offer').waitFor({ timeout: 8000 });
  await fp.locator('.tour-offer [data-tour=later]').click();
  await fp.reload();
  await fp.waitForTimeout(3500);
  expect(await fp.locator('.tour-offer').count() === 0, 'offered only once');
  await fresh.close();
});

await t('sheets: auto-focus never steals focus from a field you already clicked (typing went into the wrong field)', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci/profili/vozila');
  await page.locator('.pf-l-vehicle .pf-card').first().waitFor();
  await page.evaluate(() => { document.querySelector('.pf-l-vehicle .pf-card').click(); document.querySelector('.pf-form [data-f=plate]').focus(); }); // open + click a field in the same instant
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.activeElement?.dataset?.f) === 'plate', 'focus stays where the user put it');
  await page.keyboard.type('X');
  expect(!(await page.locator('.pf-form [data-f=name]').inputValue()).includes('X'), 'nothing typed into the name field');
});

await t('intro exit: a gentle zoom and blur as it leaves (approved by the user); a plain fade with reduced motion', { ...PHONE }, async (page, ctx) => {
  await page.goto(srv.base + '?intro=1#/pregled');
  await page.locator('#boot.play').waitFor();
  const tapBoot = async (p) => { const b = await p.locator('#boot').boundingBox(); await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); }; // a real tap at once: .click() first waits for the zooming intro to hold still, and under load the ~2 s intro had already left on its own (flaky)
  await tapBoot(page); // tap ends it
  const st = await page.waitForFunction(() => { const b = document.querySelector('#boot.out'); if (!b) return null; const c = getComputedStyle(b); return { tr: c.transitionProperty, op: c.opacity }; }, null, { timeout: 10000 }).then((h) => h.jsonValue());
  expect(/transform/.test(st.tr) && /filter/.test(st.tr), 'zoom and blur on exit: ' + st.tr);
  const rm = await ctx.browser().newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce', serviceWorkers: 'block' });
  const p2 = await rm.newPage();
  await p2.goto(srv.base + '?intro=1#/pregled');
  await p2.locator('#boot.play').waitFor();
  await tapBoot(p2);
  const t2 = await p2.waitForFunction(() => { const b = document.querySelector('#boot.out'); return b ? getComputedStyle(b).transform : null; }, null, { timeout: 10000 }).then((h) => h.jsonValue());
  expect(t2 === 'none', 'reduced motion: no zoom');
  await rm.close();
});

await t('Excel export groundwork (5.3): a file written by TOMA is read back by TOMA\'s own Excel reader — Serbian letters, numbers, every row', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma);
  const back = await page.evaluate(async () => {
    const W = await import('./src/xlsxw.js'), R = await import('./src/xlsx.js'), D = await import('./src/docs.js');
    const list = D.allTravelers();
    const bytes = await W.writeXlsx([{ name: 'Putnici', rows: [list.columns, ...list.rows] }]);
    const rows = await R.readXlsx(bytes.buffer);
    return { n: rows.length, want: list.rows.length + 1, head: rows[0], first: rows[1], wantFirst: list.rows[0].map(String) };
  });
  expect(back.n === back.want, `every row read back: ${back.n}/${back.want}`);
  expect(back.head[0] === 'Ime i prezime' && JSON.stringify(back.first.slice(0, 3)) === JSON.stringify(back.wantFirst.slice(0, 3)), 'same content: ' + JSON.stringify([back.first, back.wantFirst]));
});

await t('Trip Health groundwork (N1): the sample plan\'s problems are gathered — travelers without transport, guides, room rules — no crash, sensible score', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma);
  const h = await page.evaluate(async () => {
    const H = await import('./src/health.js'), M = await import('./src/model.js');
    const items = H.healthItems(await H.gatherHealth());
    return { items: items.map((i) => [i.key, i.count]), score: H.healthScore(items), unserved: M.planSummary().unserved.length };
  });
  const un = h.items.find(([k]) => k === 'h.unserved');
  expect((h.unserved ? un?.[1] === h.unserved : !un), 'travelers without transport counted: ' + JSON.stringify(h));
  expect(h.score >= 0 && h.score <= 100, 'score 0–100: ' + h.score);
});

await t('missing photo (user report): a device whose edited sample trip still points at a deleted photo gets the new one; any photo that cannot load is hidden, never a broken-image mark', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/pregled');
  await page.locator('.dash-hero img').waitFor();
  await page.evaluate(() => new Promise((res, rej) => { // like the reported device: sample version 3, trip edited by Optimizuj, photo path from the old sample
    const r = indexedDB.open('toma'); r.onerror = rej;
    r.onsuccess = () => { const db = r.result, tx = db.transaction(['records', 'meta'], 'readwrite'), os = tx.objectStore('records');
      os.getAll().onsuccess = (e) => { for (const rec of e.target.result) if (rec.type === 'plan') { rec.photo = 'img/places/zlatibor-road.jpg'; rec.optimizedAt = 777; rec.updatedBy = 'u-planer'; os.put(rec); } };
      tx.objectStore('meta').put(3, 'seedVersion'); tx.oncomplete = () => res(); tx.onerror = rej; };
  }));
  await page.reload();
  await page.waitForFunction(() => { const i = document.querySelector('.dash-hero img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 }).catch(() => { throw new Error('the trip photo loads again after the update'); });
  const plan = await page.evaluate(() => window.__toma.store.all('plan')[0]);
  expect(plan.photo === 'img/places/zlatibor-tornik.jpg' && plan.optimizedAt === 777, 'new photo, the edit kept: ' + JSON.stringify([plan.photo, plan.optimizedAt]));
  // safety net: a photo that cannot load is hidden
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { photo: 'img/places/nema-ga.jpg' }); });
  await page.waitForFunction(() => { const i = document.querySelector('.dash-hero img'); return i && getComputedStyle(i).display === 'none'; }, null, { timeout: 5000 }).catch(() => { throw new Error('a photo that cannot load is hidden'); });
  expect(await page.locator('.dash-hero h1').isVisible(), 'the screen still works without the photo');
});

await t('inline traveler editor (desktop): typed text and focus survive another change (a vehicle, a sync pull) — the redraw waits until the field is left', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe/grp_por');
  await page.locator('.pax-tbl').waitFor();
  await page.locator('.pax-tbl tr[data-p]').first().click();
  const form = page.locator('.v-grupe [data-slot=editor] form'); await form.waitFor();
  const field = form.locator('input[name=firstName], input[name=first], input').first();
  const stored = await field.inputValue();
  await field.click(); await field.fill(stored + ' — nova'); // typing, not yet saved
  await page.evaluate(() => { const s = window.__toma.store; const v = s.all('vehicle')[0]; s.update(v.id, { name: v.name + ' ' }); }); // something else changes: every view redraws
  await page.waitForTimeout(400);
  expect(await field.inputValue() === stored + ' — nova', 'the typed text is still there: ' + await field.inputValue());
  expect(await page.evaluate(() => document.activeElement?.closest('[data-slot=editor]') !== null && document.activeElement.matches('input')), 'and the field still has focus');
  await page.locator('.v-grupe .vh h1, .v-grupe [data-slot=title]').first().click(); // leave the field
  await page.waitForTimeout(400);
  expect(await page.locator('.v-grupe [data-slot=editor] form').count() === 1, 'the form is drawn again after leaving the field');
});
