// OP1.2 — after Završi everything happens on the card: saved line, calm error bubble, Danas chip not over the feed, keyboard fold (Option 1, user 2026-12-01).
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page, h = '#/reci-tomi') => {
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-consent', JSON.stringify({ v: 4, at: 1 })); localStorage.setItem('toma-gemini-key', '"AIza-test-key-inline"'); });
  await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(350);
};
const put = (page, list) => page.evaluate((l) => { localStorage.setItem('toma-takes', JSON.stringify(l)); dispatchEvent(new Event('toma-takes')); }, list);
const ready = (id, extra = {}) => ({ id, state: 'ready', text: '', summary: '• Autobus', spoken: { name: 'Ivana Kovač', org: 'Gimnazija' }, letter: { subject: 'S', body: 'B', nCheck: 0 }, card: { brief: 'Autobus potvrđen', obstacles: [], budget: '', dates: [] }, doneAt: Date.now() - 60000, at: Date.now() - 60000, tripId: null, ...extra });

await t('OP1.2: the processing bubble says "✓ Sačuvano — možeš da zaključaš telefon"; a failed take is a calm bubble — the reason + "Snimak je sačuvan." + Pokušaj ponovo + a quiet Detalji (the reason stays folded)', { ...PHONE }, async (page) => {
  await boot(page);
  const now = Date.now();
  await put(page, [{ id: 'tk_p', state: 'processing', text: 'Pričao sam sa direktorkom škole o ponudi za maj.', lease: now + 5 * 60 * 1000 - 5000, at: now - 5000, tripId: null }]);
  await page.waitForSelector('[data-take-row=tk_p]');
  expect(/Sačuvano — možeš da zaključaš telefon/.test(await page.locator('[data-take-row=tk_p]').innerText()), 'the saved line: ' + await page.locator('[data-take-row=tk_p]').innerText());
  await put(page, [{ id: 'tk_f', state: 'failed', err: 'server', retries: 4, text: 'Pričao sam sa direktorkom škole o ponudi za maj.', at: now, tripId: null }]);
  await page.waitForSelector('[data-take-row=tk_f]');
  const r = await page.evaluate(() => { const row = document.querySelector('[data-take-row=tk_f]'); return { text: row.innerText, det: !!row.querySelector('details.rc-det:not([open])'), retry: !!row.querySelector('[data-take-act=process]') }; });
  expect(/Snimak je sačuvan\./.test(r.text) && /Pokušaj ponovo/.test(r.text) && /Detalji/.test(r.text) && r.det && r.retry && /Toma je i dalje zauzet — pokušaj ponovo malo kasnije\./.test(r.text) && !/Ništa nije izgubljeno/.test(r.text), 'calm error bubble that says why (the reason is the headline now): ' + JSON.stringify(r));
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

await t('OP1.2 (QA): "Otvori bez adrese" keeps the contact the rep chose; a redraw held back while typing happens as soon as the field loses focus; a sent card shows no question; Escape closes the box; the Danas chip sits after the newest call', { ...DESK, viewport: { width: 1280, height: 800 } }, async (page) => {
  await boot(page);
  const cid = await page.evaluate(() => window.__toma.store.create('contact', { name: 'Ivana Kovač', org: 'Gimnazija' }).id);
  await put(page, [ready('tk_a', { contactId: cid })]);
  await page.waitForSelector('[data-take-act=open]'); await page.evaluate(() => { window.__lastMailto = null; });
  await page.locator('[data-take-act=open]').click(); await page.waitForSelector('[data-askbox]');
  await page.locator('[data-rt=askNoAddr]').click(); await page.waitForTimeout(400);
  const take = await page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes'))[0]);
  expect(take.contactId === cid && !take.noContact && (await page.evaluate(() => window.__lastMailto) || '').startsWith('mailto:?subject='), 'the mail opened without an address and the chosen contact stays: ' + JSON.stringify([take.contactId === cid, take.noContact]));
  // typing while another take finishes
  await put(page, [ready('tk_a', { contactId: cid }), { id: 'tk_p', state: 'processing', text: 'Pričao sam sa direktorkom škole o ponudi za maj.', lease: Date.now() + 290000, at: Date.now(), tripId: null }]);
  await page.locator('[data-take-row=tk_a] [data-take-act=open]').click(); await page.waitForSelector('[data-ask-email]'); await page.locator('[data-ask-email]').focus();
  await put(page, [ready('tk_a', { contactId: cid }), ready('tk_p', { spoken: { name: 'Marko Ilić' }, doneAt: Date.now(), at: Date.now() })]);
  await page.waitForTimeout(200);
  expect(await page.locator('.rt-card').count() === 1, 'held back while typing');
  await page.evaluate(() => document.activeElement.blur()); await page.waitForTimeout(400);
  expect(await page.locator('.rt-card').count() === 2, 'redrawn when the field lost focus');
  // Escape closes the box
  await page.locator('[data-take-row=tk_a] [data-take-act=open]').click(); await page.waitForSelector('[data-askbox]'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  expect(await page.locator('[data-askbox]').count() === 0, 'Escape closes the box');
  // an e-mail marked sent: no question
  await page.locator('[data-take-row=tk_a] [data-take-act=open]').click(); await page.waitForSelector('[data-askbox]');
  await put(page, [ready('tk_a', { contactId: cid, sent: true, sentAt: Date.now() }), ready('tk_p', { spoken: { name: 'Marko Ilić' } })]); await page.waitForTimeout(300);
  expect(await page.locator('[data-askbox]').count() === 0, 'a sent card shows no question');
  const chipAfter = await page.evaluate(() => { const c = document.querySelector('.rt-chip').getBoundingClientRect(), cards = [...document.querySelectorAll('.rt-card')].map((x) => x.getBoundingClientRect().bottom); return c.top >= Math.max(...cards) - 1; });
  expect(chipAfter, 'the Danas chip is after the newest call, not pinned over the feed');
});

await t('OP1.3 (phone): the notes sheet asks the address ON the feed card too — no contact sheet; and the chat nudge works inside the sheet', { ...PHONE }, async (page) => {
  await page.addInitScript(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d.text); }; window.__tomaNavSpy = (u) => { (window.__nav ||= []).push(u); }; });
  await boot(page);
  const cid = await page.evaluate(() => window.__toma.store.create('contact', { name: 'Ivana Kovač', org: 'Gimnazija' }).id);
  await put(page, [ready('tk_s1', { contactId: cid })]);
  await page.waitForSelector('.rt-card'); await page.locator('.rt-name').tap(); const c = page.locator('.rec-card'); await c.waitFor();
  await c.locator('.sheet-f .btn.primary').tap(); await page.waitForTimeout(500);
  expect(await page.locator('.rc-contact, .rc-pick').count() === 0 && await page.locator('.rt-card [data-askbox]').count() === 1 && await page.locator('.rec-card').count() === 0, 'the sheet closed and the card asks for the address; no old sheet');
  // nudge in the sheet (sent take, a phone)
  const c2 = await page.evaluate(() => window.__toma.store.create('contact', { name: 'Ana Marković', email: 'a@b.rs', phone: '064 123 4567' }).id);
  await put(page, [ready('tk_s2', { contactId: c2, sent: true, sentAny: true, sentAt: Date.now() - 60000 })]);
  await page.waitForSelector('.rt-card'); await page.locator('.rt-name').tap(); const s2 = page.locator('.rec-card'); await s2.waitFor();
  expect(await s2.locator('.rt-open').count() === 1, 'the nudge is in the notes sheet');
  await s2.locator('.rt-open').tap(); await page.waitForTimeout(500);
  expect(/otvoreno u/.test(await s2.locator('.rt-out.solid small').innerText()), 'after the tap the sheet says "otvoreno u …"');
});

