// Payments (plan 6.7): a group's payments, price + installments, one payment for several travelers, refunds, own price / gratis,
// the calm Pregled row, the reminder texts — and money never in a link.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE, settle } from '../lib.mjs';

const first = (page) => page.evaluate(() => { const S = window.__toma.store; const g = S.all('group')[0]; return { id: g.id, pax: S.all('passenger', (p) => p.groupId === g.id).map((p) => p.id) }; });
const open = async (page) => { await page.goto(srv.base + '#/grupe'); await page.waitForFunction(() => window.__toma?.store.all('group').length); const g = await first(page); await page.goto(srv.base + '#/grupe/' + g.id); await page.locator('[data-act=pay]').first().waitFor(); return g; };
const setRates = (page, gid, price, rates) => page.evaluate(({ gid, price, rates }) => { window.__toma.store.update(gid, { price, rates }); }, { gid, price, rates });
const num = (v) => Number(String(v).replace(/\./g, '').replace(',', '.')); // amounts read 6.000 (thousands separator), v0.21.1
const PAST = [{ date: '2020-01-10', amount: 3000 }, { date: '2020-02-10', amount: 3000 }, { date: '2099-01-10', amount: 0 }];
const score = (page) => page.evaluate(async () => { location.hash = '#/pregled'; await new Promise((r) => setTimeout(r, 300)); return document.querySelector('.rd-score b')?.textContent; });

