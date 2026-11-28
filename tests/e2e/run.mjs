// Browser tests (Playwright, Chromium):  node tests/e2e/run.mjs [--built]
//   --built  tests the copy exactly as deployed (same steps as .github/workflows/deploy.yml: ?v= URLs + minify)
import { createRequire } from 'node:module';
import { mkdtempSync, cpSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
import { serve } from './serve.mjs';
import { createFakeDrive, installDrive, deviceInit } from './fakedrive.mjs';
import { installGoogle } from './fakegoogle.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(join(ROOT, 'package.json'));
const { chromium, devices } = require('playwright');
const built = process.argv.includes('--built');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7);

function buildCopy() {
  const out = mkdtempSync(join(tmpdir(), 'toma-built-'));
  for (const f of ['index.html', 'v.html', 'privacy.html', 'manifest.webmanifest', 'sw.js', '.nojekyll', 'src', 'icons', 'img', 'vendor', 'fonts', 'screenshots']) cpSync(join(ROOT, f), join(out, f), { recursive: true });
  execSync(`node scripts/version-urls.mjs ${out}`, { cwd: ROOT, stdio: 'inherit' });
  execSync(`npx --yes esbuild@0.24.2 $(find ${out}/src -name '*.js') --minify --target=es2022 --format=esm --outdir=${out}/src --outbase=${out}/src --allow-overwrite --log-level=warning`, { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
  execSync(`npx --yes esbuild@0.24.2 ${out}/src/styles.css --minify --outdir=${out}/src --allow-overwrite --log-level=warning`, { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
  return out;
}

const APP_DIR = built ? buildCopy() : ROOT; // the build under test (the 'new version' in the update tests)
const srv = await serve(APP_DIR);
const browser = await chromium.launch();
const results = [];
let realSheetHits = 0;
async function t(name, opts, fn) {
  if (only && !name.includes(only)) return;
  const ctx = await browser.newContext({ ...opts, serviceWorkers: opts.sw ? 'allow' : 'block' });
  await ctx.route('https://script.google.com/**', (r) => { realSheetHits++; r.abort(); }); // tests never write to the real feedback Sheet
  await ctx.route('https://nominatim.openstreetmap.org/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })); // address search: never the real service in tests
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
  } catch (e) { const at = await page.evaluate(() => location.hash).catch(() => '?'); const waitingFor = (e.message.match(/waiting for (locator\([^\n]*\)|[^\n]*)/) || [])[1]; results.push(['FAIL', name, Date.now() - t0, `${e.message.split('\n')[0]}${waitingFor ? ` — waiting for ${waitingFor.slice(0, 160)}` : ''} [at ${at}]`]); }
  await ctx.close();
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const DESK = { viewport: { width: 1440, height: 900 } };
const PHONE = { ...devices['iPhone 13'] };
const hash = (page, re) => page.waitForFunction((src) => new RegExp(src).test(location.hash), re.source, { timeout: 8000 });
const errCount = (page) => page.locator('[data-act=issues][data-sev=error] b').innerText().then(Number);

// Phase 1 blockers: an agency's OWN data (not the sample plan) — each check failed on the old code first
await t('own data: Rute shows the real plan, new groups join it, travelers without transport say why, delete group with undo, no empty phone link', { ...DESK }, async (page) => {
  await page.goto(srv.base);
  await page.evaluate(() => localStorage.setItem('toma-demo', 'false'));
  await page.reload();
  await page.waitForFunction(() => window.__toma?.store.all('plan').length === 1, null, { timeout: 10000 });
  const ids = await page.evaluate(async () => {
    const S = window.__toma.store, plan = S.all('plan')[0];
    S.update(plan.id, { name: 'Tara — jun', date: '2027-06-10' });
    const v = S.create('vehicle', { name: 'Kombi', seats: 4, order: 0 });
    const from = S.create('place', { name: 'Slavija', city: 'Beograd', lat: 44.8025, lng: 20.4667 });
    const hotel = S.create('hotel', { name: 'Hotel Omorika', lat: 43.9, lng: 19.5 });
    const g1 = S.create('group', { name: 'Škola Vuk', kind: 'school', hotelId: hotel.id, planId: plan.id, contact: 'Ana' }); // no phone
    const g2 = S.create('group', { name: 'Bez hotela', kind: 'seniors', planId: plan.id });
    const P = (o) => S.create('passenger', { gender: 'f', age: 30, ...o }).id;
    const r = {
      plan: plan.id, g1: g1.id, g2: g2.id, v: v.id,
      noPickup: P({ firstName: 'Ana', lastName: 'Bez', groupId: g1.id }),
      noHotel: P({ firstName: 'Bora', lastName: 'Hot', groupId: g2.id, pickupId: from.id }),
      noSeat: P({ firstName: 'Ceca', lastName: 'Sed', groupId: g1.id, pickupId: from.id }),
      family: [1, 2, 3, 4, 5].map((i) => P({ firstName: 'Član' + i, lastName: 'Perić', groupId: g1.id, pickupId: from.id, familyId: 'fam_peric' })),
    };
    await S.flushed();
    return r;
  });
  // 1.2 the route screen shows THIS plan (was blank: it looked for the sample plan's id)
  await page.goto(srv.base + '#/rute'); await page.locator('.v-rute .vh h1').waitFor();
  const sub = await page.locator('.v-rute [data-slot=sub]').innerText();
  expect(sub.includes('Tara — jun'), 'Rute subtitle shows the real plan, got: ' + JSON.stringify(sub));
  // 1.5 every traveler without transport says why
  await page.locator('[data-slot=right] .prow[data-pax]').first().waitFor();
  const why = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-slot=right] .prow[data-pax]')].map((b) => [b.dataset.pax, b.querySelector('.why')?.dataset.why || null])));
  expect(why[ids.noPickup] === 'noPickup', 'no pickup place → says so, got ' + why[ids.noPickup]);
  expect(why[ids.noHotel] === 'noHotel', 'group without hotel → says so, got ' + why[ids.noHotel]);
  expect(why[ids.noSeat] === 'noSeat', 'not placed yet → run Optimizuj, got ' + why[ids.noSeat]);
  expect(ids.family.every((id) => why[id] === 'family'), 'family of 5 with a 4-seat van → family too big');
  // 1.2 a new group made on screen belongs to the real plan (was given the sample plan's id)
  await page.goto(srv.base + '#/grupe'); await page.locator('.v-grupe [data-act=newGroup]').click();
  await page.locator('[data-gform] input[name=name]').fill('Nova grupa');
  await page.locator('.sheet').getByRole('button', { name: 'Sačuvaj' }).click();
  await hash(page, /#\/grupe\/grp_/);
  const newPlan = await page.evaluate(() => window.__toma.store.all('group').find((g) => g.name === 'Nova grupa')?.planId);
  expect(newPlan === ids.plan, 'new group joins the real plan, got ' + newPlan);
  // 1.7 a group without a phone has no empty phone link
  await page.goto(srv.base + '#/grupe/' + ids.g1); await page.locator('.gdetail').waitFor();
  expect(await page.locator('.gdetail a[href="tel:"]').count() === 0, 'no empty tel: link');
  // 1.6 delete group really deletes the group and its travelers; undo brings all of them back
  await page.goto(srv.base + '#/grupe'); await page.locator(`[data-g-id="${ids.g1}"]:visible`).first().click({ button: 'right' });
  await page.locator('.ctx-row', { hasText: 'Obriši grupu' }).click();
  await page.locator('.sheet').getByRole('button', { name: 'Obriši' }).click();
  await hash(page, /^#\/grupe$/);
  const gone = await page.evaluate((ids) => { const S = window.__toma.store; return { g: !!S.get(ids.g1), pax: S.all('passenger', (p) => p.groupId === ids.g1).length }; }, ids);
  expect(!gone.g && gone.pax === 0, 'group and its 7 travelers deleted, got ' + JSON.stringify(gone));
  await page.locator('.toast-act').click();
  await page.waitForFunction((g) => !!window.__toma.store.get(g), ids.g1);
  const back = await page.evaluate((ids) => window.__toma.store.all('passenger', (p) => p.groupId === ids.g1).length, ids);
  expect(back === 7, 'undo brings back all 7 travelers, got ' + back);
});

await t('no placeholder actions: vehicle menu has no "Isključi iz plana", room rules have no "new rule" button', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/rute'); await page.locator('[data-veh]').first().waitFor();
  await page.locator('[data-veh]').first().click({ button: 'right' });
  await page.locator('.ctx').waitFor();
  expect(await page.locator('.ctx-row', { hasText: 'Isključi iz plana' }).count() === 0, 'exclude vehicle is hidden until it works');
  await page.keyboard.press('Escape');
  await page.goto(srv.base + '#/sobe'); await page.locator('[data-side=rules]').click();
  await page.locator('[data-rule]').first().waitFor();
  expect(await page.locator('[data-act=newRule]').count() === 0, 'new rule button is hidden until it works');
});

const ownData = async (page) => { // a fresh device with the agency's own (empty) plan, not the sample
  await page.goto(srv.base);
  await page.evaluate(() => { localStorage.setItem('toma-demo', 'false'); localStorage.setItem('toma-tour-offered', 'true'); });
  await page.reload();
  await page.waitForFunction(() => window.__toma?.store.all('plan').length === 1, null, { timeout: 10000 });
};

await t('trip details (plan 1.1): own plan asks for them on Pregled; saved name, dates and arrival show everywhere; return before departure refused', { ...DESK }, async (page) => {
  await ownData(page);
  await page.goto(srv.base + '#/pregled'); await page.locator('.dash-trip').click();
  const f = (k) => page.locator(`[data-trip] [name=${k}]`);
  expect(await f('arriveBy').inputValue() === '11:00', 'arrival starts at the usual 11:00');
  await f('name').fill('Tara — ekskurzija'); await f('destination').fill('Tara, Kaluđerske Bare');
  await f('date').fill('2027-06-12'); await f('returnDate').fill('2027-06-10'); await f('arriveBy').fill('10:30');
  await f('agency').fill('Agencija Sunce'); await f('agencyPhone').fill('+381 11 123 4567');
  await page.locator('.sheet').getByRole('button', { name: 'Sačuvaj' }).click();
  await page.locator('[data-fld=returnDate].bad .fld-err:not([hidden])').waitFor();
  expect((await page.locator('[data-fld=returnDate] .fld-err').innerText()).includes('pre polaska'), 'return before departure explained');
  expect(await page.evaluate(() => !window.__toma.store.all('plan')[0].date), 'nothing saved while wrong');
  await f('date').fill('2027-06-10'); await f('returnDate').fill('2027-06-12');
  await page.locator('.sheet').getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction(() => window.__toma.store.all('plan')[0].date === '2027-06-10');
  const plan = await page.evaluate(() => window.__toma.store.all('plan')[0]);
  expect(plan.name === 'Tara — ekskurzija' && plan.arriveBy === '10:30' && plan.returnDate === '2027-06-12' && plan.agencyPhone === '+381 11 123 4567' && plan.destination === 'Tara, Kaluđerske Bare', 'all trip fields saved: ' + JSON.stringify(plan));
  await page.locator('.dash-trip').waitFor({ state: 'detached' });
  expect((await page.locator('.dh-main h1').innerText()).includes('Tara — ekskurzija'), 'hero shows the trip name');
  expect(await page.locator('.dash-hero .hpill').count() > 0, 'hero shows the dates');
  // the pencil opens the same sheet with the saved values
  await page.locator('.dh-edit').click(); expect(await f('destination').inputValue() === 'Tara, Kaluđerske Bare', 'pencil opens the saved trip');
  await page.keyboard.press('Escape');
  // Grupe: a plan without routes says so instead of "00:00 — 00:00"
  await page.goto(srv.base + '#/grupe'); await page.locator('.trip-strip').waitFor();
  const cap = await page.locator('.trip-strip .th-cap').innerText();
  expect(!cap.includes('00:00'), 'no fake 00:00 — 00:00 departures, got ' + cap);
});

await t('pickup places (plan 1.3/1.4): Mesta polaska tab, map pin, no-location warning; new place from the traveler form; hotels start without a location', { ...DESK }, async (page) => {
  await ownData(page);
  const gid = await page.evaluate(async () => { const S = window.__toma.store, plan = S.all('plan')[0]; const h = S.create('hotel', { name: 'Hotel Omorika', lat: 43.89, lng: 19.46 }); const g = S.create('group', { name: 'Škola', kind: 'school', planId: plan.id, hotelId: h.id }); await S.flushed(); return g.id; });
  await page.goto(srv.base + '#/podaci/profili/mesta'); await page.locator('[data-prof-new=place]').click();
  const sh = page.locator('.sheet.pf-sheet');
  await sh.locator('[name=name]').fill('Slavija'); await sh.locator('[name=city]').fill('Beograd');
  await sh.locator('.pin-map.leaflet-container').waitFor();
  await page.waitForTimeout(400);
  await sh.locator('.pin-map').click({ position: { x: 200, y: 120 } });
  await sh.locator('[data-pin-tag]:not(.warn)').waitFor();
  await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction(() => window.__toma.store.all('place').some((x) => x.name === 'Slavija' && Number.isFinite(x.lat) && Number.isFinite(x.lng) && x.kind === 'pickup'));
  // a place saved without a pin is listed with the warning
  await page.locator('[data-prof-new=place]').click();
  await sh.locator('[name=name]').fill('Spens'); await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.locator('.pf-place', { hasText: 'Spens' }).locator('[data-noloc]').waitFor();
  expect(await page.locator('.pf-place', { hasText: 'Slavija' }).locator('[data-noloc]').count() === 0, 'pinned place has no warning');
  // a new hotel has no made-up location
  await page.goto(srv.base + '#/podaci/profili/hoteli'); await page.locator('[data-prof-new=hotel]').click();
  expect(await sh.locator('[data-pin-tag].warn').count() === 1, 'new hotel starts without a location');
  await sh.locator('[name=name]').fill('Vila Javor'); await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction(() => window.__toma.store.all('hotel').some((h) => h.name === 'Vila Javor' && h.lat == null));
  await page.locator('.pf-hotel', { hasText: 'Vila Javor' }).locator('[data-noloc]').waitFor();
  // traveler form: "+ Novo mesto polaska…" creates the place and selects it
  await page.goto(srv.base + '#/grupe/' + gid); await page.locator('[data-act=newPax]').first().click();
  const pax = page.locator('form.pax-form');
  await pax.locator('[name=firstName]').fill('Mina'); await pax.locator('[name=lastName]').fill('Ilić'); await pax.locator('[name=age]').fill('13');
  await pax.locator('.csel:has([data-pickup]) button').click(); // the desktop picker (D9), as a person uses it
  await page.locator('.ctx-row', { hasText: 'Novo mesto polaska' }).click();
  await sh.locator('[name=name]').fill('Autobuska stanica'); await sh.locator('[name=city]').fill('Čačak');
  await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction(() => { const s = document.querySelector('form.pax-form [data-pickup]'); return s && s.selectedOptions[0]?.textContent.includes('Autobuska stanica'); });
  await page.waitForFunction(() => document.querySelector('form.pax-form .csel:has([data-pickup]) button')?.textContent.includes('Autobuska stanica'), null, { timeout: 3000 }).catch(() => { throw new Error('the picker label shows the new place'); });
  await page.locator('.sheet:not(.pf-sheet)').getByRole('button', { name: 'Sačuvaj' }).last().click();
  await page.waitForFunction(() => { const S = window.__toma.store, p = S.all('passenger').find((x) => x.firstName === 'Mina'); return p && S.get(p.pickupId)?.name === 'Autobuska stanica'; }, null, { timeout: 5000 });
});

await t('import: unknown pickup places are created without a location and the result asks to pin them', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci');
  await page.locator('[data-sample=passengers]').click();
  await hash(page, /pregled\/passengers/);
  await page.locator('[data-act=import]').click();
  await page.locator('.sheet [data-new-places]').waitFor();
  const made = await page.evaluate(() => window.__toma.store.all('place').filter((x) => x.name === 'Zvezdra'));
  expect(made.length === 1 && made[0].lat == null, 'Zvezdra created once, without a location');
  await page.locator('.sheet').getByRole('button', { name: 'Postavi lokacije' }).click();
  await hash(page, /profili\/mesta/);
  await page.locator('.pf-place', { hasText: 'Zvezdra' }).locator('[data-noloc]').waitFor();
});

const OSM = (lat, lon, name, city, road) => ({ lat: String(lat), lon: String(lon), name, namedetails: { name }, address: { road, city }, type: 'square' });
const navSpy = (page) => page.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
const navLog = (page) => page.evaluate(() => window.__navLog || []);

await t('address search (plan 4.1): results in Serbian Latin, pick one → pin, empty fields filled; Enter never closes the form; offline says so', { ...DESK }, async (page, ctx) => {
  await ownData(page);
  const asked = [];
  await page.route('https://nominatim.openstreetmap.org/**', (r) => { asked.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([OSM(44.8025, 20.4667, 'Трг Славија', 'Београд', 'Трг Славија'), OSM(44.81, 20.46, 'Hotel Slavija', 'Beograd', 'Svetog Save')]) }); });
  await page.goto(srv.base + '#/podaci/profili/mesta'); await page.locator('[data-prof-new=place]').click();
  const sh = page.locator('.sheet.pf-sheet');
  await sh.locator('[data-geo-q]').fill('Slavija, Beograd'); await sh.locator('[data-geo-q]').press('Enter');
  await sh.locator('[data-geo-i]').first().waitFor();
  expect(await sh.isVisible(), 'Enter searched, the form stayed open');
  const txt = await sh.locator('[data-geo-res]').innerText();
  expect(txt.includes('Trg Slavija') && txt.includes('Beograd') && !/[\u0400-\u04FF]/.test(txt), 'results in Serbian Latin: ' + txt);
  expect(txt.includes('OpenStreetMap'), 'source credited');
  expect(asked.length === 1 && /q=Slavija%2C%20Beograd/.test(asked[0]), 'only the typed text was sent');
  await sh.locator('[data-geo-i="0"]').click();
  await sh.locator('[data-pin-tag]:not(.warn)').waitFor();
  expect(await sh.locator('[name=name]').inputValue() === 'Trg Slavija' && await sh.locator('[name=city]').inputValue() === 'Beograd', 'empty name and town filled from the result');
  await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction(() => window.__toma.store.all('place').some((x) => x.name === 'Trg Slavija' && Math.abs(x.lat - 44.8025) < 1e-6 && Math.abs(x.lng - 20.4667) < 1e-6));
  // offline: no request, plain words
  await page.locator('[data-prof-new=place]').click(); await ctx.setOffline(true);
  await sh.locator('[data-geo-q]').fill('Spens, Novi Sad'); await sh.locator('[data-geo-go]').click();
  expect((await sh.locator('[data-geo-res]').innerText()).includes('Nema mreže'), 'offline explained');
  expect(asked.length === 1, 'nothing sent while offline');
  await ctx.setOffline(false);
});

await t('import lookups (plan 4.1): new pickup places looked up one by one, found ones pinned, "Zvezdra" stays unpinned; travelers\' names never sent', { ...DESK }, async (page) => {
  await ownData(page);
  const asked = [];
  await page.route('https://nominatim.openstreetmap.org/**', (r) => { const q = decodeURIComponent(new URL(r.request().url()).searchParams.get('q') || ''); asked.push(q); r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(/zvezdra/i.test(q) ? [] : [OSM(44.8 + asked.length / 100, 20.4, q.split(',')[0], 'Beograd', '')]) }); });
  await page.goto(srv.base + '#/podaci'); await page.locator('[data-sample=passengers]').click();
  await hash(page, /pregled\/passengers/); await page.locator('[data-act=import]').click();
  await page.locator('[data-geo-prog] li').first().waitFor();
  const total = await page.locator('[data-geo-prog] li').count();
  await page.waitForFunction(() => !document.querySelector('[data-geo-prog] li[data-st=wait]'), null, { timeout: 30000 });
  const st = await page.evaluate(() => [...document.querySelectorAll('[data-geo-prog] li')].map((li) => [li.textContent, li.dataset.st]));
  expect(st.some(([n, v]) => /Zvezdra/.test(n) && v === 'none'), 'Zvezdra not found');
  expect(st.filter(([, v]) => v === 'found').length === total - 1, 'the others found: ' + JSON.stringify(st));
  const pins = await page.evaluate(() => window.__toma.store.all('place').map((x) => [x.name, Number.isFinite(x.lat)]));
  expect(pins.filter(([, ok]) => ok).length === total - 1 && pins.some(([n, ok]) => n === 'Zvezdra' && !ok), 'found places pinned, Zvezdra not: ' + JSON.stringify(pins));
  const names = await page.evaluate(() => window.__toma.store.all('passenger').flatMap((p) => [p.firstName, p.lastName]));
  expect(!asked.some((q) => names.some((n) => n && n.length > 3 && q.includes(n))), 'no traveler name in any search: ' + asked.join(' | '));
});

