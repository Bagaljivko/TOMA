// Who to tell (plan 6.8): after sending a driver sheet / the parents' link, a change makes the recipient appear in 'Koga obavestiti';
// sending again (with the "changed" message) empties the list; Pregled shows one calm row.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page) => { await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('vehicle').length); await page.waitForTimeout(300); };

await t('who to tell (6.8): driver sheet sent → trip changes → listed with a calm Pregled row → sent again → list empties', { ...PHONE }, async (page) => {
  await boot(page);
  expect(await page.locator('.rd-tip.sev-calm').count() === 0, 'nothing sent → no row');
  const vid = await page.evaluate(async () => { const S = window.__toma.store, R = await import('./src/views/routes.js'); const r = S.all('route').find((x) => x.stops?.length || true); const v = S.get(r.vehicleId); R.sendSheet(v.id); return v.id; });
  const ss = page.locator('.send-sheet'); await ss.waitFor();
  expect(await page.evaluate((id) => window.__toma.store.get(id).sentSig == null, vid), 'opening the sheet marks nothing');
  await ss.locator('.sheet-f .btn.primary').tap();
  await page.waitForFunction((id) => !!window.__toma.store.get(id).sentSig, vid);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { window.__toma.store.update(window.__toma.store.all('plan')[0].id, { name: 'Zlatibor — izmenjen naziv' }); });
  await page.goto(srv.base + '#/pregled'); await page.waitForTimeout(400);
  const tip = page.locator('.rd-tip.sev-calm'); await tip.first().waitFor();
  expect(/novu verziju/.test(await tip.first().innerText()), 'one calm row says who waits for the new version');
  const score = await page.locator('.rd-score b').innerText();
  expect(await page.evaluate(() => [...document.querySelectorAll('.rd-tips li')].some((l) => l.classList.contains('sev-calm'))), 'it is a hint row, not a readiness item');
  await tip.first().locator('.da-act').tap();
  const ts = page.locator('.tell-sheet'); await ts.waitFor();
  expect(await ts.locator('.tell-row').count() >= 1 && (await ts.innerText()).includes('Vozači'), 'the driver is listed');
  const small = await ts.evaluate((s) => [...s.querySelectorAll('.tell-row .btn, .sheet-f .btn')].map((x) => x.getBoundingClientRect().height).filter((h) => h < 43.5).length);
  expect(small === 0, 'buttons are 44 px');
  // send again → the sheet remembers what it sent → the driver leaves the list
  await ts.locator('.tell-row [data-kind=driver]').first().tap();
  const again = page.locator('.send-sheet'); await again.waitFor();
  await again.locator('.sheet-f .btn.primary').tap();
  await page.waitForTimeout(400);
  const left = await page.evaluate(async () => { const T = await import('./src/views/tellui.js'); return T.whoToTell().filter((i) => i.kind === 'driver').length; });
  expect(left === 0, 'the driver left the list after sending again: ' + left);
  await page.keyboard.press('Escape');
  expect(await ts.locator('[data-kind=driver]').count() === 0, 'the open list followed what was sent');
});

await t('who to tell (6.8): parents\' link sent → group data changes → listed; sending again clears it; the "all clear" state', { ...DESK }, async (page) => {
  await boot(page);
  const gid = await page.evaluate(() => { const S = window.__toma.store, g = S.all('group')[0]; S.update(g.id, { parentsLinkSig: 'stale-fingerprint', parentsLinkAt: Date.now() - 3600e3 }); return g.id; });
  await page.goto(srv.base + '#/pregled?tell=1');
  const ts = page.locator('.tell-sheet'); await ts.waitFor();
  expect((await ts.innerText()).includes('Roditelji'), 'parents section');
  expect((await ts.locator('.tell-n small').first().innerText()).includes('poslato'), 'says when it was sent');
  await ts.locator('[data-kind=parents]').first().click();
  const ps = page.locator('.trv-sheet'); await ps.waitFor();
  await ps.locator('.sheet-f .btn.primary').click();
  await page.waitForFunction((id) => window.__toma.store.get(id).parentsLinkSig !== 'stale-fingerprint', gid);
  await page.waitForTimeout(300);
  const n = await page.evaluate(async () => (await import('./src/views/tellui.js')).whoToTell().length);
  expect(n === 0, 'sent again → nobody left to tell');
});