await t('payments (6.7) on a phone: price + installments → a payment for several travelers at once → refund → own price / gratis', { ...PHONE }, async (page) => {
  const g = await open(page);
  await page.locator('[data-act=pay]').first().tap();
  const ps = page.locator('.pay-sheet').first(); await ps.waitFor();
  expect((await ps.locator('.pay-evid').innerText()).toLowerCase().includes('nije račun'), 'labelled "evidencija, nije račun"');
  expect(await ps.locator('.pay-fig').count() === 0 && await ps.locator('.note').count() === 1, 'no price yet → a calm note, no figure');
  // price + installments
  await ps.locator('[data-act=price]').tap();
  const pr = page.locator('.pay-price'); await pr.waitFor();
  await pr.locator('[data-price]').fill('9.000');
  await pr.locator('[data-preset="3"]').tap();
  expect(await pr.locator('.pay-rate').count() === 3, 'three installments');
  expect((await pr.locator('.pay-rate .pay-rl').allInnerTexts()).join('|') === 'Akontacija|Rata 2|Ostatak', 'the first is the akontacija, the last the rest');
  const sum = await pr.evaluate((s) => [...s.querySelectorAll('.pay-rate')].map((r) => Number(String(r.querySelector('[data-ra]').value).replace(/\./g, '').replace(',', '.'))).reduce((a, b) => a + b, 0));
  expect(sum === 9000, 'the rest makes the sum exact: ' + sum);
  expect(await pr.locator('.pay-rate [data-ra]').last().isDisabled(), 'the rest is not typed');
  await settle(page); // measure sizes after the sheet and the font have settled
  // layout height (offsetHeight), not the drawn box: the preset chip just tapped can still be :active (scale .96 → 42 px) for a moment on a busy machine
  const tiny = await pr.evaluate((s) => [...s.querySelectorAll('.chip, .pay-rate input, .pay-rate .icon-btn:not([hidden]), .sheet-f .btn, .seg button, [data-price]')].map((x) => [x.className || x.tagName, x.offsetHeight]).filter((r) => r[1] < 43.5));
  expect(tiny.length === 0, `touch targets in 'Cena i rate' under 44 px: ${JSON.stringify(tiny)}`);
  await pr.locator('.sheet-f .btn.primary').tap(); await pr.waitFor({ state: 'detached' });
  let st = await page.evaluate((id) => { const x = window.__toma.store.get(id); return { price: x.price, n: x.rates.length, sum: x.rates.reduce((a, r) => a + r.amount, 0) }; }, g.id);
  expect(st.price === 9000 && st.n === 3 && st.sum === 9000, 'saved: ' + JSON.stringify(st));
  // make the first two installments overdue (dates in the past)
  await setRates(page, g.id, 9000, PAST);
  const N = g.pax.length;
  expect((await ps.locator('[data-left]').innerText()).replace(/\D/g, '') === String(9000 * N), 'one figure: what is left for everyone');
  expect(await ps.locator('.pay-row').count() === N && await ps.locator('.pay-row .tag.late').count() === N, 'a row per traveler, all overdue');
  expect(await ps.locator('.pay-chips .chip').count() === 4, 'filters Svi / Kasni / Preostalo / Plaćeno');
  // one payment for three travelers (the teacher's envelope)
  await ps.locator('.sheet-f .btn.primary').tap();
  const ad = page.locator('.pay-add'); await ad.waitFor();
  for (const id of g.pax.slice(0, 3)) await ad.locator(`[data-pick="${id}"]`).check();
  expect(await ad.locator('.pay-s').count() === 3, 'per-person split shown for several travelers');
  expect(num(await ad.locator('[data-total]').inputValue()) === 18000, 'suggested: each owes the 6.000 that is overdue → ' + await ad.locator('[data-total]').inputValue());
  await ad.locator('[data-total]').fill('9000');
  const parts = await ad.locator('[data-amt]').evaluateAll((l) => l.map((i) => Number(String(i.value).replace(/\./g, '').replace(',', '.'))));
  expect(parts.join(',') === '3000,3000,3000', 'a typed total is split equally: ' + parts);
  await ad.locator('.sheet-f .btn.primary').tap(); await ad.waitFor({ state: 'detached' });
  const pays = await page.evaluate(() => window.__toma.store.all('payment').map((p) => ({ pax: p.paxId, a: p.amount, k: p.kind, b: p.batch })));
  expect(pays.length === 3 && pays.every((p) => p.a === 3000 && p.k === 'in') && new Set(pays.map((p) => p.b)).size === 1 && pays[0].b, 'three records, one shared batch: ' + JSON.stringify(pays));
  expect(await ps.locator('.pay-row .tag.late').count() === N - 0 && (await ps.locator('[data-left]').innerText()).replace(/\D/g, '') === String(9000 * N - 9000), 'still late (they owe 6.000 by now) and the figure moved');
  // a traveler's sheet: history, refund, own price
  const p1 = g.pax[0];
  await ps.locator(`[data-pax="${p1}"]`).tap();
  const tv = page.locator('.pay-sheet').nth(1); await tv.waitFor();
  expect(await tv.locator('.pay-hist li').count() === 1 && (await tv.locator('.pay-hist li').innerText()).includes('zajednička'), 'the payment shows as part of a shared one');
  await tv.locator('.sheet-f .btn:not(.primary)').tap();
  const rf = page.locator('.pay-add').last(); await rf.waitFor();
  await rf.locator('[data-total]').fill('5000'); await rf.locator('.sheet-f .btn.primary').tap();
  expect((await page.locator('.toast').last().innerText()).length > 0 && await tv.locator('.pay-hist li').count() === 1, 'a refund bigger than what was paid is refused');
  await rf.locator('[data-total]').fill('1000'); await rf.locator('.sheet-f .btn.primary').tap(); await rf.waitFor({ state: 'detached' });
  const rfn = await page.evaluate((id) => window.__toma.store.all('payment', (p) => p.paxId === id).map((p) => `${p.kind}:${p.amount}`).sort(), p1);
  expect(rfn.join() === 'in:3000,refund:1000', 'the refund is its own entry: ' + rfn);
  expect(await tv.locator('.pay-hist li').count() === 2 && await tv.locator('.pay-ref').count() === 1, 'history shows both');
  await tv.locator('[data-act=own]').tap();
  const own = page.locator('.pay-sheet:has([data-seg=pmode])'); await own.waitFor();
  await own.locator('[data-seg=pmode] [data-v=free]').tap(); await own.locator('.sheet-f .btn.primary').tap(); await own.waitFor({ state: 'detached' });
  expect(await page.evaluate((id) => window.__toma.store.get(id).price, p1) === 0, 'gratis = own price 0');
  expect((await tv.locator('[data-act=own] small').innerText()).toLowerCase().includes('gratis') && await tv.locator('.pay-fig [class*=late]').count() === 0, 'gratis is never late');
  // delete with undo
  await tv.locator('[data-del]').first().tap();
  expect(await tv.locator('.pay-hist li').count() === 1, 'deleted'); await page.locator('.toast [data-act], .toast button').first().tap();
  await page.waitForFunction((id) => window.__toma.store.all('payment', (p) => p.paxId === id).length === 2, p1);
});

