// Notes and tasks (plan E1 / MI.1 / MI.2): a call note in seconds, tasks, a meeting summary (by hand and by Gemini, confirmed before
// anything is saved, raw text never stored), erasing a traveler takes notes that name them.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE, manual } from '../lib.mjs';

const boot = async (page) => { await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(300); };
const recs = (page, type) => page.evaluate((ty) => window.__toma.store.all(ty).map((r) => ({ ...r })), type);

await t('notes (E1/MI.2) on a phone: a call note with a follow-up task → the task on Pregled → ticked off → the list: add, delete with undo, 44 px targets', { ...PHONE }, async (page) => {
  await boot(page);
  const card = page.locator('[data-notes-card]'); await card.scrollIntoViewIfNeeded();
  expect((await card.innerText()).includes('Nema otvorenih zadataka'), 'empty card says so');
  expect(await page.locator('.rd-score b').count() === 1, 'readiness untouched');
  await manual(page, 'call');
  const cs = page.locator('.nt-form'); await cs.waitFor();
  const gid = await page.evaluate(() => window.__toma.store.all('group')[0].id);
  await cs.locator('[data-who]').fill('nastavnica Jelena');
  await cs.locator('[data-group]').selectOption(gid);
  expect(await cs.locator('[data-fu], [data-due], [data-quick]').count() === 0 && !/posle poziva/i.test(await cs.innerText()), 'the call note has no task section (hotfix v0.28.1: next steps are never typed here)');
  await cs.locator('.sheet-f .btn.primary').tap(); // no text yet
  expect(await page.evaluate(() => window.__toma.store.all('note').length) === 0, 'a note needs some text');
  await cs.locator('[data-text]').fill('Šalje spisak do petka, treba još 2 sobe.');
  await cs.locator('.sheet-f .btn.primary').tap(); await cs.waitFor({ state: 'detached' });
  let notes = await recs(page, 'note'), tasks = await recs(page, 'task');
  expect(notes.length === 1 && notes[0].kind === 'call' && notes[0].groupId === gid && tasks.length === 0, 'one note and no task is made from it: ' + JSON.stringify([notes, tasks]));
  await page.evaluate((n) => { window.__toma.store.create('task', { title: 'Poslati spisak autobusa', due: '2020-01-01', noteId: n, source: 'note' }); }, notes[0].id); // a task from elsewhere keeps the rest of this flow
  await page.waitForTimeout(150); await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(300);
  expect((await card.innerText()).includes('Poslati spisak autobusa') && await card.locator('.nt-over').count() === 1, 'the task is on Pregled, overdue after its due date');
  await card.locator('[data-nt-done]').tap();
  await page.waitForFunction(() => window.__toma.store.all('task')[0].doneAt > 0);
  await page.waitForFunction(() => document.querySelectorAll('[data-notes-card] .nt-mini li').length === 0);
  await card.locator('[data-nt-act=all]').tap();
  const ns = page.locator('.nt-sheet').first(); await ns.waitFor();
  expect(await ns.locator('.nt-doneT').count() === 1 && await ns.locator('.nt-note').count() === 1, 'done tasks folded, the note is listed');
  await ns.locator('.nt-add input').fill('Nazvati hotel'); await ns.locator('.nt-add .btn').tap();
  await page.waitForFunction(() => window.__toma.store.all('task').length === 2);
  const small = await ns.evaluate((s) => [...s.querySelectorAll('.nt-check, .icon-btn, .nt-add .btn, .nt-add input, .sheet-f .btn, .nt-doneT, .nt-note')].map((x) => [x.className, Math.round(x.getBoundingClientRect().height)]).filter((r) => r[1] < 43.5));
  expect(small.length === 0, 'targets under 44 px: ' + JSON.stringify(small));
  await ns.locator('.nt-row:not(.done) [data-del]').first().tap();
  await page.waitForFunction(() => window.__toma.store.all('task').length === 1);
  await page.locator('.toast').last().locator('[data-act], button').first().tap();
  await page.waitForFunction(() => window.__toma.store.all('task').length === 2);
});

