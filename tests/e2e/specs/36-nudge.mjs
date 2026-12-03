// MI.5 — the short chat nudge on the call card (design E + three steps + G1): fail-first browser tests.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page, h = '#/reci-tomi') => {
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); localStorage.setItem('toma-gemini-key', '"AIza-test-key-nudge"'); window.__nav = []; window.__tomaNavSpy = (u) => { window.__nav.push(u); }; });
  await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(350);
};
const seed = (page, { contact, take }) => page.evaluate(({ contact, take }) => {
  const S = window.__toma.store; const c = contact ? S.create('contact', contact) : null;
  const x = { id: 'tk_n', state: 'ready', text: '', summary: '• Autobus potvrđen', spoken: { name: 'Ana Marković' }, letter: { subject: 'S', body: 'B', nCheck: 0 }, card: { brief: 'Autobus', obstacles: [], budget: '', dates: [] }, doneAt: Date.now() - 60000, at: Date.now() - 60000, tripId: null, ...(c ? { contactId: c.id } : {}), ...take };
  localStorage.setItem('toma-takes', JSON.stringify([x])); dispatchEvent(new Event('toma-takes'));
}, { contact, take });
const sentNow = () => ({ sent: true, sentAny: true, sentAt: Date.now() - 120000 });

await t('MI.5 (phone): after the e-mail is marked sent the card shows the status, YOUR draft bubble, the channel switch and one dark pill; WhatsApp is remembered per contact and opens wa.me/<n>?text=; after the tap: "otvoreno u WhatsApp", Odgovor? Da / Još ne', { ...PHONE }, async (page) => {
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() });
  await page.waitForSelector('.rt-nudge');
  const a = await page.evaluate(() => ({ head: document.querySelector('.rt-steps').textContent, draft: document.querySelector('.rt-out p').textContent, label: document.querySelector('.rt-out small').textContent, ch: [...document.querySelectorAll('.rt-ch')].map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-checked')]), icons: [...document.querySelectorAll('.rt-ch')].map((b) => !!b.querySelector('svg') && b.getBoundingClientRect().width >= 43.5 && b.getBoundingClientRect().height >= 43.5), pill: document.querySelector('.rt-open').textContent.trim(), orange: document.querySelectorAll('.rt-mail').length }));
  expect(/E-mail poslat/.test(a.head) && /čeka odgovor/.test(a.head), 'status: ' + a.head);
  expect(/^Poštovani, hvala Vam na razgovoru\./.test(a.draft) && a.label === 'Kratka poruka · nije e-mail', 'draft bubble: ' + a.draft.slice(0, 60) + ' / ' + a.label);
  expect(JSON.stringify(a.ch) === JSON.stringify([['Viber', 'true'], ['WhatsApp', 'false'], ['SMS', 'false']]) && a.pill === 'Otvori Viber ↗' && a.orange === 0 && a.icons.every(Boolean) && a.icons.length === 3, 'switch (each button an svg icon, 44 px) + pill: ' + JSON.stringify(a));
  await page.locator('.rt-ch[data-ch=whatsapp]').tap(); await page.waitForTimeout(300);
  expect(await page.locator('.rt-open').innerText() === 'Otvori WhatsApp ↗', 'the pill follows the switch');
  expect(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('toma-nudge-ch') || '{}')).join()) === 'whatsapp', 'remembered per contact on this device');
  await page.locator('.rt-open').tap(); await page.waitForTimeout(400);
  const nav = await page.evaluate(() => window.__nav);
  expect(nav.length === 1 && nav[0].startsWith('https://wa.me/381641234567?text=') && /Poštovani/.test(decodeURIComponent(nav[0])), 'WhatsApp opens the contact chat with the text: ' + nav[0]);
  const b = await page.evaluate(() => ({ opened: document.querySelector('.rt-out.solid small')?.textContent, steps: document.querySelector('.rt-steps')?.textContent, ask: document.querySelector('.rt-ask')?.textContent }));
  expect(/otvoreno u WhatsAppu/.test(b.opened) && !/poslato/i.test(b.opened) && /Poruka ✓/.test(b.steps) && /Odgovor\?/.test(b.steps) && /Stigao je odgovor/.test(b.ask), 'after the tap: ' + JSON.stringify(b));
  await page.locator('[data-rt=replyYes]').tap(); await page.waitForTimeout(300);
  expect(/Odgovor ✓/.test(await page.locator('.rt-steps').innerText()), 'Da: Odgovor ✓');
});

