// The agency's hotel catalogue (user: "ok go with the hotel mockups"): the Katalog hotela tab, the "Dodaj hotel" sheet of Sobe, merge, privacy.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const FULL = (page) => page.addInitScript(() => { localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); });
const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('hotelcat').length); await page.waitForTimeout(500); };
/** Opens "Dodaj hotel" the way a person does: the chip (2–5 hotels) or the button in the hotel sheet (6+). A dynamic import() of the hook would load a second module copy in the built app. */
const openPicker = async (page) => {
  const add = page.locator('[data-hs=add]');
  if (await add.count()) { await add.first().click(); return; }
  await page.locator('[data-hs=sheet]').click(); await page.locator('.hs-sheet').waitFor(); await page.locator('.hs-sheet').getByRole('button', { name: 'Dodaj hotel' }).click();
};
const live = (page) => page.evaluate(() => window.__toma.store.all('hotelcat').filter((c) => !c.mergedInto).length);

await t('Katalog hotela (desktop): a table with name, place, stars, usage, contact, location; possible duplicates are tagged; filters; two rows → merge with the keeper chosen, undo brings it back', { ...DESK }, async (page) => {
  await FULL(page); await boot(page, '#/podaci/profili/katalog');
  expect(/Katalog hotela\s*12/.test(await page.locator('[data-prof-tab=katalog]').innerText()), 'the tab with its count: ' + await page.locator('[data-prof-tab=katalog]').innerText());
  expect(await page.locator('.hc-tbl tbody tr').count() === 12, 'twelve hotels');
  expect(await page.locator('.hc-tbl .tag.warn', { hasText: 'Moguć duplikat' }).count() === 2, 'the Palisad pair is tagged');
  const palisad = page.locator('.hc-tbl tr', { hasText: /^\s*Hotel Palisad\s/ }).first();
  expect(/\d+×/.test(await page.locator('.hc-tbl tr', { has: page.locator('b', { hasText: /^Hotel Palisad$/ }) }).innerText()), 'usage is derived from the trips: ' + await page.locator('.hc-tbl tr', { has: page.locator('b', { hasText: /^Hotel Palisad$/ }) }).innerText().then((x) => x.replace(/\s+/g, ' ')));
  await page.locator('[data-cat-fil=fav]').click(); await page.waitForTimeout(150);
  expect(await page.locator('.hc-tbl tbody tr').count() === 4, 'favorites only: ' + await page.locator('.hc-tbl tbody tr').count());
  await page.locator('[data-cat-fil=fav]').click();
  await page.locator('.hc-tbl tr', { has: page.locator('b', { hasText: /^Hotel Palisad$/ }) }).locator('[data-cat-sel]').check();
  await page.locator('.hc-tbl tr', { has: page.locator('b', { hasText: /^Hotel Palisad Zlatibor$/ }) }).locator('[data-cat-sel]').check();
  const bar = page.locator('.hc-bar'); await bar.waitFor();
  expect(/2 izabrano/.test(await bar.innerText()) && /isto mesto, slično ime/.test(await bar.innerText()), 'the selection bar: ' + (await bar.innerText()).replace(/\s+/g, ' '));
  await bar.locator('[data-cat-act=merge]').click(); const ms = page.locator('.hc-merge'); await ms.waitFor();
  await ms.getByRole('button', { name: 'Spoji', exact: true }).click(); await page.waitForTimeout(400);
  expect(await live(page) === 11 && await page.locator('.hc-tbl tbody tr').count() === 11, 'merged: eleven left');
  const m = await page.evaluate(() => window.__toma.store.all('hotelcat').filter((c) => c.mergedInto).map((c) => [c.name, c.mergedInto]));
  expect(m.length === 1 && m[0][0].startsWith('Hotel Palisad'), 'the loser points at the keeper, it is not deleted: ' + JSON.stringify(m));
  await page.locator('.toast-act').first().click(); await page.waitForTimeout(400);
  expect(await live(page) === 12, 'Poništi brings the duplicate back');
});
await t('Katalog hotela (phone): a search-first list grouped by place with the favorite star; a row opens the hotel; "Novi hotel" saves an agency record with no trip', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page, '#/podaci/profili/katalog');
  expect(await page.locator('.hc-grp').count() >= 5 && await page.locator('.hc-r').count() === 12 && await page.locator('.hc-tbl').count() === 0, 'grouped list, no table on a phone');
  const n0 = await page.evaluate(() => window.__toma.store.all('hotel').length);
  await page.locator('.hc-r', { hasText: 'Hotel Omorika Tara' }).locator('[data-cat-add]').click(); await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__toma.store.all('hotel').length) === n0 + 1 && await page.locator('.hc-r', { hasText: 'Hotel Omorika Tara' }).locator('[data-cat-add]').count() === 0, 'phone: a row adds one hotel to the trip, then shows it is in');
  const star = page.locator('.hc-r', { hasText: 'Hotel Olimp' }).locator('[data-cat-fav]'); await star.click(); await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__toma.store.all('hotelcat').find((c) => c.name === 'Hotel Olimp').favorite) === 1, 'the star makes it a favorite');
  await page.locator('.hc-r', { hasText: 'Hotel Moravica' }).click(); await page.locator('.pf-sheet').waitFor();
  expect(/Hotel u katalogu/.test(await page.locator('.pf-sheet').innerText()), 'a row opens the catalogue hotel'); await page.keyboard.press('Escape'); await page.locator('.pf-sheet').waitFor({ state: 'detached' });
  await page.locator('[data-prof-new=hotelcat]').click(); await page.locator('.pf-sheet').waitFor();
  await page.locator('.pf-sheet [data-f=name]').fill('Hotel Test Katalog'); await page.locator('.pf-sheet [data-f=city]').fill('Tara');
  await page.getByRole('button', { name: 'Sačuvaj' }).click(); await page.waitForTimeout(400);
  const c = await page.evaluate(() => window.__toma.store.all('hotelcat').find((x) => x.name === 'Hotel Test Katalog'));
  expect(c && c.planId === 'agency' && c.source === 'manual', 'saved as an agency record: ' + JSON.stringify(c && [c.planId, c.source]));
});
await t('Dodaj hotel (Sobe): "U ovom putovanju", destination chips, recent / favorites, search, multi-select "Dodaj n hotela" — a trip hotel takes place data only; a missing offline list says so; "Dodaj ručno" saves to the catalogue too', { ...DESK }, async (page) => {
  await FULL(page); await boot(page, '#/sobe');
  await page.evaluate(() => { const S = window.__toma.store; const k = S.all('hotelcat').find((c) => c.name === 'Hotel Grand Kopaonik'); S.update(k.id, { notes: 'tajna beleška', contact: 'Nenad', phone: '+381 36 1', lat: 43.29, lng: 20.81 }); });
  const n0 = await page.evaluate(() => window.__toma.store.all('hotel').length);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { document.querySelector('[data-hs=add], .v-sobe').scrollIntoView(); });
  await openPicker(page);
  const sh = page.locator('.hc-pick'); await sh.waitFor();
  expect(/Dodaj hotel/.test(await sh.innerText()) && /U ovom putovanju/.test(await sh.innerText()) && /nedavno korišćeni/i.test(await sh.innerText()), 'sections: ' + (await sh.innerText()).replace(/\s+/g, ' ').slice(0, 160));
  expect(await sh.locator('.hc-intrip .chip').count() >= 3 && await sh.locator('.hc-places .chip').count() >= 4, 'in-trip chips and destination chips');
  await sh.locator('[data-hc-q]').fill('kopaonik'); await page.waitForTimeout(250);
  const names = await sh.locator('.hc-pr b').allInnerTexts();
  expect(names.length >= 2 && /Grand Kopaonik/.test(names[0]) && /Putnik Kopaonik/.test(names[1]), 'search by place: the agency\'s own hotels come first (the offline list follows): ' + names.slice(0, 4));
  await sh.locator('.hc-pr').nth(0).click(); await sh.locator('.hc-pr').nth(1).click();
  const add = page.getByRole('button', { name: /Dodaj 2 hotela/ }); expect(await add.count() === 1, 'the button counts the picked hotels'); await add.click(); await page.waitForTimeout(500);
  const added = await page.evaluate((n0) => { const S = window.__toma.store, hs = S.all('hotel'); return { n: hs.length - n0, kop: hs.find((h) => h.name === 'Hotel Grand Kopaonik') }; }, n0);
  expect(added.n === 2 && added.kop && added.kop.catalogId && added.kop.lat === 43.29 && !added.kop.notes && !added.kop.contact, 'two hotels added with their link; place data only, no notes/contact: ' + JSON.stringify(added));
  // the offline list module may be missing / not loaded: a search without results says so, the internet and manual rows stay
  await openPicker(page);
  const s2 = page.locator('.hc-pick'); await s2.waitFor(); await s2.locator('[data-hc-q]').fill('zzzzz'); await page.waitForTimeout(500);
  expect(/Nema rezultata|nije učitana/.test(await s2.innerText()) && await s2.locator('[data-hc-act=web]').count() === 1 && await s2.locator('[data-hc-act=manual]').count() === 1, 'no results: the internet and manual rows stay');
  await s2.locator('[data-hc-act=manual]').click(); await page.locator('.pf-sheet').waitFor();
  await page.locator('.pf-sheet [data-f=name]').fill('Hotel Ručni Test'); await page.getByRole('button', { name: 'Sačuvaj' }).click(); await page.waitForTimeout(500);
  const man = await page.evaluate(() => ({ cat: window.__toma.store.all('hotelcat').some((c) => c.name === 'Hotel Ručni Test'), trip: window.__toma.store.all('hotel').some((h) => h.name === 'Hotel Ručni Test') }));
  expect(man.cat && man.trip, 'added by hand: in the catalogue and in the trip');
});
await t('Katalog hotela: the "dodaj ih u katalog" offer builds catalogue entries from trip hotels that are not in it; privacy: erase contact persons (hotels stay) and erase the catalogue (trip hotels lose the link only)', { ...DESK }, async (page) => {
  await FULL(page); await boot(page, '#/podaci/profili/katalog');
  await page.evaluate(() => { const S = window.__toma.store, pl = S.all('plan')[0]; S.create('hotel', { name: 'Hotel Samo U Putovanju', planId: pl.id, stars: 3, address: 'Negde', order: 99 }); }); await page.waitForTimeout(400);
  await boot(page, '#/podaci/profili/katalog');
  expect(/nisu u katalogu \(1\)/.test(await page.locator('.hc-import').innerText()), 'the offer: ' + await page.locator('.hc-import').innerText());
  await page.locator('[data-cat-act=fromTrips]').click(); await page.waitForTimeout(400);
  expect(await live(page) === 13 && await page.locator('.hc-import').count() === 0, 'thirteen now, the offer is gone');
  await page.evaluate(() => { const S = window.__toma.store, c = S.all('hotelcat')[0]; S.update(c.id, { contact: 'Nenad', phone: '+381 11 1', email: 'a@b.rs', notes: 'beleška' }); });
  await boot(page, '#/podesavanja/podaci-i-privatnost');
  await page.locator('[data-act=eraseHcatPeople]').click(); await page.locator('.sheet .btn.danger, .sheet .btn.primary').last().click(); await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__toma.store.all('hotelcat').every((c) => !c.contact && !c.phone && !c.email && !c.notes) && window.__toma.store.all('hotelcat').length === 13), 'contact data is gone, the hotels stay');
  await page.locator('[data-act=eraseHcat]').click(); await page.locator('.sheet .btn.danger, .sheet .btn.primary').last().click(); await page.waitForTimeout(500);
  expect(await page.evaluate(() => window.__toma.store.all('hotelcat').length === 0 && window.__toma.store.all('hotel').length > 0 && window.__toma.store.all('hotel').every((h) => !h.catalogId)), 'the catalogue is gone; trip hotels stay without the link');
});

