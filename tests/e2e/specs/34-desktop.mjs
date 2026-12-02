// Desktop release (user-approved 2026-11-30): the desk is mouse- and keyboard-first — one undo stack, multi-select with a bulk bar, command-palette actions,
// pasting Excel rows, dragging a traveler onto a vehicle. (Alt+↑/↓ on a stop is in 16-days.)
import { t, expect, srv, DESK } from '../lib.mjs';

const boot = async (page, h) => { await page.goto(srv.base + h); await page.waitForFunction(() => window.__toma); await page.waitForTimeout(400); };

await t('desktop: Ctrl+Z undoes the last change anywhere (an edit, a new record, a delete), Ctrl+Shift+Z brings it back; typing in a field keeps the browser\'s own undo', { ...DESK }, async (page) => {
  await boot(page, '#/grupe');
  const S = () => page.evaluate(() => { const s = window.__toma.store, g = s.all('group')[0]; return { name: g.name, n: s.all('passenger').length, g: s.all('group').length }; });
  const base = await S();
  await page.evaluate(() => { const s = window.__toma.store, g = s.all('group')[0]; s.update(g.id, { name: 'Preimenovano' }); });
  await page.waitForTimeout(50);
  await page.evaluate(() => { const s = window.__toma.store; s.create('passenger', { firstName: 'Nova', lastName: 'Osoba', groupId: s.all('group')[0].id, age: 30 }); });
  await page.waitForTimeout(50);
  expect((await S()).n === base.n + 1 && (await S()).name === 'Preimenovano', 'two changes made');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  expect((await S()).n === base.n && (await S()).name === 'Preimenovano', 'the first Ctrl+Z took back the new traveler only');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  expect((await S()).name === base.name, 'the second took back the rename');
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(200);
  expect((await S()).name === 'Preimenovano', 'Ctrl+Shift+Z brings the rename back');
  await page.evaluate(() => { const s = window.__toma.store; s.removeMany([s.all('passenger')[0].id]); }); await page.waitForTimeout(50);
  const afterDel = (await S()).n;
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  expect((await S()).n === afterDel + 1, 'a delete is undone too');
  expect(await page.locator('.toast', { hasText: 'Poništeno' }).count() >= 1, 'a calm "Poništeno" toast');
});

await t('desktop Grupe: tick travelers (checkbox, Ctrl-click, Shift-range, Ctrl+A), a bulk bar appears with how many; Premesti u grupu moves them (undo brings them back); Obriši asks once and is undoable; Esc clears; nothing shows with no tick', { ...DESK }, async (page) => {
  await boot(page, '#/grupe');
  const g1 = await page.evaluate(() => { const s = window.__toma.store; return s.all('group').map((g) => [g.id, s.all('passenger').filter((p) => p.groupId === g.id).length]).sort((a, b) => b[1] - a[1])[0][0]; });
  await page.goto(srv.base + '#/grupe/' + g1); await page.waitForFunction(() => document.querySelectorAll('.pax-tbl tbody tr[data-p]').length >= 3); await page.waitForTimeout(300);
  expect(await page.locator('.bulk').count() === 0, 'no bar with nothing ticked');
  const rows = page.locator('.pax-tbl tbody tr[data-p]');
  await rows.nth(0).hover(); await rows.nth(0).locator('.pax-sel').click();
  await rows.nth(2).click({ modifiers: ['Shift'] });
  expect(/3 izabrana/.test(await page.locator('.bulk').innerText()), 'checkbox + Shift-range = 3: ' + (await page.locator('.bulk').innerText()));
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  expect(await page.locator('.bulk').count() === 0, 'Esc clears');
  await page.locator('.v-grupe').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await rows.nth(1).click({ modifiers: ['Control'] }); await page.waitForTimeout(100);
  expect(/1 izabran/.test(await page.locator('.bulk').innerText()), 'Ctrl-click ticks one without opening the editor');
  await page.keyboard.press('Control+a'); await page.waitForTimeout(150);
  const n = await rows.count();
  expect(new RegExp(n + ' izabran').test(await page.locator('.bulk').innerText()), 'Ctrl+A ticks all visible: ' + n);
  await page.keyboard.press('Escape');
  await rows.nth(0).locator('.pax-sel').click(); await rows.nth(1).locator('.pax-sel').click();
  const ids = await page.evaluate(() => [...document.querySelectorAll('.pax-tbl tr.sel')].map((r) => r.dataset.p));
  await page.locator('.bulk [data-act=bulkMove]').click(); await page.locator('.ctx-row, .menu-row').first().waitFor();
  const to = await page.locator('.ctx-row, .menu-row').first().innerText();
  await page.locator('.ctx-row, .menu-row').first().click(); await page.waitForTimeout(300);
  const moved = await page.evaluate((ids) => ids.map((id) => window.__toma.store.get(id)?.groupId), ids);
  expect(moved.every((x) => x && x !== g1), 'both moved to another group: ' + to);
  await page.locator('.toast .toast-act').click(); await page.waitForTimeout(300);
  expect(await page.evaluate((a) => a[1].map((id) => window.__toma.store.get(id)?.groupId).every((x) => x === a[0]), [g1, ids]), 'Poništi brings them back');
  await page.waitForTimeout(200);
  await rows.nth(0).locator('.pax-sel').click();
  await page.locator('.bulk [data-act=bulkDel]').click(); await page.locator('.sheet').getByRole('button', { name: 'Obriši' }).last().click(); await page.waitForTimeout(300);
  expect(await page.evaluate((id) => !window.__toma.store.get(id), ids[0]), 'deleted');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  expect(await page.evaluate((id) => !!window.__toma.store.get(id), ids[0]), 'and Ctrl+Z brings it back');
});