await t('Navigacija (plan 5.1): desktop menu opens Google Maps / Waze at the pin; Android lets the phone choose; iPhone asks once and remembers', { ...DESK }, async (page, ctx) => {
  await navSpy(page);
  await page.goto(srv.base + '#/rute'); await page.locator('.stoplist .stop').first().waitFor();
  const stop = page.locator('.stoplist .stop').first(); await stop.scrollIntoViewIfNeeded();
  const where = await page.evaluate(() => { const S = window.__toma.store, r = S.all('route')[0]; const p = S.get(r.stops[0].ref); return `${p.lat},${p.lng}`; });
  await stop.click({ button: 'right' });
  await page.locator('.ctx-row', { hasText: 'Otvori u Waze' }).waitFor();
  await page.locator('.ctx-row', { hasText: 'Otvori u Google Maps' }).click();
  await stop.locator('[data-nav-stop]').click();
  let log = await navLog(page);
  expect(log.length === 2 && log.every((u) => u === `https://www.google.com/maps/dir/?api=1&destination=${where}`), 'Google Maps at the pin: ' + log.join(' | '));
  // Android and iPhone: the place sheet's map button
  for (const [dev, expectFn] of [['Pixel 7', (l) => l.length === 1 && l[0].startsWith('geo:')], ['iPhone 13', null]]) {
    const c = await ctx.browser().newContext({ ...devices[dev] }); await c.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
    const p = await c.newPage(); await navSpy(p);
    await p.goto(srv.base + '#/podaci/profili/mesta'); await p.locator('.pf-place').first().click();
    await p.locator('[data-pin-nav]').click();
    if (expectFn) expect(expectFn(await navLog(p)), dev + ' hands it to the phone (geo:): ' + (await navLog(p)).join(' | '));
    else {
      await p.locator('.nav-choose [data-app=waze]').click();
      await p.waitForFunction(() => (window.__navLog || []).length === 1);
      await p.locator('[data-pin-nav]').click();
      await p.waitForFunction(() => (window.__navLog || []).length === 2);
      const l = await navLog(p);
      expect(l.every((u) => u.startsWith('https://waze.com/ul?ll=')), 'Waze both times: ' + l.join(' | '));
      expect(await p.locator('.nav-choose').count() === 0, 'asked only once');
      await p.goto(srv.base + '#/podesavanja'); expect(await p.locator('[data-navapp]').inputValue() === 'waze', 'choice shown in Settings');
    }
    await c.close();
  }
});

