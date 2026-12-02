// No tap-to-search on app chrome (user, Android Chrome "Touch to Search"): chrome is not selectable, readable content (.sel), inputs and the privacy-policy body are.
import { t, expect, srv, PHONE, DESK } from '../lib.mjs';

const us = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).userSelect + '|' + (getComputedStyle(e).webkitUserSelect || '') + '|' + (getComputedStyle(e).webkitTouchCallout || '') : 'missing'; }, sel);

await t('selection: app chrome (titles, subtitles, nav, buttons, chips, cards, sheet headers) is not selectable; inputs and .sel text are', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/povezivanja'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.locator('.cn-n, .cn-card, [data-cn]').first().waitFor();
  for (const s of ['.vh h1', '.vh', '.nav', '.nav button, .nav a', 'button', '.cn-h']) { const r = await us(page, s); if (r === 'missing') continue; expect(r.startsWith('none'), `${s} is not selectable (${r})`); }
  await page.locator('[data-cn]:visible').first().click(); await page.locator('.cn-p').first().waitFor();
  const p = await us(page, '.cn-p'); expect(p.startsWith('text'), `the connection sheet paragraphs stay selectable (${p})`);
  const h = await us(page, '.sheet h2, .sheet-h, .sheet .t'); if (h !== 'missing') expect(h.startsWith('none'), `the sheet header is not selectable (${h})`);
  await page.goto(srv.base + '#/grupe'); await page.locator('.v-grupe .vh h1').waitFor();
  await page.evaluate(() => { const i = document.createElement('input'); i.id = 'zz'; document.body.append(i); });
  const i = await us(page, '#zz'); expect(i.startsWith('text'), `inputs are selectable (${i})`);
});

await t('selection: the privacy page — header block not selectable (the "Touch to Search" tap), the policy text is; "Nazad u TOMU"', { ...DESK }, async (page) => {
  await page.goto(srv.base + 'privacy.html?lang=sr'); await page.locator('article').first().waitFor({ state: 'attached' });
  for (const s of ['header', 'header h1', 'header .muted', 'nav a', 'article h1', 'article h2']) { const r = await us(page, s); expect(r.startsWith('none') && r.split('|')[1] === 'none', `${s} is not selectable (${r})`); }
  for (const s of ['article section p', 'article section li']) { const r = await us(page, s); if (r !== 'missing') expect(r.startsWith('text'), `${s} stays selectable (${r})`); }
  expect((await page.locator('[data-back]').innerText()).trim() === '← Nazad u TOMU', 'the back button reads "Nazad u TOMU"');
});

const selected = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); if (!e) return 'MISSING'; const r = document.createRange(); r.selectNodeContents(e); const g = getSelection(); g.removeAllRanges(); g.addRange(r); const out = g.toString(); g.removeAllRanges(); return out; }, sel);

await t('selection: what people copy can be selected — a group contact phone, a note, the diagnostics report; chrome still cannot', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/grupe'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  const gid = await page.evaluate(() => { const S = window.__toma.store, g = S.all('group')[0]; S.update('group', g.id, { contact: 'Jelena Test', contactPhone: '064 123 4567' }); return g.id; });
  await page.goto(srv.base + '#/grupe/' + gid); await page.locator('.gd-b-t a[href^="tel:"]:visible').first().waitFor();
  const ph = await selected(page, '.gd-b-t a[href^="tel:"]'); expect(/\d{2,} \d{2,}/.test(ph), `a phone number can be selected (“${ph}”)`);
  const title = await selected(page, '.v-grupe .vh h1, .gd-b-t h2'); expect(title === '', `a title cannot (“${title}”)`);
  await page.evaluate(() => window.__toma.store.create('note', { text: 'Pozvati hotel oko 9', kind: 'task' }));
  await page.goto(srv.base + '#/podesavanja/povratne-informacije'); await page.locator('[data-act=fbDiag]').waitFor({ state: 'attached' });
  await page.locator('[data-act=fbDiag]').click(); await page.locator('.sheet .diag-report').waitFor();
  const d = await selected(page, '.sheet .diag-report'); expect(d.length > 20, `the diagnostics report can be selected (${d.length} characters)`);
});
