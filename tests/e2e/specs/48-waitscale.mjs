// Harness: in the parallel batch every explicit wait limit is stretched (lib.mjs WAIT_SCALE, default x2.5); sequential and serial runs keep the exact limits.
import { t, expect, PHASE } from '../lib.mjs';

await t('harness: an explicit wait limit is stretched in the parallel batch and exact everywhere else', {}, async (page) => {
  await page.goto('about:blank');
  const a = Date.now(); await page.locator('#never-there').waitFor({ timeout: 1000 }).then(() => { throw new Error('appeared'); }, () => {}); const loc = Date.now() - a;
  const b = Date.now(); await page.waitForFunction(() => false, null, { timeout: 1000 }).then(() => { throw new Error('true'); }, () => {}); const fn = Date.now() - b;
  const want = PHASE === 'parallel' ? 2400 : 900; // 1000 ms limit x 2.5 in the parallel batch
  expect(loc >= want && fn >= want, `limit of 1000 ms lasted ${loc} / ${fn} ms, expected at least ${want} (phase ${PHASE})`);
  if (PHASE !== 'parallel') expect(loc < 1900 && fn < 1900, `not stretched outside the parallel batch: ${loc} / ${fn} ms`);
});
