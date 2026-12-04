// The designer's review of the built screens of v0.16–v0.18 (payments, Koga obavestiti, import / Prikupi podatke): each measured fix.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE, hash, settle } from '../lib.mjs';

const HEAD = ['Ime deteta', 'Prezime deteta', 'Pol deteta (M / Ž)', 'Datum rođenja deteta (dd.mm.gggg)', 'Ime i prezime roditelja ili staratelja', 'Telefon roditelja ili staratelja', 'Mesto polaska', 'Zdravlje i ishrana (alergije, lekovi): Nema / Ima – opišite', 'Grupa'];
const csvOf = (rows) => Buffer.from('﻿' + [HEAD, ...rows].map((r) => r.join(';')).join('\r\n'));
const boot = async (page, h = '#/podaci') => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('passenger').length); await page.waitForTimeout(250); };
const PAST = [{ date: '2020-01-10', amount: 3000 }, { date: '2020-02-10', amount: 3000 }, { date: '2099-01-10', amount: 0 }];

await t('designer: import review — the duplicate choices span the whole card and are 44 px (phone)', { ...PHONE }, async (page) => {
  await boot(page);
  const p = await page.evaluate(() => { const x = window.__toma.store.all('passenger')[0]; return { f: x.firstName, l: x.lastName, a: x.age, bd: x.birthDate ? x.birthDate.split('-').reverse().join('.') : '01.02.' + (2026 - x.age) }; });
  await page.locator('[data-file=passengers]').first().setInputFiles({ name: 'odgovori.csv', mimeType: 'text/csv', buffer: csvOf([[p.f, p.l, 'M', p.bd, 'Roditelj Test', '+381 64 000 1111', 'Slavija', 'Nema', 'Kajakaši']]) });
  await hash(page, /pregled\/passengers/);
  const dup = page.locator('.rv-dup').first(); await dup.waitFor();
  await settle(page);
  const m = await page.evaluate(() => { const d = document.querySelector('.rv-dup'), c = d.closest('.rv-card').getBoundingClientRect(), r = d.getBoundingClientRect(), ch = [...d.querySelectorAll('.chip')]; return { left: r.left - c.left, right: c.right - r.right, h: Math.min(...ch.map((x) => x.getBoundingClientRect().height)), cut: [...ch].some((x) => x.getBoundingClientRect().right > c.right + 1) }; });
  expect(m.left < 20 && m.right < 20, `the choices span the card, not its right half: ${JSON.stringify(m)}`);
  expect(m.h >= 43.5, `chips are 44 px: ${m.h}`);
});

await t('designer: Cena i rate at text size 1.3 — the date has its own full row and is not clipped (phone)', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe');
  const gid = await page.evaluate(() => window.__toma.store.all('group')[0].id);
  await page.evaluate(() => document.documentElement.style.setProperty('--ts', '1.3'));
  await page.goto(srv.base + '#/grupe/' + gid); await page.locator('[data-act=pay]').first().waitFor();
  await page.evaluate(() => document.documentElement.style.setProperty('--ts', '1.3'));
  await page.locator('[data-act=pay]').first().tap(); await page.locator('[data-act=price]').tap();
  const pr = page.locator('.pay-price'); await pr.waitFor();
  await pr.locator('[data-price]').fill('9000'); await pr.locator('[data-preset="3"]').tap();
  const w = await pr.evaluate((s) => { const d = s.querySelector('.pay-rate input[type=date]'), r = d.getBoundingClientRect(), p = d.closest('.pay-rate').getBoundingClientRect(); return { w: r.width, full: p.width }; });
  expect(w.w >= w.full - 4, `the date takes the whole row: ${JSON.stringify(w)}`);
});

await t('designer: money owed is not amber — an overdue tag is neutral ink; amount fields read with a thousands separator; the Pregled pay row stays short', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe');
  const g = await page.evaluate(() => { const S = window.__toma.store, x = S.all('group')[0]; S.update(x.id, { price: 960000, rates: [{ date: '2020-01-10', amount: 100000 }, { date: '2099-01-10', amount: 0 }] }); S.update(x.id, { name: 'Škola „Vuk Karadžić“ — osmi razred, ekskurzija' }); return { id: x.id }; });
  await page.goto(srv.base + '#/grupe/' + g.id); await page.locator('[data-act=pay]').first().waitFor();
  await page.locator('[data-act=pay]').first().tap();
  const ps = page.locator('.pay-sheet').first(); await ps.waitFor();
  const tag = ps.locator('.pay-row .tag.late').first(); await tag.waitFor();
  const col = await tag.evaluate((e) => { const cs = getComputedStyle(e), body = getComputedStyle(document.body); return { c: cs.color, bg: cs.backgroundColor, text: body.color, warn: getComputedStyle(document.documentElement).getPropertyValue('--warn').trim(), w: cs.fontWeight }; });
  expect(col.c === col.text && Number(col.w) >= 600, `neutral ink, bold: ${JSON.stringify(col)}`);
  await ps.getByRole('button', { name: /Upiši uplatu/ }).tap();
  const pa = page.locator('.pay-add'); await pa.waitFor();
  await pa.locator('[data-quick=late]').tap();
  const v = await pa.locator('[data-total]').inputValue();
  expect(/\./.test(v) || Number(v.replace(/\D/g, '')) < 1000, `the total reads with a thousands separator: "${v}"`);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.goto(srv.base + '#/pregled'); await page.waitForTimeout(400);
  const tip = (await page.locator('.rd-tip', { hasText: 'kasni' }).first().innerText()).replace(/\s+/g, ' ');
  expect(tip.length <= 75, `the Pregled pay row is short: ${tip.length} "${tip}"`);
});

