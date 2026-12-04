// Calm Settings (S1, user-approved 2026-11-30): the first screen is a few grouped lists, choices live on their own pages.
import { t, expect, srv, DESK, PHONE, hash } from '../lib.mjs';

const boot = async (page, h = '#/podesavanja') => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(300); };

await t('calm settings (phone): the first screen is five grouped lists — no switch, picker or text field on it, one primary action, no placeholder row', { ...PHONE }, async (page) => {
  await boot(page);
  const m = await page.evaluate(() => { const r = document.querySelector('.v-podesavanja'); return { groups: r.querySelectorAll('.set-group').length, rows: r.querySelectorAll('.set-group > .set-row').length, controls: r.querySelectorAll('.set-group .seg, .set-group select, .set-group input, .fld, .switch').length, primary: r.querySelectorAll('.btn.primary').length, soon: /Uskoro/.test(r.innerText), hints: r.querySelectorAll('.set-group small').length }; });
  expect(m.groups === 5, `five groups (the four of S1 + the screen-guide group above the feedback group, approved by the user 2026-12-02: Kako agencija radi u TOMI · Obilazak · Povezivanja): ${JSON.stringify(m)}`);
  expect(m.rows <= 12, `at most twelve rows on the first screen (nine + the three of the screen-guide group): ${JSON.stringify(m)}`);
  expect(m.controls === 0, `no inline controls on the first screen: ${JSON.stringify(m)}`);
  expect(m.primary <= 1, `one primary action: ${JSON.stringify(m)}`);
  expect(!m.soon && m.hints <= 5, `no "Uskoro" placeholder, hints only where they prevent a mistake (+ one line each on the three screen-guide rows): ${JSON.stringify(m)}`);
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
  expect((await page.locator('[data-act=myname] b').innerText()) === 'Marija Test', 'the new name shows on the row');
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
  expect((await page.locator('[data-act=myname] b').innerText()) === 'Jelena Test', 'Enter saved the name');
  const { readFileSync } = await import('node:fs');
  expect(/showDemo'\), go: '#\/podesavanja\/napredno'/.test(readFileSync(new URL('../../../src/views/dashboard.js', import.meta.url), 'utf8')), 'Pregled › Primer opens Napredno, where the switch is');
});

await t('settings entry (phone): a 44 px round GEAR button (not the photo) opens Podešavanja from every main screen; the amber dot shows only when something needs attention; name, role and photo sit at the top of Podešavanja', { ...PHONE }, async (page) => {
  for (const r of ['pregled', 'grupe', 'rute', 'sobe', 'podaci']) {
    await boot(page, '#/' + r.replace(/^#\//, ''));
    const m = await page.evaluate(() => { const b = [...document.querySelectorAll('.me-btn')].find((x) => x.getBoundingClientRect().width > 0); if (!b) return null; const r = b.getBoundingClientRect(), cs = getComputedStyle(b), dot = getComputedStyle(b.querySelector('.me-dot')); return { w: Math.round(r.width), h: Math.round(r.height), rad: parseFloat(cs.borderTopLeftRadius), gear: !!b.querySelector('svg circle'), img: !!b.querySelector('img'), dot: dot.display }; });
    expect(m && m.w === 44 && m.h === 44 && m.rad >= 22 && m.gear && !m.img, `${r}: a 44 px round gear, no photo: ${JSON.stringify(m)}`);
    expect(m.dot === 'none', `${r}: no dot while everything is fine: ${m.dot}`);
  }
  await page.evaluate(() => { document.body.dataset.sync = 'reconnect'; });
  expect(await page.evaluate(() => { const b = [...document.querySelectorAll('.me-btn')].find((x) => x.getBoundingClientRect().width > 0); return getComputedStyle(b.querySelector('.me-dot')).display; }) === 'block', 'the amber dot shows when Drive needs attention');
  await page.locator('.me-btn:visible').first().tap(); await hash(page, /podesavanja$/);
  await page.locator('.v-podesavanja .set-me').waitFor();
  const top = await page.evaluate(() => { const r = document.querySelector('.v-podesavanja .set-me'); return r ? { first: r === document.querySelector('.v-podesavanja .set-group .set-row'), avatar: !!r.querySelector('.avatar, .me-photo'), name: r.querySelector('b')?.textContent, small: r.querySelector('small')?.textContent } : null; });
  expect(top && top.avatar && top.name && top.small, `name, role and photo at the top of Podešavanja: ${JSON.stringify(top)}`);
});
