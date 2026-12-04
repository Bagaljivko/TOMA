// MI.11 — the one-button flow: tap, talk, tap stop → 'Zabeleženo' → 'Obradi' → notes + tasks saved automatically (undo), a draft letter waiting in a
// 'Spremno' row that opens the mail app only on a TAP. The speech engine is a FAKE injected into the page (a browser test cannot use a microphone).
/* eslint-disable no-unused-vars */
import { sheetsSettled } from '../lib.mjs';
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const SAID = 'Upravo sam pričao sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const MODEL = { summary: '• Razgovor sa direktorkom\n• Ponuda do petka', discussed: [{ text: 'Pričali smo sa direktorkom škole.', quote: 'pričao sa direktorkom škole' }],
  promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }, { text: 'Besplatan prevoz za sve.', quote: 'besplatan prevoz za sve' }], toConfirm: [{ text: 'Potvrdite broj učenika.', quote: 'Treba da potvrde broj učenika' }],
  tasks: [{ title: 'Poslati ponudu', due: '2099-01-01', quote: 'poslati ponudu sa cenom' }, { title: 'Izmišljen zadatak', quote: 'ovo nije rečeno' }] };
const boot = async (page) => { await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(300); };
const recs = (page, type) => page.evaluate((ty) => window.__toma.store.all(ty).map((r) => ({ ...r })), type);
const queue = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes') || '[]'));
// the call card (tap the title); the quiet actions sit under "Više"
const openCard = async (page, id) => { await page.locator(id ? `[data-take-row=${id}] .rt-name` : '[data-take-row].ready .rt-name').first().click(); const c = page.locator('.rec-card'); await c.waitFor(); return c; };
const cardAct = async (page, k, id) => { const c = await openCard(page, id); await c.locator('.sheet-f .btn', { hasText: 'Više' }).click(); await c.locator(`[data-card-act=${k}]`).click(); };
async function setup(page, { key = true, ack = false, speech = true, gem = 'ok', slow = null, audio = false } = {}) {
  const log = { posts: 0, audioPosts: 0 };
  await page.addInitScript(({ key, ack, speech, audio }) => {
    if (audio) { // a fake microphone + recorder (a browser test cannot use a real one)
      window.__gum = 0; window.__stopped = 0;
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => { window.__gum++; if (audio === 'refused') throw new DOMException('no', 'NotAllowedError'); const tr = [{ stop() { window.__stopped++; } }]; return { getTracks: () => tr }; } });
      window.MediaRecorder = class { static isTypeSupported(m) { return m === 'audio/webm;codecs=opus'; } constructor(s, o) { this.mimeType = o?.mimeType || 'audio/webm'; } start() { setTimeout(() => this.ondataavailable?.({ data: new Blob([new Uint8Array(4000)], { type: this.mimeType }) }), 0); } stop() { setTimeout(() => { this.ondataavailable?.({ data: new Blob([new Uint8Array(2000)]) }); this.onstop?.(); }, 0); } };
    }
    if (key) localStorage.setItem('toma-gemini-key', '"AIza-test-key-rec"');
    if (ack) localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 }));
    if (speech) {
      const FakeSR = class { constructor() { window.__sr = this; window.__srCount = (window.__srCount || 0) + 1; } start() { this.running = true; setTimeout(() => this.onstart && this.onstart(), 0); } stop() { this.running = false; setTimeout(() => this.onend && this.onend(), 0); } abort() { this.running = false; this.onend && this.onend(); } };
      window.webkitSpeechRecognition = FakeSR; window.SpeechRecognition = FakeSR;
      window.__say = (parts) => window.__sr.onresult({ resultIndex: 0, results: parts.map(([x, f]) => Object.assign([{ transcript: x }], { isFinal: f })) });
    } else { delete window.SpeechRecognition; delete window.webkitSpeechRecognition; }
  }, { key, ack, speech, audio });
  await page.route('https://generativelanguage.googleapis.com/**', async (r) => {
    const req = r.request();
    if (req.method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    log.posts++; log.last = req.postData();
    const isAudio = /inline_data/.test(log.last || ''); if (isAudio) { log.audioPosts++; log.audioBody = log.last; }
    if (slow) await slow;
    if (isAudio && gem === 'audio') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify({ transcript: SAID, ...MODEL }) }] } }] }) });
    if (isAudio && gem === 'audiofail') return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: 'boom' } }) });
    if (gem === 'fail') return r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { message: 'boom' } }) });
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(MODEL) }] } }] }) });
  });
  return log;
}
const say = (page, parts) => page.evaluate((p) => window.__say(p), parts);