await t('designer: Koga obavestiti — "Obavešten telefonom" is a real button; Pregled shows one row for one fact', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe');
  await page.evaluate(() => { const S = window.__toma.store, g = S.all('group')[0]; S.update(g.id, { parentsLinkSig: 'old-signature', parentsLinkAt: Date.now() - 36e5 }); });
  await page.goto(srv.base + '#/pregled'); await page.waitForTimeout(500);
  const rows = await page.evaluate(() => [...document.querySelectorAll('.rd-tips li, .dash-att li')].map((l) => ({ t: l.innerText.replace(/\s+/g, ' '), go: l.outerHTML })));
  expect(rows.some((r) => /parents=1/.test(r.go)), 'the stale parents link keeps its readiness row (it counts against the score)');
  expect(!rows.some((r) => /tell=1/.test(r.go)), 'and the calm "Koga obavestiti" row does not repeat the same fact: ' + JSON.stringify(rows.map((r) => r.go.slice(0, 80))));
  const score = await page.locator('.rd-score b').innerText();
  expect(parseInt(score, 10) < 100, 'the score still reflects the out-of-date link: ' + score);
  await page.evaluate(() => { const S = window.__toma.store, v = S.all('vehicle')[0]; S.update(v.id, { sentSig: 'old', sentAt: Date.now() - 36e5 }); });
  await page.goto(srv.base + '#/rute'); await page.waitForTimeout(200); await page.goto(srv.base + '#/pregled'); await page.waitForTimeout(600);
  expect(await page.evaluate(() => [...document.querySelectorAll('.rd-tips li, .dash-att li')].some((l) => /tell=1/.test(l.outerHTML))), 'a stale DRIVER sheet does get the calm row');
  await page.goto(srv.base + '#/pregled?tell=1');
  const ts = page.locator('.tell-sheet'); await ts.waitFor();
  const m = await ts.evaluate((s) => { const b = s.querySelector('.tell-mark'); const r = b.getBoundingClientRect(), row = b.closest('.tell-row').getBoundingClientRect(); return { cls: b.className, h: r.height, row: row.height, w: r.width, col: b.parentElement.getBoundingClientRect().width }; });
  const al = await ts.evaluate((sh) => { const b = sh.querySelector('.tell-mark').getBoundingClientRect(), n = sh.querySelector('.tell-n b').getBoundingClientRect(); return Math.round(n.left - b.left); });
  expect(al >= 12, `the button's label lines up with the name (not indented by its padding): offset ${al}`);
  expect(/\bbtn\b/.test(m.cls) && m.h >= 43.5 && m.w < m.col - 20, `a 44 px button, not grey text: ${JSON.stringify(m)}`);
  expect(m.row <= 125, `the row is no taller than before (117 px): ${m.row}`);
});

await t('designer: Podaci / Prikupi podatke — no stray line over the first row; warnings read as warnings; the dimmed step keeps its heading; small buttons are 44 px (phone, dark)', { ...PHONE, colorScheme: 'dark' }, async (page) => {
  await boot(page);
  const border = await page.locator('.dx-card[data-intake] .dx-row').first().evaluate((e) => getComputedStyle(e).borderTopWidth);
  expect(border === '0px', 'no border above the first row: ' + border);
  await page.locator('[data-act=intakeOpen]').tap();
  const sh = page.locator('.in-sheet'); await sh.waitFor();
  const w = await sh.evaluate((s) => { const warn = s.querySelector('.hint.warn'), bad = document.createElement('span'); bad.className = 'bad'; document.body.append(bad); const r = { warn: getComputedStyle(warn).color, bad: getComputedStyle(bad).color, h3: getComputedStyle(s.querySelector('.in-step.dim h3')).opacity, small: [...s.querySelectorAll('.in-a .btn')].map((b) => Math.round(b.getBoundingClientRect().height)) }; bad.remove(); return r; });
  expect(w.warn === w.bad, `warnings use the warning colour: ${JSON.stringify(w)}`);
  expect(w.h3 === '1', `the heading of the not-yet-available step is not faded: ${w.h3}`);
  expect(w.small.every((h) => h >= 44), `the copy buttons are 44 px: ${w.small}`);
});

await t('designer: the price and installment fields read with a thousands separator like every other amount', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe');
  const g = await page.evaluate(() => { const S = window.__toma.store, x = S.all('group')[0]; S.update(x.id, { price: 960000, rates: [{ date: '2020-01-10', amount: 288000 }, { date: '2099-01-10', amount: 0 }] }); return x.id; });
  await page.goto(srv.base + '#/grupe/' + g); await page.locator('[data-act=pay]').first().waitFor();
  await page.locator('[data-act=pay]').first().tap(); await page.locator('[data-act=price]').tap();
  const pr = page.locator('.pay-price'); await pr.waitFor();
  const vals = await pr.evaluate((s) => [s.querySelector('[data-price]').value, ...[...s.querySelectorAll('[data-ra]')].map((i) => i.value)]);
  expect(vals.every((v) => /\d\.\d{3}/.test(v)), 'price and installments are grouped: ' + vals);
});
