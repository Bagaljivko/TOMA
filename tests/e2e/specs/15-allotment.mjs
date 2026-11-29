// Room allotments (plan 6.3): Sobe › hotel — how many rooms of each type the hotel holds before room numbers exist,
// rooms without a number that take guests as usual, and typing the numbers in when the hotel sends them.
/* eslint-disable no-unused-vars */
import { t, expect, srv, DESK, PHONE } from '../lib.mjs';

const KOSA = 'htl_kosa'; // sample: doubles, triples, quads — no singles
const open = async (page) => {
  await page.addInitScript((h) => { localStorage.setItem('toma-rm-hotel', JSON.stringify(h)); }, KOSA);
  await page.goto(srv.base + '#/sobe'); await page.waitForFunction(() => window.__toma?.store.all('room').length);
};
const state = (page) => page.evaluate((h) => {
  const S = window.__toma.store, rooms = S.all('room', (r) => r.hotelId === h);
  return { rooms: rooms.length, blank: rooms.filter((r) => !String(r.number || '').trim()).map((r) => ({ id: r.id, slot: r.slot, beds: r.beds, floor: r.floor, kind: S.get(r.typeId)?.kind })), types: S.all('roomType', (x) => x.hotelId === h).map((x) => ({ kind: x.kind, allot: x.allot })), hotel: { st: S.get(h).allotStatus, opt: S.get(h).optionUntil } };
}, KOSA);

