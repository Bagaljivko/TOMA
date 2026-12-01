// OP1.2 — after Završi everything happens on the card: saved line, calm error bubble, Danas chip not over the feed, keyboard fold (Option 1, user 2026-12-01).
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page, h = '#/reci-tomi') => {
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); localStorage.setItem('toma-gemini-key', '"AIza-test-key-inline"'); });
  await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(350);
};
const put = (page, list) => page.evaluate((l) => { localStorage.setItem('toma-takes', JSON.stringify(l)); dispatchEvent(new Event('toma-takes')); }, list);
const ready = (id, extra = {}) => ({ id, state: 'ready', text: '', summary: '• Autobus', spoken: { name: 'Ivana Kovač', org: 'Gimnazija' }, letter: { subject: 'S', body: 'B', nCheck: 0 }, card: { brief: 'Autobus potvrđen', obstacles: [], budget: '', dates: [] }, doneAt: Date.now() - 60000, at: Date.now() - 60000, tripId: null, ...extra });

await t('OP1.2: the processing bubble says "✓ Sačuvano — možete da zaključate telefon"; a failed take is a calm bubble — "Toma nije uspeo. Snimak je sačuvan." + Pokušaj ponovo + a quiet Detalji (the reason stays folded)', { ...PHONE }, async (page) => {
  await boot(page);
  const now = Date.now();
  await put(page, [{ id: 'tk_p', state: 'processing', text: 'Pričao sam sa direktorkom škole o ponudi za maj.', lease: now + 5 * 60 * 1000 - 5000, at: now - 5000, tripId: null }]);
  await page.waitForSelector('[data-take-row=tk_p]');
  expect(/Sačuvano — možete da zaključate telefon/.test(await page.locator('[data-take-row=tk_p]').innerText()), 'the saved line: ' + await page.locator('[data-take-row=tk_p]').innerText());
  await put(page, [{ id: 'tk_f', state: 'failed', err: 'server', retries: 4, text: 'Pričao sam sa direktorkom škole o ponudi za maj.', at: now, tripId: null }]);
  await page.waitForSelector('[data-take-row=tk_f]');
  const r = await page.evaluate(() => { const row = document.querySelector('[data-take-row=tk_f]'); return { text: row.innerText, det: !!row.querySelector('details.rc-det:not([open])'), retry: !!row.querySelector('[data-take-act=process]') }; });
  expect(/Toma nije uspeo\. Snimak je sačuvan\./.test(r.text) && /Pokušaj ponovo/.test(r.text) && /Detalji/.test(r.text) && r.det && r.retry && !/Ništa nije izgubljeno|zauzet/.test(r.text), 'calm error bubble: ' + JSON.stringify(r));
});

await t('OP1.2: the Danas chip does not sit over a call — at rest and after scrolling the feed', { ...PHONE }, async (page) => {
  await boot(page);
  await put(page, Array.from({ length: 9 }, (_, i) => ready('tk_c' + i, { spoken: { name: 'Ana ' + i }, doneAt: Date.now() - (i + 1) * 3600e3, at: Date.now() - (i + 1) * 3600e3 })));
  await page.waitForSelector('.rt-card'); await page.waitForTimeout(500);
  const over = () => page.evaluate(() => { const chip = document.querySelector('.rt-chip')?.getBoundingClientRect(); if (!chip) return 'no chip'; return [...document.querySelectorAll('.rt-card')].filter((c) => { const b = c.getBoundingClientRect(); return b.bottom > 0 && b.top < innerHeight && b.top < chip.bottom - 1 && b.bottom > chip.top + 1 && b.left < chip.right && b.right > chip.left; }).length; });
  expect(await over() === 0, 'at rest: no card under the chip');
  await page.evaluate(() => { const f = document.querySelector('.v-reci-tomi .rt-feed'); (f.scrollHeight > f.clientHeight ? f : document.scrollingElement).scrollTop = 220; }); await page.waitForTimeout(400);
  expect(await over() === 0 || await over() === 'no chip', 'scrolled: the chip is not pinned over the cards: ' + await over());
});

await t('OP1.2 (phone): the keyboard folds the Reci Tomi pill while the address field has focus', { ...PHONE }, async (page) => {
  await boot(page);
  await put(page, [ready('tk_k')]);
  await page.waitForSelector('[data-take-act=newContact]'); await page.locator('[data-take-act=newContact]').tap();
  await page.waitForSelector('[data-ask-email]');
  await page.locator('[data-ask-email]').focus(); await page.waitForTimeout(200);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.rt-fabwrap')).display) === 'none', 'the pill is folded while typing');
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(200);
  expect(await page.evaluate(() => getComputedStyle(document.querySelector('.rt-fabwrap')).display) !== 'none', 'and back when the field loses focus');
  expect(await page.locator('.sheet-back').count() === 0, 'no popup');
});