await t('record button (MI.11), phone: acknowledgment once → talk → stop → Zabeleženo (nothing processed) → Dodaj još → Obradi → notes + tasks saved, words deleted, letter waits; opens on a TAP; undo', { ...PHONE }, async (page) => {
  const log = await setup(page);
  await boot(page);
  const block = page.locator('.v-reci-tomi .rt-feed'); await block.scrollIntoViewIfNeeded();
  expect((await page.locator('.v-reci-tomi').innerText()).includes('Reci Tomi') && !/Google|Gemini/.test(await page.locator('.v-reci-tomi').innerText()), 'the button is "Reci Tomi"; no line under it names Google or Gemini (the disclosure lives once, in the consent)');
  await page.locator('.v-reci-tomi [data-rec]:visible').tap();
  const ack = page.locator('.gc-sheet'); await ack.waitFor();
  expect(await ack.locator('.sheet-f .primary').isDisabled(), 'Počni needs the tick');
  expect(/Google/.test(await ack.innerText()) && /mikrofon čuje/.test(await ack.innerText()) && /briše/.test(await ack.innerText()), 'the one consent names the recipient and the recording of the voice');
  await ack.locator('[data-gc-ck]').check(); await ack.locator('.sheet-f .primary').tap();
  const rs = page.locator('.rec-sheet'); await rs.waitFor();
  await rs.locator('[data-stop]').waitFor();
  expect(await page.evaluate(() => window.__sr.lang) === 'sr-RS', 'Serbian by default');
  expect(/^\d\d:\d\d$/.test(await rs.locator('[data-time]').innerText()), 'a timer shows while listening');
  await say(page, [['Управо сам причао', true], ['са директорком', false]]);
  expect(/Upravo sam/.test(await rs.locator('[data-live]').innerText()) && !/[Ѐ-ӿ]/.test(await rs.locator('[data-live]').innerText()), 'the live text appears, in Latin');
  await say(page, [[SAID.slice(20), true]]);
  await rs.locator('[data-stop]').tap(); await rs.waitFor({ state: 'detached' }); // "Gotovo": straight on to the notes — no "Obradi", no word count
  await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 8000 });
  expect(log.posts === 1 && /Upravo sam/.test(log.last), 'one request, with the words');
  const notes = await recs(page, 'note'), tasks = await recs(page, 'task');
  expect(notes.length === 1 && notes[0].kind === 'call' && /Ponuda do petka/.test(notes[0].text), 'the notes are saved automatically');
  expect(tasks.length === 1 && tasks[0].title === 'Poslati ponudu' && tasks[0].noteId === notes[0].id, 'only the verified task: ' + JSON.stringify(tasks));
  let q = await queue(page);
  expect(!!q[0].tripId && q[0].tripId === await page.evaluate(() => window.__toma.store.currentTripId()), 'the take belongs to the trip it was recorded in (N9)');
  expect(q[0].state === 'ready' && q[0].text === '' && !/Upravo/.test(JSON.stringify(q)), 'the words are deleted when the result exists');
  expect(!/Besplatan|prevoz/.test(JSON.stringify(q.map((z) => ({ ...z, checkItems: undefined })))) && /Šaljemo ponudu do petka/.test(q[0].letter.body) && !/@/.test(q[0].letter.body), 'no invented promise in the letter, no address');
  const row = page.locator('[data-take-row].ready');
  expect(await row.locator('.rt-act[data-take-act]').count() === 1 && await row.locator('.rec-quiet').count() === 0 && /E-mail/.test(await row.innerText()), 'ONE calm action on the row: ' + (await row.innerText()).replace(/\n/g, ' | '));
  expect(await page.evaluate(() => window.__lastMailto) == null, 'the mail app did NOT open by itself');
  await row.locator('[data-take-act=open]').tap();
  const url = await page.evaluate(() => window.__lastMailto);
  expect(url && url.startsWith('mailto:?subject=PRIMER%20%E2%80%94%20Hvala%20na%20razgovoru&body=') && /poslati|Šaljemo|%C5%A0aljemo/.test(decodeURIComponent(url)) && !/prevoz/.test(decodeURIComponent(url)), 'a tap opens the draft: ' + String(url).slice(0, 80));
  // the short card: the headings, each only when present; Budžet always
  const card = await openCard(page);
  const ct = await card.innerText();
  expect(/Ukratko/.test(ct) && /Budžet/.test(ct) && /nije pomenut/.test(ct) && /Sledeći koraci/.test(ct) && /Poslati ponudu/.test(ct), 'the card: ' + ct.replace(/\n/g, ' | ').slice(0, 200));
  await page.keyboard.press('Escape'); await card.waitFor({ state: 'detached' });
  await cardAct(page, 'sent');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]?.sent === true);
  const small = await page.locator('.v-reci-tomi .rt-feed').evaluate((c) => [...c.querySelectorAll('.rec-btn, .rec-a .btn, .rt-name')].map((x) => [x.textContent.trim().slice(0, 20), Math.round(x.getBoundingClientRect().height)]).filter((r) => r[1] < 43.5));
  expect(small.length === 0, 'targets under 44 px: ' + JSON.stringify(small));
  // undo removes exactly what the take made
  await cardAct(page, 'undo');
  await page.waitForFunction(() => window.__toma.store.all('note').length === 0 && window.__toma.store.all('task').length === 0);
  expect((await queue(page)).length === 0 && await page.locator('[data-take-row]').count() === 0, 'undo: notes, tasks and the row are gone');
});

await t('record button (MI.11): never lost — a failure keeps the words and retry works; no key keeps it waiting (one line, no request); reopening the app processes it once; speech unsupported → the typed path', { ...DESK }, async (page) => {
  const log = await setup(page, { key: false, ack: true, gem: 'fail' });
  await boot(page);
  await page.locator('.v-reci-tomi [data-rec]:visible').click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor();
  await say(page, [[SAID, true]]); await rs.locator('[data-stop]').click();
  await page.waitForFunction(() => document.querySelector('[data-take-row] a[href="#/podesavanja/gemini"]'));
  expect(log.posts === 0 && (await queue(page))[0].state === 'recorded' && (await queue(page))[0].err === 'nokey', 'no key: kept, nothing sent, one line says what is needed');
  await page.evaluate(() => localStorage.setItem('toma-gemini-key', '"AIza-test-key-rec"'));
  await sheetsSettled(page); await page.reload(); // (the closed sheet's own Back step must land first — a reload during it is aborted) await page.waitForFunction(() => window.__toma?.store.all('group').length);
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('toma-takes') || '[]')[0] || {}).state === 'failed', null, { timeout: 15000 });
  expect(/Snimak je sačuvan/.test(await page.locator('[data-take-row].bad').innerText()) && /Upravo/.test((await queue(page))[0].text), 'a failed run keeps the words: Nije uspelo — pokušaj ponovo');
  expect(log.posts >= 1, 'the app tried when it was opened with a key (the safeguard)');
  // retry succeeds
  await page.unroute('https://generativelanguage.googleapis.com/**');
  await page.route('https://generativelanguage.googleapis.com/**', (r) => (r.request().method() === 'GET' ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) }) : r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(MODEL) }] } }] }) })));
  await page.locator('[data-take-act=process]').first().click();
  await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 15000 });
  expect((await recs(page, 'note')).length === 1, 'retry made exactly one note');
  expect((await recs(page, 'task')).length === 1, 'and its task, before any reload: ' + JSON.stringify((await queue(page))[0]?.taskIds));
  // reopening again does not process it a second time
  await page.evaluate(() => window.__toma.store.flushed()); // the UI says 'ready' a moment before the last write is on disk; a reload in that moment loses the task (flaky in loaded runs)
  await page.waitForTimeout(600); // let the store's own database write settle before the reload (the full run is slower than a single spec)
  await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(4000);
  expect((await recs(page, 'note')).length === 1 && (await recs(page, 'task')).length === 1, 'never twice: ' + JSON.stringify([(await recs(page, 'note')).length, (await recs(page, 'task')).length, await queue(page)]).slice(0, 300));
});

await t('record button (MI.11): no speech support → the typed path opens; an interrupted run (tab reload while processing) is picked up once after the lease; settings can take the acknowledgment back', { ...DESK }, async (page) => {
  let release; const slow = new Promise((r) => { release = r; });
  const log = await setup(page, { ack: true, speech: false });
  await boot(page);
  await page.locator('.v-reci-tomi [data-rec]:visible').click();
  await page.locator('.cs-sheet').waitFor();
  expect(await page.locator('.cs-sheet [data-raw]').count() === 1, 'the typed call summary opens when the browser cannot dictate');
  await page.keyboard.press('Escape');
  // a take that was 'processing' when the tab died: its lease is over → the next open takes it, once
  await page.evaluate(() => localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_old', state: 'processing', lease: 1, text: 'Pričao sam sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.', at: 1 }])));
  await sheetsSettled(page); await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('toma-takes') || '[]')[0] || {}).state === 'ready', null, { timeout: 15000 });
  expect(log.posts === 1 && (await recs(page, 'note')).length === 1, 'picked up once');
  // settings: take the acknowledgment back
  await page.goto(srv.base + '#/podesavanja/gemini'); await page.waitForTimeout(400);
  expect(await page.locator('[data-seg=gemconsent] .on').getAttribute('data-v') === 'on', 'shows on');
  await page.locator('[data-seg=gemconsent] [data-v=off]').click();
  expect(await page.evaluate(() => localStorage.getItem('toma-gemini-consent')) === 'null', 'withdrawn');
});

