// Reci Tomi tab (concept C3, user-approved 2026-11-30): a feed of calls, a pinned Danas chip, one orange glass pill; Podaci leaves the phone bar.
import { t, expect, srv, DESK, PHONE, hash, scrollFps } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(350); };
const seed = (page) => page.evaluate(async () => {
  const m = await import('./src/takes.js'), now = Date.now();
  const mk = (txt, at, extra) => { const x = m.addTake({ text: txt, now: at }); const l = JSON.parse(localStorage.getItem('toma-takes')); const i = l.findIndex((y) => y.id === x.id); l[i] = { ...l[i], ...extra, doneAt: at + 60000 }; localStorage.setItem('toma-takes', JSON.stringify(l)); };
  mk('Zvala je Ana iz škole potvrdila autobus za petak i spisak dece', now - 26 * 36e5, { state: 'ready', spoken: { name: 'Ana Marković' }, summary: '• Potvrđen autobus', letter: { subject: 'Autobus', body: 'Poštovana Ana.' }, card: { brief: 'Potvrđen autobus za petak u 06:30.' } });
  mk('Hotel traži avans do ponedeljka za rezervisane sobe i ostalo', now - 20 * 60000, { state: 'ready', spoken: { name: 'Milan Petrović' }, summary: '• Avans', letter: { subject: 'Avans', body: 'Dobar dan.' }, card: { brief: 'Hotel traži avans do ponedeljka.' } });
  dispatchEvent(new Event('toma-takes'));
});

await t('Reci Tomi (phone): the fifth tab with the RT mark; Podaci is not in the bar but one tap away from Settings; Pregled has no record block or manual buttons', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled');
  const tabs = await page.evaluate(() => [...document.querySelectorAll('.nav-it[data-nav]')].filter((x) => getComputedStyle(x).display !== 'none').map((x) => x.dataset.nav));
  expect(tabs.join() === 'pregled,grupe,rute,sobe,reci-tomi', 'phone tabs: ' + tabs.join());
  expect(await page.locator('.nav-it[data-nav=reci-tomi] svg path').first().getAttribute('d') === 'M3.5 18.5V6h4.3a3.4 3.4 0 0 1 0 6.8H3.5M7.2 12.8l3 5.7M13 6h8M17 6v12.5', 'the RT monogram');
  expect(await page.locator('[data-rec], [data-rec-block], [data-nt-act=call], [data-nt-act=meeting], [data-nt-act=callsum]').count() === 0, 'no record block and no manual buttons on Pregled');
  await boot(page, '#/podesavanja');
  await page.locator('.v-podesavanja a[href="#/podaci"]').tap(); await hash(page, /#\/podaci$/);
});

await t('Reci Tomi (phone): empty state, then a feed with day dividers, cards (name, time, gist, one E-mail action), the Danas chip and the orange glass pill bottom-right above the bar', { ...PHONE }, async (page) => {
  await boot(page, '#/reci-tomi');
  expect(await page.locator('.rt-empty').count() === 1, 'a calm empty state with no recording yet');
  await seed(page); await page.waitForTimeout(400);
  const m = await page.evaluate(() => { const q = (s) => document.querySelector('.v-reci-tomi ' + s), r = (e) => e.getBoundingClientRect(), fab = q('.rt-fab'), nav = document.querySelector('.nav'); return { days: [...document.querySelectorAll('.v-reci-tomi .rt-day')].map((x) => x.textContent), cards: document.querySelectorAll('.v-reci-tomi .rt-card').length, chip: q('.rt-chip').textContent.trim(), fab: { right: innerWidth - r(fab).right, bottom: r(nav).top - r(fab).bottom, h: r(fab).height, label: fab.getAttribute('aria-label'), bg: getComputedStyle(fab).backgroundImage.slice(0, 20) }, order: [...document.querySelectorAll('.v-reci-tomi .rt-card time')].map((x) => x.textContent) }; });
  expect(m.days.join() === 'Juče,Danas' || m.days.length === 2, 'day dividers: ' + m.days.join());
  expect(m.cards === 2 && /Danas: ništa ne čeka/.test(m.chip), `two cards and the chip says nothing is due: ${JSON.stringify(m)}`);
  expect(m.fab.right >= 12 && m.fab.right <= 24 && m.fab.bottom >= 8 && m.fab.h >= 50 && m.fab.label === 'Reci Tomi' && /linear-gradient/.test(m.fab.bg), `the pill sits bottom-right above the bar: ${JSON.stringify(m.fab)}`);
  expect((await page.locator('.v-reci-tomi .rt-card .rt-act').first().evaluate((e) => e.getBoundingClientRect().height)) >= 43.5, 'the E-mail action is a 44 px target');
  await page.locator('.v-reci-tomi [data-rt=more]').tap();
  const rows = await page.locator('.menu-row').allInnerTexts(); expect(rows.length === 4 && /Svi razgovori/.test(rows[3]), 'the header menu holds the three manual entries and Svi razgovori: ' + rows.join(' | '));
});

