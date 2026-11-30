// Smoother on 120 Hz screens (plan P7): long lists are drawn only where visible, and the app still scrolls at full speed on a slow phone.
// A real 120 Hz screen cannot be emulated in a headless browser (it paints at 60) — that check stays with a real device; here the checks are
// the cheap-to-draw rules (tests/smooth.test.mjs) and the slow-phone scroll speed.
/* eslint-disable no-unused-vars */
import { t, expect, srv, PHONE, DESK } from '../lib.mjs';

await t('smooth (P7): a 42-traveler list skips drawing the rows that are off screen, and still scrolls at ≥55 fps on a 6× slower phone', { ...PHONE }, async (page, ctx) => {
  await page.goto(srv.base + '#/grupe'); await page.waitForFunction(() => window.__toma?.store.all('passenger').length > 40);
  const gid = await page.evaluate(() => { const S = window.__toma.store; return S.all('group').map((g) => [g.id, S.all('passenger', (p) => p.groupId === g.id).length]).sort((a, b) => b[1] - a[1])[0][0]; });
  await page.goto(srv.base + '#/grupe/' + gid); await page.locator('.prow').first().waitFor();
  const r = await page.evaluate(() => { const rows = [...document.querySelectorAll('.prow')]; return { n: rows.length, skipped: rows.filter((x) => x.firstElementChild && !x.firstElementChild.checkVisibility({ contentVisibilityAuto: true })).length, style: getComputedStyle(rows[0]).contentVisibility }; });
  expect(r.n >= 30 && r.style === 'auto' && r.skipped > 10, 'rows off screen are not drawn: ' + JSON.stringify(r));
  const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  const measure = () => page.evaluate(async () => {
    const el = document.querySelector('.pane-scroll:has(.prow)') || [...document.querySelectorAll('.pane-scroll')].find((x) => x.scrollHeight > x.clientHeight + 200);
    const max = el.scrollHeight - el.clientHeight, dur = 1500; let frames = 0, slow = 0, last = performance.now(); const t0 = last;
    await new Promise((done) => { const step = (now) => { frames++; if (now - last > 34) slow++; last = now; const k = Math.min(1, (now - t0) / dur); el.scrollTop = max * k; if (k < 1) requestAnimationFrame(step); else done(); }; requestAnimationFrame(step); });
    return { fps: Math.round(frames / (dur / 1000)), slow, scrolled: Math.round(el.scrollTop) };
  });
  // up to three attempts: the check is about what the page CAN do, and a second of CPU contention from parallel test browsers is not the page's fault
  let res = await measure();
  for (let k = 0; k < 2 && !(res.scrolled > 100 && res.fps >= 55 && res.slow <= 2); k++) { await page.evaluate(() => { document.querySelector('.pane-scroll:has(.prow)')?.scrollTo(0, 0); }); await page.waitForTimeout(600); res = await measure(); }
  expect(res.scrolled > 100 && res.fps >= 55 && res.slow <= 2, 'scroll on a 6× slower phone (best of 3): ' + JSON.stringify(res));
  // the row you tap is still the row you get after scrolling a long way (the skipped rows keep their place)
  const hit = await page.evaluate(() => { const rows = [...document.querySelectorAll('.prow')]; const last = rows.at(-1); last.scrollIntoView({ block: 'center' }); const r = last.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!top?.closest('.prow') && top.closest('.prow') === last; });
  expect(hit, 'a row scrolled into view is where it should be');
});

await t('smooth (P7): skipping rows never clips what belongs to a row — a button\'s focus ring (4 px outside the button) stays inside its row, on every list that is skipped', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/rute'); await page.waitForFunction(() => window.__toma?.store.all('route').length);
  await page.evaluate(() => { const S = window.__toma.store; S.create('task', { title: 'Zadatak', source: 'manual' }); S.create('note', { kind: 'call', text: 'beleška', at: 1 }); });
  await page.waitForTimeout(400);
  const clipped = () => page.evaluate(() => {
    const out = [];
    for (const row of document.querySelectorAll('.prow, .stop, .vcard, .nt-row, .tell-row, .pay-row, .tix-row')) {
      if (getComputedStyle(row).contentVisibility !== 'auto') continue; // only rows that are really skipped can clip
      const r = row.getBoundingClientRect();
      for (const el of row.querySelectorAll('button, a, input, select')) {
        const b = el.getBoundingClientRect();
        if (b.width && (b.left - 4 < r.left - 0.5 || b.right + 4 > r.right + 0.5 || b.top - 4 < r.top - 0.5 || b.bottom + 4 > r.bottom + 0.5)) out.push(`${row.className.split(' ')[0]} > ${el.className || el.tagName}`);
      }
    }
    return [...new Set(out)];
  });
  const found = [];
  for (const hash of ['#/rute', '#/grupe', '#/pregled']) { await page.goto(srv.base + hash); await page.waitForTimeout(500); found.push(...await clipped()); }
  await page.evaluate(async () => { const N = await import('./src/views/notesui.js'); N.notesSheet({}); });
  await page.waitForTimeout(300); found.push(...await clipped());
  expect(found.length === 0, 'focus rings that would be cut by a skipped row: ' + JSON.stringify([...new Set(found)]));
});