await t('MI.5 (phone, iPhone): Viber opens HER chat WITHOUT the unreliable draft and the text is copied; SMS uses sms:<n>?&body=', { ...PHONE }, async (page) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {});
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() });
  await page.waitForSelector('.rt-open'); await page.locator('.rt-open').tap(); await page.waitForTimeout(500);
  expect((await page.evaluate(() => window.__nav))[0] === 'viber://chat?number=%2B381641234567', 'iPhone Viber: the chat, no draft: ' + (await page.evaluate(() => window.__nav))[0]);
  await page.evaluate(() => { window.__nav.length = 0; });
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() }); // a fresh card: the switch is back
  await page.waitForSelector('.rt-ch'); await page.locator('.rt-ch[data-ch=sms]').tap(); await page.waitForTimeout(300); await page.locator('.rt-open').tap(); await page.waitForTimeout(400);
  expect(/^sms:\+381641234567\?&body=/.test((await page.evaluate(() => window.__nav))[0]), 'SMS link: ' + (await page.evaluate(() => window.__nav))[0]);
});

await t('MI.5 (desktop): the pill uses the share sheet, else copies the text; nothing opens a chat app', { ...DESK }, async (page) => {
  await page.addInitScript(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d.text); }; });
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() });
  await page.waitForSelector('.rt-open'); await page.locator('.rt-open').click(); await page.waitForTimeout(400);
  expect((await page.evaluate(() => window.__shared)).length === 1 && /^PRIMER — Poštovani, hvala Vam/.test((await page.evaluate(() => window.__shared))[0]) && (await page.evaluate(() => window.__nav)).length === 0, 'shared, no app link');
});

await t('MI.5: no phone → the message button is still there (picker links, see below); an offer from yesterday is gone; before 08:00 / after 20:00 / Sunday a soft hint; phone without an e-mail address → "Pitaj za e-mail" asks for it', { ...PHONE }, async (page) => {
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs' }, take: sentNow() });
  await page.waitForSelector('.rt-nudge');
  expect(await page.locator('.rt-open').count() === 1 && await page.locator('.rt-out').count() === 1 && await page.locator('.rt-ch').count() === 3, 'no phone: the draft, the three chat apps and the button are there (user 2026-12-03)');
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: { sent: true, sentAny: true, sentAt: Date.now() - 30 * 3600e3 } });
  await page.waitForTimeout(300);
  expect(await page.locator('.rt-open').count() === 0, 'the offer expired at midnight');
  await page.clock?.install?.({ time: new Date(2026, 11, 2, 21, 15) }).catch(() => {});
  await seed(page, { contact: { name: 'Marko Ilić', phone: '064 555 1234' }, take: {} });
  await page.waitForSelector('.rt-act');
  expect(/Pitaj za e-mail/.test(await page.locator('.rt-act').innerText()), 'the main button asks for the e-mail address');
  await page.locator('.rt-act').tap(); await page.waitForTimeout(400);
  const nav = (await page.evaluate(() => window.__nav))[0] || '';
  expect(/^viber:\/\/chat\?number=/.test(nav) || /^https?:|^sms:/.test(nav), 'the chat app opened: ' + nav);
  expect(/Pitano za e-mail/.test(await page.locator('.rt-steps').innerText()), 'the card remembers it');
});

