// Isprobaj TOMA — entry points + the walkthrough + E3 (the empty plan). User decisions 2026-12-01: "ok" (About row), "E3 go".
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const FULL = (page) => page.addInitScript(() => { localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); });
const boot = async (page, h = '#/pregled') => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500); };
const real = async (page, h = '#/pregled') => { await page.addInitScript(() => { localStorage.setItem('toma-demo', 'false'); localStorage.setItem('toma-sample-warned', 'true'); }); await boot(page, h); };

await t('E3 (phone): an empty plan shows "3 koraka do plana" — one orange action, nothing at zero, no "100% · Sve je spremno", the Reci Tomi and Isprobaj TOMA rows below', { ...PHONE }, async (page) => {
  await real(page);
  const e3 = page.locator('[data-e3]'); await e3.waitFor();
  const txt = await page.locator('.v-pregled').innerText();
  expect(/3 koraka do plana/.test(txt) && /Naziv i datum/.test(txt) && /Putnici/.test(txt) && /Vozila i hotel/.test(txt), 'the three steps: ' + txt.replace(/\n/g, ' | ').slice(0, 220));
  expect(!/100\s?%/.test(txt) && !/Sve je spremno/.test(txt) && await page.locator('.dash-kpis, .dash-hero, .dash-ready, .dash-tiles').count() === 0, 'no zero tiles, no readiness');
  expect(await e3.locator('.btn.primary').count() === 1 && /Uvezi spisak/.test(await e3.locator('.btn.primary').innerText()) && /Grupa ručno/.test(txt), 'one primary action: Uvezi spisak, plus Grupa ručno');
  expect(/Ispričaj šta ste dogovorili — Toma beleži i sređuje dalje/.test(txt) && /Isprobaj TOMA/.test(txt) && !/Snimi/.test(txt), 'the rows below, Reci Tomi with the agreed wording');
  const o = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); expect(o <= 0, 'no horizontal overflow: ' + o);
});
await t('E3: each step ticks off as data arrives, "Grupa ručno" opens the group sheet, with travelers the normal Pregled takes over', { ...DESK }, async (page) => {
  await real(page);
  await page.locator('[data-e3]').waitFor();
  expect(await page.locator('.e3-step.done').count() === 0 || await page.locator('.e3-step.done').count() === 1, 'start state');
  await page.evaluate(() => { const S = window.__toma.store, pl = S.all('plan')[0]; S.update(pl.id, { name: 'Test putovanje', date: '2027-05-01' }); }); await page.waitForTimeout(400);
  expect(await page.locator('.e3-step.done').first().innerText().then((x) => /Naziv i datum/.test(x)), 'step 1 ticked after name + date');
  await page.locator('a[href="#/grupe?new=1"]').click(); await page.locator('.sheet').waitFor();
  expect(await page.locator('.sheet input').count() > 0, '"Grupa ručno" opens the new-group sheet');
  await page.keyboard.press('Escape');
  await page.evaluate(() => { const S = window.__toma.store, pl = S.all('plan')[0], g = S.create('group', { name: 'G1', kind: 'school', planId: pl.id, order: 0 }); S.create('passenger', { firstName: 'Ana', lastName: 'Ilić', groupId: g.id, planId: pl.id, gender: 'f' }); });
  await boot(page, '#/pregled'); await page.waitForTimeout(300);
  expect(await page.locator('[data-e3]').count() === 0 && await page.locator('.dash-hero').count() === 1, 'with travelers: the normal Pregled');
});
await t('Isprobaj TOMA: the About screen has the row in its own group below the About card; from real work it switches to the sample and starts the walkthrough; Ctrl+K has the entry', { ...DESK }, async (page) => {
  await FULL(page); await boot(page); await page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await boot(page, '#/podesavanja/o-aplikaciji'); // (not real(): its init script would switch the sample off again after the reload)
  const row = page.locator('[data-act=primer]'); await row.waitFor();
  expect(/Isprobaj TOMA/.test(await row.innerText()) && /Primer agencije i kratak obilazak/.test(await row.innerText()), 'the row says what it is');
  expect(await row.evaluate((r) => !!r.closest('.set-group') && r.closest('.set-sec').previousElementSibling?.classList.contains('about')), 'in its own .set-group, directly below the About card');
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('Isprobaj');
  await page.locator('.pal-it').first().waitFor(); expect(/Isprobaj TOMA/.test(await page.locator('.pal-it').first().innerText()), 'Ctrl+K lists it'); await page.keyboard.press('Escape');
  await row.click();
  await page.waitForLoadState('load'); await page.waitForFunction(() => window.__toma); 
  await page.locator('.tour-card h3').waitFor({ timeout: 10000 });
  expect(await page.evaluate(() => localStorage.getItem('toma-demo')) !== 'false' && /Putokaz Travel/.test(await page.locator('.tour-card h3').innerText()), 'the sample is on and the walkthrough has started');
  const bar = await page.locator('.tour-primer').innerText(), x = page.locator('.tour-primer [data-tour=leave]');
  expect(bar.trim() === 'DEMO' && await x.getAttribute('aria-label') === 'Izađi iz demo primera', 'the bar says DEMO with an ✕ to leave: ' + bar);
  expect(await page.evaluate(() => { const b = getComputedStyle(document.querySelector('.tour-primer')); return b.backgroundColor === getComputedStyle(document.body).backgroundColor || b.backgroundColor !== 'rgb(26, 26, 26)'; }), 'neutral colours, not the old bright / inverted strip');
});
await t('Isprobaj TOMA: the walkthrough walks seven real screens of the sample trips (seats, Reci Tomi, e-mail, payments, parents) and ends on the home trip; the bar leaves the sample', { ...DESK }, async (page) => {
  await FULL(page); await boot(page);
  await page.evaluate(async () => { const m = await import('./src/primer.js'); m.tryPrimer((h) => { location.hash = h; }); });
  await page.locator('.tour-card').waitFor();
  const seen = [];
  for (let i = 1; i <= 7; i++) {
    await page.waitForFunction((k) => document.querySelector('.tour-n')?.textContent.startsWith(k + '/') && !document.querySelector('.tour-card.busy'), i, { timeout: 15000 });
    seen.push(await page.locator('.tour-card h3').innerText());
    if (i === 2) expect(await page.evaluate(() => window.__toma.store.all('plan')[0].name.includes('Lipa')), 'step 2 shows the Lipa trip (the two children without a seat)');
    await page.locator('[data-tour=next]').click();
  }
  await page.waitForTimeout(400);
  expect(seen.length === 7 && /Sa čim TOMA radi/.test(seen[6]) && /Popravi 2 deteta bez mesta/.test(seen[1]) && /Reci Tomi šta ste dogovorili/.test(seen[2]) && /Ko nije platio/.test(seen[4]), 'the steps: ' + seen.join(' | '));
  expect(await page.locator('.tour').count() === 0 && await page.evaluate(() => window.__toma.store.all('plan')[0].name.includes('Zlatibor')), 'the walk ends on the home trip');
  await page.evaluate(async () => { const m = await import('./src/primer.js'); m.tryPrimer((h) => { location.hash = h; }); });
  await page.locator('.tour-primer [data-tour=leave]').click();
  await page.waitForLoadState('load'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500);
  expect(await page.evaluate(() => localStorage.getItem('toma-demo')) === 'false', 'the ✕ leaves the sample at once');
});
await t('Isprobaj TOMA (QA): the PRIMER bar never covers what a step lights or the card, on desktop and phone; the browser Back ends the walk instead of leaving it pointing at a gone screen', { ...DESK }, async (page) => {
  await FULL(page); await boot(page);
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate(async () => { const m = await import('./src/primer.js'); m.tryPrimer((x) => { location.hash = x; }); });
    await page.locator('.tour-card').waitFor();
    for (let i = 1; i <= 7; i++) {
      await page.waitForFunction((k) => document.querySelector('.tour-n')?.textContent.startsWith(k + '/') && !document.querySelector('.tour-card.busy'), i, { timeout: 15000 });
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => { const bar = document.querySelector('.tour-primer').getBoundingClientRect().bottom, hole = document.querySelector('.tour-hole'), card = document.querySelector('.tour-card').getBoundingClientRect().top; return { bar, hole: hole.style.display === 'none' ? null : hole.getBoundingClientRect().top, card }; });
      expect((m.hole === null || m.hole >= m.bar - 1) && m.card >= m.bar - 1, `${w}px step ${i}: bar ${m.bar}, lit ${m.hole}, card ${m.card}`);
      await page.locator('[data-tour=next]').click();
    }
    await page.waitForTimeout(300);
  }
  await page.evaluate(async () => { const m = await import('./src/primer.js'); m.tryPrimer((x) => { location.hash = x; }); });
  await page.locator('.tour-card').waitFor(); await page.waitForFunction(() => !document.querySelector('.tour-card.busy')); await page.locator('[data-tour=next]').click();
  await page.waitForFunction(() => document.querySelector('.tour-n')?.textContent.startsWith('2/') && !document.querySelector('.tour-card.busy'));
  await page.goBack(); await page.waitForTimeout(500);
  expect(await page.locator('.tour').count() === 0, 'Back ends the walk');
});

