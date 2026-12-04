// Komunikacija (plan N3): five templates for parents or the guide, the guide's own number, the log of what was prepared (no text, no names).
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const navSpy = (page) => page.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
const navLog = (page) => page.evaluate(() => window.__navLog || []);
const open = async (page) => { await page.goto(srv.base + '#/grupe/grp_skola'); await page.locator('[data-act=remind]').first().waitFor(); await page.locator('[data-act=remind]').first().click(); await page.locator('.com-sheet').waitFor(); };
const comms = (page) => page.evaluate(() => window.__toma.store.all('comm').map((c) => ({ ...c })));

await t('messages (N3): five kinds for parents — confirmation, return, urgent, change, day before — written from the plan; the log keeps channel and time, never the text', { ...DESK }, async (page, ctx) => {
  await navSpy(page); await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  const ta = page.locator('[data-rem]'), kinds = ['dayBefore', 'change', 'confirm', 'return', 'emergency'];
  expect(await page.locator('.com-sheet [data-seg=remtype] [data-v]').count() === 5, 'five kinds');
  const texts = {};
  for (const k of kinds) { await page.locator(`.com-sheet [data-seg=remtype] [data-v=${k}]`).click(); await page.waitForTimeout(80); texts[k] = await ta.inputValue(); expect(texts[k].length > 40 && !/undefined|null|NaN/.test(texts[k]), `${k}: ${texts[k]}`); }
  expect(/Potvrđujemo prijavu/.test(texts.confirm) && /— \d\d:\d\d/.test(texts.confirm) && /Potvrđujem/.test(texts.confirm), 'confirmation lists the pickups and asks for a reply');
  expect(/Povratak sa putovanja/.test(texts.return), 'return notice');
  expect(texts.emergency.includes('[upiši šta se dogodilo]') && /Hitno/.test(texts.emergency), 'urgent has one marked line to fill in');
  expect(/bez imena dece/i.test(await page.locator('[data-hint]').innerText()), 'the urgent hint says: no children\'s names, no health data');
  expect(await comms(page).then((c) => c.length) === 0, 'writing and switching logs nothing');
  await ta.fill('Autobus kasni oko 40 minuta.');
  await page.locator('.com-sheet [data-share=whatsapp]').click();
  expect((await navLog(page))[0].startsWith('https://wa.me/?text=PRIMER%20%E2%80%94%20Autobus'), 'parents: WhatsApp forward without a recipient');
  await page.waitForTimeout(800); // a second tap within ~0.7 s is ignored (a double tap must not send twice)
  await page.locator('.com-sheet').getByRole('button', { name: 'Kopiraj tekst' }).click();
  await page.waitForFunction(() => window.__toma.store.all('comm').length === 2);
  const log = await comms(page);
  expect(log.length === 2 && log.every((c) => c.kind === 'emergency' && c.audience === 'parents' && c.groupId === 'grp_skola') && log.map((c) => c.channel).sort().join() === 'copy,whatsapp', 'logged: ' + JSON.stringify(log));
  expect(!JSON.stringify(log).includes('Autobus') && !('text' in log[0]), 'the log holds no text');
  expect(await page.locator('.com-log li').count() === 2 && /Hitno/.test(await page.locator('.com-log').innerText()), 'the sheet lists what was prepared');
});

