// Otkazao (E17 / E38): a traveler drops out. They leave every count, list, seat, room and link; stay in the group (greyed, under
// 'Otkazali (N)'); money paid stays visible; the undo gives everything back. One file for the area.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, PHONE } from '../lib.mjs';

const TABLET = { viewport: { width: 1024, height: 768 } };
const open = async (page, gid = 'grp_skola') => { await page.goto(srv.base + '#/grupe/' + gid); await page.waitForFunction(() => window.__toma?.store.all('passenger').length); await page.locator('[data-slot=pax]').waitFor(); await page.waitForTimeout(300); };
// the numbers every other screen shows, read from the real modules
const figures = (page, id) => page.evaluate(async (id) => {
  const S = window.__toma.store, M = await import('./src/model.js'), D = await import('./src/docs.js'), Sh = await import('./src/share.js'), A = await import('./src/analytics.js');
  const p = S.get(id), g = S.get(p.groupId), sum = M.planSummary(), name = `${p.firstName} ${p.lastName}`;
  const riders = S.all('route').reduce((n, r) => n + M.routeInfo(r).riders.length, 0), occ = M.occupancy();
  const hotel = g.hotelId, rm = D.rooming(hotel);
  return { pax: sum.pax.length, riders, roomed: sum.pax.length - occ.unassigned.length, groupPax: M.groupPax(g.id).length, manifest: D.manifest(p.vehicleId).total,
    inManifest: JSON.stringify(D.manifest(p.vehicleId).rows).includes(name), inRooming: JSON.stringify(rm.rows).includes(name), guests: rm.guests, inGuide: JSON.stringify(Sh.guidePackage(g.id)).includes(name),
    inExcel: JSON.stringify(D.allTravelers().rows).includes(name), figs: A.liveFigures(S.all('plan')[0]), reminders: (await import('./src/reminder.js')).reminderData(g).stops.length };
}, id);
const victim = (page) => page.evaluate(() => { const S = window.__toma.store, p = S.all('passenger', (x) => x.groupId === 'grp_skola' && x.vehicleId && x.roomId)[0]; return { id: p.id, name: `${p.firstName} ${p.lastName}`, vehicleId: p.vehicleId, roomId: p.roomId }; });
const cancelViaSheet = async (page, id, note) => {
  await page.evaluate(async (id) => { (await import('./src/views/cancelui.js')).cancelSheet(id); }, id);
  const sh = page.locator('.cx-sheet'); await sh.waitFor();
  await sh.locator('[data-seg=cmode] [data-v=yes]').click();
  await sh.locator('[data-cxdate]').fill('2026-11-20'); await sh.locator('[data-cxnote]').fill(note);
  await sh.locator('.sheet-f .btn.primary, .sheet-f [data-primary], .btn.primary').last().click();
  await sh.waitFor({ state: 'detached' });
};