await t('Katalog hotela (QA): a merge works when an ARCHIVED trip uses one of the hotels; select-all follows the search; a hotel the trip already has cannot be picked again; home-trip usage shows its date; "dodaj ih u katalog" keeps the town; names are keyboard buttons', { ...DESK }, async (page) => {
  await FULL(page); await boot(page, '#/podaci/profili/katalog');
  // an archived trip with a hotel linked to the duplicate that will be merged away
  const ids = await page.evaluate(() => { const S = window.__toma.store, home = S.currentTripId(), loser = S.all('hotelcat').find((c) => c.name === 'Hotel Palisad Zlatibor'); const arch = S.startTrip({ name: 'Stara tura' }); S.create('hotel', { name: 'Hotel Palisad Zlatibor', planId: arch.id, catalogId: loser.id, stars: 4, order: 0 }); S.setArchived(arch.id, true); S.setTrip(home); return { loser: loser.id }; });
  await boot(page, '#/podaci/profili/katalog');
  await page.locator('.hc-tbl tr', { has: page.locator('b', { hasText: /^Hotel Palisad$/ }) }).locator('[data-cat-sel]').check();
  await page.locator('.hc-tbl tr', { has: page.locator('b', { hasText: /^Hotel Palisad Zlatibor$/ }) }).locator('[data-cat-sel]').check();
  await page.locator('[data-cat-act=merge]').click(); await page.locator('.hc-merge').getByRole('button', { name: 'Spoji', exact: true }).click(); await page.waitForTimeout(500);
  expect(await page.evaluate((id) => !!window.__toma.store.get(id).mergedInto, ids.loser), 'merged although an archived trip uses the duplicate (it follows the chain when read)');
  // select-all follows the search; the header box shows the state
  await page.locator('[data-prof-q]').fill('kopaonik'); await page.waitForTimeout(250);
  expect(await page.locator('.hc-tbl tbody tr').count() === 2, 'two rows for "kopaonik"');
  await page.locator('[data-cat-all]').check(); await page.waitForTimeout(200);
  expect(/2 izabrano/.test(await page.locator('.hc-bar').innerText()) && await page.locator('[data-cat-all]').isChecked(), 'only the visible rows are selected, the header box is ticked: ' + await page.locator('.hc-bar').innerText());
  await page.locator('[data-cat-all]').uncheck(); await page.waitForTimeout(200);
  expect(await page.locator('.hc-bar').count() === 0, 'a second click clears the selection');
  await page.locator('[data-prof-q]').fill('');
  // usage of a home-trip hotel shows its date
  expect(/\d+× · .*20\d\d/.test(await page.locator('.hc-tbl tr', { has: page.locator('b', { hasText: /^Hotel Palisad$/ }) }).innerText()), 'usage with a date');
  // keyboard: the name is a button
  await page.locator('.hc-open').first().focus(); await page.keyboard.press('Enter'); await page.locator('.pf-sheet').waitFor();
  expect(/Hotel u katalogu/.test(await page.locator('.pf-sheet').innerText()), 'Enter on a name opens the hotel'); await page.keyboard.press('Escape'); await page.locator('.pf-sheet').waitFor({ state: 'detached' });
  // a trip hotel with a street address: the import keeps the town
  await page.evaluate(() => { const S = window.__toma.store; S.create('hotel', { name: 'Hotel Samo Ulica', planId: S.all('plan')[0].id, address: 'Kneza Miloša 1, Beograd', stars: 3, order: 98 }); }); await boot(page, '#/podaci/profili/katalog');
  await page.locator('[data-cat-act=fromTrips]').click(); await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__toma.store.all('hotelcat').find((c) => c.name === 'Hotel Samo Ulica')?.city) === 'Beograd', 'the town comes from the address');
  // the picker: a hotel the trip already has is shown ticked and cannot be picked
  await boot(page, '#/sobe'); await openPicker(page);
  const sh = page.locator('.hc-pick'); await sh.waitFor(); await sh.locator('[data-hc-q]').fill('mona'); await page.waitForTimeout(250);
  const dis = await sh.locator('.hc-pr').first().evaluate((b) => [b.disabled, b.getAttribute('aria-pressed')]);
  expect(dis[0] === true && dis[1] === 'true', 'already in the trip: ticked and disabled: ' + dis);
});

