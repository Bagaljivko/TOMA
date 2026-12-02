// 'Isprobaj TOMA' (user decision 2026-12-01): the sample agency has three more fictional trips (dates relative to today), a permanent small 'Primer' marker,
// 'Vrati primer' (palette + Napredno), and a calm banner after 24 h. Nothing is faked: the sample is real data of a fictional agency.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const FULL = (page) => page.addInitScript(() => localStorage.setItem('toma-sample-full', '1')); // the full sample (the other specs keep the classic one-trip sample)
const boot = async (page, h = '#/pregled') => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500); };

await t('Isprobaj TOMA: the sample holds four trips (the Zlatibor weekend + OŠ „Lipa“, Kopaonik, Sokobanja), dates relative to today, ~150 travelers, 40 payments, 6 contacts, 4 earlier calls — the problems are placed on purpose', { ...DESK }, async (page) => {
  await FULL(page); await boot(page);
  const m = await page.evaluate(() => {
    const s = window.__toma.store, d0 = new Date(), iso = (n) => { const d = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    const plans = s.allTrips('plan'), by = (n) => plans.find((p) => p.name.includes(n));
    return { names: plans.map((p) => p.name), lipa: by('Lipa')?.date === iso(5), jel: by('Kopaonik')?.date === iso(12), soko: by('Sokobanja')?.date === iso(20),
      pax: s.allTrips('passenger').length, pay: s.allTrips('payment').length, ctc: s.all('contact').length, notes: s.allTrips('note').filter((n) => /^Raniji razgovor/.test(n.text)).length,
      unseated: s.allTrips('passenger').filter((p) => p.groupId === 'grp_lipa' && !p.vehicleId).length, tasks: s.allTrips('task').length };
  });
  expect(m.names.length === 4 && m.lipa && m.jel && m.soko, 'four trips, departures in 5 / 12 / 20 days: ' + JSON.stringify(m));
  expect(m.pax >= 260 && m.pay === 40 && m.ctc >= 6 && m.notes === 4 && m.unseated === 2 && m.tasks >= 4, 'the sample is rich: ' + JSON.stringify(m));
  await boot(page, '#/putovanja'); await page.waitForTimeout(300);
  const txt = await page.locator('.v-putovanja').innerText();
  expect(/Lipa/.test(txt) && /Kopaonik/.test(txt) && /Sokobanja/.test(txt) && /Zlatibor/.test(txt), 'the Putovanja screen lists all four: ' + txt.replace(/\n/g, ' | ').slice(0, 200));
});
await t('Isprobaj TOMA: a permanent small "Primer" marker (phone dark, desktop light), never over the gear or the title, and none in real mode', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page);
  const m = await page.evaluate(() => { const p = document.querySelector('.primer-pill'), r = p?.getBoundingClientRect(), g = document.querySelector('.view:not([hidden]) .me-btn')?.getBoundingClientRect(); return p && { txt: p.textContent, top: Math.round(r.top), h: Math.round(r.height), cx: Math.round(r.left + r.width / 2), vw: innerWidth, pe: getComputedStyle(p).pointerEvents, overGear: g ? !(r.right < g.left || r.left > g.right || r.bottom < g.top || r.top > g.bottom) : false }; });
  expect(m && m.txt === 'Primer' && Math.abs(m.cx - m.vw / 2) <= 2 && m.pe === 'none' && !m.overGear && m.h <= 22, 'the marker: ' + JSON.stringify(m));
  await page.evaluate(() => { localStorage.setItem('toma-demo', 'false'); }); await page.reload(); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(400);
  expect(await page.locator('.primer-pill').count() === 0, 'real mode: no marker');
});
await t('Isprobaj TOMA: "Vrati primer" (Ctrl+K and Napredno) puts the sample back to the start after a confirmation; real data is never touched', { ...DESK }, async (page) => {
  await FULL(page); await boot(page);
  const n0 = await page.evaluate(() => window.__toma.store.all('group').length);
  await page.evaluate(() => { const s = window.__toma.store; s.removeMany(s.all('group').map((g) => g.id)); }); await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__toma.store.all('group').length) === 0, 'the groups are gone');
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('Vrati primer');
  await page.keyboard.press('Enter'); await page.locator('.sheet').getByRole('button', { name: 'Vrati primer' }).click();
  await page.waitForLoadState('load'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(600);
  expect(await page.evaluate(() => window.__toma.store.all('group').length) === n0 && await page.evaluate(() => window.__toma.store.allTrips('plan').length) === 4, 'the sample is back: ' + n0);
  await boot(page, '#/podesavanja/napredno');
  expect(await page.locator('[data-act=primerReset]').count() === 1, 'and Podešavanja → Napredno has the same button');
});
await t('Isprobaj TOMA: after 24 h a calm banner offers "Izađi iz primera"; "Kasnije" hides it for a day; leaving starts the real, empty space', { ...DESK }, async (page) => {
  await FULL(page); await boot(page);
  expect(await page.locator('.primer-bar').count() === 0, 'no banner on the first day');
  await page.evaluate(() => { localStorage.setItem('toma-primer-since', String(Date.now() - 25 * 36e5)); }); await page.reload(); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(600);
  expect(await page.locator('.primer-bar').count() === 1 && /Izađi iz primera/.test(await page.locator('.primer-bar').innerText()), 'the banner after 25 h');
  await page.locator('.primer-bar [data-later]').click(); await page.waitForTimeout(200);
  await page.reload(); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500);
  expect(await page.locator('.primer-bar').count() === 0, '"Kasnije" hides it for a day');
  await page.evaluate(() => { localStorage.setItem('toma-primer-later', '0'); }); await page.reload(); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500);
  await page.locator('.primer-bar [data-leave]').click(); await page.locator('.sheet').getByRole('button', { name: 'Izađi' }).click();
  await page.waitForLoadState('load'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(600);
  expect(await page.evaluate(() => localStorage.getItem('toma-demo')) === 'false' && await page.locator('.primer-pill').count() === 0, 'real mode, no marker');
});

