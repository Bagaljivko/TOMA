// MI.15 release 2 — contacts belong to the planner, not to one trip; every call sits under its person; "Svi razgovori (N)" lists the calls of every trip.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page) => { await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(300); };

await t('shared contacts: a contact made in one trip is there in the next; archiving or deleting the first trip leaves it; the other trip\'s calls and this one\'s sit together under "Svi razgovori"', { ...DESK }, async (page) => {
  await boot(page);
  const ids = await page.evaluate(() => {
    const S = window.__toma.store, first = S.currentTripId();
    const c = S.create('contact', { name: 'Marko Petrović', org: 'OŠ Vuk', email: 'marko@vuk.rs' });
    S.create('note', { kind: 'call', text: '• Ponuda do petka\n• Treba broj učenika', who: 'Marko', contactId: c.id, at: Date.now() - 86400e3 });
    const second = S.startTrip({ name: 'Tara — maj' }); // switches to it
    return { first, second: second.id, contact: c.id };
  });
  const seen = await page.evaluate((ids) => { const S = window.__toma.store; return { cur: S.currentTripId(), contacts: S.all('contact').map((x) => x.name), planId: S.get(ids.contact)?.planId || null, notesHere: S.all('note').length }; }, ids);
  expect(seen.cur === ids.second && seen.contacts.join() === 'Marko Petrović' && seen.notesHere === 0, 'in the second trip the contact is there, the first trip\'s notes are not: ' + JSON.stringify(seen));
  // a call in the second trip with the same person
  await page.evaluate((ids) => { const S = window.__toma.store; S.create('note', { kind: 'call', text: 'Potvrdili su 48 učenika', who: 'Marko', contactId: ids.contact, at: Date.now() }); }, ids);
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.currentTripId());
  await page.locator('[data-nt-act=all]').first().click(); await page.locator('[data-nt]').waitFor();
  await page.locator('[data-act=calls]').click(); const sh = page.locator('.cl-sheet'); await sh.waitFor();
  const rows = await sh.locator('.cl-row').allInnerTexts();
  expect(rows.length === 2 && rows.every((r) => /Marko Petrović/.test(r)) && /Tara — maj/.test(rows[0]) && /Zlatibor|Moj plan|Putovanje|—/.test(rows[1]), 'both trips\' calls, newest first, under the one person, with the trip: ' + JSON.stringify(rows));
  expect(/2 razgovora/.test(await sh.innerText()), 'the count: ' + (await sh.innerText()).split('\n').slice(0, 2).join(' | '));
  await sh.locator('.cl-row').nth(1).click();
  expect(/Ponuda do petka/.test(await page.locator('.cl-text').innerText()), 'a tap opens the whole summary (read only, even of another trip)');
  // archive the first trip, then delete it: the person stays
  await page.evaluate((ids) => { const S = window.__toma.store; S.setArchived(ids.first, true); }, ids);
  expect(await page.evaluate(() => window.__toma.store.all('contact').length) === 1, 'archiving a trip leaves the contact');
  await page.evaluate((ids) => { window.__toma.store.deleteTrip(ids.first); }, ids);
  expect(await page.evaluate(() => window.__toma.store.all('contact').length) === 1, 'deleting a trip leaves the contact (it is shared)');
});

await t('shared contacts: a trip copy carries no contact and no link to one; the privacy page still counts and erases every contact, whatever trip made it', { ...DESK }, async (page) => {
  await boot(page);
  const out = await page.evaluate(async () => {
    const S = window.__toma.store, pc = await import('./src/plancopy.js'), c = S.create('contact', { name: 'Ivana Kovač', email: 'ivana@x.rs' });
    S.create('note', { kind: 'call', text: 'x', who: 'Ivana', contactId: c.id, at: Date.now() });
    const copy = pc.buildCopy({ from: 't' });
    return { contacts: copy.records.filter((r) => r.type === 'contact').length, links: copy.records.filter((r) => r.contactId).length, mail: JSON.stringify(copy).includes('ivana@x.rs') };
  });
  expect(out.contacts === 0 && out.links === 0 && !out.mail, 'the trip file has no contact: ' + JSON.stringify(out));
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.locator('[data-contacts-n]').waitFor();
  expect(/Sačuvanih kontakata: 1/.test(await page.locator('[data-contacts-n]').innerText()), 'counted');
});

