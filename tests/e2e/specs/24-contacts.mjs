// MI.10 — who the call was with: a unique match is preselected ('Nije on?'), a first name gives a short pick list, no match asks for a new contact (only the
// e-mail is typed); the mail opens with the address filled in, on a tap; contacts have four fields, are erasable and never leave the device in a link.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page) => { await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(300); };
const recs = (page, type) => page.evaluate((ty) => window.__toma.store.all(ty).map((r) => ({ ...r })), type);
const queue = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes') || '[]'));
const LETTER = { subject: 'Hvala na razgovoru', body: 'Poštovani,\n\nHvala Vam na izdvojenom vremenu i razgovoru.\n\n• Šaljemo ponudu do petka.\n\nSrdačan pozdrav,\nAna', lang: 'sr', nCheck: 0, left: 0 };
// the call card (tap the title); the quiet actions sit under "Više"
const openCard = async (page, id) => { await page.locator(`[data-take-row=${id}] .rt-name`).click(); const c = page.locator('.rec-card'); await c.waitFor(); return c; };
const cardAct = async (page, k, id) => { const c = await openCard(page, id); await c.locator('.sheet-f .btn', { hasText: 'Više' }).click(); await c.locator(`[data-card-act=${k}]`).click(); };
async function seed(page) {
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-x"'); localStorage.setItem('toma-gemini-consent', '{"v":4,"at":1}'); });
  await boot(page);
  await page.evaluate(async (L) => {
    const S = window.__toma.store, c = (name, org, email, ms) => { const r = S.create('contact', { name, org, email }); return r; };
    const a = c('Marko Petrović', 'OŠ Vuk', 'marko@vuk.rs'); await new Promise((r) => setTimeout(r, 30)); const b = c('Marko Ilić', 'Hotel Kosa', 'm@kosa.rs'), n = (txt) => S.create('note', { kind: 'call', text: txt, who: '', at: Date.now() }).id;
    const base = (id, spoken, noteId) => ({ id, state: 'ready', text: '', letter: L, summary: 's', noteId, taskIds: [], spoken, at: Date.now(), doneAt: Date.now(), nTasks: 0 });
    localStorage.setItem('toma-takes', JSON.stringify([base('tk_m', { name: 'Marka Petrovića', org: 'OŠ Vuk' }, n('nota m')), base('tk_s', { name: 'Marko' }, n('nota s')), base('tk_n', { name: 'Ivana Kovač', org: 'Gimnazija' }, n('nota n'))]));
  }, LETTER);
  await page.waitForTimeout(800); // let the store write to the database before the page is reloaded
  await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('contact').length === 2); await page.waitForTimeout(400);
}

