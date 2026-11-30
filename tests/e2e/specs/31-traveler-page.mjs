// The travelers' / parents' page: calendar opens the calendar app, an older link never replaces a newer page, boarding place, packing ticks by text,
// "in your calendar" state, no medicines in the checklist. Packages are crafted in the page with the real encoder.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const PK = ['đačka knjižica ili lična karta', 'zdravstvena knjižica', 'užina i voda za put'];
const base = (o = {}) => ({ v: 1, k: 'trv', id: 'grp_1.pln_main', at: 2000, exp: '2099-12-31', trip: 'Zlatibor', date: '2099-12-11', rd: '2099-12-13', rt: '21:30', rp: 'ispred škole', ag: 'Agencija Primer sa veoma dugačkim imenom putničke agencije d.o.o.', ap: '+381215551234', lic: '', grp: 'VII-2', gk: 'school', early: 15, tbd: 0,
  s: [['OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 102', 45.25, 19.83, 330], ['Železnička stanica', 'Novi Sad', '', 45.26, 19.84, 347]], h: null, pk: PK, nt: '', gd: null, ph: '', ...o });
const open = async (page, pkg) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma);
  const payload = await page.evaluate(async (p) => (await import('./src/share.js')).encodePkg(p), pkg);
  await page.goto(srv.base + 'v.html#d=' + payload); await page.waitForFunction(() => document.querySelector('#vw .vw-dates, #vw .vw-stop, #vw .vw-empty'));
  await page.evaluate(() => { window.__navLog = []; window.__tomaNavSpy = (u) => { window.__navLog.push(u); }; });
  return payload;
};
const pick = async (page, label) => { await page.evaluate(() => { window.__navLog ||= []; window.__tomaNavSpy = (u) => { window.__navLog.push(u); }; }); await page.locator('[data-act=cal]').click(); await page.locator('.menu-row', { hasText: label }).click(); return decodeURIComponent((await page.evaluate(() => window.__navLog.at(-1))) || ''); };

await t('travelers\' page: the packing list has no medicines, says where to tell the agency instead, and the calendar link is described honestly', { ...PHONE }, async (page) => {
  await open(page, base({ pk: ['lična karta', 'punjač'] }));
  const txt = await page.locator('#vw').innerText();
  expect(!/lek/i.test(await page.locator('[data-pack]').innerText()), 'no medicine in the checklist');
  expect(txt.includes('Lekove, alergije i posebnu ishranu javite agenciji pre puta, ne u Viber grupu.'), 'where to tell the agency');
  expect(txt.includes('Google ili Microsoft kalendar prima samo naziv, vreme i mesto polaska.'), 'what the calendar receives');
  expect(!txt.includes('list važi do') && txt.includes('stranica važi do'), 'the footer speaks of the page, not a driver sheet');
  const w = await page.evaluate(() => { const b = document.querySelector('.vw-who b'); return b ? { clamp: getComputedStyle(b).webkitLineClamp, over: document.documentElement.scrollWidth > innerWidth } : { over: document.documentElement.scrollWidth > innerWidth }; });
  expect(!w.over && (w.clamp === '2' || w.clamp === undefined), 'the agency name may use two lines and nothing overflows: ' + JSON.stringify(w));
});