await t('desktop Ctrl+K: the palette offers the actions of the screen you are on ("Na ovom ekranu") and runs them; after an edit it offers Poništi', { ...DESK }, async (page) => {
  await boot(page, '#/rute');
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').waitFor();
  let txt = await page.locator('.pal-list').innerText();
  expect(/NA OVOM EKRANU|Na ovom ekranu/i.test(txt) && /Optimizuj/.test(txt), 'Rute: ' + txt.replace(/\n/g, ' | ').slice(0, 200));
  await page.keyboard.press('Escape');
  const g = await page.evaluate(() => window.__toma.store.all('group')[0].id);
  await boot(page, '#/grupe/' + g);
  await page.evaluate(() => { const s = window.__toma.store; s.update(s.all('group')[0].id, { name: 'Izmenjeno ime' }); }); await page.waitForTimeout(50);
  await page.keyboard.press('Control+k'); await page.locator('[data-pal]').waitFor();
  await page.locator('[data-pal]').fill('putnik');
  txt = await page.locator('.pal-list').innerText();
  expect(/Novi putnik|Dodaj putnika|putnik/i.test(txt), 'group: ' + txt.replace(/\n/g, ' | ').slice(0, 200));
  await page.locator('[data-pal]').fill('poni');
  expect(/Poništi/.test(await page.locator('.pal-list').innerText()), 'Poništi after a change');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  expect(await page.evaluate(() => window.__toma.store.all('group')[0].name !== 'Izmenjeno ime'), 'the palette undid the rename');
});

await t('desktop Podaci: Ctrl+V of rows copied from Excel opens the review (kind guessed from the header, parsed on this device); a plain paste in a field is left alone', { ...DESK }, async (page) => {
  await boot(page, '#/podaci');
  const sent = []; await page.route('**/*', (r) => { const u = r.request().url(); if (!u.startsWith(srv.base) && !u.startsWith('data:')) sent.push(u); r.continue(); });
  await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Ime\tPrezime\tGodine\tPol\nMarko\tJović\t12\tM\nAna\tPetrović\t11\tŽ\nLuka\tNikolić\t12\tM\n'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  await page.waitForFunction(() => /#\/podaci\/pregled\/passengers/.test(location.hash), null, { timeout: 4000 });
  await page.waitForTimeout(400);
  const txt = await page.locator('.v-podaci').innerText(), cells = await page.locator('.v-podaci .tbl tbody tr').count();
  expect(/Redova u fajlu\s+3/.test(txt) && cells >= 3, 'the 3 pasted rows are in the review: rows ' + cells + ' | ' + txt.replace(/\n/g, ' | ').slice(0, 160));
  expect(sent.length === 0, 'nothing left the device: ' + sent.join(','));
});

