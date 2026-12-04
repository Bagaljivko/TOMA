// Planner copy (plan 3d): a .toma file for a colleague. Saving carries the whole trip (never the Gemini key); opening one
// shows a preview, keeps the current plan as a backup, then replaces it (until N9 brings several trips). Blocked while
// Drive sync is on — it would replace the plan on the whole team's devices.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, PHONE, createFakeDrive, installDrive, deviceInit } from '../lib.mjs';
import { readFileSync } from 'node:fs';

const counts = (page) => page.evaluate(() => { const S = window.__toma.store; return { plan: S.all('plan')[0]?.name, groups: S.all('group').length, pax: S.all('passenger').length, veh: S.all('vehicle').length }; });

await t('planner copy (3d): save a .toma file (whole trip, never the Gemini key); open it — preview, it becomes a NEW trip next to the old one, which is untouched (N9)', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.evaluate(() => localStorage.setItem('toma-gemini-key', JSON.stringify('AIzaSECRET-test-key')));
  const before = await counts(page);
  await page.locator('[data-copy] [data-act=copySend]').click();
  const sh = page.locator('.cp-sheet');
  await sh.waitFor();
  const [dl] = await Promise.all([page.waitForEvent('download'), sh.locator('[data-act=copySave]').click()]);
  expect(/\.toma$/.test(dl.suggestedFilename()), 'file name: ' + dl.suggestedFilename());
  const path = await dl.path(), bytes = readFileSync(path);
  expect(bytes[0] === 0x1f && bytes[1] === 0x8b, 'gzip file');
  const inside = await page.evaluate(async (b64) => { const P = await import('./src/plancopy.js'); const c = await P.readCopy(Uint8Array.from(atob(b64), (x) => x.charCodeAt(0))); return { counts: c.counts, trip: c.trip, raw: JSON.stringify(c) }; }, bytes.toString('base64'));
  expect(inside.counts.passenger === before.pax && inside.counts.group === before.groups && inside.trip === before.plan, 'whole trip: ' + JSON.stringify(inside.counts));
  expect(!inside.raw.includes('AIzaSECRET'), 'never the Gemini key');
  await page.keyboard.press('Escape');
  // change the plan, then open the copy
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { name: 'Moj izmenjeni plan' }); S.removeMany(S.all('group').slice(0, 1).map((g) => g.id)); });
  await page.waitForTimeout(500); // the screen re-renders after the edit above; pick the file only once it has settled (the input is replaced by that render)
  await page.locator('[data-copy] input[type=file][data-act=copyOpen]').setInputFiles(path);
  const op = page.locator('.cp-open'); await op.waitFor();
  const prev = await op.innerText();
  expect(prev.includes(String(before.pax)) && prev.includes(String(before.groups)), 'preview shows what is inside: ' + prev.slice(0, 200));
  await op.getByRole('button', { name: 'Otvori kopiju' }).click();
  await page.waitForFunction((n) => window.__toma.store.trips().length === 2 && window.__toma.store.all('plan')[0]?.name === n, before.plan);
  const after = await counts(page);
  expect(JSON.stringify(after) === JSON.stringify(before), 'the copy is a new trip with everything in it: ' + JSON.stringify(after));
  // the old trip is exactly as it was left (name changed, one group fewer) — nothing was replaced
  const old = await page.evaluate(() => { const S = window.__toma.store, o = S.trips().find((p) => p.name === 'Moj izmenjeni plan'); S.setTrip(o.id); return { n: S.all('group').length, pax: S.all('passenger').length, name: S.all('plan')[0].name }; });
  expect(old.name === 'Moj izmenjeni plan' && old.n === before.groups - 1 && old.pax > 0, 'old trip untouched: ' + JSON.stringify(old));
  expect(await page.evaluate(() => localStorage.getItem('toma-copy-backup') === null), 'no backup of the whole trip is kept any more');
});

await t('planner copy: a file that is not a TOMA copy is refused with a clear message; nothing changes', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  const before = await counts(page);
  await page.locator('[data-copy] input[type=file][data-act=copyOpen]').setInputFiles({ name: 'lista.toma', mimeType: 'application/octet-stream', buffer: Buffer.from('nije kopija') });
  await page.locator('.toast', { hasText: 'nije TOMA kopija' }).waitFor({ timeout: 4000 });
  expect(JSON.stringify(await counts(page)) === JSON.stringify(before), 'nothing changed');
});

await t('planner copy with Drive sync on: opening a copy works — it is a new trip, nothing is replaced (N9)', { ...DESK }, async () => {
  const d = createFakeDrive();
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, 'cpA'); await ctx.addInitScript(deviceInit('cpA'));
  const page = await ctx.newPage();
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.waitForFunction(() => window.__toma.syncInfo().status !== 'off', null, { timeout: 15000 });
  const bytes = await page.evaluate(async () => { const P = await import('./src/plancopy.js'); const recs = { plan: [{ id: 'pln_x', type: 'plan', name: 'Kolegin plan' }], group: [{ id: 'grp_x', type: 'group', name: 'Grupa A' }] }; return [...await P.packCopy(P.buildCopy({ from: 'Kolega', db: { all: (ty) => recs[ty] || [] } }))]; });
  await page.locator('[data-copy] input[type=file][data-act=copyOpen]').setInputFiles({ name: 'kopija.toma', mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  const op = page.locator('.cp-open'); await op.waitFor();
  expect(!(await op.getByRole('button', { name: 'Otvori kopiju' }).isDisabled()), 'can open while syncing: the plan is not replaced');
  await op.getByRole('button', { name: 'Otvori kopiju' }).click();
  await page.waitForFunction(() => window.__toma.store.all('plan')[0]?.name === 'Kolegin plan' && window.__toma.store.all('group').length === 1); // a device with no plan yet: the copy is its first trip
  await ctx.close();
});

await t('FIX (v0.21.1): the copy sheet warns about payments and health data and can build a copy without payments', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podaci'); await page.waitForFunction(() => window.__toma);
  await page.evaluate(() => { const S = window.__toma.store; const p = S.all('passenger')[0]; S.update(p.groupId, { price: 5000 }); S.create('payment', { paxId: p.id, groupId: p.groupId, kind: 'in', amount: 1000, date: '2026-01-01' }); });
  await page.locator('[data-copy] [data-act=copySend]').click();
  const sh = page.locator('.cp-sheet'); await sh.waitFor();
  expect(/uplate/i.test(await sh.locator('.hint.caution').innerText()) && /zdravlj/i.test(await sh.locator('.hint.caution').innerText()), 'the warning names payments and health data');
  await sh.locator('[data-nopay]').evaluate((e) => { e.checked = true; });
  const [dl] = await Promise.all([page.waitForEvent('download'), sh.locator('[data-act=copySave]').click()]);
  const b64 = readFileSync(await dl.path()).toString('base64');
  const inside = await page.evaluate(async (b) => { const P = await import('./src/plancopy.js'); const c = await P.readCopy(Uint8Array.from(atob(b), (x) => x.charCodeAt(0))); return { pays: c.counts.payment, price: c.records.some((r) => r.type === 'group' && 'price' in r) }; }, b64);
  expect(inside.pays === 0 && !inside.price, 'no payments, no price: ' + JSON.stringify(inside));
});
