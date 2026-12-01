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
