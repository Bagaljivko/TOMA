// Calm Settings (S1, user-approved 2026-11-30): the first screen is a few grouped lists, choices live on their own pages.
import { t, expect, srv, DESK, PHONE, hash } from '../lib.mjs';

const boot = async (page, h = '#/podesavanja') => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(300); };

await t('calm settings (phone): the first screen is four grouped lists — no switch, picker or text field on it, one primary action, no placeholder row', { ...PHONE }, async (page) => {
  await boot(page);
  const m = await page.evaluate(() => { const r = document.querySelector('.v-podesavanja'); return { groups: r.querySelectorAll('.set-group').length, rows: r.querySelectorAll('.set-group > .set-row').length, controls: r.querySelectorAll('.set-group .seg, .set-group select, .set-group input, .fld, .switch').length, primary: r.querySelectorAll('.btn.primary').length, soon: /Uskoro/.test(r.innerText), hints: r.querySelectorAll('.set-group small').length }; });
  expect(m.groups === 4, `four groups: ${JSON.stringify(m)}`);
  expect(m.rows <= 8, `at most eight rows on the first screen: ${JSON.stringify(m)}`);
  expect(m.controls === 0, `no inline controls on the first screen: ${JSON.stringify(m)}`);
  expect(m.primary <= 1, `one primary action: ${JSON.stringify(m)}`);
  expect(!m.soon && m.hints <= 1, `no "Uskoro" placeholder, hints only where they prevent a mistake: ${JSON.stringify(m)}`);
});

await t('calm settings: Izgled i jezik holds language, theme and text size; Napredno holds the sample plan and the navigation app; the name is one tap away', { ...PHONE }, async (page) => {
  await boot(page);
  await page.locator('a[href="#/podesavanja/izgled-i-jezik"]').tap(); await hash(page, /izgled-i-jezik/); await page.locator('[data-seg=ts]').waitFor();
  expect(await page.locator('[data-seg=lang]').count() === 1 && await page.locator('[data-seg=theme]').count() === 1 && await page.locator('[data-seg=ts]').count() === 1, 'language, theme and text size are here');
  await page.locator('[data-seg=theme] [data-v=dark]').tap();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('toma-theme'))) === 'dark', 'the choice is stored');
  await page.locator('.v-podesavanja .back').tap(); await hash(page, /podesavanja$/);
  expect((await page.locator('a[href="#/podesavanja/izgled-i-jezik"] .set-v').innerText()).includes('Tamna'), 'the row shows the value');
  await page.locator('a[href="#/podesavanja/napredno"]').tap(); await hash(page, /napredno/); await page.locator('[data-navapp]').waitFor();
  expect(await page.locator('[data-seg=demo]').count() === 1 && await page.locator('[data-navapp]').count() === 1, 'sample plan and navigation app are here');
  await page.locator('.v-podesavanja .back').tap(); await hash(page, /podesavanja$/);
  await page.locator('[data-act=myname]').tap();
  const sh = page.locator('.sheet'); await sh.waitFor();
  await sh.locator('[data-myname-in]').fill('Marija Test'); await sh.locator('.btn.primary').tap(); await sh.waitFor({ state: 'detached' });
  expect((await page.locator('[data-act=myname] .set-v').innerText()) === 'Marija Test', 'the new name shows on the row');
});

await t('calm settings: not connected → one "Poveži" button and a plain line that data is only on this device; the connection details live on their own page', { ...DESK }, async (page) => {
  await boot(page);
  const row = page.locator('.drive-row');
  expect(await row.locator('[data-act=connect]').count() === 1 && /samo na ovom uređaju/.test(await row.innerText()), 'connect + "only on this device"');
  await page.goto(srv.base + '#/podesavanja/google-drive'); await page.locator('.drive-card').waitFor();
  expect(await page.locator('[data-sync-card]').count() === 1, 'the sync card is on the Drive page');
});

await t('calm settings: the first-run tour shows what the sample plan is and where to switch it off', { ...DESK }, async (page) => {
  await boot(page, '#/podesavanja/o-aplikaciji');
  await page.locator('[data-act=tour]').click(); await page.locator('.tour-card .tour-n').waitFor();
  let found = null;
  for (let i = 1; i <= 8 && !found; i++) {
    await page.waitForFunction((i) => document.querySelector('.tour-n')?.textContent.startsWith(i + '/') && !document.querySelector('.tour-card.busy'), i);
    const txt = await page.locator('.tour-card').innerText();
    if (/Primer plana|Sample plan/.test(txt)) found = txt; else await page.locator('[data-tour=next]').click();
  }
  expect(found && /Napredno/.test(found), 'a step names the sample plan and Podešavanja › Napredno: ' + String(found).slice(0, 160));
  expect(page.url().includes('napredno'), 'the step is on the Napredno page');
});

await t('calm settings (QA): the name sheet keeps an empty name out (stays open) and Enter saves; Pregled sample hint leads to the sample switch', { ...DESK }, async (page) => {
  await boot(page);
  await page.locator('[data-act=myname]').click();
  const sh = page.locator('.sheet'); await sh.waitFor();
  await page.waitForFunction(() => document.activeElement?.matches('[data-myname-in]'), null, { timeout: 3000 }).catch(() => {});
  expect(await page.evaluate(() => document.activeElement?.matches('[data-myname-in]')), 'the field is focused when the sheet opens');
  await sh.locator('[data-myname-in]').fill('   '); await sh.locator('.btn.primary').click();
  expect(await sh.count() === 1, 'an empty name does not close the sheet');
  await sh.locator('[data-myname-in]').fill('Jelena Test'); await page.keyboard.press('Enter'); await sh.waitFor({ state: 'detached' });
  expect((await page.locator('[data-act=myname] .set-v').innerText()) === 'Jelena Test', 'Enter saved the name');
  const { readFileSync } = await import('node:fs');
  expect(/showDemo'\), go: '#\/podesavanja\/napredno'/.test(readFileSync(new URL('../../../src/views/dashboard.js', import.meta.url), 'utf8')), 'Pregled › Primer opens Napredno, where the switch is');
});