await t('Sobe (phone): the hotel switch says "Hotel" — a building icon and an accessible name "Hotel …" on every item, four real Zlatibor hotels scroll without clipping at 360 and 390; one hotel is a plain header line', { ...PHONE }, async (page) => {
  await FULL(page);
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 800 }); await boot(page, '#/sobe'); await page.waitForTimeout(300);
    const m = await page.evaluate(() => { const bs = [...document.querySelectorAll('.v-sobe [data-slot=hotels] .seg button')], box = document.querySelector('.v-sobe [data-slot=hotels]'); return { n: bs.length, names: bs.map((b) => b.getAttribute('aria-label')), icons: bs.filter((b) => b.querySelector('svg') && getComputedStyle(b.querySelector('svg')).display !== 'none').length, scroll: box.scrollWidth > box.clientWidth, pageOverflow: document.documentElement.scrollWidth > innerWidth + 1, h: Math.round(bs[0].getBoundingClientRect().height) }; });
    expect(m.n === 4 && m.icons === 4 && m.names.every((x) => /^.*Hotel/.test(x)) && /Palisad/.test(m.names[0]) && !m.pageOverflow && m.h >= 32, `${w}: ${JSON.stringify(m)}`);
  }
  await page.evaluate(() => { const S = window.__toma.store; S.removeMany(S.all('hotel').slice(1).map((h) => h.id)); }); await page.waitForTimeout(400);
  expect(await page.locator('.v-sobe .hotel-line').count() === 1 && await page.locator('.v-sobe [data-slot=hotels] .seg').count() === 0, 'one hotel: a plain header line');
});
await t('Isprobaj TOMA: the hotels are real names only — no phones, e-mails or prices on them — and the sample says so', { ...DESK }, async (page) => {
  await FULL(page); await boot(page);
  const m = await page.evaluate(() => { const hs = window.__toma.store.allTrips('hotel'); return { n: hs.length, names: hs.map((h) => h.name), extras: hs.filter((h) => h.phone || h.email || h.contact || h.blurb).length, prices: window.__toma.store.allTrips('roomType').filter((r) => r.pricePerBed).length }; });
  expect(m.n === 9 && ['Palisad', 'Mona', 'Olimp', 'Tornik', 'Grand Kopaonik', 'Putnik', 'Moravica', 'Sokoterme', 'Danubia'].every((k) => m.names.some((x) => x.includes(k))) && m.extras === 0 && m.prices === 0, 'real hotels, no extras: ' + JSON.stringify(m));
  await boot(page, '#/podesavanja/napredno');
  expect(/Hoteli su stvarni, rezervacije su izmišljene/.test(await page.locator('.demo-row').innerText()), 'the sample says the hotels are real and the bookings invented');
});
await t('Isprobaj TOMA (QA): leaving the sample forgets the 24 h count — switching it on again later never shows the banner at once', { ...DESK }, async (page) => {
  await FULL(page); await boot(page);
  await page.evaluate(() => localStorage.setItem('toma-primer-since', String(Date.now() - 3 * 864e5)));
  await page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await page.reload(); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(400);
  expect(await page.evaluate(() => localStorage.getItem('toma-primer-since')) === null, 'the old count is gone once the sample is off');
  await page.evaluate(() => localStorage.setItem('toma-demo', 'true')); await page.reload(); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500);
  expect(await page.locator('.primer-bar').count() === 0, 'a fresh sample: no banner');
});
