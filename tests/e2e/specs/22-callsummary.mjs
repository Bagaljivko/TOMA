// MI.4 — Sažetak poziva: the planner's own words → detailed summary, tasks and a DRAFT letter. Nothing is recorded or sent; nothing is saved before
// confirming; the letter, the words and the address are never stored; an unverified item stays out of the letter until it is switched on.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page) => { await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(300); };
const recs = (page, type) => page.evaluate((ty) => window.__toma.store.all(ty).map((r) => ({ ...r })), type);
const RAW = 'TAJNA REČENICA POZIVA. Razgovarao sam sa direktorkom, gospođom Jovanović. Obećao sam da ću do petka poslati ponudu sa cenom po detetu, 320 evra. Treba da potvrdi broj učenika, ukupno 120.';
const MODEL = { summary: '• Razgovor sa direktorkom\n• Ponuda do petka', discussed: [{ text: 'Razgovarali smo sa direktorkom.', quote: 'Razgovarao sam sa direktorkom' }],
  promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }, { text: 'Nastavnici putuju besplatno.', quote: 'nastavnici putuju besplatno' }, { text: 'Cena je 230 evra po detetu.', quote: 'cenom po detetu, 320 evra' }],
  toConfirm: [{ text: 'Potvrdite broj učenika, ukupno 120.', quote: 'potvrdi broj učenika, ukupno 120' }],
  tasks: [{ title: 'Poslati ponudu', group: 'osnovna škola vuk karadzic', due: '2099-03-01', quote: 'poslati ponudu sa cenom' }, { title: 'Izmišljen zadatak', quote: 'ovo nije rečeno' }] };
const gem = async (page, sent) => {
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-test-key-call"'); localStorage.setItem('toma-gemini-consent', '{"v":4,"at":1}'); });
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    sent.push(JSON.parse(req.postData()));
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(MODEL) }] } }] }) });
  });
};