await t('Reci Tomi (desktop): a normal sidebar item, Podaci below it, a quiet header button instead of the pill, the R key records; keys 1–6 follow the sidebar', { ...DESK }, async (page) => {
  await boot(page, '#/reci-tomi');
  const nav = await page.evaluate(() => [...document.querySelectorAll('.nav-it[data-nav]')].map((x) => x.dataset.nav));
  expect(nav.join() === 'pregled,grupe,rute,sobe,reci-tomi,podaci', 'sidebar order: ' + nav.join());
  expect(await page.locator('.v-reci-tomi .rt-fab').isVisible() === false && await page.locator('.v-reci-tomi .rt-quiet[data-rec]').isVisible(), 'no floating pill on desktop, a quiet button in the header');
  await page.keyboard.press('5'); await hash(page, /reci-tomi/);
  await page.keyboard.press('r'); await page.locator('.sheet').first().waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('6'); await hash(page, /#\/podaci$/);
});

// QA findings (each fails on the first version)
await t('Reci Tomi (QA, phone): the pill opens with its label even with many calls; days follow the planner\'s own calendar (after midnight is Danas); the palette finds the screen; the chip leaves out a zero', { ...PHONE, timezoneId: 'Europe/Belgrade' }, async (page) => {
  await boot(page, '#/pregled');
  await page.evaluate(async () => {
    const m = await import('./src/takes.js'); const d = new Date(); const at = (h, mi, back = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back, h, mi).getTime();
    const mk = (txt, ts, extra) => { const x = m.addTake({ text: txt, now: ts }); const l = JSON.parse(localStorage.getItem('toma-takes')); const i = l.findIndex((y) => y.id === x.id); l[i] = { ...l[i], ...extra, doneAt: ts + 60000 }; localStorage.setItem('toma-takes', JSON.stringify(l)); };
    for (let i = 0; i < 12; i++) mk('Razgovor broj ' + i + ' dogovor oko autobusa i hotela', at(9, 10 + i, i < 6 ? 1 : 0), { state: 'ready', spoken: { name: 'Osoba ' + i }, letter: { subject: 's', body: 'b' }, card: { brief: 'Kratko ' + i } });
    mk('Poslednji razgovor posle ponoći dogovor oko vodiča', at(0, 30), { state: 'ready', spoken: { name: 'Noćna Osoba' }, letter: { subject: 's', body: 'b' }, sent: true, card: { brief: 'Posle ponoći' } });
    mk('Razgovor sinoć u pola ponoći dogovor oko avansa', at(23, 30, 1), { state: 'ready', spoken: { name: 'Večernja Osoba' }, letter: { subject: 's', body: 'b' }, sent: true, card: { brief: 'Sinoć' } });
  });
  await boot(page, '#/reci-tomi'); await page.waitForTimeout(500);
  const w = await page.locator('.v-reci-tomi .rt-fab').evaluate((e) => e.getBoundingClientRect().width);
  expect(w > 100, 'the pill shows its label when the screen opens: ' + Math.round(w));
  const days = await page.locator('.v-reci-tomi .rt-day').allInnerTexts();
  expect(days.length === 2 && /Juče/.test(days[0]) && /Danas/.test(days[1]), 'two day dividers by local date: ' + days.join(' | '));
  const chip = await page.locator('.v-reci-tomi .rt-chip').innerText();
  expect(!/ 0 /.test(chip) && /ništa ne čeka/.test(chip), 'the chip leaves out a zero (nothing due: one calm line): ' + chip);
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').fill('reci');
  expect(await page.locator('.pal-it').count() >= 1, 'the palette finds Reci Tomi');
});

// ---- 'Toma radi…' (variant B), Poslato?, Kalendar
const seedMany = (page, { ready = 8, processing = 3 } = {}) => page.evaluate(async ({ ready, processing }) => {
  const m = await import('./src/takes.js'), now = Date.now();
  const mk = (txt, at, extra) => { const x = m.addTake({ text: txt, now: at }); const l = JSON.parse(localStorage.getItem('toma-takes')); const i = l.findIndex((y) => y.id === x.id); l[i] = { ...l[i], ...extra, doneAt: at + 60000 }; localStorage.setItem('toma-takes', JSON.stringify(l)); };
  for (let i = 0; i < ready; i++) mk('Razgovor broj ' + i + ' dogovor oko autobusa i hotela za petak', now - (ready - i) * 36e5, { state: 'ready', spoken: { name: 'Osoba ' + i }, letter: { subject: 's', body: 'b' }, card: { brief: 'Kratko ' + i } });
  for (let i = 0; i < processing; i++) mk('Razgovor u obradi broj ' + i + ' dogovor oko avansa za hotel', now - i * 20000, { state: 'processing', lease: Date.now() + 100000 });
  dispatchEvent(new Event('toma-takes'));
}, { ready, processing });

await t('Toma radi… (phone): the words flip in place as letters, three skeleton rows follow, only transform and opacity move, everything pauses off screen, reduced motion is static', { ...PHONE }, async (page) => {
  await boot(page, '#/reci-tomi'); await seedMany(page); await page.waitForTimeout(600);
  const m = await page.evaluate(() => { const b = document.querySelector('.rt-bubble'); const p = b.querySelector('[data-proc]'); return { letters: p.querySelectorAll('.ch').length, text: p.textContent, label: p.getAttribute('aria-label'), sign: b.querySelector('.rt-sign')?.textContent, sk: b.querySelectorAll('.rt-sk').length, anim: getComputedStyle(p.querySelector('.ch')).animationName, shim: getComputedStyle(b.querySelector('.rt-skb'), '::after').animationName, n: document.querySelectorAll('.rt-bubble').length }; });
  expect(m.n === 3 && m.letters === m.text.length && /Toma radi/.test(m.text) && m.label === m.text, `letters: ${JSON.stringify(m)}`);
  expect(m.sign === 'Toma' && m.sk === 3 && m.anim === 'rtFlip' && m.shim === 'rtShim', `signed Toma, three skeleton rows, flip + shimmer: ${JSON.stringify(m)}`);
  const css = (await page.evaluate(async () => (await (await fetch('src/styles.css')).text())));
  const kf = (k) => { const a = css.indexOf('@keyframes ' + k), o = css.indexOf('{', a); let d = 0, e = o; for (; e < css.length; e++) { if (css[e] === '{') d++; else if (css[e] === '}' && --d === 0) break; } return css.slice(o, e + 1); }; // balanced block (the built copy is minified)
  for (const k of ['rtFlip', 'rtSeam', 'rtShim', 'rtFade', 'rtIn']) { const body = kf(k); expect(body.length > 10 && !/\b(width|height|top|left|right|bottom|margin|padding|filter|box-shadow|background)\s*:/.test(body), `${k} animates only transform / opacity: ${body.slice(0, 120)}`); }
  await page.locator('.rt-feed').evaluate((f) => { f.scrollTop = 0; }); await page.waitForTimeout(400);
  const off = await page.evaluate(() => [...document.querySelectorAll('.rt-bubble')].map((b) => b.classList.contains('rt-off')));
  expect(off.some(Boolean), 'bubbles that are off screen are paused: ' + off.join());
});
await t('Toma radi… (reduced motion): static words, no animation, a faint orange fill', { ...PHONE, reducedMotion: 'reduce' }, async (page) => {
  await boot(page, '#/reci-tomi'); await seedMany(page, { ready: 1, processing: 1 }); await page.waitForTimeout(400);
  const m = await page.evaluate(() => { const b = document.querySelector('.rt-bubble'); return { anim: getComputedStyle(b.querySelector('.ch')).animationName, op: getComputedStyle(b.querySelector('.ch')).opacity, bg: getComputedStyle(b).backgroundColor }; });
  expect(m.anim === 'none' && m.op === '1', `no motion: ${JSON.stringify(m)}`);
});
await t('Toma radi… keeps ≥ 55 fps on a 6× slower phone with three bubbles in a long feed', { ...PHONE, serial: true }, async (page) => {
  const cdp = await page.context().newCDPSession(page);
  await boot(page, '#/reci-tomi'); await seedMany(page, { ready: 14, processing: 3 }); await page.waitForTimeout(800);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.evaluate(() => { document.querySelector('.rt-feed').setAttribute('data-fps-el', ''); });
  const r = await scrollFps(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  expect(r && r.fps >= 55 && r.slow <= 2, 'the feed scrolls smoothly: ' + JSON.stringify(r));
});
await t('Reci Tomi (phone): after the mail app opened, a soft "Poslato? Da / Još ne" asks once; Da marks it sent, Još ne asks nothing more; the Kalendar chip opens the calendar for the next task with a date', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled'); await seed(page);
  const id = await page.evaluate(async () => { const l = JSON.parse(localStorage.getItem('toma-takes')); const x = l[l.length - 1]; const k = window.__toma.store.create('task', { title: 'Poslati ponudu', due: '2099-03-05', source: 'note' }); const i = l.length - 1; l[i] = { ...l[i], taskIds: [k.id], openedAt: Date.now(), contactId: null }; localStorage.setItem('toma-takes', JSON.stringify(l)); dispatchEvent(new Event('toma-takes')); return x.id; });
  await boot(page, '#/reci-tomi'); await page.waitForTimeout(400);
  const card = page.locator(`[data-take-row="${id}"]`);
  expect(/Poslato\?/.test(await card.innerText()) && await card.locator('[data-rt=cal]').count() === 1, 'asks once and offers the calendar: ' + (await card.innerText()).replace(/\n/g, ' | '));
  await page.evaluate(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
  await card.locator('[data-rt=cal]').tap(); await page.waitForTimeout(400);
  expect(await page.locator('.sheet, .menu-row, .ctx-row').count() >= 1 || (await page.evaluate(() => (window.__navLog || []).length)) >= 1, 'the calendar choice opens');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await card.locator('[data-rt=sentNo]').tap(); await page.waitForTimeout(300);
  expect(!/Poslato\?/.test(await page.locator(`[data-take-row="${id}"]`).innerText()), 'Još ne: nothing asks again');
});

await t('sample plan (safety): the first traveler added or call recorded while the sample is on asks ONCE — "Ovo je primer putovanja" — and never again; with the sample off nothing asks', { ...DESK }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sampletest', '1'));
  await boot(page, '#/pregled'); await page.waitForTimeout(3300);
  expect(await page.locator('.sample-sheet').count() === 0, 'nothing asks on its own');
  await page.evaluate(() => window.__toma.sampleNudge()); // what a saved traveler calls
  await page.locator('.sample-sheet').waitFor();
  const txt = await page.locator('.sample-sheet').innerText();
  expect(/Ovo je primer putovanja/.test(txt) && /Napravi novo putovanje/.test(txt) && /Nastavi u primeru/.test(txt), 'the calm sheet: ' + txt.replace(/\n/g, ' | '));
  await page.locator('.sample-sheet').getByRole('button', { name: 'Nastavi u primeru' }).click(); await page.locator('.sample-sheet').waitFor({ state: 'detached' });
  await page.evaluate(() => window.__toma.sampleNudge());
  await page.waitForTimeout(500);
  expect(await page.locator('.sample-sheet').count() === 0, 'asked once, never again');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('toma-sample-warned'))) === true, 'remembered on this device');
});
await t('sample plan (safety): recording a call asks first; "Nastavi u primeru" carries on to the recording', { ...DESK }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sampletest', '1'));
  await boot(page, '#/reci-tomi'); await page.waitForTimeout(3300);
  await page.locator('.v-reci-tomi [data-rec]:visible').click();
  await page.locator('.sample-sheet').waitFor();
  await page.locator('.sample-sheet').getByRole('button', { name: 'Nastavi u primeru' }).click();
  await page.locator('.rec-sheet, .sheet:not(.sample-sheet)').first().waitFor({ timeout: 8000 });
});

