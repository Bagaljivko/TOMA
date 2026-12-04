// Save as template (N7): the planner copy without travelers. Save it on one device, open it on a fresh one — the
// structure is there, no traveler is, nothing personal came along; the departure date is asked for on open.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, PHONE } from '../lib.mjs';
import { readFileSync } from 'node:fs';

const fresh = async (opts = DESK) => {
  const ctx = await browser.newContext({ ...opts, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  const page = await ctx.newPage();
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  return { ctx, page };
};

await t('template (N7): save from the copy sheet — a .toma with no traveler, payment, health, contact or price in it', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.evaluate(() => { const S = window.__toma.store; const p = S.all('passenger')[0]; S.update(p.id, { health: 'ZDRAVLJE-TAJNA', guardianName: 'STARATELJ-TAJNA', guardianPhone: '+381 60 123 4567' }); S.update(S.all('group')[0].id, { contact: 'KONTAKT-TAJNA', price: 48500 }); S.create('payment', { paxId: p.id, groupId: p.groupId, kind: 'in', amount: 999, note: 'UPLATA-TAJNA' }); });
  await page.locator('[data-copy] [data-act=copySend]').click();
  const sh = page.locator('.cp-sheet'); await sh.waitFor();
  const [dl] = await Promise.all([page.waitForEvent('download'), sh.locator('[data-act=tplSave]').click()]);
  expect(/\.toma$/.test(dl.suggestedFilename()), 'file name: ' + dl.suggestedFilename());
  const bytes = readFileSync(await dl.path());
  const inside = await page.evaluate(async (b64) => { const P = await import('./src/plancopy.js'); const c = await P.readCopy(Uint8Array.from(atob(b64), (x) => x.charCodeAt(0))); return { template: c.template, counts: c.counts, raw: JSON.stringify(c.records) }; }, bytes.toString('base64'));
  expect(inside.template === true, 'marked as a template');
  expect(inside.counts.passenger === 0 && inside.counts.payment === 0 && inside.counts.note === 0, 'no travelers: ' + JSON.stringify(inside.counts));
  expect(inside.counts.group === 5 && inside.counts.vehicle === 6 && inside.counts.hotel === 2, 'structure: ' + JSON.stringify(inside.counts));
  for (const w of ['ZDRAVLJE-TAJNA', 'STARATELJ-TAJNA', 'KONTAKT-TAJNA', 'UPLATA-TAJNA', '48500', '+381 60 123 4567']) expect(!inside.raw.includes(w), w + ' must not be in the file');
  globalThis.__tplBytes = bytes;
});

await t('template (N7): open it on a fresh device — structure there, no traveler; date asked on open; it is a NEW trip and the own trip stays (N9)', { ...DESK }, async () => {
  const bytes = globalThis.__tplBytes; expect(bytes, 'template from the previous test');
  const { ctx, page } = await fresh();
  const before = await page.evaluate(() => window.__toma.store.all('passenger').length);
  expect(before > 0, 'the fresh device starts with the sample plan');
  await page.locator('[data-copy] input[type=file][data-act=copyOpen]').setInputFiles({ name: 'sablon.toma', mimeType: 'application/octet-stream', buffer: bytes });
  const op = page.locator('.cp-open'); await op.waitFor();
  expect(/šablon/i.test(await op.innerText()), 'the sheet says template: ' + (await op.innerText()).slice(0, 160));
  await op.locator('[data-tpdate]').fill('2027-12-10'); await op.locator('[data-tpdate2]').fill('2027-12-12');
  await op.getByRole('button', { name: 'Otvori šablon' }).click();
  await page.waitForFunction(() => window.__toma.store.trips().length === 2 && window.__toma.store.all('passenger').length === 0);
  const s = await page.evaluate(() => { const S = window.__toma.store; return { plan: S.all('plan')[0], groups: S.all('group').length, veh: S.all('vehicle').length, hotels: S.all('hotel').length, routes: S.all('route').length, pay: S.all('payment').length, staffPhones: S.all('staff').filter((x) => x.phone).length }; });
  expect(s.groups === 5 && s.veh === 6 && s.hotels === 2 && s.routes >= 1 && s.pay === 0, JSON.stringify(s));
  expect(s.plan.name === 'Zlatibor — zimski vikend' && s.plan.date === '2027-12-10' && s.plan.returnDate === '2027-12-12', 'plan: ' + JSON.stringify(s.plan));
  expect(s.staffPhones === 0, 'driver and guide phones cleared');
  const own = await page.evaluate(() => { const S = window.__toma.store, o = S.trips().find((p) => p.id !== S.currentTripId()); S.setTrip(o.id); return S.all('passenger').length; });
  expect(own === before, 'the own trip is still there with its travelers: ' + own);
  await ctx.close();
});

await t('template (N7): a file that claims to be a template but carries travelers is refused; nothing changes', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const before = await page.evaluate(() => window.__toma.store.all('passenger').length);
  const forged = await page.evaluate(async () => { const P = await import('./src/plancopy.js'); const c = P.buildCopy({ from: 'x' }); c.tpl = 1; return [...await P.packCopy(c)]; });
  await page.locator('[data-copy] input[type=file][data-act=copyOpen]').setInputFiles({ name: 'lazni.toma', mimeType: 'application/octet-stream', buffer: Buffer.from(forged) });
  await page.locator('.toast', { hasText: 'nije TOMA kopija' }).waitFor({ timeout: 4000 });
  expect(await page.evaluate(() => window.__toma.store.all('passenger').length) === before, 'nothing changed');
});

await t('template (N7): the save sheet fits a phone, light and dark', { ...PHONE }, async (page) => {
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
    await page.locator('[data-copy] [data-act=copySend]').click();
    const sh = page.locator('.cp-sheet'); await sh.waitFor();
    const btn = sh.locator('[data-act=tplSave]'); await btn.scrollIntoViewIfNeeded();
    const box = await btn.boundingBox(); const vw = page.viewportSize().width;
    expect(box && box.x >= 0 && box.x + box.width <= vw && box.height >= 40, scheme + ' button on screen, tappable: ' + JSON.stringify(box));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), scheme + ' no sideways scroll');
    await page.keyboard.press('Escape');
  }
});