await t('messages (N3): to the guide — greeted by first name, opens the chat on the guide\'s own number; a group without a guide has no guide option', { ...DESK }, async (page) => {
  await navSpy(page);
  await open(page);
  await page.waitForFunction(() => window.__toma);
  const g = await page.evaluate(() => { const S = window.__toma.store, gr = S.get('grp_skola'), gd = S.get(gr.guideId); return { name: gd.name.split(' ')[0], phone: gd.phone }; });
  expect(await page.locator('.com-sheet [data-seg=remaud]').count() === 1, 'audience switch when the group has a guide');
  await page.locator('.com-sheet [data-seg=remaud] [data-v=guide]').click();
  const m = await page.locator('[data-rem]').inputValue();
  expect(m.startsWith(`Zdravo ${g.name},`), 'greeted by first name: ' + m.slice(0, 40));
  await page.locator('.com-sheet [data-share=sms]').click();
    expect((await navLog(page))[0].startsWith('sms:+381'), 'SMS goes straight to the guide: ' + (await navLog(page))[0].slice(0, 40));
  await page.waitForTimeout(800);
  await page.locator('.com-sheet [data-share=viber]').click();
  expect(/^viber:\/\/chat\?number=%2B/.test((await navLog(page))[1]), 'Viber chat on the guide\'s number');
  const c = await comms(page);
  expect(c.length === 2 && c.every((x) => x.audience === 'guide'), 'logged for the guide');
  await page.keyboard.press('Escape');
  // a group with no guide: no audience switch
  await page.evaluate(() => window.__toma.store.update('grp_skola', { guideId: null }));
  await page.locator('[data-act=remind]').first().click(); await page.locator('.com-sheet').waitFor();
  expect(await page.locator('.com-sheet [data-seg=remaud]').count() === 0, 'no guide → no guide option');
});

await t('messages (N3) layout: phone dark, tablet, desktop — five kinds in one row, nothing cut, 44 px targets', { ...PHONE }, async (page) => {
  await open(page);
  for (const [w, h, dark] of [[390, 844, true], [1024, 768, false], [1440, 900, true]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.evaluate((d) => document.documentElement.setAttribute('data-theme', d ? 'dark' : 'light'), dark);
    await page.waitForTimeout(200);
    const m = await page.locator('.com-sheet').evaluate((s) => ({ over: s.scrollWidth > s.clientWidth + 1, small: [...s.querySelectorAll(innerWidth < 760 ? '.seg button, .rem-apps .btn, .sheet-f .btn' : '.seg button, .rem-apps .btn')].filter((b) => b.getBoundingClientRect().height < 43.5).map((b) => b.className + ':' + Math.round(b.getBoundingClientRect().height)), cut: [...s.querySelectorAll('.seg button')].filter((b) => b.scrollWidth > b.clientWidth + 1).length }));
    expect(!m.over && m.small.length === 0 && m.cut === 0, `${w}×${h} ${dark ? 'dark' : 'light'}: ${JSON.stringify(m)}`);
  }
});


await t('messages (N3): deleting a group removes its log of prepared messages (undo brings it back)', { ...DESK }, async (page) => {
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.all('group').length);
  const gid = await page.evaluate(() => { const S = window.__toma.store, g = S.create('group', { name: 'Grupa za brisanje', kind: 'company', code: 'ZZ' }); S.create('comm', { groupId: g.id, kind: 'change', audience: 'parents', channel: 'viber', at: 1 }); return g.id; });
  await page.goto(srv.base + '#/grupe'); await page.waitForTimeout(300);
  await page.locator(`.tix-row[data-g-id="${gid}"]`).click({ button: 'right' });
  await page.locator('.ctx [role=menuitem], .menu-row').filter({ hasText: /Obriši grupu/ }).first().click();
  await page.locator('.sheet .btn.danger, .sheet .btn.primary').last().click();
  await page.waitForFunction((id) => !window.__toma.store.all('comm').some((c) => c.groupId === id), gid, { timeout: 5000 });
  await page.locator('.toast').last().locator('[data-act], button').first().click();
  await page.waitForFunction((id) => window.__toma.store.all('comm').some((c) => c.groupId === id), gid, { timeout: 5000 });
});

