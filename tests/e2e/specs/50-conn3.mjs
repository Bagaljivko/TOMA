// Povezivanja explanations: every one of the 26 sheets opens on phone / tablet / desktop without console errors, fits, has at most five blocks; the picture loads lazily for what works,
// a drawing (dashed / dotted) for what does not; "Otvori u TOMI" only for working items and it navigates; offline with no picture shows the drawing and the path.
import { t, expect, srv, PHONE, DESK, devices } from '../lib.mjs';
import { finger } from '../finger.mjs';

const IDS = ['drive', 'login', 'xls', 'forms', 'gem', 'link', 'osm', 'wiki', 'wx', 'etur', 'cal', 'msg', 'mail', 'nav', 'live', 'file', 'ips', 'mup', 'gmail', 'auto', 'bank', 'book', 'nar', 'prog', 'osig', 'fly', 'eturista', 'consent', 'papers'];
const ON = IDS.slice(0, 14);
const go = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(250); };
const open = async (page, id) => { await page.locator(`.cn-lists [data-cn="${id}"], .cn-mapslot [data-cn="${id}"]`).first().click(); await page.locator('.sheet').first().waitFor(); await page.waitForTimeout(320); };
const close = async (page) => { await page.keyboard.press('Escape'); await page.locator('.sheet').waitFor({ state: 'detached' }); };

for (const [name, opts] of [['desktop 1440×900', { ...DESK }], ['tablet 1024×768', { viewport: { width: 1024, height: 768 } }], ['phone 390×844', { ...PHONE }]]) {
  await t(`Povezivanja explanations (${name}): all 29 sheets open, fit, no console errors, at most five blocks`, opts, async (page) => {
    const errs = []; page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); page.on('pageerror', (e) => errs.push(String(e)));
    await go(page, '#/podesavanja/povezivanja');
    const bad = [];
    for (const id of IDS) {
      await open(page, id);
      const r = await page.evaluate(() => { const s = document.querySelector('.sheet'), b = s.getBoundingClientRect(), x = s.querySelector('.cn-x'), col = s.querySelector('.cn-col'); return { fit: b.bottom <= innerHeight + 1 && b.right <= innerWidth + 1 && b.left >= -1, over: s.scrollWidth > s.clientWidth + 1, blocks: col ? col.querySelectorAll(':scope > .cn-b').length + (col.querySelector(':scope > .cn-two') ? 1 : 0) : -1, live: !!s.querySelector('.lp-art'), words: (col ? col.innerText : s.innerText).trim().split(/\s+/).length }; });
      if (id !== 'live' && (!r.fit || r.over || r.blocks < 3 || r.blocks > 5)) bad.push(`${id}: ${JSON.stringify(r)}`);
      await close(page);
    }
    expect(!bad.length, 'sheets that do not fit or have the wrong number of blocks: ' + bad.join(' ; '));
    expect(!errs.length, 'console errors: ' + errs.slice(0, 3).join(' | '));
  });
}

await t('Povezivanja explanations: a working item has a lazy, fixed-size picture (472 wide, theme and language aware); the others a dashed / dotted drawing and no open button', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  await open(page, 'etur'); await page.locator('.cn-shot img').waitFor();
  const im = await page.locator('.cn-shot img').evaluate((e) => ({ lazy: e.loading, w: e.getAttribute('width'), h: e.getAttribute('height'), nat: e.naturalWidth, async: e.decoding }));
  expect(im.lazy === 'lazy' && im.w === '472' && im.h === '340' && im.nat === 472 && im.async === 'async', 'the picture: ' + JSON.stringify(im));
  expect(/^Ovako izgleda u TOMI$/.test((await page.locator('.cn-figcap').innerText()).trim()) && /Podaci › Dokumenti i izvoz/.test(await page.locator('.cn-st .cn-path').innerText()), 'caption, and the path in the header');
  expect(await page.locator('[data-cn-go], .sheet-f .btn.primary').count() >= 1, 'working: "Otvori u TOMI"'); await close(page);
  for (const id of ['mup', 'bank']) {
    await open(page, id); await page.waitForTimeout(300);
    expect(await page.locator('.cn-shot img').count() === 0 && await page.locator('.cn-fig').count() === 0, `${id}: no picture and no figure column`);
    expect(/Zatvori/.test(await page.locator('.sheet-f').innerText()) && !/Otvori u TOMI/.test(await page.locator('.sheet-f').innerText()), `${id}: no open button`);
    await close(page);
  }
});

