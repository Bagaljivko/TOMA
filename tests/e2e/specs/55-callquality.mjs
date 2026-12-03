// Call summaries: the full flash model reads the memo first (never a lite model first), the card says which model read it, and a read where NOTHING could be confirmed
// shows a plain "nothing confirmed" row (Pokušaj ponovo / Dopiši / Obriši) — never an e-mail that is only the bare frame. (Unit: tests/takes.test.mjs.)
/* eslint-disable no-unused-vars */
import { t, expect, srv, PHONE } from '../lib.mjs';

const SAID = 'Upravo sam pričao sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const MODELS = { models: ['gemini-3.8-flash-lite', 'gemini-3.8-flash'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) };
const GOOD = { summary: '• Razgovor sa direktorkom škole', discussed: [{ text: 'Pričali smo.', quote: 'Upravo sam pričao sa direktorkom škole' }], promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }], toConfirm: [], important: [], tasks: [] };
const BAD = { summary: '', discussed: [{ text: 'Dogovorili smo autobus za 45 putnika.', quote: 'autobus za četrdeset i pet putnika' }], promised: [], toConfirm: [{ text: 'Cena 123 evra.', quote: 'cena je sto dvadeset tri evra' }], important: [], tasks: [] };
const boot = async (page, answer) => {
  const asked = [];
  await page.addInitScript((s) => { localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_q', state: 'recorded', text: s, at: Date.now() - 60000 }])); localStorage.setItem('toma-gemini-key', '"AIza-quality-key-0123456789abcdef01"'); localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); }, SAID);
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    const u = r.request().url();
    if (r.request().method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(MODELS) });
    asked.push((u.match(/models\/([^:]+):/) || [])[1]);
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] }, finishReason: 'STOP' }] }) });
  });
  await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  await page.waitForFunction(() => { const x = JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]; return x && x.state !== 'processing' && x.state !== 'recorded'; }, null, { timeout: 20000 });
  return asked;
};
await t('Reci Tomi, a call summary: the full flash model reads it first (not the lite one) and the card says which model read it', { ...PHONE }, async (page) => {
  const asked = await boot(page, GOOD);
  expect(asked[0] === 'gemini-3.8-flash', 'the first request went to the full flash model: ' + JSON.stringify(asked));
  expect(asked.length === 1, 'exactly one request for the memo: ' + JSON.stringify(asked));
  const x = await page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]);
  expect(x.state === 'ready' && x.model === 'gemini-3.8-flash' && !!x.letter, 'ready, with the model written down: ' + JSON.stringify({ s: x.state, m: x.model }));
});
await t('Reci Tomi, a read where nothing could be confirmed (phone 390): a plain "nothing confirmed" row with Pokušaj ponovo, Dopiši and Obriši — no e-mail is made', { ...PHONE }, async (page) => {
  await boot(page, BAD);
  const x = await page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]);
  expect(x.state === 'failed' && x.err === 'nothing' && !x.letter && x.text, 'failed / nothing, no letter, the words kept: ' + JSON.stringify({ s: x.state, e: x.err, l: !!x.letter }));
  const row = page.locator('[data-take-row=tk_q]'); await row.waitFor();
  const txt = (await row.innerText()).replace(/\s+/g, ' ');
  expect(/Nisam našao ništa što mogu da potvrdim/.test(txt) && !/ovo u skladu/.test(txt), 'the plain sentence: ' + txt);
  expect(await row.getByRole('button', { name: 'Pokušaj ponovo' }).count() === 1 && await row.getByRole('button', { name: 'Dopiši' }).count() === 1 && await row.getByRole('button', { name: 'Obriši' }).count() === 1, 'the three options');
  expect(await page.locator('[data-take-act=mail], [data-take-act=open]').count() === 0, 'no e-mail action');
});
await t('Reci Tomi, the call card (phone 390): "označeno kao poslato" is a status ("Stanje"), never a line under "Proveri"', { ...PHONE }, async (page) => {
  await page.addInitScript(() => { localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_r', state: 'ready', summary: '• Razgovor sa direktorkom škole\n• Ponuda do petka', letter: { subject: 'Hvala na razgovoru', body: 'Poštovani,\n\n• Šaljemo ponudu do petka.', lang: 'sr', nCheck: 0, left: 0 }, sent: true, sentAny: true, letterKind: 'replace', doneAt: Date.now() - 60000, at: Date.now() - 120000, items: [], taskTitles: [] }])); localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true'); });
  await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  await page.locator('[data-take-row=tk_r] [data-take-act=card], [data-take=tk_r][data-take-act=card]').first().click();
  const secs = await page.locator('.rc-sec').evaluateAll((l) => l.map((s) => [s.querySelector('h4')?.textContent.trim(), s.innerText.replace(/\s+/g, ' ')]));
  const proveri = secs.find((s) => s[0] === 'Proveri'), stanje = secs.find((s) => s[0] === 'Stanje');
  expect(!proveri || !/označeno kao poslato/.test(proveri[1]), 'not under "Proveri": ' + JSON.stringify(secs));
  expect(stanje && /označeno kao poslato/.test(stanje[1]), 'under "Stanje": ' + JSON.stringify(secs));
});
