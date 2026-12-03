// Documents & export (plans 5.2 / 5.3 / 6.2): Podaci › Dokumenti i izvoz — print (A4) and Excel for every list.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';
import { readFileSync } from 'node:fs';

await t('documents (5.2/5.3): Podaci lists five documents; passenger list prints one page per vehicle, or just the chosen one, with totals and signatures', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const card = page.locator('[data-docs]');
  await card.waitFor();
  expect(await card.locator('.dx-row').count() === 5, 'five documents');
  const want = await page.evaluate(() => {
    const S = window.__toma.store; // the app's own store (a fresh import would be a second, empty copy in the built app)
    const vs = S.all('vehicle').filter((v) => S.all('passenger', (p) => p.vehicleId === v.id).length).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    return { vehicles: vs.length, first: S.all('passenger', (p) => p.vehicleId === vs[0].id).length, firstName: vs[0].name };
  });
  await page.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
  await card.locator('[data-dx-print=manifest]').click();
  await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  expect(await page.locator('.print-doc .dx-page').count() === want.vehicles, `one page per vehicle: ${await page.locator('.print-doc .dx-page').count()}/${want.vehicles}`);
  await page.evaluate(() => document.querySelector('.print-doc')?.remove());
  // choose one vehicle
  await card.locator('[data-dx-scope=manifest]').click();
  await page.locator('.ctx .ctx-row', { hasText: want.firstName }).click();
  expect((await card.locator('[data-dx-scope=manifest]').innerText()).includes(want.firstName), 'chip shows the chosen vehicle');
  await card.locator('[data-dx-print=manifest]').click();
  await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  await page.emulateMedia({ media: 'print' });
  const doc = page.locator('.print-doc');
  expect(await page.locator('.print-doc .dx-page').count() === 1, 'only the chosen vehicle');
  expect(await doc.isVisible() && !(await page.locator('.nav').first().isVisible()), 'printed: only the document');
  expect(await doc.locator('tbody tr').count() === want.first, `every traveler of the vehicle: ${await doc.locator('tbody tr').count()}/${want.first}`);
  const text = await doc.innerText();
  expect(/Putnička lista — V1/.test(text) && /Ukupno: \d+/.test(text) && /odgovorno lice agencije/.test(text), 'title, totals and signature lines: ' + text.slice(0, 200));
  expect(/— nedostaje/.test(text), 'missing birth date / document number shown, never invented');
  await page.emulateMedia({ media: 'screen' }); await page.evaluate(() => document.querySelector('.print-doc')?.remove());
  // rooming: tax bands + eTurista note
  await card.locator('[data-dx-print=rooming]').click();
  await page.locator('.print-doc .dx-page').first().waitFor({ state: 'attached' });
  const rt = await page.locator('.print-doc').innerText();
  expect(/15\+ \(pun iznos\)/.test(rt) && /noćenja/.test(rt) && /JMBG i mesto prebivališta/.test(rt) && /strance putnu ispravu/.test(rt), 'rooming list: tax bands, guest-nights, eTurista line');
  expect(!/proveri/i.test(rt), 'no "proveri" left on the confirmed tax bands');
  await page.evaluate(() => document.querySelector('.print-doc')?.remove());
});

await t('documents (5.3): Excel is a real .xlsx — one sheet per hotel, read back by TOMA\'s own Excel reader with the same rows', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-dx-xlsx=rooming]').click()]);
  expect(/^PRIMER - Rooming lista za hotel - Zlatibor .+\.xlsx$/.test(dl.suggestedFilename()), 'file name (the sample says PRIMER): ' + dl.suggestedFilename());
  const bytes = readFileSync(await dl.path());
  expect(bytes[0] === 0x50 && bytes[1] === 0x4b, 'a zip (xlsx) file');
  const back = await page.evaluate(async (b64) => {
    const R = await import('./src/xlsx.js'), D = await import('./src/docs.js'), S = window.__toma.store;
    const buf = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
    const first = await R.readXlsx(buf);
    const hs = S.all('hotel', (h) => S.all('group', (g) => g.hotelId === h.id).length).sort((a, b) => a.name.localeCompare(b.name, 'sr'));
    const r = D.rooming(hs[0].id, { db: S });
    return { n: first.length, want: r.rows.length + 2, /* head + rows + the sample's PRIMER closing row */ head: first[0], guest: first[1]?.[2], wantGuest: r.rows[0]?.[2] };
  }, bytes.toString('base64'));
  expect(back.n === back.want && back.head[0] === 'Soba' && back.guest === back.wantGuest, 'same rows read back: ' + JSON.stringify(back));
});

await t('documents on a phone: the card fits the screen, every list keeps its Štampaj and Excel buttons', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.locator('[data-docs]').waitFor();
  const fit = await page.evaluate(() => {
    const c = document.querySelector('[data-docs]'), r = c.getBoundingClientRect();
    const btns = [...c.querySelectorAll('[data-dx-print],[data-dx-xlsx]')].map((b) => b.getBoundingClientRect());
    return { right: r.right, w: innerWidth, out: btns.filter((b) => b.right > innerWidth || b.width < 40).length, n: btns.length, scroll: document.querySelector('.v-podaci .pane-scroll')?.scrollWidth > document.querySelector('.v-podaci .pane-scroll')?.clientWidth };
  });
  expect(fit.n === 10 && fit.out === 0 && fit.right <= fit.w && !fit.scroll, 'fits the phone: ' + JSON.stringify(fit));
});