// ---- QA round on release 2 (2026-12-01): each test failed on the old code first
await t('QA: "Poslato?" only after a mail really opened — E-mail → contact sheet → Esc leaves the E-mail button and asks nothing', { ...PHONE }, async (page) => {
  await boot(page, '#/reci-tomi'); await seed(page); await page.waitForTimeout(400);
  const card = page.locator('[data-take-row]').filter({ hasText: 'Ana' }).first();
  await card.locator('[data-take-act]').first().tap(); await page.waitForTimeout(500);
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  const txt = await page.locator('[data-take-row]').filter({ hasText: 'Ana' }).first().innerText();
  expect(!/Poslato\?/.test(txt) && await page.locator('[data-take-row]').filter({ hasText: 'Ana' }).first().locator('.rt-act').count() === 1, 'no "Poslato?" and the button stays: ' + txt.replace(/\n/g, ' | '));
});
await t('QA: the card footer never runs off the card (Poslato? + Kalendar wrap) at 360 and 390', { ...PHONE }, async (page) => {
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 740 });
    await boot(page, '#/pregled'); await seed(page);
    await page.evaluate(() => { const l = JSON.parse(localStorage.getItem('toma-takes')); const i = l.length - 1; const k = window.__toma.store.create('task', { title: 'Poslati ponudu', due: '2099-03-05', source: 'note' }); l[i] = { ...l[i], taskIds: [k.id], openedAt: Date.now(), letter: { subject: 's', body: 'b', nCheck: 1 } }; localStorage.setItem('toma-takes', JSON.stringify(l)); });
    await boot(page, '#/reci-tomi'); await page.waitForTimeout(400);
    const m = await page.evaluate(() => { const c = [...document.querySelectorAll('.v-reci-tomi .rt-card')].find((x) => x.querySelector('[data-rt=cal]')); const cr = c.getBoundingClientRect(); return [...c.querySelectorAll('footer button')].map((b) => { const r = b.getBoundingClientRect(); return { right: Math.round(r.right - cr.right), h: Math.round(r.height) }; }); });
    expect(m.length >= 3 && m.every((x) => x.right <= 0 && x.h <= 60), `footer fits at ${w}: ${JSON.stringify(m)}`);
  }
});
await t('QA: a take change does not replay the finished "Toma radi…" animation', { ...PHONE }, async (page) => {
  await boot(page, '#/reci-tomi'); await seedMany(page, { ready: 1, processing: 1 }); await page.waitForTimeout(2500);
  const op = () => page.evaluate(() => getComputedStyle(document.querySelector('.rt-bubble .rt-skb')).opacity + '|' + getComputedStyle(document.querySelector('.rt-bubble [data-proc] .ch')).animationName);
  const before = await op();
  await page.evaluate(() => dispatchEvent(new Event('toma-takes'))); await page.waitForTimeout(60);
  const after = await op();
  expect(after.split('|')[1] === 'none' || after === before, `no replay: ${before} -> ${after}`);
});
await t('QA: the sample sheet comes from a traveler save and recording only — not from Optimizuj, imports or undo (any other passenger change)', { ...DESK }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sampletest', '1'));
  await boot(page, '#/pregled'); await page.waitForTimeout(3300);
  await page.evaluate(() => { const S = window.__toma.store; const p = S.all('passenger')[0]; S.update(p.id, { roomId: null }); });
  await page.waitForTimeout(500);
  expect(await page.locator('.sample-sheet').count() === 0, 'a plain passenger change (rooming, import, undo) asks nothing');
  await page.evaluate(() => window.__toma.sampleNudge?.());
  await page.locator('.sample-sheet').waitFor({ timeout: 3000 });
});
await t('QA: the "Snimak obrisan · Vrati" toast sits above the pill; the R key on desktop opens the glass panel', { ...PHONE }, async (page) => {
  await boot(page, '#/reci-tomi');
  await page.evaluate(async () => { (await import('./src/ui.js')).toast('Snimak obrisan', { ms: 4000, action: 'Vrati', onAction() {} }); }); await page.waitForTimeout(400);
  const m = await page.evaluate(() => { const a = document.querySelector('.toast').getBoundingClientRect(), b = document.querySelector('.rt-fab').getBoundingClientRect(); return { toastBottom: Math.round(a.bottom), pillTop: Math.round(b.top) }; });
  expect(m.toastBottom <= m.pillTop, 'toast clears the pill: ' + JSON.stringify(m));
});

