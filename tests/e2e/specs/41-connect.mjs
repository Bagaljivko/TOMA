// Povezivanja — danas i sutra (user: "ok go with it, looks good" + designer / integrations corrections)
import { sheetsSettled } from '../lib.mjs';
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';
const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500); };

await t('Povezivanja (desktop ≥1440): the map — "Radi danas" on the left, on hold + ideas on the right, arrowheads only at the node end, a hit path per line, focus order today → on hold → ideas', { ...DESK }, async (page) => {
  await boot(page, '#/podesavanja/povezivanja');
  const m = await page.evaluate(() => {
    const map = document.querySelector('.cn-mapslot'), vis = !!map && getComputedStyle(map).display !== 'none', nodes = [...document.querySelectorAll('.cn-mapslot .cn-map .cn-n')], hub = document.querySelector('.cn-mapslot .cn-hub').getBoundingClientRect();
    const side = (c) => nodes.filter((n) => n.classList.contains(c)).map((n) => n.getBoundingClientRect().left < hub.left ? 'L' : 'R');
    return { vis, lists: getComputedStyle(document.querySelector('.cn-lists')).display, on: side('on'), wait: side('wait'), idea: side('idea'), order: nodes.map((n) => n.className.match(/\b(on|wait|idea)\b/)[1]), marks: document.querySelectorAll('.cn-mapslot .cn-map path.w[marker-end]').length, wires: document.querySelectorAll('.cn-mapslot .cn-map path.w').length, hits: document.querySelectorAll('.cn-mapslot .cn-map path.hit').length, starts: document.querySelectorAll('.cn-mapslot .cn-map path.w[marker-start]').length, aria: nodes[0].getAttribute('aria-label') };
  });
  expect(m.vis && m.lists === 'none', 'the map shows, the lists hide: ' + JSON.stringify([m.vis, m.lists]));
  expect(m.on.every((x) => x === 'L') && m.wait.concat(m.idea).every((x) => x === 'R'), 'today on the left, the rest on the right');
  expect(m.order.join(',') === [...m.order].sort((a, b) => ['on', 'wait', 'idea'].indexOf(a) - ['on', 'wait', 'idea'].indexOf(b)).join(','), 'DOM / focus order: today, on hold, ideas');
  expect(m.starts === 0 && m.marks > 0 && m.marks < m.wires && m.hits === m.wires, 'arrowheads only at the node end (none for "into TOMA"), one hit path per line: ' + JSON.stringify([m.marks, m.wires, m.hits]));
  expect(/Google Drive, Radi danas, oba smera/.test(m.aria), 'the accessible name has status and direction: ' + m.aria);
});
await t('Povezivanja: a node or a line opens "Šta radi / Šta treba / Kuda idu podaci"; "Šta treba" is read-only; ideas say they do not work yet; the footer is exact', { ...DESK }, async (page) => {
  await boot(page, '#/podesavanja/povezivanja');
  await page.locator('.cn-mapslot .cn-map .cn-n[data-cn=gem]').click();
  const sh = page.locator('.cn-sh'); await sh.waitFor(); const txt = await sh.innerText();
  expect(/Šta je to/i.test(txt) && /Šta treba/i.test(txt) && /Kuda idu podaci/i.test(txt) && /fotografija, PDF ili nalepljen spisak/.test(txt) && /Google dobija samo ono što pošalješ/.test(txt), 'Gemini: ' + txt.replace(/\n/g, ' | ').slice(0, 260));
  expect((await sh.locator('.cn-need').evaluateAll((l) => l.map((e) => getComputedStyle(e).pointerEvents))).every((x) => x === 'none') && await sh.locator('.cn-need button, .cn-need a').count() === 0, '"Šta treba" is not tappable');
  await page.keyboard.press('Escape'); await page.locator('.cn-sh').waitFor({ state: 'detached' });
  await page.locator('.cn-mapslot .cn-map path.hit[data-cn=bank]').dispatchEvent('click'); /* synthetic-ok: the invisible 16 px wire hit-area is a stroke, so a mouse click at its box centre misses it */ await page.locator('.cn-sh').waitFor();
  expect(/Još ne radi/.test(await page.locator('.cn-sh').innerText()) && /Ideja/.test(await page.locator('.cn-sh').innerText()), 'a line opens the sheet; an idea says it does not work yet');
  await page.keyboard.press('Escape');
  expect(/^TOMA nema svoju bazu — podaci idu sa tvog uređaja direktno Google-u, MET Norway-u, OpenStreetMap-u, Wikimedia Commons-u i, ako izabereš Outlook, Microsoftu\..*GitHub Pages.*SMS nije šifrovan/s.test(await page.locator('.cn-foot').last().innerText()), 'the footer is exact');
});
await t('Povezivanja (phone 390, light + dark): the grouped list, "Radi danas" first, the legend folded into one note below, no horizontal overflow', { ...PHONE }, async (page) => {
  await boot(page, '#/podesavanja/povezivanja');
  const m = await page.evaluate(() => ({ map: getComputedStyle(document.querySelector('.cn-mapslot')).display, firstTag: document.querySelector('.cn-grp .tag').textContent, groups: [...document.querySelectorAll('.cn-grp .tag')].map((x) => x.textContent), rows: document.querySelectorAll('.cn-r').length, leg: document.querySelector('.cn-leg') ? 'bar' : 'none', note: document.querySelectorAll('.cn-legend-line').length, over: document.documentElement.scrollWidth - innerWidth, top: document.querySelector('.cn-r').getBoundingClientRect().top, vh: innerHeight }));
  expect(m.map === 'none' && m.groups.join('|') === 'Radi danas|Na čekanju|Ideje' && m.rows === 29 && m.leg === 'none' && m.note === 1 && m.over <= 0 && m.top < m.vh * 0.6, 'phone: ' + JSON.stringify(m));
  await page.locator('.cn-r[data-cn=etur]').click(); await page.locator('.cn-sh').waitFor();
  expect(/Rooming lista za hotel/.test(await page.locator('.cn-sh').innerText()), 'a row opens its sheet');
});
await t('Povezivanja: reachable from Podešavanja (the new group with "Kako agencija radi u TOMI" and the tour; no longer in About) and from Ctrl+K; below 1160 px the lists come in two columns', { ...DESK }, async (page) => {
  await boot(page, '#/podesavanja/o-aplikaciji');
  expect(await page.locator('a[href="#/podesavanja/povezivanja"]').count() === 0, 'the row left About');
  await boot(page, '#/podesavanja');
  expect(await page.locator('a[href="#/podesavanja/povezivanja"]').count() === 1 && await page.locator('a[href="#/kako-radi"]').count() === 1 && await page.locator('[data-act=tour]').count() === 1, 'the Settings group: Kako agencija radi, the tour, Povezivanja');
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('Povezivanja'); await page.locator('.pal-it').first().waitFor();
  expect(/Povezivanja/.test(await page.locator('.pal-it').first().innerText()), 'Ctrl+K');
  await page.keyboard.press('Escape'); await sheetsSettled(page); // the closed palette steps back in history a moment later: an address change before that is undone (built copy, verify: stayed on #/podesavanja)
  await page.setViewportSize({ width: 1100, height: 800 }); await boot(page, '#/podesavanja/povezivanja');
  const c = await page.evaluate(() => ({ map: getComputedStyle(document.querySelector('.cn-mapslot')).display, cols: getComputedStyle(document.querySelector('.cn-lists')).gridTemplateColumns.split(' ').length }));
  expect(c.map === 'none' && c.cols === 2, 'narrower than the map: two columns: ' + JSON.stringify(c));
});