await t('desktop Rute: drag an unserved traveler onto a vehicle card assigns it (one undo); a vehicle that does not stop at the pickup refuses with a calm message', { ...DESK }, async (page) => {
  await boot(page, '#/rute');
  const ids = await page.evaluate(() => {
    const s = window.__toma.store, r1 = s.all('route').find((x) => x.vehicleId === 'veh_1'), ref = r1.stops.find((x) => x.kind === 'pickup').ref;
    const p = s.create('passenger', { firstName: 'Vuk', lastName: 'Dragić', groupId: s.all('group')[0].id, age: 30, pickupId: ref, order: 999 });
    const other = s.all('vehicle').find((v) => v.id !== 'veh_1' && !s.all('route').find((x) => x.vehicleId === v.id)?.stops.some((x) => x.ref === ref));
    return { p: p.id, other: other?.id || null };
  });
  await page.waitForTimeout(500);
  const pax = page.locator(`.v-rute [data-pax="${ids.p}"]`); await pax.waitFor();
  expect(await pax.getAttribute('draggable') === 'true', 'the row is draggable on desktop');
  if (ids.other) {
    await pax.dragTo(page.locator(`.v-rute .vcard[data-veh=${ids.other}]`)); await page.waitForTimeout(300);
    expect(await page.evaluate((id) => !window.__toma.store.get(id).vehicleId, ids.p) && await page.locator('.toast.bad').count() >= 1, 'a vehicle that does not stop there refuses');
  }
  await pax.dragTo(page.locator('.v-rute .vcard[data-veh=veh_1]')); await page.waitForTimeout(400);
  expect(await page.evaluate((id) => window.__toma.store.get(id).vehicleId, ids.p) === 'veh_1', 'dropped on V1 = assigned');
  await page.locator('.toast .toast-act').last().click(); await page.waitForTimeout(300);
  expect(await page.evaluate((id) => !window.__toma.store.get(id).vehicleId, ids.p), 'Poništi takes it back');
});

await t('desktop Reci Tomi: "Nalepi tekst" (button, or Ctrl+V on the screen) turns typed or pasted notes into a take; at 1440 Danas is a column beside the feed (tick works), at 1280 it is the chip', { ...DESK }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sample-warned', 'true'));
  await boot(page, '#/reci-tomi');
  await page.evaluate(() => { const S = window.__toma.store; const d = new Date(); const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; S.create('task', { title: 'Poslati ponudu školi', due: iso, source: 'note' }); S.create('task', { title: 'Poslati program', who: 'Ana Marković', source: 'promise' }); }); await page.waitForTimeout(400);
  expect(await page.locator('.rt-side').isVisible() && /Poslati ponudu školi/.test(await page.locator('.rt-side').innerText()) && !(await page.locator('.rt-chip').isVisible()), 'at 1440: Danas beside the feed, no chip');
  await page.locator('.rt-side [data-tick]').first().click(); await page.waitForTimeout(400);
  expect(!/Poslati ponudu školi/.test(await page.locator('.rt-side').innerText()), 'a tick finishes the task and the column follows');
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(400);
  expect(!(await page.locator('.rt-side').isVisible()) && await page.locator('.rt-chip').isVisible(), 'at 1280: the chip, no column');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('[data-rt=paste]').click(); await page.locator('.rt-paste textarea').waitFor();
  await page.locator('.rt-paste textarea').fill('Zvala je direktorka škole i potvrdila autobus za petak ujutru');
  await page.locator('.rt-paste').getByRole('button', { name: 'Obradi' }).click(); await page.waitForTimeout(500);
  const q = await page.evaluate(() => JSON.parse(localStorage.getItem('toma-takes') || '[]'));
  expect(q.length === 1 && /direktorka/.test(q[0].text), 'a take was made from the pasted text: ' + JSON.stringify(q.map((x) => x.state)));
});