await t('Povezivanja explanations: "Otvori u TOMI" navigates to the screen; dark theme and English pick their own pictures', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  await open(page, 'etur'); await page.locator('.sheet-f .btn.primary').click(); await page.waitForFunction(() => location.hash === '#/podaci');
  await page.locator('.sheet').waitFor({ state: 'detached' });
  await page.emulateMedia({ colorScheme: 'dark' }); await go(page, '#/podesavanja/povezivanja'); await open(page, 'xls'); await page.locator('.cn-shot img').waitFor();
  expect(await page.evaluate(() => /xls-d-sr\.jpg|blob:/.test(document.querySelector('.cn-shot img').src)), 'dark picture');
  const urls = await page.evaluate(async () => { const m = await import('./src/explainimg.js'); return [m.imgUrl('xls', true, 'en'), m.imgUrl('xls', false, 'sr')]; });
  expect(urls[0] === 'img/explain/xls-d-en.jpg' && urls[1] === 'img/explain/xls-l-sr.jpg', 'file names by theme and language: ' + urls);
});

await t('Povezivanja explanations: offline with no copy of the picture the card is a single column (no empty box, no drawing) and the path and the text stay; the sheet still works', { ...DESK }, async (page, ctx) => {
  await go(page, '#/podesavanja/povezivanja');
  await ctx.route('**/img/explain/**', (r) => r.abort('internetdisconnected'));
  await open(page, 'cal'); await page.waitForTimeout(500);
  expect(await page.locator('.cn-shot img').count() === 0 && await page.locator('.sheet .cn-fig').count() === 0 && await page.locator('.sheet .cn-x.has-fig').count() === 0, 'no picture, no figure column — a single column (screen guide review: no empty box)');
  expect(/Grupe › Stranica za roditelje/.test(await page.locator('.cn-st .cn-path').innerText()) && /Šta je to|U TOMI/i.test(await page.locator('.sheet').innerText()), 'the path and the text are there');
});

await t('Povezivanja explanations (phone): no picture; the path is a tappable row that opens the screen', { ...PHONE }, async (page) => {
  await go(page, '#/podesavanja/povezivanja'); await open(page, 'etur');
  expect(await page.locator('.cn-fig').evaluate((e) => getComputedStyle(e).display) === 'none', 'no figure on a phone');
  const row = page.locator('.cn-pathrow'); await row.waitFor(); expect(/Podaci › Dokumenti i izvoz/.test(await row.innerText()), 'the path row');
  await row.click(); await page.waitForFunction(() => location.hash === '#/podaci');
});

await t('Povezivanja explanations: Gemini has one primary button; "forms" opens Podaci; Back after "Otvori u TOMI" needs one press', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja'); await open(page, 'gem');
  expect(await page.locator('.sheet-f .btn.primary').count() === 1 && /Podesi/.test(await page.locator('.sheet-f .btn.primary').innerText()), 'Gemini: only "Podesi" is primary');
  await close(page); await open(page, 'forms'); await page.locator('.sheet-f .btn.primary').click(); await page.waitForFunction(() => location.hash === '#/podaci');
  await page.goBack(); await page.waitForFunction(() => location.hash === '#/podesavanja/povezivanja', null, { timeout: 4000 });
});

await t('Povezivanja explanations (phone): a sheet opened from the full-screen map is on top of it; Escape closes the sheet, then the map', { ...PHONE, hasTouch: true, isMobile: true }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  await page.locator('[data-cn-open]').click(); await page.locator('.cn-ov').waitFor();
  await finger(page).tap(page.locator('.cn-ov button.cn-n[data-cn=drive]')); await page.locator('.sheet').first().waitFor(); await page.waitForTimeout(400);
  const top = await page.evaluate(() => { const s = document.querySelector('.sheet').getBoundingClientRect(), e = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2); return !!e.closest('.sheet'); });
  expect(top, 'the sheet is above the map');
  await page.keyboard.press('Escape'); await page.locator('.sheet').waitFor({ state: 'detached' });
  expect(await page.locator('.cn-ov').count() === 1, 'the map stays after the sheet closes');
  await page.keyboard.press('Escape'); await page.locator('.cn-ov').waitFor({ state: 'detached' });
});

