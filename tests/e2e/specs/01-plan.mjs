// Planning with own data: trip details, pickup places, search, navigation, reminders, driver sheet, parents' page.
/* eslint-disable no-unused-vars */
import { sheetsSettled } from '../lib.mjs';
import { t, expect, only, srv, browser, devices, chromium, ROOT, require, built, APP_DIR, DESK, PHONE, hash, errCount, realSheetHits, serve, createFakeDrive, installDrive, deviceInit, installGoogle, mkdtempSync, cpSync, writeFileSync, tmpdir, join, dirname, execSync } from '../lib.mjs';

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
  await page.locator('[data-gform] input[data-f=name]').fill('Nova grupa');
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
  await page.goto(srv.base + '#/pregled'); await page.locator('[data-e3] [data-act=trip], .dash-trip').first().click(); // an empty own plan shows the three steps (E3): step 1 is the trip details
  const f = (k) => page.locator(`[data-trip] [data-f=${k}]`);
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
  await page.locator('[data-e3] .e3-step.done .e3-name').waitFor();
  expect((await page.locator('.e3-name').innerText()).includes('Tara — ekskurzija'), 'step 1 shows the saved trip name and dates');
  await page.evaluate(() => { const S = window.__toma.store, pl = S.all('plan')[0], g = S.create('group', { name: 'G1', kind: 'school', planId: pl.id, order: 0 }); S.create('passenger', { firstName: 'Ana', lastName: 'Ilić', groupId: g.id, planId: pl.id, gender: 'f' }); }); // with travelers the normal Pregled (the hero) takes over
  await page.locator('.dh-main h1').waitFor();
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
  await sh.locator('[data-f=name]').fill('Slavija'); await sh.locator('[data-f=city]').fill('Beograd');
  await sh.locator('.pin-map.leaflet-container').waitFor();
  await page.waitForTimeout(400);
  await sh.locator('.pin-map').click({ position: { x: 200, y: 120 } });
  await sh.locator('[data-pin-tag]:not(.warn)').waitFor();
  await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction(() => window.__toma.store.all('place').some((x) => x.name === 'Slavija' && Number.isFinite(x.lat) && Number.isFinite(x.lng) && x.kind === 'pickup'));
  // a place saved without a pin is listed with the warning
  await page.locator('[data-prof-new=place]').click();
  await sh.locator('[data-f=name]').fill('Spens'); await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.locator('.pf-place', { hasText: 'Spens' }).locator('[data-noloc]').waitFor();
  expect(await page.locator('.pf-place', { hasText: 'Slavija' }).locator('[data-noloc]').count() === 0, 'pinned place has no warning');
  await sheetsSettled(page); // the saved sheet's history step must land first, or it undoes the next address change (flaky under load: stayed on Mesta)
  // a new hotel has no made-up location
  await page.goto(srv.base + '#/podaci/profili/hoteli'); await page.locator('[data-prof-new=hotel]').click();
  expect(await sh.locator('[data-pin-tag].warn').count() === 1, 'new hotel starts without a location');
  await sh.locator('[data-f=name]').fill('Vila Javor'); await sh.getByRole('button', { name: 'Sačuvaj' }).click();
  await page.waitForFunction(() => window.__toma.store.all('hotel').some((h) => h.name === 'Vila Javor' && h.lat == null));
  await page.locator('.pf-hotel', { hasText: 'Vila Javor' }).locator('[data-noloc]').waitFor();
  await sheetsSettled(page); // the sheet closes through a history step: a hash change before it lands would be undone by it
  // traveler form: "+ Novo mesto polaska…" creates the place and selects it
  await page.evaluate((h) => { location.hash = h; }, '#/grupe/' + gid); await page.waitForFunction((h) => location.hash === h, '#/grupe/' + gid); await page.locator('[data-act=newPax]').first().click(); // (a hash change, not a goto: a same-page goto under load sometimes left the old screen up)
  const pax = page.locator('form.pax-form');
  await pax.locator('[data-f=firstName]').fill('Mina'); await pax.locator('[data-f=lastName]').fill('Ilić'); await pax.locator('[data-f=age]').fill('13');
  await pax.locator('.csel:has([data-pickup]) button').click(); // the desktop picker (D9), as a person uses it
  await page.locator('.ctx-row', { hasText: 'Novo mesto polaska' }).click();
  await sh.locator('[data-f=name]').fill('Autobuska stanica'); await sh.locator('[data-f=city]').fill('Čačak');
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
const calOpen = async (p, label) => { // (several boarding places: the page first asks where the person boards)
  if (await p.locator('[data-mine]').count()) { await p.locator('[data-mine]').first().click(); }
  // opens the menu of "Dodaj u kalendar", picks a row, returns what the page navigated to (the nav spy sees it; a real phone would open its calendar app)
  await p.evaluate(() => { window.__navLog = []; window.__tomaNavSpy = (u) => { window.__navLog.push(u); }; localStorage.removeItem('toma-cal-app'); });
  await p.locator('[data-act=cal]').click(); await p.locator('.menu-row').first().waitFor(); const _rows = await p.locator('.menu-row').allInnerTexts(); await p.locator('.menu-row', { hasText: label }).click({ timeout: 4000 }).catch((e) => { throw new Error('rows: ' + JSON.stringify(_rows) + ' wanted ' + label); });
  return p.evaluate(() => window.__navLog.at(-1));
};
const icsOf = (p, u) => (/^data:/.test(u) ? decodeURIComponent(u.slice(u.indexOf(',') + 1)) : p.evaluate((x) => fetch(x).then((r) => r.text()), u)); // iPhone-style: the entry travels in the data: URL
/** A link copied from the SAMPLE is a demo package (a sample link keeps nothing on the phone). Tests of what a phone keeps need the real kind: same package without the demo flag. */
const asReal = (page, url) => page.evaluate(async (u) => { const S = await import('./src/share.js'), i = u.indexOf('#d='); if (i < 0) return u; const pkg = await S.decodePkg(u.slice(i + 3)); if (!pkg.demo) return u; delete pkg.demo; pkg.exp = '2099-01-01'; return u.slice(0, i) + '#d=' + await S.encodePkg(pkg); }, url);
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
  expect(await sh.locator('[data-f=name]').inputValue() === 'Trg Slavija' && await sh.locator('[data-f=city]').inputValue() === 'Beograd', 'empty name and town filled from the result');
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
      await p.goto(srv.base + '#/podesavanja/napredno'); expect(await p.locator('[data-navapp]').inputValue() === 'waze', 'choice shown in Settings');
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
  expect((await navLog(page))[0] === 'https://wa.me/?text=PRIMER%20%E2%80%94%20Polazak%2005%3A30%20%E2%80%94%20Slavija', 'WhatsApp opens with the edited text (marked PRIMER: this is the sample)');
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
  const link = await asReal(page, await page.evaluate(() => navigator.clipboard.readText()));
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
  let dlSeen = false; p.on('download', () => { dlSeen = true; });
  const g = await calOpen(p, 'Google kalendar'), gd = decodeURIComponent(g || '');
  expect(/^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/.test(g) && /ctz=Europe%2FBelgrade/.test(g) && !dlSeen, 'the Google calendar opens (no file download): ' + g);
  expect(!/#|v\.html/.test(gd) && !/Ivana|Petar|Marko|Jovana/.test(gd) && !/\+\d{6,}|\d{3}[ -]\d{3}[ -]\d{3}/.test(gd), 'no link / #fragment, no passenger name, no phone in the Google link: ' + gd.slice(0, 300));
  const ics = await icsOf(p, await calOpen(p, /\.ics|Apple kalendar/));
  expect(/TRIGGER:-PT1H/.test(ics) && (ics.match(/TRIGGER/g) || []).length === 1 && /DTSTART;TZID=Europe\/Belgrade:\d{8}T053000/.test(ics) && !/#|v\.html/.test(ics.replace(/^PRODID.*$/m, '')) && !dlSeen, 'calendar entry with one alarm 1 h before, in the trip zone, no link: ' + ics.slice(0, 200));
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
  // each link opens as a fresh page, like a tap in Viber. (Changing only the part after # redraws the page a moment later —
  // reading the screen right away sometimes saw the previous sheet: this test failed that way in 2 of 9 full runs.)
  const open = async (d) => { await page.goto('about:blank'); await page.goto(srv.base + 'v.html#d=' + d); };
  const base = { v: 1, k: 'drv', exp: '2099-01-01', trip: 'Test', date: '2099-01-01', ag: '', ap: '', veh: ['V1', 'Bus', 'BG 1-AA'], drv: '', g: [] };
  const evil = await mk({ ...base, id: 'evil', trip: '<img src=x onerror="window.__pwned=1">', s: [['p', '<img src=x onerror="window.__pwned=1">', '', '', 44, 20, 330, ['<img src=x onerror="window.__pwned=1">'], 0], ['d', 'Hotel', '', '', 43, 19, 600, [], '<img src=x onerror="window.__pwned=1;document.title=\'HACK\'">']] });
  await open(evil); await page.locator('.vw-stop').first().waitFor(); await page.waitForTimeout(300);
  expect(await page.evaluate(() => !window.__pwned && document.title !== 'HACK' && !document.querySelector('img[onerror]')), 'forged link ran no code');
  // two sheets, same vehicle number and date, different vehicles: counts stay apart
  const a = await mk({ ...base, id: 'veh_a.p1', s: [['p', 'A', '', '', 44, 20, 330, ['Ana Anić', 'Bora Borić'], 0]] });
  const b = await mk({ ...base, id: 'veh_b.p2', s: [['p', 'B', '', '', NaN, NaN, 330, ['Ceca Cecić', 'Dule Dulić'], 0]] });
  await open(a); await page.locator('[data-count]').click(); await page.locator('.vw-pax').first().click(); await page.keyboard.press('Escape');
  await open(b); await page.locator('[data-count]').waitFor();
  expect((await page.locator('[data-count]').innerText()) === '0/2', 'sheet B does not inherit sheet A\'s count');
  expect(await page.locator('.vw-nav').count() === 0, 'no map button for a stop without a pin');
  // an expired sheet stored on the phone is removed when any sheet opens
  await page.evaluate(async () => { const S = await import('./src/share.js'); const old = await S.encodePkg({ v: 1, k: 'drv', id: 'old', exp: '2020-01-01', trip: 'Staro', date: '2019-12-30', veh: ['V9', '', ''], s: [['p', 'X', '', '', 44, 20, 300, ['Stari Putnik'], 0]] }); localStorage.setItem('toma-view-pkg-drv-old', JSON.stringify({ p: old, at: 1 })); localStorage.setItem('toma-view-count-drv-old', '{"0":["Stari Putnik"]}'); });
  await open(a); await page.locator('.vw-stop').first().waitFor();
  expect(await page.evaluate(() => !localStorage.getItem('toma-view-pkg-drv-old') && !localStorage.getItem('toma-view-count-drv-old')), 'expired names swept from the phone');
  expect(errs.length === 0, 'no page errors: ' + errs.join(' | '));
});

