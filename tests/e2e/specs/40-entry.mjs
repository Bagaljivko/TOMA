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
  expect(/Ispričaj šta ste dogovorili — Toma beleži i sređuje dalje/.test(txt) && /Isprobaj TOMU/.test(txt) && !/Snimi/.test(txt), 'the rows below, Reci Tomi with the agreed wording');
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
  expect(/Isprobaj TOMU/.test(await row.innerText()) && /Primer agencije i kratak obilazak/.test(await row.innerText()), 'the row says what it is');
  expect(await row.evaluate((r) => !!r.closest('.set-group') && r.closest('.set-sec').previousElementSibling?.classList.contains('about')), 'in its own .set-group, directly below the About card');
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('Isprobaj');
  await page.locator('.pal-it').first().waitFor(); expect(/Isprobaj TOMU/.test(await page.locator('.pal-it').first().innerText()), 'Ctrl+K lists it'); await page.keyboard.press('Escape');
  await row.click();
  await page.waitForLoadState('load'); await page.waitForFunction(() => window.__toma); 
  await page.locator('.tour-card h3').waitFor({ timeout: 5000 });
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
    await page.waitForFunction((k) => document.querySelector('.tour-n')?.textContent.startsWith(k + '/') && !document.querySelector('.tour-card.busy'), i, { timeout: 3000 });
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
      await page.waitForFunction((k) => document.querySelector('.tour-n')?.textContent.startsWith(k + '/') && !document.querySelector('.tour-card.busy'), i, { timeout: 3000 });
      await page.waitForTimeout(150);
      const m = await page.evaluate(() => { const bar = document.querySelector('.tour-primer').getBoundingClientRect().bottom, hole = document.querySelector('.tour-hole'), card = document.querySelector('.tour-card').getBoundingClientRect().top; return { bar, hole: hole.style.display === 'none' ? null : hole.getBoundingClientRect().top, card }; });
      expect(m.hole !== null && m.hole >= m.bar - 1 && m.card >= m.bar - 1, `${w}px step ${i}: bar ${m.bar}, lit ${m.hole}, card ${m.card}`);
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