await t('OP1.3 (desktop pane): the pane\'s E-mail button asks on the feed card too — no contact sheet', { ...DESK }, async (page) => {
  await boot(page);
  const cid = await page.evaluate(() => window.__toma.store.create('contact', { name: 'Ivana Kovač', org: 'Gimnazija' }).id);
  await put(page, [ready('tk_pn', { contactId: cid })]);
  await page.waitForSelector('.rt-card'); await page.locator('.rt-name').click(); await page.waitForSelector('.rt-call');
  await page.locator('.rt-call footer .btn.primary').click(); await page.waitForTimeout(500);
  expect(await page.locator('.rc-contact, .rc-pick').count() === 0 && await page.locator('.rt-card [data-askbox]').count() === 1, 'the question is on the card');
});

await t('MI.5b: "Tvoj dan" and Danas list "Nema odgovora na e-mail: {name}" for an e-mail sent 3+ days ago without a reply; not for a newer one, nor after "Da"', { ...DESK }, async (page) => {
  await boot(page);
  const d = (n) => Date.now() - n * 864e5;
  await put(page, [ready('tk_r1', { sent: true, sentAny: true, sentAt: d(4), spoken: { name: 'Ana Marković' } }), ready('tk_r2', { sent: true, sentAny: true, sentAt: d(1), spoken: { name: 'Milan Petrović' } }), ready('tk_r3', { sent: true, sentAny: true, sentAt: d(5), replied: true, spoken: { name: 'Jovan Ilić' } })]);
  await page.waitForSelector('[data-rt-day]');
  const txt = await page.locator('[data-rt-day]').innerText();
  expect(/Nema odgovora na e-mail: Ana Marković/.test(txt) && !/Milan Petrović/.test(txt) && !/Jovan Ilić/.test(txt), 'Tvoj dan: ' + txt.replace(/\n/g, ' | '));
});

await t('MI.5b (QA): the Danas chip counts the e-mails without a reply; the questions are not asked on a HIDDEN screen\'s card (group notes) — the old sheet serves there', { ...PHONE }, async (page) => {
  await boot(page);
  const d = (n) => Date.now() - n * 864e5;
  await put(page, [ready('tk_q1', { sent: true, sentAny: true, sentAt: d(4), spoken: { name: 'Ana Marković' } })]);
  await page.waitForSelector('.rt-chip');
  expect(/1 e-mail bez odgovora/.test(await page.locator('.rt-chip').innerText()), 'the chip counts it: ' + await page.locator('.rt-chip').innerText());
  // a ready take with several matching contacts; leave Reci Tomi, then ask from the group notes block
  await page.evaluate(() => { const S = window.__toma.store; S.create('contact', { name: 'Ana Ilić' }); S.create('contact', { name: 'Ana Marković' }); });
  await put(page, [ready('tk_q2', { spoken: { name: 'Ana' } })]);
  await page.waitForSelector('.rt-card');
  await page.evaluate(() => { location.hash = '#/grupe'; }); await page.waitForTimeout(500);
  await page.evaluate(async () => { const m = await import('./src/views/recui.js'); m.takeAct('who', 'tk_q2'); });
  await page.waitForTimeout(600);
  expect(await page.locator('.rc-pick:visible, .sheet-back:not(.out)').count() >= 1, 'a visible question appeared (the old pick sheet), not a hidden card');
});