await t('who-with (MI.10): matched · several · none — the row says it, the mail opens on a tap with the address filled in, the note remembers the contact, a new contact needs only an e-mail', { ...PHONE }, async (page) => {
  await seed(page);
  const row = (id) => page.locator(`[data-take-row=${id}]`);
  expect(/Marko Petrović/.test(await row('tk_m').innerText()) && await row('tk_m').locator('[data-take-act=open]').count() === 1, 'unique match: the row names him, one action (Mejl)');
  const cm = await openCard(page, 'tk_m'); await cm.locator('.sheet-f .btn', { hasText: 'Više' }).click();
  expect(/Nije on\?/.test(await cm.locator('[data-card-act=who]').innerText()), '"Nije on?" is under Više'); await page.keyboard.press('Escape'); await cm.waitFor({ state: 'detached' });
  expect(await row('tk_s').locator('[data-take-act=who]').count() === 1 && /Izaberi/.test(await row('tk_s').locator('[data-take-act=who]').innerText()), 'a first name asks to choose: one action');
  expect(await row('tk_n').locator('[data-take-act=newContact]').count() === 1 && await row('tk_n').locator('[data-take-act=noContact]').count() === 0, 'no match: ONE action on the row (Mejl → a new contact)');
  expect(await page.evaluate(() => window.__lastMailto) == null, 'nothing opens by itself');
  // matched → Otvori pismo: To = the contact
  await row('tk_m').locator('[data-take-act=open]').tap();
  let url = await page.evaluate(() => window.__lastMailto);
  expect(url.startsWith('mailto:marko@vuk.rs?subject='), 'the address is filled in: ' + url.slice(0, 50));
  const nm = (await recs(page, 'note')).find((x) => x.text === 'nota m');
  expect(nm.who === 'Marko Petrović' && !!nm.contactId, 'the note remembers who: ' + JSON.stringify([nm.who, nm.contactId]));
  // several → "Koja Marko?" rows ON the card: only the Marko's, newest first → tap the second → the e-mail opens to him
  await row('tk_s').locator('[data-take-act=who]').tap();
  const ps = page.locator('[data-askbox]'); await ps.waitFor();
  const names = await ps.locator('.rt-askrows li:not(:last-child) b').allInnerTexts();
  expect(names.join('|') === 'Marko Ilić|Marko Petrović' && /S kim ste razgovarali\?/.test(await ps.innerText()) && /Neko drugi/.test(await ps.innerText()), 'matching names only, newest first: ' + names.join('|'));
  expect(await page.locator('.sheet-back').count() === 0, 'no popup');
  await ps.locator('[data-rt=askPick]').nth(1).tap(); await page.waitForTimeout(300);
  url = await page.evaluate(() => window.__lastMailto);
  expect(url.startsWith('mailto:marko@vuk.rs?subject='), 'the chosen one: ' + url.slice(0, 40));
  // none → "Kome ide e-mail?" ON the card: ONE field; name and school behind "Izmeni", prefilled from the call
  await row('tk_n').locator('[data-take-act=newContact]').tap();
  const cs = page.locator('[data-askbox]'); await cs.waitFor();
  expect(/Kome ide e-mail\?/.test(await cs.innerText()) && await cs.locator('> input').count() === 1 && /Otvori bez adrese/.test(await cs.innerText()) && /čuva u tvom planu kao kontakt/.test(await cs.innerText()), 'one field, "Otvori bez adrese" and the privacy line');
  await cs.locator('.rt-askedit summary').click();
  expect(await cs.locator('[data-ask-name]').inputValue() === 'Ivana Kovač' && await cs.locator('[data-ask-org]').inputValue() === 'Gimnazija', 'name and school are prefilled from what was said');
  await cs.locator('[data-ask-email]').fill('nije-adresa'); await cs.locator('[data-rt=askSend]').tap();
  expect((await recs(page, 'contact')).length === 2 && await cs.locator('[data-ask-email].bad').count() === 1, 'a bad e-mail is refused');
  await cs.locator('[data-ask-email]').fill('ivana@gim.rs'); await cs.locator('[data-rt=askSend]').tap(); await page.waitForTimeout(300);
  url = await page.evaluate(() => window.__lastMailto);
  const cn = (await recs(page, 'contact')).find((x) => x.name === 'Ivana Kovač');
  expect(url.startsWith('mailto:ivana@gim.rs?subject=') && cn.org === 'Gimnazija' && cn.email === 'ivana@gim.rs' && !cn.phone, 'saved with the fields and the mail opened to her');
  expect(JSON.stringify(Object.entries(cn).filter(([k, v]) => v != null && v !== '').map(([k]) => k).filter((k) => !['id', 'type', 'rev', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'planId'].includes(k)).sort()) === JSON.stringify(['email', 'name', 'org']), 'nothing but the contact fields');
  // a "Bez kontakta" take opens with no address
  await page.evaluate(() => { const l = JSON.parse(localStorage.getItem('toma-takes')); l.push({ id: 'tk_b', state: 'ready', text: '', letter: { subject: 'S', body: 'B', lang: 'sr', nCheck: 0 }, spoken: { name: 'Neko Nepoznat' }, at: Date.now() }); localStorage.setItem('toma-takes', JSON.stringify(l)); window.dispatchEvent(new Event('toma-takes')); });
  await cardAct(page, 'noContact', 'tk_b');
  await row('tk_b').locator('[data-take-act=open]').tap();
  expect((await page.evaluate(() => window.__lastMailto)).startsWith('mailto:?subject='), '"Bez kontakta" opens with no address');
  { const cb = await openCard(page, 'tk_b'); await cb.locator('.sheet-f .btn', { hasText: 'Više' }).click(); expect(await cb.locator('[data-card-act=who]').count() === 1, 'after "Bez kontakta" a contact can still be chosen (QA4)'); await page.keyboard.press('Escape'); await cb.waitFor({ state: 'detached' }); }
  // QA: a new contact saved WITHOUT an e-mail never traps the mail button — the mejl opens without an address, no second question
  await page.evaluate(() => { const l = JSON.parse(localStorage.getItem('toma-takes')); l.push({ id: 'tk_x', state: 'ready', text: '', letter: { subject: 'S', body: 'B', lang: 'sr', nCheck: 0 }, spoken: { name: 'Petra Nova', org: 'Hotel' }, summary: '• x', doneAt: Date.now(), at: Date.now() }); localStorage.setItem('toma-takes', JSON.stringify(l)); window.dispatchEvent(new Event('toma-takes')); });
  await row('tk_x').locator('[data-take-act=newContact]').tap();
  const cx = page.locator('[data-askbox]'); await cx.waitFor(); await page.evaluate(() => { window.__lastMailto = null; });
  await cx.locator('[data-rt=askNoAddr]').tap(); await page.waitForTimeout(400);
  expect((await page.evaluate(() => window.__lastMailto) || '').startsWith('mailto:?subject=') && await page.locator('[data-askbox]').count() === 0, '"Otvori bez adrese": the e-mail opens without an address and nothing asks twice');
  const small = await page.locator('.v-reci-tomi .rt-feed').evaluate((c) => [...c.querySelectorAll('.rec-a .btn, .rt-name')].map((x) => [x.textContent.trim(), Math.round(x.getBoundingClientRect().height)]).filter((r) => r[1] < 43.5));
  expect(small.length === 0, 'targets under 44 px: ' + JSON.stringify(small));
});