await t('who to tell (6.8) layout: phone dark, tablet, desktop — nothing cut', { ...DESK }, async (page) => {
  await boot(page);
  await page.evaluate(() => { const S = window.__toma.store; S.all('group').slice(0, 3).forEach((g) => S.update(g.id, { parentsLinkSig: 'old', parentsLinkAt: Date.now() - 7200e3 })); });
  for (const [w, h, dark] of [[390, 844, true], [1024, 768, false], [1440, 900, true]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((d) => document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'), dark);
    await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(150); await page.goto(srv.base + '#/pregled?tell=1'); const ts = page.locator('.tell-sheet'); await ts.waitFor();
    const m = await ts.evaluate((s) => ({ over: s.scrollWidth > s.clientWidth + 1, cut: [...s.querySelectorAll('.tell-n b')].filter((x) => x.scrollWidth > x.clientWidth + 1).length }));
    expect(!m.over && m.cut === 0, `${w}×${h} ${dark ? 'dark' : 'light'}: ${JSON.stringify(m)}`);
    await page.keyboard.press('Escape'); await ts.waitFor({ state: 'detached' });
  }
});

await t('who to tell (6.8): no noise — re-saving the same plan or editing things the driver never sees flags nothing; a vehicle that lost its route is listed as cancelled; "told by phone" clears a row', { ...DESK }, async (page) => {
  await boot(page);
  const vid = await page.evaluate(async () => { const S = window.__toma.store, R = await import('./src/views/routes.js'); const v = S.get(S.all('route')[0].vehicleId); R.sendSheet(v.id); return v.id; });
  const ss = page.locator('.send-sheet'); await ss.waitFor(); await ss.locator('.sheet-f .btn.primary').click();
  await page.waitForFunction((id) => !!window.__toma.store.get(id).sentSig, vid); await page.keyboard.press('Escape');
  const count = () => page.evaluate(async () => (await import('./src/views/tellui.js')).whoToTell().filter((i) => i.kind === 'driver').length);
  expect(await count() === 0, 'just sent → nothing to tell');
  await page.evaluate(() => { const S = window.__toma.store, pl = S.all('plan')[0]; S.update(pl.id, { name: pl.name }); S.update(pl.id, { agency: pl.agency }); });
  expect(await count() === 0, 're-saving the same plan flags nothing');
  await page.evaluate(() => { const S = window.__toma.store, p = S.all('passenger')[0]; S.update(p.id, { note: 'beleška koju vozač ne vidi', health: 'nešto lično' }); });
  expect(await count() === 0, 'an internal note and health data are not part of the driver sheet, so no "change"');
  // the route is removed → cancelled, never silence
  const rid = await page.evaluate((id) => { const S = window.__toma.store, r = S.all('route').find((x) => x.vehicleId === id); S.remove(r.id); return r.id; }, vid);
  await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(150); await page.goto(srv.base + '#/pregled?tell=1');
  const ts = page.locator('.tell-sheet'); await ts.waitFor();
  const row = ts.locator('.tell-row').first();
  expect((await row.innerText()).includes('otkazano') && await row.locator('[data-kind]').count() === 0, 'a vehicle with no drive left is listed as cancelled (no "send again", only "told")');
  await row.locator('[data-mark]').click();
  await page.waitForFunction((id) => window.__toma.store.get(id).sentSig == null, vid);
  expect(await ts.locator('.tell-row').count() === 0, 'told by phone → the row goes');
});

await t('who to tell (6.8) fixes: remaking the return keeps the "sent" mark; closing the list takes ?tell=1 out of the address; a guide row says "Ažuriraj"', { ...DESK }, async (page) => {
  await boot(page);
  // return made, sheet for the way home sent, then the return is made again with another time → still listed as changed
  const info = await page.evaluate(async () => { const D = await import('./src/views/daysui.js'), S = window.__toma.store; D.makeReturn(10 * 60); const leg = S.all('leg', (l) => l.kind === 'back')[0]; return { id: leg.id, v: leg.vehicleId }; });
  await page.evaluate(async ({ id, v }) => { const S = window.__toma.store, R = await import('./src/views/routes.js'); R.sendSheet(v, id); }, info);
  const ss = page.locator('.send-sheet'); await ss.waitFor(); await ss.locator('.sheet-f .btn.primary').click();
  await page.waitForFunction((id) => !!window.__toma.store.get(id).sentSig, info.id); await page.keyboard.press('Escape');
  const items = () => page.evaluate(async () => (await import('./src/views/tellui.js')).whoToTell().map((i) => i.kind));
  expect((await items()).includes('back') === false, 'just sent → not listed');
  await page.evaluate(async () => { const D = await import('./src/views/daysui.js'); D.makeReturn(11 * 60 + 30); });
  expect((await items()).includes('back'), 'the return was made again with another time → the driver is listed, the sent mark survived');
  // ?tell=1 does not come back on reload
  await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(150); await page.goto(srv.base + '#/pregled?tell=1');
  const ts = page.locator('.tell-sheet'); await ts.waitFor();
  await page.keyboard.press('Escape'); await ts.waitFor({ state: 'detached' });
  expect(!/tell=1/.test(await page.evaluate(() => location.hash)), 'closing the list takes ?tell=1 out of the address');
  // a guide row offers "Ažuriraj", not "Pošalji ponovo"
  await page.evaluate(() => { const S = window.__toma.store, g = S.all('group')[0]; S.update(g.id, { guideLink: { id: 'f', k: 'k', at: Date.now() - 3600e3, sig: 'old', exp: '2099-01-01' } }); });
  await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(150); await page.goto(srv.base + '#/pregled?tell=1');
  await ts.waitFor();
  expect((await ts.locator('[data-kind=guide]').innerText()).includes('Ažuriraj') && await ts.locator('[data-mark=guide]').count() === 0, 'a guide row says "Ažuriraj" (the list is a live link) and has no "told by phone"');
});