await t('touch targets (E2): on a phone the head-count and map buttons of the driver\'s page are at least 44 px, and a long stop name still fits', { ...PHONE }, async (page) => {
  await page.goto(srv.base + 'v.html');
  const d = await page.evaluate(async () => (await import('./src/share.js')).encodePkg({ v: 1, k: 'drv', id: 'e2.p', exp: '2099-01-01', trip: 'Test', date: '2099-01-01', ag: '', ap: '', veh: ['V1', 'Bus', 'BG 1-AA'], drv: '', g: [],
    s: [['p', 'Osnovna škola „Vuk Stefanović Karadžić“ — glavni ulaz', 'Novi Sad', 'Bulevar oslobođenja 12', 45.25, 19.84, 330, ['Ana Anić', 'Bora Borić'], 0], ['d', 'Hotel', '', '', 43.7, 19.7, 600, [], 2]] }));
  await page.goto('about:blank'); await page.goto(srv.base + 'v.html#d=' + d);
  await page.locator('.vw-stop').first().waitFor();
  const m = await page.evaluate(() => ({ cnt: [...document.querySelectorAll('.vw-cnt')].map((b) => Math.round(b.getBoundingClientRect().height)), nav: [...document.querySelectorAll('.vw-stop .vw-nav')].map((b) => [Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().height)]),
    out: [...document.querySelectorAll('.vw-stop, .vw-stop *')].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length, name: Math.round(document.querySelector('.vw-stop .vw-m b').getBoundingClientRect().width) }));
  expect(m.cnt.length >= 1 && m.cnt.every((h) => h >= 44), 'count button height: ' + m.cnt);
  expect(m.nav.length >= 2 && m.nav.every(([w, h]) => w >= 44 && h >= 44), 'map buttons: ' + JSON.stringify(m.nav));
  expect(m.out === 0 && m.name >= 90, 'the row fits and the stop name keeps room: ' + JSON.stringify(m));
  const c = await page.locator('.vw-cnt').first().evaluate((b) => { const r = document.createRange(); r.selectNodeContents(b); const t = r.getBoundingClientRect(), o = b.getBoundingClientRect(); return { left: Math.round(t.left - o.left), right: Math.round(o.right - t.right) }; });
  expect(Math.abs(c.left - c.right) <= 2 && c.left >= 8, 'the count sits in the middle of its pill: ' + JSON.stringify(c));
});