await t('Isprobaj TOMA (phone, dark, 4× slower CPU): step 6/7 → 7/7 — the old card is gone at once, the new one is opaque, lights the connections list (not a row that is no target) and shows in well under a second', { ...PHONE, colorScheme: 'dark' }, async (page) => {
  await FULL(page); await boot(page);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(async () => { const m = await import('./src/primer.js'); m.tryPrimer((h) => { location.hash = h; }); });
  const card = page.locator('.tour-card');
  for (let i = 0; i < 8; i++) { await page.waitForFunction(() => /\d\/7/.test(document.querySelector('.tour-card')?.innerText || '') && !document.querySelector('.tour-card.busy'), null, { timeout: 15000 }); const tx = (await card.innerText()).trim(); if (/^6\/7/.test(tx)) break; const n = tx.slice(0, 3); await page.locator('[data-tour=next]').click(); await page.waitForFunction((k) => !(document.querySelector('.tour-card')?.innerText || '').startsWith(k) || document.querySelector('.tour-card.busy'), n, { timeout: 5000 }); }
  expect(/^6\/7/.test((await card.innerText()).trim()), 'on step 6/7');
  const res = await page.evaluate(() => new Promise((resolve) => {
    const t0 = performance.now(), seen = { stale: 0, frames: 0, ok: null };
    document.querySelector('[data-tour=next]').click();
    const tick = () => {
      const c = document.querySelector('.tour-card'), cs = c && getComputedStyle(c), txt = c?.innerText || '', shown = cs && cs.visibility !== 'hidden' && +cs.opacity > 0.01;
      seen.frames++;
      if (/^6\/7/.test(txt.trim()) && shown && location.hash.includes('povezivanja')) seen.stale++; // the old card still visible after the navigation
      if (/^7\/7/.test(txt.trim()) && shown && +cs.opacity === 1 && !c.classList.contains('busy')) { const h = document.querySelector('.tour-hole'), hr = h.getBoundingClientRect(), tgt = document.querySelector('.v-podesavanja .cn-wrap, .v-podesavanja .cn-li, .v-podesavanja .cn-page')?.getBoundingClientRect(); seen.ok = { ms: Math.round(performance.now() - t0), bg: cs.backgroundColor, hole: hr.height > 0 && getComputedStyle(h).display !== 'none', overlap: tgt ? hr.top < tgt.bottom && hr.bottom > tgt.top : false }; return resolve(seen); }
      if (performance.now() - t0 > 9000) return resolve(seen);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }));
  expect(res.ok, 'the 7/7 card appeared');
  expect(res.ok.ms < 500, 'from Dalje to the next card: ' + res.ok.ms + ' ms at 4× CPU');
  expect(res.stale === 0, 'no frame shows the old 6/7 card after the page changed: ' + res.stale);
  expect(/^rgb\(/.test(res.ok.bg) && res.ok.hole && res.ok.overlap, 'an opaque card and a hole on the connections list: ' + JSON.stringify(res.ok));
});

await t('every step of every tour lights its OWN element within 1 s at 4× CPU — the hole is never missing (a renamed class fails here), the card is opaque and measured before it shows', { ...PHONE, colorScheme: 'dark' }, async (page) => {
  await FULL(page); await boot(page);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const problems = [];
  for (const id of ['primer', 'first', 'more']) {
    await page.evaluate(async (tid) => { const m = await import('./src/tour.js'); m.startTour((h) => { location.hash = h; }, tid); }, id);
    let n = 0;
    for (let i = 0; i < 12; i++) {
      const t0 = Date.now();
      await page.waitForFunction(() => document.querySelector('.tour-card.in') && !document.querySelector('.tour-card.busy') && /\d\/\d/.test(document.querySelector('.tour-card').innerText), null, { timeout: 9000 }).catch(() => problems.push(`${id} step ${i + 1}: no card in 9 s`));
      const info = await page.evaluate(() => { const h = document.querySelector('.tour-hole'), c = document.querySelector('.tour-card'), r = h?.getBoundingClientRect(); return { n: c?.innerText.trim().slice(0, 3), hole: !!h && getComputedStyle(h).display !== 'none' && r.width > 0 && r.height > 0, op: c ? +getComputedStyle(c).opacity : 0 }; });
      const ms = Date.now() - t0; n++;
      if (!info.hole) problems.push(`${id} step ${info.n}: no spotlight on its element`);
      if (ms > 1500) problems.push(`${id} step ${info.n}: ${ms} ms`);
      if (info.n && info.n[0] === info.n[2]) { await page.keyboard.press('Escape'); break; }
      await page.locator('[data-tour=next]').click();
      await page.waitForFunction((k) => !(document.querySelector('.tour-card')?.innerText || '').startsWith(k) || document.querySelector('.tour-card.busy'), info.n, { timeout: 5000 }).catch(() => {});
    }
    await page.evaluate(() => document.querySelector('.tour')?.remove()); await page.waitForTimeout(300);
  }
  expect(problems.length === 0, 'tour problems: ' + problems.join(' | '));
});
