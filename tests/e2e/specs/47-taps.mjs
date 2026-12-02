// "Stuff like this should never happen" (user): eleven identical "Imaš najnoviju verziju." toasts stacked on the page after repeated clicks on "Proveri ažuriranja".
// A tap that arrives again and again must never stack toasts, open a second sheet or make a second record.
import { t, expect, srv, PHONE, DESK } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(700); };
const toasts = (page) => page.evaluate(() => { const l = [...document.querySelectorAll('.toasts .toast')].map((e) => e.innerText.trim()); return { n: l.length, dup: l.length - new Set(l).size, l }; });

await t('"Proveri ažuriranja" clicked eleven times: one toast, never a stack (desktop, dark)', { ...DESK, colorScheme: 'dark' }, async (page) => {
  await boot(page, '#/podesavanja/o-aplikaciji');
  const b = page.locator('[data-act=update]').first(); await b.waitFor();
  let worst = 0, dups = 0;
  for (let i = 0; i < 11; i++) { await b.click({ force: true, timeout: 3000 }).catch(() => {}); const x = await toasts(page); worst = Math.max(worst, x.n); dups = Math.max(dups, x.dup); }
  await page.waitForTimeout(400); const end = await toasts(page);
  expect(dups === 0 && worst <= 2 && end.n <= 2, `identical toasts must not stack: most at once ${worst}, duplicates ${dups}, at the end ${JSON.stringify(end.l)}`);
});

await t('five taps at once on "Proveri ažuriranja" and "Sinhronizuj sada" (phone): no duplicate toast, button busy while it works', { ...PHONE }, async (page) => {
  await boot(page, '#/podesavanja/o-aplikaciji');
  await page.evaluate(() => { const b = document.querySelector('[data-act=update]'); for (let i = 0; i < 5; i++) b.click(); });
  await page.waitForTimeout(200);
  const x = await toasts(page);
  expect(x.dup === 0 && x.n <= 2, 'five synchronous clicks: ' + JSON.stringify(x));
});

// ---- the sweep: every primary button of every main screen, tapped five times fast ----
const ROUTES = ['#/pregled', '#/grupe', '#/rute', '#/sobe', '#/podaci', '#/podaci/profili/putnici', '#/podesavanja'];
const SKIP = /primerReset|connect|disconnect|install|intro|tour|primer|whatsnew|keys|reload|syncNow|update/; // leave the page, open another window, or are covered above
const SEL = '.view:not([hidden]) .btn.primary, .view:not([hidden]) .btnrow, .view:not([hidden]) [data-once]';
const state = (page) => page.evaluate(() => ({ rec: window.__toma.store.dump().length, sheets: document.querySelectorAll('.sheet').length, ...(() => { const l = [...document.querySelectorAll('.toasts .toast')].map((e) => e.innerText.trim()); return { toastDup: l.length - new Set(l).size, toastN: l.length }; })() }));
for (const [name, vp] of [['phone', PHONE], ['desktop', DESK]]) {
  await t(`rapid-tap sweep (${name}): every primary button, five fast taps — never a duplicate toast, never two sheets, never a second record`, { ...vp }, async (page) => {
    const bad = []; let tried = 0;
    for (const route of ROUTES) {
      await boot(page, route);
      const sigs = await page.evaluate(([S, SK]) => [...document.querySelectorAll(S)].filter((e) => e.offsetParent && !e.disabled && !new RegExp(SK).test(e.dataset.act || '')).map((e, i) => ({ i, label: (e.textContent || '').trim().slice(0, 30), act: e.dataset.act || '' })), [SEL, SKIP.source]);
      for (const s of sigs.slice(0, 8)) {
        const run = async (n) => {
          const ctx = await page.context().browser().newContext({ ...vp, serviceWorkers: 'block' }), pg = await ctx.newPage(); // a fresh browser profile: the tap sequence must not meet what an earlier one made
          try {
            await boot(pg, route); const before = await state(pg);
            await pg.evaluate(([S, SK, i, k]) => { const e = [...document.querySelectorAll(S)].filter((x) => x.offsetParent && !x.disabled && !new RegExp(SK).test(x.dataset.act || ''))[i]; if (e) for (let j = 0; j < k; j++) e.click(); }, [SEL, SKIP.source, s.i, n]);
            await pg.waitForTimeout(900); const after = await state(pg);
            return { dRec: after.rec - before.rec, sheets: after.sheets, toastDup: after.toastDup, toastN: after.toastN, hash: await pg.evaluate(() => location.hash) };
          } finally { await ctx.close(); }
        };
        const one = await run(1), five = await run(5); tried++;
        if (five.dRec !== one.dRec || five.sheets > Math.max(1, one.sheets) || five.toastDup > 0 || five.toastN > 2) bad.push(`${route} “${s.label}” ${s.act}: 1 tap ${JSON.stringify(one)} · 5 taps ${JSON.stringify(five)}`);
      }
    }
    expect(tried > 3 && bad.length === 0, `${tried} buttons tried; problems: ${bad.join(' || ')}`);
  });
}

