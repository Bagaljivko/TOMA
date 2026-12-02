// QA of v0.65.0: unsaved typing in inline fields survives a background change (a record the screen READS changes while the person is typing).
import { t, expect, srv, DESK } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(800); };
const bgPax = (page) => page.evaluate(() => { const s = window.__toma.store; const p = s.all('passenger').filter((x) => x.note !== 'edited-here').at(-1); s.update(p.id, { note: 'bg ' + Math.random() }); const g = s.all('group')[0]; s.update(g.id, { note: 'bg ' + Math.random() }); });

await t('Grupe (desktop): the inline traveler editor keeps unsaved values when a background change arrives — also after a select, a tag chip or the gender toggle took the focus, and after a click outside the form', { ...DESK }, async (page) => {
  await boot(page, '#/grupe/grp_por');
  await page.locator('.v-grupe [data-slot=pax] [data-p]').first().click();
  const phone = page.locator('.v-grupe [data-slot=editor] input[data-f=phone]'); await phone.waitFor();
  await phone.fill('064 777 8899');
  const sel = page.locator('.v-grupe [data-slot=editor] select').first(); await sel.focus();
  await bgPax(page); await page.waitForTimeout(700);
  expect(await phone.inputValue() === '064 777 8899', 'a select has the focus and a change arrives: the unsaved phone number stays (' + await phone.inputValue() + ')');
  const chip = page.locator('.v-grupe [data-slot=editor] .chip').first(); if (await chip.count()) await chip.click();
  await bgPax(page); await page.waitForTimeout(700);
  expect(await page.locator('.v-grupe [data-slot=editor] input[data-f=phone]').inputValue() === '064 777 8899', 'after a chip tap and another change: still there');
  await page.mouse.click(5, 400); await bgPax(page); await page.waitForTimeout(900);
  expect(await page.locator('.v-grupe [data-slot=editor] input[data-f=phone]').inputValue() === '064 777 8899', 'after a click outside the form and a change: still there');
  await page.locator('.v-grupe [data-slot=editor] button[type=submit]').click(); await page.waitForTimeout(600);
  const saved = await page.evaluate(() => window.__toma.store.all('passenger').some((p) => p.phone === '064 777 8899'));
  expect(saved, 'Save keeps what was typed');
});

await t('Sobe → Pravila (desktop): the max-age field keeps focus and the digits typed while a change to a rule arrives, and saves what was typed (10, not 1)', { ...DESK }, async (page) => {
  await boot(page, '#/sobe');
  await page.locator('[data-side=rules]').click();
  const age = page.locator('[data-rule-age]'); await age.waitFor();
  await age.focus(); await page.keyboard.press('Control+A'); await page.keyboard.type('1');
  await page.evaluate(() => { const s = window.__toma.store, r = s.all('rule').find((x) => x.key !== 'kidsWithAdult' && !x.placeholder); s.update(r.id, { severity: r.severity === 'warn' ? 'info' : 'warn' }); });
  await page.waitForTimeout(700);
  await page.keyboard.type('0'); await page.keyboard.press('Enter'); await page.keyboard.press('Tab'); await page.waitForTimeout(500);
  const v = await page.evaluate(() => window.__toma.store.all('rule').find((x) => x.key === 'kidsWithAdult')?.params?.maxAge);
  expect(v === 10, 'the rule saved 10 (' + v + ')');
});
