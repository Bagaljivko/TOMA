// Emergency fields on the traveler (plan 6.1): date of birth, document number, parent/guardian + phone, health & diet.
// Only the planner (and later that group's guide) sees them — never the driver's or the parents' links.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

await t('emergency fields (6.1): filled on the traveler, kept, age follows the date of birth, the passenger list shows them — the driver\'s and parents\' links never do', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.waitForFunction(() => window.__toma);
  await page.locator('.pax-tbl tbody tr[data-p]').first().click();
  const f = page.locator('.pax-form');
  await f.locator('.pax-emerg').waitFor();
  const pid = await page.evaluate(() => new URLSearchParams(location.hash.split('?')[1] || '').get('p') || document.querySelector('.pax-tbl tbody tr[data-p].on, .pax-tbl tbody tr[data-p][aria-selected=true]')?.dataset.p);
  await f.locator('[data-f=birthDate]').fill('2012-03-12');
  await f.locator('[data-f=docNo]').fill('đ. knj. 004512');
  await f.locator('[data-f=guardianName]').fill('Jelena Probna');
  await f.locator('[data-f=guardianPhone]').fill('+381 64 555 1234');
  await f.locator('[data-f=health]').fill('alergija na orašaste plodove · nosi EpiPen');
  await f.locator('.form-f .primary').click();
  const rec = await page.waitForFunction(() => window.__toma.store.all('passenger').find((p) => p.docNo === 'đ. knj. 004512'));
  const p = await rec.jsonValue();
  const tripDate = await page.evaluate(() => window.__toma.store.all('plan')[0].date);
  const want = Number(tripDate.slice(0, 4)) - 2012 - (tripDate.slice(5) < '03-12' ? 1 : 0);
  expect(p.birthDate === '2012-03-12' && p.guardianPhone === '+381 64 555 1234' && p.health.includes('EpiPen'), 'saved: ' + JSON.stringify(p));
  expect(p.age === want, `age from the date of birth on the trip date: ${p.age} vs ${want}`);
  // a date in the future is refused with TOMA's own message
  await page.locator(`.pax-tbl tbody tr[data-p="${p.id}"]`).click();
  await f.locator('[data-f=birthDate]').fill('2999-01-01'); await f.locator('.form-f .primary').click();
  expect(/budućnosti/.test(await f.locator('.fld.bad').innerText()), 'future birth date refused');
  // the passenger list shows them
  const doc = await page.evaluate(async (id) => { const D = await import('./src/docs.js'); const S = window.__toma.store; const m = D.manifest(S.get(id).vehicleId, S); return m.rows.find((r) => r[1].startsWith(S.get(id).firstName)); }, p.id);
  expect(doc && doc[2] === '12. 03. 2012.' && doc[3] === 'đ. knj. 004512', 'passenger list: ' + JSON.stringify(doc));
  // never in the driver's or the parents' link
  const leak = await page.evaluate(async (id) => {
    const Sh = await import('./src/share.js'), S = window.__toma.store, x = S.get(id);
    const drv = x.vehicleId ? JSON.stringify(Sh.driverPackage(x.vehicleId)) : '', trv = JSON.stringify(Sh.travelerPackage(x.groupId));
    return ['004512', '555 1234', 'EpiPen', 'Jelena Probna', '2012-03-12'].filter((s) => drv.includes(s) || trv.includes(s));
  }, p.id);
  expect(leak.length === 0, 'nothing in the links: ' + leak.join(', '));
});

await t('emergency fields on a phone: the section fits, the hint says who sees it', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.waitForFunction(() => window.__toma);
  await page.locator('.prow[data-p], .pax-tbl tbody tr[data-p]').first().click();
  const sec = page.locator('.pax-emerg');
  await sec.waitFor();
  await sec.scrollIntoViewIfNeeded();
  const fit = await sec.evaluate((s) => { const r = s.getBoundingClientRect(); return { l: r.left, r: r.right, w: innerWidth, inputs: [...s.querySelectorAll('input')].filter((i) => i.getBoundingClientRect().right > innerWidth).length }; });
  expect(fit.l >= 0 && fit.r <= fit.w && fit.inputs === 0, 'fits: ' + JSON.stringify(fit));
  expect(/vodič te grupe/.test(await sec.innerText()) && /Nikad vozač/.test(await sec.innerText()), 'who sees it');
});