await t('call summary (MI.4): words → summary, tasks, a checked letter; an unverified promise stays out until switched on; mailto and copy; only the summary and ticked tasks are saved', { ...DESK }, async (page) => {
  const sent = []; await gem(page, sent);
  await boot(page);
  await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copied = x; } }, configurable: true }); });
  await page.locator('[data-nt-act=callsum]').click();
  const cs = page.locator('.cs-sheet'); await cs.waitFor();
  expect(/Šalje se Google Gemini-ju/.test(await cs.innerText()) && await cs.locator('[data-consent]').count() === 0, 'one quiet line, no checkbox on the screen (MI.13)');
  await page.evaluate(() => localStorage.removeItem('toma-gemini-consent')); // a key that predates the one consent
  await cs.locator('[data-raw]').fill(RAW);
  await cs.locator('[data-act=ai]').click();
  const gc = page.locator('.gc-sheet'); await gc.waitFor();
  expect(sent.length === 0 && /Google/.test(await gc.innerText()) && /plaćanjem/.test(await gc.innerText()), 'without the consent nothing is sent; the sheet names Google and the free-key note');
  await gc.locator('[data-gc-ck]').check(); await gc.getByRole('button', { name: 'Slažem se' }).click();
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem('toma-gemini-consent'))).v === 4, 'remembered once');
  await cs.locator('[data-summary]').waitFor();
  expect(sent.length === 1 && !JSON.stringify(sent[0]).includes('inline_data') && JSON.stringify(sent[0]).includes('TAJNA REČENICA'), 'only text was sent');
  expect(await page.evaluate(() => window.__toma.store.all('note').length + window.__toma.store.all('task').length) === 0, 'nothing is saved before confirming');
  // tasks: the honest one is on, the invented one is off and says proveri
  expect(await cs.locator('.nt-prop').count() === 2 && await cs.locator('.nt-prop [data-inc]').nth(0).isChecked() && !(await cs.locator('.nt-prop [data-inc]').nth(1).isChecked()) && (await cs.locator('.nt-prop').nth(1).innerText()).includes('proveri'), 'the invented task is off and marked');
  await cs.locator('[data-act=toLetter]').click();
  await cs.locator('[data-body]').waitFor();
  const body = () => cs.locator('[data-body]').inputValue();
  let b = await body();
  expect(b.includes('Hvala Vam na izdvojenom vremenu') && b.includes('• Šaljemo ponudu do petka.') && b.includes('• Potvrdite broj učenika, ukupno 120.'), 'the verified items are in the letter: ' + b);
  expect(!b.includes('besplatno') && !b.includes('230'), 'the invented promise and the swapped price are NOT in the letter');
  expect(await cs.locator('.cs-item.off').count() === 2 && (await cs.locator('.cs-why').allInnerTexts()).some((x) => /Nema u tvojim rečima/.test(x)) && (await cs.locator('.cs-why').allInnerTexts()).some((x) => /Broj ili vreme/.test(x)), 'both are marked proveri with the reason');
  await cs.locator('[data-signature]').fill('');
  expect((await cs.locator('[data-left]').innerText()).includes('[ime i agencija]'), 'the empty signature is a visible placeholder');
  // greeting + signature are the planner's words
  await cs.locator('[data-greeting]').fill('Poštovana gospođo Jovanović,'); await cs.locator('[data-signature]').fill('Ana, Agencija Primer');
  b = await body();
  expect(b.startsWith('Poštovana gospođo Jovanović,') && b.trim().endsWith('Ana, Agencija Primer') && !(await cs.locator('[data-left]').isVisible()), 'greeting and signature in the letter, no placeholder left');
  // switching on a checked item adds it
  await cs.locator('.cs-item.off [data-iinc]').first().check();
  expect((await body()).includes('Nastavnici putuju besplatno.'), 'the planner switched it on → it is in the letter');
  await cs.locator('.cs-item [data-iinc]').nth(2).uncheck(); // 'Nastavnici...' is the 3rd (discussed 1, promised 2..)
  // editing the letter stops auto-compose; "Sastavi ponovo" brings it back
  await cs.locator('[data-body]').fill(b + '\nP.S. moja izmena');
  await cs.locator('[data-greeting]').fill('Poštovani gospodine Petroviću,');
  expect((await body()).includes('P.S. moja izmena') && !(await body()).includes('gospodine Petroviću'), 'an edited letter is not overwritten');
  await cs.locator('[data-act=regen]').click();
  expect(!(await body()).includes('P.S.') && (await body()).startsWith('Poštovani gospodine Petroviću,'), 'compose again');
  // mailto: only subject + body, no address unless typed; a bad address is refused
  const href = () => cs.locator('[data-mailto]').getAttribute('href');
  let h = await href();
  expect(h.startsWith('mailto:?subject=Hvala%20na%20razgovoru&body=') && !/cc=|bcc=/.test(h), 'mailto without address: ' + h.slice(0, 80));
  await cs.locator('[data-to]').fill('skola@primer.rs'); h = await href();
  expect(h.startsWith('mailto:skola@primer.rs?subject='), 'typed address is used');
  await cs.locator('[data-to]').fill('a@b.rs,c@d.rs'); h = await href();
  expect(h.startsWith('mailto:?subject='), 'a list / injection is not put into the link');
  await cs.locator('[data-to]').fill('');
  await cs.locator('[data-act=copy]').click(); await page.waitForTimeout(100);
  expect((await page.evaluate(() => window.__copied)).startsWith('Hvala na razgovoru\n\nPoštovani gospodine Petroviću,'), 'copy = subject + letter');
  // the letter is always Serbian (Latin, ekavica) until the user says otherwise: there is no language switch and no English frame
  expect(await cs.locator('[data-seg=cslang]').count() === 0, 'no language switch for the letter');
  expect(!/Kind regards|Thank you for your time/.test(await body()) && /Srdačan pozdrav/.test(await body()), 'the letter is Serbian');
  // save: the summary + the ticked task only
  await cs.locator('[data-act=save]').click(); await cs.waitFor({ state: 'detached' });
  const notes = await recs(page, 'note'), tasks = await recs(page, 'task'), all = JSON.stringify([notes, tasks]);
  expect(notes.length === 1 && notes[0].kind === 'call' && notes[0].text.includes('Ponuda do petka'), 'the summary is a call note');
  expect(tasks.length === 1 && tasks[0].title === 'Poslati ponudu' && tasks[0].source === 'ai' && tasks[0].noteId === notes[0].id, 'only the ticked task: ' + JSON.stringify(tasks));
  expect(!/TAJNA|Hvala Vam|Thank you|skola@primer|Agencija Primer|P\.S\./.test(all), 'the words, the letter and the address are not stored');
  expect(!/TAJNA|Thank you for/.test(await page.evaluate(() => JSON.stringify({ ...localStorage }))), 'nor in device storage');
});