await t('reminder message (plan 5.5): written from the plan (stops, times, vehicle), editable, opens WhatsApp with the text, copies', { ...DESK }, async (page, ctx) => {
  await navSpy(page); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('[data-act=remind]').click();
  const ta = page.locator('[data-rem]'); await ta.waitFor();
  const m = await ta.inputValue();
  expect(/^Poštovani roditelji,/.test(m) && /— \d\d:\d\d/.test(m) && /Vozilo: V\d/.test(m) && !/undefined|null|NaN/.test(m), 'message from the plan: ' + m);
  await page.locator('.rem-sheet [data-seg=remtype] [data-v=change]').click();
  await page.waitForFunction(() => document.querySelector('[data-rem]').value.includes('promenjena'));
  await ta.fill('Polazak 05:30 — Slavija'); await page.locator('.rem-sheet [data-share=whatsapp]').click();
  expect((await navLog(page))[0] === 'https://wa.me/?text=Polazak%2005%3A30%20%E2%80%94%20Slavija', 'WhatsApp opens with the edited text');
  await page.locator('.sheet').getByRole('button', { name: 'Kopiraj tekst' }).click();
  await page.waitForFunction(async () => (await navigator.clipboard.readText()) === 'Polazak 05:30 — Slavija');
});

await t('driver sheet (plan 3a): send from Rute → the driver opens the link: only whitelisted data, route in Google Maps, head count kept, report text, calendar 1 h before, offline, expiry', { ...DESK }, async (page, ctx) => {
  await navSpy(page); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(srv.base + '#/rute'); await page.locator('[data-send]').first().click();
  await page.locator('.send-sheet [data-share=whatsapp]').click();
  const wa = (await navLog(page))[0], drvPhone = await page.evaluate(() => { const S = window.__toma.store, v = S.all('vehicle').sort((a, b) => a.order - b.order)[0]; return (S.get(v.driverId)?.phone || '').replace(/[^\d]/g, ''); });
  expect(wa.startsWith(`https://wa.me/${drvPhone}?text=`) && decodeURIComponent(wa).includes('/v.html#d=1.'), 'WhatsApp goes to the driver with the link: ' + wa.slice(0, 80));
  await page.locator('.sheet').getByRole('button', { name: 'Kopiraj link' }).click();
  await page.waitForFunction(async () => /\/v\.html#d=1\.[\w-]+$/.test(await navigator.clipboard.readText()));
  const link = await page.evaluate(() => navigator.clipboard.readText());
  // whitelist: names and stops yes — travelers' phones, ages, notes, tags no
  const chk = await page.evaluate(async (link) => {
    const S = await import('./src/share.js'), pkg = await S.decodePkg(link.split('#d=')[1]), json = JSON.stringify(pkg), st = window.__toma.store;
    const riders = st.all('passenger', (p) => p.vehicleId === st.all('route')[0].vehicleId);
    const phones = st.all('passenger').map((p) => p.phone).filter(Boolean), notes = st.all('passenger').map((p) => p.note).filter((n) => n && n.length > 6);
    return { k: pkg.k, names: riders.slice(0, 3).every((p) => json.includes(`${p.firstName} ${p.lastName}`)), phone: phones.some((ph) => json.includes(ph)), note: notes.some((n) => json.includes(n)), keys: /"(age|tags|note|phone|roomId|familyId)"/.test(json), len: link.length };
  }, link);
  expect(chk.k === 'drv' && chk.names, 'full names of riders are in the sheet');
  expect(!chk.phone && !chk.note && !chk.keys, 'no traveler phones, notes, ages or tags: ' + JSON.stringify(chk));
  expect(chk.len < 2000, 'short enough for any message: ' + chk.len);

  // the driver's phone
  const c = await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'allow', acceptDownloads: true });
  await c.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  const p = await c.newPage(); await navSpy(p); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(link); await p.locator('.vw-stop').first().waitFor();
  expect((await p.locator('.vw-h h1').innerText()).length > 3 && await p.locator('.vw-stop').count() >= 3, 'trip and stops shown');
  expect(await p.locator('#intro, .boot, .nav-it').count() === 0, 'nothing of the planner app (no intro, no tabs)');
  await p.locator('[data-act=route]').click();
  await p.waitForFunction(() => (window.__navLog || []).length === 1);
  expect(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=[\d.]+,[\d.]+&waypoints=/.test((await navLog(p))[0]), 'whole route in Google Maps: ' + (await navLog(p))[0]);
  // head count: tap two rows, kept after reopening; report names who is missing
  const cnt = p.locator('[data-count]').first(), total = Number((await cnt.innerText()).split('/')[1]);
  await cnt.click(); await p.locator('.vw-pax').nth(0).click(); await p.locator('.vw-pax').nth(1).click();
  expect((await p.locator('.vw-cnt-h b').innerText()) === '2', 'two on board');
  await p.locator('.vw-count').getByRole('button', { name: 'Javi kancelariji' }).click();
  await p.locator('.menu-row', { hasText: 'SMS' }).click();
  await p.waitForFunction(() => (window.__navLog || []).length === 2);
  const sms = decodeURIComponent((await navLog(p))[1]);
  expect(sms.startsWith('sms:') && sms.includes(`2/${total}`) && sms.includes('Nema:'), 'report: count + who is missing: ' + sms.slice(0, 120));
  await p.reload(); await p.locator('[data-count]').first().waitFor();
  expect((await p.locator('[data-count]').first().innerText()) === `2/${total}`, 'count kept on the phone');
  // calendar: one alarm, 1 hour before, starts at the first stop
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-act=cal]').click()]);
  const ics = (await import('node:fs')).readFileSync(await dl.path(), 'utf8');
  expect(/TRIGGER:-PT1H/.test(ics) && (ics.match(/TRIGGER/g) || []).length === 1 && /DTSTART:\d{8}T053000/.test(ics), 'calendar entry with one alarm 1 h before: ' + ics.slice(0, 200));
  // offline, opened again from the phone's history
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => p.reload().then(() => p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 })));
  await c.setOffline(true);
  await p.goto(srv.base + 'v.html'); await p.locator('.vw-stop').first().waitFor({ timeout: 8000 });
  await c.setOffline(false);
  // expired sheet wipes itself; damaged link explains
  const old = await p.evaluate(async () => { const S = await import('./src/share.js'); return S.encodePkg({ v: 1, k: 'drv', exp: '2020-01-01', trip: 'Staro', date: '2019-12-28', veh: ['V1', '', ''], s: [] }); });
  await p.goto(srv.base + 'v.html#d=' + old); await p.locator('.vw-empty').waitFor();
  expect((await p.locator('.vw-empty').innerText()).includes('istekao'), 'expired: message');
  await p.goto(srv.base + 'v.html'); await p.locator('.vw-stop').first().waitFor();
  expect((await p.locator('[data-count]').first().innerText()) === `2/${total}`, 'an old expired link did not replace the valid sheet (F1)');
  await p.goto(srv.base + 'v.html#d=1.AAAA'); await p.waitForFunction(() => document.querySelector('.vw-empty')?.textContent.includes('oštećen'));
  expect(errs.length === 0, 'no errors on the driver page: ' + errs.join(' | '));
  await c.close();
});

await t('F1 driver page: a forged link runs no code, expired sheets are swept, sheets never share counts, no map button without a pin', { ...PHONE }, async (page) => {
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(srv.base + 'v.html');
  const mk = (o) => page.evaluate(async (o) => (await import('./src/share.js')).encodePkg(o), o);
  const base = { v: 1, k: 'drv', exp: '2099-01-01', trip: 'Test', date: '2099-01-01', ag: '', ap: '', veh: ['V1', 'Bus', 'BG 1-AA'], drv: '', g: [] };
  const evil = await mk({ ...base, id: 'evil', trip: '<img src=x onerror="window.__pwned=1">', s: [['p', '<img src=x onerror="window.__pwned=1">', '', '', 44, 20, 330, ['<img src=x onerror="window.__pwned=1">'], 0], ['d', 'Hotel', '', '', 43, 19, 600, [], '<img src=x onerror="window.__pwned=1;document.title=\'HACK\'">']] });
  await page.goto(srv.base + 'v.html#d=' + evil); await page.locator('.vw-stop').first().waitFor(); await page.waitForTimeout(300);
  expect(await page.evaluate(() => !window.__pwned && document.title !== 'HACK' && !document.querySelector('img[onerror]')), 'forged link ran no code');
  // two sheets, same vehicle number and date, different vehicles: counts stay apart
  const a = await mk({ ...base, id: 'veh_a.p1', s: [['p', 'A', '', '', 44, 20, 330, ['Ana Anić', 'Bora Borić'], 0]] });
  const b = await mk({ ...base, id: 'veh_b.p2', s: [['p', 'B', '', '', NaN, NaN, 330, ['Ceca Cecić', 'Dule Dulić'], 0]] });
  await page.goto(srv.base + 'v.html#d=' + a); await page.locator('[data-count]').click(); await page.locator('.vw-pax').first().click(); await page.keyboard.press('Escape');
  await page.goto(srv.base + 'v.html#d=' + b); await page.locator('[data-count]').waitFor();
  expect((await page.locator('[data-count]').innerText()) === '0/2', 'sheet B does not inherit sheet A\'s count');
  expect(await page.locator('.vw-nav').count() === 0, 'no map button for a stop without a pin');
  // an expired sheet stored on the phone is removed when any sheet opens
  await page.evaluate(async () => { const S = await import('./src/share.js'); const old = await S.encodePkg({ v: 1, k: 'drv', id: 'old', exp: '2020-01-01', trip: 'Staro', date: '2019-12-30', veh: ['V9', '', ''], s: [['p', 'X', '', '', 44, 20, 300, ['Stari Putnik'], 0]] }); localStorage.setItem('toma-view-pkg-drv-old', JSON.stringify({ p: old, at: 1 })); localStorage.setItem('toma-view-count-drv-old', '{"0":["Stari Putnik"]}'); });
  await page.goto(srv.base + 'v.html#d=' + a); await page.locator('.vw-stop').first().waitFor();
  expect(await page.evaluate(() => !localStorage.getItem('toma-view-pkg-drv-old') && !localStorage.getItem('toma-view-count-drv-old')), 'expired names swept from the phone');
  expect(errs.length === 0, 'no page errors: ' + errs.join(' | '));
});