await t('messages (N3) fixes: the urgent line you typed survives switching to the guide, a send with the blank line still in it is refused, a guide without a phone cannot be messaged, travelers get their own hint', { ...DESK }, async (page) => {
  await navSpy(page);
  await open(page);
  await page.locator('.com-sheet [data-seg=remtype] [data-v=emergency]').click();
  expect(/\[upiši šta se dogodilo\]/.test(await page.locator('[data-rem]').inputValue()), 'the blank line is marked');
  await page.locator('.com-sheet [data-share=whatsapp]').click();
  expect((await navLog(page)).length === 0 && (await comms(page)).length === 0, 'refused while the blank line is still in the text — nothing opened, nothing logged');
  await page.locator('[data-what]').fill('Autobus kasni oko 40 minuta.');
  await page.locator('.com-sheet [data-seg=remaud] [data-v=guide]').click();
  expect((await page.locator('[data-rem]').inputValue()).includes('Autobus kasni oko 40 minuta.'), 'the typed line is still there for the guide');
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.get('grp_skola').guideId, { phone: '' }); });
  await page.waitForTimeout(300);
  expect(await page.locator('.com-sheet [data-share]').evaluateAll((l) => l.every((b) => b.disabled)), 'a guide without a phone number: the send buttons are off');
  await page.evaluate(() => { const S = window.__toma.store; S.update('grp_skola', { guideId: null }); });
  await page.waitForTimeout(300);
  expect(await page.locator('.com-sheet [data-seg=remaud]').count() === 0 && !/Zdravo/.test(await page.locator('[data-rem]').inputValue()), 'guide removed while the sheet is open → back to the parents');
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.__toma.store.update('grp_skola', { kind: 'seniors' })); await page.waitForTimeout(200);
  await page.locator('[data-act=remind]').first().click(); await page.locator('.com-sheet').waitFor();
  expect(!/roditelja/.test(await page.locator('.com-sheet [data-hint]').innerText()), 'seniors / travelers: no "grupa roditelja" hint');
});

await t('messages (N3): a double tap on a send button opens the app once and logs once', { ...DESK }, async (page) => {
  await navSpy(page);
  await open(page);
  await page.locator('.com-sheet [data-share=whatsapp]').dblclick();
  await page.waitForTimeout(300);
  expect((await navLog(page)).length === 1 && (await comms(page)).length === 1, 'once: ' + (await navLog(page)).length + ' opened, ' + (await comms(page)).length + ' logged');
});

await t('messages: a phone with a share sheet gets "Podeli…" (the text shared is the edited one, marked PRIMER in the sample); Viber without a number copies the text first with a note; a desktop has no share button', { ...PHONE, hasTouch: true, isMobile: true }, async (page, ctx) => {
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => { window.__shared = []; navigator.share = async (d) => { window.__shared.push(d.text); }; });
  await navSpy(page); await open(page);
  const ta = page.locator('[data-rem]'); await ta.fill('Polazak 05:30 — Slavija'); 
  const share = page.locator('.rem-apps [data-share=native]'); await share.waitFor();
  expect(/Podeli/.test(await share.innerText()), 'the share button is there');
  await share.tap(); await page.waitForTimeout(300);
  const shared = await page.evaluate(() => window.__shared);
  expect(shared.length === 1 && shared[0] === 'PRIMER — Polazak 05:30 — Slavija', 'the edited text, marked: ' + JSON.stringify(shared));
  await page.waitForTimeout(1200); await page.locator('.rem-apps [data-share=viber]').tap(); await page.waitForTimeout(400);
  const cb = await page.evaluate(() => navigator.clipboard.readText().catch((e) => 'ERR ' + e.message)); expect(cb === 'PRIMER — Polazak 05:30 — Slavija', 'Viber without a number: the text is copied first: ' + cb);
  expect(/Tekst je kopiran/.test(await page.locator('.toast').first().innerText()), 'with the note');
});
await t('messages: no share button on a desktop (mouse) browser', { ...DESK }, async (page) => {
  await page.addInitScript(() => { navigator.share = async () => {}; });
  await open(page);
  expect(await page.locator('.rem-apps [data-share=native]').count() === 0, 'a desktop uses the app buttons and Kopiraj');
});