await t('meeting summary (MI.1): by hand, and with Gemini — nothing is saved before confirming, the raw text is never stored, ids from the model are ignored', { ...DESK }, async (page) => {
  let sent = null;
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-test-key-notes"'); localStorage.setItem('toma-gemini-consent', '{"v":4,"at":1}'); });
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    sent = JSON.parse(req.postData());
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: '• Polazak u petak u 6:00\n• Škola šalje spisak', tasks: [{ title: 'Potvrditi hotel', group: 'osnovna škola vuk karadzic', due: '2099-03-01' }, { title: 'Poslati ponudu', group: 'nepoznata grupa', due: 'uskoro', groupId: 'grp_bad' }] }) }] } }] }) });
  });
  await boot(page);
  const RAW = 'TAJNI SIROVI TEKST SASTANKA koji se ne čuva. Dogovoreno: polazak u petak.';
  await manual(page, 'meeting');
  const ms = page.locator('.nt-form'); await ms.waitFor();
  expect((await ms.innerText()).includes('ne čuva'), 'says the raw text is not kept');
  await ms.locator('[data-raw]').fill(RAW);
  expect(await ms.locator('[data-consent]').count() === 0, 'no checkbox on the screen (MI.13: one consent at key setup)');
  await page.evaluate(() => localStorage.removeItem('toma-gemini-consent')); // a key that predates the one consent: asked once, here
  await ms.locator('[data-act=ai]').click();
  const gc = page.locator('.gc-sheet'); await gc.waitFor();
  expect(sent === null, 'without the consent nothing is sent');
  await gc.locator('[data-gc-ck]').check(); await gc.getByRole('button', { name: 'Slažem se' }).click();
  await ms.locator('[data-summary]').waitFor();
  expect(sent && !JSON.stringify(sent).includes('inline_data') && JSON.stringify(sent).includes('TAJNI SIROVI'), 'only text was sent');
  expect(await page.evaluate(() => window.__toma.store.all('note').length + window.__toma.store.all('task').length) === 0, 'nothing saved before confirming');
  expect(await ms.locator('.nt-prop').count() === 2 && await ms.locator('.nt-prop [data-title]').first().inputValue() === 'Potvrditi hotel', 'two proposed tasks');
  const grp = await page.evaluate(() => window.__toma.store.all('group').find((g) => /Karad/.test(g.name))?.id);
  expect(await ms.locator('.nt-prop [data-g]').first().inputValue() === grp && await ms.locator('.nt-prop [data-g]').nth(1).inputValue() === '', 'the group is matched by name; an id the model made up is ignored');
  await ms.locator('.nt-prop [data-inc]').nth(1).uncheck();
  await ms.locator('[data-summary]').fill('• Polazak u petak u 6:00\n• Škola šalje spisak (ispravljeno)');
  await ms.locator('[data-act=save]').click(); await ms.waitFor({ state: 'detached' });
  const notes = await recs(page, 'note'), tasks = await recs(page, 'task');
  expect(notes.length === 1 && notes[0].kind === 'meeting' && notes[0].text.includes('ispravljeno') && !JSON.stringify([notes, tasks]).includes('TAJNI SIROVI'), 'the confirmed summary is saved, the raw text is not');
  expect(tasks.length === 1 && tasks[0].title === 'Potvrditi hotel' && tasks[0].source === 'ai' && tasks[0].noteId === notes[0].id && tasks[0].due === '2099-03-01', 'only the ticked task: ' + JSON.stringify(tasks));
  // by hand, no key needed path
  await manual(page, 'meeting');
  const m2 = page.locator('.nt-form'); await m2.waitFor();
  await m2.locator('[data-act=manual]').click();
  await m2.locator('[data-summary]').fill('Kratak dogovor');
  await m2.locator('.nt-prop [data-title]').fill('Javiti vozaču');
  await m2.locator('[data-act=save]').click(); await m2.waitFor({ state: 'detached' });
  expect((await recs(page, 'task')).length === 2 && (await recs(page, 'task')).some((x) => x.title === 'Javiti vozaču' && x.source === 'note'), 'by hand works without Gemini');
});