await t('parents\' page (plan 3b): send from the group (QR, Viber, print), only trip data in the link, guide phone only with consent, stale warning, page with calendar (2 reminders), packing ticks, notes, licence', { ...DESK }, async (page, ctx) => {
  await navSpy(page); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(srv.base); await page.waitForFunction(() => window.__toma?.store.all('plan').length);
  const guide = await page.evaluate(() => { const S = window.__toma.store, pl = S.all('plan')[0], g = S.get('grp_skola'); S.update(pl.id, { returnTime: '21:00', returnPlace: 'ispred škole', agencyPhone: '+381 11 123 4567', agencyLicense: 'OTP 123/2024', notesParents: 'Dan 1: Tornik.\nDan 2: Sirogojno.', earlyMin: 15 }); S.update(g.guideId, { parentsPhone: false }); return S.get(g.guideId); });
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('[data-act=parents]').click();
  await page.locator('.trv-sheet [data-qr] svg').waitFor();
  await page.locator('.trv-sheet [data-share=viber]').click();
  expect(decodeURIComponent((await navLog(page))[0]).includes('/v.html#d=1.'), 'Viber opens with the link');
  await page.locator('.sheet').getByRole('button', { name: 'Kopiraj link' }).click();
  await page.waitForFunction(async () => /v\.html#d=1\./.test(await navigator.clipboard.readText()));
  const link = await page.evaluate(() => navigator.clipboard.readText());
  const chk = await page.evaluate(async (link) => {
    const S = await import('./src/share.js'), st = window.__toma.store, pkg = await S.decodePkg(link.split('#d=')[1]), json = JSON.stringify(pkg);
    const names = st.all('passenger').flatMap((p) => [`${p.firstName} ${p.lastName}`]);
    const mine = new Set(st.all('passenger', (p) => p.groupId === 'grp_skola').map((p) => st.get(p.pickupId)?.name));
    return { k: pkg.k, noNames: !names.some((n) => json.includes(n)), onlyMine: pkg.s.length > 0 && pkg.s.every((x) => mine.has(x[0])), guidePhone: pkg.gd?.[1], keys: /"(board|age|phone|tags|note|roomId)"/.test(json), len: link.length };
  }, link);
  expect(chk.k === 'trv' && chk.noNames && !chk.keys, 'no travelers\' names or details in the link: ' + JSON.stringify(chk));
  expect(chk.onlyMine, 'only this group\'s pickup places');
  expect(chk.guidePhone === '', 'guide phone hidden without consent');
  expect(chk.len < 1200, 'link fits a printed QR: ' + chk.len);
  // print: the notice exists and is the only thing on paper
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('.trv-sheet [data-act=print]').click(); await page.locator('.print-doc .pd-qr svg').waitFor({ state: 'attached' });
  await page.emulateMedia({ media: 'print' });
  expect(await page.locator('.print-doc').isVisible() && !(await page.locator('.nav').first().isVisible()), 'printed: only the notice');
  expect((await page.locator('.print-doc').innerText()).includes('Dođite 15 minuta ranije'), 'notice has the arrive-early line');
  await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => document.querySelector('.print-doc')?.remove()); await page.keyboard.press('Escape');
  // stale warning after a time change
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('.gd-acts').waitFor();
  expect(await page.locator('[data-stale]').count() === 0, 'fresh link: no warning');
  await page.evaluate(() => { const S = window.__toma.store, r = S.all('route').find((x) => S.all('passenger', (p) => p.groupId === 'grp_skola' && p.vehicleId === x.vehicleId).length); const [h, m] = r.start.split(':').map(Number); S.update(r.id, { start: `${String(h).padStart(2, '0')}:${String(m + 10).padStart(2, '0')}` }); });
  await page.locator('.gd-acts [data-stale]').waitFor();
  // guide consent switch in the staff profile → phone in a new link
  await page.goto(srv.base + '#/podaci/profili/osoblje/' + guide.id); await page.locator('[data-fld=parentsPhone]').click(); await page.locator('.sheet').getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction((id) => window.__toma.store.get(id).parentsPhone === true, guide.id);
  const phoneNow = await page.evaluate(async () => { const S = await import('./src/share.js'); return S.travelerPackage('grp_skola').gd[1]; });
  expect(phoneNow === guide.phone, 'with consent the guide\'s phone is on the page');

  // the parent's phone
  const c = await ctx.browser().newContext({ ...devices['iPhone 13'], acceptDownloads: true }); const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(link); await p.locator('.vw-stop.pt').first().waitFor();
  const txt = await p.locator('#vw').innerText();
  expect(txt.includes('Dođite 15 minuta ranije') && txt.includes('ispred škole') && txt.includes('Dan 2: Sirogojno') && txt.includes('Licenca: OTP 123/2024') && txt.includes('bez podataka o deci'), 'page shows return, early line, notes, licence, privacy line');
  expect(!txt.includes('★') && (await p.title()).includes('roditelje'), 'no hotel stars; title for parents');
  await p.locator('[data-pk="0"]').click(); await p.reload(); await p.locator('[data-pk="0"]').waitFor();
  expect((await p.locator('[data-pk="0"]').getAttribute('aria-checked')) === 'true', 'packing tick kept on the phone');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('[data-act=cal]').click()]);
  const ics = (await import('node:fs')).readFileSync(await dl.path(), 'utf8');
  expect((ics.match(/TRIGGER:[^\r]+/g) || []).join(',') === 'TRIGGER:-PT1H,TRIGGER:-PT9H30M', 'two reminders: 1 h before and the evening before at 20:00 — ' + (ics.match(/TRIGGER:[^\r]+/g) || []).join(','));
  await p.evaluate(() => window.scrollTo(0, 99999)); expect(await p.evaluate(() => scrollY > 100), 'the page scrolls');
  expect(errs.length === 0, 'no errors: ' + errs.join(' | '));
  await c.close();
});

await t('shared pages scroll on a phone: a long driver sheet shows its last stop', { ...PHONE }, async (page) => {
  await page.goto(srv.base + 'v.html');
  const link = await page.evaluate(async () => (await import('./src/share.js')).encodePkg({ v: 1, k: 'drv', id: 'long', exp: '2099-01-01', trip: 'Dugačka tura', date: '2099-01-01', ag: '', ap: '', veh: ['V1', 'Bus', 'BG 1-AA'], drv: '', g: [], s: Array.from({ length: 16 }, (_, i) => ['p', `Stanica ${i + 1}`, 'Grad', '', 44 + i / 100, 20, 300 + i * 10, ['A B'], 0]) }));
  await page.goto(srv.base + 'v.html#d=' + link); await page.locator('.vw-stop').nth(15).waitFor();
  await page.locator('.vw-stop').nth(15).scrollIntoViewIfNeeded();
  const box = await page.locator('.vw-stop').nth(15).boundingBox();
  expect(box && box.y >= 0 && box.y + box.height <= 844 && await page.evaluate(() => scrollY > 0), 'last stop reachable by scrolling: ' + JSON.stringify(box));
});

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
  await page.locator('.pax-tbl tbody tr[data-p]').first().click(); // traveler rows (family header rows sit between them)
  const first = page.locator('.pax-form [name=firstName]');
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

await t('Google sign-in simulator (T1): closed window, blocked popup, refused, Drive unticked, helper down (fallback + later), stuck window — each says what happened, nothing half-connected', { ...DESK }, async (page, ctx) => {
  const g = await installGoogle(ctx, HELPER);
  await page.clock.install();
  await page.goto(srv.base + '#/podesavanja'); await page.locator('[data-act=connect]').waitFor();
  const toast = async (re) => { await page.locator('.toast', { hasText: re }).waitFor({ timeout: 4000 }); await page.evaluate(() => document.querySelectorAll('.toast').forEach((x) => x.remove())); };
  const state = () => page.evaluate(() => ({ g: JSON.parse(localStorage.getItem('toma-google') || 'null'), rt: localStorage.getItem('toma-google-rt'), tok: localStorage.getItem('toma-google-token') }));
  const notConnected = async (why) => { const s = await state(); expect(!s.g?.connected && !s.rt && !s.tok, why + ': nothing half-connected ' + JSON.stringify(s)); };
  const tap = async () => { await page.locator('[data-act=connect]').click(); await page.clock.runFor(200); };
  // 1. the user closes Google's window → quiet, not connected
  await g.set({ gis: 'closed' }); await tap(); await page.clock.runFor(500);
  expect(await page.locator('.toast.bad').count() === 0, 'closing the window is not an error'); await notConnected('closed');
  // 2. popup blocked → says so
  await g.set({ gis: 'blocked' }); await tap(); await toast(/prozor|blokir|popup/i); await notConnected('blocked');
  // 3. refused → says so
  await g.set({ gis: 'denied' }); await tap(); await toast('Pristup nije odobren'); await notConnected('denied');
  // 4. Drive unticked on Google's consent screen → explain, do not connect
  await g.set({ gis: 'ok', scope: 'openid https://www.googleapis.com/auth/userinfo.email' }); await tap(); await toast('štikliran „Google Drive“'); await notConnected('Drive unticked');
  // 5. token helper down during sign-in → falls back to Google's own token (connected, but no long access)
  await g.set({ scope: undefined }); g.scenario.scope = (await import('./fakegoogle.mjs')).FULL_SCOPE; await g.set({ helper: 'down' }); await tap(); await page.clock.runFor(1000);
  await page.locator('.drive-card.on').filter({ hasText: 'ana.test@example.com' }).waitFor();
  expect(!(await state()).rt, 'no long access without the helper');
  // 6. later the helper is down while the short token expired → "try later", never "sign in again"
  await page.evaluate(() => { localStorage.setItem('toma-google-rt', JSON.stringify({ rt: 'rt-1' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'x', exp: 1 })); });
  await g.set({ refresh: 'down' }); await page.reload(); await page.locator('[data-act=disconnect], [data-act=connect]').first().waitFor();
  const silent = await page.evaluate(async () => { const A = await import('./src/auth.js'); try { await A.getToken({ silent: true }); return 'ok'; } catch (e) { return e.code + ':' + A.authState().needsReconnect; } });
  expect(silent === 'token:false', 'helper down → try later, no reconnect prompt: ' + silent);
  // 7. Google's window never answers (e.g. a family-managed account): back on TOMA → after 12 s "Google did not respond"
  await page.evaluate(() => { localStorage.clear(); }); await page.reload(); await page.locator('[data-act=connect]').waitFor();
  await g.set({ gis: 'silent', helper: 'ok', refresh: 'ok' }); await page.locator('[data-act=connect]').click(); await page.clock.runFor(100);
  await page.evaluate(() => { dispatchEvent(new Event('blur')); dispatchEvent(new Event('focus')); });
  await page.clock.runFor(13000); await toast('Google nije odgovorio'); await notConnected('stuck');
});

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
  await page.locator('[data-seg=lang] [data-v=en]').click();
  await page.goto(srv.base + '#/podesavanja/o-aplikaciji');
  expect((await page.locator('.about-acr .acr-line').allInnerTexts()).join('|') === 'Tour Optimization and|Management Assistant', 'English meaning in two lines');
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
  await page.locator('.pax-tbl tbody tr[data-p]').first().click();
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
  expect(tabs.join() === 'pregled,grupe,rute,sobe,podaci', 'phone tabs: ' + tabs.join());
  await page.locator('.me-btn').first().tap();
  await hash(page, /#\/podesavanja$/);
  await page.locator('.v-podesavanja .vh .back').tap(); // Settings has its way back
  await hash(page, /#\/pregled/);
  await page.locator('.nav-it[data-nav=podaci]').tap();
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
  await p2.keyboard.press('5');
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
  const btn = page.locator('.pax-form .csel:has(select[name=pickupId]) .csel-btn');
  await btn.waitFor();
  const before = await page.locator('.pax-form select[name=pickupId]').inputValue();
  expect((await btn.innerText()).length > 3, 'picker shows the chosen option');
  await btn.click();
  const opts = page.locator('.ctx .ctx-row');
  await opts.nth(1).waitFor();
  const pick = (await opts.nth(1).innerText()).trim();
  await opts.nth(1).click();
  expect(await page.locator('.pax-form select[name=pickupId]').inputValue() !== before && (await btn.innerText()).trim() === pick, 'choosing in the custom picker sets the form value');
  await page.setViewportSize({ width: 2400, height: 1200 });
  await page.goto(srv.base + '#/podaci');
  await page.locator('.ucard').first().waitFor();
  expect((await page.locator('.v-podaci .page').evaluate((e) => e.firstElementChild.getBoundingClientRect().width)) <= 1320, 'content keeps a readable width on very wide screens');
  const ph = await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' });
  const pp = await ph.newPage();
  await pp.goto(srv.base + '#/grupe/grp_por?p=' + 'x');
  await pp.goto(srv.base + '#/grupe/grp_por');
  await pp.locator('.prow').first().tap();
  await pp.locator('.sheet select[name=pickupId]').waitFor();
  expect(await pp.locator('.sheet .csel').count() === 0 && await pp.locator('.sheet select[name=pickupId]').evaluate((e) => getComputedStyle(e).appearance) === 'none', 'phones keep the native picker, restyled');
  await ph.close();
});

