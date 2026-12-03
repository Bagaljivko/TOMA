// A running read says what it is doing: the Reci Tomi row shows "Šaljem…" / "Toma čita…" and, when the first model stays silent, "Probam drugi način…" — then the answer arrives from the next model.
/* eslint-disable no-unused-vars */
import { t, expect, srv, PHONE } from '../lib.mjs';

const SAID = 'Upravo sam pričao sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const MODELS = { models: ['gemini-3.8-flash', 'gemini-3.5-flash'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) };
const CALL = { summary: '• Razgovor sa direktorkom škole', discussed: [{ text: 'Pričali smo.', quote: 'Upravo sam pričao sa direktorkom škole' }], promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }], toConfirm: [], important: [], tasks: [] };
await t('Reci Tomi, a silent first model (phone 390): the row shows what it is doing (Šaljem… / Toma čita…), the silent model is given up on after the first-token window and the next model reads the memo', { ...PHONE, serial: true }, async (page) => {
  let first = 0;
  await page.addInitScript((s) => { localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_s', state: 'recorded', text: s, at: Date.now() - 60000 }])); localStorage.setItem('toma-gemini-key', '"AIza-steps-key-0123456789abcdef0123"'); localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); localStorage.setItem('toma-gemini-ms', JSON.stringify({ attempt: 6000, total: 20000, first: 1500, idle: 1500, hedge: 0 })); localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); }, SAID);
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    const u = r.request().url();
    if (r.request().method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(MODELS) });
    if (/gemini-3\.8-flash:/.test(u)) { first++; return; } // silent: never answers
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(CALL) }] }, finishReason: 'STOP' }] }) });
  });
  await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  const seen = []; await page.exposeFunction('__seen', (x) => seen.push(x)); await page.evaluate(() => setInterval(() => { const r = document.querySelector('[data-take-row=tk_s]'); window.__seen(r ? r.innerText.replace(/\s+/g, ' ').slice(0, 90) : 'NOROW'); }, 150));
  const row = page.locator('[data-take-row=tk_s]'); await row.waitFor();
  await page.waitForFunction(() => /Toma čita|Šaljem|Probam drugi način/.test(document.querySelector('[data-take-row=tk_s]')?.innerText || ''), null, { timeout: 8000 });
  await page.waitForFunction(() => { const x = JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]; return x && x.state !== 'processing'; }, null, { timeout: 15000 });
  const fin = await page.evaluate(() => { const x = JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]; return [x.state, x.err, x.errMsg, JSON.parse(localStorage.getItem('toma-gemini-diag') || '[]').slice(-4).map((d) => d.model + ' ' + d.status + ' ' + (d.msg || ''))].join(' | '); });
  expect(fin.startsWith('ready'), 'the second model answered: the memo is ready: ' + fin);
  expect(first >= 1, 'the silent model was asked first and given up on'); expect(seen.some((x) => /Probam drugi način/.test(x)), 'the row said it was trying another way: ' + [...new Set(seen)].join(' || '));
});
