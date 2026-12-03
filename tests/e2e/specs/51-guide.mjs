// Screen guide (K): the page "Kako agencija radi u TOMI", the cards of the main screens (phone / tablet / desktop), the entries (Podešavanja, Ctrl+K, the last tour stop),
// the tour stops with one real agency line + "Više", and NO "?" on the screens themselves.
import { t, expect, srv, PHONE, DESK, devices } from '../lib.mjs';

const TABLET = { viewport: { width: 1024, height: 768 } };
const IDS = ['pregled', 'grupe', 'rute', 'sobe', 'reci', 'podaci', 'profili', 'dokumenti', 'roditelji', 'vodic', 'vozac', 'uplate'];
const go = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(700); };

for (const [label, opts] of [['phone 390×844', PHONE], ['tablet 1024×768', TABLET], ['desktop 1440×900', DESK]]) {
  await t(`screen guide (${label}): the page lists twelve cards; every row opens its card with the five blocks, the example and the two facts, inside the screen, no console errors; Esc closes`, { ...opts }, async (page) => {
    await go(page, '#/kako-radi');
    const rows = page.locator('.how-page [data-how-group] > .set-group [data-guide]');
    expect((await rows.count()) === 12, 'twelve screen / page rows are visible (the feature cards are folded away)');
    for (const id of IDS) {
      const txt = await page.locator(`.how-page [data-guide=${id}]`).innerText();
      expect(txt.trim().split('\n').length >= 2, `${id}: a name and one real example line`);
      await page.locator(`.how-page [data-guide=${id}]`).click();
      const s = page.locator('.sheet.cn-sh'); await s.waitFor(); await page.waitForTimeout(600); // (a phone sheet slides up first)
      const b = await s.evaluate((el) => { const r = el.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, vw: innerWidth, vh: innerHeight, heads: [...el.querySelectorAll('.cn-h')].map((h) => h.textContent.trim()), story: !!el.querySelector('.cn-story b'), fig: !!el.querySelector('.cn-fig'), sc: el.scrollWidth <= el.clientWidth + 1 }; });
      expect(b.l >= -1 && b.r <= b.vw + 1 && b.t >= -1 && b.b <= b.vh + 1, `${id}: the card is inside the screen ${JSON.stringify(b)}`);
      expect(b.heads.length >= 5 && b.story && b.sc, `${id}: Šta je to, Primer iz prakse, U TOMI, Šta TOMA ne radi, Šta treba / Kuda idu podaci (${b.heads.join(' | ')})`);
      await page.keyboard.press('Escape'); await s.waitFor({ state: 'detached' });
    }
  });
}

await t('screen guide: "Otvori u TOMI" goes to the screen; a card opens from the page and Back returns to the page', { ...DESK }, async (page) => {
  await go(page, '#/kako-radi');
  await page.locator('.how-page [data-guide=sobe]').click(); await page.locator('.sheet.cn-sh').waitFor();
  await page.locator('.sheet .btn.primary').click();
  await page.waitForFunction(() => location.hash.startsWith('#/sobe'), null, { timeout: 5000 });
  await page.goBack(); await page.waitForFunction(() => location.hash === '#/kako-radi', null, { timeout: 5000 });
});

await t('screen guide: reached from Podešavanja and from Ctrl+K; no "?" help button or banner on any main screen', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja');
  await page.locator('a[href="#/kako-radi"]').first().click(); await page.waitForFunction(() => location.hash === '#/kako-radi');
  await go(page, '#/pregled');
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('kako agencija'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => location.hash === '#/kako-radi', null, { timeout: 5000 });
  for (const h of ['#/pregled', '#/grupe', '#/rute', '#/sobe', '#/reci-tomi', '#/podaci']) {
    await go(page, h);
    const n = await page.evaluate(() => [...document.querySelectorAll('[data-guide], .guide-help, .help-q, [aria-label="?"]')].filter((e) => e.getClientRects().length).length /* visible ones: the hidden page of the previous screen may still be in the DOM */);
    expect(n === 0, `${h}: no guide button on the screen`);
  }
});

