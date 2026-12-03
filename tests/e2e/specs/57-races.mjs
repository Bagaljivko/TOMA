// Races between a closing sheet and the next step (QA2). A closed sheet gives its history entry back ~80 ms later with history.go(-1) (ui.js navSettle);
// a page load started before that step is CANCELLED by it. The invariant, checked by event order (no guessed delays): the app's history step
// must happen BEFORE it starts the navigation to the page, never after.
import { t, expect, PHONE, srv } from '../lib.mjs';

await t('QA2-B3: "Pogledaj kao roditelj" on a phone starts the page navigation only after the closed sheet\'s history step', { ...PHONE }, async (page) => {
  await page.addInitScript(() => {
    const go = History.prototype.go; const log = (window.__ord = []);
    History.prototype.go = function (n) { log.push('go'); return go.call(this, n); };
    window.navigation?.addEventListener('navigate', (e) => { if (/v\.html/.test(e.destination.url)) { try { sessionStorage.setItem('__ord', JSON.stringify(log)); } catch {} } });
  });
  await page.goto(srv.base + '#/grupe/grp_skola');
  await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(400);
  await page.locator('[data-act=parents]').click(); await page.locator('.trv-sheet [data-act=preview]').click();
  await page.waitForURL(/v\.html#d=/, { timeout: 6000 });
  const ord = await page.evaluate(() => JSON.parse(sessionStorage.getItem('__ord') || 'null'));
  expect(ord && ord.includes('go'), 'the history step ran before the navigation started: ' + JSON.stringify(ord));
  await page.locator('.vw-backbar').waitFor();
});