await t('call summary (MI.4): by hand with no Gemini key; the letter frame without items; nothing to save is said; phone layout and 44 px targets, dark', { ...PHONE }, async (page) => {
  await boot(page);
  await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
  await page.locator('[data-nt-act=callsum]').click();
  const cs = page.locator('.cs-sheet'); await cs.waitFor();
  expect(await cs.locator('[data-act=ai]').count() === 0 && (await cs.innerText()).includes('Gemini ključ'), 'without a key only the hand path');
  await cs.locator('[data-act=manual]').click();
  await cs.locator('[data-summary]').waitFor();
  await cs.locator('[data-act=toLetter]').click(); await cs.locator('[data-body]').waitFor();
  const b = await cs.locator('[data-body]').inputValue();
  expect(b.startsWith('Poštovani,') && b.includes('Molim Vas da potvrdite da je ovo') && !b.includes('•'), 'no items → only the fixed frame');
  await cs.locator('[data-add=promised]').click();
  await cs.locator('.cs-item [data-itext]').last().fill('Šaljemo program putovanja.');
  expect((await cs.locator('[data-body]').inputValue()).includes('• Šaljemo program putovanja.'), 'a hand-added item goes in');
  const small = await cs.evaluate((s) => [...s.querySelectorAll('input[type=text], input[type=email], button.btn, a.btn, .chip, textarea, select, .nt-inc')].filter((x) => x.offsetParent && x.tagName !== 'TEXTAREA').map((x) => [x.className || x.tagName, Math.round(x.getBoundingClientRect().height)]).filter((r) => r[1] < 43.5));
  expect(small.length === 0, 'targets under 44 px: ' + JSON.stringify(small));
  expect(await cs.evaluate((s) => s.scrollWidth <= s.clientWidth + 1 && document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal scroll');
  await cs.locator('[data-act=toReview]').click();
  await cs.locator('[data-summary]').fill(''); await cs.locator('.nt-prop [data-inc]').uncheck();
  await cs.locator('[data-act=toLetter]').click(); await cs.locator('[data-act=save]').click();
  expect(await page.evaluate(() => window.__toma.store.all('note').length) === 0, 'nothing to save → nothing saved');
});

await t('call summary (MI.4) layout: phone dark, tablet, desktop — every step fits, the footer buttons stay on screen, no overflow', { ...DESK }, async (page) => {
  const sent = []; await gem(page, sent);
  await boot(page);
  for (const [w, h, dark] of [[390, 844, true], [1024, 768, false], [1440, 900, true]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((d) => document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'), dark);
    await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(100); await page.goto(srv.base + '#/pregled'); await page.waitForTimeout(250);
    await page.locator('[data-nt-act=callsum]').first().click();
    const cs = page.locator('.cs-sheet'); await cs.waitFor();
    await cs.locator('[data-raw]').fill(RAW); await cs.locator('[data-act=ai]').click(); await cs.locator('[data-summary]').waitFor();
    for (const step of ['review', 'letter']) {
      if (step === 'letter') { await cs.locator('[data-act=toLetter]').click(); await cs.locator('[data-body]').waitFor(); }
      const m = await cs.evaluate((s) => { const f = s.querySelector('.nt-foot'), r = f.getBoundingClientRect(); return { over: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1, footIn: r.bottom <= innerHeight + 1 && r.top >= 0, sub: s.querySelector('.sheet-ttl p')?.textContent }; });
      expect(!m.over && m.footIn && /Korak/.test(m.sub), `${w}×${h} ${dark ? 'dark' : 'light'} ${step}: ${JSON.stringify(m)}`);
    }
    await page.keyboard.press('Escape'); await cs.waitFor({ state: 'detached' });
  }
});

await t('call summary (MI.4) QA: the planner\'s own edits survive steps, "Dodaj stavku" and a language switch; "Nazad" keeps the draft; a slow answer never overwrites the hand-written path; focus follows', { ...DESK }, async (page) => {
  let release; const gate = new Promise((r) => { release = r; }); let slow = false;
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-test-key-call"'); localStorage.setItem('toma-gemini-consent', '{"v":4,"at":1}'); });
  await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    if (slow) await gate;
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(MODEL) }] } }] }) });
  });
  await boot(page);
  await page.locator('[data-nt-act=callsum]').click();
  const cs = page.locator('.cs-sheet'); await cs.waitFor();
  await cs.locator('[data-raw]').fill(RAW); await cs.locator('[data-act=ai]').click(); await cs.locator('[data-summary]').waitFor();
  // edits in step 2 survive Nazad → "back to the draft"
  await cs.locator('[data-summary]').fill('MOJ IZMENJEN SAŽETAK');
  await cs.locator('[data-act=back]').click();
  expect(await cs.locator('[data-raw]').inputValue() === RAW && await cs.locator('[data-act=toDraft]').count() === 1, 'step 1 keeps the words and offers the draft back');
  await cs.locator('[data-act=toDraft]').click();
  expect(await cs.locator('[data-summary]').inputValue() === 'MOJ IZMENJEN SAŽETAK', 'the edited summary is still there');
  await cs.locator('[data-act=toLetter]').click(); await cs.locator('[data-body]').waitFor();
  // letter edits survive: Dodaj stavku, language switch, Nazad → Dalje
  await cs.locator('[data-body]').fill('MOJE IZMENE U PISMU'); await cs.locator('[data-subject]').fill('Moj naslov');
  await cs.locator('[data-add=promised]').click();
  expect(await cs.locator('[data-body]').inputValue() === 'MOJE IZMENE U PISMU' && await cs.locator('[data-subject]').inputValue() === 'Moj naslov', 'Dodaj stavku keeps the edited letter');
  expect(await cs.evaluate(() => document.activeElement?.matches('[data-kind=promised] .cs-item:last-child [data-itext]')), 'focus is on the new item');
  await cs.locator('[data-act=toReview]').click(); await cs.locator('[data-act=toLetter]').click(); await cs.locator('[data-body]').waitFor();
  expect(await cs.locator('[data-body]').inputValue() === 'MOJE IZMENE U PISMU', 'Nazad → Dalje keeps it');
  await cs.locator('[data-act=regen]').click();
  expect((await cs.locator('[data-body]').inputValue()).includes('Srdačan pozdrav') && !(await cs.locator('[data-body]').inputValue()).includes('MOJE IZMENE'), 'compose again → the fixed Serbian frame');
  // a slow answer must not overwrite the hand-written path
  await cs.locator('[data-act=toReview]').click(); await cs.locator('[data-act=back]').click();
  slow = true;
  expect(await cs.locator('[data-consent]').count() === 0, 'no checkbox is asked again on any step (MI.13)');
  await cs.locator('[data-act=ai]').click();
  expect(await cs.locator('[data-act=ai]').isDisabled(), 'a second request cannot be started while one runs');
  await cs.locator('[data-act=manual]').click();
  await cs.locator('[data-summary]').fill('RUČNO NAPISANO');
  release(); await page.waitForTimeout(500);
  expect(await cs.locator('[data-summary]').inputValue() === 'RUČNO NAPISANO', 'the late answer did not replace what the planner typed');
});
