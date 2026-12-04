// Podešavanja › Gemini, free-tier friendly: "Proveri" asks only for the model list (no generation quota), "Probni zahtev" makes one tiny request, and after a 429 a calm line says the free key is limited (no billing nudge).
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK } from '../lib.mjs';

const MODELS = { models: ['gemini-3.5-flash', 'gemini-3.5-flash-lite'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) };
await t('Gemini settings: Proveri = GET models only (no generation request), "Probni zahtev" = one tiny request, and the free-key line appears after a 429', { ...DESK }, async (page) => {
  const log = { gets: 0, posts: [] };
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-settings-key-0123456789abcdef0123"'); localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); /* (consent given: with it withdrawn Settings makes no Gemini request at all) */ localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); });
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    if (r.request().method() === 'GET') { log.gets++; return r.fulfill({ contentType: 'application/json', body: JSON.stringify(MODELS) }); }
    log.posts.push(r.request().postData() || ''); return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '' }] } }] }) });
  });
  await page.goto(srv.base + '#/podesavanja/gemini'); await page.waitForFunction(() => window.__toma?.store.all('plan').length); await page.waitForTimeout(500);
  expect(await page.locator('[data-gem-free]').count() === 0, 'no free-key line before any 429');
  expect(/Danas/.test(await page.locator('.gem-usage').first().innerText()), 'the usage line is there');
  await page.locator('[data-act=gemTest]').click(); await page.waitForTimeout(800);
  expect(log.gets >= 1 && log.posts.length === 0, `Proveri: the model list only, nothing generated (GET ${log.gets}, POST ${log.posts.length})`);
  await page.locator('[data-act=gemProbe]').click(); await page.waitForTimeout(800);
  expect(log.posts.length === 1 && /"maxOutputTokens":256/.test(log.posts[0]), 'Probni zahtev: one request asking for 256 tokens: ' + log.posts.length);
  await page.evaluate(() => localStorage.setItem('toma-gemini-quota', String(Date.now()))); await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('plan').length); await page.waitForTimeout(400);
  const line = page.locator('[data-gem-free]'); await line.waitFor();
  expect(/Besplatni ključ/.test(await line.innerText()) && !/plaćanj|billing/i.test(await line.innerText()), 'the free-key line states the limit and does not push billing: ' + await line.innerText());
});