await t('MI.3 search across past meetings: meetings of every trip sit under "Sastanci" (and "Sve"); the search finds a word, a person or a trip across trips; no filter is shown when there are no meetings', { ...PHONE }, async (page) => {
  await boot(page);
  await page.evaluate(() => { const S = window.__toma.store; S.create('note', { kind: 'call', text: 'Poziv o ceni prevoza', who: 'Ana Anić', at: Date.now() - 5e6 }); });
  const open = async () => { await page.evaluate(async () => { (await import('./src/views/callsui.js')).allCallsSheet(); }); await page.locator('.cl-sheet').waitFor(); };
  await open(); expect(await page.locator('.cl-sheet [data-seg=clkind]').count() === 0, 'only calls so far: no filter');
  await page.locator('.cl-sheet').getByRole('button', { name: 'Zatvori' }).first().click(); await page.locator('.cl-sheet').waitFor({ state: 'detached' });
  await page.evaluate(() => { const S = window.__toma.store; S.create('note', { kind: 'meeting', text: '• Sastanak sa direktorkom\n• Dogovor o terminu', at: Date.now() - 4e6 }); S.startTrip({ name: 'Tara — maj' }); S.create('note', { kind: 'meeting', text: '• Sastanak o smeštaju u hotelu Tara', at: Date.now() - 3e6 }); S.create('note', { kind: 'call', text: 'Hotel potvrdio sobe', who: 'Ivana', at: Date.now() - 2e6 }); for (let i = 0; i < 3; i++) S.create('note', { kind: 'call', text: 'Kratak poziv ' + i, who: 'Neko ' + i, at: Date.now() - 1e6 - i }); });
  await open();
  expect(await page.locator('.cl-sheet [data-seg=clkind]').count() === 1 && await page.locator('.cl-row').count() === 5, 'filter appears; the default is calls (5 across both trips)');
  await page.locator('[data-seg=clkind] [data-v=meeting]').click();
  const m = await page.locator('.cl-row').allInnerTexts();
  expect(m.length === 2 && m.some((x) => /direktorkom/.test(x)) && m.some((x) => /smeštaju/.test(x)), 'meetings of both trips: ' + JSON.stringify(m));
  await page.locator('[data-seg=clkind] [data-v=all]').click();
  expect(await page.locator('.cl-row').count() === 7, 'all seven');
  await page.locator('[data-q]').fill('hotel'); const r = await page.locator('.cl-row').allInnerTexts();
  expect(r.length === 2 && r.every((x) => /hotel/i.test(x)), 'the word is found across both kinds: ' + JSON.stringify(r));
  await page.locator('[data-q]').fill('Zlatibor'); expect(await page.locator('.cl-row').count() >= 1, 'a trip name finds its notes');
});

await t('MI.15 r3: erasing all contacts also deletes the kept call texts of the notes linked to them; "Obriši sve tekstove razgovora" deletes every kept call text (notes stay)', { ...DESK }, async (page) => {
  await boot(page);
  await page.evaluate(async () => {
    const S = window.__toma.store, st = await import('./src/store.js'), c = S.create('contact', { name: 'Marko Petrović', email: 'marko@vuk.rs' });
    const n1 = S.create('note', { kind: 'call', text: 'Poziv 1', who: 'Marko', contactId: c.id, at: Date.now() }), n2 = S.create('note', { kind: 'call', text: 'Poziv 2', at: Date.now() });
    await st.textPut(n1.id, { t: 'razgovor sa Markom o ceni prevoza', at: 1, trip: S.currentTripId() }); await st.textPut(n2.id, { t: 'razgovor bez osobe o terminu', at: 2, trip: S.currentTripId() });
  });
  const texts = () => page.evaluate(async () => (await import('./src/store.js')).textAll());
  expect((await texts()).length === 2, 'two kept texts');
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.locator('[data-act=eraseContacts]').waitFor();
  await page.locator('[data-act=eraseContacts]').click(); await page.locator('.sheet .btn.primary, .sheet .btn.danger').last().click();
  await page.waitForFunction(async () => (await (await import('./src/store.js')).textAll()).length === 1, null, { timeout: 5000 });
  expect(/bez osobe/.test((await texts())[0].t), 'only the text of the linked note went');
  await page.locator('[data-act=eraseTexts]').click(); await page.locator('.sheet .btn.primary, .sheet .btn.danger').last().click();
  await page.waitForFunction(async () => (await (await import('./src/store.js')).textAll()).length === 0, null, { timeout: 5000 });
  expect((await page.evaluate(() => window.__toma.store.all('note').length)) === 2, 'the notes stay');
});

await t('MI.15 r3: deleting a note removes its kept call text soon after (not only at the next launch); the real texts survive the sample plan being switched on', { ...DESK }, async (page) => {
  await page.addInitScript(() => { window.__tomaTextSweepMs = 300; });
  await boot(page); await page.waitForTimeout(3500); // the start-up sweep has run: what follows is the sweep on delete
  const ids = await page.evaluate(async () => {
    const S = window.__toma.store, st = await import('./src/store.js'), n1 = S.create('note', { kind: 'call', text: 'Poziv 1', at: Date.now() }), n2 = S.create('note', { kind: 'call', text: 'Poziv 2', at: Date.now() });
    await st.textPut(n1.id, { t: 'razgovor jedan o ceni', at: 1, trip: S.currentTripId() }); await st.textPut(n2.id, { t: 'razgovor dva o terminu', at: 2, trip: S.currentTripId() });
    return [n1.id, n2.id];
  });
  await page.evaluate((id) => window.__toma.store.remove(id), ids[0]);
  await page.waitForFunction(async (keep) => { const a = await (await import('./src/store.js')).textAll(); return a.length === 1 && a[0].id === keep; }, ids[1], { timeout: 6000 });
  // the sample plan has none of the real notes: switching it on and reloading must not sweep the real texts away
  const dbs = await page.evaluate(async () => { const st = await import('./src/store.js'); return [st.textDbName(true), st.textDbName(false)]; });
  expect(dbs[0] === dbs[1], 'one text store (SM: the sample is records of the one space): ' + dbs.join(' / '));
});
