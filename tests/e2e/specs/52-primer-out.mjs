// A text that leaves TOMA from the SAMPLE starts with "PRIMER — " (parent message, payment reminder, consent, links to a chat app); in a real space it never does.
import { t, expect, srv, DESK } from '../lib.mjs';

const copyFrom = async (page) => {
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('.gd-acts .btn:has-text("Poruke")').first().click(); await page.locator('.sheet textarea').waitFor();
  await page.locator('.sheet-f .btn.primary').click(); await page.waitForTimeout(300);
  return page.evaluate(() => navigator.clipboard.readText());
};
await t('sample: a copied parent message starts with "PRIMER —" and the chat-app links carry it; a real space is never marked', { ...DESK }, async (page, ctx) => {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(srv.base + '#/grupe'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  const sample = await copyFrom(page);
  expect(/^PRIMER — /.test(sample) && sample.length > 40, 'sample copy: ' + sample.slice(0, 60));
  const link = await page.evaluate(async () => { const m = await import('./src/links.js'), d = await import('./src/demomark.js'); return m.sendLinks(d.markOut('Poštovani roditelji'), '').viber; });
  expect(/PRIMER/.test(decodeURIComponent(link)), 'the Viber link carries the mark: ' + link);
  await page.evaluate(() => localStorage.setItem('toma-demo', 'false')); await page.reload(); await page.waitForTimeout(500);
  const real = await page.evaluate(async () => { const d = await import('./src/demomark.js'); return d.markOut('Poštovani roditelji'); });
  expect(real === 'Poštovani roditelji', 'a real space: unchanged (' + real + ')');
});
