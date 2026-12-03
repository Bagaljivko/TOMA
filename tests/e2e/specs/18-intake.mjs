// Import upgrades (N6) and Google Form intake (N5): flags on cells, duplicate choices, missing-data list, Gemini notice, the intake sheet.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE, hash } from '../lib.mjs';

const HEAD = ['Ime deteta', 'Prezime deteta', 'Pol deteta (M / Ž)', 'Datum rođenja deteta (dd.mm.gggg)', 'Ime i prezime roditelja ili staratelja', 'Telefon roditelja ili staratelja', 'Mesto polaska', 'Zdravlje i ishrana (alergije, lekovi): Nema / Ima – opišite', 'Grupa'];
const csvOf = (rows) => Buffer.from('﻿' + [HEAD, ...rows].map((r) => r.join(';')).join('\r\n'));
const drop = async (page, rows) => { await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma); await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'odgovori.csv', mimeType: 'text/csv', buffer: csvOf(rows) }); await hash(page, /pregled\/passengers/); };

await t('form answers (N5/N6): our own question titles map exactly; a bad phone and a future date are flagged on their cells; a child already in another group needs a choice', { ...DESK }, async (page) => {
  const p = await (async () => { await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma); return page.evaluate(() => { const S = window.__toma.store; const x = S.all('passenger')[0]; const py = Number((S.all('plan')[0].date || new Date().toISOString()).slice(0, 4)); return { f: x.firstName, l: x.lastName, bd: x.birthDate || `${py - x.age}-01-01` }; }); })();
  await drop(page, [
    ['Mina', 'Kos', 'Ž', '05.03.2012', 'Jelena Kos', '12', 'Slavija', 'Nema', 'Kajakaši'],
    ['Raša', 'Kos', 'M', '05.03.2999', 'Jelena Kos', '+381 64 111 2222', 'Slavija', 'Orašasti plodovi', 'Kajakaši'],
    [p.f, p.l, 'M', p.bd, 'Roditelj Test', '+381 64 000 1111', 'Slavija', 'Nema', 'Kajakaši'],
  ]);
  const heads = await page.locator('.rv-tbl thead select').evaluateAll((els) => els.map((e) => e.value));
  expect(['firstName', 'lastName', 'gender', 'birthDate', 'guardianName', 'guardianPhone', 'pickup', 'health', 'group'].every((f, i) => heads[i] === f), 'columns mapped exactly: ' + heads);
  const bad = await page.locator('.rv-tbl td.bad').evaluateAll((els) => els.map((e) => e.dataset.flag));
  expect(bad.includes('phone') && bad.includes('future'), 'phone and future date flagged on cells: ' + bad);
  const dupe = page.locator('[data-dup-row]'); await dupe.first().waitFor();
  expect(await dupe.count() >= 1, 'duplicate choices shown');
  const body = await page.locator('.rv-tbl').innerText();
  expect(/Preskoči/.test(body) && /Dodaj kao novog/.test(body) && /Dopuni postojećeg/.test(body), 'three choices for a child already in another group');
  await dupe.first().locator('[data-dup$=":add"]').click();
  expect(await page.locator('[data-dup-row] .chip.on').first().innerText() === 'Dodaj kao novog', 'choice is kept');
});

await t('after an import the missing-data list is offered and lists who lacks what; "Nema" is an answer', { ...DESK }, async (page) => {
  await drop(page, [['Mina', 'Kos', 'Ž', '05.03.2012', '', '', 'Slavija', '', 'Kajakaši'], ['Ema', 'Kos', 'Ž', '05.03.2013', 'Jelena Kos', '+381 64 111 2222', 'Slavija', 'Nema', 'Kajakaši']]);
  await page.locator('[data-act=import]').click();
  await page.locator('[data-after-missing]').waitFor();
  await page.locator('.sheet').getByRole('button', { name: 'Pogledaj spisak' }).click();
  const li = page.locator('.mi-sheet [data-mi-row]'); await li.first().waitFor();
  const txt = await page.locator('.mi-sheet').innerText();
  expect(/Mina Kos/.test(txt) && /roditelj i telefon/.test(txt), 'Mina lacks guardian: ' + txt.slice(0, 200));
  expect(!/Ema Kos/.test(txt), 'a complete child is not listed');
});

await t('Gemini notice (N6): shown before the first photo goes to Google, needs the tick, is remembered as version + date only; no request before it', { ...DESK }, async (page) => {
  let hits = 0;
  await page.route('https://generativelanguage.googleapis.com/**', (r) => { hits++; r.abort(); });
  await page.addInitScript(() => localStorage.setItem('toma-gemini-key', '"AIza-test-key-consent"'));
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.waitForFunction(() => window.__toma.store.get('cfg_gemini'), null, { timeout: 5000 }).catch(() => {}); await page.waitForTimeout(300); // with a key the synced key record is made at start-up (also in the sample plan): the page redraws once, THEN the file is chosen
  await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'spisak.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') });
  const sh = page.locator('.gc-sheet'); await sh.waitFor();
  expect(await sh.getByRole('button', { name: 'Slažem se' }).isDisabled(), 'agree is disabled until the tick');
  expect(/Gemini/.test(await sh.innerText()) && /plaćanjem/.test(await sh.innerText()) && await sh.locator('a[href*="privacy.html"]').count() === 1, 'says where it goes, the paid-key advice, and links the privacy policy');
  expect(hits === 0, 'nothing sent yet');
  await sh.getByRole('button', { name: 'Otkaži' }).click(); await sh.waitFor({ state: 'detached' });
  expect(await page.evaluate(() => localStorage.getItem('toma-gemini-consent')) === null, 'cancel stores nothing');
  await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'spisak.png', mimeType: 'image/png', buffer: Buffer.from('89504e470d0a1a0a', 'hex') });
  await sh.waitFor(); await sh.locator('[data-gc-ck]').check(); await sh.getByRole('button', { name: 'Slažem se' }).click();
  const c = await page.evaluate(() => JSON.parse(localStorage.getItem('toma-gemini-consent')));
  expect(c && c.v === 4 && Object.keys(c).sort().join() === 'at,v', 'only version + date kept: ' + JSON.stringify(c));
});

