// QA2-B1: every open of the Povezivanja map added a window 'resize' listener that closeOverlay never removed; its closure kept each closed map's DOM alive.
// Real taps (finger.mjs), ten opens and closes, DOM nodes and listeners measured after a forced GC (CDP).
import { t, expect, PHONE, srv } from '../lib.mjs';
import { finger } from '../finger.mjs';

await t('QA2-B1: opening and closing the Povezivanja map ten times does not leave nodes or listeners behind', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/povezivanja');
  await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(900); await page.locator('.cn-tease').waitFor();
  const cdp = await page.context().newCDPSession(page);
  const m = async () => { await cdp.send('HeapProfiler.collectGarbage'); await page.waitForTimeout(150); await cdp.send('HeapProfiler.collectGarbage'); const x = await cdp.send('Memory.getDOMCounters'); return x; };
  const cycle = async () => { await finger(page).tap(page.locator('.cn-tease').first()); await page.locator('.cn-ov').waitFor(); await page.waitForTimeout(150); await finger(page).tap(page.locator('.cn-ov-x')); await page.locator('.cn-ov').waitFor({ state: 'detached' }); };
  await cycle(); const a = await m();
  for (let i = 0; i < 8; i++) await cycle();
  const b = await m();
  expect(b.nodes - a.nodes < 400, 'DOM nodes after 8 more opens: ' + a.nodes + ' → ' + b.nodes);
  expect(b.jsEventListeners - a.jsEventListeners < 20, 'listeners after 8 more opens: ' + a.jsEventListeners + ' → ' + b.jsEventListeners);
});