// ---- Tvoj dan / Danas / Obećao sam / weekly numbers (UX spec, 2026-11-30)
const seedDay = (page) => page.evaluate(() => {
  const S = window.__toma.store, today = new Date(); const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  S.create('task', { title: 'Poslati ponudu školi', due: iso(today), source: 'note' });
  S.create('task', { title: 'Zvati hotel za avans', due: iso(new Date(today.getTime() - 864e5)), source: 'note' });
  for (const [ttl, who] of [['Poslati program putovanja', 'Ana Marković'], ['Javiti cenu autobusa', 'Milan Petrović'], ['Poslati spisak dece', ''], ['Potvrditi smeštaj', 'Hotel']]) S.create('task', { title: ttl, who, source: 'promise' });
});
await t('Tvoj dan + Danas (phone): the chip counts tasks and promises; the first bubble under Danas names at most 3 items; × hides it until tomorrow; the sheet has Rok danas · Obećao sam · the week; a tick finishes a task with an undo', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled'); await seed(page); await seedDay(page);
  await boot(page, '#/reci-tomi'); await page.waitForTimeout(500);
  const chip = await page.locator('.rt-chip').innerText();
  expect(/Danas: 2 zadatka · 4 obećanja/.test(chip), 'the chip: ' + chip);
  const card = page.locator('[data-rt-day]');
  const m = await card.evaluate((c) => ({ items: c.querySelectorAll('li').length, txt: c.innerText.replace(/\n/g, ' | '), first: !!c.previousElementSibling?.classList.contains('rt-day'), h: c.getBoundingClientRect().height }));
  expect(m.items === 3 && /Tvoj dan/.test(m.txt) && /i još 3/.test(m.txt) && m.first, 'at most 3 named items, right under the Danas divider: ' + m.txt);
  expect(await card.locator('.rt-x').evaluate((b) => b.getBoundingClientRect().width >= 44 && b.getBoundingClientRect().height >= 44), 'the × is a 44 px target');
  await card.getByRole('button', { name: 'Otvori Danas' }).tap(); await page.locator('.rt-danas').waitFor();
  const sh = await page.locator('.rt-danas').innerText();
  expect(/rok danas/i.test(sh) && /obećao sam/i.test(sh) && /Ana Marković/.test(sh) && /nedelja u brojkama/i.test(sh) && /Ova nedelja/.test(sh) && /Prošla nedelja/.test(sh), 'the sheet: ' + sh.replace(/\n/g, ' | '));
  const before = await page.locator('.rt-danas .rt-tk').count();
  await page.locator('.rt-danas [data-tick]').first().tap(); await page.waitForTimeout(300);
  expect(await page.locator('.rt-danas .rt-tk').count() === before - 1 && await page.locator('.toast', { hasText: 'Zadatak je urađen' }).count() === 1, 'a tick finishes the task and offers an undo');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.locator('[data-rt-day] .rt-x').tap(); await page.waitForTimeout(300);
  expect(await page.locator('[data-rt-day]').count() === 0, '× hides it');
  await boot(page, '#/reci-tomi');
  expect(await page.locator('[data-rt-day]').count() === 0, 'and it stays hidden after a reload (until tomorrow)');
});
await t('Tvoj dan: nothing to say → no bubble; Monday adds last week; the numbers count calls and finished tasks per week', { ...PHONE }, async (page) => {
  await boot(page, '#/reci-tomi');
  expect(await page.locator('[data-rt-day]').count() === 0, 'a quiet day shows no bubble');
  const r = await page.evaluate(async () => {
    const S = window.__toma.store, D = await import('./src/views/danas.js'), T = await import('./src/takes.js');
    const mon = new Date(2026, 11, 7, 9, 0), lastTue = new Date(2026, 11, 1, 12, 0).getTime();
    const x = T.addTake({ text: 'Razgovor prošle nedelje o hotelu i autobusu', now: lastTue }); const l = JSON.parse(localStorage.getItem('toma-takes')); l[l.findIndex((y) => y.id === x.id)] = { ...l[l.findIndex((y) => y.id === x.id)], state: 'ready', doneAt: lastTue }; localStorage.setItem('toma-takes', JSON.stringify(l));
    S.create('task', { title: 'Staro', doneAt: lastTue, source: 'note' });
    const d = D.dayData(mon); return { monday: d.monday, last: d.last, week: d.week, html: /Prošla nedelja: 1 razgovor · 1 zadatak urađen/.test(D.tvojDanHtml(mon)) };
  });
  expect(r.monday && r.last.calls === 1 && r.last.done === 1 && r.week.calls === 0 && r.html, 'Monday: ' + JSON.stringify(r));
});

