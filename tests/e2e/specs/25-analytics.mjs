// Agency analytics (N10): the page on every size, RSD and EUR kept apart, the archive keeps a trip's figures, the Excel export.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, PHONE } from '../lib.mjs';
import { readFileSync } from 'node:fs';

const S = (p, fn, arg) => p.evaluate(`(${fn.toString()})(window.__toma.store, ${JSON.stringify(arg ?? null)})`);
const fresh = async (o = DESK, scheme = 'light') => {
  const ctx = await browser.newContext({ ...o, serviceWorkers: 'block', colorScheme: scheme }), errs = [];
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  const page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(srv.base + '#/analitika'); await page.waitForFunction(() => window.__toma);
  return { ctx, page, errs };
};
// a EUR trip with priced travelers and money, made next to the sample trip (RSD / no price)
const euroTrip = (p) => S(p, (s) => {
  const pl = s.startTrip({ name: 'Beč — maj', date: '2027-05-10', returnDate: '2027-05-12', currency: 'EUR' });
  const g = s.create('group', { name: 'Gimnazija', price: 200, rates: [{ date: '2027-02-01', amount: 80 }] });
  const a = s.create('passenger', { firstName: 'Tajni', lastName: 'Putnik', groupId: g.id }), b = s.create('passenger', { firstName: 'Drugi', lastName: 'Putnik', groupId: g.id });
  s.create('payment', { paxId: a.id, groupId: g.id, kind: 'in', amount: 200, date: '2027-01-05' });
  s.create('payment', { paxId: b.id, groupId: g.id, kind: 'in', amount: 80, date: '2027-01-05' });
  s.create('vehicle', { name: 'Bus', seats: 10 });
  return { plan: pl.id, g: g.id };
});

await t('analytics (N10): per currency, never one sum; the sample trip is RSD, the new one EUR; season and status filters; no traveler name on the page', { ...DESK }, async () => {
  const { ctx, page, errs } = await fresh();
  await page.locator('.an-cur').first().waitFor();
  const t0 = await page.locator('.an').innerText();
  const ids = await euroTrip(page);
  await page.evaluate(() => { location.hash = '#/putovanja'; location.hash = '#/analitika'; });
  await page.waitForFunction(() => document.querySelectorAll('.an-cur').length === 2);
  const blocks = await page.evaluate(() => [...document.querySelectorAll('.an-cur')].map((b) => ({ cur: b.getAttribute('aria-label'), text: b.innerText })));
  const eur = blocks.find((b) => b.cur === 'EUR'), rsd = blocks.find((b) => b.cur === 'RSD');
  expect(eur && rsd, 'two blocks: ' + JSON.stringify(blocks.map((b) => b.cur)));
  expect(/400/.test(eur.text) && /280/.test(eur.text) && /120/.test(eur.text), 'EUR: contracted 400, collected 280, left 120: ' + eur.text.replace(/\s+/g, ' '));
  expect(/Prazna mesta/.test(eur.text) && /8/.test(eur.text), 'empty seats: 10 − 2');
  expect(!/Putnik/.test(await page.locator('.an').innerText()), 'no traveler name on the page');
  // season filter: 2027 only → the sample trip (2026) is gone, RSD block with it
  await page.locator('[data-seg=season] [data-v="2027"]').click();
  await page.waitForFunction(() => document.querySelectorAll('.an-cur').length === 1);
  expect(await page.locator('.an-trip').count() === 1, 'one trip in 2027');
  await page.locator('[data-seg=season] [data-v=all]').click();
  await page.locator('[data-seg=status] [data-v=archive]').click();
  await page.locator('.an-cur').first().waitFor({ state: 'detached' }).catch(() => {});
  expect(await page.locator('text=Nema putovanja za izabrano').count() === 1, 'nothing archived yet');
  expect(errs.length === 0, errs.join('|'));
  await ctx.close();
});