await t('allotment (6.3) on a phone: type the rooms the hotel holds → rooms without a number appear and take guests; numbers typed in later keep the guests', { ...PHONE }, async (page) => {
  await open(page);
  const before = await state(page);
  expect(before.blank.length === 0 && before.types.every((x) => x.allot == null), 'sample starts with numbered rooms and no typed allotment');
  await page.locator('[data-act=hotelInfo]').tap();
  const hs = page.locator('.hotel-sheet'); await hs.waitFor();
  expect(await hs.locator('.al table tbody tr[data-type]').count() === 3, 'one row per room type');
  expect(await hs.locator('[data-al-tag]').count() === 0, 'no status until the planner types an allotment');
  await hs.locator('.sheet-f .btn.primary').tap();
  const sh = page.locator('.al-sheet'); await sh.waitFor();
  const dbl0 = Number(await sh.locator('.al-row[data-beds="2"] .al-n').inputValue());
  const kp0 = (await sh.locator('.al-kpis b').allInnerTexts()).map(Number);
  expect(kp0[0] === before.rooms && kp0[2] > 0, 'sheet starts from the rooms that exist: ' + kp0);
  // touch targets: steppers, count, footer
  const small = await sh.evaluate((s) => [...s.querySelectorAll('.al-b, .al-n, .al-date, .sheet-f .btn, .seg button')].map((x) => x.getBoundingClientRect()).filter((r) => r.height < 39.5 || r.width < 39.5).length);
  const tiny = await sh.evaluate((s) => [...s.querySelectorAll('.al-b, .al-n, .sheet-f .btn')].map((x) => x.getBoundingClientRect()).filter((r) => r.height < 43.5).length);
  const tiny2 = await sh.evaluate((s) => [...s.querySelectorAll('.al-st .seg button, .al-date')].map((x) => x.getBoundingClientRect()).filter((r) => r.height < 43.5).length);
  expect(small === 0 && tiny === 0 && tiny2 === 0, `touch targets: ${small} under 40, ${tiny} steppers/buttons under 44, ${tiny2} status/date under 44`);
  const cut = await sh.evaluate((s) => [...s.querySelectorAll('.al-st .al-l small, label.al-row .al-l small')].filter((x) => x.scrollWidth > x.clientWidth + 1).length);
  expect(cut === 0, 'the hints beside the status and the option date are not cut off (designer)');
  for (let i = 0; i < 2; i++) await sh.locator('.al-row[data-beds="2"] [data-step="1"]').tap();
  await sh.locator('.al-row[data-beds="1"] .al-n').fill('2');
  const kp1 = (await sh.locator('.al-kpis b').allInnerTexts()).map(Number);
  expect(kp1[0] === kp0[0] + 4 && kp1[1] === kp0[1] + 2 * 2 + 2, 'totals follow the counts: ' + kp1);
  expect(await sh.locator('.al-row[data-beds="1"] [data-step="-1"]').isEnabled() && Number(await sh.locator('.al-row[data-beds="2"] .al-n').inputValue()) === dbl0 + 2, 'steppers work');
  await sh.locator('[data-seg=alst] [data-v=asked]').tap();
  await sh.locator('[data-option]').fill('2026-11-20');
  await sh.locator('.sheet-f .btn.primary').tap();
  await sh.waitFor({ state: 'detached' });
  const a = await state(page);
  expect(a.rooms === before.rooms + 4 && a.blank.length === 4, 'four rooms without a number were added: ' + JSON.stringify(a.blank));
  expect(JSON.stringify(a.blank.filter((r) => r.kind === 'double').map((r) => r.slot)) === '[1,2]' && a.blank.filter((r) => r.kind === 'single').length === 2, 'named in line per type');
  expect(a.hotel.st === 'asked' && a.hotel.opt === '2026-11-20' && a.types.find((x) => x.kind === 'double').allot === dbl0 + 2 && a.types.find((x) => x.kind === 'single').allot === 2, 'status, option date and counts saved: ' + JSON.stringify(a.hotel));
  // the board: its own section, rooms called by type
  const wait = page.locator('.floor[data-floor=wait]');
  await wait.scrollIntoViewIfNeeded();
  expect((await wait.locator('h3').innerText()).toLowerCase().includes('čekaju broj') && await wait.locator('.room').count() === 4, 'section "Čekaju broj sobe" with the four rooms');
  expect((await wait.locator('.room-h b').allInnerTexts()).join('|') === 'Jednokrevetna 1|Jednokrevetna 2|Dvokrevetna 1|Dvokrevetna 2' || (await wait.locator('.room-h b').allInnerTexts()).sort().join('|') === 'Dvokrevetna 1|Dvokrevetna 2|Jednokrevetna 1|Jednokrevetna 2', 'names: ' + (await wait.locator('.room-h b').allInnerTexts()));
  const ttl = await wait.locator('.room-h b').first().evaluate((b) => { const cs = getComputedStyle(b), num = getComputedStyle(document.querySelector('.floor:not([data-floor=wait]) .room-h b')); return { same: cs.fontFamily === num.fontFamily, fits: b.scrollWidth <= b.clientWidth + 1, oneLine: b.getBoundingClientRect().height < 30 }; });
  expect(!ttl.same && ttl.oneLine, 'a room waiting for its number is titled like a name (text font, one line), not like a number (designer): ' + JSON.stringify(ttl));
  // a guest goes in like in any room; lists call the room by its name
  const guest = await page.evaluate(async ({ h, rid }) => {
    const S = window.__toma.store, D = await import('./src/docs.js');
    const p = S.all('passenger').find((x) => S.get(x.groupId)?.hotelId === h && x.roomId);
    S.update(p.id, { roomId: rid });
    const r = D.rooming(h, { db: S });
    return { id: p.id, name: `${p.firstName} ${p.lastName}`, row: r.rows.find((x) => x[2] === `${p.firstName} ${p.lastName}`) };
  }, { h: KOSA, rid: a.blank.find((r) => r.kind === 'double' && r.slot === 1).id });
  expect(guest.row?.[0] === 'Dvokrevetna 1', 'rooming list: ' + JSON.stringify(guest.row));
  await page.waitForFunction(() => document.querySelector('.floor[data-floor=wait] .pchip'));
  // hotel sheet again: requested, option date, numbers still missing
  await page.locator('[data-act=hotelInfo]').tap(); await hs.waitFor();
  expect(/traženo · opcija do 20\. nov/i.test(await hs.locator('[data-al-tag]').innerText()), 'tag: ' + await hs.locator('[data-al-tag]').innerText());
  expect((await hs.locator('.al thead th').nth(1).innerText()).replace(/­/g, '').toLowerCase() === 'traženo', 'column says Traženo until the hotel confirms');
  const nums = hs.locator('[data-act=allotNumbers]');
  expect((await nums.innerText()).includes(`4 od ${a.rooms} soba još nema broj`), 'numbers row: ' + await nums.innerText());
  expect((await nums.boundingBox()).height >= 44, 'the numbers row is a full touch target');
  await nums.tap();
  const ns = page.locator('.al-numbers'); await ns.waitFor();
  expect(await ns.locator('[data-room]').count() === 4, 'only the rooms without a number are listed first');
  expect((await ns.locator(`[data-room="${a.blank.find((r) => r.kind === 'double' && r.slot === 1).id}"]`).innerText()).includes(guest.name.split(' ')[1]), 'who is in the room is shown');
  // a number the hotel already uses is refused
  const taken = await page.evaluate((h) => window.__toma.store.all('room', (r) => r.hotelId === h && r.number)[0].number, KOSA);
  await ns.locator('[data-paste]').fill(`${taken}, 512; 513\n514`);
  await ns.locator('[data-act=fill]').tap();
  expect((await ns.locator('.al-num').evaluateAll((l) => l.map((x) => x.value))).join(',') === `${taken},512,513,514`, 'list written in order');
  await ns.locator('.sheet-f .btn.primary').tap();
  await page.waitForFunction(() => document.querySelectorAll('.al-numbers .al-num.bad').length === 1);
  expect((await state(page)).blank.length === 4, 'nothing saved while a number is double');
  await ns.locator('.al-num').first().fill('511');
  await ns.locator('.sheet-f .btn.primary').tap();
  await ns.waitFor({ state: 'detached' });
  const z = await state(page);
  expect(z.blank.length === 0 && z.rooms === a.rooms, 'every room has a number now');
  const after = await page.evaluate(({ pid }) => { const S = window.__toma.store, r = S.get(S.get(pid).roomId); return { number: r.number, floor: r.floor }; }, { pid: guest.id });
  expect(['512', '513', '514', '511'].includes(after.number) && after.floor === 5, 'the guest stayed in the room; floor read from the number: ' + JSON.stringify(after));
  expect(await page.locator('.floor[data-floor=wait]').count() === 0, 'the waiting section is gone');
});

