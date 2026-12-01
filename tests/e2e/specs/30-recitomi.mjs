// Reci Tomi tab (concept C3, user-approved 2026-11-30): a feed of calls, a pinned Danas chip, one orange glass pill; Podaci leaves the phone bar.
import { t, expect, srv, DESK, PHONE, hash } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(350); };
const seed = (page) => page.evaluate(async () => {
  const m = await import('./src/takes.js'), now = Date.now();
  const mk = (txt, at, extra) => { const x = m.addTake({ text: txt, now: at }); const l = JSON.parse(localStorage.getItem('toma-takes')); const i = l.findIndex((y) => y.id === x.id); l[i] = { ...l[i], ...extra, doneAt: at + 60000 }; localStorage.setItem('toma-takes', JSON.stringify(l)); };
  mk('Zvala je Ana iz škole potvrdila autobus za petak i spisak dece', now - 26 * 36e5, { state: 'ready', spoken: { name: 'Ana Marković' }, summary: '• Potvrđen autobus', letter: { subject: 'Autobus', body: 'Poštovana Ana.' }, card: { brief: 'Potvrđen autobus za petak u 06:30.' } });
  mk('Hotel traži avans do ponedeljka za rezervisane sobe i ostalo', now - 20 * 60000, { state: 'ready', spoken: { name: 'Milan Petrović' }, summary: '• Avans', letter: { subject: 'Avans', body: 'Dobar dan.' }, card: { brief: 'Hotel traži avans do ponedeljka.' } });
  dispatchEvent(new Event('toma-takes'));
});

await t('Reci Tomi (phone): the fifth tab with the RT mark; Podaci is not in the bar but one tap away from Settings; Pregled has no record block or manual buttons', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled');
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.nav-it[data-nav]')].filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.dataset.nav));
  expect(tabs.join() === 'pregled,grupe,rute,sobe,reci-tomi', 'phone tabs: ' + tabs.join());
  expect(await page.locator('.nav-it[data-nav=reci-tomi] svg path').first().getAttribute('d') === 'M3.5 18.5V6h4.3a3.4 3.4 0 0 1 0 6.8H3.5M7.2 12.8l3 5.7M13 6h8M17 6v12.5', 'the RT monogram');
  expect(await page.locator('[data-rec], [data-rec-block], [data-nt-act=call], [data-nt-act=meeting], [data-nt-act=callsum]').count() === 0, 'no record block and no manual buttons on Pregled');
  await boot(page, '#/podesavanja');
  await page.locator('.v-podesavanja a[href="#/podaci"]').tap(); await hash(page, /#\/podaci$/);
});

await t('Reci Tomi (phone): empty state, then a feed with day dividers, cards (name, time, gist, one E-mail action), the Danas chip and the orange glass pill bottom-right above the bar', { ...PHONE }, async (page) => {
  await boot(page, '#/reci-tomi');
  expect(await page.locator('.rt-empty').count() === 1, 'a calm empty state with no recording yet');
  await seed(page); await page.waitForTimeout(400);
  const m = await page.evaluate(() => { const q = (s) => document.querySelector('.v-reci-tomi ' + s), r = (e) => e.getBoundingClientRect(), fab = q('.rt-fab'), nav = document.querySelector('.nav'); return { days: [...document.querySelectorAll('.v-reci-tomi .rt-day')].map((x) => x.textContent), cards: document.querySelectorAll('.v-reci-tomi .rt-card').length, chip: q('.rt-chip').textContent.trim(), fab: { right: innerWidth - r(fab).right, bottom: r(nav).top - r(fab).bottom, h: r(fab).height, label: fab.getAttribute('aria-label'), bg: getComputedStyle(fab).backgroundImage.slice(0, 20) }, order: [...document.querySelectorAll('.v-reci-tomi .rt-card time')].map((x) => x.textContent) }; });
  expect(m.days.join() === 'Juče,Danas' || m.days.length === 2, 'day dividers: ' + m.days.join());
  expect(m.cards === 2 && /2 e-maila čekaju|2 e-mail/.test(m.chip), `two cards and the chip counts the waiting e-mails: ${JSON.stringify(m)}`);
  expect(m.fab.right >= 12 && m.fab.right <= 24 && m.fab.bottom >= 8 && m.fab.h >= 56 && m.fab.label === 'Reci Tomi' && /radial/.test(m.fab.bg), `the pill sits bottom-right above the bar: ${JSON.stringify(m.fab)}`);
  expect((await page.locator('.v-reci-tomi .rt-card .rt-act').first().evaluate((e) => e.getBoundingClientRect().height)) >= 43.5, 'the E-mail action is a 44 px target');
  await page.locator('.v-reci-tomi [data-rt=more]').tap();
  const rows = await page.locator('.menu-row').allInnerTexts(); expect(rows.length === 4 && /Svi razgovori/.test(rows[3]), 'the header menu holds the three manual entries and Svi razgovori: ' + rows.join(' | '));
});

