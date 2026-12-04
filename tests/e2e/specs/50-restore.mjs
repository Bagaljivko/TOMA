// N9l — restore points: Podešavanja › Napredno › Tačke vraćanja. Save one, delete things, "Vrati" asks first and brings them back; the toast's "Poništi" undoes the restore;
// nothing about it ever goes to Drive or any other server.
/* eslint-disable no-unused-vars */
import { t, expect, srv, PHONE, DESK } from '../lib.mjs';

const FULL = (page) => page.addInitScript(() => { localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); });
const boot = async (page, hash) => { await page.goto(srv.base + hash); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(400); };
const groups = (page) => page.evaluate(() => window.__toma.store.all('group').length);
const clip = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).filter((e) => e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.tagName + ':' + e.textContent.slice(0, 30) + ':' + e.scrollWidth + '/' + e.clientWidth), sel);

const flow = async (page) => {
  await FULL(page);
  const out = []; page.on('request', (r) => { if (!/^http:\/\/127\.0\.0\.1/.test(r.url())) out.push(r.url()); });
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
  await page.getByText('Vratiti ovu verziju?').first().waitFor({ timeout: 5000 }); // it asks first
  await page.getByRole('button', { name: 'Vrati', exact: true }).last().click(); await page.waitForTimeout(800);
  expect(await groups(page) === n0, 'the groups are back: ' + await groups(page));
  const undo = page.locator('.toasts button', { hasText: 'Poništi' }); await undo.waitFor();
  await undo.click(); await page.waitForTimeout(800);
  expect(await groups(page) === 0, 'the toast undid the restore (back to the deleted state)');
  const cl = await clip(page, '.rp-sheet b, .rp-sheet small, .rp-sheet .btn'); expect(cl.length === 0, 'nothing clipped in the sheet: ' + JSON.stringify(cl));
  expect(out.length === 0, 'nothing went to Drive or Google: ' + out.slice(0, 2));
};
await t('Restore points (phone): save one, delete the groups, "Vrati" asks and brings them back, "Poništi" undoes the restore, nothing leaves the device', { ...PHONE }, flow);
await t('Restore points (desktop): save one, delete the groups, "Vrati" asks and brings them back, "Poništi" undoes the restore, nothing leaves the device', { ...DESK }, flow);

await t('Restore points: erasing a traveler everywhere clears the restore points (they hold a copy of the traveler); no snapshot record remains', { ...DESK }, async (page) => {
  await FULL(page); await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.waitForFunction(() => window.__toma?.store.all('passenger').length);
  const snaps = () => page.evaluate(async () => (await window.__toma.store.snapAll()).length);
  await page.evaluate(async () => { const m = await import('./src/restorepoints.js'); await m.takeSnapshot('manual', { force: true }); });
  expect(await snaps() === 1, 'one restore point exists');
  const target = await page.evaluate(() => { const p = window.__toma.store.all('passenger')[0]; return { id: p.id, name: p.firstName || p.name || (p.first + ' ' + p.last) }; });
  const pg = page.locator('[data-privacy]');
  await pg.locator('[data-erase-q]').fill(String(target.name).split(' ')[0]);
  await pg.locator(`[data-erase="${target.id}"]`).first().click();
  await page.locator('.sheet').last().getByRole('button', { name: /Obriši/ }).click();
  await page.waitForFunction((id) => !window.__toma.store.get(id), target.id);
  await page.waitForTimeout(500);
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
await t('Restore points: "Obriši sve tačke vraćanja" asks, then deletes every copy on the device; the plan itself is untouched', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page, '#/podesavanja/napredno');
  const n0 = await groups(page);
  await page.getByRole('button', { name: 'Otvori' }).first().click();
  const sh = page.locator('.rp-sheet'); await sh.waitFor();
  await sh.locator('[data-rp-now]').click(); await sh.locator('[data-rp-row]').first().waitFor();
  await sh.locator('[data-rp-clear]').click();
  await page.getByText('Obrisati sve tačke vraćanja?').first().waitFor({ timeout: 5000 });
  await page.getByRole('button', { name: 'Obriši sve tačke vraćanja' }).last().click();
  await sh.locator('[data-rp-none]').waitFor({ timeout: 5000 });
  expect(await page.evaluate(async () => (await window.__toma.store.snapAll()).length) === 0, 'no restore point left');
  expect(await groups(page) === n0, 'the plan is untouched');
  expect(/Briše ih i „Obriši putnika svuda“|Sadrže kopiju celog plana/.test(await sh.innerText()), 'the note says what they hold');
});
await t('Restore points: a restore brings back what was deleted by mistake but NEVER a traveler who was erased on purpose (even if an older restore point still holds them)', { ...DESK }, async (page) => {
  await FULL(page); await boot(page, '#/pregled');
  const ids = await page.evaluate(async () => {
    const S = window.__toma.store, pax = S.all('passenger'), gone = pax[0].id, mistake = pax[1].id;
    const m = await import('./src/restorepoints.js'); const snap = await m.takeSnapshot('manual', { force: true });
    S.removeMany([gone], { erased: true }); S.removeMany([mistake]); // an erase made on another device arrives as a tombstone with erased: true
    return { snap: snap.id, gone, mistake };
  });
  await page.waitForTimeout(300);
  await page.evaluate(async (id) => { const m = await import('./src/restorepoints.js'); await m.restoreSnapshot(id); }, ids.snap); await page.waitForTimeout(500);
  const st = await page.evaluate((i) => ({ gone: !!window.__toma.store.get(i.gone), mistake: !!window.__toma.store.get(i.mistake) }), ids);
  expect(st.mistake === true, 'the traveler deleted by mistake is back');
  expect(st.gone === false, 'the traveler erased on purpose stays erased');
});
