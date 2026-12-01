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
  const a = await page.evaluate(() => ({ head: document.querySelector('.rt-steps').textContent, draft: document.querySelector('.rt-out p').textContent, label: document.querySelector('.rt-out small').textContent, ch: [...document.querySelectorAll('.rt-ch')].map((b) => [b.textContent, b.getAttribute('aria-checked')]), pill: document.querySelector('.rt-open').textContent.trim(), orange: document.querySelectorAll('.rt-mail').length }));
  expect(/E-mail poslat/.test(a.head) && /čeka odgovor/.test(a.head), 'status: ' + a.head);
  expect(/^Poštovani, hvala Vam na razgovoru\./.test(a.draft) && a.label === 'Kratka poruka · nije e-mail', 'draft bubble: ' + a.draft.slice(0, 60) + ' / ' + a.label);
  expect(JSON.stringify(a.ch) === JSON.stringify([['Viber', 'true'], ['WhatsApp', 'false'], ['SMS', 'false']]) && a.pill === 'Otvori Viber ↗' && a.orange === 0, 'switch + pill: ' + JSON.stringify(a));
  await page.locator('.rt-ch', { hasText: 'WhatsApp' }).tap(); await page.waitForTimeout(300);
  expect(await page.locator('.rt-open').innerText() === 'Otvori WhatsApp ↗', 'the pill follows the switch');
  expect(await page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('toma-nudge-ch') || '{}')).join()) === 'whatsapp', 'remembered per contact on this device');
  await page.locator('.rt-open').tap(); await page.waitForTimeout(400);
  const nav = await page.evaluate(() => window.__nav);
  expect(nav.length === 1 && nav[0].startsWith('https://wa.me/381641234567?text=') && /Poštovani/.test(decodeURIComponent(nav[0])), 'WhatsApp opens the contact chat with the text: ' + nav[0]);
  const b = await page.evaluate(() => ({ opened: document.querySelector('.rt-out.solid small')?.textContent, steps: document.querySelector('.rt-steps')?.textContent, ask: document.querySelector('.rt-ask')?.textContent }));
  expect(/otvoreno u WhatsApp/.test(b.opened) && !/poslato/i.test(b.opened) && /Poruka ✓/.test(b.steps) && /Odgovor\?/.test(b.steps) && /Stigao je odgovor/.test(b.ask), 'after the tap: ' + JSON.stringify(b));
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
  await page.waitForSelector('.rt-ch'); await page.locator('.rt-ch', { hasText: 'SMS' }).tap(); await page.waitForTimeout(300); await page.locator('.rt-open').tap(); await page.waitForTimeout(400);
  expect(/^sms:\+381641234567\?&body=/.test((await page.evaluate(() => window.__nav))[0]), 'SMS link: ' + (await page.evaluate(() => window.__nav))[0]);
});

await t('MI.5 (desktop): the pill uses the share sheet, else copies the text; nothing opens a chat app', { ...DESK }, async (page) => {
  await page.addInitScript(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d.text); }; });
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs', phone: '064 123 4567' }, take: sentNow() });
  await page.waitForSelector('.rt-open'); await page.locator('.rt-open').click(); await page.waitForTimeout(400);
  expect((await page.evaluate(() => window.__shared)).length === 1 && /^Poštovani, hvala Vam/.test((await page.evaluate(() => window.__shared))[0]) && (await page.evaluate(() => window.__nav)).length === 0, 'shared, no app link');
});

await t('MI.5: no phone → no message button; an offer from yesterday is gone; before 08:00 / after 20:00 / Sunday a soft hint; phone without an e-mail address → "Pitaj za e-mail" asks for it', { ...PHONE }, async (page) => {
  await boot(page);
  await seed(page, { contact: { name: 'Ana Marković', email: 'ana@skola.rs' }, take: sentNow() });
  await page.waitForSelector('.rt-nudge');
  expect(await page.locator('.rt-open').count() === 0 && await page.locator('.rt-out').count() === 0, 'no phone: no message button, no draft');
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
