// Trip readiness (plan N1): 'Spremnost putovanja' on Pregled — score, critical/warning counts, every item with a fix
// button, re-checked after every change. Replaces 'Šta traži pažnju'.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const expected = (page) => page.evaluate(async () => {
  const H = await import('./src/health.js'), M = await import('./src/model.js'), S = window.__toma.store;
  const items = H.healthItems(H.healthInput({ all: S.all, get: S.get, M }));
  return { items: items.map((i) => i.key), score: H.healthScore(items), bad: items.filter((i) => i.sev === 'bad').length, warn: items.filter((i) => i.sev === 'warn').length };
});

await t('readiness (N1): Pregled shows the score, critical first, a fix button on every item; fixing something re-checks at once', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma);
  const card = page.locator('[data-health]');
  await card.waitFor();
  expect(!(await page.locator('.dash-card h2', { hasText: 'Šta traži pažnju' }).count()), "'Šta traži pažnju' is replaced");
  const want = await expected(page);
  expect((await card.locator('.rd-score b').innerText()).trim() === `${want.score}%`, `score ${await card.locator('.rd-score b').innerText()} vs ${want.score}%`);
  const rows = card.locator('.rd-item');
  expect(await rows.count() === want.items.length, `one row per problem: ${await rows.count()}/${want.items.length}`);
  expect(JSON.stringify(await rows.evaluateAll((r) => r.map((x) => x.dataset.key))) === JSON.stringify(want.items), 'same order as the check (critical first)');
  expect(await card.locator('.rd-item [data-go]').count() === want.items.length, 'every item has a fix button');
  if (want.bad || want.warn) expect(/kritičn|upozorenj/.test(await card.locator('.rd-sum').innerText()), 'counts in the header');
  // fix: give every group a guide → the item goes away and the score rises, without reloading
  if (want.items.includes('h.noGuide')) {
    await page.evaluate(() => { const S = window.__toma.store; const gd = S.all('staff').filter((s) => s.role === 'guide'); S.all('group').filter((g) => !S.get(g.guideId)).forEach((g, i) => S.update(g.id, { guideId: gd[i % gd.length].id })); });
    await page.waitForFunction(() => !document.querySelector('[data-health] .rd-item[data-key="h.noGuide"]'));
    const after = await expected(page);
    expect((await card.locator('.rd-score b').innerText()).trim() === `${after.score}%` && after.score > want.score, `score went up: ${want.score} → ${after.score}`);
  }
  // a fix button goes where the problem is fixed
  const first = card.locator('.rd-item [data-go]').first();
  const go = await first.getAttribute('data-go');
  await first.click();
  await page.waitForFunction((g) => location.hash.startsWith(g.split('?')[0]), go);
});

await t('readiness when everything is ready: 100%, a calm "all set" line, no fix buttons', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma);
  await page.evaluate(async () => { // a tiny ready trip: one traveler, seated, roomed, with a guide
    const S = window.__toma.store;
    for (const ty of ['passenger', 'route', 'room', 'group']) S.removeMany?.(S.all(ty).map((x) => x.id));
  });
  await page.locator('[data-health] .rd-score b').waitFor();
  await page.waitForFunction(() => /100%/.test(document.querySelector('[data-health]')?.innerText || '') && !document.querySelector('[data-health] .rd-item')).catch(() => {}); // the panel redraws after the data is cleared; read it once it did (was a race in a loaded full run)
  const t1 = await page.locator('[data-health]').innerText();
  expect(/100%/.test(t1) && !(await page.locator('[data-health] .rd-item').count()), 'ready: ' + t1.slice(0, 120));
});

await t('readiness on a phone: the card fits, fix buttons are not cut off', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma);
  const card = page.locator('[data-health]'); await card.waitFor(); await card.scrollIntoViewIfNeeded();
  const fit = await card.evaluate((c) => { const r = c.getBoundingClientRect(); return { r: r.right, w: innerWidth, cut: [...c.querySelectorAll('[data-go]')].filter((b) => b.getBoundingClientRect().right > innerWidth || b.scrollWidth > b.clientWidth + 1).length }; });
  expect(fit.r <= fit.w && fit.cut === 0, 'fits: ' + JSON.stringify(fit));
});

await t('readiness fix links: "Prikaži sobu" opens Sobe on that room, highlighted; "Pošalji ponovo" opens the parents\' sheet of that group', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma);
  const ids = await page.evaluate(async () => { const M = await import('./src/model.js'); const i = M.roomChecks(M.occupancy()).issues[0]; return { room: i?.roomIds[0], group: window.__toma.store.all('group')[0].id }; });
  expect(!!ids.room, 'the sample has a room problem');
  await page.goto(srv.base + '#/sobe?room=' + ids.room);
  await page.locator(`.room.hl[data-room="${ids.room}"]`).waitFor({ timeout: 4000 });
  expect(await page.evaluate(() => location.hash) === '#/sobe', 'clean address afterwards');
  await page.goto(srv.base + '#/grupe/' + ids.group + '?parents=1');
  await page.locator('.trv-sheet').waitFor({ timeout: 4000 });
});
