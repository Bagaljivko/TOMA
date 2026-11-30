// Javljanja sa puta (plan N4 / FA.2): buttons on the driver's and guide's page prepare a message for the office; pasting it into TOMA
// records the vehicle's status; nothing is ever sent from the page.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const navSpy = (page) => page.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
const navLog = (page) => page.evaluate(() => window.__navLog || []);
const boot = async (page) => { await page.goto(srv.base + '#/rute'); await page.waitForFunction(() => window.__toma?.store.all('route').length); await page.waitForTimeout(300); };
const links = (page) => page.evaluate(async () => {
  const S = window.__toma.store, sh = await import('./src/share.js'), r = S.all('route')[0], g = S.get('grp_skola');
  return { veh: r.vehicleId, drv: await sh.encodePkg(sh.driverPackage(r.vehicleId)), gd: await sh.encodePkg(sh.guidePackage(g.id)), ap: S.all('plan')[0].agencyPhone };
});

await t('status (N4): the driver taps "Kasnimo" → a prepared message with minutes, reason and a tag → opens WhatsApp on the agency number; the planner pastes it and the vehicle shows "Kasni 30 min"', { ...PHONE }, async (page, ctx) => {
  await navSpy(page); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await boot(page);
  const L = await links(page);
  const v = await ctx.newPage(); await v.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
  await v.goto(srv.base + 'v.html#d=' + L.drv); await v.locator('.st-row').waitFor();
  expect(await v.locator('.st-b').count() === 4, 'four buttons: Krenuli, Stigli, Kasnimo, Problem');
  const small = await v.locator('.st-b').evaluateAll((l) => l.filter((b) => b.getBoundingClientRect().height < 43.5 || b.getBoundingClientRect().width < 60).length);
  expect(small === 0, 'big enough to hit with a glove: ' + small);
  await v.locator('.st-b.st-late').tap();
  const sh = v.locator('.st-sheet'); await sh.waitFor();
  await sh.locator('[data-min="30"]').tap(); await sh.locator('[data-why=border]').tap();
  const msg = await sh.locator('[data-st-text]').inputValue();
  expect(/kasnimo oko 30 min \(granica\)/i.test(msg) && /Nova procena dolaska: \d\d:\d\d/.test(msg) && /\[TOMA\/1 late who=V1 at=\d\d:\d\d min=30 eta=\d\d:\d\d why=border dir=out\]/.test(msg), 'message and tag: ' + msg);
  expect(/ništa ne šalje samo/.test(await sh.innerText()), 'the sheet says nothing is sent from here');
  await sh.locator('[data-share=whatsapp]').tap();
  const wa = (await v.evaluate(() => window.__navLog || []))[0];
  expect(wa.startsWith('https://wa.me/' + String(L.ap).replace(/[^\d]/g, '').replace(/^0/, '381')) || /^https:\/\/wa\.me\/\d+\?text=/.test(wa), 'opens WhatsApp on the agency number: ' + wa.slice(0, 50));
  expect(decodeURIComponent(wa).includes('who=V1'), 'with the tag');
  // the planner side
  await page.bringToFront();
  await page.evaluate(() => { const ps = document.querySelector('.psheet'); if (ps) ps.dataset.snap = 'half'; document.querySelector('.vcard')?.scrollIntoView({ block: 'center' }); }); // the peek sits partly behind the floating bar: open the sheet like a user would
  await page.waitForTimeout(400);
  await page.locator(`[data-veh="${L.veh}"]`).first().click({ button: 'right' });
  await page.locator('.ctx [role=menuitem], .menu-row').filter({ hasText: /Javljanja sa puta/ }).first().click();
  const ps = page.locator('.st-planner'); await ps.waitFor();
  await ps.locator('[data-paste]').fill('Poruka od vozača:\n' + msg + '\nhvala');
  await ps.locator('[data-act=read]').click();
  expect(/Kasni 30 min/.test(await ps.locator('[data-found]').innerText()) && /nova procena/.test(await ps.locator('[data-found]').innerText()), 'understood: ' + await ps.locator('[data-found]').innerText());
  expect((await page.evaluate(() => window.__toma.store.all('status').length)) === 0, 'nothing recorded before "Upiši"');
  expect(!/\{|undefined/.test(await ps.innerText()), 'no unfilled placeholder in the planner sheet: ' + (await ps.innerText()).match(/\{[^}]*\}/));
  await ps.locator('[data-act=apply]').click();
  await page.waitForFunction(() => window.__toma.store.all('status').length === 1);
  const st = await page.evaluate(() => window.__toma.store.all('status')[0]);
  expect(st.kind === 'late' && st.min === 30 && st.vehicleId && st.src === 'paste' && st.why === 'border', 'recorded: ' + JSON.stringify(st));
  await page.keyboard.press('Escape');
  await page.waitForFunction((id) => document.querySelector(`[data-veh="${id}"] .st-tag`)?.textContent.includes('Kasni 30 min'), L.veh);
  expect(await page.locator(`[data-veh="${L.veh}"] .st-tag.warn`).count() === 1, 'the vehicle card shows "Kasni 30 min" (the one accent — lateness)');
});