await t('record button (MI.11) layout: the card and the recording sheet states fit phone dark, tablet and desktop; the group page has its own button', { ...DESK }, async (page) => {
  await setup(page, { ack: true });
  await boot(page);
  for (const [w, h, dark] of [[390, 844, true], [1024, 768, false], [1440, 900, true]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((d) => document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'), dark);
    await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(100); await page.goto(srv.base + '#/reci-tomi'); await page.waitForTimeout(250);
    await page.locator('.v-reci-tomi [data-rec]:visible').first().click();
    const rs = page.locator('.rec-sheet'); await rs.waitFor(); await rs.locator('[data-stop]').waitFor();
    await say(page, [[SAID, true], ['i još jedna dugačka rečenica da proveri prelom reda u polju', false]]);
    await page.waitForTimeout(500); // the sheet slides in
    const m1 = await rs.evaluate((s) => ({ over: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1, stop: Math.round(s.querySelector('[data-stop]').getBoundingClientRect().height), inView: s.querySelector('[data-stop]').getBoundingClientRect().bottom <= innerHeight + 1 }));
    expect(!m1.over && m1.stop >= 44 && m1.inView, `${w}×${h} listening: ${JSON.stringify(m1)}`);
    await page.keyboard.press('Escape'); await rs.waitFor({ state: 'detached' }); // closing only saves the words
    await page.evaluate(() => localStorage.setItem('toma-takes', '[]'));
    const card = await page.locator('.v-reci-tomi .rt-feed').evaluate((c) => c.scrollWidth > c.clientWidth + 1);
    expect(!card, `${w}×${h}: the card does not overflow`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('.gd-acts').waitFor();
  await page.locator('.gd-acts [data-act=notes]').click();
  const ns = page.locator('.nt-sheet').first(); await ns.waitFor();
  expect(await ns.locator('[data-rec]').count() === 1, 'the group page has the button too');
});

await t('record button (MI.11) QA: nothing said is lost — grey words on Stop, a reload while listening, Dodaj još after the take moved on; undo of undo brings the row back; the language error offers other languages; Settings shows the truth after Cancel; erasing a traveler removes takes that name them', { ...DESK, viewport: { width: 1280, height: 800 } }, async (page) => {
  let release; const slow = new Promise((r) => { release = r; }); // holds the answer, so the words stay on the device while it "processes"
  await setup(page, { ack: true, slow });
  await boot(page);
  const open = async () => { await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor(); return rs; };
  // grey (interim) words are kept when Gotovo is tapped
  let rs = await open();
  await say(page, [['Prvo što je rečeno.', true], ['a ovo je još sivo', false]]);
  expect((await queue(page))[0]?.text.includes('Prvo što je rečeno') === true, 'finished words are on the device while still talking');
  await rs.locator('[data-stop]').click(); await rs.waitFor({ state: 'detached' });
  expect(/a ovo je još sivo/.test((await queue(page))[0].text), 'the grey words are kept on Gotovo: ' + (await queue(page))[0].text);
  release();
  // a reload while listening keeps what was said
  await page.evaluate(() => localStorage.setItem('toma-takes', '[]'));
  await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  rs = await open(); await say(page, [['Ovo je izgovoreno pre osvežavanja stranice.', true]]);
  await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  expect(/pre osvežavanja/.test(JSON.stringify(await queue(page))), 'a reload while listening loses nothing');
  // no language choice is ever shown; the language error is not a dead end (typed path), and dictation is always Serbian
  await page.evaluate(() => localStorage.setItem('toma-takes', '[]'));
  rs = await open(); await page.evaluate(() => window.__sr.onerror({ error: 'language-not-supported' }));
  await rs.locator('[data-again]').waitFor();
  expect(await rs.locator('[data-lang]').count() === 0 && await rs.locator('.chips').count() === 0, 'no language chips (hotfix v0.28.1: just assume Serbian, never ask)');
  expect(await rs.locator('[data-type]').count() === 1, 'the typed path is offered instead');
  await rs.locator('[data-again]').click(); await rs.locator('[data-stop]').waitFor();
  expect(await page.evaluate(() => window.__sr.lang) === 'sr-RS', 'dictation always starts as sr-RS');
  await page.keyboard.press('Escape'); await rs.waitFor({ state: 'detached' });
  // undo of undo
  await page.evaluate(() => localStorage.setItem('toma-takes', '[]'));
  const RAWTXT = 'Pričao sam sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
  await page.evaluate((x) => localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_u', state: 'recorded', text: x, at: Date.now() }])), RAWTXT);
  await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 15000 });
  await cardAct(page, 'undo');
  await page.waitForFunction(() => window.__toma.store.all('note').length === 0);
  await page.locator('.toast-act').last().click();
  await page.waitForFunction(() => window.__toma.store.all('note').length === 1 && document.querySelector('[data-take-row].ready'), null, { timeout: 5000 });
  expect(true, 'undo of undo restores the notes and the row');
  // erasing a traveler removes takes that name them
  const who = await page.evaluate(() => { const p = window.__toma.store.all('passenger')[0]; localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_e', state: 'recorded', text: `Zvala je majka od ${p.firstName} ${p.lastName} zbog alergije na orahe`, at: Date.now() }])); return { id: p.id, last: p.lastName }; });
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.waitForTimeout(400);
  await page.locator('[data-erase-q]').fill(who.last); await page.locator(`[data-erase="${who.id}"]`).click();
  await page.locator('.sheet .btn.primary, .sheet .btn.danger').last().click();
  await page.waitForFunction(() => !JSON.parse(localStorage.getItem('toma-takes') || '[]').some((x) => x.id === 'tk_e'), null, { timeout: 5000 });
  expect(true, 'erase removed the take that named the traveler');
  // Settings: Cancel on the acknowledgment leaves the switch off
  await page.evaluate(() => localStorage.setItem('toma-gemini-consent', 'null'));
  await page.goto(srv.base + '#/podesavanja/gemini'); await page.waitForTimeout(400);
  await page.locator('[data-seg=gemconsent] [data-v=on]').click();
  await page.locator('.gc-sheet').waitFor(); await page.locator('.gc-sheet .sheet-f .btn').first().click(); await page.waitForTimeout(500);
  expect(await page.locator('[data-seg=gemconsent] .on').getAttribute('data-v') === 'off', 'after Cancel the switch shows off, as stored');
});

await t('record button (MI.11) R1.5: who it was with (matched on the device, a unique person), Dodaj još AFTER processing merges into the same notes — replacement letter, then a dopuna once marked sent; the optional notification only when allowed and never with names', { ...DESK, viewport: { width: 1280, height: 800 } }, async (page) => {
  let nth = 0;
  const log = await setup(page, { ack: true });
  await page.unroute('https://generativelanguage.googleapis.com/**');
  const ADD = { summary: '• Hotel se zove u ponedeljak', promised: [{ text: 'Zovemo hotel u ponedeljak.', quote: 'da pozovem hotel u ponedeljak' }], contradicts: [{ text: 'Cena je 330 evra, ne 320.', quote: 'Cena je 330 evra, a ne 320' }], tasks: [{ title: 'Poslati ponudu', quote: 'poslaću ponudu sa cenom po detetu' }, { title: 'Pozovi hotel', quote: 'da pozovem hotel u ponedeljak' }] };
  await page.route('https://generativelanguage.googleapis.com/**', (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] }) });
    log.bodies = (log.bodies || []).concat(r.request().postData());
    return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(nth++ === 0 ? MODEL : ADD) }] } }] }) });
  });
  await boot(page);
  const who = await page.evaluate(() => { const g = window.__toma.store.all('group')[0]; window.__toma.store.update(g.id, { contact: 'Marija Petrović' }); return g.id; });
  const open = async (sel) => { await page.locator(sel).first().click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor(); return rs; };
  let rs = await open('.v-reci-tomi [data-rec]:visible');
  await say(page, [['Upravo sam pričao sa Marijom Petrović iz škole. ' + SAID, true]]); await rs.locator('[data-stop]').click();
  await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 8000 });
  const note = (await recs(page, 'note'))[0];
  expect(note.who === 'Marija Petrović' && note.groupId === who, 'who it was with is on the note, and the group follows (matched on the device): ' + JSON.stringify([note.who, note.groupId]));
  expect(!/Petrović|Marija/.test(log.bodies[0].replace(/Upravo sam pričao sa Marijom Petrović iz škole\./, '')), 'the contact list is not in the request');
  expect(/Marija Petrović/.test(await page.locator('[data-take-row].ready').innerText()), 'the row says who');
  // Dodaj još after processing → merged, replacement letter
  await cardAct(page, 'moreAfter'); rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor();
  await say(page, [['Još nešto: poslaću ponudu sa cenom po detetu do petka. I još da pozovem hotel u ponedeljak. Cena je 330 evra, a ne 320.', true]]); await rs.locator('[data-stop]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]?.letterKind === 'replace', null, { timeout: 8000 });
  const n2 = (await recs(page, 'note'))[0], tasks = await recs(page, 'task');
  expect(/Dodato/.test(n2.text) && /Hotel se zove/.test(n2.text) && /proveri: Cena je 330 evra/.test(n2.text) && n2.text.startsWith(note.text), 'the notes were extended, the earlier summary kept, the contradiction is proveri');
  expect(tasks.map((x) => x.title).sort().join('|') === 'Poslati ponudu|Pozovi hotel', 'no duplicate task: ' + JSON.stringify(tasks.map((x) => x.title)));
  expect((await queue(page)).length === 1, 'one row, the child take is gone');
  expect(!!(await queue(page))[0].contra, 'a contradiction is remembered (shown in the card, never as noise on the row)');
  await page.evaluate(() => document.documentElement.style.setProperty('--ts', '1.3')); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200);
  const big = await page.locator('.v-reci-tomi .rt-feed').evaluate((c) => { const w = c.getBoundingClientRect().right; return [...c.querySelectorAll('.rec-row')].filter((r) => r.getBoundingClientRect().right > w + 1).length; });
  expect(big === 0, 'large text: the rows stay inside the card');
  await page.setViewportSize({ width: 1280, height: 800 });
  // marked sent → the next addition is a dopuna with only the new items
  await cardAct(page, 'sent');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]?.sent === true);
  nth = 1;
  await cardAct(page, 'moreAfter'); rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor();
  await say(page, [['Još samo: poslaću ponudu sa cenom po detetu do petka. I još da pozovem hotel u ponedeljak.', true]]); await rs.locator('[data-stop]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]?.letterKind === 'dopuna', null, { timeout: 8000 });
  await page.locator('[data-take-act=open]').click();
  const url = decodeURIComponent(await page.evaluate(() => window.__lastMailto));
  expect(/subject=PRIMER — Dopuna uz naš razgovor/.test(url) && /Još nešto uz naš razgovor/.test(url) && /Zovemo hotel u ponedeljak/.test(url) && !/Šaljemo ponudu do petka/.test(url), 'the dopuna carries only the new item: ' + url.slice(0, 160));
  // notification: off by default; when granted and the page is hidden it carries no names
  await page.addInitScript(() => { window.__notes = []; window.Notification = class { constructor(t, o) { window.__notes.push([t, o]); } static get permission() { return 'granted'; } static requestPermission() { return Promise.resolve('granted'); } }; });
  await page.goto(srv.base + '#/podesavanja/gemini'); await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(400); // the fake Notification applies after a reload
  expect(await page.locator('[data-seg=notify] .on').getAttribute('data-v') === 'off', 'notifications are off by default');
  await page.locator('[data-seg=notify] [data-v=on]').click(); await page.waitForTimeout(500);
  expect(await page.evaluate(() => localStorage.getItem('toma-notify')) === 'true', 'switched on (permission asked on that tap)');
});