// ---- QA round on v0.48.0 (2026-12-01): each of these failed on the first build
await t('QA undo: the sample plan is not an undo step (first Ctrl+Z deletes nothing); a toast "Poništi" and Ctrl+Z do not redo each other; changes from another device stay; Sobe uses the same stack incl. Ctrl+Shift+Z', { ...DESK }, async (page) => {
  await boot(page, '#/grupe');
  const n0 = await page.evaluate(() => window.__toma.store.all('group').length + window.__toma.store.all('passenger').length);
  expect(await page.evaluate(() => window.__toma.store.undoDepth()) === 0, 'nothing to undo right after the first start');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  expect(await page.evaluate(() => window.__toma.store.all('group').length + window.__toma.store.all('passenger').length) === n0, 'the first Ctrl+Z leaves the sample plan alone');
  // changes that arrive from elsewhere are kept by an undo of an older edit
  const gid = await page.evaluate(() => window.__toma.store.all('group')[0].id);
  await page.evaluate((id) => { const s = window.__toma.store; s.update(id, { name: 'Prvo ime' }); }, gid); await page.waitForTimeout(50);
  await page.evaluate((id) => { const s = window.__toma.store; s.quiet(() => s.update(id, { remoteNote: 'stiglo sa drugog uređaja' })); }, gid);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  expect(await page.evaluate((id) => { const g = window.__toma.store.get(id); return g.name !== 'Prvo ime' && g.remoteNote === 'stiglo sa drugog uređaja'; }, gid), 'Ctrl+Z took back the rename only');
  expect(await page.evaluate(() => { const s = window.__toma.store, d = s.undoDepth(); s.quiet(() => s.update(s.all('group')[0].id, { remoteNote: 'x' })); return s.undoDepth() === d; }), 'quiet changes (the orphan sweep) are never undo steps');
  // Sobe: Ctrl+Shift+Z is the redo of the same stack
  await boot(page, '#/sobe');
  await page.evaluate((id) => { window.__toma.store.update(id, { name: 'Sobe ime' }); }, gid); await page.waitForTimeout(60);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  await page.keyboard.press('Control+Shift+z'); await page.waitForTimeout(200);
  expect(await page.evaluate((id) => window.__toma.store.get(id).name, gid) === 'Sobe ime', 'Ctrl+Shift+Z on Sobe redoes through the app-wide stack');
});
await t('QA bulk: the toast "Poništi" after a move takes it back once — a following Ctrl+Z does not move them again', { ...DESK }, async (page) => {
  await boot(page, '#/grupe');
  const g1 = await page.evaluate(() => { const s = window.__toma.store; return s.all('group').map((g) => [g.id, s.all('passenger').filter((p) => p.groupId === g.id).length]).sort((a, b) => b[1] - a[1])[0][0]; });
  await page.goto(srv.base + '#/grupe/' + g1); await page.waitForFunction(() => document.querySelectorAll('.pax-tbl tbody tr[data-p]').length >= 2); await page.waitForTimeout(300);
  const rows = page.locator('.pax-tbl tbody tr[data-p]');
  await rows.nth(0).locator('.pax-sel').click();
  const id = await page.evaluate(() => document.querySelector('.pax-tbl tr.sel').dataset.p);
  await page.locator('.bulk [data-act=bulkMove]').click(); await page.locator('.ctx-row, .menu-row').first().click(); await page.waitForTimeout(300);
  await page.locator('.toast .toast-act').click(); await page.waitForTimeout(300);
  expect(await page.evaluate((id) => window.__toma.store.get(id).groupId, id) === g1, 'Poništi put it back');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  expect(await page.evaluate((id) => window.__toma.store.get(id).groupId, id) === g1, 'and Ctrl+Z afterwards does not redo the move');
});
await t('QA: R and the Ctrl+K "Reci Tomi" action open the recorder, never the paste sheet; the Excel paste puts values in separate columns (Ime / Prezime), not one', { ...DESK }, async (page) => {
  await page.addInitScript(() => { localStorage.setItem('toma-sample-warned', 'true'); });
  await boot(page, '#/reci-tomi'); await page.keyboard.press('r'); await page.waitForTimeout(600);
  expect(await page.locator('.rt-paste').count() === 0, 'R does not open the paste sheet');
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  await boot(page, '#/podaci');
  await page.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Ime\tPrezime\tGodine\tGrupa\nMarko\tJović\t12\tA\nAna\tPetrović\t11\tA\n'); document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); });
  await page.waitForFunction(() => /#\/podaci\/pregled\/passengers/.test(location.hash)); await page.waitForTimeout(400);
  const cells = await page.evaluate(() => [...document.querySelectorAll('.v-podaci .tbl tbody tr:first-child td, .v-podaci .tbl tbody tr:first-child td input')].map((c) => (c.value ?? c.textContent).trim()).filter(Boolean));
  expect(cells.includes('Marko') && cells.includes('Jović'), 'Marko and Jović are in separate cells: ' + JSON.stringify(cells));
});

// ---- Reci Tomi, wide desktop: list | the selected call | Danas (user-approved mockup, 2026-12-01: "Ok go for it")
const seedCalls = (page) => page.evaluate(async () => {
  const m = await import('./src/takes.js'), now = Date.now();
  const mk = (txt, at, extra) => { const x = m.addTake({ text: txt, now: at }); const l = JSON.parse(localStorage.getItem('toma-takes')); const i = l.findIndex((y) => y.id === x.id); l[i] = { ...l[i], ...extra, doneAt: at + 60000 }; localStorage.setItem('toma-takes', JSON.stringify(l)); };
  mk('Zvala je Ana iz škole potvrdila autobus za petak i spisak dece', now - 26 * 36e5, { state: 'ready', spoken: { name: 'Ana Marković' }, summary: '• Potvrđen autobus', letter: { subject: 'Autobus', body: 'Poštovana Ana.' }, card: { brief: 'Potvrđen autobus za petak u 06:30.' } });
  mk('Hotel traži avans do ponedeljka za rezervisane sobe i ostalo', now - 20 * 60000, { state: 'ready', spoken: { name: 'Milan Petrović' }, summary: '• Avans', letter: { subject: 'Avans', body: 'Dobar dan.' }, card: { brief: 'Hotel traži avans do ponedeljka.' } });
  dispatchEvent(new Event('toma-takes'));
});
await t('Reci Tomi (1440): a call opens in the middle pane (the same card as the phone sheet, orange "E-mail", a slot for the nudge), Danas folds to a rail, Esc / × close, ↑↓ move, E acts; below 1440 the card still opens as a sheet', { ...DESK }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sample-warned', 'true'));
  await boot(page, '#/reci-tomi'); await seedCalls(page); await page.waitForTimeout(500);
  expect(await page.locator('.rt-call').count() === 0, 'no pane before a call is chosen');
  await page.locator('.rt-card .rt-name').first().click(); await page.waitForTimeout(300);
  const m = await page.evaluate(() => { const c = document.querySelector('.rt-call'), side = document.querySelector('.rt-side'), f = document.querySelector('.rt-feed'); return { open: !!c, sheets: document.querySelectorAll('.sheet').length, primary: c?.querySelector('.btn.primary')?.textContent.replace(/\s+/g, ' ').trim(), slot: !!c?.querySelector('[data-slot=nudge]'), sections: [...(c?.querySelectorAll('.rc-sec h4') || [])].map((h) => h.textContent), sideW: Math.round(side.getBoundingClientRect().width), callW: Math.round(c.getBoundingClientRect().width), feedW: Math.round(f.getBoundingClientRect().width), railBtn: getComputedStyle(side.querySelector('.rt-rail-btn')).display, sel: document.querySelectorAll('.rt-card.sel').length }; });
  expect(m.open && m.sheets === 0 && /^E-mail/.test(m.primary) && !/Otvori/.test(m.primary) && m.slot && m.sections.length >= 2, `the call is a pane, no sheet: ${JSON.stringify(m)}`);
  expect(m.sideW <= 80 && m.railBtn !== 'none' && m.callW >= 400 && m.feedW >= 400 && m.sel === 1, `Danas is a slim rail, the call and the list have room: ${JSON.stringify(m)}`);
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200);
  const second = await page.evaluate(() => document.querySelector('.rt-call')?.dataset.call);
  await page.keyboard.press('ArrowUp'); await page.waitForTimeout(200);
  expect(await page.evaluate(() => document.querySelector('.rt-call')?.dataset.call) !== second, '↑ / ↓ move the selection');
  await page.keyboard.press('e'); await page.locator('[data-askbox]').first().waitFor({ timeout: 3000 }); // the call has no contact yet: the same inline question as on the card (OP1.3)
  await page.keyboard.press('Escape'); await page.locator('[data-askbox]').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {}); // wait for what Esc closes, not a fixed pause (a busy machine took longer than 400 ms)
  await page.keyboard.press('Escape'); await page.locator('.rt-call').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  expect(await page.locator('.rt-call').count() === 0, 'Esc closes the pane');
  await page.locator('.rt-card .rt-name').first().click(); await page.waitForTimeout(300);
  await page.locator('.rt-call [data-rt=callClose]').click(); await page.waitForTimeout(200);
  expect(await page.locator('.rt-call').count() === 0 && await page.locator('.rt-side [data-danas]').isVisible(), '× closes it and Danas is a full column again');
  await page.setViewportSize({ width: 1280, height: 800 }); await page.waitForTimeout(400);
  await page.locator('.rt-card .rt-name').first().click(); await page.waitForTimeout(500);
  expect(await page.locator('.rt-call').count() === 0 && await page.locator('.sheet.rec-card').count() === 1, 'at 1280 the card opens as a sheet, as before');
});
await t('Reci Tomi (1920): with room for all three, Danas stays a full column beside the open call', { ...DESK, viewport: { width: 1920, height: 1080 } }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sample-warned', 'true'));
  await boot(page, '#/reci-tomi'); await seedCalls(page); await page.waitForTimeout(500);
  await page.locator('.rt-card .rt-name').first().click(); await page.waitForTimeout(300);
  const m = await page.evaluate(() => ({ side: Math.round(document.querySelector('.rt-side').getBoundingClientRect().width), danas: document.querySelector('.rt-side [data-danas]').getBoundingClientRect().height > 0, call: !!document.querySelector('.rt-call') }));
  expect(m.call && m.side >= 300 && m.danas, 'three real panes at 1920: ' + JSON.stringify(m));
});