await t('allotment (6.3): more rooms in use than the hotel holds → red cells and a neutral note; rooms with guests are never removed; suggestion and the request for the hotel', { ...DESK }, async (page, ctx) => {
  await page.addInitScript(() => { window.__tomaNavSpy = (u) => { (window.__navLog ||= []).push(u); }; });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  const card = page.locator('[data-slot=left] .al');
  const used = Number(await card.locator('tr[data-type=rty_kosa_3] [data-c=used]').innerText()), had = Number(await card.locator('tr[data-type=rty_kosa_3] [data-c=held]').innerText());
  expect(used >= 2 && had > used, `sample: triples ${used} in use of ${had}`);
  await card.locator('[data-act=allotEdit]').click();
  const sh = page.locator('.al-sheet'); await sh.waitFor();
  // suggestion from who travels
  const sug = sh.locator('[data-sug]');
  expect(await sug.count() === 1 && /\d+ × /.test(await sug.innerText()), 'a suggestion is offered');
  await sug.locator('[data-act=applySug]').click();
  expect(await sh.locator('[data-sug]').count() === 0, 'applied: the note is gone');
  const fit = await page.evaluate((h) => { const S = window.__toma.store; return S.all('passenger', (p) => S.get(p.groupId)?.hotelId === h).length; }, KOSA);
  const kp = (await sh.locator('.al-kpis b').allInnerTexts()).map(Number);
  expect(kp[1] >= fit && kp[2] === fit && await sh.locator('[data-short]').count() === 0, 'the suggestion has a bed for everyone: ' + kp);
  // now fewer triples than are in use
  await sh.locator('.al-row[data-beds="3"] .al-n').fill(String(used - 1));
  await sh.locator('.al-row[data-beds="2"] .al-n').fill('12'); await sh.locator('.al-row[data-beds="4"] .al-n').fill('6');
  // the request for the hotel: counts only
  await sh.getByRole('button', { name: 'Pošalji upit hotelu' }).click();
  await page.locator('.ctx-row', { hasText: 'Kopiraj' }).click();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  const names = await page.evaluate(() => window.__toma.store.all('passenger').map((p) => p.lastName));
  expect(clip.includes(`${used - 1} × Trokrevetna`) && clip.includes('12 × Dvokrevetna') && /Upit za sobe — Hotel Borova Kosa/.test(clip), 'request text: ' + clip.slice(0, 160));
  expect(!names.some((n) => n.length > 3 && clip.includes(n)), 'no traveler names in the request');
  await sh.getByRole('button', { name: 'Pošalji upit hotelu' }).click();
  await page.locator('.ctx-row', { hasText: 'E-pošta' }).click();
  expect(decodeURIComponent((await page.evaluate(() => window.__navLog || [])).at(-1) || '').startsWith('mailto:'), 'e-mail prepared');
  await sh.locator('[data-seg=alst] [data-v=confirmed]').click();
  await sh.locator('.sheet-f .btn.primary').click();
  await sh.waitFor({ state: 'detached' });
  const row = card.locator('tr[data-type=rty_kosa_3]');
  await page.waitForFunction((n) => document.querySelector('[data-slot=left] tr[data-type=rty_kosa_3] [data-c=held]')?.textContent === String(n), used - 1);
  expect(await row.locator('[data-c=used]').innerText() === String(used) && (await row.locator('[data-c=free]').innerText()) === '−1', 'every room with guests stayed: ' + await row.innerText());
  expect(await row.locator('td.bad').count() === 2, 'the two cells are red');
  const note = card.locator('.note.al-over');
  expect(await note.count() === 1 && (await note.innerText()).includes('Trokrevetna'), 'the note names the type');
  const look = await note.evaluate((n) => { const cs = getComputedStyle(n), probe = document.createElement('p'); probe.className = 'note'; n.after(probe); const neutral = getComputedStyle(probe).backgroundColor; probe.remove(); return { bg: cs.backgroundColor, neutral, icon: getComputedStyle(n.querySelector('.ic')).color, text: cs.color }; });
  expect(look.bg === look.neutral && look.icon !== look.text, 'neutral banner, only the icon carries the colour: ' + JSON.stringify(look));
  expect((await page.evaluate((h) => window.__toma.store.all('room', (r) => r.hotelId === h && r.typeId === 'rty_kosa_3').length, KOSA)) === used, 'empty triples were removed, used ones kept');
  expect(/potvrđeno/.test(await card.locator('[data-al-tag]').innerText()), 'status tag');
});

