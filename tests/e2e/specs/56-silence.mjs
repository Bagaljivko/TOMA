// VM2 — the recording asks "Završiti belešku?" after a long silence (with a vibration), never on normal pauses; "Nastavi" goes on; an unanswered question ends the recording and keeps everything;
// the hard cap warns and then ends it. The rules run in seconds here (a local-only override); the real ones are 20 s / 60 s / 9:00 / 10:00 (tests/silence.test.mjs).
// The speech engine is a FAKE injected into the page (as in 23-recbutton): its words are the "speech" the silence watch hears.
/* eslint-disable no-unused-vars */
import { t, expect, srv, PHONE } from '../lib.mjs';

const SAID = 'Upravo sam pričao sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const CALL = { summary: '• Razgovor sa direktorkom škole', discussed: [{ text: 'Pričali smo.', quote: 'Upravo sam pričao sa direktorkom škole' }], promised: [], toConfirm: [], important: [], tasks: [] };
const SECONDS = { promptMs: 2500, giveUpMs: 7000, grace: 500, warnMs: 8000, capMs: 12000 };
const posts = [];
async function setup(page) {
  posts.length = 0;
  await page.addInitScript((ms) => {
    localStorage.setItem('toma-gemini-key', '"AIza-silence-key-0123456789abcdef01"'); localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 }));
    localStorage.setItem('toma-rec-silence-ms', JSON.stringify(ms)); localStorage.setItem('toma-sample-full', '1'); localStorage.setItem('toma-sample-warned', 'true');
    window.__vib = []; navigator.vibrate = (p) => { window.__vib.push(p); return true; };
    const FakeSR = class { constructor() { window.__sr = this; } start() { this.running = true; setTimeout(() => this.onstart && this.onstart(), 0); } stop() { this.running = false; setTimeout(() => this.onend && this.onend(), 0); } abort() { this.running = false; this.onend && this.onend(); } };
    window.webkitSpeechRecognition = FakeSR; window.SpeechRecognition = FakeSR;
    window.__say = (parts) => window.__sr.onresult({ resultIndex: 0, results: parts.map(([x, f]) => Object.assign([{ transcript: x }], { isFinal: f })) });
  }, SECONDS);
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    posts.push(r.request().postData() || '');
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(CALL) }] }, finishReason: 'STOP' }] }) });
  });
  await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(300);
}
const start = async (page) => { await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); await page.locator('.rec-sheet [data-stop]').waitFor(); await page.evaluate((x) => window.__say([[x, true]]), SAID); };
const takes = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes') || '[]'));

await t('VM2: normal pauses never ask; after a long silence ONE calm question with a vibration; "Nastavi" goes on, "Završi" keeps everything and goes straight to the notes', { ...PHONE, serial: true }, async (page) => {
  await setup(page); await start(page);
  await page.waitForTimeout(1500); // a short pause: nothing
  expect(await page.locator('[data-ask]').count() === 0, 'no question after a short pause');
  await page.locator('[data-ask]').waitFor({ timeout: 8000 });
  expect(/Završiti belešku\?/.test(await page.locator('[data-ask]').innerText()) && (await page.evaluate(() => window.__vib.length)) >= 1, 'the question, and the phone vibrated');
  expect(await page.locator('.rec-sheet [data-stop]').count() === 1 && await page.locator('[data-ask] .btn').count() === 2, 'the big Gotovo stays, the question has two small answers');
  const box = await page.evaluate(() => { const a = document.querySelector('[data-ask]'), r = a.getBoundingClientRect(), sh = document.querySelector('.rec-sheet').getBoundingClientRect(); return { fits: a.scrollWidth <= a.clientWidth + 1 && r.right <= sh.right + 1 && r.left >= sh.left - 1, h: Math.min(...[...a.querySelectorAll('.btn')].map((b) => b.getBoundingClientRect().height)) }; });
  expect(box.fits && box.h >= 44, 'the question fits the sheet and its answers are touch-sized: ' + JSON.stringify(box));
  await page.getByRole('button', { name: 'Nastavi' }).click();
  expect(await page.locator('[data-ask]').count() === 0 && await page.locator('.rec-sheet [data-stop]').count() === 1, '"Nastavi": the question is gone, still recording');
  await page.evaluate((x) => window.__say([[x, true]]), 'Još nešto sam hteo da dodam o autobusu.'); // speaking starts the quiet count again
  await page.locator('[data-ask]').waitFor({ timeout: 8000 });
  await page.locator('[data-ask-end]').click(); await page.locator('.rec-sheet').waitFor({ state: 'detached' });
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]?.state !== 'recorded', null, { timeout: 10000 });
  const q = await takes(page); expect(q.length === 1, 'one take: ' + JSON.stringify(q.map((x) => [x.state, (x.text || '').length])));
  await page.waitForFunction(() => 1, null); await page.waitForTimeout(800);
  expect(posts.length >= 1 && /direktorkom/.test(posts[0]) && /autobusu/.test(posts[0]), 'everything said — both parts — went to the notes');
});
await t('VM2: a question nobody answers ends the recording on its own and keeps everything (no lost words)', { ...PHONE, serial: true }, async (page) => {
  await setup(page); await start(page);
  await page.locator('.rec-sheet').waitFor({ state: 'detached', timeout: 20000 });
  const q = await takes(page); expect(q.length === 1, 'the words are kept as a take: ' + JSON.stringify(q.map((x) => [x.state, (x.text || '').length])));
  expect(q[0].state !== 'recorded', 'and it went straight on to the notes: ' + q[0].state);
});
await t('VM2: the hard cap warns at the warning time and ends the recording at the cap, even while someone keeps talking', { ...PHONE, serial: true }, async (page) => {
  await setup(page); await start(page);
  const talk = setInterval(() => page.evaluate(() => window.__say([['i dalje pričam o ponudi', false]])).catch(() => {}), 700);
  try {
    await page.locator('[data-cap-warn]').waitFor({ timeout: 14000 });
    expect(/Još oko minut/.test(await page.locator('[data-cap-warn]').innerText()), 'the warning line');
    await page.locator('.rec-sheet').waitFor({ state: 'detached', timeout: 14000 });
  } finally { clearInterval(talk); }
  expect((await takes(page)).length === 1, 'the recording was finished and kept at the cap');
});