await t('notes (E1/MI): erasing a traveler also removes notes and tasks that name them; none of it is in a link, the readiness score or an export', { ...DESK }, async (page) => {
  await boot(page);
  const who = await page.evaluate(() => { const S = window.__toma.store, p = S.all('passenger')[0]; S.create('note', { kind: 'call', text: `Zvala je majka, pita za ${p.firstName} ${p.lastName} i alergiju`, who: '', at: Date.now() }); S.create('task', { title: `Javiti se roditeljima: ${p.lastName} ${p.firstName}`, source: 'manual' }); S.create('task', { title: 'Nešto drugo', source: 'manual' }); S.create('note', { kind: 'call', text: 'Beleška bez imena', who: '', at: 1 }); return { id: p.id, last: p.lastName }; });
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.waitForTimeout(400);
  await page.locator('[data-erase-q]').fill(who.last);
  await page.locator(`[data-erase="${who.id}"]`).click();
  expect(/pominje isto ime/.test(await page.locator('.sheet').last().innerText()), 'the confirmation says notes with the same name go too and shows them');
  await page.locator('.sheet .btn.primary, .sheet .btn.danger').last().click();
  await page.waitForFunction(() => window.__toma.store.all('task').length === 1 && window.__toma.store.all('note').length === 1, null, { timeout: 5000 });
  const out = await page.evaluate(async () => { const S = window.__toma.store, sh = await import('./src/share.js'), g = S.all('group')[0], v = S.all('vehicle')[0]; S.create('note', { kind: 'call', text: 'SKROVITA-BELESKA', who: '', at: 5 }); S.create('task', { title: 'SKROVIT-ZADATAK', source: 'manual' }); return JSON.stringify([sh.travelerPackage(g.id), sh.guidePackage(g.id), sh.driverPackage(v.id)]); });
  expect(out.length > 200 && !/SKROVIT/.test(out), 'not in any link');
  expect(!/SKROVIT|task|note/.test(await page.evaluate(() => { const hx = document.querySelector('.dash-health'); return hx ? hx.innerText : ''; })), 'not in the readiness list');
});