await t('Isprobaj TOMA (phone, dark, 4× slower CPU): step 6/7 → 7/7 — the old card is gone at once, the new one is opaque, lights the connections list (not a row that is no target) and shows in well under a second', { ...PHONE, colorScheme: 'dark', serial: true }, async (page) => {
  await FULL(page); await boot(page);
  const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await page.evaluate(async () => { const m = await import('./src/primer.js'); m.tryPrimer((h) => { location.hash = h; }); });
  const card = page.locator('.tour-card');
  for (let i = 0; i < 8; i++) { await page.waitForFunction(() => /\d\/7/.test(document.querySelector('.tour-card')?.innerText || '') && !document.querySelector('.tour-card.busy'), null, { timeout: 3000 }); const tx = (await card.innerText()).trim(); if (/^6\/7/.test(tx)) break; const n = tx.slice(0, 3); await page.locator('[data-tour=next]').click(); await page.waitForFunction((k) => !(document.querySelector('.tour-card')?.innerText || '').startsWith(k) || document.querySelector('.tour-card.busy'), n, { timeout: 5000 }); }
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

// Every tour, every step, on a phone (dark) and a desktop (light), both with the CPU 4× slower: the card shows within 1 s of Dalje, the hole sits on the step's OWN target,
// the old card never shows after the screen changed, Back works, Preskoči / Esc end the tour. (A renamed class used to wait 6 s for nothing and the test accepted it.)
for (const [label, ctxOpts] of [['phone 390×844 dark', { ...PHONE, colorScheme: 'dark' }], ['desktop 1440×900 light', { ...DESK, colorScheme: 'light' }]]) {
  await t(`every step of every tour (first, more, primer) — ${label}, 4× CPU: card < 1 s, spotlight on its own target, no stale card, Back and Preskoči work`, { ...ctxOpts, serial: true }, async (page) => { // timing at 4× CPU: alone, not next to three other workers
    await FULL(page); await boot(page);
    const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const problems = [];
    for (const id of ['primer', 'first', 'more']) {
      const steps = await page.evaluate(async (tid) => { const m = await import('./src/tour.js'); const st = m.tourSteps(tid); m.startTour((h) => { location.hash = h; }, tid); return st; }, id);
      const total = steps.length;
      for (let i = 0; i < total; i++) {
        const label2 = `${id} ${i + 1}/${total}`;
        const res = await page.evaluate(({ i, total, sels, up }) => new Promise((resolve) => {
          const t0 = performance.now(), h0 = location.hash, seen = { stale: 0 };
          const num = () => (document.querySelector('.tour-card')?.innerText || '').trim().slice(0, 3);
          const want = `${i + 1}/${total}`;
          if (i > 0) document.querySelector('[data-tour=next]').click();
          const tick = () => {
            const c = document.querySelector('.tour-card'), cs = c && getComputedStyle(c), shown = cs && cs.visibility !== 'hidden' && +cs.opacity > 0.01;
            if (i > 0 && shown && num() === `${i}/${total}` && location.hash !== h0) seen.stale++;
            if (c && num() === want && !c.classList.contains('busy') && c.classList.contains('in') && +cs.opacity === 1) {
              const hole = document.querySelector('.tour-hole'), hr = hole.getBoundingClientRect(), on = getComputedStyle(hole).display !== 'none' && hr.width > 0 && hr.height > 0;
              let tgt = null; for (const q of sels) { const el = [...document.querySelectorAll(q)].find((e) => e.getClientRects().length); if (el) { tgt = up ? el.closest(up) || el : el; break; } }
              const tr = tgt?.getBoundingClientRect();
              return resolve({ ms: Math.round(performance.now() - t0), on, own: !!tr && hr.top < tr.bottom + 2 && hr.bottom > tr.top - 2 && hr.left < tr.right + 2 && hr.right > tr.left - 2, stale: seen.stale, bg: cs.backgroundColor });
            }
            if (performance.now() - t0 > 6000) return resolve({ ms: 6000, on: false, own: false, stale: seen.stale, timeout: true });
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }), { i, total, sels: steps[i].sel, up: steps[i].up });
        if (i > 0 && res.ms > 1000) problems.push(`${label2}: ${res.ms} ms after Dalje`);
        if (i === 0 && res.timeout) problems.push(`${label2}: no card`);
        if (!res.on) problems.push(`${label2}: no spotlight`); else if (!res.own) problems.push(`${label2}: spotlight not on its own target`);
        if (res.stale) problems.push(`${label2}: the old card showed after the screen changed`);
        if (/rgba\(.*,\s*0\)/.test(res.bg || '')) problems.push(`${label2}: card not opaque`);
        if (i === 2 && total > 3) { // Back works: one step back, then forward again
          await page.locator('[data-tour=back]').click();
          await page.waitForFunction((k) => document.querySelector('.tour-card:not(.busy)')?.innerText.trim().startsWith(k), `${i}/${total}`, { timeout: 3000 }).catch(() => problems.push(`${label2}: Back did not go to ${i}/${total}`));
          await page.locator('[data-tour=next]').click();
          await page.waitForFunction((k) => document.querySelector('.tour-card:not(.busy)')?.innerText.trim().startsWith(k), `${i + 1}/${total}`, { timeout: 3000 }).catch(() => problems.push(`${label2}: Dalje after Back did not return`));
        }
      }
      // Preskoči (the ✕ on the card) ends the walk at any step
      await page.locator('[data-tour=close]').click(); await page.waitForTimeout(350);
      if (await page.locator('.tour').count()) problems.push(`${id}: Preskoči did not end the tour`);
      await page.evaluate(() => document.body.classList.remove('tour-bar'));
    }
    expect(problems.length === 0, 'tour problems: ' + problems.join(' | '));
  });
}

await t('Isprobaj TOMA: from About, from Pregled and from Ctrl+K the walk starts at step 1/7; the ✕ in the walkthrough bar leaves and the real data is untouched', { ...DESK, serial: true }, async (page) => {
  await FULL(page); await boot(page); await page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await page.reload(); await page.waitForFunction(() => window.__toma?.store.allTrips('plan').length); // (a real reload: the store opens the real database)
  await page.evaluate(async () => { window.__toma.store.create('group', { name: 'ZZ-MOJA-GRUPA' }); await window.__toma.store.flushed(); });
  const settle = async () => { await page.waitForLoadState('load'); await page.waitForFunction(() => window.__toma); };
  const atStep1 = async (how) => { await settle(); await page.locator('.tour-card:not(.busy) .tour-n').waitFor({ timeout: 5000 }); const n = (await page.locator('.tour-n').innerText()).trim(); expect(/^1\/7/.test(n), `${how}: the walk starts at 1/7 (got ${n})`); expect(await page.evaluate(() => localStorage.getItem('toma-demo')) !== 'false', `${how}: the sample is on`); };
  const leave = async (how) => {
    await page.locator('.tour-primer [data-tour=leave]').click(); await settle(); await page.waitForTimeout(400);
    expect(await page.evaluate(() => localStorage.getItem('toma-demo')) === 'false', `${how}: the ✕ leaves the sample`);
    expect(await page.evaluate(() => window.__toma.store.allTrips('group').some((g) => g.name === 'ZZ-MOJA-GRUPA')), `${how}: the real data is untouched`);
  };
  await boot(page, '#/podesavanja/o-aplikaciji'); await page.locator('[data-act=primer]:visible').first().click(); await atStep1('About'); await leave('About');
  await boot(page, '#/pregled'); await page.locator('[data-act=primer]:visible').first().click(); await atStep1('Pregled'); await leave('Pregled');
  await boot(page); await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('Isprobaj'); await page.locator('.pal-it').first().waitFor(); await page.keyboard.press('Enter'); await atStep1('Ctrl+K'); await leave('Ctrl+K');
});

await t('E3 (QA): on the empty real Pregled "Isprobaj TOMA" is reachable and nothing is clipped, at 390×844 (light + dark), 390×664, 1024×768 and 1440×700 — rows keep their height, cards equal width, no sideways scroll', { ...PHONE }, async (page) => {
  await real(page);
  await page.locator('[data-e3]').waitFor();
  for (const [w, h, scheme] of [[390, 844, 'light'], [390, 844, 'dark'], [390, 664, 'light'], [1024, 768, 'light'], [1440, 700, 'light']]) {
    await page.emulateMedia({ colorScheme: scheme }); await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(250);
    const m = await page.evaluate(() => { const more = document.querySelector('.e3-more'), vis = [...document.querySelectorAll('.e3 > *')].filter((e) => e.getClientRects().length), ws = vis.map((e) => Math.round(e.getBoundingClientRect().width)); return { fits: more.clientHeight >= more.scrollHeight - 1, rows: [...more.querySelectorAll('.set-row')].map((r) => Math.round(r.getBoundingClientRect().height)), same: Math.max(...ws) - Math.min(...ws) <= 1, wide: Math.max(...ws), over: document.documentElement.scrollWidth - innerWidth, vw: innerWidth }; });
    const tag = `${w}×${h} ${scheme}`;
    expect(m.fits && m.rows.length === 2 && m.rows.every((x) => x >= 44), `${tag}: the two rows keep their height ${JSON.stringify(m.rows)}`);
    expect(m.same && m.wide <= m.vw && m.over <= 0, `${tag}: equal widths, nothing wider than the screen, no sideways scroll ${JSON.stringify(m)}`);
    await page.locator('[data-act=primer]:visible').first().scrollIntoViewIfNeeded();
    expect(await page.locator('[data-act=primer]:visible').first().evaluate((el) => { const r = el.getBoundingClientRect(), p = el.closest('.pane-scroll').getBoundingClientRect(); return r.height >= 44 && r.top >= p.top - 1 && r.bottom <= p.bottom + 1; }), `${tag}: the "Isprobaj TOMA" row can be scrolled into view and tapped`);
  }
});

// ---- QA of v0.65.0: rotate / resize, the first-launch offer, a single DEMO label, a tall list from its top, Preskoči leaves address and screen in agreement ----
const startPrimerWalk = async (page) => { await page.evaluate(async () => { const m = await import('./src/primer.js'); m.tryPrimer((h) => { location.hash = h; }); }); await page.locator('.tour-card.in .tour-n').waitFor({ timeout: 8000 }); };
const goStep = async (page, k) => { for (let i = 1; i < k; i++) { const n = (await page.locator('.tour-n').innerText()).trim(); await page.locator('[data-tour=next]').click(); await page.waitForFunction((x) => !(document.querySelector('.tour-card')?.innerText || '').startsWith(x) && document.querySelector('.tour-card.in:not(.busy)'), n, { timeout: 6000 }); } };
const holeOnTarget = (page, sels, up) => page.evaluate(({ sels, up }) => { const h = document.querySelector('.tour-hole'), hr = h.getBoundingClientRect(); let tgt = null; for (const q of sels) { const el = [...document.querySelectorAll(q)].find((e) => e.getClientRects().length); if (el) { tgt = up ? el.closest(up) || el : el; break; } } const tr = tgt?.getBoundingClientRect(); return getComputedStyle(h).display !== 'none' && !!tr && hr.top < tr.bottom + 2 && hr.bottom > tr.top - 2 && hr.left < tr.right + 2 && hr.right > tr.left - 2; }, { sels, up });

await t('walkthrough (QA): the spotlight stays on its target after a rotation on the group-page steps (primer 4–6) and a resize', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page);
  const steps = await page.evaluate(async () => { const m = await import('./src/tour.js'); return m.tourSteps('primer'); });
  await startPrimerWalk(page);
  const bad = [];
  for (let k = 2; k <= 6; k++) {
    await goStep(page, 2); // one step further each loop
    if (k < 4) continue;
    for (const [w, h] of [[844, 390], [390, 844], [1024, 768], [390, 844]]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForFunction(({ sels, up }) => { const hole = document.querySelector('.tour-hole'); if (!hole || getComputedStyle(hole).display === 'none') return false; const hr = hole.getBoundingClientRect(); let tgt = null; for (const q of sels) { const el = [...document.querySelectorAll(q)].find((e) => e.getClientRects().length); if (el) { tgt = up ? el.closest(up) || el : el; break; } } const tr = tgt?.getBoundingClientRect(); return !!tr && hr.top < tr.bottom + 2 && hr.bottom > tr.top - 2 && hr.left < tr.right + 2 && hr.right > tr.left - 2; }, { sels: steps[k - 1].sel, up: steps[k - 1].up }, { timeout: 2500 }).catch(() => bad.push(`step ${k} at ${w}×${h}`));
    }
  }
  expect(bad.length === 0, 'the hole lost its target: ' + bad.join(' | '));
});

await t('walkthrough (QA): the "Prvi put u TOMA?" offer never sits on top of the sample walk, before or after it, but a plain first launch still shows it', { ...PHONE }, async (page) => {
  await page.addInitScript(() => { try { Object.defineProperty(navigator, 'webdriver', { get: () => false }); } catch { /* ignore */ } localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); localStorage.setItem('toma-intro-seen', '1'); });
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(2800);
  expect(await page.locator('.tour-offer').count() === 1, 'control: a plain first launch shows the offer');
  await page.evaluate(() => localStorage.removeItem('toma-tour-offered')); await page.evaluate(() => document.querySelector('.tour-offer')?.remove());
  await page.reload(); await page.waitForFunction(() => window.__toma);
  await startPrimerWalk(page); await page.waitForTimeout(3200);
  expect(await page.locator('.tour-offer').count() === 0, 'no offer over the walk');
  await page.keyboard.press('Escape'); await page.waitForTimeout(1500);
  expect(await page.locator('.tour-offer').count() === 0 && await page.evaluate(() => localStorage.getItem('toma-tour-offered')) === 'true', 'and none after it: the walk used the offer up');
});