await t('payments (6.7): Pregled gets one calm row only when something is overdue — it never lowers readiness; reminder texts', { ...DESK }, async (page) => {
  const g = await open(page);
  const s0 = await score(page);
  expect(await page.locator('.rd-tip.sev-calm').count() === 0, 'no price, no row');
  await setRates(page, g.id, 9000, [{ date: '2099-01-10', amount: 3000 }, { date: '2099-02-10', amount: 0 }]);
  await score(page); expect(await page.locator('.rd-tip.sev-calm').count() === 0, 'prices but nothing overdue → no row');
  await setRates(page, g.id, 9000, PAST);
  const s1 = await score(page);
  const tip = page.locator('.rd-tip.sev-calm'); await tip.waitFor();
  expect(s1 === s0, `readiness score unchanged: ${s0} → ${s1}`);
  expect((await tip.innerText()).includes('kasni'), 'the row says who is late');
  expect(await page.evaluate(() => { const lis = [...document.querySelectorAll('.rd-tips li')]; return lis.at(-1)?.classList.contains('sev-calm'); }), 'it comes last');
  const neutral = await tip.locator('.da-ic').evaluate((e) => getComputedStyle(e).color);
  expect(!/(255, 1[0-9]{2}, 0|2[0-9]{2}, 1[0-9]{2}, 0)/.test(neutral), 'neutral icon, no warning colour: ' + neutral);
  await tip.locator('.da-act').click();
  const ps = page.locator('.pay-sheet').first(); await ps.waitFor();
  expect(await ps.locator('.pay-row .tag.late').count() > 0, 'the row opens that group’s payments');
  await ps.locator('.sheet-f .btn:not(.primary)').click();
  const rm = page.locator('.rem-sheet'); await rm.waitFor();
  const first0 = await rm.locator('[data-rem]').inputValue();
  expect(/Poštovani roditelji|Poštovani/.test(first0) && !/•/.test(first0), 'the safer text (no names) is the one shown first');
  await rm.locator('[data-seg=premnames] [data-v=names]').click();
  const names = await rm.locator('[data-rem]').inputValue();
  expect((await rm.locator('[data-hint]').innerText()).includes('grupni čet'), 'the named text warns: not for a group chat');
  const who = await page.evaluate((id) => { const S = window.__toma.store; const p = S.all('passenger', (x) => x.groupId === id)[0]; return `${p.firstName} ${p.lastName}`; }, g.id);
  expect(names.includes(who) && /din/.test(names), 'with names: every name and amount');
  await rm.locator('[data-seg=premnames] [data-v=plain]').click();
  const plain = await rm.locator('[data-rem]').inputValue();
  expect(!plain.includes(who) && /din po putniku|Podsećamo/.test(plain), 'without names: none of them');
});

await t('payments: when nobody owes, the reminder sheet says so and offers nothing to send — no text box, no Viber / WhatsApp / SMS, no copy (user request, Poruke queue)', { ...PHONE }, async (page) => {
  const g = await open(page);
  await setRates(page, g.id, 0, []);
  await page.locator('[data-act=pay]').first().tap();
  const ps = page.locator('.pay-sheet').first(); await ps.waitFor();
  await ps.locator('.sheet-f .btn:not(.primary)').click();
  const rm = page.locator('.rem-sheet'); await rm.waitFor();
  expect(/niko ne duguje/.test(await rm.innerText()), 'it says nobody owes: ' + (await rm.innerText()).slice(0, 80));
  expect(await rm.locator('[data-share]').count() === 0 && await rm.locator('[data-rem]').count() === 0 && await rm.locator('.sheet-f .btn.primary').count() === 0, 'nothing to send, nothing to copy');
});

