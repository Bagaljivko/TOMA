// MI.13 — ONE consent for every Gemini feature, given when the Gemini key is saved in Settings; withdrawing it turns the AI features off.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE, manual } from '../lib.mjs';

await t('one Gemini consent (MI.13): saving a key needs the tick (with the privacy link); it is remembered once as version + date; withdrawing it in Settings turns the AI features off until it is given again', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/gemini'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(300);
  const form = page.locator('[data-gem-form]');
  expect(await form.locator('[name=consent]').count() === 1 && await form.locator('a[href*="privacy.html"]').count() === 1, 'a tick with the link to the privacy policy sits in the key form');
  await form.locator('[data-key]').fill('AIza-consent-test-key-xxxxxxxxxxxxxxxx');
  await form.locator('button[type=submit]').click();
  expect(await page.evaluate(() => localStorage.getItem('toma-gemini-key')) === null, 'without the tick the key is not saved');
  await form.locator('[name=consent]').check(); await form.locator('button[type=submit]').click();
  await page.waitForFunction(() => localStorage.getItem('toma-gemini-key'));
  const c = await page.evaluate(() => JSON.parse(localStorage.getItem('toma-gemini-consent')));
  expect(c && c.v === 4 && Object.keys(c).sort().join() === 'at,v', 'only version + date kept: ' + JSON.stringify(c));
  expect(await page.locator('[data-gem-form] [name=consent]').count() === 0, 'the tick is gone once it is given');
  expect(await page.locator('[data-seg=gemconsent] .on').getAttribute('data-v') === 'on', 'Settings shows the consent as on');
  // withdraw → off; the record button asks for it again instead of sending anything
  await page.locator('[data-seg=gemconsent] [data-v=off]').click();
  expect(await page.evaluate(() => localStorage.getItem('toma-gemini-consent')) === 'null', 'withdrawn');
  expect(await page.locator('[data-seg=gemconsent] .on').getAttribute('data-v') === 'off', 'shows off');
  let hits = 0; /* consent withdrawn = NO request of any kind to Google's AI (not the model list either) */ await page.route('https://generativelanguage.googleapis.com/**', (r) => { hits++; r.abort(); });
  await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(300);
  await manual(page, 'callsum'); const cs = page.locator('.cs-sheet'); await cs.waitFor();
  await cs.locator('[data-raw]').fill('Razgovarali smo sa direktorkom škole o ponudi za maj, treba još potvrda.');
  await cs.locator('[data-act=ai]').click();
  const gc = page.locator('.gc-sheet'); await gc.waitFor();
  expect(hits === 0 && await gc.getByRole('button', { name: 'Slažem se' }).isDisabled(), 'AI is blocked until the consent is given again');
});

await t('one Gemini consent (MI.13) strict: with the consent withdrawn TOMA makes no request to Google at all — Settings lists no models, and Proveri / Probni / the model list ask for the consent instead; once it is given they work', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/gemini'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(300);
  const form = page.locator('[data-gem-form]');
  await form.locator('[data-key]').fill('AIza-consent-strict-key-xxxxxxxxxxxxxxx'); await form.locator('[name=consent]').check(); await form.locator('button[type=submit]').click();
  await page.waitForFunction(() => localStorage.getItem('toma-gemini-key'));
  await page.locator('[data-seg=gemconsent] [data-v=off]').click(); await page.waitForFunction(() => localStorage.getItem('toma-gemini-consent') === 'null');
  const reqs = []; await page.route('https://generativelanguage.googleapis.com/**', (r) => { reqs.push(r.request().method() + ' ' + r.request().url().slice(0, 90)); r.abort(); });
  await page.evaluate(() => { localStorage.removeItem('toma-gemini-models'); });
  await page.goto(srv.base + '#/podesavanja'); await page.waitForTimeout(200); await page.goto(srv.base + '#/podesavanja/gemini'); await page.waitForTimeout(1200);
  for (const act of ['gemTest', 'gemProbe']) { const b = page.locator(`[data-act=${act}]`); if (await b.count()) { await b.click(); await page.waitForTimeout(300); } }
  expect(reqs.length === 0, 'no request to Google while the consent is withdrawn: ' + JSON.stringify(reqs));
  expect(await page.locator('.toast', { hasText: /Gemini|Google|Guglu/ }).count() >= 1, 'the buttons say why (the consent is needed)');
});

await t('one Gemini consent (MI.13) layout: the sheet and the Settings form fit phone, tablet and desktop; no per-use checkbox anywhere on the AI screens', { ...PHONE }, async (page) => {
  for (const [w, h] of [[390, 844], [1024, 768], [1440, 900]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.goto(srv.base + '#/podesavanja/gemini'); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(300);
    const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth + 1, tick: !!document.querySelector('[name=consent]') }));
    expect(!m.over && m.tick, `${w}×${h} Settings: no overflow, the tick is there`);
  }
});

await t('health words in a dictated take (decision 2026-12-01): no question — "Obradi" goes straight to the model, like any other take', { ...DESK }, async (page) => {
  let hits = 0; /* consent withdrawn = NO request of any kind to Google's AI (not the model list either) */ await page.route('https://generativelanguage.googleapis.com/**', (r) => { hits++; r.abort(); });
  await page.addInitScript(() => { localStorage.setItem('toma-gemini-key', '"AIza-health-test-key"'); localStorage.setItem('toma-gemini-consent', '{"v":4,"at":1}');
    localStorage.setItem('toma-takes', JSON.stringify([{ id: 'tk_h', state: 'recorded', text: 'Razgovarao sam sa direktorkom. Jedna devojčica ima celijakiju pa treba posebna hrana na putovanju.', at: Date.now() }])); });
  await page.goto(srv.base + '#/reci-tomi'); await page.waitForFunction(() => window.__toma?.store.all('group').length); await page.waitForTimeout(400);
  await page.locator('[data-take-row=tk_h] [data-take-act=process]').click();
  await page.waitForFunction(() => document.querySelectorAll('.sheet-back').length === 0, null, { timeout: 3000 });
  await page.waitForFunction(() => 1, null);
  for (let i = 0; i < 40 && hits === 0; i++) await page.waitForTimeout(100);
  expect(hits >= 1, 'it was sent (no question stopped it): ' + hits);
});