await t('travelers\' page: several places → asked once where the person boards (remembered); the departure card and the calendar use that place and start at the meeting time; "U kalendaru" shows after, "pomeren" when a newer page changes the time', { ...PHONE }, async (page) => {
  await open(page, base());
  expect(await page.locator('[data-act=cal]').count() === 0 && !/05:30|05:47/.test(await page.locator('.vw-dates').innerText()), 'before the person says where they board there is no calendar button and no departure time (stop 1 would be wrong for most)');
  expect(await page.locator('[data-where]').count() === 1 && /Gde ulazite\?/.test(await page.locator('[data-where]').innerText()), 'asked where to board');
  await page.locator('[data-mine="1"]').click();
  expect(await page.locator('[data-where]').count() === 0 && /05:47/.test(await page.locator('.vw-dates').innerText()), 'the departure card shows the chosen place: ' + (await page.locator('.vw-dates').innerText()).replace(/\n/g, ' | '));
  await page.reload(); await page.locator('.vw-dates').waitFor();
  expect(await page.locator('[data-where]').count() === 0, 'remembered on this phone');
  let dl = false; page.on('download', () => { dl = true; });
  const g = await pick(page, 'Google kalendar');
  expect(/dates=20991211T053200\/20991211T061700/.test(g) && g.includes('Železnička stanica') && !dl, 'Google opens at the meeting time (05:47 − 15 min) at that stop, no download: ' + g.slice(0, 220));
  await page.evaluate(() => { window.__navLog = []; window.__tomaNavSpy = (u) => { window.__navLog.push(u); }; });
  expect(/U kalendaru: .*05:32/.test(await page.locator('.vw-calrow').innerText()), 'the page remembers it was added: ' + await page.locator('.vw-calrow').innerText());
  await page.locator('[data-act=calBack]').click(); await page.waitForFunction(() => window.__navLog.length === 1);
  expect(/Povratak/.test(decodeURIComponent((await page.evaluate(() => window.__navLog[0])))) && /dates=20991213T213000/.test(await page.evaluate(() => window.__navLog[0])), 'the return as a second, optional entry');
  // a newer page with a later time
  const later = base({ at: 3000, s: [['OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 102', 45.25, 19.83, 330], ['Železnička stanica', 'Novi Sad', '', 45.26, 19.84, 365]] });
  const payload = await page.evaluate(async (p) => (await import('./src/share.js')).encodePkg(p), later);
  await page.goto(srv.base + 'v.html#d=' + payload); await page.locator('.vw-dates').waitFor(); await page.reload(); await page.locator('.vw-dates').waitFor();
  const moved = await page.locator('#vw').innerText();
  expect(/Polazak je pomeren 05:32 → 05:50/.test(moved) && !/U kalendaru/.test(moved) && /Dodaj ponovo/.test(moved), 'a moved departure says so: ' + moved.replace(/\n/g, ' | ').slice(0, 400));
});

await t('travelers\' page: an OLDER link never replaces the newer page kept on the phone — it is shown with a notice and a way to the latest', { ...PHONE }, async (page) => {
  const newer = base({ at: 5000, s: [['OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 102', 45.25, 19.83, 360]] }), older = base({ at: 1000, s: [['OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 102', 45.25, 19.83, 300]] });
  await open(page, newer);
  expect(/06:00/.test(await page.locator('.vw-dates').innerText()), 'the newer page');
  await open(page, older);
  const stale = await page.locator('.vw-stale').innerText();
  expect(/stara verzija/.test(stale) && /06:00/.test(stale), 'the notice names the departure that counts: ' + stale);
  await page.goto(srv.base + 'v.html'); await page.locator('.vw-dates').waitFor();
  expect(/06:00/.test(await page.locator('.vw-dates').innerText()) && await page.locator('.vw-stale').count() === 0, 'without a link the NEWER page is what opens (the old link did not overwrite it)');
  await open(page, older); await page.locator('.vw-stale button').click();
  expect(/06:00/.test(await page.locator('.vw-dates').innerText()) && await page.locator('.vw-stale').count() === 0, '"Otvori najnoviju" shows the latest');
});

await t('travelers\' page: packing ticks are kept by the item\'s text — a changed list keeps the right ticks', { ...PHONE }, async (page) => {
  await open(page, base({ s: [base().s[0]] }));
  await page.locator('[data-pk="1"]').click();
  expect(await page.locator('[data-pk="1"]').getAttribute('aria-checked') === 'true', 'second item ticked');
  await open(page, base({ at: 3000, s: [base().s[0]], pk: ['nova stavka na vrhu', ...PK] }));
  const st = await page.evaluate(() => [...document.querySelectorAll('[data-pk]')].map((b) => [b.innerText.trim(), b.getAttribute('aria-checked')]));
  expect(JSON.stringify(st) === JSON.stringify([['nova stavka na vrhu', 'false'], [PK[0], 'false'], [PK[1], 'true'], [PK[2], 'false']]), 'the tick stayed with "zdravstvena knjižica": ' + JSON.stringify(st));
});

