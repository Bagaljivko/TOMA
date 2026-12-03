// A busy / slow Google, seen from the phone: after 45 s the row says Google is slow and offers "Prekini"; the title wraps (never clipped) at 390 px in light and dark;
// an overloaded Google is said plainly with the time of the automatic retry, and the buttons are "Pokušaj sada" and "Obriši". (The retry logic itself: tests/takes.test.mjs, tests/gemini.test.mjs.)
/* eslint-disable no-unused-vars */
import { t, expect, srv, PHONE } from '../lib.mjs';

const LEASE = 5 * 60 * 1000, SAID = 'Upravo sam pričao sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const seed = (page, takes) => page.addInitScript((tk) => { if (!localStorage.getItem('toma-takes')) localStorage.setItem('toma-takes', JSON.stringify(tk)); localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); }, takes);
const boot = async (page) => { await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(400); };
const clipped = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length).map((e) => ({ t: e.textContent.slice(0, 40), over: e.scrollWidth > e.clientWidth + 1 || e.getBoundingClientRect().right > innerWidth + 1, ell: getComputedStyle(e).textOverflow === 'ellipsis' || getComputedStyle(e).whiteSpace === 'nowrap' })), sel);

const slow = async (page) => {
  await seed(page, [{ id: 'tk_slow', state: 'processing', lease: Date.now() + LEASE - 30_000, text: SAID, at: Date.now() - 30_000, run: 'r1' }]);
  await boot(page);
  let row = page.locator('[data-take-row=tk_slow]'); await row.waitFor();
  expect(/malo duže nego obično/.test(await row.innerText()) && !/Google odgovara/.test(await row.innerText()), 'at about 30 s: the title only: ' + (await row.innerText()).replace(/\s+/g, ' '));
  let bad = (await clipped(page, '[data-take-row=tk_slow] b, [data-take-row=tk_slow] small')).filter((x) => x.over);
  expect(bad.length === 0, 'nothing clipped or wider than the screen: ' + JSON.stringify(bad));
  await page.evaluate(() => { const T = JSON.parse(localStorage.getItem('toma-takes')); T[0].lease = Date.now() + 5 * 60 * 1000 - 50_000; localStorage.setItem('toma-takes', JSON.stringify(T)); }); await page.reload(); await page.locator('[data-take-row=tk_slow]').waitFor();
  await page.waitForFunction(() => /Google odgovara sporije nego obično — čekam još malo/.test(document.body.innerText), null, { timeout: 8000 });
  row = page.locator('[data-take-row=tk_slow]');
  expect(await row.locator('[data-take-act=cancel]').count() === 1, '"Prekini" is there from 45 s');
  bad = (await clipped(page, '[data-take-row=tk_slow] b, [data-take-row=tk_slow] small, [data-take-row=tk_slow] .btn')).filter((x) => x.over);
  expect(bad.length === 0, 'still nothing clipped: ' + JSON.stringify(bad));
};
const over = async (page) => {
  await seed(page, [{ id: 'tk_over', state: 'failed', err: 'overload', retries: 1, retryAt: Date.now() + 5 * 60_000, text: SAID, at: Date.now() - 60_000, errMsg: 'high demand' }]);
  await boot(page);
  const row = page.locator('[data-take-row=tk_over]'); await row.waitFor();
  const txt = (await row.innerText()).replace(/\s+/g, ' ');
  expect(/Google Gemini je trenutno preopterećen — nije do tebe\. Snimak je sačuvan; pokušaću ponovo sam za [45] min\./.test(txt), 'the honest overload line with the time: ' + txt);
  expect(await row.getByRole('button', { name: 'Pokušaj sada' }).count() === 1 && await row.getByRole('button', { name: 'Obriši' }).count() === 1 && await row.locator('.rc-det summary').count() === 1, 'buttons "Pokušaj sada" + "Obriši", and Detalji');
  const bad = (await clipped(page, '[data-take-row=tk_over] b, [data-take-row=tk_over] small, [data-take-row=tk_over] .btn')).filter((x) => x.over);
  expect(bad.length === 0, 'nothing clipped: ' + JSON.stringify(bad));
  expect(!/[Ѐ-ӿ]/.test(txt), 'no Cyrillic');
};
await t('Reci Tomi, a slow Google (phone 390, light): at 30 s the title wraps whole; from 45 s the row says Google is slow and offers Prekini', { ...PHONE, colorScheme: 'light', serial: true }, slow);
await t('Reci Tomi, a slow Google (phone 390, dark): at 30 s the title wraps whole; from 45 s the row says Google is slow and offers Prekini', { ...PHONE, colorScheme: 'dark', serial: true }, slow);
await t('Reci Tomi, Google overloaded (phone 390, light): the plain message with the retry time, Pokušaj sada and Obriši, and Detalji stay', { ...PHONE, colorScheme: 'light' }, over);
await t('Reci Tomi, Google overloaded (phone 390, dark): the plain message with the retry time, Pokušaj sada and Obriši, and Detalji stay', { ...PHONE, colorScheme: 'dark' }, over);
const failedRow = async (page, take) => {
  await seed(page, [take]); await boot(page);
  const row = page.locator(`[data-take-row=${take.id}]`); await row.waitFor();
  return { row, txt: (await row.innerText()).replace(/\s+/g, ' ') };
};
await t('Reci Tomi, a cut connection while ONLINE (phone 390): the first render says so plainly with the next retry — never "Nema interneta" and never a raw code; Detalji reads "Pokušaj 2 od 4 · veza prekinuta · …"', { ...PHONE }, async (page) => {
  const { row, txt } = await failedRow(page, { id: 'tk_drop', state: 'failed', err: 'network', offline: false, retries: 1, attempts: 2, retryAt: Date.now() + 15_000, text: SAID, at: Date.now() - 60_000, errMsg: 'TypeError: Failed to fetch' });
  expect(/Veza sa Google-om je prekinuta \(nije do tebe\)\. Snimak je sačuvan/.test(txt) && !/Nema interneta/.test(txt), 'plain, honest, with what happens next: ' + txt);
  await row.locator('.rc-det summary').click();
  expect(/Pokušaj 2 od 4 · veza prekinuta · TypeError: Failed to fetch/.test(await row.innerText()), 'Detalji: attempt · reason · the real error: ' + (await row.innerText()).replace(/\s+/g, ' '));
  expect(!/\bnetwork\b|\btimeout\b|\boverload\b/.test(txt), 'no raw code on the screen');
});
await t('Reci Tomi, a slow Google (phone 390): a failed take that timed out names the reason from the first render, not a bare "nije uspeo"', { ...PHONE }, async (page) => {
  const { txt } = await failedRow(page, { id: 'tk_to', state: 'failed', err: 'timeout', retries: 1, attempts: 1, retryAt: Date.now() + 5 * 60_000, text: SAID, at: Date.now() - 100_000 });
  expect(/Toma je zauzet — pokušaće ponovo sam\./.test(txt) && /Snimak je sačuvan/.test(txt) && !/Toma nije uspeo/.test(txt), 'the reason and the next step: ' + txt);
});
await t('Reci Tomi, really offline (phone 390): "Nema interneta" appears only when the device is offline', { ...PHONE }, async (page) => {
  const { txt } = await failedRow(page, { id: 'tk_off', state: 'failed', err: 'network', offline: true, retries: 1, attempts: 1, retryAt: Date.now() + 5 * 60_000, text: SAID, at: Date.now() - 60_000 });
  expect(/Nema internet veze|Nema interneta/.test(txt), 'offline says so: ' + txt);
});