await t('Reci Tomi (desktop): a normal sidebar item, Podaci below it, a quiet header button instead of the pill, the R key records; keys 1–6 follow the sidebar', { ...DESK }, async (page) => {
  await boot(page, '#/reci-tomi');
  const nav = await page.evaluate(() => [...document.querySelectorAll('.nav-it[data-nav]')].map((x) => x.dataset.nav));
  expect(nav.join() === 'pregled,grupe,rute,sobe,reci-tomi,podaci', 'sidebar order: ' + nav.join());
  expect(await page.locator('.v-reci-tomi .rt-fab').isVisible() === false && await page.locator('.v-reci-tomi .rt-quiet').isVisible(), 'no floating pill on desktop, a quiet button in the header');
  await page.keyboard.press('5'); await hash(page, /reci-tomi/);
  await page.keyboard.press('r'); await page.locator('.sheet').first().waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('6'); await hash(page, /#\/podaci$/);
});

// QA findings (each fails on the first version)
await t('Reci Tomi (QA, phone): the pill opens with its label even with many calls; days follow the planner\'s own calendar (after midnight is Danas); the palette finds the screen; the chip leaves out a zero', { ...PHONE, timezoneId: 'Europe/Belgrade' }, async (page) => {
  await boot(page, '#/pregled');
  await page.evaluate(async () => {
    const m = await import('./src/takes.js'); const d = new Date(); const at = (h, mi, back = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, h, mi).getTime();
    const mk = (txt, ts, extra) => { const x = m.addTake({ text: txt, now: ts }); const l = JSON.parse(localStorage.getItem('toma-takes')); const i = l.findIndex((y) => y.id === x.id); l[i] = { ...l[i], ...extra, doneAt: ts + 60000 }; localStorage.setItem('toma-takes', JSON.stringify(l)); };
    for (let i = 0; i < 12; i++) mk('Razgovor broj ' + i + ' dogovor oko autobusa i hotela', at(9, 10 + i, i < 6 ? 1 : 0), { state: 'ready', spoken: { name: 'Osoba ' + i }, letter: { subject: 's', body: 'b' }, card: { brief: 'Kratko ' + i } });
    mk('Poslednji razgovor posle ponoći dogovor oko vodiča', at(0, 30), { state: 'ready', spoken: { name: 'Noćna Osoba' }, letter: { subject: 's', body: 'b' }, sent: true, card: { brief: 'Posle ponoći' } });
    mk('Razgovor sinoć u pola ponoći dogovor oko avansa', at(23, 30, 1), { state: 'ready', spoken: { name: 'Večernja Osoba' }, letter: { subject: 's', body: 'b' }, sent: true, card: { brief: 'Sinoć' } });
  });
  await boot(page, '#/reci-tomi'); await page.waitForTimeout(500);
  const w = await page.locator('.v-reci-tomi .rt-fab').evaluate((e) => e.getBoundingClientRect().width);
  expect(w > 100, 'the pill shows its label when the screen opens: ' + Math.round(w));
  const days = await page.locator('.v-reci-tomi .rt-day').allInnerTexts();
  expect(days.length === 2 && /Juče/.test(days[0]) && /Danas/.test(days[1]), 'two day dividers by local date: ' + days.join(' | '));
  const chip = await page.locator('.v-reci-tomi .rt-chip').innerText();
  expect(!/^Danas: 0/.test(chip) && !/ 0 /.test(chip) && /e-mail/.test(chip), 'the chip leaves out the zero part: ' + chip);
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('reci');
  expect(await page.locator('.pal-it').count() >= 1, 'the palette finds Reci Tomi');
});