await t('screen guide: tour stops show ONE real agency line and "Više o …"; the card opens above the walk, the walk comes back when it is closed; the last stop links to the page (phone and desktop)', { ...DESK }, async (page, ctx) => {
  for (const p of [page, await (await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' })).newPage()]) {
    await p.goto(srv.base + '#/podesavanja/o-aplikaciji'); await p.waitForFunction(() => window.__toma?.store.all('group').length);
    await p.locator('[data-act=tour]').click(); const card = p.locator('.tour-card'); await card.waitFor();
    await p.waitForFunction(() => !document.querySelector('.tour-card.busy') && document.querySelector('.tour-n'), null, { timeout: 8000 });
    expect((await card.locator('.tour-ex').count()) === 1 && (await card.locator('.tour-ml[data-g]').count()) === 1, 'the first stop has one example and one "Više" link');
    const line = await card.locator('.tour-ex span').innerText(); expect(line.trim().split(/\s+/).length <= 20, 'the line is at most 20 words: ' + line);
    const cb = await card.boundingBox(), vp = p.viewportSize(); expect(cb.y >= 0 && cb.y + cb.height <= vp.height + 1, 'the card fits the screen');
    await card.locator('.tour-ml[data-g]').click(); await p.locator('.sheet.cn-sh').waitFor();
    expect(await p.evaluate(() => document.querySelector('.tour').hidden), 'the walk steps aside for the card');
    await p.keyboard.press('Escape'); await p.locator('.sheet.cn-sh').waitFor({ state: 'detached' });
    await p.waitForFunction(() => !document.querySelector('.tour').hidden, null, { timeout: 4000 });
    expect(await p.locator('.tour-n').innerText() === '1/8', 'the walk is on the same step');
    // the second stop is on the same screen (Pregled): no second example
    await card.locator('[data-tour=next]').click(); await p.waitForFunction(() => document.querySelector('.tour-n')?.textContent.startsWith('2/') && !document.querySelector('.tour-card.busy'));
    expect((await card.locator('.tour-ex').count()) === 0, 'two stops on one screen do not repeat the example');
    // the last stop
    for (let i = 2; i < 8; i++) { await card.locator('[data-tour=next]').click(); await p.waitForFunction((i) => document.querySelector('.tour-n')?.textContent.startsWith((i + 1) + '/') && !document.querySelector('.tour-card.busy'), i); }
    await card.locator('[data-tour=howto]').click(); await p.waitForFunction(() => location.hash === '#/kako-radi', null, { timeout: 5000 });
    expect((await p.locator('.tour').count()) === 0 || (await p.locator('.tour.out').count()) > 0, 'the walk ended');
  }
});

await t('screen guide: the group-guide sheet ("Dodeli vodiča") keeps its own title — the guide page did not rename it', { ...DESK }, async (page) => {
  await go(page, '#/grupe/grp_skola?guide=1');
  const s = page.locator('.sheet'); await s.waitFor();
  expect(/Vodič grupe/.test(await s.locator('h2, .sheet-t, header').first().innerText()), 'the sheet title is "Vodič grupe": ' + (await s.innerText()).slice(0, 60));
});

await t('screen guide: on a phone the tour card never covers more of the lit element than it did without the example and the "Više" link (390×844 and 360×640, every stop of the first tour)', { ...DESK }, async (page, ctx) => {
  for (const vp of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
    const p = await (await ctx.browser().newContext({ ...devices['iPhone 13'], viewport: vp, serviceWorkers: 'block' })).newPage();
    await p.goto(srv.base + '#/podesavanja/o-aplikaciji'); await p.waitForFunction(() => window.__toma?.store.all('group').length);
    await p.locator('[data-act=tour]').click(); const card = p.locator('.tour-card');
    const over = () => p.evaluate(() => { const c = document.querySelector('.tour-card').getBoundingClientRect(), h = document.querySelector('.tour-hole'), r = h.getBoundingClientRect(); if (getComputedStyle(h).display === 'none') return 0; return Math.max(0, Math.min(c.bottom, r.bottom) - Math.max(c.top, r.top)) * (Math.min(c.right, r.right) > Math.max(c.left, r.left) ? 1 : 0); });
    const total = Number((await card.locator('.tour-n').innerText().catch(async () => { await card.waitFor(); return card.locator('.tour-n').innerText(); })).split('/')[1]);
    for (let i = 1; i <= total; i++) {
      await p.waitForFunction((i) => document.querySelector('.tour-n')?.textContent.startsWith(i + '/') && !document.querySelector('.tour-card.busy'), i, { timeout: 8000 });
      await p.waitForTimeout(350); const now = await over();
      await p.addStyleTag({ content: '.tour-ex, .tour-ml { display: none !important; }' }).then(() => p.evaluate(() => dispatchEvent(new Event('resize')))); await p.waitForTimeout(350);
      const base = await over(); await p.evaluate(() => { document.querySelectorAll('style').forEach((s) => { if (/tour-ex, \.tour-ml \{ display: none !important/.test(s.textContent)) s.remove(); }); dispatchEvent(new Event('resize')); });
      expect(now <= base + 2, `${vp.width}×${vp.height} stop ${i}/${total}: the card covers ${Math.round(now)} px of the lit element (${Math.round(base)} px without the example and the link)`);
      await card.locator('[data-tour=next]').click();
    }
  }
});

await t('screen guide: no card shows a bold "Ništa"; Sobe says what comes first ("Prvo uradi") with a link, Podaci says it needs a key, Pregled shows neither; no direction chip on a screen card; undecided next steps read "Razmatramo:"', { ...DESK }, async (page) => {
  await go(page, '#/kako-radi');
  const read = async (id) => { await page.locator(`.how-page [data-guide=${id}]`).click(); const s = page.locator('.sheet.cn-sh'); await s.waitFor(); await page.waitForTimeout(500); const r = await s.evaluate((el) => ({ txt: el.innerText, dd: !!el.querySelector('.cn-dd'), heads: [...el.querySelectorAll('.cn-h')].map((h) => h.textContent.trim()), next: el.querySelector('.cn-next b')?.textContent.trim() || '' })); await page.keyboard.press('Escape'); await s.waitFor({ state: 'detached' }); return r; };
  for (const id of IDS) {
    const r = await read(id);
    expect(!/\bNišta\b/.test(r.txt), `${id}: no "Ništa" row`);
    expect(!r.dd, `${id}: no direction chip on a screen`);
    if (r.next) expect(/^Razmatramo:/.test(r.next), `${id}: an undecided next step reads "Razmatramo:" (${r.next})`);
  }
  const sobe = await read('sobe'); expect(sobe.heads.includes('Prvo uradi') && !sobe.heads.includes('Šta treba'), 'Sobe: "Prvo uradi", no "Šta treba": ' + sobe.heads);
  const podaci = await read('podaci'); expect(podaci.heads.includes('Šta treba') && /Tvoj ključ/.test(podaci.txt), 'Podaci: needs a key');
  const pregled = await read('pregled'); expect(!pregled.heads.includes('Šta treba') && !pregled.heads.includes('Prvo uradi'), 'Pregled: neither row');
});

await t('screen guide: inside the tour a card ends in "Nazad na obilazak" (no "Otvori u TOMI", no jump to Pregled) and the walk is on the same step', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/o-aplikaciji'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  await page.locator('[data-act=tour]').click(); await page.locator('.tour-card:not(.busy)').waitFor();
  await page.locator('.tour-ml[data-g]').click(); const s = page.locator('.sheet.cn-sh'); await s.waitFor();
  const labels = await s.locator('.sheet-actions .btn, footer .btn').allInnerTexts().catch(() => []);
  const txt = await s.innerText();
  expect(/Nazad na obilazak/.test(txt) && !/Otvori u TOMI/.test(txt), 'the card ends in "Nazad na obilazak": ' + txt.slice(-80));
  const hash0 = await page.evaluate(() => location.hash);
  await s.getByText('Nazad na obilazak').last().click(); await s.waitFor({ state: 'detached' });
  await page.waitForFunction(() => !document.querySelector('.tour').hidden);
  expect((await page.evaluate(() => location.hash)) === hash0 && /^1\//.test(await page.locator('.tour-n').innerText()), 'same screen, same step');
});

await t('screen guide: "Preuzmi primer" on the cards that name a document — Sobe 2, Podaci 2, Dokumenti 5 real files download; nothing in the plan changes, the space and the trip stay', { ...DESK, acceptDownloads: true }, async (page) => {
  await go(page, '#/kako-radi');
  const snap = () => page.evaluate(() => JSON.stringify({ n: window.__toma.store.dump?.().length ?? window.__toma.store.all('group').length, trip: window.__toma.store.currentTripId?.() ?? '', hash: location.hash, sample: localStorage.getItem('toma-demo') }));
  const before = await snap();
  for (const [id, n] of [['sobe', 2], ['podaci', 2], ['dokumenti', 5]]) {
    await page.locator(`.how-page [data-guide=${id}]`).click(); const s = page.locator('.sheet.cn-sh'); await s.waitFor(); await page.waitForTimeout(500);
    const btns = s.locator('[data-cn-sample]'); expect((await btns.count()) === n, `${id}: ${n} sample buttons (${await btns.count()})`);
    for (let i = 0; i < n; i++) {
      const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), btns.nth(i).click()]);
      const name = dl.suggestedFilename(); expect(/-primer\.(xlsx|csv)$/.test(name), `${id}: a sample file (${name})`);
      const path = await dl.path(); const { statSync } = await import('node:fs'); expect(statSync(path).size > 200, `${name} has content`);
    }
    await page.keyboard.press('Escape'); await s.waitFor({ state: 'detached' });
  }
  expect((await snap()) === before, 'downloading samples changes nothing: ' + before + ' vs ' + await snap());
});