await t('analytics: archive keeps the figures — after the rows are gone the trip still counts; a payment in the archived trip updates them; restore keeps them for an erase-then-archive', { ...DESK }, async () => {
  const { ctx, page, errs } = await fresh();
  const ids = await euroTrip(page);
  const a = await S(page, (s, o) => { s.setTrip(o.plan); return s.all('passenger')[0].id; }, ids);
  await page.evaluate(() => { location.hash = '#/putovanja'; });
  await page.locator(`.trip-card[data-trip="${ids.plan}"] [data-act=more]`).click();
  await page.getByText('Arhiviraj', { exact: true }).first().click();
  await page.waitForFunction((id) => window.__toma.store.trips().find((p) => p.id === id)?.archived === true, ids.plan);
  let sum = await S(page, (s, id) => s.get(id).summary, ids.plan);
  expect(sum && sum.v === 1 && sum.planned === 400 && sum.received === 280 && sum.travelers === 2 && !('late' in sum) && !JSON.stringify(sum).includes('Putnik'), 'summary written at archive: ' + JSON.stringify(sum));
  // a payment still comes in after the trip is archived: the summary follows (local change)
  await S(page, (s, o) => { s.create('payment', { paxId: s.all('passenger')[1].id, groupId: o.g, kind: 'in', amount: 120, date: '2027-02-01' }); }, ids);
  await page.waitForFunction((id) => window.__toma.store.get(id)?.summary?.received === 400, ids.plan, { timeout: 5000 }).catch(() => { throw new Error('the summary did not follow a payment in the archived trip'); });
  // the travelers' data goes (what N9c will do later): the figures stay
  await S(page, (s, o) => { s.removeMany([...s.allTrips('passenger').filter((p) => s.tripOf(p.id) === o.plan), ...s.allTrips('group').filter((g) => s.tripOf(g.id) === o.plan), ...s.allTrips('payment').filter((x) => s.tripOf(x.id) === o.plan)].map((r) => r.id), { force: true }); }, ids);
  await page.evaluate(() => { location.hash = '#/analitika'; });
  await page.locator('.an-trip', { hasText: 'Beč' }).waitFor();
  const row = await page.locator('.an-trip', { hasText: 'Beč' }).innerText();
  expect(/stanje pri arhiviranju/.test(row) && /400/.test(row), 'the archived trip still counts from its summary: ' + row.replace(/\s+/g, ' '));
  // restore keeps the summary (only read while the rows are gone); erase a traveler as a planner would, then archive again: the figures stay
  await S(page, (s, id) => { s.setTrip(id); }, ids.plan);
  await page.locator('#tripBar [data-restore]').click();
  await page.waitForFunction((id) => !window.__toma.store.get(id)?.archived, ids.plan);
  expect(await S(page, (s, id) => s.get(id).summary?.received === 400, ids.plan), 'restore does not throw the figures away');
  await S(page, (s, id) => { s.create('group', { name: 'Prazna' }); }, ids.plan);
  await page.evaluate(() => { location.hash = '#/putovanja'; });
  await page.locator(`.trip-card[data-trip="${ids.plan}"] [data-act=more]`).click();
  await page.getByText('Arhiviraj', { exact: true }).first().click();
  await page.waitForFunction((id) => window.__toma.store.trips().find((p) => p.id === id)?.archived === true, ids.plan);
  expect(await S(page, (s, id) => s.get(id).summary?.received === 400 && s.get(id).summary?.travelers === 2, ids.plan), 'archived again with nothing left to count: the earlier figures stay');
  await page.evaluate(() => { location.hash = '#/analitika'; });
  await page.locator('.an-trip', { hasText: 'Beč' }).waitFor();
  expect(/400/.test(await page.locator('.an-trip', { hasText: 'Beč' }).innerText()), 'still counted');
  expect(errs.length === 0, errs.join('|'));
  await ctx.close();
});