await t('status (N4): by hand in TOMA, a message that is not a TOMA tag is refused, a problem message names a kind of trouble and asks for a call; the guide\'s page has the same four buttons', { ...DESK }, async (page, ctx) => {
  await navSpy(page);
  await boot(page);
  const L = await links(page);
  await page.locator(`[data-veh="${L.veh}"]`).first().click({ button: 'right' });
  await page.locator('.ctx [role=menuitem], .menu-row').filter({ hasText: /Javljanja sa puta/ }).first().click();
  const ps = page.locator('.st-planner'); await ps.waitFor();
  await ps.locator('[data-paste]').fill('kasnimo 20 minuta, hvala'); await ps.locator('[data-act=read]').click();
  expect(/ne prepoznajem/i.test(await ps.locator('[data-found]').innerText()) && await page.evaluate(() => window.__toma.store.all('status').length) === 0, 'a plain message is not guessed at');
  expect(!/\{[a-z]+\}/.test(await ps.innerText()), 'the manual delay chips read "Kasni 10 min", not a placeholder');
  await ps.locator('[data-man=arrived]').click();
  await page.waitForFunction(() => window.__toma.store.all('status').some((s) => s.kind === 'arrived' && s.src === 'manual'));
  await ps.locator('[data-late="20"]').click();
  await page.waitForFunction(() => window.__toma.store.all('status').length === 2);
  expect(await ps.locator('.com-log li').count() === 2, 'the latest reports are listed');
  await page.keyboard.press('Escape');
  const v = await ctx.newPage(); await v.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
  await v.goto(srv.base + 'v.html#d=' + L.gd); await v.locator('.st-row').waitFor();
  expect(await v.locator('.st-b').count() === 4, 'the guide\'s page has the four buttons too');
  await v.locator('.st-b.st-problem').click();
  const sh = v.locator('.st-sheet'); await sh.waitFor();
  const m = await sh.locator('[data-st-text]').inputValue();
  expect(/Problem na putu — kvar vozila\./.test(m) && /Pozovite me/.test(m) && /\[TOMA\/1 problem who=/.test(m), 'a kind of trouble and a call: ' + m);
  expect(/bez imena dece/i.test(await sh.innerText()), 'the hint: no children\'s names, no health data');
  await sh.locator('[data-why=medical]').click();
  const m2 = await sh.locator('[data-st-text]').inputValue();
  expect(/zdravstveni problem na putu/.test(m2) && !/ime |dete|alerg/i.test(m2), 'medical is a kind, not a name or a diagnosis: ' + m2);
  await v.locator('.st-sheet [data-close]').click();
  await v.locator('.st-b.st-left').click(); await v.locator('.st-sheet').waitFor();
  expect(/Krenuli smo u \d\d:\d\d/.test(await v.locator('[data-st-text]').inputValue()), 'left: the time of the phone');
});

await t('status (N4) layout: the four buttons in one row on a phone (390 and 360), dark; the sheet and the planner sheet fit; no horizontal scroll', { ...PHONE }, async (page, ctx) => {
  await boot(page);
  const L = await links(page);
  const v = await ctx.newPage(); await v.setViewportSize({ width: 360, height: 740 });
  await v.emulateMedia({ colorScheme: 'dark' });
  await v.goto(srv.base + 'v.html#d=' + L.drv); await v.locator('.st-row').waitFor();
  const m = await v.evaluate(() => { const r = document.querySelector('.st-row').getBoundingClientRect(), bs = [...document.querySelectorAll('.st-b')].map((b) => b.getBoundingClientRect()); return { rows: new Set(bs.map((b) => Math.round(b.top))).size, over: document.documentElement.scrollWidth > innerWidth + 1, cut: [...document.querySelectorAll('.st-b span')].filter((x) => x.scrollWidth > x.clientWidth + 1).length, right: bs.at(-1).right <= innerWidth + 1 }; });
  expect(m.rows === 1 && !m.over && m.cut === 0 && m.right, '360 px: ' + JSON.stringify(m));
  await v.locator('.st-b.st-late').tap(); await v.locator('.st-sheet').waitFor();
  const s = await v.locator('.st-sheet').evaluate((e) => ({ over: e.scrollWidth > e.clientWidth + 1, small: [...e.querySelectorAll('.chip, .rem-apps .btn, .sheet-f .btn')].filter((b) => b.getBoundingClientRect().height < 43.5).length }));
  expect(!s.over && s.small === 0, 'the late sheet: ' + JSON.stringify(s));
});

await t('status (N4) fixes from the reads: a typed edit survives a chip, an unknown name is never put on the open vehicle, a guide\'s report is listed, the same message twice is one record, a manual tap can be undone, a page with no stops still reports', { ...DESK }, async (page, ctx) => {
  await navSpy(page);
  await boot(page);
  const L = await links(page);
  const v = await ctx.newPage(); await v.goto(srv.base + 'v.html#d=' + L.drv); await v.locator('.st-row').waitFor();
  await v.locator('.st-b.st-late').click(); const sh = v.locator('.st-sheet'); await sh.waitFor();
  await sh.locator('[data-st-text]').fill('Moj tekst: kasnimo zbog kolone.');
  await sh.locator('[data-min="45"]').click();
  expect(await sh.locator('[data-st-text]').inputValue() === 'Moj tekst: kasnimo zbog kolone.', 'a typed text is not overwritten by a chip');
  await sh.locator('[data-regen]').click();
  expect(/kasnimo oko 45 min/i.test(await sh.locator('[data-st-text]').inputValue()), 'the planner can choose to rebuild it from the choices');
  // a page with no stops (a hostile or damaged link) still opens its sheet
  const empty = await page.evaluate(async (enc) => { const sh2 = await import('./src/share.js'); const p = await sh2.decodePkg(enc); p.s = []; return sh2.encodePkg(p); }, L.drv);
  const e = await ctx.newPage(); const errs = []; e.on('pageerror', (x) => errs.push(x.message));
  await e.goto(srv.base + 'v.html#d=' + empty); await e.locator('.st-row').waitFor(); await e.locator('.st-b.st-arrived').click(); await e.locator('.st-sheet').waitFor();
  expect(errs.length === 0, 'no error with an empty route: ' + errs.join('|'));
  // planner: unknown name → not recorded anywhere; guide report → recorded for the group and listed; same message twice → once; manual tap → undo
  await page.bringToFront();
  await page.locator(`[data-veh="${L.veh}"]`).first().click({ button: 'right' });
  await page.locator('.ctx [role=menuitem], .menu-row').filter({ hasText: /Javljanja sa puta/ }).first().click();
  const ps = page.locator('.st-planner'); await ps.waitFor();
  await ps.locator('[data-paste]').fill('[TOMA/1 late who=Nepoznata_grupa at=06:10 min=20]'); await ps.locator('[data-act=read]').click();
  expect(await ps.locator('[data-act=apply]').count() === 0 && /ne znam/.test(await ps.locator('[data-found]').innerText()), 'a name that matches nothing is not put on the open vehicle');
  await ps.locator('[data-man=left]').click();
  await page.waitForFunction(() => window.__toma.store.all('status').length === 1);
  await page.locator('.toast').last().locator('[data-act], button').first().click();
  await page.waitForFunction(() => window.__toma.store.all('status').length === 0);
  const gname = await page.evaluate(() => window.__toma.store.get('grp_skola').name.replace(/[^\p{L}\p{N}_-]+/gu, '_'));
  await ps.locator('[data-paste]').fill(`[TOMA/1 problem who=${gname} at=07:00 why=breakdown]`); await ps.locator('[data-act=read]').click();
  expect(await ps.locator('[data-act=apply]').count() === 1, 'a group name is matched');
  await ps.locator('[data-act=apply]').click();
  await page.waitForFunction(() => window.__toma.store.all('status').some((s) => s.groupId === 'grp_skola'));
  await ps.locator('[data-paste]').fill(`[TOMA/1 problem who=${gname} at=07:00 why=breakdown]`); await ps.locator('[data-act=read]').click(); await ps.locator('[data-act=apply]').click();
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__toma.store.all('status').filter((s) => s.groupId === 'grp_skola').length) === 1, 'the same message twice is one record');
  await page.keyboard.press('Escape');
  await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('[data-act=remind]').first().waitFor();
  expect(/kvar vozila/i.test(await page.locator('.st-tag').first().innerText()), 'the guide\'s report shows on the group, with the kind of trouble');
});
