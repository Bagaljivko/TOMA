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

await t('selection (QA): a dragged room chip selects no text; nested bold words are copied; viewer checklist buttons stay non-selectable', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/sobe'); await page.locator('.pchip').first().waitFor();
  await page.locator('.pchip').first().click(); const b = await page.locator('.pchip').first().boundingBox();
  await page.mouse.move(b.x + 10, b.y + 10); await page.mouse.down(); await page.mouse.move(b.x + 160, b.y + 90, { steps: 6 }); await page.mouse.up();
  const sel = await page.evaluate(() => getSelection().toString()); expect(sel === '', `a chip drag selects no text (“${sel}”)`);
  const cs = await page.evaluate(() => { const e = document.querySelector('.pchip'); e.classList.add('sel'); return getComputedStyle(e).userSelect; }); expect(cs === 'none', `.pchip.sel (selected) is not selectable (${cs})`);
  await page.goto(srv.base + 'privacy.html?lang=sr'); await page.locator('article').first().waitFor({ state: 'attached' });
  const r = await page.evaluate(() => { const li = [...document.querySelectorAll('article[lang="sr-Latn"] li')].find((x) => x.querySelector('b')); const rg = document.createRange(); rg.selectNodeContents(li); const g = getSelection(); g.removeAllRanges(); g.addRange(rg); const o = { got: g.toString().replace(/\s+/g, ' ').trim(), want: li.textContent.replace(/\s+/g, ' ').trim() }; g.removeAllRanges(); return o; });
  expect(r.got === r.want, `a policy item copies its bold lead words (“${r.got.slice(0, 40)}” vs “${r.want.slice(0, 40)}”)`);
  await page.goto(srv.base + 'v.html');
  const v = await page.evaluate(() => { const c = document.createElement('div'); c.className = 'vw-card'; c.innerHTML = '<button class="vw-pax"><span class="vw-pn">Hotel<small>od 14:00</small></span><b class="ck-n">0/3</b></button><p class="pp">Adresa 1</p>'; document.body.append(c); const u = (q) => getComputedStyle(c.querySelector(q)).userSelect; return [u('.vw-pn'), u('small'), u('.ck-n'), u('.pp')]; });
  expect(v.join() === 'none,none,none,text', `inside a viewer card buttons' children stay none, plain text is selectable (${v})`);
});
