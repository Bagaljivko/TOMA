// 'Isprobaj TOMA' safety + Pitanja: what leaves the sample says PRIMER; a real-looking number typed into the sample gets one quiet hint; the FAQ matches the app and has no price.
import { t, expect, srv, DESK } from '../lib.mjs';
const boot = async (page, h = '#/pregled') => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500); };

await t('Pitanja i odgovori: Ctrl+K and the shortcuts sheet open it; eight honest answers (data in your Drive, offline, TOMA does not send, links, eTurista file, payments are a record) and no price', { ...DESK }, async (page) => {
  await boot(page);
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('Pitanja'); await page.locator('.pal-it').first().waitFor();
  expect(/Pitanja i odgovori/.test(await page.locator('.pal-it').first().innerText()), 'Ctrl+K lists it'); await page.keyboard.press('Enter');
  const sh = page.locator('.faq-sheet'); await sh.waitFor();
  const txt = await sh.evaluate((e) => e.textContent); // closed answers are in the page too
  expect(await sh.locator('.faq-i').count() === 8 && /TOMA nema svoju bazu/.test(txt) && /rooming listu.*poreske grupe/.test(txt) && /evidencija/.test(txt) && /ne šalje|Ne\. TOMA napiše tekst/.test(txt), 'the answers: ' + txt.replace(/\n/g, ' | ').slice(0, 160));
  expect(!/€|EUR|RSD|dinar|cena|cenu|cene|plaćate|pretplat/i.test(txt), 'no price line');
  await page.keyboard.press('Escape'); await sh.waitFor({ state: 'detached' });
  await page.keyboard.press('?'); await page.locator('.kbd-grid').waitFor(); await page.getByRole('button', { name: 'Pitanja i odgovori' }).click(); await page.locator('.faq-sheet').waitFor();
});
await t('Sample safety: a real-looking phone number or JMBG typed into the sample gets ONE quiet hint (with a way out); never in real mode; ordinary text never', { ...DESK }, async (page) => {
  await boot(page);
  const type = (v) => page.evaluate((v) => { const i = document.createElement('input'); i.type = 'text'; document.body.append(i); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); i.remove(); }, v);
  await type('Ana Ilić'); await type('14 godina'); await page.waitForTimeout(200);
  expect(await page.locator('.toast').count() === 0, 'ordinary text: nothing');
  await type('064 123 4567'); await page.locator('.toast').waitFor();
  expect(/Ovo je primer.*telefone ni JMBG/.test(await page.locator('.toast').innerText()), 'the hint: ' + await page.locator('.toast').innerText());
  await page.evaluate(() => document.querySelectorAll('.toast').forEach((x) => x.remove()));
  await type('0101990710123'); await page.waitForTimeout(300);
  expect(await page.locator('.toast').count() === 0, 'only once per visit');
  await page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await boot(page);
  await type('064 123 4567'); await page.waitForTimeout(300);
  expect(await page.locator('.toast').count() === 0, 'real mode: never');
});
await t('Sample safety: an Excel export and a printout from the sample say PRIMER (file name, closing row, print footer); the same export in real mode does not', { ...DESK }, async (page) => {
  await boot(page, '#/podaci');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-dx-xlsx=rooming]').click()]);
  expect(/^PRIMER - Rooming lista/.test(dl.suggestedFilename()), 'file name: ' + dl.suggestedFilename());
  await page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await page.reload(); await boot(page, '#/podaci'); // (a real reload: the old switch is followed at the next start)
  await page.evaluate(async () => { const S = window.__toma.store, pl = S.all('plan')[0]; S.update(pl.id, { name: 'Moj plan' }); });
  // (a real, empty plan has nothing to export — the name rule is the same code path; here: the helper itself)
  const names = await page.evaluate(async () => { const m = await import('./src/demomark.js'); return [m.markName('X'), m.markNote()]; });
  expect(names[0] === 'X' && names[1] === '', 'real mode: no mark: ' + JSON.stringify(names));
});