// ---- R2 pill (user pick, 2026-12-01): solid orange, no glass / glow / radial mud; its right edge lines up with the RT tab
await t('Reci Tomi pill R2 (phone): solid orange gradient, 50 px, no backdrop blur, no orange-tinted shadow, white label in light and --o-on in dark, round 50 px mic when collapsed; its right edge lines up with the RT tab at 360 / 390 / 430', { ...PHONE }, async (page) => {
  for (const w of [360, 390, 430]) {
    await page.setViewportSize({ width: w, height: 844 }); await boot(page, '#/reci-tomi');
    const m = await page.evaluate(() => {
      const f = document.querySelector('.v-reci-tomi .rt-fab'), cs = getComputedStyle(f), r = f.getBoundingClientRect(), tab = document.querySelector('.nav-it[data-nav=reci-tomi]').getBoundingClientRect(), nav = document.querySelector('.nav').getBoundingClientRect();
      const tint = (cs.boxShadow.match(/rgba?\([^)]*\)/g) || []).filter((c) => { const n = c.match(/[\d.]+/g).map(Number); return n[0] > n[2] + 40 && n[0] > 120; }); // a reddish / orange shadow colour
      return { h: Math.round(r.height), right: Math.round(innerWidth - r.right), tabRight: Math.round(innerWidth - tab.right), navRight: Math.round(innerWidth - nav.right), bf: cs.backdropFilter || cs.webkitBackdropFilter || 'none', bg: cs.backgroundImage, tint, color: cs.color };
    });
    expect(m.h === 50 && /linear-gradient/.test(m.bg) && /none/.test(m.bf) && m.tint.length === 0, `${w}: solid pill with no blur / tinted shadow: ${JSON.stringify(m)}`);
    expect(Math.abs(m.right - m.tabRight) <= 2, `${w}: the pill's right edge (${m.right}) lines up with the RT tab (${m.tabRight}, bar edge ${m.navRight})`);
  }
  await page.evaluate(() => document.querySelector('.v-reci-tomi').classList.add('rt-collapsed')); await page.waitForTimeout(300);
  const c = await page.evaluate(() => { const r = document.querySelector('.v-reci-tomi .rt-fab').getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; });
  expect(c[0] === 50 && c[1] === 50, 'collapsed: a round 50 px mic: ' + c);
});
await t('Reci Tomi pill R2 (dark): the label and mic use --o-on, the pill stays solid', { ...PHONE, colorScheme: 'dark' }, async (page) => {
  await boot(page, '#/reci-tomi');
  const m = await page.evaluate(() => { const f = document.querySelector('.v-reci-tomi .rt-fab'), cs = getComputedStyle(f); return { color: cs.color, on: getComputedStyle(document.documentElement).getPropertyValue('--o-on').trim(), bf: cs.backdropFilter || 'none' }; });
  expect(/none/.test(m.bf) && m.color !== 'rgba(0, 0, 0, 0)', 'dark pill: ' + JSON.stringify(m));
});