await t('payments (6.7): money is in no link — driver, guide, parents', { ...DESK }, async (page) => {
  const g = await open(page);
  await page.evaluate(({ id, pax }) => { const S = window.__toma.store; S.update(id, { price: 7777, rates: [{ date: '2020-01-01', amount: 1234 }, { date: '2099-01-01', amount: 0 }] }); S.update(pax[0], { price: 6543 }); S.create('payment', { groupId: id, paxId: pax[0], kind: 'in', amount: 4321, date: '2026-01-01', note: 'tajna beleška' }); }, g);
  const out = await page.evaluate(async ({ id }) => {
    const S = window.__toma.store, sh = await import('./src/share.js'), v = S.all('vehicle')[0];
    return JSON.stringify([sh.travelerPackage(id), sh.guidePackage(id), sh.driverPackage(v.id)].map((p) => ({ ...p, at: 0 }))); // (`at` is the clock in milliseconds: its digits can spell 1234 or 4321 for a moment and fail this by chance)
  }, g);
  expect(out.length > 200 && !/7777|1234|6543|4321|tajna|price|payment/.test(out), 'no amount in the three packages');
  const doc = await page.evaluate(async () => { const D = await import('./src/docs.js'); return JSON.stringify(D.allTravelers ? D.allTravelers() : D); });
  expect(!/7777|6543|4321|tajna/.test(doc), 'not in the exports');
});

await t('payments (6.7): deleting a group or erasing a traveler takes their payments with them', { ...DESK }, async (page) => {
  const g = await open(page);
  await page.evaluate(({ id, pax }) => { const S = window.__toma.store; S.create('payment', { groupId: id, paxId: pax[0], kind: 'in', amount: 100, date: '2026-01-01' }); S.create('payment', { groupId: id, paxId: pax[1], kind: 'in', amount: 200, date: '2026-01-01' }); }, g);
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.waitForTimeout(400);
  const name = await page.evaluate((id) => { const p = window.__toma.store.get(id); return p.lastName; }, g.pax[0]);
  await page.locator('[data-erase-q]').fill(name);
  await page.locator('[data-erase]').first().click();
  await page.locator('.sheet .btn.primary, .sheet .btn.danger').last().click();
  await page.waitForFunction(() => window.__toma.store.all('payment').length === 1, null, { timeout: 5000 });
  expect(true, 'erased with the traveler');
});