await t('walkthrough (QA): one DEMO label on step 1, a tall list is shown from its top, and Preskoči leaves the address and the screen in agreement', { ...PHONE }, async (page) => {
  await FULL(page); await boot(page);
  await startPrimerWalk(page);
  expect(await page.locator('.dm-frame:visible').count() === 0 && await page.locator('.tour-primer:visible').count() === 1, 'step 1: only the bar says DEMO');
  await goStep(page, 7);
  const top = await page.evaluate(() => { const el = document.querySelector('.v-podesavanja .cn-wrap, .v-podesavanja .cn-li'), r = el.getBoundingClientRect(); return { top: Math.round(r.top), tall: r.height > innerHeight * 0.5, vh: innerHeight }; });
  expect(!top.tall || top.top >= 40 && top.top < top.vh * 0.35, 'a tall list starts near the top: ' + JSON.stringify(top));
  await page.locator('[data-tour=close]').click(); await page.waitForTimeout(500);
  await page.evaluate(() => 0);
  const st = await page.evaluate(() => ({ h: location.hash, title: document.querySelector('.view:not([hidden]) h1')?.textContent || '' }));
  expect(/#\/pregled/.test(st.h), 'after Preskoči the address is Pregled: ' + st.h);
  await page.reload(); await page.waitForFunction(() => window.__toma); await startPrimerWalk(page); await goStep(page, 5);
  await page.locator('[data-tour=close]').click(); await page.waitForTimeout(500);
  const st2 = await page.evaluate(() => ({ h: location.hash, trip: window.__toma.store.currentTrip?.()?.name || window.__toma.store.all('plan')[0]?.name }));
  expect(/#\/pregled/.test(st2.h) && /Zlatibor/.test(st2.trip || ''), 'from step 5 too: the address says Pregled and the trip is Zlatibor: ' + JSON.stringify(st2));
});