await t('travelers\' page layout: phone dark and desktop — the boarding question, the calendar row and the notice fit, nothing overflows', { ...DESK, colorScheme: 'dark' }, async (page) => {
  await open(page, base());
  const o1 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  await page.locator('[data-mine="0"]').click(); await pick(page, 'Google kalendar');
  const o2 = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), row = await page.locator('.vw-calrow').boundingBox();
  expect(!o1 && !o2 && row && row.height >= 40, 'no overflow; the calendar row is a comfortable target: ' + JSON.stringify([o1, o2, row?.height]));
});

const UA = { android: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36', ios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', viber: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36 Viber/22.0.0' };
const rows = (page) => page.locator('.menu-row').allInnerTexts().then((a) => a.map((x) => x.trim()));
await t('calendar by device: Android → Google kalendar first, then the .ics; the choice is remembered and "Ponovo" asks again', { ...PHONE, userAgent: UA.android }, async (page) => {
  await open(page, base({ s: [base().s[0]] }));
  await page.locator('[data-act=cal]').click();
  expect(JSON.stringify(await rows(page)) === JSON.stringify(['Google kalendar', 'Drugi kalendar (.ics)']), 'Android menu: ' + JSON.stringify(await rows(page)));
  await page.locator('.menu-row', { hasText: 'Google kalendar' }).click();
  expect(/^https:\/\/calendar\.google\.com\//.test(await page.evaluate(() => window.__navLog.at(-1))), 'the Google link opens in the same tab (the phone hands it to its calendar app)');
  await page.locator('[data-act=calBack]').click(); // the return entry uses the remembered calendar: no question
  expect(await page.evaluate(() => window.__navLog.length) === 2 && await page.locator('.menu-row').count() === 0 && /Povratak/.test(decodeURIComponent(await page.evaluate(() => window.__navLog.at(-1)))), 'remembered: the next entry opens at once');
  await page.locator('[data-act=calAgain]').click(); // "Ponovo" forgets the choice and asks again
  expect(await page.locator('.menu-row').count() === 2, 'Ponovo asks again');
});
await t('calendar by device: iPhone → Apple kalendar first (the .ics as text/calendar, no file saved), Google second', { ...PHONE, userAgent: UA.ios, hasTouch: true }, async (page) => {
  await open(page, base({ s: [base().s[0]] }));
  await page.locator('[data-act=cal]').click();
  expect(JSON.stringify(await rows(page)) === JSON.stringify(['Apple kalendar', 'Google kalendar']), 'iPhone menu: ' + JSON.stringify(await rows(page)));
  await page.locator('.menu-row', { hasText: 'Apple kalendar' }).click();
  const u = await page.evaluate(() => window.__navLog.at(-1));
  expect(/^data:text\/calendar/.test(u) && /BEGIN%3AVCALENDAR/.test(u), 'the calendar is opened as text/calendar by navigation: ' + u.slice(0, 60));
});
await t('calendar by device: desktop → Google, Outlook and a quiet .ics file; in an in-app browser (Viber) → "Otvorite u pregledaču" + Kopiraj link', { ...DESK }, async (page) => {
  await open(page, base({ s: [base().s[0]] }));
  await page.locator('[data-act=cal]').click();
  expect(JSON.stringify(await rows(page)) === JSON.stringify(['Google kalendar', 'Outlook kalendar', 'Preuzmi .ics fajl (Apple i ostali)']), 'desktop menu: ' + JSON.stringify(await rows(page)));
});
await t('calendar in an in-app browser: nothing is opened; the page explains and offers the link to copy', { ...PHONE, userAgent: UA.viber }, async (page) => {
  await open(page, base({ s: [base().s[0]] }));
  await page.locator('[data-act=cal]').click(); const sh = page.locator('.sheet');
  await sh.waitFor();
  expect(/Otvorite u pregledaču/.test(await sh.innerText()) && /Chrome/.test(await sh.innerText()) && await sh.getByRole('button', { name: 'Kopiraj link' }).count() === 1 && await page.evaluate(() => window.__navLog.length) === 0, 'in-app: the help sheet, no navigation: ' + (await sh.innerText()).replace(/\n/g, ' | '));
});

await t('travelers\' page: the boarding place is remembered by the PLACE — a newer list with other stops keeps the right one or asks again; an older link has no calendar button', { ...PHONE }, async (page) => {
  const A = ['OŠ „Vuk Karadžić“', 'Novi Sad', 'Bulevar 102', 45.25, 19.83, 330], B = ['Železnička stanica', 'Novi Sad', '', 45.26, 19.84, 347], X = ['Spens', 'Novi Sad', '', 45.25, 19.85, 320];
  await open(page, base({ s: [A, B] })); await page.locator('[data-mine="1"]').click();
  await open(page, base({ at: 3000, s: [X, A, B] }));
  expect(await page.locator('[data-where]').count() === 0 && /05:47/.test(await page.locator('.vw-dates').innerText()), 'a stop inserted before it did not move the person to another place: ' + (await page.locator('.vw-dates').innerText()).replace(/\n/g, ' | '));
  await open(page, base({ at: 4000, s: [X, A] }));
  expect(await page.locator('[data-where]').count() === 1, 'the place is gone from the list → asked again');
  await open(page, base({ at: 1000, s: [A, B] })); // an OLDER link
  expect(await page.locator('.vw-stale').count() === 1 && await page.locator('[data-act=cal]').count() === 0, 'an old page offers no calendar button (it would add the old time)');
});
await t('driver sheet: an older link never replaces the newer sheet either, and offers no calendar button while it is the old one', { ...PHONE }, async (page) => {
  const drv = (at, min) => ({ v: 1, k: 'drv', id: 'veh_1.pln_main', at, exp: '2099-12-31', trip: 'Zlatibor', date: '2099-12-11', ag: 'Agencija', ap: '+381215551234', veh: ['V1', '', ''], drv: '', g: [], s: [['p', 'OŠ Vuk', 'Novi Sad', '', 45.25, 19.83, min, ['Petar Petrović'], 0]] });
  await open(page, drv(5000, 360)); expect(/06:00/.test(await page.locator('#vw').innerText()) && await page.locator('[data-act=cal]').count() === 1, 'the newer sheet, with its calendar button');
  await open(page, drv(1000, 300));
  expect(await page.locator('.vw-stale').count() === 1 && /06:00/.test(await page.locator('.vw-stale').innerText()) && await page.locator('[data-act=cal]').count() === 0, 'old link: notice naming the departure that counts, no calendar button');
  await page.goto(srv.base + 'v.html'); await page.locator('.vw-stop').first().waitFor();
  expect(/06:00/.test(await page.locator('.vw-stop').first().innerText()), 'the newer sheet is what opens');
});
await t('calendar: a choice that only downloads a file (.ics) is never remembered — the next tap asks again', { ...PHONE, userAgent: UA.android }, async (page) => {
  await open(page, base({ s: [base().s[0]] }));
  await page.locator('[data-act=cal]').click(); await page.locator('.menu-row', { hasText: 'Drugi kalendar' }).click();
  expect(await page.evaluate(() => localStorage.getItem('toma-cal-app')) === null, 'not remembered');
  await page.locator('[data-act=calAgain]').click(); expect(await page.locator('.menu-row').count() === 2, 'asks again');
});