await t('who-with (MI.10): "Nije on?" re-chooses inline (rows, no trash); all contacts can be deleted on the privacy page — the notes stay; contacts are in no link, no template and no trip copy', { ...DESK, viewport: { width: 1280, height: 800 } }, async (page) => {
  await seed(page);
  await cardAct(page, 'who', 'tk_m'); // "Nije on?" from the card sheet: the same inline question on the feed card (Option 1: rows, no trash can in the list)
  const ps = page.locator('[data-askbox]'); await ps.waitFor();
  expect(await ps.locator('[data-rt=askPick]').count() >= 2 && await ps.locator('[data-del]').count() === 0 && await page.locator('.rc-pick').count() === 0, 'the question is inline, with the contacts as rows and no delete button');
  await page.keyboard.press('Escape'); await ps.waitFor({ state: 'detached' });
  // the three kinds of leaving the device
  const out = await page.evaluate(async () => { const S = window.__toma.store, sh = await import('./src/share.js'), g = S.all('group')[0], v = S.all('vehicle')[0]; return JSON.stringify([Object.keys(sh), S.all('contact').length]); });
  const wire = await page.evaluate(async () => { const pc = await import('./src/plancopy.js'); return [pc.TEMPLATE_DROP_TYPES.includes('contact'), pc.COPY_TYPES.includes('contact')]; });
  expect(wire[0] && !wire[1], 'in no template and in no trip copy (the address book is shared by every trip, see 33-contacts-shared)');
  expect(!/Petrović|marko@vuk/.test(await page.evaluate(() => { const hx = document.querySelector('.dash-health'); return hx ? hx.innerText : ''; })), 'not in the readiness list');
  // erase all on the privacy page; the notes stay
  await page.evaluate(() => { location.hash = '#/podesavanja/podaci-i-privatnost'; }); await page.locator('[data-contacts-n]').waitFor({ timeout: 8000 }); // (a hash-only page.goto once did not take effect in a full run: the address stayed at #/reci-tomi)
  expect(/Sačuvanih kontakata: 2/.test(await page.locator('[data-contacts-n]').innerText()), 'the count is shown (no list)');
  await page.evaluate(() => { const S = window.__toma.store, c = S.all('contact')[0]; S.create('task', { title: 'Poslati ponudu', source: 'promise', contactId: c.id, who: c.name }); S.all('note').filter((n) => n.contactId).forEach((n) => S.update(n.id, { who: c.name })); });
  await page.locator('[data-act=eraseContacts]').click();
  await page.locator('.sheet .btn.primary, .sheet .btn.danger').last().click();
  await page.waitForFunction(() => window.__toma.store.all('contact').length === 0, null, { timeout: 5000 });
  const notes = await recs(page, 'note');
  expect(notes.length === 3 && notes.every((x) => !x.contactId), 'the notes stay, the link to the person is gone');
  const tasks = await recs(page, 'task');
  expect(tasks.every((x) => !x.contactId) && !tasks.some((x) => /Petrović/.test(x.who || '')) && !notes.some((x) => /Petrović/.test(x.who || '')), 'tasks too: no link, and the name spoken for the person is gone from notes and tasks');
  expect(/Nema sačuvanih kontakata/.test(await page.locator('[data-contacts-n]').innerText()), 'the page says none are left');
});

await t('who-with (MI.10) layout: the three row states and both inline questions fit phone dark, tablet and desktop', { ...DESK, viewport: { width: 1280, height: 800 } }, async (page) => {
  await seed(page);
  for (const [w, h, dark] of [[390, 844, true], [1024, 768, false], [1440, 900, true]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((d) => document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'), dark);
    await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(100); await page.goto(srv.base + '#/reci-tomi'); await page.waitForTimeout(300);
    const over = await page.locator('.v-reci-tomi .rt-feed').evaluate((c) => { const r = c.getBoundingClientRect().right; return [...c.querySelectorAll('.rec-row')].filter((x) => x.getBoundingClientRect().right > r + 1).length + (c.scrollWidth > c.clientWidth + 1 ? 1 : 0); });
    expect(over === 0, `${w}×${h}: the rows stay inside the card`);
    for (const open of [() => page.locator('[data-take-row=tk_s] [data-take-act=who]').click(), () => page.locator('[data-take-row=tk_n] [data-take-act=newContact]').click()]) {
      await open(); const sh = page.locator('[data-askbox]').last(); await sh.waitFor(); await page.waitForTimeout(300);
      const m = await sh.evaluate((s) => ({ over: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1, small: [...s.querySelectorAll('input:not([type=radio]), button, summary')].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).map((x) => x.className || x.tagName) }));
      expect(!m.over && m.small.length === 0, `${w}×${h} ${dark ? 'dark' : 'light'} question box: ${JSON.stringify(m)}`);
      await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(100); await page.goto(srv.base + '#/reci-tomi'); await page.waitForTimeout(300); // the box is closed by leaving
    }
  }
});
