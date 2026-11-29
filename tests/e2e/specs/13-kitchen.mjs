// Kitchen counts (plan 5.4): Sobe › 'Kuhinja' for the chosen hotel — guests per meal, vegetarians, allergies with names,
// per group — and 'Pošalji hotelu' (e-mail, Viber, WhatsApp, copy). Only what the kitchen needs: no phones, no parents.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

await t('kitchen (5.4): Sobe › Kuhinja shows guests, vegetarians and allergies by name, per group; Pošalji hotelu writes the message — nothing but what the kitchen needs', { ...DESK }, async (page, ctx) => {
  await page.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(srv.base + '#/sobe'); await page.waitForFunction(() => window.__toma);
  const want = await page.evaluate(async () => {
    const S = window.__toma.store, D = await import('./src/docs.js');
    const p = S.all('passenger').find((x) => (x.tags || []).some((tg) => /^alergij/.test(tg)));
    S.update(p.id, { guardianPhone: '+381 64 999 0000', phone: '+381 63 111 2222' }); // must never reach the hotel
    const hid = S.get(S.get(p.groupId).hotelId).id, k = D.kitchen(hid, S);
    return { hid, hotel: S.get(hid).name, total: k.total, veg: k.veg, allergy: k.allergy, first: k.allergic[0], groups: k.rows.length };
  });
  await page.locator(`[data-hotel="${want.hid}"]`).first().click();
  await page.locator('[data-act=kitchen]').click();
  const sh = page.locator('.kt-sheet'); await sh.waitFor();
  expect((await sh.locator('.sheet-h, header').first().innerText()).includes(want.hotel), 'the chosen hotel');
  const kp = await sh.locator('.cp-kpis b').allInnerTexts();
  expect(JSON.stringify(kp) === JSON.stringify([String(want.total), String(want.veg), String(want.allergy)]), 'counts: ' + kp.join(',') + ' vs ' + JSON.stringify(want));
  expect(want.allergy > 0 && (await sh.locator('.kt-allergy').innerText()).includes(want.first[0]) && (await sh.locator('.kt-allergy').innerText()).includes(want.first[1]), 'allergies by name with what it is');
  expect(await sh.locator('.kt-groups li').count() === want.groups, 'one line per group');
  await sh.getByRole('button', { name: 'Pošalji hotelu' }).click();
  await page.locator('.ctx-row', { hasText: 'E-pošta' }).click();
  const mail = decodeURIComponent((await page.evaluate(() => window.__navLog || [])).at(-1) || '');
  expect(mail.startsWith('mailto:') && mail.includes(want.hotel) && mail.includes(`${want.total}`) && mail.includes(want.first[0]), 'e-mail written: ' + mail.slice(0, 200));
  expect(!mail.includes('999 0000') && !mail.includes('111 2222'), 'no phone numbers in the message');
  await sh.getByRole('button', { name: 'Pošalji hotelu' }).click();
  await page.locator('.ctx-row', { hasText: 'Kopiraj' }).click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip.includes(want.first[0]) && /vegetarijan/i.test(clip), 'copied text has the counts and names');
});

await t('kitchen on a phone: the Kuhinja pill is reachable and the sheet fits', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/sobe'); await page.waitForFunction(() => window.__toma);
  await page.locator('[data-act=kitchen]').scrollIntoViewIfNeeded();
  await page.locator('[data-act=kitchen]').tap();
  const sh = page.locator('.kt-sheet'); await sh.waitFor();
  const fit = await sh.evaluate((s) => ({ out: [...s.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length }));
  expect(fit.out === 0, 'fits: ' + JSON.stringify(fit));
});