await t('analytics: the Excel file for the accountant — a sheet per currency, no names; and the page fits phone / tablet / desktop in light and dark', { ...DESK }, async () => {
  const { ctx, page, errs } = await fresh();
  await euroTrip(page);
  await page.evaluate(() => { location.hash = '#/putovanja'; location.hash = '#/analitika'; });
  await page.locator('[data-act=export]').waitFor();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-act=export]').click()]);
  expect(/\.xlsx$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  const bytes = readFileSync(await dl.path());
  expect(bytes[0] === 0x50 && bytes[1] === 0x4b, 'a zip');
  const rows = await page.evaluate(async () => { const A = await import('./src/analytics.js'); return JSON.stringify(A.exportRows(A.allFigures().map((x) => x.f))); });
  expect(!rows.includes('Tajni') && !rows.includes('Putnik') && /Beč/.test(rows), 'the sheets hold trip names and numbers, no traveler name: ' + rows.slice(0, 160));
  await ctx.close();
  for (const [name, o] of [['phone', { ...PHONE }], ['tablet', { viewport: { width: 1024, height: 768 } }], ['desktop', { ...DESK }]]) for (const scheme of ['light', 'dark']) {
    const c = await fresh(o, scheme);
    await euroTrip(c.page);
    await c.page.evaluate(() => { location.hash = '#/putovanja'; location.hash = '#/analitika'; });
    await c.page.waitForFunction(() => document.querySelectorAll('.an-cur').length === 2);
    const m = await c.page.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth + 1, small: [...document.querySelectorAll('.an .btn, .an .seg button')].filter((b) => b.getBoundingClientRect().height < 43).map((b) => b.className + ':' + b.textContent.trim().slice(0, 12) + ':' + Math.round(b.getBoundingClientRect().height)).join(',') }));
    if (process.env.SHOT) await c.page.screenshot({ path: `${process.env.SHOT}/an-${name}-${scheme}.png` });
    expect(!m.over, `${name} ${scheme}: horizontal overflow`);
    if (name === 'phone') expect(m.small === '', `${name} ${scheme}: small touch targets ${m.small}`);
    expect(c.errs.length === 0, c.errs.join('|'));
    await c.ctx.close();
  }
});

await t('QA fixes (N10): erasing a traveler in an archived trip is refused and says so; plural forms on the page', { ...DESK }, async () => {
  const { ctx, page, errs } = await fresh();
  const ids = await euroTrip(page);
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.waitForFunction(() => window.__toma);
  await S(page, (s, id) => { s.setTrip(id); }, ids.plan);
  const pax = await S(page, (s) => ({ id: s.all('passenger')[0].id, name: s.all('passenger')[0].firstName }));
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.currentTripId(), { archived: true, archivedAt: 1 }); });
  await page.locator('[data-privacy] [data-erase-q]').fill(pax.name);
  await page.locator(`[data-privacy] [data-erase="${pax.id}"]`).first().click();
  await page.locator('.toast', { hasText: 'u arhivi' }).first().waitFor({ timeout: 15000 }); // 4 s was too tight for three parallel browsers (the case differed between sequential and parallel in J's v0.69.0 trial)
  expect(await S(page, (s, id) => !!s.get(id), pax.id), 'the traveler is still there — nothing was erased, nothing was claimed');
  // plurals: 1 traveler / 1 cancellation
  await S(page, (s) => { s.update(s.currentTripId(), { archived: false, archivedAt: 0 }); const g = s.all('group')[0]; s.update(s.all('passenger')[1].id, { cancelled: '2027-01-01', kept: 0 }); });
  await page.goto(srv.base + '#/analitika'); await page.locator('.an-trip', { hasText: 'Beč' }).waitFor();
  const row = await page.locator('.an-trip', { hasText: 'Beč' }).innerText();
  expect(/1 putnik\b/.test(row) && /1 otkazivanje/.test(row) && !/1 putnika/.test(row), 'plural forms: ' + row.replace(/\s+/g, ' '));
  expect(errs.length === 0, errs.join('|'));
  await ctx.close();
});