await t('Dodaj hotel is reachable on desktop with one hotel and with up to four cards (not only through chips)', { ...DESK }, async (page) => {
  await FULL(page); await boot(page, '#/sobe');
  expect(await page.locator('.v-sobe .hpc').count() === 4 && await page.locator('.v-sobe [data-hs=add]').count() === 1, 'four cards and an add button');
  await page.locator('.v-sobe [data-hs=add]').click(); await page.locator('.hc-pick').waitFor(); await page.keyboard.press('Escape'); await page.locator('.hc-pick').waitFor({ state: 'detached' });
  await page.evaluate(() => { const S = window.__toma.store; S.removeMany(S.all('hotel').slice(1).map((h) => h.id)); }); await page.waitForTimeout(400);
  expect(await page.locator('.v-sobe [data-hs=add]').count() === 1 && await page.locator('.v-sobe .hpc').count() === 0, 'one hotel: no cards, still an add button');
});

await t('Dodaj hotel with the REAL offline list (OpenStreetMap): "Zlatibor" and "Sokobanja" find places to stay, the ODbL attribution shows, the list loads only when searched, and the search still works offline', { ...DESK }, async (page) => {
  await FULL(page);
  const hits = []; page.on('request', (r) => { if (/data\/stays-rs\.json/.test(r.url())) hits.push(r.url()); });
  await boot(page, '#/sobe');
  expect(hits.length === 0, 'the list is not loaded with the app: ' + hits.length);
  await openPicker(page);
  const sh = page.locator('.hc-pick'); await sh.waitFor(); expect(hits.length === 0, 'nor when the picker opens, before anyone types');
  await sh.locator('[data-hc-q]').fill('zlatibor'); await page.waitForFunction(() => document.querySelectorAll('.hc-pick [data-hc-pick^="osm:"]').length >= 3, null, { timeout: 8000 });
  expect(hits.length === 1, 'loaded once, when searched: ' + hits.length);
  expect(/OpenStreetMap/.test(await sh.innerText()) && /ODbL/.test(await sh.innerText()), 'the attribution is shown with the results');
  expect(!/[Ѐ-ӿ]/.test(await sh.innerText()), 'no Cyrillic on the screen');
  await sh.locator('[data-hc-q]').fill('sokobanja'); await page.waitForFunction(() => /sokobanj/i.test(document.querySelector('.hc-pick').innerText) && document.querySelectorAll('.hc-pick .hc-pr').length >= 2, null, { timeout: 8000 });
  await page.context().setOffline(true);
  await sh.locator('[data-hc-q]').fill('palisad'); await page.waitForTimeout(600);
  const offline = await sh.locator('.hc-pr b').allInnerTexts();
  expect(offline.length >= 1 && offline.some((x) => /Palisad/i.test(x)), 'offline: the list answers from memory: ' + offline.slice(0, 3));
  await page.context().setOffline(false);
});

