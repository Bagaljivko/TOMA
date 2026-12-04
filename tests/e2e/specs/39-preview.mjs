// "Pogledaj kao roditelj" (user: "1 as shown"): the planner sees the REAL v.html page — a side panel with a phone frame + QR on a desktop,
// the full page with a thin "Primer · Nazad u TOMU" bar on a phone. A preview keeps nothing on the device; a changed departure shows
// "Polazak je pomeren a → b" in the page and a warning with "Pošalji izmenu" in the panel.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(400); };
const kept = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => /view-(pkg|last)/.test(k)).length);

await t('Pogledaj kao roditelj (desktop): a side panel with the real page in a phone frame, the sample link, a QR with its three lines; nothing is kept on the device', { ...DESK }, async (page) => {
  await boot(page, '#/grupe/grp_skola');
  await page.locator('[data-act=parents]').click(); await page.locator('.trv-sheet [data-qr] svg').waitFor();
  await page.locator('.trv-sheet [data-act=preview]').click();
  const pv = page.locator('.pv-panel'); await pv.waitFor();
  expect(/PRIMER · OVO VIDI RODITELJ/.test(await pv.locator('.pv-strip').innerText()), 'the strip says what this is: ' + await pv.locator('.pv-strip').innerText());
  const src = await pv.locator('iframe').getAttribute('src');
  expect(/v\.html#d=1\./.test(src) && /&pv=1/.test(src), 'the frame holds the real v.html with a preview flag: ' + src.slice(0, 80));
  const fr = page.frameLocator('.pv-panel iframe');
  await fr.locator('#vw h1').waitFor();
  expect((await fr.locator('#vw h1').innerText()).length > 2 && await fr.locator('.vw-backbar').count() === 0, 'the real page renders inside the frame, without its own back bar');
  expect(await pv.locator('[data-qr] svg').count() === 1 && await pv.locator('.pv-qr li').count() === 3 && /Skeniraj/.test(await pv.locator('.pv-qr').innerText()), 'a QR with its three lines');
  expect(await kept(page) === 0, 'the preview kept nothing on this device (no view-pkg / view-last)');
  const w = await page.evaluate(() => ({ main: document.querySelector('.view:not([hidden])')?.getBoundingClientRect().right, pv: document.querySelector('.pv-panel').getBoundingClientRect().left }));
  expect(w.main <= w.pv + 1, 'the panel sits beside the screen, not over it: ' + JSON.stringify(w));
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  expect(await page.locator('.pv-panel').count() === 0, 'Esc closes the panel');
});
await t('Pogledaj kao roditelj: a changed departure — the page says "Polazak je pomeren", the panel warns and offers "Pošalji izmenu" (Viber / WhatsApp)', { ...DESK }, async (page) => {
  await boot(page, '#/grupe/grp_skola');
  const was = await page.evaluate(async () => { const S = window.__toma.store, sh = await import('./src/share.js'); const g = S.get('grp_skola'), k = sh.travelerPackage(g.id)?.s?.[0]?.[5]; S.update(g.id, { parentsLinkMin: k + 30 }); return k + 30; });
  await page.locator('[data-act=parents]').click(); await page.locator('.trv-sheet [data-act=preview]').click();
  const pv = page.locator('.pv-panel'); await pv.waitFor();
  expect(await pv.locator('.pv-changed').count() === 1 && await pv.locator('[data-pv=viber]').count() === 1 && await pv.locator('[data-pv=whatsapp]').count() === 1, 'the warning with both send buttons');
  expect(/Promenili ste polazak/.test(await pv.locator('.pv-changed').innerText()) && /dok ne pošaljete izmenu/.test(await pv.locator('.pv-changed').innerText()), 'the warning says it: ' + await pv.locator('.pv-changed').innerText());
  const fr = page.frameLocator('.pv-panel iframe'); await fr.locator('.vw-moved').waitFor();
  expect(/Polazak je pomeren \d\d:\d\d → \d\d:\d\d/.test(await fr.locator('.vw-moved').innerText()), 'the page: ' + await fr.locator('.vw-moved').innerText());
});
await t('Pogledaj kao roditelj (phone): the real page full screen with a thin "Primer · Nazad u TOMU" bar; nothing is kept; the bar leads back', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe/grp_skola');
  expect(await page.locator('.pv-panel').count() === 0, 'no side panel on a phone');
  await page.locator('[data-act=parents]').click(); await page.locator('.trv-sheet [data-act=preview]').click();
  await page.waitForURL(/v\.html#d=/); await page.locator('.vw-backbar').waitFor();
  expect(/Primer · Nazad u TOMU/.test(await page.locator('.vw-backbar').innerText()), 'the bar: ' + await page.locator('.vw-backbar').innerText());
  expect(await page.locator('#vw h1').count() === 1 && await kept(page) === 0, 'the real page, nothing kept');
  const h = await page.locator('.vw-backbar').evaluate((x) => x.getBoundingClientRect().height); expect(h <= 40, 'a thin bar: ' + h);
});
await t('the page shows "Polazak je pomeren" when a newer link of the same trip brings another time (and not for the same time)', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe/grp_skola');
  const [a, b, c] = await page.evaluate(async () => {
    const sh = await import('./src/share.js'), g = window.__toma.store.get('grp_skola'), p = sh.travelerPackage(g.id), mk = (at, d) => sh.encodePkg({ ...p, at, s: p.s.map((x, i) => (i ? x : [...x.slice(0, 5), x[5] + d])) });
    return [await mk(1000, 0), await mk(2000, 30), await mk(3000, 30)];
  });
  await page.goto(srv.base + 'v.html#d=' + a); await page.locator('#vw h1').waitFor();
  expect(await page.locator('.vw-moved').count() === 0, 'the first link: no notice');
  await page.evaluate((h) => { location.hash = 'd=' + h; }, b); await page.locator('.vw-moved').waitFor();
  expect(/Polazak je pomeren \d\d:\d\d → \d\d:\d\d/.test(await page.locator('.vw-moved').innerText()), 'a newer link with another time: ' + await page.locator('.vw-moved').innerText());
  await page.evaluate((h) => { location.hash = 'd=' + h; }, c); await page.waitForTimeout(500);
  expect(await page.locator('.vw-moved').count() === 0 && await page.locator('#vw h1').count() === 1, 'the same time again: no notice');
});
await t('QA: the panel closes with its screen (route change) and with Esc pressed inside the frame; below 1440 wide a preview opens full screen, never squeezing the app', { ...DESK }, async (page) => {
  await boot(page, '#/grupe/grp_skola');
  await page.locator('[data-act=parents]').click(); await page.locator('.trv-sheet [data-act=preview]').click(); await page.locator('.pv-panel').waitFor();
  await page.frameLocator('.pv-panel iframe').locator('#vw h1').waitFor();
  await page.frameLocator('.pv-panel iframe').locator('#vw h1').click(); await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  expect(await page.locator('.pv-panel').count() === 0, 'Esc inside the frame closes the panel');
  await page.locator('[data-act=parents]').click(); await page.locator('.trv-sheet [data-act=preview]').click(); await page.locator('.pv-panel').waitFor();
  await page.evaluate(() => { location.hash = '#/rute'; }); await page.waitForTimeout(300);
  expect(await page.locator('.pv-panel').count() === 0, 'the panel leaves with its screen');
  await page.setViewportSize({ width: 1280, height: 800 }); await boot(page, '#/grupe/grp_skola');
  await page.locator('[data-act=parents]').click(); await page.locator('.trv-sheet [data-act=preview]').click();
  await page.waitForURL(/v\.html#d=/); expect(await page.locator('.pv-panel').count() === 0 && await page.locator('.vw-backbar').count() === 1, 'at 1280 the real page opens full screen with its back bar');
});
await t('QA: a sample link then a real link in one tab — the real sheet is kept as usual; "was" and the flags belong to their own link; the notice follows the stop that moved', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe/grp_skola');
  const [demo, real, was, moved] = await page.evaluate(async () => {
    const sh = await import('./src/share.js'), g = window.__toma.store.get('grp_skola'), p = sh.travelerPackage(g.id), two = { ...p, s: [...p.s, ['Druga stanica', 'Beograd', '', 44.8, 20.4, p.s.at(-1)[5] + 20]] };
    const shift = (pkg, name, d) => ({ ...pkg, at: pkg.at + 5000, s: pkg.s.map((x) => (x[0] === name ? [...x.slice(0, 5), x[5] + d] : x)) });
    return [await sh.encodePkg(sh.demoPkg(p)), await sh.encodePkg(p), await sh.encodePkg({ ...two, at: 1000 }), await sh.encodePkg(shift({ ...two, at: 1000 }, 'Druga stanica', 15))];
  });
  await page.goto(srv.base + 'v.html#d=' + demo + '&pv=1'); await page.locator('#vw h1').waitFor();
  await page.evaluate((h) => { location.hash = 'd=' + h; }, real); await page.waitForTimeout(500);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => /view-pkg-/.test(k)).length) === 1, 'the real link after a sample link is kept for offline');
  await page.evaluate(() => Object.keys(localStorage).filter((k) => /view-/.test(k)).forEach((k) => localStorage.removeItem(k)));
  await page.goto(srv.base + 'v.html#d=' + was); await page.locator('#vw h1').waitFor();
  await page.evaluate((h) => { location.hash = 'd=' + h; }, moved); await page.locator('.vw-moved').waitFor();
  expect(/Polazak je pomeren/.test(await page.locator('.vw-moved').innerText()), 'only the second stop moved — the notice still appears');
  await page.goto(srv.base + 'v.html#d=' + real + '&pv=1&was=1'); await page.locator('#vw h1').waitFor();
  await page.evaluate((h) => { location.hash = 'd=' + h; }, real); await page.waitForTimeout(400);
  expect(await page.locator('.vw-moved').count() === 0, 'a "was" from the previous link does not leak into the next one');
});
await t('Pogledaj kao vozač: the send sheet has the button; the panel shows the driver\'s real page (stops, route button) with the strip "OVO VIDI VOZAČ"', { ...DESK }, async (page) => {
  await boot(page, '#/rute');
  await page.locator('[data-send]').first().click(); await page.locator('.send-sheet [data-act=preview]').click();
  const pv = page.locator('.pv-panel'); await pv.waitFor();
  expect(/OVO VIDI VOZAČ/.test(await pv.locator('.pv-strip').innerText()), 'the strip: ' + await pv.locator('.pv-strip').innerText());
  const fr = page.frameLocator('.pv-panel iframe'); await fr.locator('.vw-stops').waitFor();
  expect(await fr.locator('.vw-stop').count() >= 2 && await fr.locator('[data-act=route]').count() === 1, 'the real driver page: stops and the route button');
  expect(await kept(page) === 0, 'nothing kept on this device');
});