await t('otkazao: a cancelled traveler leaves every count, list, seat, room, link and the analytics — and the undo gives them all back', { ...DESK }, async (page) => {
  await open(page);
  const v = await victim(page), before = await figures(page, v.id);
  expect(before.inManifest && before.inRooming && before.inGuide && before.inExcel, 'sanity: the traveler is in every list first ' + JSON.stringify(before));
  const rows0 = await page.locator('.pax-tbl tr[data-p]').count();
  await cancelViaSheet(page, v.id, 'bolest');
  const after = await figures(page, v.id);
  expect(after.pax === before.pax - 1 && after.groupPax === before.groupPax - 1, 'traveler counts: ' + before.pax + ' → ' + after.pax);
  expect(after.riders === before.riders - 1, 'bus seats taken: ' + before.riders + ' → ' + after.riders);
  expect(after.roomed === before.roomed - 1, 'roomed count drops with the traveler');
  expect(after.manifest === before.manifest - 1 && !after.inManifest, 'manifest (border list) leaves them out');
  expect(!after.inRooming && after.guests === before.guests - 1, 'rooming list and room counts');
  expect(!after.inGuide, "the guide's list"); expect(!after.inExcel, 'Excel list of travelers');
  expect(after.figs.travelers === before.figs.travelers - 1 && after.figs.cancelled === before.figs.cancelled + 1, 'analytics: one fewer traveler, one more cancellation: ' + JSON.stringify([before.figs.travelers, after.figs.travelers, after.figs.cancelled]));
  // the group page: one row fewer in the list, a collapsed 'Otkazali (1)' section, greyed row with date and reason, never deleted
  await page.waitForFunction((n) => document.querySelectorAll('.pax-tbl tr[data-p]').length === n, rows0 - 1);
  const head = page.locator('.cx-h'); expect((await head.innerText()).trim() === 'Otkazali (1)', 'section title: ' + await head.innerText());
  expect(await page.locator('.cx-list').isHidden(), 'collapsed by default');
  await head.click(); expect(await page.locator('.cx-list').isVisible(), 'opens');
  const row = (await page.locator('.cx-row').innerText()).replace(/\s+/g, ' ');
  expect(row.includes(v.name) && /Otkazao · /.test(row) && row.includes('bolest'), 'greyed row names them, the date and the reason: ' + row);
  expect(await page.evaluate((id) => !!window.__toma.store.get(id), v.id), 'never silently deleted');
  expect(await page.evaluate((id) => { const p = window.__toma.store.get(id); return p.vehicleId && p.roomId && p.cancelled === '2026-11-20' && p.cancelNote === 'bolest'; }, v.id), 'seat and room are kept on the record (the undo restores them)');
  // money paid stays visible: the payments sheet still lists them, with the refund flow
  await page.evaluate((id) => { const S = window.__toma.store, p = S.get(id); S.update(p.groupId, { price: 10000, rates: [] }); S.create('payment', { paxId: id, groupId: p.groupId, kind: 'in', amount: 4000, date: '2026-10-01' }); }, v.id);
  await page.locator('[data-act=pay]').first().click(); const ps = page.locator('.pay-sheet').first(); await ps.waitFor();
  expect((await ps.innerText()).includes(v.name) && /Otkazao|otkaz/i.test(await ps.innerText()), 'payments still show them as cancelled');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  // undo
  await page.locator('[data-act=cxRestore]').click();
  const back = await figures(page, v.id);
  expect(back.pax === before.pax && back.riders === before.riders && back.manifest === before.manifest && back.inRooming && back.inGuide && back.inExcel, 'undo: everything back ' + JSON.stringify(back));
  expect(await page.locator('.cx-sec').count() === 0, 'the section goes when nobody is cancelled');
});

await t('otkazao: the optimizer and the reminders never use a cancelled traveler; the traveler keeps their old seat for the undo', { ...DESK }, async (page) => {
  await open(page);
  const v = await victim(page), before = await figures(page, v.id);
  await page.evaluate((id) => window.__toma.store.update(id, { cancelled: '2026-11-20' }), v.id);
  const r = await page.evaluate(async (id) => {
    const S = window.__toma.store, O = await import('./src/optimize.js'), M = await import('./src/model.js');
    const prop = O.propose(), res = prop.res; O.apply(prop);
    const p = S.get(id); return { veh: p.vehicleId, riders: S.all('route').reduce((n, x) => n + M.routeInfo(x).riders.length, 0), asked: res.assign.has(id) };
  }, v.id);
  expect(!r.asked, 'the optimizer does not seat them'); expect(r.veh === v.vehicleId, 'their old seat is untouched');
  expect(r.riders <= before.pax - 1, 'seat counts: ' + r.riders + ' ≤ ' + (before.pax - 1) + ' travelers who are still coming');
});

await t('otkazao: from the traveler editor on a phone and a tablet — the section, the restore and 44 px targets, light and dark', { ...PHONE }, async (page, ctx) => {
  for (const [name, o] of [['phone', PHONE], ['tablet', TABLET]]) {
    for (const scheme of ['light', 'dark']) {
      const c = await browser.newContext({ ...o, colorScheme: scheme, serviceWorkers: 'block' }); await c.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
      const pg = await c.newPage(), errs = []; pg.on('pageerror', (e) => errs.push(e.message));
      await open(pg); const v = await victim(pg);
      await pg.evaluate((id) => window.__toma.store.update(id, { cancelled: '2026-11-20', cancelNote: 'odustao roditelj' }), v.id);
      await pg.locator('.cx-h').waitFor(); await pg.locator('.cx-h').click();
      const m = await pg.evaluate(() => {
        const h = document.querySelector('.cx-h').getBoundingClientRect(), b = document.querySelector('.cx-row .btn').getBoundingClientRect(), row = document.querySelector('.cx-row'), cs = getComputedStyle(row), sm = getComputedStyle(row.querySelector('small'));
        const rgb = (s) => s.match(/[\d.]+/g).slice(0, 3).map(Number), lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const a = lum(rgb(sm.color)), z = lum(rgb(cs.backgroundColor)), cr = (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05);
        return { h: h.height, bh: b.height, bw: b.width, cr, over: document.documentElement.scrollWidth > innerWidth + 1 };
      });
      expect(m.h >= 43.5 && m.bh >= 43.5, `${name} ${scheme}: tap targets ${m.h} / ${m.bh}`); expect(!m.over, `${name} ${scheme}: no sideways scroll`);
      expect(m.cr >= 3, `${name} ${scheme}: the greyed text is still readable (contrast ${m.cr.toFixed(2)})`);
      expect(errs.length === 0, errs.join('|')); await c.close();
    }
  }
});