await t('notes (E1/MI) layout: phone dark, tablet, desktop — the card, the list, the call note, the meeting review', { ...DESK }, async (page) => {
  await boot(page);
  await page.evaluate(() => { const S = window.__toma.store; for (let i = 0; i < 6; i++) S.create('task', { title: `Zadatak broj ${i + 1} sa malo duzim opisom da proveri prelom reda u listi`, due: i % 2 ? '2020-01-01' : '2099-01-01', source: 'manual' }); S.create('note', { kind: 'call', text: 'Duga beleška '.repeat(30), who: 'nastavnica Jelena Petrović-Marković', at: Date.now() }); });
  for (const [w, h, dark] of [[390, 844, true], [1024, 768, false], [1440, 900, true]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((d) => document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'), dark);
    await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(100); await page.goto(srv.base + '#/pregled'); await page.waitForTimeout(250);
    for (const act of ['all', 'call', 'meeting']) {
      if (act === 'all') { await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(300); await page.locator('[data-nt-act=all]').first().click(); } else await manual(page, act);
      const sh = page.locator('.nt-sheet').last(); await sh.waitFor();
      if (act === 'meeting') { await sh.locator('[data-act=manual]').click(); await sh.locator('[data-act=addTask]').click(); }
      const m = await sh.evaluate((s) => ({ over: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1, cut: [...s.querySelectorAll('.nt-t b')].filter((x) => x.scrollWidth > x.clientWidth + 1).length }));
      expect(!m.over && m.cut === 0, `${w}×${h} ${dark ? 'dark' : 'light'} ${act}: ${JSON.stringify(m)}`);
      await page.keyboard.press('Escape'); await sh.waitFor({ state: 'detached' });
    }
    const card = await page.locator('[data-notes-card]').evaluate((c) => c.scrollWidth > c.clientWidth + 1);
    expect(!card, `${w}×${h}: the card does not overflow`);
  }
});

await t('notes fixes from the reads: a double tap saves once, the add box keeps what is typed, Gemini consent starts unticked every time, saved-toast words, deleting a group takes its notes and tasks', { ...DESK }, async (page) => {
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-test-key-notes"'); localStorage.setItem('toma-gemini-consent', '{"v":4,"at":1}'); });
  await page.route('https://generativelanguage.googleapis.com/**', (r) => (r.request().method() === 'GET' ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) })
    : r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: '• Dogovor', tasks: [] }) }] } }] }) })));
  await boot(page);
  // double tap on Save → one note
  await manual(page, 'call');
  const cs = page.locator('.nt-form'); await cs.waitFor();
  await cs.locator('[data-text]').fill('Dvaput kliknuto');
  await cs.locator('.sheet-f .btn.primary').dblclick();
  await page.waitForTimeout(400);
  expect((await recs(page, 'note')).length === 1, 'one note after a double tap: ' + (await recs(page, 'note')).length);
  await page.evaluate(() => { window.__toma.store.create('task', { title: 'Zadatak jednom', source: 'note' }); }); await page.waitForTimeout(150);
  // the add box keeps what is typed while another task changes
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(300);
  await page.locator('[data-nt-act=all]').click();
  const ns = page.locator('.nt-sheet').first(); await ns.waitFor();
  await ns.locator('.nt-add input').fill('Pola napisanog zadatka');
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('task')[0].id, { title: 'Promenjen naslov' }); });
  await page.waitForTimeout(250);
  expect(await ns.locator('.nt-add input').inputValue() === 'Pola napisanog zadatka', 'the typed text survived a change elsewhere');
  await page.keyboard.press('Escape'); await ns.waitFor({ state: 'detached' });
  // the consent is asked once, never again on this screen; the summary-only toast
  await manual(page, 'meeting');
  let ms = page.locator('.nt-form'); await ms.waitFor();
  expect(await ms.locator('[data-consent]').count() === 0 && !/besplatn/i.test(await ms.innerText()), 'no checkbox and no long free-key notice on the screen');
  await ms.locator('[data-raw]').fill('Dogovor o polasku u petak, škola šalje spisak.'); await ms.locator('[data-act=ai]').click();
  await ms.locator('[data-summary]').waitFor();
  await ms.locator('[data-act=save]').click(); await ms.waitFor({ state: 'detached' });
  expect(/bez zadataka/.test(await page.locator('.toast').last().innerText()), 'summary without tasks says so: ' + await page.locator('.toast').last().innerText());
  await manual(page, 'meeting'); ms = page.locator('.nt-form'); await ms.waitFor();
  expect(await ms.locator('[data-consent]').count() === 0 && await page.locator('.gc-sheet').count() === 0, 'not asked again');
  await page.keyboard.press('Escape'); await ms.waitFor({ state: 'detached' });
  // deleting a group takes its notes and tasks (undo brings them back)
  const gid = await page.evaluate(() => { const S = window.__toma.store, g = S.create('group', { name: 'Grupa za brisanje', kind: 'company', code: 'ZZ' }); S.create('note', { kind: 'call', text: 'Za drugu grupu', groupId: g.id, at: 1 }); S.create('task', { title: 'Zadatak druge grupe', groupId: g.id, source: 'manual' }); return g.id; });
  const before = { n: (await recs(page, 'note')).length, t: (await recs(page, 'task')).length };
  await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(150);
  await page.locator(`.tix-row[data-g-id="${gid}"]`).click({ button: "right" });
  await page.locator('.ctx [role=menuitem], .menu-row').filter({ hasText: /Obriši grupu/ }).first().click();
  await page.locator('.sheet .btn.danger, .sheet .btn.primary').last().click();
  await page.waitForFunction((b) => window.__toma.store.all('note').length === b.n - 1 && window.__toma.store.all('task').length === b.t - 1, before, { timeout: 5000 });
});