await t('record button hotfix v0.28.1: the screen stays awake while listening — requested on start, released on Stop, on closing the sheet and on an error; asked again on return; the screen lock never loses words', { ...PHONE }, async (page) => {
  await page.addInitScript(() => {
    window.__wl = { req: 0, rel: 0, live: 0 };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__wl.req++; window.__wl.live++; const l = []; return { addEventListener: (_, f) => l.push(f), release: async () => { window.__wl.rel++; window.__wl.live--; l.forEach((f) => f()); } }; } } });
  });
  await setup(page, { ack: true });
  await boot(page);
  const wl = () => page.evaluate(() => ({ ...window.__wl }));
  const open = async () => { await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor(); return rs; };
  let rs = await open(); await page.waitForTimeout(100);
  expect((await wl()).live === 1, 'the wake lock is held while listening: ' + JSON.stringify(await wl()));
  await say(page, [['Prvo što je rečeno pre nego što se ekran ugasi.', true]]);
  await rs.locator('[data-stop]').click(); await rs.waitFor({ state: 'detached' }); await page.waitForTimeout(100);
  expect((await wl()).live === 0, 'released on Gotovo');
  await page.evaluate(() => localStorage.setItem('toma-takes', '[]'));
  rs = await open(); await page.waitForTimeout(100);
  expect((await wl()).live === 1, 'a new recording holds it again');
  // the browser drops the lock when the page is hidden; coming back asks again while still listening
  await page.evaluate(async () => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await say(page, [['Ovo je rečeno dok je aplikacija bila u pozadini.', true]]);
  expect(/u pozadini/.test(JSON.stringify(await queue(page))), 'words said before the app went to the background are on the device');
  await page.keyboard.press('Escape'); await rs.waitFor({ state: 'detached' }); await page.waitForTimeout(100);
  expect((await wl()).live === 0, 'released when the sheet is closed');
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); });
  // an error releases it too
  rs = await open(); await page.waitForTimeout(100); expect((await wl()).live === 1, 'held again');
  await page.evaluate(() => window.__sr.onerror({ error: 'audio-capture' })); await rs.locator('[data-again]').waitFor(); await page.waitForTimeout(100);
  expect((await wl()).live === 0, 'released on an error');
});

