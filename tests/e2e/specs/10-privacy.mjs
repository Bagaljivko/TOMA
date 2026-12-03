// Data & privacy (plan N2): Podešavanja › Podaci i privatnost — where data lives, who sees what in links, consent text
// for parents to copy, delete a traveler everywhere (nothing personal left behind).
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

await t('privacy page (N2): reached from Settings; says where data lives and who sees what; the consent text is copied with the agency and trip filled in', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja'); await page.waitForFunction(() => window.__toma);
  await page.locator('a[href="#/podesavanja/podaci-i-privatnost"]').click();
  const pg = page.locator('[data-privacy]'); await pg.waitFor();
  const text = await pg.innerText();
  for (const w of ['Na ovom uređaju', 'Google Drive', 'Gemini', 'OpenStreetMap', 'Vozač', 'Roditelji', 'ističu']) expect(text.includes(w), 'mentions ' + w);
  await page.evaluate(() => { window.__copied = ''; navigator.clipboard.writeText = async (s) => { window.__copied = s; }; });
  await pg.locator('[data-act=copyConsent]').click();
  const copied = await page.waitForFunction(() => window.__copied).then((h) => h.jsonValue());
  const plan = await page.evaluate(() => window.__toma.store.all('plan')[0]);
  expect(copied.includes(plan.agency) && copied.includes(plan.name) && /saglasn/i.test(copied), 'consent text with agency + trip: ' + copied.slice(0, 160));
});

await t('delete a traveler everywhere (N2): found by name, confirmed, gone — only an empty marker syncs on, other travelers forget them', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.waitForFunction(() => window.__toma);
  const target = await page.evaluate(() => { const S = window.__toma.store; const p = S.all('passenger').find((x) => x.wantsWith?.length); return { id: p.id, name: `${p.firstName} ${p.lastName}`, friends: p.wantsWith }; });
  const pg = page.locator('[data-privacy]');
  await pg.locator('[data-erase-q]').fill(target.name);
  await pg.locator(`[data-erase="${target.id}"]`).click();
  const sh = page.locator('.sheet').last();
  expect(/svuda|Drive/.test(await sh.innerText()), 'the confirm says it goes everywhere');
  await sh.getByRole('button', { name: /Obriši/ }).click();
  await page.waitForFunction((id) => !window.__toma.store.get(id), target.id);
  const left = await page.evaluate((x) => { const S = window.__toma.store; const tomb = S.dump().find((r) => r.id === x.id); return { tomb: tomb ? Object.keys(tomb).filter((k) => !['id', 'type', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'rev', 'erased', 'deleted', 'dev', 'sample'].includes(k)) : [], friends: x.friends.filter((f) => (S.get(f)?.wantsWith || []).includes(x.id)).length }; }, target);
  expect(left.tomb.length === 0, 'nothing personal in the marker: ' + left.tomb.join(','));
  expect(left.friends === 0, 'other travelers no longer point at them');
});

await t('privacy page on a phone: fits, consent text readable, nothing cut off', { ...PHONE }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.waitForFunction(() => window.__toma);
  const pg = page.locator('[data-privacy]'); await pg.waitFor();
  const fit = await pg.evaluate((p) => ({ w: p.scrollWidth, cw: p.clientWidth, vw: innerWidth, r: p.getBoundingClientRect().right }));
  expect(fit.w <= fit.cw + 1 && fit.r <= fit.vw, 'fits: ' + JSON.stringify(fit));
});

await t('FIX (v0.20.1): erasing a traveler also deletes the planner-copy backup, says what erase does not reach, and offers the guide link when the group has one', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost'); await page.waitForFunction(() => window.__toma);
  const target = await page.evaluate(() => { const S = window.__toma.store; const p = S.all('passenger')[0]; S.update(p.groupId, { guideLink: { fileId: 'f', key: 'k', sig: 's', at: Date.now() } }); localStorage.setItem('toma-copy-backup', JSON.stringify({ at: 1, trip: 'x', b64: 'AAAA' })); localStorage.setItem('toma-view-pkg-abc', JSON.stringify({ p: 'x', at: 1 })); localStorage.setItem('toma-view-last', JSON.stringify('abc')); return { id: p.id, name: `${p.firstName} ${p.lastName}` }; });
  const pg = page.locator('[data-privacy]');
  await pg.locator('[data-erase-q]').fill(target.name);
  await pg.locator(`[data-erase="${target.id}"]`).first().click();
  const sh = page.locator('.sheet').last();
  const txt = await sh.innerText();
  expect(/Drive/.test(txt) && /CSV/.test(txt) && /formulara/.test(txt), 'the confirm lists what is not reached: ' + txt.slice(0, 200));
  await sh.getByRole('button', { name: /Obriši/ }).click();
  await page.waitForFunction((id) => !window.__toma.store.get(id), target.id);
  expect(await page.evaluate(() => localStorage.getItem('toma-copy-backup') === null), 'the backup of the whole plan is gone');
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('toma-view-')).length === 0), 'pages opened from links on this device (they hold whole lists) are gone');
  expect(await page.locator('.toast-act').count() === 1, 'a toast offers the guide link');
});

await t('privacy page names the OpenStreetMap source of the accommodation list (ODbL attribution) and the dictation fact', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/podesavanja/podaci-i-privatnost');
  const el = page.locator('[data-stays-attr]'); await el.waitFor({ timeout: 8000 });
  expect(await el.innerText() === 'Podaci o smeštaju © OpenStreetMap saradnici, ODbL', 'the attribution is shown: ' + await el.innerText());
  expect(/Diktiranje \(mikrofon na belešci vodiča/.test(await page.locator('body').innerText()), 'the page says how dictation works');
});
