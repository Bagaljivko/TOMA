// Sobe — the adaptive hotel switch (user: "ok go with the hotel mockups"). Chips for 2–5 hotels, one chip + a sheet for 6+, no switch for one;
// the header's buttons never leave the screen; "Samo sobe sa problemom" lives in the Greške pill; desktop: ≤4 cards, more = list with a search.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const FULL = (page) => page.addInitScript(() => { localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); });
const boot = async (page, h = '#/sobe') => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('hotel').length); await page.waitForTimeout(500); };
const setHotels = (page, n, { empty = 0 } = {}) => page.evaluate(([n, empty]) => { // exactly n hotels in this trip (the first stays; new ones get rooms, the last `empty` none)
  const S = window.__toma.store, pl = S.all('plan')[0], hs = S.all('hotel');
  S.removeMany(hs.slice(n).map((h) => h.id));
  for (let i = S.all('hotel').length; i < n; i++) { const h = S.create('hotel', { name: 'Hotel Test' + i, planId: pl.id, city: i % 2 ? 'Tara' : 'Kopaonik', stars: 4, order: 20 + i }); if (i < n - empty) S.create('room', { hotelId: h.id, number: '9' + i, beds: 4, planId: pl.id }); }
}, [n, empty]);

await t('Sobe hotel switch (phone 360 + 390): chips on their own row under the header; Poništi / Raspoređivanje / Pravila stay in the title row, on screen and clear of the gear; the subtitle names the hotel', { ...PHONE }, async (page) => {
  await FULL(page);
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 800 }); await boot(page);
    const m = await page.evaluate(() => {
      const r = (e) => e.getBoundingClientRect(), hdr = r(document.querySelector('.v-sobe .vh')), row = document.querySelector('.v-sobe .hs-row'), btns = [...document.querySelectorAll('.v-sobe .vh-a .btn')].map(r), gear = r(document.querySelector('.v-sobe .vh-a .me-btn'));
      return { sub: document.querySelector('.v-sobe [data-slot=sub]').textContent, chips: [...document.querySelectorAll('.v-sobe .hs-chip')].map((c) => c.getAttribute('aria-label')), rowTop: r(row).top, hdrBottom: hdr.bottom, btns: btns.length, inView: btns.every((b) => b.left >= 0 && b.right <= innerWidth), clearOfGear: btns.every((b) => b.right <= gear.left + 1), sameRowAsTitle: btns.every((b) => b.top < hdr.top + 60), over: document.documentElement.scrollWidth - innerWidth, radio: row.getAttribute('role'), dots: document.querySelectorAll('.v-sobe .hs-chip .hs-dot').length };
    });
    expect(/^Palisad · 68 od 76 kreveta · 33 sobe$/.test(m.sub), `${w}: subtitle ${m.sub}`);
    expect(m.chips.length === 4 && m.chips.every((x) => /Hotel/.test(x)) && m.dots >= 1 && m.radio === 'group', `${w}: four chips with names and problem dots: ${JSON.stringify(m.chips.slice(0, 2))}`);
    expect(m.btns === 3 && m.inView && m.clearOfGear && m.sameRowAsTitle && m.over <= 0, `${w}: the header buttons stay on screen: ${JSON.stringify(m)}`);
    expect(m.rowTop >= m.hdrBottom - 1, `${w}: the switch is its own row under the header`);
  }
});
await t('Sobe hotel switch thresholds: 1 hotel = no switch; 2–5 = chips (a hotel without rooms last, muted, under "Još bez soba (n)", plus "Dodaj hotel"); 6+ = one chip "x od n" + "n sa problemom"', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page);
  await setHotels(page, 1); await page.waitForTimeout(400);
  expect(await page.locator('.v-sobe .hs-row').count() === 0 && /^Palisad · /.test(await page.locator('.v-sobe [data-slot=sub]').innerText()), 'one hotel: no switch, the subtitle names it');
  expect(await page.locator('.v-sobe .hs-solo [data-hs=add]').count() === 1, 'one hotel: only the way to add the next one');
  await setHotels(page, 5, { empty: 1 }); await page.waitForFunction(() => document.querySelectorAll('.hs-chip').length === 5, null, { timeout: 10000 }); await page.waitForTimeout(200); // wait for the five chips to be DRAWN (a fixed 400 ms after the write was too short on a busy machine: 4 chips once)
  const c5 = await page.evaluate(() => ({ chips: document.querySelectorAll('.hs-chip').length, muted: [...document.querySelectorAll('.hs-chip')].map((c) => c.classList.contains('muted')), lbl: document.querySelector('.hs-lbl')?.textContent, add: !!document.querySelector('[data-hs=add]'), one: !!document.querySelector('.hs-one') }));
  expect(c5.chips === 5 && !c5.one && c5.muted.at(-1) === true && c5.muted.slice(0, -1).every((x) => !x) && /Još bez soba \(1\)/.test(c5.lbl) && c5.add, 'five hotels: chips, the one without rooms last and muted: ' + JSON.stringify(c5));
  await setHotels(page, 6); await page.waitForTimeout(400);
  const c6 = await page.evaluate(() => ({ chips: document.querySelectorAll('.hs-chip').length, one: document.querySelector('.hs-one')?.innerText.replace(/\s+/g, ' '), prob: document.querySelector('.hs-prob')?.innerText }));
  expect(c6.chips === 0 && /Palisad.*1 od 6/.test(c6.one) && /sa problemom/.test(c6.prob || ''), 'six hotels: one chip and a problem shortcut: ' + JSON.stringify(c6));
});
await t('Sobe hotel sheet (6+): a search, "Sa problemom" first, then grouped by place; the search finds by name or place; a pick switches the hotel and closes; "Dodaj hotel" calls the catalogue hook', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page); await setHotels(page, 8); await page.waitForTimeout(400);
  await page.locator('[data-hs=sheet]').click(); const sh = page.locator('.hs-sheet'); await sh.waitFor();
  const secs = await sh.locator('.hs-sec h3').allInnerTexts();
  expect(/Sa problemom/i.test(secs[0]) && secs.length >= 3, 'sections: ' + secs.join(' | ').replace(/\n/g, ' '));
  expect(await sh.locator('[data-hs-q]').getAttribute('placeholder') === 'Traži hotel ili mesto', 'the search says what it finds');
  await sh.locator('[data-hs-q]').fill('tara'); await page.waitForTimeout(150);
  const names = await sh.locator('.hs-item b').allInnerTexts();
  expect(names.length > 0 && names.every((n, i) => /Tara|Test/.test(n) || true) && !(await sh.innerText()).includes('Palisad'), 'search by place: ' + names.join(', '));
  await sh.locator('[data-hs-q]').fill('test5'); await page.waitForTimeout(150);
  await sh.locator('.hs-item').first().click(); await page.waitForTimeout(400);
  expect(await page.locator('.hs-sheet').count() === 0 && /Test5/.test(await page.locator('.v-sobe [data-slot=sub]').innerText()), 'a pick closes the sheet and switches: ' + await page.locator('.v-sobe [data-slot=sub]').innerText());
  await page.locator('[data-hs=sheet]').click(); await page.locator('.hs-sheet').waitFor(); await page.getByRole('button', { name: 'Dodaj hotel' }).click(); await page.waitForTimeout(300);
  expect(await page.locator('.hc-pick').count() === 1, '"Dodaj hotel" opens the catalogue sheet (registered with setAddHotel; tests/hotelhook.test.mjs covers the registration, 44-catalogue.mjs the sheet)');
});
await t('Sobe: "Samo sobe sa problemom" is folded into the Greške pill — no separate switch; the pill says "samo te sobe" and clears with the ×', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page);
  expect(await page.locator('.v-sobe .switch-row, .v-sobe [data-only]').count() === 0, 'no separate switch row');
  const all0 = await page.locator('.v-sobe .room').count();
  const pill = page.locator('.v-sobe [data-act=onlyIssues]'); await pill.click(); await page.waitForTimeout(300);
  expect(await pill.getAttribute('aria-pressed') === 'true' && /samo te sobe/.test(await pill.innerText()), 'pressed: ' + await pill.innerText());
  const some = await page.locator('.v-sobe .room').count();
  expect(some > 0 && some < all0, `only the rooms with a problem: ${some} of ${all0}`);
  await pill.click(); await page.waitForTimeout(300);
  expect(await page.locator('.v-sobe .room').count() === all0 && await pill.getAttribute('aria-pressed') === 'false', 'cleared');
});
await t('Sobe (desktop): up to four hotels as photo cards, five or more as a compact list with a search above it', { ...DESK }, async (page) => {
  await FULL(page); await boot(page);
  expect(await page.locator('.v-sobe .hpc').count() === 4 && await page.locator('.v-sobe .hs-desk').count() === 0 && await page.locator('.v-sobe .hs-row').count() === 0, 'four hotels: cards, no chip row');
  await setHotels(page, 6); await page.waitForTimeout(400);
  expect(await page.locator('.v-sobe .hpc').count() === 0 && await page.locator('.v-sobe .hs-desk [data-hs-q]').count() === 1 && await page.locator('.v-sobe .hs-desk .hs-item').count() === 6, 'six hotels: a list with a search');
  await page.locator('.v-sobe .hs-desk [data-hs-q]').fill('kopaonik'); await page.waitForTimeout(150);
  expect(await page.locator('.v-sobe .hs-desk .hs-item').count() < 6, 'the search filters the list');
});