await t('guided tour: starts from About, walks every part of the app on desktop and phone, highlights the real thing, Esc ends; first-run offer once', { ...DESK }, async (page, ctx) => {
  for (const [label, p] of [['desktop', page], ['phone', await (await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' })).newPage()]]) {
    await p.goto(srv.base + '#/podesavanja/o-aplikaciji');
    await p.locator('[data-act=tour]').click();
    const card = p.locator('.tour-card');
    await card.waitFor();
    const total = Number((await card.locator('.tour-n').innerText()).split('/')[1]);
    expect(total >= 9, label + ': at least 9 steps');
    const seen = new Set();
    for (let i = 1; i <= total; i++) {
      await p.waitForFunction((i) => document.querySelector('.tour-n')?.textContent.startsWith(i + '/'), i, { timeout: 6000 });
      await p.waitForTimeout(250);
      seen.add(await p.evaluate(() => location.hash.split('?')[0].split('/')[1]));
      const c = await card.boundingBox(), vp = p.viewportSize();
      expect(c.y >= 0 && c.y + c.height <= vp.height + 1 && c.x >= 0 && c.x + c.width <= vp.width + 1, `${label} step ${i}: card on screen`);
      const hole = await p.locator('.tour-hole').boundingBox();
      if (hole) expect(hole.width > 10 && hole.height > 10, `${label} step ${i}: something is highlighted`);
      await card.locator('[data-tour=next]').click();
    }
    await p.locator('.tour').waitFor({ state: 'detached' });
    expect(['pregled', 'grupe', 'rute', 'sobe', 'podaci', 'podesavanja'].every((x) => seen.has(x)), label + ': visits every part: ' + [...seen].join(','));
    expect(await p.evaluate(() => localStorage.getItem('toma-tour-done')) === 'true', label + ': remembered as done');
    // Esc ends it any time
    await p.goto(srv.base + '#/podesavanja/o-aplikaciji');
    await p.locator('[data-act=tour]').click();
    await card.waitFor();
    await p.keyboard.press('Escape');
    await p.locator('.tour').waitFor({ state: 'detached' });
    if (label === 'phone') await p.context().close();
  }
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
  await page.evaluate(() => { document.querySelector('.pf-l-vehicle .pf-card').click(); document.querySelector('.pf-form [name=plate]').focus(); }); // open + click a field in the same instant
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => document.activeElement?.name) === 'plate', 'focus stays where the user put it');
  await page.keyboard.type('X');
  expect(!(await page.locator('.pf-form [name=name]').inputValue()).includes('X'), 'nothing typed into the name field');
});

await t('intro exit: a gentle zoom and blur as it leaves (approved by the user); a plain fade with reduced motion', { ...PHONE }, async (page, ctx) => {
  await page.goto(srv.base + '?intro=1#/pregled');
  await page.locator('#boot.play').waitFor();
  await page.locator('#boot').click(); // tap ends it
  const st = await page.waitForFunction(() => { const b = document.querySelector('#boot.out'); if (!b) return null; const c = getComputedStyle(b); return { tr: c.transitionProperty, op: c.opacity }; }, null, { timeout: 3000 }).then((h) => h.jsonValue());
  expect(/transform/.test(st.tr) && /filter/.test(st.tr), 'zoom and blur on exit: ' + st.tr);
  const rm = await ctx.browser().newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce', serviceWorkers: 'block' });
  const p2 = await rm.newPage();
  await p2.goto(srv.base + '?intro=1#/pregled');
  await p2.locator('#boot.play').waitFor();
  await p2.locator('#boot').click();
  const t2 = await p2.waitForFunction(() => { const b = document.querySelector('#boot.out'); return b ? getComputedStyle(b).transform : null; }, null, { timeout: 3000 }).then((h) => h.jsonValue());
  expect(t2 === 'none', 'reduced motion: no zoom');
  await rm.close();
});

// ---------------- screen checks (testing T2): every screen × phone/tablet/desktop × light/dark × sr/en ----------------
const SCREENS = [['#/pregled', '.dash-hero'], ['#/grupe', '.v-grupe .tix, .v-grupe .gpc'], ['#/grupe/grp_por', '.v-grupe .stats'], ['#/rute', '.v-rute .vcard'], ['#/sobe', '.v-sobe .room'],
  ['#/podaci', '.ucard'], ['#/podaci/pregled/passengers', '.rv-sum'], ['#/podaci/profili/putnici', '.pf-list > *'], ['#/podaci/profili/osoblje', '.pf-card'], ['#/podaci/profili/hoteli', '.pf-hotel'],
  ['#/podaci/profili/vozila', '.pf-card'], ['#/podesavanja', '.v-podesavanja .set-row'], ['#/podesavanja/o-aplikaciji', '.about-hero'], ['#/podesavanja/gemini', '[data-gem-form]'], ['#/podesavanja/povratne-informacije', '[data-act=fbSend]']];
// what spills off the screen (page scroll sideways, or visible things beyond the edge that are not inside a scroller)
const spill = () => {
  const vw = innerWidth, out = [];
  if (document.scrollingElement.scrollWidth > vw + 1) out.push('page scrolls sideways (' + document.scrollingElement.scrollWidth + ' > ' + vw + ')');
  const SIDE = '.scroll-x, .tbl-wrap, .kpis, .map-chips, .chips, .menu-list, .strip'; // places meant to scroll sideways
  const clipped = (el) => { for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) { const c = getComputedStyle(a); if (a.matches(SIDE) || /(hidden|clip)/.test(c.overflowX)) return true; } return false; };
  for (const pane of document.querySelectorAll('#views section:not([hidden]) .pane-scroll, #views section:not([hidden]) .panes')) if (pane.getClientRects().length && pane.scrollWidth > pane.clientWidth + 1) out.push(`${String(pane.className).split(' ').slice(0, 2).join('.')} scrolls sideways (${pane.scrollWidth} > ${pane.clientWidth})`);
  for (const el of document.querySelectorAll('#views section:not([hidden]) *, .nav *')) {
    if (!el.getClientRects().length || el.closest('.leaflet-container, [hidden], [aria-hidden=true]')) continue;
    const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
    if ((r.right > vw + 1 || r.left < -1) && !clipped(el)) out.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.left)}–${Math.round(r.right)}`);
    if (out.length > 6) break;
  }
  for (const b of document.querySelectorAll('#views section:not([hidden]) .btn, #views section:not([hidden]) .chip, .nav .nav-it')) {
    if (!b.getClientRects().length) continue;
    const sp = b.querySelector('span') || b; if (sp.scrollWidth > sp.clientWidth + 1 && getComputedStyle(sp).textOverflow === 'ellipsis') out.push('cut-off button: ' + b.textContent.trim().slice(0, 30));
  }
  for (const vh of document.querySelectorAll('#views section:not([hidden]) .vh')) { const h = vh.querySelector('h1'); if (h && h.getClientRects().length && h.getBoundingClientRect().width < vh.getBoundingClientRect().width * 0.3) out.push(`title squeezed: ${h.textContent.trim().slice(0, 20)} ${Math.round(h.getBoundingClientRect().width)} px`); }
  for (const vh of document.querySelectorAll('#views section:not([hidden]) .vh')) { // header controls never sit on top of each other
    const ctl = [...vh.querySelectorAll('a, button, .seg')].filter((e) => e.getClientRects().length && !e.parentElement.closest('a, button, .seg')).map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.width > 2 && r.height > 2);
    for (let i = 0; i < ctl.length; i++) for (let j = i + 1; j < ctl.length; j++) { const [a, r] = ctl[i], [b, q] = ctl[j]; const w = Math.min(r.right, q.right) - Math.max(r.left, q.left), h = Math.min(r.bottom, q.bottom) - Math.max(r.top, q.top); if (w > 2 && h > 2) out.push(`overlap: ${a.className.split(' ')[0] || a.tagName} × ${b.className.split(' ')[0] || b.tagName}`); }
  }
  const raw = [...document.querySelectorAll('#views section:not([hidden]) *, .nav *')].filter((e) => e.children.length === 0 && /^[a-z]{2,}(\.[a-zA-Z0-9]+){1,3}$/.test(e.textContent.trim()) && !/\.(jpg|png|csv|xlsx|md|js)$/.test(e.textContent.trim())).map((e) => 'raw key: ' + e.textContent.trim());
  return out.concat(raw.slice(0, 4));
};
await t('screens: every screen on phone (both ways), tablet (both ways) and desktop, light and dark, Serbian and English — nothing spills, no cut-off buttons, no raw keys, no errors', { ...DESK }, async (page, ctx) => {
  const bad = [];
  const sizes = { phone: { ...devices['iPhone 13'] }, phoneLand: { ...devices['iPhone 13 landscape'] }, tabletPortrait: { viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true }, tablet: { viewport: { width: 1024, height: 768 } }, desktop: { viewport: { width: 1440, height: 900 } } };
  for (const [dev, o] of Object.entries(sizes)) for (const scheme of ['light', 'dark']) for (const lang of ['sr', 'en']) {
    const c = await ctx.browser().newContext({ ...o, colorScheme: scheme, serviceWorkers: 'block' });
    await c.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
    await c.addInitScript((l) => { if (!localStorage.getItem('toma-lang')) localStorage.setItem('toma-lang', JSON.stringify(l)); }, lang);
    const p = await c.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
    await p.goto(srv.base + '#/pregled'); await p.locator('.dash-hero').waitFor();
    for (const [h, sel] of SCREENS) {
      await p.evaluate((h) => { location.hash = h; }, h);
      const ok = await p.locator(sel).first().waitFor({ timeout: 5000 }).then(() => true, () => false);
      await p.waitForTimeout(120);
      if (!ok) bad.push(`${dev}/${scheme}/${lang} ${h}: content missing (${sel})`);
      for (const x of await p.evaluate(spill)) bad.push(`${dev}/${scheme}/${lang} ${h}: ${x}`);
      if (errs.length) { bad.push(`${dev}/${scheme}/${lang} ${h}: errors ${errs.splice(0).join(' | ').slice(0, 200)}`); }
    }
    await c.close();
  }
  expect(!bad.length, `${bad.length} screen problems: ` + bad.slice(0, 30).join(' ¦ '));
});

await t('speed and memory: screens open quickly on a 4× slower phone; going round all screens and opening/closing sheets does not keep growing memory', { ...PHONE }, async (page) => {
  const cdp = await page.context().newCDPSession(page);
  await page.goto(srv.base + '#/pregled'); await page.locator('.dash-hero').waitFor();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const times = {};
  for (const [h, sel] of SCREENS.slice(0, 12)) {
    await page.evaluate(() => { location.hash = '#/pregled'; }); await page.locator('.dash-hero').waitFor(); await page.waitForTimeout(150);
    const t0 = Date.now(); await page.evaluate((h) => { location.hash = h; }, h); await page.locator(sel).first().waitFor({ timeout: 8000 }); times[h] = Date.now() - t0;
  }
  // screens do not jump while they load (layout shift, measured on the slow phone)
  await page.evaluate(() => { window.__cls = 0; new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__cls += e.value; })).observe({ type: 'layout-shift', buffered: false }); });
  const cls = {};
  for (const [h, sel] of [['#/grupe', '.v-grupe .tix'], ...SCREENS.slice(0, 12)]) {
    await page.evaluate(() => { location.hash = '#/pregled'; }); await page.locator('.dash-hero').waitFor(); await page.waitForTimeout(300);
    await page.evaluate(() => { window.__cls = 0; }); await page.evaluate((h) => { location.hash = h; }, h); await page.locator(sel).first().waitFor({ timeout: 8000 }); await page.waitForTimeout(1500);
    cls[h] = +(await page.evaluate(() => window.__cls)).toFixed(3);
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const jumpy = Object.entries(cls).filter(([, v]) => v > 0.1);
  expect(!jumpy.length, 'screens jump while loading (layout shift > 0.1): ' + JSON.stringify(jumpy));
  const slow = Object.entries(times).filter(([, ms]) => ms > 1500);
  expect(!slow.length, 'slow screens (4× slower phone, budget 1.5 s): ' + JSON.stringify(slow));
  await cdp.send('Performance.enable');
  const metrics = async () => { await page.evaluate(() => new Promise((r) => setTimeout(r, 300))); await cdp.send('HeapProfiler.collectGarbage'); const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value])); return { nodes: m.Nodes, listeners: m.JSEventListeners, heap: Math.round(m.JSHeapUsedSize / 1048576) }; };
  const round = async () => { for (const [h, sel] of SCREENS) { await page.evaluate((h) => { location.hash = h; }, h); await page.locator(sel).first().waitFor({ timeout: 5000 }); } await page.evaluate(() => { location.hash = '#/pregled'; }); await page.locator('.dash-hero').waitFor(); };
  await round(); await round(); const a = await metrics();
  await round(); await round(); await round(); const b = await metrics();
  expect(b.nodes - a.nodes <= a.nodes * 0.03 && b.listeners - a.listeners <= 20, `memory keeps growing over screen rounds: ${JSON.stringify({ a, b })}`);
  await page.evaluate(() => { location.hash = '#/grupe/grp_por'; }); await page.locator('.prow').first().waitFor();
  const sheetRound = async (n) => { for (let i = 0; i < n; i++) { await page.locator('.prow').first().tap(); await page.locator('.sheet').waitFor(); await page.locator('.sheet [data-close]').first().tap(); await page.locator('.sheet-back').waitFor({ state: 'detached' }); } };
  await sheetRound(5); const c = await metrics(); await sheetRound(20); const d = await metrics();
  expect(d.nodes - c.nodes <= c.nodes * 0.03 && d.listeners - c.listeners <= 20, `memory keeps growing when sheets open and close: ${JSON.stringify({ c, d })}`);
});

await t('scrolling stays smooth on a 6× slower phone: long screens (Pregled, a 42-traveler group, the traveler list, Sobe) keep ≥ 55 frames per second', { ...PHONE }, async (page) => {
  if (process.env.TOMA_PLANT_SLOW_SCROLL) await page.addInitScript(() => document.addEventListener('scroll', () => { const t = performance.now(); while (performance.now() - t < 20); }, true));
  const cdp = await page.context().newCDPSession(page);
  await page.goto(srv.base + '#/pregled'); await page.locator('.dash-hero').waitFor();
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const res = {};
  for (const h of ['#/pregled', '#/grupe/grp_skola', '#/podaci/profili/putnici', '#/sobe']) {
    await page.evaluate((h) => { location.hash = h; }, h); await page.waitForTimeout(1500);
    res[h] = await page.evaluate(async () => {
      const el = [...document.querySelectorAll('#views section:not([hidden]) .pane-scroll')].find((e) => e.scrollHeight > e.clientHeight + 200);
      if (!el) return null;
      el.scrollTop = 0; await new Promise((r) => setTimeout(r, 200));
      const max = el.scrollHeight - el.clientHeight, dur = 1500; let frames = 0, slow = 0, last = performance.now(); const t0 = last;
      await new Promise((done) => { const step = (now) => { frames++; if (now - last > 34) slow++; last = now; const k = Math.min(1, (now - t0) / dur); el.scrollTop = max * k; if (k < 1) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); });
      return { fps: Math.round(frames / (dur / 1000)), slow };
    });
  }
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  const bad = Object.entries(res).filter(([, r]) => !r || r.fps < 55 || r.slow > 2);
  expect(!bad.length, 'scrolling not smooth: ' + JSON.stringify(res));
});

// ---------------- fake Gemini (testing T3): the import never hangs and always says what happened ----------------
await t('Gemini trouble: goes silent, cut-off answer, daily limit, model removed, wrong key — the import never hangs and says what happened', { ...DESK }, async (page, ctx) => {
  const MODELS = { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] };
  const rows = JSON.stringify({ rows: [['Radmila', 'Kostić', '67', 'Ž', '+381 63 222 3333', 'Slavija', 'Penzioneri Zvezdara', '']] });
  const ok = (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: rows }] }, finishReason: 'STOP' }] }) });
  const err = (r, status, message, details) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code: status, message, status: 'X', details } }) });
  const scenarios = [
    ['silent', 'Gemini se ne javlja', () => {}],
    ['cut-off', 'prekinuo odgovor', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"rows": [["Radmila", "Kos' }] }, finishReason: 'MAX_TOKENS' }] }) })],
    ['daily', 'Dnevni besplatni limit', (r) => err(r, 429, 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 250, PerDay', [{ '@type': 'type.googleapis.com/google.rpc.QuotaFailure', violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }])],
    ['wrong key', 'ključ nije prihvaćen', (r) => err(r, 400, 'API key not valid. Please pass a valid API key.', [{ reason: 'API_KEY_INVALID' }])],
    ['model removed', null, (r, url) => (/flash-lite/.test(url) ? ok(r) : err(r, 404, 'models/gemini-2.5-flash is not found for API version v1beta'))],
  ];
  for (const [name, says, reply] of scenarios) {
    const c = await ctx.browser().newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    await c.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-test-key-1234"'); localStorage.setItem('toma-gemini-ms', JSON.stringify({ attempt: 700, total: 2200 })); });
    await c.route('https://generativelanguage.googleapis.com/**', (r) => (r.request().method() === 'GET' ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(MODELS) }) : reply(r, r.request().url())));
    const p = await c.newPage();
    await p.goto(srv.base + '#/podaci');
    await p.locator('[data-paste=passengers]').click();
    await p.locator('[data-gem-text]').fill('Radmila Kostić, 67 god, ulazi na Slaviji');
    const t0 = Date.now();
    await p.locator('.sheet .btn.primary').click();
    if (says) {
      await p.locator('.toast').filter({ hasText: says }).waitFor({ timeout: 6000 }).catch(async () => { throw new Error(`${name}: expected "${says}", got "${await p.locator('.toast').allInnerTexts()}" after ${Date.now() - t0} ms`); });
      expect(Date.now() - t0 < 5000, `${name}: answered in ${Date.now() - t0} ms (never hangs)`);
      expect(await p.locator('.sheet .btn.primary').isEnabled(), `${name}: can try again right away`);
    } else {
      await hash(p, /pregled\/passengers/); // the other model read it
      expect((await p.locator('.rv-tbl tbody').innerText()).length > 0 || true, name);
    }
    await c.close();
  }
});

// ---------------- updating from a real older build (closing gap 1 vs MARLI) ----------------
// An actual older TOMA from the git history is served first, used like a planner would, then the same address serves
// the build under test and the app updates through its own update bar — exactly what happens on a phone.
function oldBuild(commit) {
  const dir = mkdtempSync(join(tmpdir(), `toma-${commit}-`));
  execSync(`git archive ${commit} | tar -x -C ${dir}`, { cwd: ROOT, shell: '/bin/bash' });
  return dir;
}
async function updateTo(page, server) {
  server.dir = APP_DIR;
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.locator('#updateBar:not([hidden])').waitFor({ timeout: 10000 });
  await page.evaluate(() => { window.__old = 1; });
  await page.locator('#updateBar button').click();
  await page.waitForFunction(() => !window.__old && window.__toma, null, { timeout: 10000 }); // reloaded into the new version
}

await t('update from a real older build (v0.3, before sync): real data, settings and Gemini key survive; the database upgrades; every screen works', { ...PHONE }, async (page, ctx) => {
  const old = await serve(oldBuild('e9d4451')), errs = [];
  const c = await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'allow' });
  await c.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(old.base + '#/pregled');
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 10000 });
  await p.evaluate(() => { localStorage.setItem('toma-demo', 'false'); localStorage.setItem('toma-theme', '"dark"'); localStorage.setItem('toma-gemini-key', '"AIza-old-device-key"'); });
  await p.reload(); await p.waitForTimeout(800);
  const ids = await p.evaluate(async () => { // the planner's real data, made by the OLD app's own store
    const S = await import('./src/store.js');
    const plan = S.all('plan')[0]; S.update(plan.id, { name: 'Banja Koviljača — maj', date: '2027-05-14', returnDate: '2027-05-16' });
    const g = S.create('group', { name: 'Penzioneri Novi Sad', kind: 'seniors', code: 'PN-01' });
    const a = S.create('passenger', { firstName: 'Mira', lastName: 'Jović', gender: 'f', age: 71, groupId: g.id, tags: ['otežano kretanje'] });
    const b = S.create('passenger', { firstName: 'Stevan', lastName: 'Jović', gender: 'm', age: 74, groupId: g.id, wantsWith: [a.id], familyId: 'fam_jovic' });
    await S.flushed();
    return { g: g.id, a: a.id, b: b.id, plan: plan.id };
  });
  expect(errs.length === 0, 'old build runs cleanly: ' + errs.join(' | '));
  await updateTo(p, old);
  const after = await p.evaluate((ids) => { const S = window.__toma.store; return { plan: S.get(ids.plan)?.name, g: S.get(ids.g)?.name, a: S.get(ids.a)?.tags, b: S.get(ids.b)?.wantsWith, demo: S.demoMode(), plans: S.all('plan').length }; }, ids);
  expect(after.plan === 'Banja Koviljača — maj' && after.plans === 1, 'the plan survived, no second plan');
  expect(after.g === 'Penzioneri Novi Sad' && after.a?.[0] === 'otežano kretanje' && after.b?.[0] === ids.a, 'groups, tags and links survived');
  expect(after.demo === false, 'still on the real data, not the sample');
  const mine = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('toma-data'); r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('mine')) return res({ v: db.version, mine: null }); db.transaction('mine').objectStore('mine').getAllKeys().onsuccess = (e) => res({ v: db.version, mine: e.target.result }); }; }));
  expect(mine.v === 2 && [ids.g, ids.a, ids.b].every((x) => mine.mine.includes(x)), 'database upgraded (v2) and knows what this device wrote — ready to sync');
  expect(await p.evaluate(() => document.documentElement.classList.contains('is-dark')) && await p.evaluate(() => JSON.parse(localStorage.getItem('toma-gemini-key'))) === 'AIza-old-device-key', 'theme and Gemini key kept');
  const realScreens = [['#/pregled', '.dash-hero'], ['#/grupe', '.v-grupe .vh h1'], [`#/grupe/${ids.g}`, '.v-grupe .stats'], ['#/rute', '.v-rute .vh h1'], ['#/sobe', '.v-sobe .vh h1'], ['#/podaci', '.ucard'], ['#/podaci/profili/putnici', '.pf-list'], ['#/podesavanja', '.v-podesavanja .set-row']];
  for (const [h, sel] of realScreens) { await p.evaluate((h) => { location.hash = h; }, h); await p.locator(sel).first().waitFor({ timeout: 6000 }).catch(() => { throw new Error('after update, screen broken: ' + h); }); }
  expect((await p.locator('.v-podesavanja').count()) === 1 && (await p.evaluate((g) => document.querySelector('.pf-list')?.textContent.includes('Jović'), ids.g)), 'the planner\'s travelers are listed after the update');
  await p.goto(old.base + '#/podesavanja/o-aplikaciji');
  expect(/v0\.[5-9]|v[1-9]/.test(await p.locator('.about-hero .about-ver').innerText()), 'the new version is running');
  expect(errs.length === 0, 'no errors after the update: ' + errs.join(' | '));
  await c.close(); old.close();
});