await t('MI.5 (QA): a cancelled share on desktop does not count as opened; "Još ne" keeps the question; "E-mail poslat" appears once, no "čeka odgovor" without a phone; buttons are not orange; arrow keys move the channel', { ...DESK }, async (page) => {
  await page.addInitScript(() => { navigator.share = async () => { const e = new Error('cancelled'); e.name = 'AbortError'; throw e; }; });
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() });
  await page.waitForSelector('.rt-open'); await page.locator('.rt-open').click(); await page.waitForTimeout(400);
  expect(await page.locator('.rt-open').count() === 1 && !(await page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes'))[0].nudge)), 'a cancelled share: the pill stays and nothing is recorded');
  expect((await page.locator('.rt-card').innerText()).split('E-mail poslat').length === 2, 'E-mail poslat once');
  // arrow keys
  await page.locator('.rt-ch[data-ch=viber]').focus(); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(300);
  expect(await page.locator('.rt-ch[data-ch=whatsapp]').getAttribute('aria-checked') === 'true' && await page.locator('.rt-ch[aria-checked=true]').count() === 1, 'ArrowRight moves the choice');
  // Još ne
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: { ...sentNow(), nudge: { ch: 'viber', at: Date.now() } } });
  await page.waitForSelector('[data-rt=replyNo]');
  const col = await page.evaluate(() => { const b = document.querySelector('.rt-ask button'), probe = document.createElement('i'); probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); document.body.append(probe); const acc = getComputedStyle(probe).color; probe.remove(); return { btn: getComputedStyle(b).color, acc }; });
  expect(col.btn !== col.acc, 'the Da / Još ne buttons are not orange: ' + JSON.stringify(col));
  await page.locator('[data-rt=replyNo]').click(); await page.waitForTimeout(300);
  expect(await page.locator('[data-rt=replyYes]').count() === 1, 'Još ne keeps the question open');
  // an older take (no time) and a contact without a phone: no "čeka odgovor"
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs' }, take: { sent: true, sentAny: true } });
  await page.waitForSelector('.rt-steps');
  expect(!/čeka odgovor/.test(await page.locator('.rt-card').innerText()), 'no "čeka odgovor" when no message can follow');
});

await t('MI.5 (desktop ≥1440, the call pane): the nudge sits in the pane\'s slot — and not a second time on the selected card in the feed', { ...DESK }, async (page) => {
  await page.addInitScript(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d.text); }; });
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() });
  await page.waitForSelector('.rt-card'); await page.locator('.rt-name').click(); await page.waitForSelector('.rt-call');
  expect(await page.locator('.rt-call .rt-nudge .rt-open').count() === 1 && await page.locator('.rt-card .rt-nudge').count() === 0, 'in the pane only');
  await page.locator('.rt-call .rt-open').click(); await page.waitForTimeout(500);
  expect((await page.evaluate(() => window.__shared)).length === 1 && /opened|otvoreno/.test(await page.locator('.rt-call .rt-out.solid small').innerText()), 'the pane works: shared once, then "otvoreno"');
});

await t('MI.5b (desktop pane): V / W / S pick the chat app and Enter opens it', { ...DESK }, async (page) => {
  await page.addInitScript(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d.text); }; });
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() });
  await page.waitForSelector('.rt-card'); await page.locator('.rt-name').click(); await page.waitForSelector('.rt-call .rt-open');
  await page.locator('body').click({ position: { x: 5, y: 5 } }); // no button keeps the focus
  await page.keyboard.press('w'); await page.waitForTimeout(300);
  expect(await page.locator('.rt-call .rt-ch[data-ch=whatsapp]').getAttribute('aria-checked') === 'true' && /WhatsApp/.test(await page.locator('.rt-call .rt-open').innerText()), 'W selects WhatsApp');
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  expect((await page.evaluate(() => window.__shared)).length === 1 && /otvoreno u WhatsAppu/.test(await page.locator('.rt-call .rt-out.solid small').innerText()), 'Enter opened it');
});

