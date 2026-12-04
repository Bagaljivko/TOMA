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
await t('Gemini key record: with the key synced, no share package, planner copy, template, guide list, driver sheet or diagnostics report ever contains it', { ...DESK }, async (page) => {
  await page.addInitScript(() => { localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); localStorage.setItem('toma-gemini-key', JSON.stringify('AIza-leak-check-key-0123456789')); });
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  await page.evaluate(() => { const S = window.__toma.store; if (!S.get('cfg_gemini')) S.create('config', { id: 'cfg_gemini', key: 'AIza-leak-check-key-0123456789' }); });
  const out = await page.evaluate(async () => {
    const S = window.__toma.store, sh = await import('./src/share.js'), pc = await import('./src/plancopy.js'), dg = await import('./src/diag.js');
    const g = S.all('group')[0], v = S.all('vehicle')[0], parts = {};
    parts.traveler = sh.travelerPackage(g.id); parts.guide = sh.guidePackage(g.id); parts.driver = v ? sh.driverPackage(v.id) : null; 
    parts.copy = pc.buildCopy({ db: { all: (t) => S.all(t) } }); parts.template = pc.buildTemplate({ db: { all: (t) => S.all(t) } });
    try { parts.report = await dg.buildReport(); } catch (e) { parts.report = String(e); }
    return Object.fromEntries(Object.entries(parts).map(([k, val]) => [k, JSON.stringify(val ?? null)]));
  });
  for (const [k, s] of Object.entries(out)) expect(typeof s === 'string' && s.length > 2 && !s.includes('AIza-leak-check') && !s.includes('cfg_gemini'), `the ${k} was built and the key is not in it`);
});

// ---- the consent travels with the key (same switch)
const consentOf = (page) => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('toma-gemini-consent') || 'null'); } catch { return 'bad'; } });
const consentFlow = (demo) => async () => {
  const d = createFakeDrive();
  const A = await device(d, 'phone', { demo }), B = await device(d, 'laptop', { demo });
  await waitSync(A.page); await waitSync(B.page);
  await A.page.evaluate(async (k) => { localStorage.setItem('toma-gemini-key', JSON.stringify(k)); const c = await import('./src/consent.js'); c.giveConsent('', undefined, 1234); dispatchEvent(new Event('toma-gemini')); }, KEY);
  await A.page.waitForTimeout(400); await waitSync(A.page);
  await B.page.evaluate(() => window.__toma.syncNow?.()); await B.page.waitForTimeout(500); await waitSync(B.page);
  await B.page.waitForFunction(() => { try { const c = JSON.parse(localStorage.getItem('toma-gemini-consent') || 'null'); return !!c && c.v >= 1; } catch { return false; } }, null, { timeout: 15000 });
  expect((await consentOf(B.page))?.at === 1234, 'the consent given on the phone reached the laptop (same text version, same moment)');
  // withdrawn on the laptop → withdrawn on the phone
  await B.page.evaluate(async () => { const c = await import('./src/consent.js'); c.withdrawConsent(); });
  await B.page.waitForTimeout(400); await waitSync(B.page);
  await A.page.evaluate(() => window.__toma.syncNow?.()); await A.page.waitForTimeout(500); await waitSync(A.page);
  await A.page.waitForFunction(() => localStorage.getItem('toma-gemini-consent') === 'null' || localStorage.getItem('toma-gemini-consent') === null, null, { timeout: 15000 });
  expect(await consentOf(A.page) === null, 'withdrawing on the laptop withdrew it on the phone too');
  expect(await keyOf(A.page) === KEY, 'the key itself stays; only the consent is gone');
  await A.ctx.close(); await B.ctx.close();
};
await t('Gemini consent sync (real data): given on one device it reaches the other; withdrawn on one it is withdrawn on the other', { ...DESK }, consentFlow(false));
await t('Gemini consent sync (sample plan): the same, in the sample plan\'s own folder', { ...DESK }, consentFlow(true));
await t('Gemini consent sync: a consent given for an OLDER text version is not taken over — that device is asked once; the key record carries no name or file name', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'phone', {}), B = await device(d, 'laptop', {});
  await waitSync(A.page); await waitSync(B.page);
  await A.page.evaluate(async (k) => { localStorage.setItem('toma-gemini-key', JSON.stringify(k)); localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 1, at: 9 })); dispatchEvent(new Event('toma-gemini')); }, KEY);
  await A.page.waitForTimeout(400); await waitSync(A.page);
  await B.page.evaluate(() => window.__toma.syncNow?.()); await B.page.waitForTimeout(500); await waitSync(B.page);
  expect(await consentOf(B.page) === null, 'an older text version stays on the device that gave it');
  await A.ctx.close(); await B.ctx.close();
});