await t('screen guide: the page is grouped by screen (screen card first, then its features) and Povezivanja closes the list; Ctrl+K finds the page by "kako", "primer", "pomoć" and a card by a feature or document word ("rooming" → Sobe)', { ...DESK }, async (page) => {
  await go(page, '#/kako-radi');
  const groups = await page.locator('.how-g').evaluateAll((els) => els.map((e) => [e.dataset.howGroup, [...e.querySelectorAll(':scope > .set-group [data-guide]')].map((b) => b.dataset.guide).join('+')].join(':')));
  expect(groups.join() === 'pregled:pregled,grupe:grupe+uplate,rute:rute,sobe:sobe,reci:reci,podaci:podaci+profili+dokumenti,podesavanja:,stranice:roditelji+vodic+vozac,povezivanja:', 'groups: ' + groups);
  for (const q of ['kako', 'primer', 'pomoć']) {
    await go(page, '#/pregled'); await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill(q);
    expect(/Kako agencija radi u TOMI/.test(await page.locator('.pal-list').innerText()), `Ctrl+K "${q}" finds the page`);
    await page.keyboard.press('Escape');
  }
  await go(page, '#/pregled'); await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('rooming'); await page.locator('.pal-it').first().waitFor();
  expect(/Sobe/.test(await page.locator('.pal-list').innerText()), 'a document word finds its card');
  await page.locator('.pal-it', { hasText: 'Sobe' }).first().click(); await page.locator('.sheet.cn-sh').waitFor();
  expect(/Sobe/.test(await page.locator('.sheet.cn-sh h2, .sheet.cn-sh .sheet-t').first().innerText()), 'the Sobe card opens from the palette');
});