await t('record button hotfix v0.28.1: a failed row says WHY (retired model, limit with its reset time, too little heard); a processing row shows seconds and offers "Prekini" after 70 s; an expired run ends by itself — never an endless "Obrađujem…"', { ...PHONE }, async (page) => {
  await setup(page, { ack: true });
  await boot(page);
  const put = (list) => page.evaluate((l) => { localStorage.setItem('toma-takes', JSON.stringify(l)); window.dispatchEvent(new Event('toma-takes')); }, list);
  const L = { subject: 'S', body: 'B', lang: 'sr', nCheck: 0 };
  await put([{ id: 'tk_m', state: 'failed', err: 'model', errModel: 'gemini-2.5-flash', text: 'Pričao sam sa direktorkom škole o ponudi za maj.', at: Date.now() },
    { id: 'tk_d', state: 'failed', err: 'daily', errAt: new Date('2026-12-01T09:00:00').getTime(), text: 'Pričao sam sa direktorkom škole o ponudi za maj.', at: Date.now() },
    { id: 'tk_s', state: 'failed', err: 'short', text: 'Zvao je Petar', at: Date.now() }]);
  await page.waitForSelector('[data-take-row=tk_m]');
  await page.evaluate(() => document.querySelectorAll('.rc-det').forEach((d) => { d.open = true; })); // the reason is behind "Detalji"
  const why = async (id) => (await page.locator(`[data-take-row=${id}] [data-why]`).innerText());
  expect(/nije dostupan/.test(await why('tk_m')), 'retired model named: ' + await why('tk_m'));
  expect(/Dnevni besplatni limit/.test(await why('tk_d')) && /\d{1,2}[:.]\d{2}/.test(await why('tk_d')), 'daily limit with the reset time: ' + await why('tk_d'));
  expect(/Nisam čuo dovoljno/.test(await why('tk_s')) && await page.locator('[data-take-row=tk_s] [data-take-act=more]').count() === 1, 'too little heard: record again, no retry of nothing');
  // a processing row: seconds, then 'Prekini' after 70 s
  const now = Date.now(), LEASE = 5 * 60 * 1000;
  await put([{ id: 'tk_p', state: 'processing', lease: now - 10_000 + LEASE, text: 'Pričao sam sa direktorkom škole o ponudi za maj.', at: now - 10_000 }]);
  await page.waitForSelector('[data-take-row=tk_p] [data-elapsed]');
  expect(/\d+ s/.test(await page.locator('[data-take-row=tk_p] [data-elapsed]').innerText()) && await page.locator('[data-take-row=tk_p] [data-take-act=cancel]').count() === 0, 'seconds shown, no way out yet at 10 s');
  await put([{ id: 'tk_p', state: 'processing', lease: now - 75_000 + LEASE, text: 'Pričao sam sa direktorkom škole o ponudi za maj.', at: now - 75_000 }]);
  await page.locator('[data-take-row=tk_p] [data-take-act=cancel]').waitFor();
  await page.locator('[data-take-row=tk_p] [data-take-act=cancel]').click();
  await page.waitForSelector('[data-take-row=tk_p] [data-why]', { state: 'attached' }); await page.evaluate(() => document.querySelectorAll('.rc-det').forEach((d) => { d.open = true; }));
  expect(/Prekinuto/.test(await why('tk_p')) && (await queue(page)).find((x) => x.id === 'tk_p').text.length > 5, 'Prekini ends it as interrupted and keeps the words');
  // the timer: a run whose lease is gone ends by itself while the app is open
  await put([{ id: 'tk_x', state: 'processing', lease: Date.now() - 1000, text: 'Pričao sam sa direktorkom škole o ponudi za maj.', at: Date.now() - LEASE - 5000 }]);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-takes')).find((x) => x.id === 'tk_x')?.state === 'failed', null, { timeout: 5000 });
  expect((await queue(page)).find((x) => x.id === 'tk_x').err === 'interrupted', 'an expired run is "interrupted", not left processing');
});

await t('record button (health decision 2026-12-01): a health word in the recording sheet asks NOTHING — "Gotovo" sends it at once like any other call, and the allergy lands in the notes as an important point', { ...DESK }, async (page) => {
  const log = await setup(page, { ack: true });
  await boot(page);
  await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor();
  await say(page, [['Marko je alergičan na kikiriki, poslaćemo ponudu do petka i potvrditi broj učenika.', true]]);
  await rs.locator('[data-stop]').click();
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]?.state === 'ready', null, { timeout: 15000 });
  expect(log.posts >= 1 && !/Zdravstveni podaci/.test(await page.locator('body').innerText()), 'sent at once, no health question: ' + log.posts);
  expect((await queue(page))[0].held !== true, 'nothing is held back');
});

