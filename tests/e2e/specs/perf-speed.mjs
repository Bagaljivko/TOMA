// Speed gate (user, 2026-12-02: "always run fast and smooth no matter how good or bad the device ... It can't be slow or buggy ever"): the BUILT copy on a phone profile (390x844) with the CPU slowed
// 4x (the gate) and 6x (recorded; becomes a gate in the speed release). Medians of 3 runs, NO retries; a budget over its limit fails the release. Budgets: tests/e2e/perf-budgets.json, numbers: perf-ledger.json.
// These tests are tagged serial: they run alone, after the parallel batch (a busy machine would make every number wrong).
import { t, expect, srv } from '../lib.mjs';
import { PHONE, RUNS, median, phonePage, slow, bootMs, settle, readyAfter, watchEvents, tapMs, judge, record } from '../perf-lib.mjs';

const verdict = (rows) => { const bad = rows.filter((r) => !r.ok); return { bad, text: rows.map((r) => `${r.name} ${r.value}${r.max != null ? ` (max ${r.max}${r.record_only ? ', recorded only' : ''})` : ''}`).join(' · ') }; };

await t('speed gate: a tap answers < 100 ms, a sheet opens < 150 ms, a tab switch stays under its budget (4× CPU; 6× recorded) — medians of 3', { ...PHONE, serial: true, builtOnly: true }, async (page0, ctx0) => {
  const rows = [], entry = { test: 'interactions' };
  for (const rate of [4, 6]) {
    const tab = [], sheet = [], tap = [], detail = [];
    for (let i = 0; i < RUNS; i++) {
      const { ctx, page } = await phonePage();
      await page.goto(srv.base); await bootMs(page); await page.locator('.v-pregled .dash-hero').waitFor(); await slow(ctx, page, rate);
      await watchEvents(page); await settle(page);
      const worst = [], names = [];
      for (const [nav, view] of [['grupe', '.v-grupe .vh h1'], ['rute', '.v-rute .vh h1'], ['pregled', '.v-pregled .dash-hero'], ['sobe', '.v-sobe .vh h1']]) {
        const t0 = await page.evaluate(() => performance.now()), ready = readyAfter(page, view);
        await page.locator(`[data-nav=${nav}]:visible`).first().click(); worst.push(Math.round((await ready) - t0)); names.push(nav); await settle(page);
      }
      tab.push(Math.max(...worst)); detail.push(Object.fromEntries(names.map((n, k) => [n, worst[k]])));
      await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('[data-act=guideLink]').waitFor(); await settle(page);
      const t0 = await page.evaluate(() => performance.now()), ready = readyAfter(page, '.gl-sheet');
      await page.locator('[data-act=guideLink]').click(); sheet.push(Math.round((await ready) - t0));
      tap.push(await tapMs(page)); await ctx.close();
    }
    rows.push(judge(`tab_switch_ms_${rate}x`, median(tab)), judge(`sheet_open_ms_${rate}x`, median(sheet)));
    if (rate === 4) rows.push(judge('tap_ms_4x', median(tap)));
    Object.assign(entry, { [`tab_switch_ms_${rate}x`]: median(tab), [`tab_runs_${rate}x`]: tab, [`tab_detail_${rate}x`]: detail, [`sheet_open_ms_${rate}x`]: median(sheet), [`tap_ms_${rate}x`]: median(tap) });
  }
  record(entry); const v = verdict(rows);
  expect(!v.bad.length, 'over budget — ' + v.bad.map((r) => `${r.name} ${r.value} > ${r.max}`).join('; ') + ' | all: ' + v.text);
});

await t('speed gate: scrolling a 150-traveler group — no long task over 50 ms and at most 5% dropped frames at 4× CPU (6× recorded) — medians of 3', { ...PHONE, serial: true, builtOnly: true }, async () => {
  const rows = [], entry = { test: 'scroll' };
  for (const rate of [4, 6]) {
    const lt = [], drop = [];
    for (let i = 0; i < RUNS; i++) {
      const { ctx, page } = await phonePage();
      await page.goto(srv.base + '#/grupe'); await bootMs(page); await page.waitForFunction(() => window.__toma?.store.all('passenger').length > 40);
      const gid = await page.evaluate(() => { const S = window.__toma.store, g = S.all('group').sort((a, b) => S.all('passenger', (p) => p.groupId === b.id).length - S.all('passenger', (p) => p.groupId === a.id).length)[0]; const have = S.all('passenger', (p) => p.groupId === g.id).length; for (let k = have; k < 150; k++) S.create('passenger', { firstName: 'Putnik' + k, lastName: 'Probni' + k, groupId: g.id, age: 30 + (k % 40), gender: k % 2 ? 'M' : 'F' }); return g.id; });
      await page.goto(srv.base + '#/grupe/' + gid); await page.locator('.prow').first().waitFor(); await slow(ctx, page, rate); await watchEvents(page);
      await page.evaluate(() => (document.querySelector('.pane-scroll:has(.prow)') || [...document.querySelectorAll('.pane-scroll')].find((x) => x.scrollHeight > x.clientHeight + 200)).setAttribute('data-fps-el', ''));
      const r = await page.evaluate(() => new Promise((done) => { const el = document.querySelector('[data-fps-el]'), max = el.scrollHeight - el.clientHeight; window.__lt.length = 0; let frames = 0, slowF = 0, last = performance.now(); const t0 = last, dur = 2500; const step = (now) => { frames++; if (frames > 1 && now - last > 34) slowF++; last = now; const k = Math.min(1, (now - t0) / dur); el.scrollTop = max * k; if (k < 1) requestAnimationFrame(step); else done({ frames, slow: slowF, scrolled: Math.round(el.scrollTop) }); }; requestAnimationFrame(step); }));
      expect(r.scrolled > 100, 'the list really scrolled: ' + JSON.stringify(r));
      lt.push(Math.max(0, ...(await page.evaluate(() => window.__lt)))); drop.push(Math.round((r.slow / r.frames) * 1000) / 10); await ctx.close();
    }
    rows.push(judge(`scroll_longtask_ms_${rate}x`, median(lt)), judge(`scroll_dropped_pct_${rate}x`, median(drop)));
    Object.assign(entry, { [`scroll_longtask_ms_${rate}x`]: median(lt), [`scroll_dropped_pct_${rate}x`]: median(drop), [`scroll_runs_${rate}x`]: { lt, drop } });
  }
  record(entry); const v = verdict(rows);
  expect(!v.bad.length, 'over budget — ' + v.bad.map((r) => `${r.name} ${r.value} > ${r.max}`).join('; ') + ' | all: ' + v.text);
});

