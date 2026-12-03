// A text that leaves TOMA from the SAMPLE starts with "PRIMER — " (parent message, payment reminder, consent, links to a chat app); in a real space it never does.
import { t, expect, srv, DESK } from '../lib.mjs';

const copyFrom = async (page) => {
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('.gd-acts .btn:has-text("Poruke")').first().click(); await page.locator('.sheet textarea').waitFor();
  await page.locator('.sheet-f .btn.primary').click(); await page.waitForTimeout(300);
  return page.evaluate(() => navigator.clipboard.readText());
};
await t('sample: a copied parent message starts with "PRIMER —" and the chat-app links carry it; a real space is never marked', { ...DESK }, async (page, ctx) => {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(srv.base + '#/grupe'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  const sample = await copyFrom(page);
  expect(/^PRIMER — /.test(sample) && sample.length > 40, 'sample copy: ' + sample.slice(0, 60));
  const link = await page.evaluate(async () => { const m = await import('./src/links.js'), d = await import('./src/demomark.js'); return m.sendLinks(d.markOut('Poštovani roditelji'), '').viber; });
  expect(/PRIMER/.test(decodeURIComponent(link)), 'the Viber link carries the mark: ' + link);
  await page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await page.reload(); await page.waitForTimeout(500);
  const real = await page.evaluate(async () => { const d = await import('./src/demomark.js'); return d.markOut('Poštovani roditelji'); });
  expect(real === 'Poštovani roditelji', 'a real space: unchanged (' + real + ')');
});

// The driver's "Javi kancelariji" mark comes from the PACKAGE (made from the sample or not), never from the viewing phone's own sample mode
// (a fresh phone has sample mode ON by default — a real driver must never send "PRIMER —").
import { browser, PHONE } from '../lib.mjs';
const driverReport = async (demo) => {
  const ctx0 = await browser.newContext({ ...DESK, serviceWorkers: 'block' }); const pg = await ctx0.newPage();
  await pg.goto(srv.base + '#/pregled'); await pg.waitForFunction(() => window.__toma?.store.all('vehicle').length);
  const d = await pg.evaluate(async (dm) => { const S = await import('./src/share.js'); const p = S.driverPackage(window.__toma.store.all('vehicle')[0].id); return await S.encodePkg(dm ? S.demoPkg(p) : p); }, demo);
  await ctx0.close();
  const ctx = await browser.newContext({ ...PHONE, serviceWorkers: 'block' }); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']); // a FRESH phone: no TOMA data, sample mode defaults on
  const page = await ctx.newPage(); await page.goto(srv.base + 'v.html#d=' + d); await page.locator('.vw-top').waitFor();
  await page.locator('.vw-cnt').first().click(); await page.locator('.sheet .vw-list').waitFor();
  await page.locator('.sheet-f .btn.primary').click(); await page.getByText('Kopiraj tekst').first().click(); await page.waitForTimeout(300);
  const text = await page.evaluate(() => navigator.clipboard.readText()); await ctx.close(); return text;
};
await t('viewer: a driver link made from the sample marks "Javi kancelariji" with PRIMER; a real link opened on a fresh phone never does', { ...DESK }, async () => {
  const sample = await driverReport(true), real = await driverReport(false);
  expect(/^PRIMER — /.test(sample), 'sample package: ' + sample.slice(0, 60));
  expect(!/PRIMER/.test(real) && real.length > 10, 'real package on a fresh phone: ' + real.slice(0, 60));
});

for (const [what, mod, fn] of [['allotment request', 'allotui', 'allotSheet']]) { // the kitchen list has no guests in the sample hotels (its send button is disabled), so it is covered by the primerlint line check only
  await t(`sample: the ${what} sent to a hotel (Kopiraj tekst) starts with PRIMER; in a real space it does not`, { ...DESK }, async (page, ctx) => {
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    const run = async (i = 0) => {
      await page.goto(srv.base + '#/pregled'); await page.reload(); await page.waitForFunction(() => window.__toma?.store);
      await page.evaluate(() => { const S = window.__toma.store; if (!S.all('hotel').length) S.create('hotel', { name: 'Hotel Palisad', city: 'Zlatibor', email: 'h@example.org' }); });
      await page.evaluate((n) => { window.__idx = n; }, i);
      await page.evaluate(async ([m, f]) => { (await import(`./src/views/${m}.js`))[f](window.__toma.store.all('hotel')[window.__idx || 0].id); }, [mod, fn]);
      const send = page.getByRole('button', { name: /^Pošalji (upit )?hotelu$/ }); await send.waitFor(); if (!(await send.isEnabled())) return null; /* a real space with no guests has nothing to send */ await send.click(); await page.getByText('Kopiraj tekst').first().click(); await page.waitForTimeout(300);
      return page.evaluate(() => navigator.clipboard.readText());
    };
    let sample = null; for (let i = 0; i < 6 && sample === null; i++) sample = await run(i); expect(/^PRIMER — /.test(sample) && sample.length > 30, `${what}, sample: ` + sample.slice(0, 60));
    await page.evaluate(() => localStorage.setItem('toma-demo', 'false'));
    const real = await run(); expect(real === null || (!/PRIMER/.test(real) && real.length > 30), `${what}, real space: ` + real.slice(0, 60));
  });
}

// The status message ("Krenuli" / "Kasnimo") marks from the PACKAGE too — both ways.
const statusCopy = async (demoPkgOn, phoneDemoOff) => {
  const ctx0 = await browser.newContext({ ...DESK, serviceWorkers: 'block' }); const pg = await ctx0.newPage();
  await pg.goto(srv.base + '#/pregled'); await pg.waitForFunction(() => window.__toma?.store.all('vehicle').length);
  const d = await pg.evaluate(async (dm) => { const S = await import('./src/share.js'); const p = S.driverPackage(window.__toma.store.all('vehicle')[0].id); return await S.encodePkg(dm ? S.demoPkg(p) : p); }, demoPkgOn);
  await ctx0.close();
  const ctx = await browser.newContext({ ...PHONE, serviceWorkers: 'block' }); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  if (phoneDemoOff) await ctx.addInitScript(() => { try { localStorage.setItem('toma-demo', 'false'); } catch {} });
  const page = await ctx.newPage(); await page.goto(srv.base + 'v.html#d=' + d); await page.locator('.vw-top').waitFor();
  await page.locator('[data-st=left]').first().click(); await page.locator('.sheet textarea').waitFor();
  await page.getByRole('button', { name: 'Kopiraj tekst' }).click(); await page.waitForTimeout(300);
  const text = await page.evaluate(() => navigator.clipboard.readText()); await ctx.close(); return text;
};
await t('viewer: the driver\'s status message is marked by the package, not by the phone — real link on a fresh phone clean, sample link on a phone with sample mode off marked', { ...DESK }, async () => {
  const real = await statusCopy(false, false), sample = await statusCopy(true, true);
  expect(real.length > 10 && !/PRIMER/.test(real), 'real package, fresh phone: ' + real.slice(0, 60));
  expect(/^PRIMER — /.test(sample), 'sample package, phone with sample mode off: ' + sample.slice(0, 60));
});
