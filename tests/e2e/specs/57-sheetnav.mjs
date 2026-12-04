// QA2-B4 (known, parked by the user): a closed sheet gives its history entry back with an asynchronous history.go(-1); a screen change made while that
// step is in flight is undone by it. Real taps; the order is forced by events, not by a guessed delay: the app's history.go is held until the tab tap
// has changed the screen, then it runs. Listed in tests/e2e/known.mjs — this test reports "known bug" until the app is fixed, then fails until removed.
import { t, expect, PHONE, srv } from '../lib.mjs';
import { finger } from '../finger.mjs';
import { knownBug } from '../known.mjs';

const holdHistoryStepUntilHashChange = (ctx) => ctx.addInitScript(() => {
  const go = history.go.bind(history); let held = null, timer = 0;
  const run = () => { if (held == null) return; const n = held; held = null; clearTimeout(timer); go(n); };
  history.go = (n) => { held = n; timer = setTimeout(run, 2000); window.__tomaStepHeld = true; }; // (a fixed app that never steps back while a screen changes is not held up for long)
  addEventListener('hashchange', () => { if (held != null) setTimeout(run, 0); });
});

await t('a tab tapped while a closed sheet steps back in history still changes the screen (phone, real taps)', { ...PHONE, hasTouch: true }, async (page, ctx) => {
  await holdHistoryStepUntilHashChange(ctx);
  const f = finger(page);
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(400);
  await f.tap(page.locator('[data-act=parents]')); await page.locator('.trv-sheet').waitFor(); await page.waitForTimeout(400);
  await f.tap(page.locator('.sheet [data-close]').first()); await page.locator('.sheet-back').waitFor({ state: 'detached' });
  await page.waitForFunction(() => window.__tomaStepHeld === true, null, { timeout: 3000 }); // the sheet is stepping back now
  await f.tap(page.locator('.nav [data-nav=sobe]'));
  await page.waitForTimeout(1200);
  const at = await page.evaluate(() => location.hash);
  await knownBug('QA2-B4', () => expect(at === '#/sobe', `the tap on Sobe was undone by the sheet's history step: ended on ${at}`), { match: /was undone by the sheet's history step/ });
});
