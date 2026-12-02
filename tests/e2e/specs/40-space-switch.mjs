// v0.64 — switching between the sample and the real data while a sync round is in flight must never carry one space's records into the other space's
// Drive folder or database (toma-tech-privacy, HIGH). A slow fake Drive keeps the round open while the space is switched.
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
  page.on('pageerror', (e) => errs.push(dev + ': ' + e.message + ' ' + String(e.stack || '').split('\n').slice(0, 4).join(' < ')));
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('plan').length, null, { timeout: 10000 });
  return { ctx, page, errs };
};
const folders = (d) => [...d.files.values()].filter((f) => f.folder && !f.trashed);
const filesIn = (d, f) => [...d.files.values()].filter((x) => !x.folder && !x.trashed && x.parent === f.id);
const bodyOf = (f) => { try { return gunzipSync(f.body).toString('utf8'); } catch { return ''; } };
const MARK = 'ZZ-SAMPLE-MARK', REALM = 'ZZ-REAL-MARK';

await t('space switch: real → sample while a round is in flight — nothing of the sample reaches the real Drive folder, nothing of the real data the sample database', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await device(d, 'sw1', {});
  await waitSync(P.page);
  d.delay = () => 700; // a slow connection: every Drive call takes 0.7 s
  await P.page.evaluate((m) => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { name: m }); }, REALM);
  P.page.evaluate(() => window.__toma.syncNow()).catch(() => {}); // the round starts and is in flight
  await P.page.waitForFunction(() => window.__toma.syncInfo().busy, null, { timeout: 5000 });
  const sampleSeed = () => [{ type: 'plan', id: 'pln_sw', name: 'ZZ-SAMPLE-MARK', date: '2030-01-01', returnDate: '2030-01-03' }];
  await P.page.evaluate(async (seedSrc) => { await window.__toma.store.setDemo(true, new Function('return ' + seedSrc)()); }, sampleSeed.toString());
  await P.page.waitForTimeout(4000); d.delay = 0;
  const real = folders(d).find((f) => f.name === 'TOMA');
  const all = [...d.files.values()].filter((f) => !f.folder).map(bodyOf).join('');
  expect(real && !filesIn(d, real).map(bodyOf).join('').includes(MARK), 'no sample record in the real Drive folder');
  expect(!folders(d).some((f) => f.name === 'TOMA – Primer' && filesIn(d, f).map(bodyOf).join('').includes(REALM)), 'no real record in the sample folder');
  const inSample = await P.page.evaluate(() => window.__toma.store.all('plan').map((p) => p.name).join('|'));
  expect(!inSample.includes(REALM), 'no real record in the sample database: ' + inSample);
  expect(P.errs.length === 0, 'the stopped round raises no page error: ' + P.errs.join('|'));
  await P.ctx.close();
});

await t('space switch: sample → real while a round is in flight — the sample never lands in the real folder, the real pending edits are not thrown away', { ...DESK }, async () => {
  const d = createFakeDrive(), P = await device(d, 'sw2', {});
  await waitSync(P.page);
  await P.page.evaluate((m) => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { name: m }); }, REALM); // a real edit waiting to be sent
  await P.page.evaluate(() => window.__toma.store.flushed());
  await P.page.evaluate(() => localStorage.setItem('toma-demo', 'true')); await P.page.reload(); await P.page.waitForFunction(() => window.__toma?.store.all('plan').length);
  await P.page.evaluate((m) => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { name: m }); }, MARK);
  d.delay = () => 700;
  P.page.evaluate(() => window.__toma.syncNow()).catch(() => {});
  await P.page.waitForFunction(() => window.__toma.syncInfo().busy, null, { timeout: 5000 });
  await P.page.evaluate(async () => { await window.__toma.store.setDemo(false, () => []); });
  await P.page.waitForTimeout(4000); d.delay = 0;
  const real = folders(d).find((f) => f.name === 'TOMA');
  expect(real && !filesIn(d, real).map(bodyOf).join('').includes(MARK), 'no sample record in the real folder');
  await P.page.reload(); await P.page.waitForFunction(() => window.__toma?.store.all('plan').length);
  await waitSync(P.page);
  const name = await P.page.evaluate(() => window.__toma.store.all('plan')[0].name);
  expect(name === REALM && filesIn(d, real).map(bodyOf).join('').includes(REALM), 'the real edit survived and reached Drive: ' + name);
  expect(P.errs.length === 0, 'no page error: ' + P.errs.join('|'));
  await P.ctx.close();
});
