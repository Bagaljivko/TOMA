// Podešavanja › Gemini, free-tier friendly: "Proveri" asks only for the model list (no generation quota), "Probni zahtev" makes one tiny request, and after a 429 a calm line says the free key is limited (no billing nudge).
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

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

// Podešavanja automatic like MARLI: nobody has to pick a model — "Automatski (preporučeno)" is the default, the list lives behind a small "Napredno" fold, and a device that was PINNED to a model gets one calm line with one tap back (never switched silently).
const boot = async (page, pinned) => {
  await page.addInitScript((m) => { localStorage.setItem('toma-gemini-key', '"AIza-settings-key-0123456789abcdef0123"'); localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); if (m) localStorage.setItem('toma-gemini-model', JSON.stringify(m)); }, pinned || '');
  await page.route('https://generativelanguage.googleapis.com/**', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(MODELS) }));
  await page.goto(srv.base + '#/podesavanja/gemini'); await page.waitForFunction(() => window.__toma?.store.all('plan').length); await page.waitForTimeout(500);
};
await t('Gemini settings, automatic (desktop): Automatski is the default and the only thing in the main part — the model list is behind a closed "Napredno" fold, nothing is pinned, no extra line', { ...DESK }, async (page) => {
  await boot(page, '');
  const adv = page.locator('details.gem-adv'); await adv.waitFor();
  expect(await adv.evaluate((d) => d.open) === false && /Napredno/.test(await adv.locator('summary').innerText()), 'a closed "Napredno" fold');
  expect(await page.locator('[data-gem-form] select[name=model]').isVisible() === false, 'the model list is not shown until the fold is opened');
  expect(await page.locator('[data-pinned]').count() === 0, 'nothing is pinned, so no pinned line');
  await adv.locator('summary').click(); expect(await page.locator('[data-gem-form] select[name=model]').inputValue() === 'auto', 'inside the fold: Automatski (preporučeno) is selected');
});
await t('Gemini settings, a pinned device (desktop): ONE calm line says the model is pinned, with one tap "Vrati na Automatski (preporučeno)"; the tap switches it back, nothing is switched silently', { ...DESK }, async (page) => {
  await boot(page, 'gemini-3.5-flash');
  const line = page.locator('[data-pinned]'); await line.waitFor();
  expect(/Model je postavljen na gemini-3\.5-flash\./.test(await line.innerText()) && await page.getByRole('button', { name: 'Vrati na Automatski (preporučeno)' }).count() === 1, 'the line and the one button: ' + (await line.innerText()));
  expect(await page.evaluate(() => localStorage.getItem('toma-gemini-model')) === '"gemini-3.5-flash"', 'still pinned until the person taps');
  await page.getByRole('button', { name: 'Vrati na Automatski (preporučeno)' }).click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-gemini-model') || '""') === 'auto'); expect(await page.locator('[data-pinned]').count() === 0, 'the line is gone once it is automatic again');
});
await t('Gemini settings, a pinned device (phone 390): the pinned line and its button fit the screen and the button is touch-sized; the fold opens by itself so the pinned model is visible', { ...PHONE }, async (page) => {
  await boot(page, 'gemini-3.5-flash'); const line = page.locator('[data-pinned]'); await line.waitFor();
  const m = await page.evaluate(() => { const l = document.querySelector('[data-pinned]'), b = l.querySelector('button').getBoundingClientRect(); return { fits: l.scrollWidth <= l.clientWidth + 1 && l.getBoundingClientRect().right <= innerWidth, h: b.height, open: document.querySelector('details.gem-adv').open }; });
  expect(m.fits && m.h >= 44 && m.open, 'fits, touch-sized, fold open: ' + JSON.stringify(m));
});