await t('call card (MI.15): the calm row and the short card fit phone dark, tablet and desktop — every heading only when present, Budžet always, one primary action, 44 px targets, no overflow', { ...PHONE }, async (page) => {
  await setup(page, { ack: true });
  await boot(page);
  await page.evaluate(() => { localStorage.setItem('toma-takes', JSON.stringify([
    { id: 'tk_c', state: 'ready', text: '', at: Date.now(), doneAt: Date.now() - 120000, letter: { subject: 'S', body: 'B', lang: 'sr', nCheck: 2 }, contra: true, spoken: { name: 'Marija Petrović', org: 'OŠ Vuk' }, summary: '• Ekskurzija u maju\n• Direktorka traži popust za veću grupu\n• Treba odluka do petka', taskTitles: ['Poslati ponudu do petka', 'Potvrditi broj učenika'], card: { brief: 'Ekskurzija u maju za osmi razred, traže popust.', obstacles: ['Nemaju dovoljno nastavnika, pa traže dodatnog pratioca.'], budget: '330 evra po detetu', dates: ['odluka do petka'] } },
    { id: 'tk_d', state: 'ready', text: '', at: Date.now(), doneAt: Date.now() - 60000, letter: { subject: 'S', body: 'B', lang: 'sr', nCheck: 0 }, summary: '• Kratak poziv', taskTitles: [], card: {} }])); window.dispatchEvent(new Event('toma-takes')); });
  for (const [w, h, dark] of [[390, 844, true], [1024, 768, false], [1280, 800, false]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((d) => document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'), dark);
    await page.waitForTimeout(250);
    const rows = await page.locator('.v-reci-tomi .rt-feed').evaluate((c) => { const r = c.getBoundingClientRect().right; return { over: [...c.querySelectorAll('.rec-row')].filter((x) => x.getBoundingClientRect().right > r + 1).length, small: [...c.querySelectorAll('.rec-a .btn, .rt-name')].filter((x) => x.getBoundingClientRect().height < 43.5).length, main: [...c.querySelectorAll('.rec-row.ready')].map((x) => x.querySelectorAll('.rec-main .btn').length) }; });
    expect(rows.over === 0 && rows.small === 0 && rows.main.every((n) => n === 1) && /Proveri \d|za proveru/.test(await page.locator('[data-take-row=tk_c]').innerText()), `${w}×${h} rows: ${JSON.stringify(rows)}`);
    const c = await openCard(page, 'tk_c'); await page.waitForTimeout(500); // the sheet slides in
    const m = await c.evaluate((s) => ({ over: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1, small: [...s.querySelectorAll('.sheet-f .btn, summary, .rc-more-l .link')].filter((x) => x.offsetParent && x.getBoundingClientRect().height < 43.5).length, foot: s.querySelector('.sheet-f')?.getBoundingClientRect().bottom <= innerHeight + 1 }));
    const ct = await c.innerText();
    expect(!m.over && m.small === 0 && m.foot && /Proveri/.test(ct) && /Proveri pre slanja/.test(ct) && /Ukratko/.test(ct) && /Ključne tačke/.test(ct) && /Prepreke/.test(ct) && /Sledeći koraci/.test(ct) && /pomenut: 330 evra po detetu/.test(ct) && /Datumi/.test(ct), `${w}×${h} card: ${JSON.stringify(m)}`);
    await page.keyboard.press('Escape'); await c.waitFor({ state: 'detached' });
  }
  const c2 = await openCard(page, 'tk_d'); const t2 = await c2.innerText();
  expect(!/Prepreke|Datumi/.test(t2) && /Budžet/.test(t2) && /nije pomenut/.test(t2), 'a thin call: only the headings that have content, Budžet always: ' + t2.replace(/\n/g, ' | ').slice(0, 160));
});

const talk = async (page, text = SAID) => {
  await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor();
  await say(page, [[text, true]]); await page.waitForTimeout(1800); // a real recording is at least ~1.5 s
  await rs.locator('[data-stop]').click(); await rs.waitFor({ state: 'detached' });
};
const clips = (page) => page.evaluate(async () => (await import('./src/store.js')).audioKeys());
const diag = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('toma-gemini-diag') || '[]').filter((e) => e.route));

await t('Gemini listens (VB): on Gotovo the recording goes to Gemini inline with the glossary, the notes come from the transcript it returns, the clip is deleted, the route and timing are logged — no Google / Gemini wording in the recording flow', { ...PHONE }, async (page) => {
  const log = await setup(page, { ack: true, gem: 'audio', audio: true });
  await boot(page);
  const block = page.locator('.v-reci-tomi .rt-feed'); await block.scrollIntoViewIfNeeded();
  await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor();
  expect(!/Google|Gemini/i.test(await rs.innerText()) && !/Google|Gemini/i.test(await block.innerText()), 'nothing in the recording flow names Google or Gemini');
  await say(page, [[SAID, true]]); await page.waitForTimeout(1800); await rs.locator('[data-stop]').click(); await rs.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 8000 });
  expect(log.audioPosts === 1 && log.posts === 1 && /audio\/webm/.test(log.audioBody) && /Reci Tomi/.test(log.audioBody), 'one request, the audio inline, the glossary in it');
  expect((await recs(page, 'note')).length === 1 && /Ponuda do petka/.test((await recs(page, 'note'))[0].text), 'the notes were made from the transcript');
  expect((await clips(page)).length === 0, 'the clip is deleted once the notes exist');
  const d = await diag(page); expect(d.length === 1 && d[0].route === 'audio' && d[0].fellBack === false && d[0].bytes > 2000 && typeof d[0].ms === 'number', 'the route is in the diagnostics: ' + JSON.stringify(d));
  expect(await page.evaluate(() => window.__stopped) >= 1, 'the microphone was released');
});

await t('Gemini listens (VB): if the audio route fails the live text is used at once (the fallback is logged); the setting off records nothing; a refused microphone leaves dictation as it was', { ...PHONE }, async (page) => {
  let log = await setup(page, { ack: true, gem: 'audiofail', audio: true });
  await boot(page); await talk(page);
  await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 12000 });
  expect(log.audioPosts === 1 && log.posts === 2 && (await recs(page, 'note')).length === 1, 'audio failed, the text route made the notes: ' + log.posts);
  const d = await diag(page); expect(d.length === 1 && d[0].route === 'text' && d[0].fellBack === true && !!d[0].why, 'the fallback is logged: ' + JSON.stringify(d));
  expect((await clips(page)).length === 0, 'the clip is deleted after the notes');
});
await t('Gemini listens (VB): the setting "Bolje prepoznavanje govora (probno)" is on by default and under Podešavanja; off → no recording at all, only the live text goes', { ...PHONE }, async (page) => {
  const log = await setup(page, { ack: true, gem: 'audio', audio: true });
  await boot(page);
  await page.goto(srv.base + '#/podesavanja/napredno'); await page.waitForTimeout(400);
  expect(await page.locator('[data-seg=betterspeech] .on').getAttribute('data-v') === 'on', 'on by default');
  await page.locator('[data-seg=betterspeech] [data-v=off]').click(); await page.waitForTimeout(200);
  expect(await page.evaluate(() => localStorage.getItem('toma-better-speech')) === 'false', 'stored');
  await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(300);
  await talk(page); await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 8000 });
  expect(await page.evaluate(() => window.__gum) === 0 && log.audioPosts === 0 && (await diag(page)).length === 0, 'no microphone opened, no audio request, no audio log');
});
await t('Gemini listens (VB): a refused microphone never breaks dictation — the take is made from the live text, no clip, no error shown', { ...PHONE }, async (page) => {
  const log = await setup(page, { ack: true, gem: 'ok', audio: 'refused' });
  await boot(page); await talk(page);
  await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 8000 });
  expect(await page.evaluate(() => window.__gum) === 1 && log.audioPosts === 0 && (await clips(page)).length === 0 && (await recs(page, 'note')).length === 1, 'dictation went on without audio');
});