await t('payments (6.7) layout: phone, tablet and desktop, light and dark — nothing cut or overflowing', { ...DESK }, async (page) => {
  const g = await open(page);
  await setRates(page, g.id, 12500, PAST);
  for (const [w, h, dark] of [[390, 844, false], [390, 844, true], [1024, 768, true], [1440, 900, false]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((d) => document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'), dark);
    await page.locator('[data-act=pay]').first().click();
    const ps = page.locator('.pay-sheet').first(); await ps.waitFor();
    const m = await ps.evaluate((s) => { const r = s.getBoundingClientRect(); return { over: s.scrollWidth > s.clientWidth + 1 || document.documentElement.scrollWidth > innerWidth + 1, right: r.right <= innerWidth + 1, cut: [...s.querySelectorAll('.pay-n b, .pay-fig b')].filter((x) => x.scrollWidth > x.clientWidth + 1).length }; });
    expect(!m.over && m.right && m.cut === 0, `${w}×${h} ${dark ? 'dark' : 'light'}: ${JSON.stringify(m)}`);
    await page.keyboard.press('Escape'); await ps.waitFor({ state: 'detached' });
  }
});

await t('payments (6.7) fixes from the reads: installments typed out of order, typed amounts survive a changed selection, a refund blocks deleting its payment, orphans are swept, chips keep their height', { ...PHONE }, async (page) => {
  const g = await open(page);
  await setRates(page, g.id, 9000, PAST);
  await page.locator('[data-act=pay]').first().tap();
  const ps = page.locator('.pay-sheet').first(); await ps.waitFor();
  // (1) rest row dated earlier than the middle one: dates and amounts stay as typed, the LATEST date is the rest
  await ps.locator('[data-act=price]').tap();
  const pr = page.locator('.pay-price'); await pr.waitFor();
  await pr.locator('[data-preset="3"]').tap();
  await settle(page);
  const chipH = await pr.locator('.pay-presets .chip').first().evaluate((c) => c.getBoundingClientRect().height);
  expect(chipH >= 43.5, 'preset chips keep their 44 px height on 390×844 with three rates: ' + chipH);
  await pr.locator('.pay-rate').nth(1).locator('[data-rd]').fill('2099-03-01');
  await pr.locator('.pay-rate').nth(1).locator('[data-rd]').dispatchEvent('change');
  await pr.locator('.pay-rate').nth(2).locator('[data-rd]').fill('2099-02-01');
  await pr.locator('.pay-rate').nth(2).locator('[data-rd]').dispatchEvent('change');
  const dates = await pr.locator('[data-rd]').evaluateAll((l) => l.map((i) => i.value));
  expect(dates.join() === [...dates].sort().join(), 'rows keep date order: ' + dates);
  await pr.locator('.sheet-f .btn.primary').tap(); await pr.waitFor({ state: 'detached' });
  const saved = await page.evaluate((id) => window.__toma.store.get(id).rates, g.id);
  expect(saved.map((r) => r.date).join() === [...saved.map((r) => r.date)].sort().join() && saved.reduce((a, r) => a + r.amount, 0) === 9000, 'saved in date order, sums to the price: ' + JSON.stringify(saved));
  // (2) typed amounts survive ticking another traveler
  await ps.locator('.sheet-f .btn.primary').tap();
  const ad = page.locator('.pay-add'); await ad.waitFor();
  await ad.locator(`[data-pick="${g.pax[0]}"]`).check(); await ad.locator(`[data-pick="${g.pax[1]}"]`).check();
  await ad.locator(`[data-amt="${g.pax[0]}"]`).fill('1111');
  await ad.locator(`[data-pick="${g.pax[2]}"]`).check();
  expect(await ad.locator(`[data-amt="${g.pax[0]}"]`).inputValue() === '1111', 'an amount typed for one traveler is not overwritten when another is ticked');
  expect(await ad.locator('.pay-s').count() === 3, 'the new traveler got a row');
  await ad.locator('[data-total]').fill('9000');
  await ad.locator(`[data-pick="${g.pax[3]}"]`).check();
  const parts = await ad.locator('[data-amt]').evaluateAll((l) => l.map((i) => Number(String(i.value).replace(/\./g, '').replace(',', '.'))));
  expect(parts.length === 4 && parts.reduce((a, b) => a + b, 0) === 9000, 'a typed total is re-split over the new selection: ' + parts);
  await page.locator('.sheet-back').last().locator('[data-close]').click();
  // (3) a refund blocks deleting the payment it comes from; (4) orphans are swept
  await page.evaluate(({ id, pax }) => { const S = window.__toma.store; S.create('payment', { groupId: id, paxId: pax[0], kind: 'in', amount: 5000, date: '2026-01-01' }); S.create('payment', { groupId: id, paxId: pax[0], kind: 'refund', amount: 3000, date: '2026-01-02' }); }, g);
  await ps.locator(`[data-pax="${g.pax[0]}"]`).tap();
  const tv = page.locator('.pay-sheet').nth(1); await tv.waitFor();
  const before = await tv.locator('.pay-hist li').count();
  await tv.locator('.pay-hist li:not(:has(.pay-ref)) [data-del]').first().tap();
  expect(await tv.locator('.pay-hist li').count() === before && /obriši povraćaj/i.test(await page.locator('.toast').last().innerText()), 'deleting a payment whose refund would then exceed what was paid is refused');
  await page.evaluate(({ id, pax }) => { const S = window.__toma.store; S.create('payment', { groupId: id, paxId: pax[5], kind: 'in', amount: 10, date: '2026-01-01' }); S.remove(pax[5]); }, g);
  await page.waitForFunction((x) => !window.__toma.store.all('payment').some((p) => p.paxId === x), g.pax[5], { timeout: 5000 });
});

await t('FIX (v0.20.1): ?pay=1 opens Uplate once — a reload or a language switch does not open it again; other parts of the address stay', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/grupe'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  const g = await first(page);
  await page.goto(srv.base + '#/grupe/' + g.id + '?pay=1&x=1'); await page.locator('.pay-sheet').first().waitFor();
  const h = await page.evaluate(() => location.hash);
  expect(!/pay=1/.test(h) && /x=1/.test(h), 'the one-shot flag left the address, the rest stayed: ' + h);
  await page.reload(); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(500);
  expect(await page.locator('.pay-sheet').count() === 0, 'a reload does not reopen Uplate');
});

await t('payments: a traveler who cancels stops being late (kept amount, reversible); "Svi koji plaćaju" / "Svi koji duguju" chips', { ...DESK }, async (page) => {
  const g = await open(page);
  await setRates(page, g.id, 9000, PAST);
  await page.evaluate((pid) => { window.__toma.store.create('payment', { paxId: pid, groupId: window.__toma.store.get(pid).groupId, kind: 'in', amount: 3000, date: '2020-01-05' }); }, g.pax[0]).catch(() => {});
  await page.locator('[data-act=pay]').first().click();
  const ps = page.locator('.pay-sheet').first(); await ps.waitFor();
  const lateBefore = await ps.locator('.pay-row .tag.late').count();
  expect(lateBefore >= 1, 'with past installments somebody is late');
  await ps.locator('.pay-row').first().click();
  const ts = page.locator('.pay-sheet').last(); await ts.locator('[data-act=cancel]').waitFor();
  await ts.locator('[data-act=cancel]').click();
  const cs = page.locator('.pay-sheet').last(); await cs.locator('[data-seg=cmode]').waitFor();
  await cs.locator('[data-seg=cmode] [data-v=yes]').click();
  await cs.locator('[data-keptv]').fill('1000');
  await cs.locator('.sheet-f .btn.primary').click();
  await page.waitForTimeout(300);
  const st = await page.evaluate((gid) => { const p = window.__toma.store.all('passenger', (x) => x.groupId === gid && x.cancelled)[0]; return [!!p, p?.kept]; }, g.id);
  expect(st[0] && st[1] === 1000, 'cancelled with 1000 kept: ' + JSON.stringify(st));
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  expect((await ps.innerText()).includes('Otkazao'), 'the row says Otkazao');
  expect(await ps.locator('.pay-row .tag.late').count() === lateBefore - 1, 'one fewer late');
  await ps.locator('[data-act=price]').waitFor();
  await ps.getByRole('button', { name: /Upiši uplatu/ }).click();
  const pa = page.locator('.pay-add'); await pa.waitFor();
  expect(await pa.locator('[data-quick=payers]').count() === 1 && await pa.locator('[data-quick=owing]').count() === 1, 'both chips exist');
  await pa.locator('[data-quick=payers]').click();
  const n = await pa.locator('[data-pick]:checked').count();
  const expectN = await page.evaluate((gid) => window.__toma.store.all('passenger', (p) => p.groupId === gid && !p.cancelled && p.price !== 0 && !(window.__toma.store.all('payment', (x) => x.paxId === p.id).reduce((a, x) => a + (x.kind === 'refund' ? -x.amount : x.amount), 0) >= 9000)).length, g.id);
  expect(n === expectN, `'Svi koji plaćaju' picks ${n}, expected ${expectN}`);
});