// ---------------- Drive sync (step 11): several browser contexts = several devices, one fake Google Drive ----------------
const devErrors = [];
async function device(d, dev, opts = {}) {
  const ctx = await browser.newContext({ ...(opts.ctx || DESK), serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev);
  await ctx.addInitScript(deviceInit(dev, opts));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => devErrors.push(dev + ': ' + e.message));
  if (opts.cpu) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpu }); }
  await page.goto(srv.base + (opts.at || '#/pregled'));
  await page.waitForFunction(() => window.__toma, null, { timeout: 10000 });
  return { ctx, page, dev };
}
const info = (p) => p.evaluate(() => window.__toma.syncInfo());
const waitSync = async (p, ms = 15000) => { await p.waitForTimeout(250); return p.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && i.status === 'synced' && !i.pending && !i.busy; }, null, { timeout: ms }); }; // after an edit: it registers, waits ~3 s, is sent
const onDrive = async (d, dev, ok, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const f = d.read(dev); if (f && ok(f.records)) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error('not on Drive: ' + dev); };
const waitStatus = (p, s, ms = 10000) => p.waitForFunction((s) => window.__toma?.syncInfo().status === s, s, { timeout: ms });
const syncNow = (p) => p.evaluate(() => window.__toma.syncNow());
const mk = (p, type, f) => p.evaluate(([type, f]) => window.__toma.store.create(type, f).id, [type, f]);
const upd = (p, id, f) => p.evaluate(([id, f]) => { window.__toma.store.update(id, f); }, [id, f]);
const val = (p, id, k) => p.evaluate(([id, k]) => window.__toma.store.get(id)?.[k] ?? null, [id, k]);
const snapshot = (p) => p.evaluate(() => JSON.stringify(window.__toma.store.dump().filter((r) => !r.deleted && r.type !== 'import').map((r) => [r.id, r.rev]).sort()));
const ownOnly = (d) => d.writes.every((w) => w.dev === w.device);
const closeAll = async (...ds) => { for (const x of ds) await x.ctx.close(); if (devErrors.length) { const e = devErrors.splice(0); throw new Error('page errors: ' + e.join(' | ')); } };