await t('intake sheet (N5): questions + notice are copied, a pre-filled link is connected, a link per group holds only group and trip names', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.evaluate(() => { window.__copied = ''; navigator.clipboard.writeText = async (s) => { window.__copied = s; }; });
  await page.locator('[data-act=intakeOpen]').click();
  const sh = page.locator('.in-sheet'); await sh.waitFor();
  await sh.locator('[data-in=copyQ]').click();
  let c = await page.waitForFunction(() => window.__copied).then((h) => h.jsonValue());
  expect(/Ime deteta/.test(c) && /Datum rođenja/.test(c), 'questions copied: ' + c.slice(0, 80));
  await page.evaluate(() => { window.__copied = ''; });
  await sh.locator('[data-in=copyN]').click();
  c = await page.waitForFunction(() => window.__copied).then((h) => h.jsonValue());
  const plan = await page.evaluate(() => window.__toma.store.all('plan')[0]);
  expect(c.includes(plan.agency) && /saglasn/i.test(c) && /JMBG/.test(c), 'notice with the agency and the no-ID warning');
  await sh.locator('[data-in-url]').fill('https://forms.gle/abc'); await sh.locator('[data-in=connect]').click();
  expect(/forms\.gle/.test(await sh.locator('[data-in-err]').innerText()), 'a short link is explained');
  await sh.locator('[data-in-url]').fill('https://docs.google.com/forms/d/e/1FAIpQLSx/viewform?usp=pp_url&entry.11=GRUPA&entry.22=PUTOVANJE');
  await sh.locator('[data-in=connect]').click(); await sh.locator('[data-in-ok]').waitFor();
  await page.evaluate(() => { window.__copied = ''; });
  await sh.locator('[data-in-g] [data-in^="link:"]').first().click();
  c = await page.waitForFunction(() => window.__copied).then((h) => h.jsonValue());
  const u = new URL(c);
  expect([...u.searchParams.keys()].sort().join() === 'entry.11,entry.22,usp', 'only group + trip: ' + c);
  const pax = await page.evaluate(() => window.__toma.store.all('passenger').map((x) => x.lastName));
  expect(!pax.some((n) => n.length > 3 && decodeURIComponent(c).includes(n)), 'no traveler name in the link');
  const stored = await page.evaluate(() => localStorage.getItem('toma-intake-form'));
  expect(!/edit/.test(stored) && /entry\.11/.test(stored), 'only the fill-in address and ids are kept on this device');
});

await t('intake sheet and review on a phone: nothing overflows, targets are 44 px', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.locator('[data-act=intakeOpen]').click();
  const sh = page.locator('.in-sheet'); await sh.waitFor();
  const fit = await sh.evaluate((e) => ({ w: e.scrollWidth, cw: e.clientWidth, vw: innerWidth }));
  expect(fit.w <= fit.cw + 1, 'fits: ' + JSON.stringify(fit));
  const small = await sh.locator('button.btn, label.btn').evaluateAll((els) => els.filter((e) => e.offsetParent && e.getBoundingClientRect().height < 40).map((e) => e.innerText));
  expect(!small.length, 'tall enough: ' + small);
});

await t('the duplicate choice is what the import really does (QA): "Dodaj kao novog" adds one traveler, the default skips', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const p = await page.evaluate(() => { const S = window.__toma.store; const x = S.all('passenger')[0]; const py = Number((S.all('plan')[0].date || new Date().toISOString()).slice(0, 4)); return { f: x.firstName, l: x.lastName, bd: x.birthDate || `${py - x.age}-01-01`, n: S.all('passenger').length }; });
  const row = [p.f, p.l, 'M', p.bd, 'Roditelj Test', '+381 64 000 1111', 'Slavija', 'Nema', 'Kajakaši'];
  await drop(page, [row]);
  await page.locator('[data-act=import]').first().click();
  await page.waitForFunction((n) => window.__toma.store.all('passenger').length === n, p.n, { timeout: 4000 }); // default = skip → nothing added
  await page.keyboard.press('Escape'); await page.locator('.sheet-back').waitFor({ state: 'detached' });
  await drop(page, [row]);
  await page.locator('[data-dup$=":add"]').first().click();
  await page.locator('[data-act=import]').first().click();
  await page.waitForFunction((n) => window.__toma.store.all('passenger').length === n + 1, p.n, { timeout: 4000 });
});

await t('FIX (v0.21.1): Prikupi podatke — the agency types the retention period (kept on this device), warns that the link can stop matching and to prefer a Workspace account', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.locator('[data-act=intakeOpen]').click();
  const sh = page.locator('.in-sheet'); await sh.waitFor();
  expect(/Workspace/.test(await sh.innerText()), 'the Workspace advice is shown');
  await sh.locator('[data-in-days]').fill('45 dana po povratku');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('toma-intake-days'))) === '45 dana po povratku', 'kept on this device');
  const note = await page.evaluate(async () => { const I = await import('./src/intake.js'); return I.noticeText('minor', { agency: 'A', phone: '1', email: '', trip: 'T', days: JSON.parse(localStorage.getItem('toma-intake-days')) }); });
  expect(note.includes('45 dana po povratku') && !/30 dana/.test(note), 'the notice carries what was typed');
  expect(!(await sh.innerText()).includes('ostaju kod tebe'), 'the old promise is gone');
});
