// Sync errors say the true cause (moved out of 38-sample-sync, which tested the removed "TOMA – Primer" folder: SM keeps the sample on the device, see 49-sample).
/* eslint-disable no-unused-vars */
import { gunzipSync } from 'node:zlib';
import { t, expect, srv, browser, DESK, createFakeDrive, installDrive, deviceInit } from '../lib.mjs';

const waitSync = async (p) => { await p.waitForTimeout(250); await p.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && i.status === 'synced' && !i.pending && !i.busy; }, null, { timeout: 25000 }); };
const device = async (d, dev, opts = {}) => {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev); await ctx.addInitScript(deviceInit(dev, opts));
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(dev + ': ' + e.message));
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma, null, { timeout: 10000 });
  return { ctx, page, errs };
};

await t('sync errors say the true cause: a missing Drive permission (403 insufficientPermissions), a full Drive (403 storageQuotaExceeded) and an unknown 403 with Google\'s reason shown', { ...DESK }, async () => {
  const d = createFakeDrive(), S = await device(d, 'err1', { demo: true });
  await S.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(S.page);
  const card = async (reason, status = 403) => {
    d.fail = (dev, m) => (m !== 'OPTIONS' ? status : 0); d.failReason = reason;
    await S.page.goto(srv.base + '#/podesavanja/google-drive'); await S.page.locator('[data-sync-card]').waitFor();
    await S.page.evaluate(() => window.__toma.syncNow()).catch(() => {});
    await S.page.waitForFunction(() => document.querySelector('[data-sync-card]')?.dataset.status === 'error', null, { timeout: 10000 });
    return S.page.locator('[data-sync-card]').innerText();
  };
  let tx = await card('insufficientPermissions');
  expect(/dozvolu za Drive/.test(tx) && !/odbio pristup/.test(tx), 'a missing Drive permission is named: ' + tx.slice(0, 160));
  d.fail = null; await S.page.evaluate(() => window.__toma.syncNow()).catch(() => {}); await S.page.waitForTimeout(500);
  tx = await card('storageQuotaExceeded');
  expect(/pun|prostor/i.test(tx) && !/odbio pristup/.test(tx), 'a full Drive is said as full: ' + tx.slice(0, 160));
  tx = await card('someNewReason');
  expect(/odbio pristup/.test(tx) && /someNewReason/.test(tx), 'an unknown 403 shows Google\'s reason: ' + tx.slice(0, 160));
  await S.ctx.close();
});