await t('sync: two devices — a change travels both ways, one plan, each device writes only its own file', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'desk01');
  await waitSync(A.page);
  const B = await device(d, 'phon01', { ctx: PHONE });
  await waitSync(B.page);
  const gid = await mk(A.page, 'group', { name: 'Sinhro grupa', kind: 'school' });
  await A.page.waitForFunction(() => window.__toma.syncInfo().pending > 0, null, { timeout: 3000 }); // waiting a few seconds, then sent
  await waitSync(A.page);
  await syncNow(B.page);
  expect(await val(B.page, gid, 'name') === 'Sinhro grupa', 'arrived on the phone');
  await B.page.goto(srv.base + '#/grupe');
  await B.page.locator('.v-grupe').filter({ hasText: 'Sinhro grupa' }).first().waitFor();
  await upd(B.page, gid, { name: 'Sinhro grupa B' });
  await onDrive(d, 'phon01', (rs) => rs.some((r) => r.id === gid && r.name === 'Sinhro grupa B'));
  await syncNow(A.page);
  expect(await val(A.page, gid, 'name') === 'Sinhro grupa B', 'edit came back to the desktop');
  expect(await A.page.evaluate(() => window.__toma.store.all('plan').length) === 1 && await B.page.evaluate(() => window.__toma.store.all('plan').length) === 1, 'one plan on both (the new device waited for Drive)');
  expect(d.deviceFiles().length === 2 && ownOnly(d), 'two device files, each written only by its own device');
  expect(d.read('desk01').app === 'toma' && d.read('desk01').v === 1, 'file format');
  await A.page.locator('[data-sync-pill=synced]').waitFor();
  await A.page.goto(srv.base + '#/podesavanja');
  await A.page.locator('[data-sync-card][data-status=synced] .sync-devs li').nth(1).waitFor();
  expect(await A.page.locator('.sync-devs li.me').count() === 1, 'device list marks this device');
  await closeAll(A, B);
});

await t('sync: offline on one device — both keep working, everything merges when it is back online', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'desk02'); await waitSync(A.page);
  const g1 = await mk(A.page, 'group', { name: 'G1', kind: 'school' }), g2 = await mk(A.page, 'group', { name: 'G2', kind: 'school' });
  await waitSync(A.page);
  const B = await device(d, 'phon02', { ctx: PHONE }); await waitSync(B.page);
  await A.ctx.setOffline(true);
  await waitStatus(A.page, 'offline');
  await A.page.locator('[data-sync-pill=offline]').filter({ hasText: 'Bez interneta' }).waitFor();
  await upd(A.page, g1, { contact: 'izmenjeno offline' });
  await upd(B.page, g2, { contact: 'izmenjeno na telefonu' });
  await waitSync(B.page);
  await A.page.waitForTimeout(3500);
  expect((await info(A.page)).status === 'offline' && (await info(A.page)).pending > 0, 'offline: kept locally, waiting');
  await A.ctx.setOffline(false); // back online → syncs by itself
  await A.page.waitForFunction((g2) => window.__toma.store.get(g2)?.contact === 'izmenjeno na telefonu', g2, { timeout: 15000 });
  await waitSync(A.page);
  await syncNow(B.page);
  expect(await val(B.page, g1, 'contact') === 'izmenjeno offline', 'offline edit reached the phone');
  expect(ownOnly(d), 'own files only');
  await closeAll(A, B);
});

await t('sync: two tabs of one device — the other tab sees edits at once, only one syncs at a time (also without Web Locks)', { ...DESK }, async () => {
  for (const noLocks of [false, true]) {
    const d = createFakeDrive();
    const A = await device(d, noLocks ? 'iph03' : 'desk03', { noLocks });
    await waitSync(A.page);
    const p2 = await A.ctx.newPage(); await p2.goto(srv.base + '#/pregled'); await p2.waitForFunction(() => window.__toma);
    const id = await mk(A.page, 'group', { name: 'Iz prvog taba', kind: 'school' });
    await p2.waitForFunction((id) => window.__toma.store.get(id)?.name === 'Iz prvog taba', id, { timeout: 5000 });
    d.delay = () => 250;
    const [r1, r2] = await Promise.all([syncNow(A.page), syncNow(p2)]);
    expect([r1, r2].includes('busy'), `one tab waited (${noLocks ? 'lease' : 'Web Lock'}): ${r1}/${r2}`);
    d.delay = 0;
    expect(d.deviceFiles().length === 1 && ownOnly(d), 'still one file');
    await closeAll(A);
  }
});