await t('speed gate: a repeat visit is ready < 1.2 s at 4× CPU on Fast 3G; the first visit (nothing cached) is recorded — medians of 3', { ...PHONE, serial: true, builtOnly: true }, async () => {
  const rows = [], entry = { test: 'start' };
  for (const [name, net] of [['cold_start_ms_4x_fastnet', false], ['cold_start_ms_4x_fast3g', true]]) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) { const { ctx, page } = await phonePage({ rate: 4, net }); await page.goto(srv.base, { waitUntil: 'commit' }); runs.push(Math.round(await bootMs(page))); await ctx.close(); }
    rows.push(judge(name, median(runs))); entry[name] = median(runs); entry[name + '_runs'] = runs;
  }
  { // a repeat visit: the service worker's cache is full
    const ctx = await (await import('../lib.mjs')).browser.newContext({ ...PHONE, serviceWorkers: 'allow' });
    await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
    const page = await ctx.newPage(); await page.goto(srv.base); await page.waitForFunction(() => navigator.serviceWorker.controller && window.__tomaBoot?.done, null, { timeout: 60000 });
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 562.5, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
    const runs = []; for (let i = 0; i < RUNS; i++) { await page.goto('about:blank'); await page.goto(srv.base, { waitUntil: 'commit' }); runs.push(Math.round(await bootMs(page))); }
    rows.push(judge('warm_start_ms_4x_fast3g', median(runs))); entry.warm_start_ms_4x_fast3g = median(runs); entry.warm_runs = runs; await ctx.close();
  }
  record(entry); const v = verdict(rows);
  expect(!v.bad.length, 'over budget — ' + v.bad.map((r) => `${r.name} ${r.value} > ${r.max}`).join('; ') + ' | all: ' + v.text);
});


await t('speed gate: the Isprobaj TOMA walkthrough — from Dalje to the next card shown takes under 500 ms at 4× CPU on a phone (the slowest of the 6 step changes per run, median of 3)', { ...PHONE, serial: true, builtOnly: true }, async () => {
  const runs = [], perStep = [];
  for (let i = 0; i < RUNS; i++) {
    const { ctx, page } = await phonePage();
    await page.addInitScript(() => { localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); });
    await page.goto(srv.base + '#/pregled'); await bootMs(page); await page.waitForFunction(() => window.__toma); await settle(page); await slow(ctx, page, 4);
    await page.evaluate(async () => { const m = await import('./src/primer.js'); m.tryPrimer((h) => { location.hash = h; }); });
    const steps = [];
    for (let k = 1; k <= 6; k++) {
      await page.waitForFunction((n) => { const m = /^(\d)\/7/.exec((document.querySelector('.tour-card')?.innerText || '').trim()); return m && +m[1] === n && !document.querySelector('.tour-card.busy'); }, k, { timeout: 15000 });
      steps.push(await page.evaluate(() => new Promise((resolve) => {
        const idx = () => { const m = /^(\d)\/7/.exec((document.querySelector('.tour-card')?.innerText || '').trim()); return m ? +m[1] : 0; };
        const from = idx(), t0 = performance.now();
        document.querySelector('[data-tour=next]').click();
        const tick = () => { const c = document.querySelector('.tour-card'), cs = c && getComputedStyle(c); if (c && idx() === from + 1 && cs.visibility !== 'hidden' && +cs.opacity === 1 && !c.classList.contains('busy')) return resolve(Math.round(performance.now() - t0)); if (performance.now() - t0 > 9000) return resolve(9999); requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      })));
    }
    runs.push(Math.max(...steps)); perStep.push(steps); await ctx.close();
  }
  const rows = [judge('walkthrough_step_ms_4x', median(runs))]; record({ test: 'walkthrough', walkthrough_step_ms_4x: median(runs), walkthrough_runs: runs, walkthrough_steps_ms: perStep });
  const v = verdict(rows);
  expect(!v.bad.length, 'over budget — ' + v.bad.map((r) => `${r.name} ${r.value} > ${r.max}`).join('; ') + ' | all: ' + v.text);
});
