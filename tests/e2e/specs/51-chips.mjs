// Sobe: the group filter chip of a company group names the KIND, not a sample company (it said "Nordtek" for every agency's company groups)
import { t, expect, srv, DESK } from '../lib.mjs';

await t('Sobe: a company group\'s filter chip says its kind ("Kompanija"), not the sample company "Nordtek", even after the group is renamed', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/sobe'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  await page.evaluate(() => window.__toma.store.update('group', 'grp_nord', { name: 'Moja firma d.o.o. — team building' }));
  await page.goto(srv.base + '#/sobe'); await page.locator('[data-gf=grp_nord]').waitFor();
  const txt = (await page.locator('[data-gf=grp_nord]').innerText()).trim();
  const want = await page.evaluate(async () => (await import('./src/i18n.js')).t('group.kind.company'));
  expect(txt === want && !/Nordtek/i.test(txt), `chip “${txt}” (wanted “${want}”)`);
});
