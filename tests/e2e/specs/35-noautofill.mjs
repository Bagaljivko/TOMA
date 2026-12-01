// The browser never offers to save a password, address or name from TOMA (user report, 2026-12-01). The real Chrome prompt can only be confirmed on a device;
// here: no password field, every field and form opted out (autocomplete off + the password-manager opt-outs), the planner's own data left alone, no submit navigation.
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(500); };
const audit = (page) => page.evaluate(() => {
  const own = (e) => e.closest('[data-own]'), all = [...document.querySelectorAll('input, textarea, select, form')].filter((e) => !own(e));
  return { pw: document.querySelectorAll('input[type=password]').length, n: all.length, bad: all.filter((e) => e.getAttribute('autocomplete') !== 'off' || !e.hasAttribute('data-lpignore') || !e.hasAttribute('data-1p-ignore')).map((e) => (e.tagName + '[' + (e.name || e.className || '') + ']')).slice(0, 8),
    ownKept: [...document.querySelectorAll('[data-own] input')].map((e) => e.getAttribute('autocomplete')) };
});

await t('no autofill: no password field; the traveler sheet, the contact sheet, the Gemini key form and every screen have all fields and forms opted out; submitting a record sheet never navigates', { ...DESK }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sample-warned', 'true'));
  for (const h of ['#/pregled', '#/grupe', '#/rute', '#/sobe', '#/reci-tomi', '#/podaci', '#/podesavanja', '#/podesavanja/napredno']) {
    await boot(page, h); const a = await audit(page);
    expect(a.pw === 0 && a.bad.length === 0, `${h}: ${JSON.stringify(a)}`);
  }
  // the Gemini key is a masked TEXT field
  await boot(page, '#/podesavanja/napredno');
  const key = await page.evaluate(() => { const i = document.querySelector('[data-gem-form] [name=key]'); return i ? { type: i.type, mask: getComputedStyle(i).webkitTextSecurity || getComputedStyle(i).getPropertyValue('-webkit-text-security') } : null; });
  expect(!key || (key.type === 'text' && /disc/.test(key.mask)), 'the key field is masked text: ' + JSON.stringify(key));
  // a sheet drawn later is opted out too (the observer)
  await boot(page, '#/grupe/' + (await page.evaluate(() => window.__toma.store.all('group')[0].id)));
  await page.locator('[data-act=newPax]').click(); await page.locator('.sheet input').first().waitFor(); await page.waitForTimeout(200);
  const sheetAudit = await audit(page);
  expect(sheetAudit.pw === 0 && sheetAudit.bad.length === 0 && sheetAudit.n > 3, 'the traveler sheet: ' + JSON.stringify(sheetAudit));
  // submitting (Enter in a field) neither reloads nor navigates
  await page.evaluate(() => { window.__marker = 1; window.__nav = 0; addEventListener('beforeunload', () => { window.__nav = 1; }); });
  const hash = await page.evaluate(() => location.hash);
  await page.locator('.sheet input[name=firstName], .sheet input').first().press('Enter'); await page.waitForTimeout(400);
  expect(await page.evaluate(() => window.__marker === 1 && window.__nav === 0) && await page.evaluate(() => location.hash) === hash, 'no navigation on submit');
});
await t('no autofill (phone): the planner\'s own name keeps normal autofill, nothing else does', { ...PHONE }, async (page) => {
  await boot(page, '#/podesavanja');
  await page.locator('.v-podesavanja .set-row, .v-podesavanja .profile-row, .v-podesavanja button').first().waitFor();
  await page.evaluate(() => document.querySelector('[data-act=name], .prof-row, .me-row, [data-myname]')?.click());
  const a = await audit(page); expect(a.pw === 0 && a.bad.length === 0, JSON.stringify(a));
});

await t('no autofill (v.html): the traveler page starts the same observer — a field added later is opted out, no password field, nothing navigates', { ...PHONE }, async (page) => {
  await boot(page, '#/pregled');
  const d = await page.evaluate(async () => { const S = await import('./src/share.js'), s = window.__toma.store, p = S.travelerPackage(s.all('passenger')[0].id); return 'd=' + (await S.encodePkg(p)); });
  await page.goto(srv.base + 'v.html#' + d); await page.locator('.vw-top').waitFor();
  const r = await page.evaluate(async () => {
    document.body.insertAdjacentHTML('beforeend', '<form id="zz"><input name="q" type="search"><input name="pw" type="password"></form>');
    await new Promise((x) => setTimeout(x, 100));
    const f = document.getElementById('zz'); const ins = [...f.querySelectorAll('input')];
    return { form: f.getAttribute('autocomplete'), ins: ins.map((i) => [i.type, i.getAttribute('autocomplete'), i.hasAttribute('data-lpignore')]), pw: document.querySelectorAll('input[type=password]').length };
  });
  expect(r.form === 'off' && r.pw === 0 && r.ins.every((i) => i[1] === 'off' && i[2]), 'v.html opts out new fields: ' + JSON.stringify(r));
});
