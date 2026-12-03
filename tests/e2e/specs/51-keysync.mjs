// The Gemini key travels to the planner's other devices ("key on all my devices" is on by default) — in the sample plan too, not only in real data.
// (v0.69.2 phone test: the key was set on the phone, the computer had none. The sample space returned early and never made the synced key record.)
/* eslint-disable no-unused-vars */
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
  await page.waitForFunction(() => window.__toma.store.all('plan').length, null, { timeout: 10000 });
  return { ctx, page, errs };
};
const KEY = 'AIza-keysync-test-key-0123456789';
const keyOf = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('toma-gemini-key') || 'null'); } catch { return null; } });

const flow = (demo) => async () => {
  const d = createFakeDrive();
  const A = await device(d, 'phone', { demo }), B = await device(d, 'laptop', { demo });
  await waitSync(A.page); await waitSync(B.page);
  expect(await keyOf(B.page) === null, 'the laptop has no key yet');
  await A.page.evaluate((k) => { localStorage.setItem('toma-gemini-key', JSON.stringify(k)); dispatchEvent(new Event('toma-gemini')); }, KEY);
  await A.page.waitForTimeout(400); await waitSync(A.page);
  await B.page.evaluate(() => window.__toma.syncNow?.()); await B.page.waitForTimeout(500); await waitSync(B.page);
  await B.page.waitForFunction((k) => { try { return JSON.parse(localStorage.getItem('toma-gemini-key') || 'null') === k; } catch { return false; } }, KEY, { timeout: 15000 });
  expect(await keyOf(B.page) === KEY, 'the key reached the laptop');
  await A.ctx.close(); await B.ctx.close();
};
await t('Gemini key sync (real data): a key set on one device reaches the other by itself', { ...DESK }, flow(false));
await t('Gemini key sync (sample plan): a key set on one device reaches the other by itself', { ...DESK }, flow(true));