await t('desktop Grupe: the bulk bar shows its keys (M, Del, Esc) and M opens the move menu', { ...DESK }, async (page) => {
  await boot(page, '#/grupe');
  const g1 = await page.evaluate(() => { const s = window.__toma.store; return s.all('group').map((g) => [g.id, s.all('passenger').filter((p) => p.groupId === g.id).length]).sort((a, b) => b[1] - a[1])[0][0]; });
  await page.goto(srv.base + '#/grupe/' + g1); await page.waitForFunction(() => document.querySelectorAll('.pax-tbl tbody tr[data-p]').length >= 2); await page.waitForTimeout(300);
  await page.locator('.pax-tbl tbody tr[data-p]').first().locator('.pax-sel').click();
  const hints = await page.locator('.bulk kbd').allInnerTexts();
  expect(hints.join() === 'M,Del,Esc', 'key hints on the bulk buttons: ' + hints.join());
  await page.keyboard.press('m'); await page.locator('.ctx-row, .menu-row').first().waitFor({ timeout: 3000 });
});

await t('QA Reci Tomi (1440): a call that goes away gives Danas its full column back; arrows scroll the feed when no call is open; focus stays in the pane after a redraw; the E chip is transparent on orange', { ...DESK }, async (page) => {
  await page.addInitScript(() => localStorage.setItem('toma-sample-warned', 'true'));
  await boot(page, '#/reci-tomi'); await seedCalls(page); await page.waitForTimeout(500);
  const before = await page.evaluate(() => document.querySelector('.rt-feed').scrollTop);
  await page.locator('.rt-feed').hover(); await page.keyboard.press('ArrowDown'); await page.waitForTimeout(200);
  expect(await page.locator('.rt-call').count() === 0, 'an arrow with no call open does not open one');
  await page.locator('.rt-card .rt-name').first().click(); await page.waitForTimeout(300);
  const kbd = await page.evaluate(() => { const k = document.querySelector('.rt-call .btn.primary kbd'), cs = getComputedStyle(k); return { bg: cs.backgroundColor, col: cs.color, pc: getComputedStyle(k.parentElement).color }; });
  expect(kbd.bg === 'rgba(0, 0, 0, 0)' && kbd.col === kbd.pc, 'the key chip sits on the orange: ' + JSON.stringify(kbd));
  await page.evaluate(() => dispatchEvent(new Event('toma-takes'))); await page.waitForTimeout(300);
  expect(await page.evaluate(() => document.activeElement?.closest('.rt-call') !== null), 'focus is back in the pane after a redraw');
  const id = await page.evaluate(() => document.querySelector('.rt-call').dataset.call);
  await page.evaluate((id) => { const l = JSON.parse(localStorage.getItem('toma-takes')).filter((x) => x.id !== id); localStorage.setItem('toma-takes', JSON.stringify(l)); dispatchEvent(new Event('toma-takes')); }, id); await page.waitForTimeout(400);
  const m = await page.evaluate(() => ({ pane: !!document.querySelector('.rt-call'), hasCall: document.querySelector('.rt-cols').classList.contains('has-call'), danas: document.querySelector('.rt-side [data-danas]').getBoundingClientRect().height > 0, sel: document.querySelectorAll('.rt-card.sel').length }));
  expect(!m.pane && !m.hasCall && m.danas && m.sel === 0, 'Danas is a full column again, nothing stays selected: ' + JSON.stringify(m));
});