for (const [name, vp] of [['tablet 1024×768', { width: 1024, height: 768 }], ['desktop 1440×900', { width: 1440, height: 900 }]]) {
  await t(`allotment (6.3) layout, ${name}, dark: the four-column table fits the side pane (also at its narrowest), the chosen status reads`, { viewport: vp, colorScheme: 'dark' }, async (page) => {
    await page.addInitScript(() => { localStorage.setItem('toma-theme', JSON.stringify('dark')); localStorage.setItem('toma-pane-rooms-left', '200'); });
    await open(page);
    await page.evaluate((h) => { const S = window.__toma.store; S.update(h, { allotStatus: 'confirmed', optionUntil: '2026-11-20' }); S.update('rty_kosa_3', { allot: 1 }); }, KOSA);
    await page.waitForFunction(() => document.querySelector('[data-slot=left] [data-al-tag]'));
    const m = await page.evaluate(() => { const c = document.querySelector('[data-slot=left] .al'), tb = c.querySelector('table'), pane = document.querySelector('[data-pane=left]'); return { pane: pane.getBoundingClientRect().width, card: c.clientWidth, table: tb.scrollWidth, right: tb.querySelector('th:last-child').getBoundingClientRect().right, cardRight: c.getBoundingClientRect().right, scroll: pane.querySelector('.pane-scroll').scrollWidth - pane.querySelector('.pane-scroll').clientWidth }; });
    expect(m.pane >= 309.5, 'a narrower saved width is brought up to the minimum: ' + m.pane);
    expect(m.table <= m.card + 1 && m.right <= m.cardRight + 1 && m.scroll <= 1, 'table fits: ' + JSON.stringify(m));
    await page.locator('[data-slot=left] [data-act=allotEdit]').click();
    const sh = page.locator('.al-sheet'); await sh.waitFor();
    const seg = await sh.locator('[data-seg=alst]').evaluate((s) => { const on = getComputedStyle(s.querySelector('.on')), off = getComputedStyle(s.querySelector('button:not(.on)')); return { on: on.boxShadow, off: off.boxShadow, onC: on.color, offC: off.color }; });
    expect(seg.on !== seg.off && seg.on !== 'none' && seg.onC !== seg.offC, 'chosen status stands out in dark: ' + JSON.stringify(seg));
    const out = await sh.evaluate((s) => [...s.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().right > s.getBoundingClientRect().right + 1).length);
    expect(out === 0, 'nothing sticks out of the sheet');
  });
}