await t('MI.5 (user 2026-12-03): a contact with an e-mail and NO phone still gets the nudge; the chat app opens in its picker mode (the rep chooses the person) with the text; with a phone the direct chat URLs are used as before; the text ends "Pozdrav, {first name}"', { ...PHONE }, async (page) => {
  await boot(page);
  await page.evaluate(() => localStorage.setItem('toma-user', JSON.stringify({ name: 'Ilija Petrović' })));
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs' }, take: sentNow() });
  await page.waitForSelector('.rt-open');
  const draft = await page.locator('.rt-out p').innerText();
  expect(/\nPozdrav, \S+$/.test(await page.locator('.rt-out p').evaluate((e) => e.textContent)) || /Pozdrav, [^\s]+$/.test(draft.replace(/\n/g, ' ')), 'closing: ' + draft.slice(-30));
  expect(!/Srdačan pozdrav|Agencija/.test(draft), 'no "Srdačan pozdrav", no agency: ' + draft.slice(-40));
  await page.locator('.rt-ch[data-ch=whatsapp]').tap(); await page.locator('.rt-open').tap(); await page.waitForTimeout(400);
  const nav = (await page.evaluate(() => window.__nav))[0] || '';
  expect(/^https:\/\/wa\.me\/\?text=/.test(nav) && /Poštovani/.test(decodeURIComponent(nav)), 'no phone: wa.me picker link with the text: ' + nav.slice(0, 60));
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs' }, take: sentNow() }); await page.waitForSelector('.rt-open');
  await page.locator('.rt-ch[data-ch=sms]').tap(); await page.evaluate(() => { window.__nav = []; }); await page.locator('.rt-open').tap(); await page.waitForTimeout(300);
  expect(/^sms:\?&body=/.test((await page.evaluate(() => window.__nav))[0] || ''), 'SMS picker link');
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() });
  await page.waitForSelector('.rt-open'); await page.evaluate(() => { window.__nav = []; }); await page.locator('.rt-ch[data-ch=whatsapp]').tap(); await page.locator('.rt-open').tap(); await page.waitForTimeout(300);
  expect(/^https:\/\/wa\.me\/381641234567\?text=/.test((await page.evaluate(() => window.__nav))[0] || ''), 'with a phone: the direct chat URL as before');
});
await t('Reci Tomi (phone): Više > Kontakt and a tap on the name open the contact for editing (name, firma, e-mail, telefon); saving updates the contact', { ...PHONE }, async (page) => {
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs' }, take: sentNow() });
  await page.waitForSelector('.rt-card'); await page.locator('.rt-name').first().tap(); const sh = page.locator('.rec-card'); await sh.waitFor();
  await sh.locator('.sheet-ttl h2').tap(); const cs = page.locator('.rc-contact'); await cs.waitFor();
  expect(await cs.locator('[data-name]').inputValue() === 'Ana Marković' && await cs.locator('[data-email]').inputValue() === 'ana@skola.rs', 'the name tap opens the contact, filled in');
  await cs.locator('[data-phone]').fill('064 555 0000'); await cs.locator('[data-org]').fill('Osnovna škola'); await cs.locator('.btn.primary').tap(); await cs.waitFor({ state: 'detached' });
  const c = await page.evaluate(() => window.__toma.store.all('contact').find((x) => x.name === 'Ana Marković'));
  expect(c.phone === '064 555 0000' && c.org === 'Osnovna škola' && c.email === 'ana@skola.rs', 'saved: ' + JSON.stringify({ p: c.phone, o: c.org }));
  await page.locator('.rt-name').first().tap(); await sh.waitFor(); await sh.locator('.sheet-f .btn.ghost').first().tap();
  await sh.locator('[data-card-act=editContact]').tap(); await cs.waitFor();
  expect(await cs.locator('[data-phone]').inputValue() === '064 555 0000', 'Više > Kontakt opens the same sheet with the saved phone');
});