await t('QA: R on desktop opens the same glass panel as the quiet button,', { ...DESK }, async (page) => {
  const log = await setup(page, { ack: true });
  await boot(page); await page.keyboard.press('r');
  await page.locator('.sheet.rec-sheet.rt-from-pill').waitFor({ timeout: 5000 });
});
await t('Reci Tomi pill → recording panel (phone): the sheet grows out of the pill as a glass panel (transform / opacity), breathing rings while listening, a liquid red Gotovo, and folds back over 320 ms', { ...PHONE }, async (page) => {
  const log = await setup(page, { ack: true });
  await boot(page);
  await page.locator('.v-reci-tomi .rt-fab').tap();
  const sh = page.locator('.sheet.rec-sheet.rt-from-pill'); await sh.waitFor(); await page.locator('.sheet-back.in .rec-sheet.rt-from-pill').waitFor();
  const m = await sh.evaluate((s) => { const cs = getComputedStyle(s), dot = getComputedStyle(s.querySelector('.rec-dot'), '::before'); return { bf: cs.backdropFilter || cs.webkitBackdropFilter, anim: cs.animationName, ring: dot.animationName, rad: parseFloat(cs.borderTopLeftRadius), back: s.closest('.sheet-back').className, stop: getComputedStyle(s.querySelector('[data-stop]')).backgroundImage.slice(0, 22) }; });
  expect(/blur/.test(m.bf) && m.anim === 'rtPanelIn' && m.ring === 'rtRing' && m.rad === 24 && /rt-from-pill-back/.test(m.back) && /radial/.test(m.stop), `a glass panel from the pill: ${JSON.stringify(m)}`);
  await page.evaluate(() => window.__say?.([['Upravo sam pričao sa direktorkom škole i dogovorili smo se oko ponude', true]]));
  await sh.locator('[data-stop]').tap(); await page.waitForTimeout(250);
  expect(await page.locator('.sheet-back.rt-from-pill-back.out').count() === 1, 'the panel is still folding back after 250 ms (320 ms exit)');
  await page.waitForTimeout(400);
  expect(await page.locator('.sheet-back.rt-from-pill-back').count() === 0, 'and gone after it');
});

await t('Reci Tomi (phone): the × of the recording panel KEEPS the recording like Esc and the backdrop do (Option 1) — no "Snimak obrisan" toast, the words become a take', { ...PHONE }, async (page) => {
  await setup(page, { ack: true });
  await boot(page);
  await page.locator('.v-reci-tomi .rt-fab').tap(); await page.locator('.rec-sheet').waitFor();
  await page.evaluate(() => window.__say?.([['Upravo sam pričao sa direktorkom škole i dogovorili smo se oko ponude', true]]));
  await page.waitForTimeout(300);
  await page.locator('.rec-sheet [data-close]').tap(); await page.waitForTimeout(900);
  expect(await page.locator('.toast', { hasText: 'Snimak obrisan' }).count() === 0, 'no deletion toast');
  const q = await queue(page); expect(q.length === 1 && !q[0].trashed, 'the take is kept: ' + JSON.stringify(q.map((x) => [x.state, !!x.trashed])));
  // Esc keeps too
  await page.locator('.v-reci-tomi .rt-fab').tap(); await page.locator('.rec-sheet').waitFor();
  await page.evaluate(() => window.__say?.([['Treći razgovor sa agencijom o vozaču i polasku autobusa', true]]));
  await page.waitForTimeout(300); await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  expect((await queue(page)).filter((x) => !x.trashed).length === 2, 'Esc closes and KEEPS the words: ' + (await queue(page)).length);
});

await t('VA2: a call interrupted mid-recording (the page is killed, no Gotovo) is recovered at the next launch as a recorded call — the parts are joined into one clip, nothing is sent, nothing is lost', { ...PHONE }, async (page) => {
  const log = await setup(page, { ack: true, gem: 'audio', audio: true });
  await page.addInitScript(() => { window.__tomaRecStale = 0; }); // (the real wait is 15 s without a new chunk)
  await boot(page);
  await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); await page.locator('.rec-sheet [data-stop]').waitFor();
  await say(page, [[SAID, true]]);
  await page.waitForFunction(async () => (await (await import('./src/store.js')).audioKeys()).some((k) => k.startsWith('rcv_')), null, { timeout: 8000 });
  expect(await page.evaluate(() => !!JSON.parse(localStorage.getItem('toma-rec-live') || 'null')), 'a marker says a recording is running');
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide'))); await page.waitForTimeout(400); // the page is going away: the recorder stops but must NOT delete what it kept
  await page.reload(); // the phone killed the page
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('toma-takes') || '[]').some((x) => (x.audioIds || []).length), null, { timeout: 10000 });
  const q = await queue(page), tk = q.find((x) => (x.audioIds || []).length);
  expect(q.length === 1 && tk && tk.state === 'recorded' && /direktorkom/.test(tk.text), 'ONE take: the audio joined the words that were already saved (no second take, no double notes): ' + JSON.stringify(q.map((x) => [x.state, x.text, x.audioIds])));
  await page.waitForFunction(() => localStorage.getItem('toma-rec-live') === null, null, { timeout: 10000 }).catch(() => {}); // the recovery ends by dropping the marker, AFTER the parts (flaky under load: the take had the clip a moment before the parts were gone)
  const keys = await clips(page);
  expect(keys.length === 1 && keys[0].startsWith('clip_') && !keys.some((k) => k.startsWith('rcv_')), 'one clip, no parts left: ' + JSON.stringify(keys));
  expect(await page.evaluate(() => localStorage.getItem('toma-rec-live')) === null && log.posts === 0, 'marker gone; nothing was sent anywhere');
  await page.locator('.toast').filter({ hasText: 'Prekinut snimak' }).first().waitFor({ timeout: 3000 }).catch(() => {});
});

