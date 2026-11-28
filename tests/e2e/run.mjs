// Browser tests (Playwright, Chromium):  node tests/e2e/run.mjs [--built]
//   --built  tests the copy exactly as deployed (same steps as .github/workflows/deploy.yml: ?v= URLs + minify)
import { createRequire } from 'node:module';
import { mkdtempSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { serve } from './serve.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(join(ROOT, 'package.json'));
const { chromium, devices } = require('playwright');
const built = process.argv.includes('--built');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

function buildCopy() {
  const out = mkdtempSync(join(tmpdir(), 'toma-built-'));
  for (const f of ['index.html', 'privacy.html', 'manifest.webmanifest', 'sw.js', '.nojekyll', 'src', 'icons', 'img', 'vendor', 'fonts', 'screenshots']) cpSync(join(ROOT, f), join(out, f), { recursive: true });
  execSync(`node scripts/version-urls.mjs ${out}`, { cwd: ROOT, stdio: 'inherit' });
  execSync(`npx --yes esbuild@0.24.2 $(find ${out}/src -name '*.js') --minify --target=es2022 --format=esm --outdir=${out}/src --outbase=${out}/src --allow-overwrite --log-level=warning`, { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
  execSync(`npx --yes esbuild@0.24.2 ${out}/src/styles.css --minify --outdir=${out}/src --allow-overwrite --log-level=warning`, { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
  return out;
}

const srv = await serve(built ? buildCopy() : ROOT);
const browser = await chromium.launch();
const results = [];
let realSheetHits = 0;
async function t(name, opts, fn) {
  if (only && !name.includes(only)) return;
  const ctx = await browser.newContext({ ...opts, serviceWorkers: opts.sw ? 'allow' : 'block' });
  await ctx.route('https://script.google.com/**', (r) => { realSheetHits++; r.abort(); }); // tests never write to the real feedback Sheet
  delete opts.sw;
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); // base map: no network in tests
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const t0 = Date.now();
  try {
    await fn(page, ctx);
    if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
    results.push(['ok', name, Date.now() - t0]);
  } catch (e) { const at = await page.evaluate(() => location.hash).catch(() => '?'); results.push(['FAIL', name, Date.now() - t0, `${e.message.split('\n')[0]} [at ${at}]`]); }
  await ctx.close();
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const DESK = { viewport: { width: 1440, height: 900 } };
const PHONE = { ...devices['iPhone 13'] };
const hash = (page, re) => page.waitForFunction((src) => new RegExp(src).test(location.hash), re.source, { timeout: 8000 });
const errCount = (page) => page.locator('[data-act=issues][data-sev=error] b').innerText().then(Number);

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
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('[data-seg=lang] [data-v=en]').click();
  await page.locator('.nav-it[data-nav=rute]').filter({ hasText: 'Routes' }).waitFor();
  await page.reload();
  await page.locator('.nav-it[data-nav=rute]').filter({ hasText: 'Routes' }).waitFor();
});

await t('groups: edit passenger keeps who/when', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe/grp_por');
  await page.locator('.pax-tbl tbody tr').first().click();
  const first = page.locator('.pax-form [name=firstName]');
  await first.fill('Teodora');
  await page.locator('.pax-form .form-f .primary').click();
  await page.locator('.pax-tbl tbody tr').first().filter({ hasText: 'Teodora' }).waitFor();
  expect(/Ana Jovanović/.test(await page.locator('.pax-form .meta').innerText()), 'updatedBy shown');
  await page.reload();
  await page.locator('.pax-tbl tbody tr').first().filter({ hasText: 'Teodora' }).waitFor(); // persisted in IndexedDB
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
  await page.locator('.v-grupe.ov .trip-hero').waitFor();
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
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('[data-seg=lang] [data-v=en]').click();
  await page.locator('.about-link').click(); // Settings → About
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

// Google sign-in, end to end in the browser with Google's popup and the token helper simulated:
// connect once → long-lived access stored on the device → after the hour runs out, renewed silently (no popup at all).
const HELPER = (await import('../../src/config.js')).TOKEN_HELPER_URL;
async function fakeGoogle(ctx, calls) {
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  await ctx.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.__gis={code:0,token:0};window.google={accounts:{oauth2:{
    initCodeClient(c){return{requestCode(){__gis.code++;__gis.scope=c.scope;__gis.client=c.client_id;setTimeout(()=>c.callback({code:'4/test-code'}),30)}}},
    initTokenClient(c){return{requestAccessToken(){__gis.token++;setTimeout(()=>c.error_callback({type:'popup_closed'}),30)}}},
    revoke(t,cb){__gis.revoked=t;cb&&cb()}}}};` }));
  await ctx.route(HELPER, async (r) => {
    const b = JSON.parse(r.request().postData() || '{}');
    calls.push(b.a + ':' + (b.code || b.rt));
    const body = b.a === 'exchange' ? { access_token: 'at-1', expires_in: 3599, refresh_token: 'rt-1', scope: 'openid https://www.googleapis.com/auth/drive.file' }
      : b.rt === 'rt-1' ? { access_token: 'at-2', expires_in: 3599, scope: 'openid https://www.googleapis.com/auth/drive.file' } : { error: 'invalid_grant' };
    await r.fulfill({ headers: cors, body: JSON.stringify(body) });
  });
  await ctx.route('https://openidconnect.googleapis.com/v1/userinfo', (r) => r.fulfill({ headers: cors, body: JSON.stringify({ sub: '1234', name: 'Ana Test', email: 'ana.test@example.com', picture: '' }) }));
}
const ls = (page, k) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) || 'null'), k);

await t('Google: sign in once, then renew silently; revoked access asks again', { ...DESK }, async (page, ctx) => {
  const calls = [];
  await fakeGoogle(ctx, calls);
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('[data-act=connect]').click();
  await page.locator('.drive-card.on').filter({ hasText: 'ana.test@example.com' }).waitFor();
  expect((await page.evaluate(() => __gis.client)).startsWith('697491932943-'), 'TOMA client id');
  expect(/drive\.file/.test(await page.evaluate(() => __gis.scope)) && !/appdata/.test(await page.evaluate(() => __gis.scope)), 'only consent-screen scopes');
  expect(calls.join() === 'exchange:4/test-code', 'code exchanged by the helper');
  expect((await ls(page, 'toma-google-rt')).rt === 'rt-1', 'long-lived access kept on the device');
  await page.locator('.drive-card').filter({ hasText: 'Ostaješ prijavljen' }).waitFor();
  // an hour later: the short token has expired → renewed through the helper, without loading Google's popup at all
  await page.evaluate(() => localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-1', exp: 1 })));
  await page.reload();
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('toma-google-token') || '{}').t === 'at-2'), null, { timeout: 8000 });
  expect(await page.evaluate(() => !window.google), 'no Google window or script needed');
  expect(calls.at(-1) === 'refresh:rt-1', 'silent refresh');
  await page.locator('.drive-card.on').filter({ hasText: 'ana.test@example.com' }).waitFor();
  // access revoked in the Google account → the stored permission is dropped (the next tap on Connect asks again)
  await page.evaluate(() => { localStorage.setItem('toma-google-rt', JSON.stringify({ rt: 'rt-revoked' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-2', exp: 1 })); });
  await page.reload();
  await page.waitForFunction(() => !localStorage.getItem('toma-google-rt'), null, { timeout: 8000 });
  // disconnect clears everything
  await page.locator('[data-act=disconnect]').click();
  await page.locator('.sheet .btn.primary').click();
  await page.locator('[data-act=connect]').waitFor();
  expect(!(await ls(page, 'toma-google-token')) && !(await ls(page, 'toma-google-rt')), 'tokens removed');
});

await t('intro: departures board in the app language, tap skips, never blocks; can be turned off', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '?intro=1#/rute');
  await page.locator('#boot.play .boot-cell').nth(3).waitFor();
  expect((await page.locator('#boot .boot-strip').evaluateAll((s) => s.map((x) => x.lastElementChild.textContent).join(''))) === 'TOMA', 'flaps land on TOMA');
  expect((await page.locator('#boot .boot-rows').textContent()).includes('TURISTIČKI') && (await page.locator('#boot .boot-rows').textContent()).includes('ARANŽMANA'), 'Serbian meaning of the letters');
  expect(await page.locator('#boot .boot-rows').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length) === 2, 'the four words sit in a 2×2 grid');
  const [tBox, oBox] = await Promise.all([0, 1].map((i) => page.locator('#boot .boot-rows > div').nth(i).boundingBox()));
  expect(Math.abs(tBox.y - oBox.y) < 2 && oBox.x > tBox.x, 'T and O share the first line (read left to right)');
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
  expect((await about.locator('.about-acr').innerText()).includes('Turistički Optimizator Maršruta i Aranžmana'), 'Serbian meaning');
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
  await page.locator('[data-seg=lang] [data-v=en]').click();
  await page.goto(srv.base + '#/podesavanja/o-aplikaciji');
  expect((await page.locator('.about-acr').innerText()).includes('Tour Optimization and Management Assistant'), 'English meaning');
});

await t('text size: setting with four steps, Ctrl +/− and 0, remembered, layout intact', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja');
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

await t('groups overview: trip photo, ticket rows with guide + status, filters, open and back', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe');
  await page.locator('.v-grupe.ov .trip-hero img').waitFor();
  expect(await page.locator('.trip-hero img').evaluate((i) => i.complete && i.naturalWidth > 0), 'trip photo loads');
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
  expect((await page.locator('.hotel-card h2').innerText()).includes('Borova Kosa'), 'profile follows the card');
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
  const plate = page.locator('.pf-form [name=plate]');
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
  await page.locator('.pf-form [name=name]').fill('Milica Đokić');
  await page.locator('.pf-form [name=phone]').fill('+381 64 123 4567');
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
  await page.waitForFunction(() => document.querySelector('[data-act=issues][data-sev=error] b')?.textContent === '1', null, { timeout: 5000 });
  expect(await page.locator('[data-act=unassigned] b').innerText() === '0', 'nobody without a room');
  await page.keyboard.press('Control+z');
  await page.waitForFunction(() => document.querySelector('[data-act=issues][data-sev=error] b')?.textContent === '2', null, { timeout: 5000 });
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
  await page.locator('[data-gem-form] [name=key]').fill('AIza-test-key-1234');
  await page.locator('[data-gem-form] [type=submit]').click();
  await page.waitForFunction(() => document.querySelectorAll('[data-gem-form] select[name=model] option').length === 3, null, { timeout: 5000 }); // Automatski + the two models this key can use (no embedding model)
  expect(await page.locator('[data-gem-form] select[name=model]').inputValue() === 'auto', 'Automatski by default');
  await page.locator('[data-act=gemTest]').click();
  await page.locator('.toast').filter({ hasText: 'odgovorio je gemini-2.5-flash' }).waitFor();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('toma-gemini-key'))) === 'AIza-test-key-1234', 'key on this device');
  expect((await page.locator('[data-gem-form] [name=key]').inputValue()).startsWith('••'), 'key masked');
  await page.goto(srv.base + '#/podaci');
  await page.locator('[data-paste=passengers]').click();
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
  await page.locator('.trip-hero img').waitFor();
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
  await ctx.route('https://fb.test/exec', (r) => { posts.push(r.request().postData()); r.fulfill({ status: 200, body: '{}' }); });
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
  await page.evaluate(() => localStorage.setItem('toma-fb-url-test', '"https://fb.test/exec"'));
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
  expect(await page.locator('.nav-it[data-nav=podaci]').count() === 0 && await page.locator('.nav-it[data-nav=pregled]').count() === 1, 'tab bar: Pregled instead of Podaci');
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
  await page.locator('.v-podaci .back').tap(); // Podaci has its way back to the dashboard
  await hash(page, /#\/pregled/);
  await page.locator('.dash-deps li').first().waitFor();
  expect(await page.locator('.dash-deps li').count() === 5, 'five departures');
});

await t('sample switch: off → own empty plan (sample hidden), import works, on → fresh sample with badge, off → own data back', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('[data-seg=demo] [data-v=off]').click();
  await page.locator('.sheet .btn.primary').click();
  await page.waitForFunction(() => location.hash.startsWith('#/pregled') && document.querySelector('.dash-hero'), null, { timeout: 8000 });
  expect(!(await page.evaluate(() => document.body.classList.contains('is-demo'))), 'no sample badge');
  expect((await page.locator('.dash-hero h1').innerText()) === 'Moj plan', 'own (empty) plan');
  await page.locator('.dash-att li').filter({ hasText: 'Plan je prazan' }).waitFor();
  // own data: one imported traveler
  await page.goto(srv.base + '#/podaci');
  const csv = 'Ime;Prezime;Godine;Pol;Telefon;Polazište;Grupa\nMarija;Pantić;40;Ž;+381 64 100 2000;Slavija;Moja grupa\n';
  await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'moji.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await hash(page, /pregled/); await page.locator('[data-act=import]').click();
  await page.locator('.sheet .opt-kpis').waitFor(); await page.locator('.sheet [data-close]').click();
  // sample on: fresh sample, badge on every screen, own data hidden
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('[data-seg=demo] [data-v=on]').click();
  await page.locator('.sheet .btn.primary').click();
  await page.waitForFunction(() => document.body.classList.contains('is-demo') && document.querySelector('.dash-hero h1')?.textContent.includes('Zlatibor'), null, { timeout: 8000 });
  await page.locator('.dh-demo').waitFor();
  await page.goto(srv.base + '#/podaci/profili/putnici');
  await page.locator('[data-prof-q]').fill('Pantić');
  expect(await page.locator('.pf-row').count() === 0, 'own traveler hidden in the sample');
  // off again: own data back, untouched
  await page.goto(srv.base + '#/podesavanja');
  await page.locator('[data-seg=demo] [data-v=off]').click();
  await page.locator('.sheet .btn.primary').click();
  await page.waitForFunction(() => !document.body.classList.contains('is-demo') && document.querySelector('.dash-hero'), null, { timeout: 8000 });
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
  await page.locator('.pax-tbl tbody tr').first().click();
  await page.locator('.pax-form [name=age]').fill('');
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

await browser.close(); srv.close();
const report = results.map(([s, n, ms, err]) => `${s.padEnd(4)} ${n} (${ms} ms)${err ? `\n     ${err}` : ''}`).join('\n');
console.log(report);
writeFileSync(join(ROOT, 'tests/e2e/last-report.txt'), report + '\n');
process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
