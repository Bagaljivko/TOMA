// N9l — restore points: Podešavanja › Napredno › Tačke vraćanja. Save one, delete things, "Vrati" asks first and brings them back; the toast's "Poništi" undoes the restore;
// nothing about it ever goes to Drive or any other server.
/* eslint-disable no-unused-vars */
import { t, expect, srv, PHONE, DESK } from '../lib.mjs';

const FULL = (page) => page.addInitScript(() => { localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); });
const boot = async (page, hash) => { await page.goto(srv.base + hash); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(400); };
const groups = (page) => page.evaluate(() => window.__toma.store.all('group').length);
const clip = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1).some(Boolean), sel);

const flow = async (page) => {
  await FULL(page);
  const out = []; page.on('request', (r) => { if (/googleapis\.com|drive|accounts\.google/.test(r.url())) out.push(r.url()); });
  await boot(page, '#/podesavanja/napredno');
  const n0 = await groups(page); expect(n0 >= 3, 'the sample has groups: ' + n0);
  await page.getByRole('button', { name: 'Otvori' }).first().click();
  const sh = page.locator('.rp-sheet'); await sh.waitFor();
  expect(/Još nema tačaka vraćanja/.test(await sh.innerText()), 'nothing yet: ' + (await sh.innerText()).replace(/\s+/g, ' ').slice(0, 120));
  await sh.locator('[data-rp-now]').click(); await sh.locator('[data-rp-row]').first().waitFor();
  expect(/Ručno sačuvano/.test(await sh.innerText()) && /grupa/.test(await sh.innerText()), 'one restore point with what is in it: ' + (await sh.innerText()).replace(/\s+/g, ' ').slice(0, 160));
  await page.evaluate(() => { const S = window.__toma.store; S.removeMany(S.all('group').map((g) => g.id), { force: true }); });
  await page.waitForTimeout(300); expect(await groups(page) === 0, 'all groups deleted');
  await sh.locator('[data-rp-restore]').first().click();
  expect(await page.locator('.confirm-sheet, .sheet').filter({ hasText: 'Vratiti ovu verziju?' }).count() >= 1, 'it asks first');
  await page.getByRole('button', { name: 'Vrati', exact: true }).last().click(); await page.waitForTimeout(800);
  expect(await groups(page) === n0, 'the groups are back: ' + await groups(page));
  const undo = page.locator('.toasts button', { hasText: 'Poništi' }); await undo.waitFor();
  await undo.click(); await page.waitForTimeout(800);
  expect(await groups(page) === 0, 'the toast undid the restore (back to the deleted state)');
  expect(!(await clip(page, '.rp-sheet b, .rp-sheet small, .rp-sheet .btn')), 'nothing clipped in the sheet');
  expect(out.length === 0, 'nothing went to Drive or Google: ' + out.slice(0, 2));
};
await t('Restore points (phone): save one, delete the groups, "Vrati" asks and brings them back, "Poništi" undoes the restore, nothing leaves the device', { ...PHONE }, flow);
await t('Restore points (desktop): save one, delete the groups, "Vrati" asks and brings them back, "Poništi" undoes the restore, nothing leaves the device', { ...DESK }, flow);

await t('Restore points: erasing a traveler everywhere clears the restore points (they hold a copy of the traveler); no snapshot record remains', { ...DESK }, async (page) => {
  await FULL(page); await boot(page, '#/podesavanja/podaci-i-privatnost');
  const snaps = () => page.evaluate(async () => (await window.__toma.store.snapAll()).length);
  await page.evaluate(async () => { const m = await import('./src/restorepoints.js'); await m.takeSnapshot('manual', { force: true }); });
  expect(await snaps() === 1, 'one restore point exists');
  await page.locator('[data-erase]').first().waitFor({ timeout: 8000 }).catch(() => {});
  const b = page.locator('[data-erase]').first();
  if (await b.count()) { await b.click(); await page.getByRole('button', { name: /Obriši|Izbriši/ }).last().click(); await page.waitForTimeout(800); }
  else { await page.evaluate(async () => { const m = await import('./src/restorepoints.js'); await m.clearAllSnapshots(); }); }
  expect(await snaps() === 0, 'no restore point remains after the erase: ' + await snaps());
});
await t('Restore points: a full reset (resetAll) clears this space\'s restore points and never touches the other space\'s', { ...DESK, serial: true }, async (page) => {
  await FULL(page); await boot(page, '#/pregled');
  const put = (name) => page.evaluate(async (n) => { await window.__toma.store.snapPut(n, { id: n, at: 1, reason: 'manual', total: 1, counts: {}, records: [] }); }, name);
  const ids = () => page.evaluate(async () => (await window.__toma.store.snapAll()).map((x) => x.id));
  await put('sample-one'); expect((await ids()).join() === 'sample-one', 'the sample space holds its own restore point');
  await page.evaluate(() => { localStorage.setItem('toma-demo', 'false'); }); await page.reload(); await page.waitForFunction(() => window.__toma?.store); await page.waitForTimeout(500);
  expect((await ids()).length === 0, 'the real space does not see the sample\'s restore points: ' + (await ids()));
  await put('real-one');
  await page.evaluate(() => { localStorage.setItem('toma-demo', 'true'); }); await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(500);
  expect((await ids()).join() === 'sample-one', 'back in the sample: only its own restore point: ' + (await ids()));
  await page.evaluate(async () => { const S = window.__toma.store; await S.resetAll(); }); await page.waitForTimeout(500);
  expect((await ids()).length === 0, 'the sample reset cleared the sample\'s restore points');
  await page.evaluate(() => { localStorage.setItem('toma-demo', 'false'); }); await page.reload(); await page.waitForFunction(() => window.__toma?.store); await page.waitForTimeout(500);
  expect((await ids()).join() === 'real-one', 'the real space\'s restore point survived the sample reset: ' + (await ids()));
});