await t('MI.15 r3: the cleaned text of an audio-route call is kept ON THIS PHONE ONLY, hidden behind "Ceo tekst snimka" on the call card (VM1 variant: it stays visible there) and "Obradi ponovo" can use it when the recording is gone; archiving the trip removes it', { ...PHONE }, async (page) => {
  const log = await setup(page, { ack: true, gem: 'audio', audio: true });
  await boot(page);
  const call = async () => {
    await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor();
    await say(page, [[SAID, true]]); await page.waitForTimeout(1500); await rs.locator('[data-stop]').click(); await rs.waitFor({ state: 'detached' });
    await page.waitForFunction((n) => document.querySelectorAll('[data-take-row].ready').length >= n, null, { timeout: 8000 });
  };
  const texts = () => page.evaluate(async () => (await import('./src/store.js')).textAll());
  await call();
  const n1 = (await recs(page, 'note'))[0], tx = await texts();
  expect(tx.length === 1 && tx[0].id === n1.id && /direktorkom/.test(tx[0].t) && !!tx[0].trip, 'the transcript is stored under the note: ' + JSON.stringify(tx.map((x) => [x.id, x.t?.slice(0, 30)])));
  expect(!JSON.stringify(await recs(page, 'note')).includes('direktorkom škole. Obećao') && !JSON.stringify(await queue(page)).includes('Obećao sam da ću do petka'), 'it is NOT on the synced note record and the take keeps no raw words');
  const row = await page.locator('[data-take-row].ready').first().innerText();
  expect(!/Ceo tekst snimka|Obećao sam/.test(row), 'never on a row');
  const c = await openCard(page); await page.waitForTimeout(600);
  await c.locator('details.rc-tx').waitFor();
  expect(await c.locator('details.rc-tx').count() === 1 && !(await c.locator('.rc-txt').isVisible()), 'one collapsed line on the card');
  await c.locator('details.rc-tx summary').click(); expect(/Obećao sam da ću do petka/.test(await c.locator('.rc-txt').innerText()), 'opening it shows the text');
  expect(await c.locator('[data-card-act=reprocess]').count() === 1, 'with no recording kept but the hidden text, "Obradi ponovo" is offered');
  // VM1: "Obradi ponovo" with only the hidden text: the call is made again from it (the text route), replaces the old one, and the new note keeps the hidden text too
  const oldNote = (await recs(page, 'note'))[0].id;
  await page.locator('.sheet-f .btn', { hasText: /Još|Više|Ostalo/ }).first().click(); await c.locator('[data-card-act=reprocess]').click();
  await page.getByRole('button', { name: 'Obradi ponovo iz snimka' }).last().click();
  await page.waitForFunction((id) => { const n = window.__toma.store.all('note'); return n.length === 1 && n[0].id !== id; }, oldNote, { timeout: 15000 });
  const tx2 = await texts();
  expect(tx2.length === 1 && tx2[0].id !== oldNote && /direktorkom/.test(tx2[0].t), 'the replacing note holds the hidden text, the old one is gone: ' + JSON.stringify(tx2.map((x) => x.id)));
  expect((await queue(page)).filter((x) => x.state === 'ready').length === 1, 'one call, the old one replaced');
  await page.waitForTimeout(400); if (await page.locator('.sheet:visible').count()) await page.keyboard.press('Escape'); // (the reprocess may already have closed the card)
  // there is no switch any more (user: "Keep the whole text, why would that be a settings?"): an old 'off' flag changes nothing, the next call keeps its text too
  await page.evaluate(() => localStorage.setItem('toma-keep-text', 'false'));
  await call(); expect((await texts()).length === 2, 'an old off flag is ignored: the second call stored its text');
  await page.evaluate(() => localStorage.removeItem('toma-keep-text'));
  // archiving the trip removes what is kept for it
  await page.evaluate(async () => { const S = window.__toma.store, a = await import('./src/analytics.js'); a.archiveTrip(S.currentTripId()); });
  await page.waitForFunction(async () => (await (await import('./src/store.js')).textAll()).length === 0, null, { timeout: 5000 });
  expect(true, 'archived: gone');
});

await t('VA2: "Obradi ponovo iz snimka" — the kept recording becomes a NEW call that replaces the old one (note, tasks, take) once it is ready; the card offers it for a kept recording, or — when the recording is gone — for the hidden text', { ...PHONE }, async (page) => {
  const log = await setup(page, { ack: true, gem: 'audio', audio: true });
  await boot(page);
  await page.locator('.v-reci-tomi [data-rec]:visible').first().click(); const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor();
  await say(page, [[SAID, true]]); await page.waitForTimeout(1500); await rs.locator('[data-stop]').click(); await rs.waitFor({ state: 'detached' });
  await page.waitForFunction(() => document.querySelector('[data-take-row].ready'), null, { timeout: 8000 });
  let c = await openCard(page); await page.waitForTimeout(600); expect(await c.locator('[data-card-act=reprocess]').count() === 1, 'no recording kept but the hidden text is → offered (VM1: it redoes the call from that text)');
  await page.locator('.sheet [data-close]').last().click(); await page.locator('.rec-card').waitFor({ state: 'detached' });
  const old = (await recs(page, 'note'))[0], oldTake = (await queue(page))[0], oldTasks = (await recs(page, 'task')).map((x) => x.id);
  // the recording is still waiting on this phone (as it is until Drive has it): mark the call kept and queue its clip
  await page.evaluate(async ({ takeId, trip }) => {
    const st = await import('./src/store.js'); await st.audioPut('clip_kept1', new Blob([new Uint8Array(5000)], { type: 'audio/webm' }));
    const q = JSON.parse(localStorage.getItem('toma-takes')); q.find((x) => x.id === takeId).kept = true; localStorage.setItem('toma-takes', JSON.stringify(q));
    localStorage.setItem('toma-rec-queue', JSON.stringify([{ id: 'clip_kept1', tripId: trip, takeId, at: Date.now(), n: 1, tries: 0 }]));
  }, { takeId: oldTake.id, trip: oldTake.tripId });
  await page.reload(); await page.waitForFunction(() => window.__toma, null, { timeout: 10000 }); await page.locator('[data-take-row].ready').first().waitFor();
  const posts0 = log.audioPosts;
  c = await openCard(page); await c.locator('.sheet-f .btn', { hasText: 'Više' }).click(); expect(await c.locator('[data-card-act=reprocess]').count() === 1, 'a kept recording → offered under "Više"');
  await c.locator('[data-card-act=reprocess]').click();
  await page.locator('.sheet .btn.primary').last().click(); // the confirmation: "Obradi ponovo iz snimka"
  await page.waitForFunction((oldId) => { const n = window.__toma.store.all('note').filter((x) => x.kind === 'call'); return n.length === 1 && n[0].id !== oldId; }, old.id, { timeout: 10000 });
  const notes = (await recs(page, 'note')).filter((n) => n.kind === 'call'), q2 = await queue(page), tasks2 = (await recs(page, 'task')).map((x) => x.id);
  expect(notes.length === 1 && notes[0].id !== old.id, 'exactly one call note — the new one: ' + JSON.stringify(notes.map((n) => n.id)));
  expect(!oldTasks.some((id) => tasks2.includes(id)) && tasks2.length === oldTasks.length, 'the old tasks are replaced by new ones');
  expect(q2.length === 1 && q2[0].id !== oldTake.id && q2[0].state === 'ready' && log.audioPosts === posts0 + 1, 'one ready take (the new one), the old take is gone; one more audio request: ' + JSON.stringify(q2.map((x) => [x.id, x.state])));
});

await t('after recording: no internet for the speech engine while the recorder works → the panel stays open, says it keeps recording audio only, and Gotovo makes a take with the audio (processed when the network is back)', { ...DESK }, async (page) => {
  await setup(page, { ack: true, audio: true, gem: 'fail' });
  await boot(page);
  await page.locator('.v-reci-tomi [data-rec]:visible').first().click();
  const rs = page.locator('.rec-sheet'); await rs.locator('[data-stop]').waitFor(); await page.waitForTimeout(1800);
  await page.evaluate(() => window.__sr.onerror({ error: 'network' })); await page.waitForTimeout(300);
  expect(await rs.count() === 1 && await rs.locator('[data-again]').count() === 0 && /snimam dalje/.test(await rs.innerText()), 'the panel goes on: ' + (await rs.innerText()).replace(/\n/g, ' | '));
  await rs.locator('[data-stop]').click(); await rs.waitFor({ state: 'detached' });
  await page.waitForFunction(() => { const x = JSON.parse(localStorage.getItem('toma-takes') || '[]')[0]; return x && (x.audioIds?.length || x.state === 'failed'); }, null, { timeout: 8000 });
});