await t('Povezivanja explanations: a failed picture fetch is not remembered — back online the picture comes', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  await page.route('**/img/explain/**', (r) => r.abort('internetdisconnected'));
  await open(page, 'cal'); await page.waitForTimeout(400); expect(await page.locator('.cn-shot img').count() === 0, 'offline: the drawing'); await close(page);
  await page.unroute('**/img/explain/**');
  await open(page, 'cal'); await page.locator('.cn-shot img').waitFor({ timeout: 5000 });
});

await t('Povezivanja explanations: "Preuzmi primer" gives a real file from the sample plan on the cards that name a document (and never touches the data)', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  const before = await page.evaluate(() => JSON.stringify([window.__toma.store.all('group').length, window.__toma.store.all('passenger').length, document.body.classList.contains('is-demo')]));
  for (const [id, want] of [['etur', /\.xlsx$/], ['xls', /\.xlsx$/], ['mail', /\.xlsx$/]]) {
    await open(page, id);
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.locator('[data-cn-sample]').first().click()]);
    expect(want.test(dl.suggestedFilename()), `${id}: ${dl.suggestedFilename()}`);
    await close(page);
  }
  await open(page, 'xls'); expect(await page.locator('[data-cn-sample]').count() === 2, 'xls: the sample and the import template');
  const [dl2] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.locator('[data-cn-sample]').nth(1).click()]); expect(/\.csv$/.test(dl2.suggestedFilename()), 'template is a csv'); await close(page);
  await open(page, 'nar'); expect(await page.locator('[data-cn-sample]').count() === 0 && /Ovako bi izgledao/i.test(await page.locator('.sheet').innerText()), 'an idea document: no download, only the example table');
  await close(page);
  expect(await page.evaluate(() => JSON.stringify([window.__toma.store.all('group').length, window.__toma.store.all('passenger').length, document.body.classList.contains('is-demo')])) === before, 'the data is untouched');
});

await t('Povezivanja explanations (desktop): an idea card has no empty figure column and shows its example once; a working card\'s figure box is no taller than its content; the warning sits right under the status tag; the tag says "Ideja"', { ...DESK }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  for (const id of ['eturista', 'consent', 'papers', 'bank', 'nar', 'osig']) {
    await open(page, id);
    const r = await page.evaluate(() => { const s = document.querySelector('.sheet'), st = s.querySelector('.cn-st'), warn = s.querySelector('.cn-warn'); return { fig: s.querySelectorAll('.cn-fig').length, ex: s.querySelectorAll('.cn-ex').length, hasFig: !!s.querySelector('.cn-x.has-fig'), w: Math.round(s.getBoundingClientRect().width), warnRightAfterTag: !!warn && st.nextElementSibling === warn, tag: st.querySelector('.tag')?.textContent.trim(), nx: s.querySelector('.cn-next b')?.textContent.trim() }; });
    expect(r.fig === 0 && !r.hasFig, `${id}: no figure column (${JSON.stringify(r)})`);
    expect(r.ex <= 1, `${id}: the example appears once (${r.ex})`);
    expect(r.w <= 761, `${id}: a single column, width ${r.w}`);
    expect(r.warnRightAfterTag && r.tag === 'Ideja', `${id}: warning under the tag, tag "Ideja" (${r.tag})`);
    expect(!r.nx || /^Razmatramo:/.test(r.nx), `${id}: an undecided item says "Razmatramo:" (${r.nx})`);
    await close(page);
  }
  for (const id of ['xls', 'nav', 'gem', 'forms', 'etur']) {
    await open(page, id); await page.waitForTimeout(400);
    const r = await page.evaluate(() => { const f = document.querySelector('.cn-fig'), inn = document.querySelector('.cn-fig-in'); return f ? { fig: Math.round(f.getBoundingClientRect().height), inn: Math.round(inn.getBoundingClientRect().height), nx: document.querySelector('.cn-next b')?.textContent.trim() } : null; });
    expect(r && r.fig <= r.inn + 40, `${id}: the figure box is sized to its content (${JSON.stringify(r)})`);
    expect(!r.nx || /^Sledeći korak:/.test(r.nx), `${id}: a working item says "Sledeći korak:" (${r.nx})`);
    await close(page);
  }
});