await t('driver page layout (E4, designer): the time sits under the stop name so a normal name fits on one line on a phone; "−N" and a finished count are neutral, only the open count is orange', { ...PHONE }, async (page) => {
  await page.goto(srv.base + 'v.html');
  const d = await page.evaluate(async () => (await import('./src/share.js')).encodePkg({ v: 1, k: 'drv', id: 'e4.p', exp: '2099-01-01', trip: 'Test', date: '2099-01-01', ag: '', ap: '', veh: ['V1', 'Bus', 'BG 1-AA'], drv: '', g: [],
    s: [['p', 'OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar oslobođenja 12', 45.25, 19.84, 330, ['Ana Anić', 'Bora Borić'], 0], ['p', 'Železnička stanica', 'Novi Sad', 'Bulevar Jaše Tomića 4', 45.26, 19.83, 347, ['Ceca Cecić'], 0], ['d', 'Hotel Borova Kosa', '', '', 43.7, 19.7, 580, [], 3]] }));
  await page.goto('about:blank'); await page.goto(srv.base + 'v.html#d=' + d);
  await page.locator('.vw-stop').first().waitFor();
  const rows = await page.evaluate(() => [...document.querySelectorAll('.vw-stop')].map((r) => { const b = r.querySelector('.vw-m b'), lh = parseFloat(getComputedStyle(b).lineHeight) || parseFloat(getComputedStyle(b).fontSize) * 1.4; return { name: b.textContent, lines: Math.round(b.getBoundingClientRect().height / lh), time: r.querySelector('.vw-m .vw-t')?.textContent || '', timeAlone: !!r.querySelector(':scope > .vw-t') }; }));
  expect(rows.every((r) => r.lines === 1), 'each stop name on one line: ' + JSON.stringify(rows.map((r) => [r.name, r.lines])));
  expect(rows[0].time === '05:30' && rows[2].time === '09:40' && rows.every((r) => !r.timeAlone), 'the time is under the name: ' + JSON.stringify(rows.map((r) => r.time)));
  const grey = (c) => { const m = c.match(/[\d.]+/g).map(Number); return Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]) <= 14; };
  const tsize = await page.locator('.vw-stop .vw-m .vw-t').first().evaluate((x) => ({ size: parseFloat(getComputedStyle(x).fontSize), same: getComputedStyle(x).color === getComputedStyle(x.closest('.vw-m').querySelector('b')).color }));
  expect(tsize.size >= 14 && tsize.same, 'the time stays strong (text colour, not grey): ' + JSON.stringify(tsize));
  expect(grey(await page.locator('.vw-off').evaluate((x) => getComputedStyle(x).color)), '"−3" is neutral, not blue');
  expect(!grey(await page.locator('.vw-cnt').first().evaluate((x) => getComputedStyle(x).color)), 'an open count is still orange');
  await page.locator('[data-count]').nth(1).click(); await page.locator('.vw-count .vw-pax').first().click(); await page.keyboard.press('Escape');
  const done = page.locator('.vw-cnt.done'); await done.waitFor();
  expect(grey(await done.evaluate((x) => getComputedStyle(x).color)) && await done.locator('svg').count() === 1 && (await done.innerText()).trim() === '1/1', 'a finished count is neutral with a check mark: ' + await done.innerText());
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
  const link = await asReal(page, await page.evaluate(() => navigator.clipboard.readText()));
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
  let dl2 = false; p.on('download', () => { dl2 = true; });
  const ics2 = await icsOf(p, await calOpen(p, /\.ics|Apple kalendar/));
  expect((ics2.match(/TRIGGER:[^\r]+/g) || []).join(',') === 'TRIGGER:-PT1H,TRIGGER:-PT9H15M', 'two reminders: 1 h before and the evening before at 20:00 (the entry starts 15 min before departure) — ' + (ics2.match(/TRIGGER:[^\r]+/g) || []).join(','));
  expect(!dl2 && !/#|v\.html|trv-trv/.test(ics2.replace(/^PRODID.*$/m, '')), 'no download, no link to the page in the entry');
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