await t('Katalog hotela (phone / tablet): long-press a row → selection mode; taps toggle rows (they do not open the hotel); the bar offers "Dodaj u putovanje" and "Spoji duplikate"; × leaves the mode; the "Izaberi" chip does the same without a long-press', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page, '#/podaci/profili/katalog');
  const row = (name) => page.locator('.hc-r', { hasText: name }).first();
  const press = async (name) => { const r = row(name); await r.dispatchEvent('pointerdown', { pointerType: 'touch' }); await page.waitForTimeout(650); await r.dispatchEvent('pointerup', { pointerType: 'touch' }); await r.dispatchEvent('click'); /* synthetic-ok: the long-press helper replays the pointer sequence and the click a browser sends on release */ };
  await press('Hotel Palisad');
  const bar = page.locator('.hc-bar'); await bar.waitFor();
  expect(/1 izabrano/.test(await bar.innerText()) && await page.locator('.hc-pick-cb').count() === 12 && await page.locator('.pf-sheet').count() === 0, 'a long press selects the row and shows checkboxes; the press did not open the hotel: ' + (await bar.innerText()).replace(/\s+/g, ' '));
  await row('Hotel Palisad Zlatibor').click();
  expect(/2 izabrano/.test(await bar.innerText()) && await page.locator('.pf-sheet').count() === 0 && await bar.locator('[data-cat-act=merge]').isEnabled(), 'a tap toggles (2 selected, merge enabled, no sheet)');
  await row('Hotel Palisad Zlatibor').click();
  expect(/1 izabrano/.test(await bar.innerText()) && await bar.locator('[data-cat-act=merge]').isDisabled(), 'a second tap unselects');
  const n0 = await page.evaluate(() => window.__toma.store.all('hotel').length);
  await bar.locator('[data-cat-act=toTrip]').click(); await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__toma.store.all('hotel').length) === n0, 'a hotel the trip already has is not added twice'); // Palisad is already in the sample trip: nothing added, the mode ends
  expect(await page.locator('.hc-bar').count() === 0 && await page.locator('.hc-pick-cb').count() === 0, 'the mode ends after the action');
  await page.locator('[data-cat-fil=select]').click(); await page.waitForTimeout(200);
  expect(await page.locator('.hc-bar').count() === 1 && await page.locator('.hc-pick-cb').count() === 12, 'the "Izaberi" chip enters the mode without a long press');
  await row('Hotel Omorika Tara').click(); await row('Hotel Putnik Kopaonik').click();
  await bar.locator('[data-cat-act=toTrip]').click(); await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__toma.store.all('hotel').length) === n0 + 2, 'two hotels added to the trip from the phone selection');
  await page.locator('[data-cat-fil=select]').click(); await page.locator('.hc-bar').waitFor(); await bar.locator('[data-cat-act=clear]').click(); await page.waitForTimeout(200);
  expect(await page.locator('.hc-bar').count() === 0, '× leaves the mode');
});