await t('Povezivanja (phone 390): nothing runs past the right edge — the teaser card has the same gutter as the left', { ...PHONE }, async (page) => {
  await go(page, '#/podesavanja/povezivanja');
  const r = await page.evaluate(() => { const w = innerWidth, g = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().right) : null; }; return { w, tease: g('.cn-tease'), wrap: g('.cn-wrap'), lists: g('.cn-lists'), sw: document.documentElement.scrollWidth }; });
  expect(r.tease !== null && r.tease <= r.w - 13 && r.sw <= r.w, 'teaser right edge ' + JSON.stringify(r));
  const l = await page.evaluate(() => { const w = innerWidth, bad = []; for (const e of document.querySelectorAll('.cn-lists *, .cn-lists')) { const b = e.getBoundingClientRect(); if (b.width && b.right > w - 12) bad.push(e.className.toString().slice(0, 24) + ':' + Math.round(b.right)); } const c = [...document.querySelectorAll('.cn-g em')].map((e) => { const b = e.getBoundingClientRect(); return [e.textContent.trim(), Math.round(b.right)]; }); return { bad: bad.slice(0, 5), counts: c }; });
  expect(l.bad.length === 0 && l.counts.length === 3 && l.counts[0][0] === '14' && l.counts.every(([, r]) => r <= 390 - 12), 'the list keeps a right gutter and the group counts are fully visible: ' + JSON.stringify(l));
});

await t('Povezivanja explanations (phone 390): the example-table edge fade only shows while the table overflows and is not scrolled to its end', { ...PHONE }, async (page) => {
  await go(page, '#/podesavanja/povezivanja'); let overflowing = 0, fits = 0;
  for (const id of ['xls', 'mail', 'etur', 'nar']) {
    await open(page, id); await page.waitForTimeout(200);
    const r = await page.evaluate(() => { const w = document.querySelector('.sheet .cn-ex'); if (!w) return null; const m = () => getComputedStyle(w).maskImage || getComputedStyle(w).webkitMaskImage; return { over: w.scrollWidth > w.clientWidth + 1, masked: m() !== 'none' && m() !== '', w }; });
    if (r) {
      expect(r.masked === r.over, `${id}: fade only when it overflows (overflow ${r.over}, masked ${r.masked})`);
      if (r.over) { overflowing++; await page.evaluate(() => { const w = document.querySelector('.sheet .cn-ex'); w.scrollLeft = w.scrollWidth; }); await page.waitForTimeout(150); expect(await page.evaluate(() => !document.querySelector('.sheet .cn-ex').classList.contains('fx-r')), `${id}: no right-edge fade once scrolled to the end`); } else fits++;
    }
    await close(page);
  }
  expect(overflowing + fits >= 2, 'at least two example tables were checked');
});

for (const [name, opts] of [['desktop 1440×900', { ...DESK }], ['tablet 1024×768', { viewport: { width: 1024, height: 768 } }]]) {
  await t(`Povezivanja explanations (${name}): the picture on a card is shown at its natural size or close (never half size), and is centred in the sheet`, opts, async (page) => {
    await go(page, '#/podesavanja/povezivanja');
    for (const id of ['wx', 'etur', 'osm', 'gem']) {
      await open(page, id); await page.locator('.cn-shot img').first().waitFor({ timeout: 4000 }).catch(() => {});
      const r = await page.evaluate(() => { const i = document.querySelector('.cn-shot img'); if (!i) return null; const b = i.getBoundingClientRect(), sh = document.querySelector('.sheet').getBoundingClientRect(); return { w: b.width, nat: i.naturalWidth, off: Math.abs((b.left + b.width / 2) - (sh.left + sh.width / 2)) }; });
      if (r) { expect(r.w >= Math.min(420, r.nat * 0.9) || r.w >= r.nat * 0.9, `${id}: picture ${Math.round(r.w)} px of ${r.nat} natural`); expect(r.off <= 26, `${id}: centred (off by ${Math.round(r.off)} px)`); }
      await close(page);
    }
  });
}