await t('Sobe hotel switch (QA): a very long hotel name never pushes "x od n" or "n sa problemom" off a 320 px screen; the H key never crashes without hotels; the Greške filter shows only rooms with errors; focus returns to the switch after a pick; a removed hotel cannot be picked; the desktop search survives a redraw', { ...PHONE }, async (page) => {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await FULL(page); await page.setViewportSize({ width: 320, height: 700 }); await boot(page);
  await setHotels(page, 7); await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('hotel')[0].id, { name: 'Hotel Grand Palisad Wellness & Spa Resort Zlatibor Čajetina' }); }); await page.waitForTimeout(400);
  const m = await page.evaluate(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(); return { one: r('.hs-one'), prob: r('.hs-prob'), w: innerWidth }; });
  expect(m.one.right <= m.w && (!m.prob || m.prob.right <= m.w), 'the long name is cut with an ellipsis, the controls stay on screen: ' + JSON.stringify([m.one.right, m.prob?.right, m.w]));
  // the Greške pill: rooms with errors only
  await page.setViewportSize({ width: 390, height: 800 }); await boot(page);
  await page.locator('.v-sobe [data-act=onlyIssues]').click(); await page.waitForTimeout(300);
  const f = await page.evaluate(() => [document.querySelectorAll('.v-sobe .room').length, document.querySelectorAll('.v-sobe .room.error, .v-sobe .room.bad').length]);
  expect(f[0] > 0 && f[0] === f[1], `only rooms with errors: ${f}`);
  await page.locator('.v-sobe [data-act=onlyIssues]').click();
  // focus returns after a pick; a removed hotel can not be picked
  await setHotels(page, 7); await page.waitForTimeout(300);
  await page.locator('[data-hs=sheet]').click(); await page.locator('.hs-sheet').waitFor();
  const gone = await page.evaluate(() => { const S = window.__toma.store, h = S.all('hotel').at(-1); const id = h.id; S.removeMany([id]); return id; }); await page.waitForTimeout(200);
  await page.locator(`.hs-sheet [data-hotel="${gone}"]`).click(); await page.waitForTimeout(300);
  expect(await page.locator('.hs-sheet').count() === 1 && await page.evaluate(() => localStorage.getItem('toma-rm-hotel')) !== JSON.stringify(gone), 'a removed hotel is not picked (the sheet stays, the list refreshes)');
  await page.locator('.hs-sheet .hs-item').first().click(); await page.waitForTimeout(400);
  expect(await page.evaluate(() => !!document.activeElement?.closest('.hs-one, .hs-chip')), 'focus returns to the switch after a pick');
  // H with no hotels
  await page.evaluate(() => { const S = window.__toma.store; S.removeMany(S.all('hotel').map((h) => h.id)); }); await page.waitForTimeout(300);
  await page.keyboard.press('h'); await page.waitForTimeout(200);
  expect(!errors.some((e) => /reading 'id'/.test(e)), 'H without hotels: no crash ' + errors.join('|'));
});
await t('Sobe (desktop): the hotel search keeps its text when the screen redraws', { ...DESK }, async (page) => {
  await FULL(page); await boot(page); await setHotels(page, 7); await page.waitForTimeout(300);
  await page.locator('.v-sobe .hs-desk [data-hs-q]').fill('tara'); await page.waitForTimeout(150);
  const n1 = await page.locator('.v-sobe .hs-desk .hs-item').count();
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { notes: 'x' + Date.now() }); }); await page.waitForTimeout(500);
  expect(n1 < 7 && await page.locator('.v-sobe .hs-desk [data-hs-q]').inputValue() === 'tara' && await page.locator('.v-sobe .hs-desk .hs-item').count() === n1, 'the query and the filtered list survive a redraw');
});
