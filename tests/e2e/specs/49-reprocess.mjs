// "Seems like this keeps reprocessing" (user): with an overloaded Gemini, hiding and showing the page again and again must never start new runs — a failed recording is retried only on its schedule
// (5 / 15 / 30 min), when the connection returns, or by "Pokušaj sada". Attempts are counted on the take and shown in Detalji.
/* eslint-disable no-unused-vars */
import { t, expect, srv, PHONE } from '../lib.mjs';

const SAID = 'Upravo sam pričao sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const MODELS = { models: ['gemini-3.8-flash', 'gemini-flash-latest'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) };
const setup = async (page, take) => {
  const log = { posts: 0 };
  await page.addInitScript((tk) => { if (!localStorage.getItem('toma-takes')) localStorage.setItem('toma-takes', JSON.stringify([tk])); localStorage.setItem('toma-gemini-key', '"AIza-test-key-rec"'); localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); localStorage.setItem('toma-gemini-ms', JSON.stringify({ attempt: 3000, total: 8000, hedge: 0 })); /* a short deadline: with every model resting 30 s the read ends at once instead of waiting for the soonest one */ localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); }, take);
  await page.route('https://generativelanguage.googleapis.com/**', (r) => { if (r.request().method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(MODELS) }); log.posts++; return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' } }) }); });
  return log;
};
const take = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]);
const flip = (page) => page.evaluate(() => { for (let i = 0; i < 10; i++) { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); } });

await t('Reci Tomi, overloaded Gemini: a waiting retry is not started by opening the app or by ten hide/show cycles — no request is made, the attempt count stays 1', { ...PHONE }, async (page) => {
  const log = await setup(page, { id: 'tk_w', state: 'failed', err: 'overload', retries: 1, attempts: 1, retryAt: Date.now() + 5 * 60_000, text: SAID, at: Date.now() - 60_000 });
  await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(4000); // past the 2.5 s "app opened" run
  await flip(page); await page.waitForTimeout(1500);
  expect(log.posts === 0, 'no request while the retry is waiting: ' + log.posts);
  const x = await take(page); expect(x.state === 'failed' && x.attempts === 1, 'still failed, still attempt 1: ' + JSON.stringify([x.state, x.attempts]));
  await page.locator('[data-take-row=tk_w] .rc-det summary').click();
  expect(/Pokušaj 1 od 4/.test(await page.locator('[data-take-row=tk_w]').innerText()), 'Detalji says "Pokušaj 1 od 4"');
});
await t('Reci Tomi, overloaded Gemini: a due retry runs ONCE (attempt 2), and ten hide/show cycles afterwards start nothing more; the next retry is scheduled 15 minutes out', { ...PHONE }, async (page) => {
  const log = await setup(page, { id: 'tk_d', state: 'failed', err: 'overload', retries: 1, attempts: 1, retryAt: Date.now() - 1000, text: SAID, at: Date.now() - 600_000 });
  await page.goto(srv.base + '#/reci-tomi');
  await page.waitForFunction(() => { const x = JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]; return x && x.state === 'failed' && x.attempts === 2; }, null, { timeout: 60000 });
  const after = log.posts; expect(after >= 1 && after <= 4, 'one chain: at most one retry per model: ' + after);
  await flip(page); await page.waitForTimeout(2500);
  expect(log.posts === after, 'ten hide/show cycles started nothing: ' + after + ' → ' + log.posts);
  const x = await take(page); expect(x.attempts === 2 && x.retryAt > Date.now() + 14 * 60_000 && x.retryAt < Date.now() + 16 * 60_000, 'the next retry waits 15 minutes: ' + JSON.stringify([x.attempts, Math.round((x.retryAt - Date.now()) / 60000)]));
});