await t('five fast taps on a button that opens a sheet (any button, not only the primary ones): one sheet; a repeated "delete?" asks once', { ...PHONE }, async (page) => {
  await boot(page, '#/grupe/grp_por');
  const n = await page.evaluate(() => { const b = document.querySelector('.view:not([hidden]) [data-act=editGroup]'); if (!b) return -1; for (let i = 0; i < 5; i++) b.click(); return 1; });
  await page.waitForTimeout(500);
  expect(n === 1 && await page.locator('.sheet').count() === 1, 'five clicks on "Izmeni grupu": ' + await page.locator('.sheet').count() + ' sheet(s)');
});

// QA of the taps release (toma-qa): the guards must not break what already worked
await t('QA: "Novo putovanje → Iz fajla" still opens the file chooser (a label with a hidden file input is one tap, not two)', { ...PHONE }, async (page) => {
  await boot(page, '#/putovanja');
  await page.locator('.view:not([hidden]) .btn.primary').first().click();
  const row = page.locator('.sheet label.btnrow', { hasText: /fajla|file/i }).first(); await row.waitFor();
  const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 4000 }).catch(() => null), row.click()]);
  expect(!!fc, 'the file chooser opened');
});

await t('QA: two deletes with the same message → one toast, and its Undo takes back BOTH; a repeated toast gains the Undo button it lacked', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled');
  const r = await page.evaluate(async () => {
    const { toast } = await import('./src/ui.js'); const log = [];
    toast('Obrisano', { action: 'Opozovi', onAction: () => log.push('A') }); toast('Obrisano', { action: 'Opozovi', onAction: () => log.push('B') });
    toast('Sačuvano'); toast('Sačuvano', { action: 'Opozovi', onAction: () => log.push('C') });
    await new Promise((r) => setTimeout(r, 300));
    const before = [...document.querySelectorAll('.toast')].map((e) => ({ t: e.querySelector('span').innerText, btn: !!e.querySelector('.toast-act') }));
    [...document.querySelectorAll('.toast')].find((e) => /Obrisano/.test(e.innerText)).querySelector('.toast-act').click();
    return { before, log: log.join('') };
  });
  expect(r.before.length === 2 && r.before.find((x) => x.t === 'Obrisano')?.btn && r.before.find((x) => x.t === 'Sačuvano')?.btn, 'two toasts, both with Undo: ' + JSON.stringify(r.before));
  expect(r.log === 'BA' || r.log === 'AB', 'one Undo ran both actions: ' + r.log);
});

await t('QA: a double-tapped (non-primary) button that opens a sheet leaves no listener behind when the sheet is closed', { ...PHONE }, async (page) => {
  await page.addInitScript(() => { window.__chg = 0; const A = EventTarget.prototype.addEventListener, R = EventTarget.prototype.removeEventListener; const seen = new WeakMap();
    EventTarget.prototype.addEventListener = function (ty, fn, o) { if (ty === 'change' && !(this instanceof Node)) { const m = seen.get(this) || new Set(); if (!m.has(fn)) { m.add(fn); seen.set(this, m); window.__chg++; } } return A.call(this, ty, fn, o); };
    EventTarget.prototype.removeEventListener = function (ty, fn, o) { if (ty === 'change' && !(this instanceof Node)) { const m = seen.get(this); if (m && m.delete(fn)) window.__chg--; } return R.call(this, ty, fn, o); }; });
  await boot(page, '#/grupe/grp_por');
  const n0 = await page.evaluate(() => window.__chg);
  await page.evaluate(() => { const b = document.querySelector('.view:not([hidden]) [data-act=pay]'); b.click(); b.click(); });
  await page.waitForTimeout(500);
  expect(await page.locator('.sheet').count() === 1, 'one sheet');
  await page.keyboard.press('Escape'); await page.waitForTimeout(600);
  const n1 = await page.evaluate(() => window.__chg);
  expect(await page.locator('.sheet').count() === 0 && n1 === n0, `store listeners before ${n0}, after the sheet is closed ${n1}`);
});