await t('screen guide: the parents\' page, the guide\'s list and the driver link have their own cards; Ctrl+K finds them ("roditelji", "stranica za roditelje", "vozač", "vodič") and "Otvori u TOMI" goes straight to the sheet', { ...DESK }, async (page) => {
  const hits = { 'roditelji': 'Stranica za roditelje', 'stranica za roditelje': 'Stranica za roditelje', 'vozač': 'Link za vozača', 'vodič': 'List za vodiča' };
  for (const [q, name] of Object.entries(hits)) {
    await go(page, '#/pregled'); await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill(q); await page.locator('.pal-it').first().waitFor();
    expect(new RegExp(name).test(await page.locator('.pal-list').innerText()), `Ctrl+K "${q}" finds "${name}"`);
    await page.keyboard.press('Escape');
  }
  for (const [id, sheetRe, hashRe] of [['roditelji', /Stranica za roditelje|Pogledaj kao roditelj/, /^#\/grupe\/grp_/], ['vodic', /List za vodiča/, /^#\/grupe\/grp_/], ['vozac', /Pošalji vozaču|vozač/i, /^#\/rute/]]) {
    await go(page, '#/kako-radi'); await page.locator(`.how-page [data-guide=${id}]`).click(); const s = page.locator('.sheet.cn-sh'); await s.waitFor(); await page.waitForTimeout(400);
    await s.locator('.btn.primary').last().click(); await s.waitFor({ state: 'detached' });
    await page.waitForFunction((src) => new RegExp(src).test(location.hash), hashRe.source);
    const sh = page.locator('.sheet:not(.cn-sh)'); await sh.first().waitFor({ timeout: 8000 });
    expect(sheetRe.test(await sh.first().innerText()), `${id}: "Otvori u TOMI" opens the real sheet straight away (${(await sh.first().innerText()).slice(0, 50)})`);
  }
});

await t('screen guide: Ctrl+K finds the cards and the page without diacritics ("vozac", "vodic", "pomoc", "roditelji"); the picture of a card is shown at its real size above the text (≥ 400 px wide), in one column, with no empty box beside it', { ...DESK }, async (page) => {
  for (const [q, name] of [['vozac', 'Link za vozača'], ['vodic', 'List za vodiča'], ['pomoc', 'Kako agencija radi u TOMI'], ['roditelji', 'Stranica za roditelje']]) {
    await go(page, '#/pregled'); await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill(q); await page.locator('.pal-it').first().waitFor();
    expect(new RegExp(name).test(await page.locator('.pal-list').innerText()), `Ctrl+K "${q}" finds "${name}"`);
    await page.keyboard.press('Escape');
  }
  await go(page, '#/kako-radi'); await page.locator('.how-page [data-guide=sobe]').click(); await page.locator('.sheet.cn-sh .cn-shot img').waitFor({ timeout: 8000 });
  const m = await page.evaluate(() => { const i = document.querySelector('.sheet.cn-sh .cn-shot img').getBoundingClientRect(), col = document.querySelector('.sheet.cn-sh .cn-col').getBoundingClientRect(), f = getComputedStyle(document.querySelector('.sheet.cn-sh .cn-fig')); return { w: i.width, above: i.bottom <= col.top + 4, shadow: f.boxShadow, pad: f.paddingLeft }; });
  expect(m.w >= 400, `the picture is shown at its real size: ${Math.round(m.w)} px wide`);
  expect(m.above, 'above the text, in one column'); expect(m.shadow === 'none' && m.pad === '0px', 'no empty bordered box around it');
});

// ---- release 2: a card for every feature
const FEATURE_SAMPLE = 8; // on a phone and a tablet one card in every 8 is opened; on the desktop all of them
await t('screen guide release 2 (desktop): every feature card opens, inside the screen, with its blocks and no console errors; an idea / on-hold card shows its example and has no "Otvori u TOMI"', { ...DESK }, async (page) => {
  await go(page, '#/kako-radi');
  const ids = await page.evaluate(async () => (await import('./src/guidelist.js')).GUIDE.filter((g) => g.tier !== undefined).map((g) => [g.id, g.tier]));
  expect(ids.length >= 100, 'a card for every feature: ' + ids.length);
  for (const [id, tier] of ids) {
    await page.evaluate((id) => { const b = document.querySelector(`[data-guide="${id}"]`); b.closest('details')?.setAttribute('open', ''); b.click(); }, id); // synthetic-ok: the row sits inside a folded <details>; opening 120 cards through the fold by real taps would test the fold 120 times — the fold itself is tapped for real in the next test
    const s = page.locator('.sheet.cn-sh'); await s.waitFor(); await page.waitForTimeout(120);
    const m = await s.evaluate((el) => { const r = el.getBoundingClientRect(); return { ok: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1, heads: el.querySelectorAll('.cn-h').length, open: [...el.querySelectorAll('.btn.primary')].some((b) => /Otvori u TOMI/.test(b.textContent)), ex: !!el.querySelector('.cn-ex') }; });
    expect(m.ok && m.heads >= 3, `${id}: inside the screen, at least three blocks (${JSON.stringify(m)})`);
    if (tier !== 'on') expect(!m.open && m.ex, `${id} (${tier}): no "Otvori u TOMI", and the "Ovako bi izgledao" example`);
    await page.keyboard.press('Escape'); await s.waitFor({ state: 'detached' });
  }
});
for (const [label, opts] of [['phone 390×844', PHONE], ['tablet 1024×768', TABLET]]) {
  await t(`screen guide release 2 (${label}): the groups unfold by a tap on "Sve funkcije"; one in ${FEATURE_SAMPLE} feature cards opens inside the screen`, { ...opts }, async (page) => {
    await go(page, '#/kako-radi');
    const folds = page.locator('.how-all > summary'); expect((await folds.count()) >= 7, 'a fold per group');
    expect(await page.locator('.how-all[open]').count() === 0, 'folded at first (calm)');
    await folds.first().click(); expect(await page.locator('.how-all[open]').count() === 1, 'a tap unfolds one group');
    const ids = await page.evaluate(async () => (await import('./src/guidelist.js')).GUIDE.filter((g) => g.tier !== undefined).map((g) => g.id));
    for (let i = 0; i < ids.length; i += FEATURE_SAMPLE) {
      await page.evaluate((id) => { const b = document.querySelector(`[data-guide="${id}"]`); b.closest('details')?.setAttribute('open', ''); b.click(); }, ids[i]); // synthetic-ok: see the desktop test above
      const s = page.locator('.sheet.cn-sh'); await s.waitFor(); await page.waitForTimeout(500);
      const ok = await s.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1 && r.bottom <= innerHeight + 1 && el.scrollWidth <= el.clientWidth + 1; });
      expect(ok, `${ids[i]}: inside the screen, no sideways scroll`);
      await page.keyboard.press('Escape'); await s.waitFor({ state: 'detached' });
    }
  });
}
await t('screen guide release 2: Ctrl+K finds a feature card by its name or a word of it (first hit), without diacritics; the primary button of a working card goes to its screen', { ...DESK }, async (page) => {
  for (const [q, id] of [['kontingent', 'sobe-kontingent'], ['tacke vracanja', 'podesavanja-vracanje'], ['optimizuj', 'rute-optimizuj'], ['kuhinj', 'sobe-kuhinja'], ['rooming', 'dokumenti-rooming']]) {
    await go(page, '#/pregled'); await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill(q); await page.locator('.pal-it').first().waitFor();
    const first = await page.locator('.pal-it').first().innerText();
    const want = await page.evaluate(async (id) => (await import('./src/i18n.js')).t(`guide.${id}.n`), id);
    expect(first.includes(want), `Ctrl+K "${q}": first hit is "${want}" (got "${first.split('\n')[0]}")`);
    await page.keyboard.press('Escape');
  }
  await go(page, '#/kako-radi'); await page.locator('.how-all > summary').first().click(); await page.locator('.how-all[open] [data-guide]').first().click();
  const s = page.locator('.sheet.cn-sh'); await s.waitFor(); await page.waitForTimeout(400);
  if (await s.locator('.btn.primary', { hasText: 'Otvori u TOMI' }).count()) { await s.locator('.btn.primary', { hasText: 'Otvori u TOMI' }).click(); await page.waitForFunction(() => !/kako-radi/.test(location.hash), null, { timeout: 5000 }); }
});

await t('screen guide: a card with a link query opens the real sheet in the first group; a working card without a picture has no placeholder box', { ...DESK }, async (page) => {
  await go(page, '#/kako-radi'); await page.locator('[data-how-all=stranice] > summary').click();
  await page.locator('.how-page [data-guide=stranice-kratki]').click(); const s = page.locator('.sheet.cn-sh'); await s.waitFor(); await page.waitForTimeout(400);
  expect((await s.locator('.cn-fig').count()) === 0, 'no empty picture box on a working card without a picture');
  await s.locator('.btn.primary').last().click(); await s.waitFor({ state: 'detached' });
  await page.waitForFunction(() => /^#\/grupe\/grp_/.test(location.hash));
  await page.locator('.sheet:not(.cn-sh)').first().waitFor({ timeout: 8000 });
});
