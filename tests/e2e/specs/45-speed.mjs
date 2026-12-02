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

await t('Speed: the phone sheet on Rute slides (transform) and shows the same heights as before — peek 162 px + bar, half 52 %, full 86 %; a drag follows the finger and snaps; its list still scrolls to the last row', { ...PHONE }, async (page) => {
  await boot(page, '#/rute'); await page.waitForSelector('.psheet'); await page.waitForTimeout(1200);
  const info = () => page.evaluate(() => { const s = document.querySelector('.psheet'), p = s.offsetParent, sr = s.getBoundingClientRect(), pr = p.getBoundingClientRect(); const clear = (() => { const d = document.createElement('div'); d.style.cssText = 'position:absolute;visibility:hidden;height:var(--tab-clear)'; document.body.append(d); const c = d.getBoundingClientRect().height; d.remove(); return c; })(); return { vis: Math.round(pr.bottom - sr.top), C: p.clientHeight, clear: Math.round(clear), height: Math.round(sr.height), tr: getComputedStyle(s).transitionProperty, snap: s.dataset.snap }; });
  const set = async (s) => { await page.evaluate((x) => { document.querySelector('.psheet').dataset.snap = x; }, s); await page.waitForTimeout(500); return info(); };
  const a = await set('peek'), b = await set('half'), c = await set('full');
  expect(Math.abs(a.vis - (162 + a.clear)) <= 1, `peek shows 162 + the bar: ${a.vis} vs ${162 + a.clear}`);
  expect(Math.abs(b.vis - Math.round(b.C * 0.52)) <= 1, `half shows 52 %: ${b.vis} vs ${Math.round(b.C * 0.52)}`);
  expect(Math.abs(c.vis - Math.round(c.C * 0.86)) <= 1 || Math.abs(c.vis - (c.C - 176)) <= 1, `full shows 86 % (or all but the day strip): ${c.vis}`);
  expect(/transform/.test(a.tr) && !/height/.test(a.tr), 'the sheet animates transform, not height: ' + a.tr);
  await set('peek');
  const head = page.locator('.psheet-h'); const box = await head.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + 10); await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 140, { steps: 6 });
  const mid = await info();
  expect(mid.vis > a.vis + 100, `the sheet follows the finger while dragging: ${mid.vis} (was ${a.vis})`);
  await page.mouse.up(); await page.waitForTimeout(500);
  const after = await info();
  expect(['half', 'full'].includes(after.snap) && after.vis > a.vis + 100, 'letting go snaps to a size: ' + after.snap);
  await set('half'); await page.locator('.psheet [data-tab=stops]').tap().catch(() => {}); await page.waitForTimeout(300);
  const reach = await page.evaluate(() => { const b = document.querySelector('.psheet-b'); b.scrollTop = b.scrollHeight; const last = [...b.querySelectorAll('.vcard, .stop, .prow')].at(-1); if (!last) return true; const r = last.getBoundingClientRect(), pr = document.querySelector('.psheet').offsetParent.getBoundingClientRect(); return r.bottom <= pr.bottom + 1; });
  expect(reach, 'scrolled to the end, the last row is inside the visible part of the sheet');
});

await t('Speed: sample photos load as thumbnails / WebP (srcset) and every size exists; the original stays as src', { ...PHONE }, async (page) => {
  const bad = []; page.on('response', (r) => { if (/img\/places\//.test(r.url()) && r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  await boot(page, '#/grupe'); await page.waitForTimeout(800);
  const r = await page.evaluate(() => { const i = document.querySelector('img[srcset]'); return i ? { src: i.getAttribute('src'), srcset: i.getAttribute('srcset'), cur: i.currentSrc } : null; });
  expect(r && /^img\/places\/[\w-]+\.jpg$/.test(r.src) && /-240\.jpg 240w/.test(r.srcset) && /-600\.webp 600w/.test(r.srcset) && /-1200\.webp 1200w/.test(r.srcset), 'a group photo has the srcset: ' + JSON.stringify(r));
  expect(/\/img\/places\/t\/.+-240\.jpg$/.test(r.cur), 'a small card picks the 240 px thumbnail: ' + r.cur);
  const urls = await page.evaluate((s) => s.split(',').map((x) => x.trim().split(' ')[0]), r.srcset);
  const ok = []; for (const u of urls) ok.push((await page.request.get(srv.base + u)).status());
  expect(ok.every((x) => x === 200) && !bad.length, 'every size answers 200: ' + ok.join(',') + ' ' + bad.join(';'));
});
