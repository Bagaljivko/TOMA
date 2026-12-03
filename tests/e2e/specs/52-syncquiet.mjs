// A flaky phone network must not paint a red dot on Podešavanja after one timeout: the first two failed rounds are silent (the data just waits), the third says so.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, createFakeDrive, installDrive, deviceInit } from '../lib.mjs';

await t('sync on a flaky network: the first two failed rounds stay calm (status "pending"), the third becomes an error; the next good round clears it', { ...DESK }, async () => {
  const d = createFakeDrive();
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, 'phone'); await ctx.addInitScript(deviceInit('phone', { demo: true }));
  let flaky = false; await ctx.route(/googleapis\.com/, (r) => (flaky ? r.abort('failed') : r.fallback())); // the connection drops while the phone still believes it is online
  const page = await ctx.newPage();
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('plan').length, null, { timeout: 10000 });
  await page.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && i.status === 'synced' && !i.busy; }, null, { timeout: 25000 });
  const st = () => page.evaluate(() => window.__toma.syncInfo().status);
  flaky = true;
  const edit = (n) => page.evaluate((x) => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { name: 'Izmena ' + x }); }, n);
  const fail = async (n) => { await edit(n); await page.evaluate(() => window.__toma.syncNow().catch(() => {})); await page.waitForTimeout(500); };
  await fail(1); expect(await st() === 'pending', 'one failed round is silent: ' + await st());
  await fail(2); expect(await st() === 'pending', 'two failed rounds are silent: ' + await st());
  await fail(3); expect(await st() === 'error', 'the third says so: ' + await st());
  flaky = false; await page.evaluate(() => window.__toma.syncNow().catch(() => {}));
  await page.waitForFunction(() => window.__toma.syncInfo().status === 'synced', null, { timeout: 30000 });
  await ctx.close();
});
