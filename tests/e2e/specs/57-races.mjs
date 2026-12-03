// Races between a closing sheet and the next step (QA2). A closed sheet gives its history entry back ~80 ms later with history.go(-1) (ui.js navSettle);
// anything that changes the page in that window can be undone or cancelled by it. These tests put the history step exactly into that window —
// by events, not by a guessed delay.
import { t, expect, PHONE, srv } from '../lib.mjs';
import { finger } from '../finger.mjs';
import { knownBug } from '../known.mjs';

/** Puts the page change and the closed sheet's history step in the order a busy phone produces, every time, by events (no guessed delays):
 *  1. the traveler link (CompressionStream) is held until the app asks to step back in history — the link is slow, as on a busy phone;
 *  2. that history step is held until the navigation to the page has STARTED (Navigation API 'navigate'), then runs while it is in flight.
 *  Fallbacks keep a fixed app from being held up: the link comes after 1.5 s anyway, the history step runs after 300 ms anyway. */
const historyStepDuringNavigation = (ctx) => ctx.addInitScript(() => {
  let release; const gate = () => new Promise((r) => { release = r; setTimeout(r, 1500); });
  const C = window.CompressionStream;
  if (C) window.CompressionStream = class extends C { constructor(f) { super(f); const r = this.readable, g = gate(), slow = new TransformStream({ async start() { await g; } }); Object.defineProperty(this, 'readable', { value: r.pipeThrough(slow) }); } };
  const go = history.go.bind(history); let held = null, timer = 0;
  const run = () => { if (held == null) return; const n = held; held = null; clearTimeout(timer); go(n); };
  history.go = (n) => { held = n; timer = setTimeout(run, 300); release?.(); };
  window.navigation?.addEventListener('navigate', (e) => { if (held != null && !e.hashChange) setTimeout(run, 0); });
});

await t('Pogledaj kao roditelj (phone) opens the page however long the link takes — also when it is ready just as the closed sheet steps back in history', { ...PHONE, hasTouch: true }, async (page, ctx) => {
  await historyStepDuringNavigation(ctx);
  const f = finger(page);
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(400);
  await f.tap(page.locator('[data-act=parents]')); await page.locator('.trv-sheet [data-act=preview]').waitFor(); await page.waitForTimeout(500);
  await f.tap(page.locator('.trv-sheet [data-act=preview]'));
  const opened = await page.waitForURL(/v\.html#d=/, { timeout: 6000 }).then(() => true, () => false);
  await knownBug('QA2-B3', () => expect(opened, `the preview did not open (still at ${page.url().replace(srv.base, '')}) — the sheet's Back step cancelled it`), { match: /the preview did not open/ });
});
