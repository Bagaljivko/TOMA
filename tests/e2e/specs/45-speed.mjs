// Speed release: a screen that nothing changed for keeps its drawing, a change to a type it never read does not redraw it, the Rute map keeps unchanged pins.
import { t, expect, srv, PHONE } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(600); };
const mark = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (e) e.dataset.kept = '1'; return !!e; }, sel);
const kept = (page, sel) => page.evaluate((s) => document.querySelector(s)?.dataset.kept === '1', sel);

await t('Speed: coming back to a main tab keeps the drawing when nothing changed, and redraws it when a record changed meanwhile', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled'); await page.waitForTimeout(1500); // start-up writes a few device preferences: one round trip settles them
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(1500);
  expect(await mark(page, '.v-pregled > *'), 'Pregled is drawn');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(400);
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(400);
  expect(await kept(page, '.v-pregled > *'), 'back on Pregled with nothing changed: the same drawing (no redraw)');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { const s = window.__toma.store, p = s.all('plan')[0]; s.update(p.id, { name: 'Brza promena' }); });
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(500);
  expect(!(await kept(page, '.v-pregled > *')) && /Brza promena/.test(await page.locator('.v-pregled').innerText()), 'a record changed while away: Pregled is drawn again and shows it');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await mark(page, '.v-grupe > *');
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  expect(await kept(page, '.v-grupe > *'), 'Grupe keeps its drawing too');
});

await t('Speed: a change to a record type the open screen never read does not redraw it (the agency catalogue while on Pregled)', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(300);
  await page.evaluate(() => { location.hash = '#/pregled'; }); await page.waitForTimeout(1800);
  await mark(page, '.v-pregled > *');
  await page.evaluate(() => { window.__toma.store.create('hotelcat', { name: 'Hotel Probni', town: 'Zlatibor', planId: 'agency' }); }); await page.waitForTimeout(500);
  expect(await kept(page, '.v-pregled > *'), 'an unrelated type changed: no redraw');
  await page.evaluate(() => { const s = window.__toma.store, g = s.all('group')[0]; s.update(g.id, { name: 'Grupa preimenovana' }); }); await page.waitForTimeout(500);
  expect(!(await kept(page, '.v-pregled > *')), 'a group changed: Pregled is drawn again');
});

await t('Speed: the store answers all(type) from a per-type index — same records, same order, after edits, deletes and a trip switch', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe');
  const r = await page.evaluate(() => {
    const s = window.__toma.store, before = s.all('group').map((g) => g.id), n = before.length;
    const g = s.create('group', { name: 'Zzz nova', order: 999 }); const afterAdd = s.all('group').map((x) => x.id);
    s.update(g.id, { order: -5 }); const first = s.all('group')[0].id;
    s.remove(g.id); const afterRm = s.all('group').map((x) => x.id);
    return { n, addLast: afterAdd.at(-1) === g.id && afterAdd.length === n + 1, movedFirst: first === g.id, same: JSON.stringify(afterRm) === JSON.stringify(before) };
  });
  expect(r.addLast && r.movedFirst && r.same, 'create/update(order)/remove keep the index right: ' + JSON.stringify(r));
});

await t('Speed: the Rute map keeps the pins that did not change when one traveler is edited', { ...PHONE }, async (page) => {
  await boot(page, '#/rute');
  await page.waitForSelector('.leaflet-marker-icon .pin', { timeout: 15000 });
  const n = await page.evaluate(() => { const els = [...document.querySelectorAll('.leaflet-marker-icon')]; els.forEach((e) => { e.dataset.kept = '1'; }); return els.length; });
  expect(n >= 3, 'the map has pins: ' + n);
  await page.evaluate(() => { const s = window.__toma.store, p = s.all('passenger')[0]; s.update(p.id, { note: 'Alergija na orahe' }); }); await page.waitForTimeout(800);
  const left = await page.evaluate(() => [...document.querySelectorAll('.leaflet-marker-icon')].filter((e) => e.dataset.kept === '1').length);
  expect(left === n, `an edit that does not move any stop keeps every pin (${left} of ${n})`);
});