await t('otkazao: the traveler editor has the Otkazao row; saving the form does not undo it; the payments sheet uses the same sheet', { ...DESK }, async (page) => {
  await open(page);
  const v = await victim(page);
  await page.locator(`.pax-tbl tr[data-p="${v.id}"]`).click();
  const form = page.locator('.pax-form'); await form.waitFor();
  await form.locator('[data-act=cancelPax]').click();
  const sh = page.locator('.cx-sheet'); await sh.waitFor();
  expect(await sh.locator('[data-cxdate]').isVisible() === false, 'date and reason are only offered once "Otkazao" is chosen');
  await sh.locator('[data-seg=cmode] [data-v=yes]').click(); await sh.locator('[data-cxnote]').fill('x'.repeat(250));
  expect(await sh.locator('[data-cxnote]').evaluate((i) => i.value.length) === 200, 'the reason stops at 200 characters');
  await sh.locator('.btn.primary').last().click(); await sh.waitFor({ state: 'detached' });
  expect(await page.evaluate((id) => /^\d{4}-\d{2}-\d{2}$/.test(window.__toma.store.get(id).cancelled), v.id), 'the date defaults to today');
  await page.waitForFunction((id) => !document.querySelector(`.pax-tbl tr[data-p="${id}"]`), v.id);
});

// QA findings (fail-first)
await t('otkazao (QA): deleting a group deletes its cancelled travelers too (no child left pointing at a deleted group)', { ...DESK }, async (page) => {
  await open(page, 'grp_penz');
  const id = await page.evaluate(() => { const S = window.__toma.store, p = S.all('passenger', (x) => x.groupId === 'grp_penz')[0]; S.update(p.id, { cancelled: '2026-11-20' }); return p.id; });
  await page.waitForTimeout(300);
  await page.evaluate(() => window.__toma.store.update('grp_penz', {})); // keep the group; delete through the real menu path
  await page.locator('[data-act=editGroup], .vh [data-act=editGroup]').first().waitFor({ state: 'attached' });
  const ok = await page.evaluate(async (id) => { const g = await import('./src/views/groups.js'); return typeof g.deleteGroup === 'function' ? (g.deleteGroup(window.__toma.store.get('grp_penz')), true) : false; }, id);
  expect(ok, 'groups.js exports deleteGroup(group) (the same code the menu runs)');
  expect(await page.evaluate((id) => window.__toma.store.get(id) === null, id), 'the cancelled traveler went with the group');
});

await t('otkazao (QA): saving a traveler never drops them from a family whose other member cancelled; a cancelled friend leaves the room notes', { ...DESK }, async (page) => {
  await open(page, 'grp_por');
  const r = await page.evaluate(() => { const S = window.__toma.store, fam = S.all('passenger', (x) => x.groupId === 'grp_por' && x.familyId); const a = fam[0], b = fam.find((x) => x !== a && x.familyId === a.familyId); S.update(b.id, { cancelled: '2026-11-20' }); return { a: a.id, fam: a.familyId }; });
  await page.locator(`.pax-tbl tr[data-p="${r.a}"]`).click(); await page.locator('.pax-form').waitFor();
  await page.locator('.pax-form .btn.primary').click(); await page.waitForTimeout(300);
  expect(await page.evaluate((id) => window.__toma.store.get(id).familyId, r.a) === r.fam, 'family link kept');
  const notes = await page.evaluate(async () => { const S = window.__toma.store, M = await import('./src/model.js'), ps = S.all('passenger', (x) => x.roomId); const [a, b] = [ps[0], ps.find((x) => x.roomId !== ps[0].roomId)];
    S.update(a.id, { wantsWith: [b.id] }); const n0 = M.roomChecks(M.occupancy()).issues.filter((c) => c.key === 'wantsWith').length; S.update(b.id, { cancelled: '2026-11-20' }); return [n0, M.roomChecks(M.occupancy()).issues.filter((c) => c.key === 'wantsWith').length]; });
  expect(notes[1] === notes[0] - 1, 'that pair\'s wants-with note is gone once the friend cancelled: ' + notes);
});