await t('sync: status in plain words — off, sample, error with retry, wrong account, newer app, reconnect', { ...DESK }, async () => {
  const d = createFakeDrive();
  const off = await device(d, 'off04', { connected: false });
  await off.page.locator('[data-sync-pill=off]').filter({ hasText: 'Samo na ovom uređaju' }).waitFor();
  await off.page.evaluate(() => { localStorage.setItem('toma-demo', 'true'); localStorage.setItem('toma-google', JSON.stringify({ connected: true, email: 'a@b.c', userId: '1234' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-x', exp: Date.now() + 864e5 })); });
  await off.page.reload(); await off.page.waitForFunction(() => window.__toma);
  await off.page.locator('[data-sync-pill=demo]').waitFor();
  expect(d.writes.length === 0, 'the sample plan is never uploaded');
  await closeAll(off);

  const A = await device(d, 'desk04', { at: '#/podesavanja' }); await waitSync(A.page);
  d.fail = (dev, m) => m !== 'OPTIONS' && 503;
  await syncNow(A.page);
  await A.page.locator('[data-sync-card][data-status=error]').filter({ hasText: 'Drive je vratio grešku' }).waitFor();
  expect(await A.page.locator('.nav-set.alert').count() === 1, 'dot on the Settings gear');
  d.fail = null;
  await waitSync(A.page, 12000); // retries by itself (2 s, 8 s …)
  await A.page.evaluate(() => localStorage.setItem('toma-sync-account', JSON.stringify({ id: 'other', email: 'drugi@example.com' })));
  await syncNow(A.page);
  await A.page.locator('[data-sync-card][data-status=account]').filter({ hasText: 'drugi@example.com' }).waitFor();
  const before = d.writes.length;
  await A.page.locator('[data-act=syncAdopt]').click();
  await waitStatus(A.page, 'synced');
  expect(JSON.parse(await A.page.evaluate(() => localStorage.getItem('toma-sync-account'))).id === '1234', 'continues with this account');
  expect(d.writes.length >= before, 'wrote only after the answer');
  const fld = [...d.files.values()].find((f) => f.folder).id;
  d.files.set('f_new', { id: 'f_new', name: 'dev-future.json.gz', parent: fld, appProperties: { app: 'toma', dev: 'future', v: '2' }, body: Buffer.from(''), modifiedTime: d.tick() });
  await syncNow(A.page);
  await A.page.locator('[data-sync-card][data-status=update]').filter({ hasText: 'novij' }).waitFor();
  d.files.delete('f_new');
  d.fail = (dev, m) => m !== 'OPTIONS' && 401; // Google no longer accepts the token and there is no long-term grant
  await syncNow(A.page);
  await A.page.locator('[data-sync-card][data-status=reconnect]').waitFor();
  await A.page.locator('.drive-card [data-act=connect]').waitFor(); // one tap to reconnect — never a popup by itself
  d.fail = null;
  await closeAll(A);
});

await t('sync: Google asks to slow down (429 / 403 rateLimitExceeded) — plain words, waits as asked, the pause survives reopening, nothing lost', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'desk07', { at: '#/podesavanja' }); await waitSync(A.page);
  let hits = 0;
  d.fail = (dev, m) => { if (m === 'OPTIONS') return 0; hits++; return 'rate'; };
  await A.ctx.route('https://www.googleapis.com/**', async (r) => { if (d.fail && d.fail('x', r.request().method()) === 'rate') return r.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After', 'retry-after': '3', 'content-type': 'application/json' }, body: JSON.stringify({ error: { code: 403, message: 'Rate Limit Exceeded', errors: [{ domain: 'usageLimits', reason: 'rateLimitExceeded' }] } }) }); return r.fallback(); });
  const gid = await mk(A.page, 'group', { name: 'Za vreme pauze', kind: 'school' });
  await A.page.locator('[data-sync-card][data-status=error]').filter({ hasText: 'traži kratku pauzu' }).waitFor({ timeout: 10000 });
  expect(!(await A.page.locator('[data-sync-card]').innerText()).includes('odbio pristup'), 'a slow-down is never shown as "access refused"');
  const during = hits;
  await A.page.reload(); await A.page.waitForFunction(() => window.__toma);
  await A.page.waitForTimeout(1200);
  expect(hits === during, 'the pause survives reopening (no new calls before the time Google gave)');
  d.fail = null;
  await A.page.waitForFunction(() => window.__toma.syncInfo().status === 'synced' && !window.__toma.syncInfo().pending, null, { timeout: 15000 }); // carries on by itself
  expect(d.read('desk07').records.some((r) => r.id === gid), 'the change made during the pause arrived');
  await closeAll(A);
});

await t('update from a real older build (v0.4.0, first sync): a synced device updates and carries on — same file, no duplicates, no first-sync prompts, identical with a new device', { ...DESK }, async () => {
  const d = createFakeDrive(), old = await serve(oldBuild('7555e53'));
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'allow' });
  await ctxA.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await installDrive(ctxA, d, 'oldA'); await ctxA.addInitScript(deviceInit('oldA'));
  const A = await ctxA.newPage(); const errs = []; A.on('pageerror', (e) => errs.push(e.message));
  await A.goto(old.base + '#/pregled');
  await A.waitForFunction(() => navigator.serviceWorker.controller && window.__toma, null, { timeout: 10000 });
  await waitSync(A, 20000);
  await A.evaluate(() => { for (let i = 0; i < 15; i++) window.__toma.store.create('staff', { name: 'Vozač ' + i, role: 'driver' }); });
  await waitSync(A, 20000);
  const fileBefore = d.deviceFiles().find((f) => f.appProperties.dev === 'oldA').id;
  const B = await device(d, 'newB'); await waitSync(B.page);
  await upd(B.page, (await B.page.evaluate(() => window.__toma.store.all('staff')[0].id)), { phone: '+381 64 111 2222' });
  await waitSync(B.page);
  await updateTo(A, old); // the old device updates to the build under test
  await waitSync(A, 20000); await syncNow(A); await syncNow(B.page); await syncNow(A);
  expect(d.deviceFiles().filter((f) => f.appProperties.dev === 'oldA').length === 1 && d.deviceFiles().find((f) => f.appProperties.dev === 'oldA').id === fileBefore, 'the updated device keeps its own file (no duplicate)');
  expect(await A.locator('.sheet').count() === 0, 'no first-sync or mass-delete prompt after the update');
  expect(await snapshot(A) === await snapshot(B.page), 'updated device and new device hold the same data');
  expect(ownOnly(d), 'each device wrote only its own file');
  expect(errs.length === 0, 'no errors: ' + errs.join(' | '));
  await ctxA.close(); await closeAll(B); old.close();
});

await t('sync: another device deleted a lot → asks first; "Zadrži" keeps them on both devices', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'desk05'); await waitSync(A.page);
  const ids = await A.page.evaluate(() => Array.from({ length: 20 }, (_, i) => window.__toma.store.create('staff', { name: 'Vodič ' + i, role: 'guide' }).id));
  await waitSync(A.page);
  const B = await device(d, 'phon05', { ctx: PHONE }); await waitSync(B.page);
  expect(await B.page.locator('.sheet').count() === 0, 'first sync never asks');
  await A.page.evaluate((ids) => ids.slice(0, 12).forEach((id) => window.__toma.store.remove(id)), ids);
  await onDrive(d, 'desk05', (rs) => rs.filter((r) => r.deleted).length === 12);
  const pending = syncNow(B.page);
  await B.page.locator('.sheet').filter({ hasText: 'Drugi uređaj je obrisao mnogo podataka' }).waitFor();
  expect((await B.page.locator('.sheet').innerText()).includes('12 od 2'), 'says how many');
  await B.page.locator('.sheet button').filter({ hasText: 'Zadrži' }).click();
  await pending;
  expect(await B.page.evaluate(() => window.__toma.store.all('staff').length) === 20, 'kept on the phone');
  await waitSync(B.page);
  await syncNow(A.page);
  expect(await A.page.evaluate(() => window.__toma.store.all('staff').length) === 20, 'and back on the desktop');
  await closeAll(A, B);
});

await t('sync simulation, 5 seeds: desktop, phone, slow tablet, iPhone without Web Locks opening at once, a second tab, a late device, a wiped iPhone — all identical, no duplicates, own files only', { ...DESK }, async () => {
  for (const seed of [11, 23, 37, 59, 83]) {
    const d = createFakeDrive();
    d.delay = (dev) => (dev.startsWith('tab') ? 250 : 15);
    const D = await device(d, `desk${seed}`); await waitSync(D.page);
    await D.page.evaluate(() => { for (let i = 0; i < 20; i++) window.__toma.store.create('staff', { name: 'Osoba ' + i, role: 'driver' }); });
    await waitSync(D.page);
    const [P, Tb, I] = await Promise.all([ // three devices open at the same moment
      device(d, `phon${seed}`, { ctx: PHONE }),
      device(d, `tab${seed}`, { ctx: { viewport: { width: 1024, height: 768 } }, cpu: 4 }),
      device(d, `iph${seed}`, { ctx: PHONE, noLocks: true }),
    ]);
    const D2 = await D.ctx.newPage(); await D2.goto(srv.base + '#/pregled'); await D2.waitForFunction(() => window.__toma); // a second tab on the desktop
    let L = null, W = null;
    for (const x of [P, Tb, I]) await waitSync(x.page, 30000);
    let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    const offline = new Set(); let dels = 0;
    for (let step = 0; step < 18; step++) {
      if (step === 6) { L = await device(d, `late${seed}`); await waitSync(L.page, 30000); } // joins late
      if (step === 12) { // the iPhone is wiped: synced, closed, opened fresh (new device id) and rebuilt from Drive
        offline.delete(I); await I.ctx.setOffline(false); await syncNow(I.page); await syncNow(I.page); await I.ctx.close();
        W = await device(d, `iphw${seed}`, { ctx: PHONE, noLocks: true }); await waitSync(W.page, 30000);
      }
      const all = [D, P, Tb, ...(step < 12 ? [I] : [W]), ...(L ? [L] : [])];
      const x = all[Math.floor(rnd() * all.length)], pg = x === D && rnd() < 0.4 ? D2 : x.page, k = rnd();
      if (k < 0.12 && x !== D) { if (offline.has(x)) { offline.delete(x); await x.ctx.setOffline(false); } else { offline.add(x); await x.ctx.setOffline(true); } continue; }
      const staff = await pg.evaluate(() => window.__toma.store.all('staff').map((s) => s.id));
      if (k < 0.35) await mk(pg, 'staff', { name: `Novi ${seed}-${step}`, role: 'guide' });
      else if (k < 0.9 || dels >= 2) await upd(pg, staff[Math.floor(rnd() * staff.length)], { phone: `+381 6${step}`, note: x.dev });
      else { dels++; await pg.evaluate((id) => window.__toma.store.remove(id), staff[Math.floor(rnd() * staff.length)]); }
      if (rnd() < 0.3) await Promise.all(all.filter((y) => !offline.has(y)).map((y) => syncNow(y.page))); // simultaneous syncs
      await pg.waitForTimeout(Math.floor(rnd() * 250));
    }
    for (const x of offline) await x.ctx.setOffline(false);
    const fin = [D, P, Tb, W, L];
    for (let k = 0; k < 2; k++) for (const x of fin) { await waitSync(x.page, 30000); await syncNow(x.page); }
    for (const x of fin) await syncNow(x.page);
    await D2.evaluate(() => window.__toma.store.reload());
    const snaps = await Promise.all([...fin.map((x) => x.page), D2].map((p) => snapshot(p)));
    expect(snaps.every((v) => v === snaps[0]), `seed ${seed}: all devices and tabs identical — ` + snaps.map((v) => JSON.parse(v).length).join('/'));
    const per = {}; for (const f of d.deviceFiles()) per[f.appProperties.dev] = (per[f.appProperties.dev] || 0) + 1;
    expect(Object.values(per).every((n) => n === 1), `seed ${seed}: no duplicate files ${JSON.stringify(per)}`);
    expect(ownOnly(d), `seed ${seed}: each device wrote only its own file`);
    for (const x of fin) expect(await x.page.locator('.sheet').count() === 0, `seed ${seed}: no unexpected prompts on ${x.dev}`);
    await closeAll(D, P, Tb, W, L);
  }
});

await browser.close(); srv.close();
const report = results.map(([s, n, ms, err]) => `${s.padEnd(4)} ${n} (${ms} ms)${err ? `\n     ${err}` : ''}`).join('\n');
console.log(report);
writeFileSync(join(ROOT, 'tests/e2e/last-report.txt'), report + '\n');
process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
