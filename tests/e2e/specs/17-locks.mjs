// Optimizer locks (plan 6.6): a vehicle's travelers and stop order can be locked — Optimizuj plans around them — and the
// earliest start is a trip setting instead of a fixed 05:00.
/* eslint-disable no-unused-vars */
import { sheetsSettled } from '../lib.mjs';
import { t, expect, srv, DESK, PHONE, settle } from '../lib.mjs';

const ready = async (page, hash = '#/rute') => { await page.goto(srv.base + hash); await page.waitForFunction(() => window.__toma?.store.all('route').length); await page.waitForFunction((rute) => document.querySelector(rute ? '.v-rute .vcard' : '[data-health]'), hash.startsWith('#/rute')); };
const snap = (page, veh) => page.evaluate((v) => { const S = window.__toma.store, r = S.all('route').find((x) => x.vehicleId === v); return { stops: r ? r.stops.map((s) => s.kind[0] + s.ref).join(',') : '', start: r?.start || '', pax: S.all('passenger', (p) => p.vehicleId === v).map((p) => p.id).sort().join(',') }; }, veh);
const proposal = (page) => page.evaluate(async () => { const O = await import('./src/optimize.js'); const pr = O.propose(); return { routes: pr.res.routes.map((r) => ({ v: r.vehicleId, start: r.start, stops: r.stops.map((s) => s.kind[0] + s.ref).join(','), locked: r.locked || '', late: !!r.late })), locked: pr.res.locked, late: pr.res.late, lost: pr.res.orderLost, moved: pr.moved, unserved: pr.res.unserved.length, pax: Object.fromEntries([...pr.res.assign]) }; });

await t('locks (6.6): a locked vehicle keeps its travelers and its route through Optimizuj — proposal, apply and undo; the rest is planned around it', { ...DESK }, async (page) => {
  await ready(page);
  const left = page.locator('.v-rute [data-slot=left]');
  const free = await proposal(page);
  const v1 = await snap(page, 'veh_1');
  expect(free.routes.find((r) => r.v === 'veh_1')?.stops !== v1.stops || Object.entries(free.pax).some(([id, v]) => v1.pax.includes(id) && v !== 'veh_1') || !free.routes.some((r) => r.v === 'veh_1'), 'sample: left alone, Optimizuj changes V1 (its travelers or its route)');
  // lock from the button on the card
  await left.locator('[data-lock=veh_1]').click();
  const sh = page.locator('.sheet-back:not(.out) .lk-sheet'); await sh.waitFor();
  expect((await sh.locator('.sheet-ttl').innerText()).includes('Setra') && await sh.locator('.lk-row').count() === 2, 'two things to lock, for this vehicle');
  await sh.locator('.lk-row').nth(0).click(); await sh.locator('.lk-row').nth(1).click();
  await sh.getByRole('button', { name: 'Gotovo' }).click(); await sh.waitFor({ state: 'detached' });
  await left.locator('.vcard[data-veh=veh_1] [data-lock-tag=all]').waitFor();
  expect((await left.locator('.vcard[data-veh=veh_1] [data-lock-tag]').innerText()).trim() === 'zaključano' && await left.locator('[data-lock=veh_1][aria-pressed=true]').count() === 1, 'the card says it is locked');
  const pr = await proposal(page);
  const mine = pr.routes.find((r) => r.v === 'veh_1');
  expect(mine && mine.locked === 'all' && mine.stops === v1.stops && /^\d\d:\d\d$/.test(mine.start), 'V1 is in the proposal with its stops exactly as they are (its start follows the trip\'s times): ' + JSON.stringify(mine));
  expect(v1.pax.split(',').every((id) => pr.pax[id] === 'veh_1') && Object.entries(pr.pax).filter(([, v]) => v === 'veh_1').length === v1.pax.split(',').length, 'nobody leaves V1 and nobody new is put in it');
  expect(pr.unserved === 0 && pr.locked === 1, 'everyone else still gets a seat: ' + JSON.stringify({ unserved: pr.unserved, locked: pr.locked }));
  // in the panel, then apply and undo
  await page.locator('.v-rute [data-act=optimize]').click();
  const panel = page.locator('.sheet-back:not(.out) .opt-panel'); await panel.waitFor();
  expect((await panel.locator('[data-opt-locked]').innerText()).includes('1 vozilo je zaključano') && await panel.locator('.opt-list [data-lock-tag=all]').count() === 1, 'the proposal says what it was built around');
  expect(/polazak od 05:00, dolazak do 11:00/.test(await panel.innerText()), 'and from which times: ' + (await panel.locator('.hint').first().innerText()));
  await panel.getByRole('button', { name: 'Primeni' }).click();
  await page.waitForFunction(() => window.__toma.store.all('passenger').every((p) => p.vehicleId));
  const applied = await snap(page, 'veh_1');
  expect(applied.stops === v1.stops && applied.pax === v1.pax && applied.start === mine.start, 'applied: V1\'s stops and travelers untouched');
  await page.locator('.toast').getByRole('button', { name: 'Poništi' }).click();
  await page.waitForFunction(() => window.__toma.store.all('passenger').some((p) => !p.vehicleId));
  expect(JSON.stringify(await snap(page, 'veh_1')) === JSON.stringify(v1) && await page.evaluate(() => window.__toma.store.get('veh_1').lockPax === true), 'undo: the plan is back (start time too), the lock stays');
  // travelers locked, order not: the same people, the order worked out again
  await page.evaluate(() => { const S = window.__toma.store, r = S.all('route').find((x) => x.vehicleId === 'veh_1'), st = [...r.stops]; [st[0], st[1]] = [st[1], st[0]]; S.update(r.id, { stops: st }); S.update('veh_1', { lockOrder: false }); });
  await left.locator('.vcard[data-veh=veh_1] [data-lock-tag=pax]').waitFor();
  const pp = await proposal(page), again = pp.routes.find((r) => r.v === 'veh_1');
  await page.evaluate(() => { const S = window.__toma.store, r = S.all('route').find((x) => x.vehicleId === 'veh_1'), st = [...r.stops]; [st[0], st[1]] = [st[1], st[0]]; S.update(r.id, { stops: st }); }); // swap back
  const same = (await proposal(page)).routes.find((r) => r.v === 'veh_1');
  expect(again.locked === 'pax' && again.stops === same.stops && again.stops.endsWith(v1.stops.split(',').at(-1)) && v1.pax.split(',').every((id) => pp.pax[id] === 'veh_1'), 'the order is worked out again whatever it was (' + again.stops + ' / ' + same.stops + '), the travelers stay');
  // unlock all from the sheet
  await left.locator('[data-lock=veh_1]').click(); await sh.waitFor();
  await sh.getByRole('button', { name: 'Otključaj sve' }).click(); await sh.waitFor({ state: 'detached' });
  await page.waitForFunction(() => !document.querySelector('.v-rute [data-slot=left] .vcard[data-veh=veh_1] [data-lock-tag]'));
  expect(await page.evaluate(() => { const v = window.__toma.store.get('veh_1'); return !v.lockPax && !v.lockOrder; }), 'unlocked');
  // the menu has it too; the return day has no locks
  await left.locator('.vcard[data-veh=veh_2]').click({ button: 'right' });
  expect(await page.locator('.ctx .ctx-row', { hasText: 'Zaključavanje' }).count() === 1, 'also in the vehicle menu');
  await page.keyboard.press('Escape');
  await page.locator('.v-rute [data-day="2"]').click();
  await left.locator('[data-act=makeReturn]').click(); await left.locator('.vcard[data-veh]').first().waitFor();
  expect(await left.locator('[data-lock]').count() === 0, 'no lock buttons on the return day (Optimizuj works on the departure)');
});

await t('locks (6.6): a locked stop order survives Optimizuj; when the vehicle no longer drives those stops the proposal says so', { ...DESK }, async (page) => {
  await ready(page);
  // one bus, three pickup places: left alone the solver orders them north → south; the planner wants the school first
  const setup = await page.evaluate(async () => {
    const S = window.__toma.store, O = await import('./src/optimize.js');
    const keep = S.all('vehicle').sort((a, b) => b.seats - a.seats)[0];
    for (const v of S.all('vehicle')) if (v.id !== keep.id) S.update(v.id, { seats: 0 });
    const pax = S.all('passenger'), g = S.all('group')[0], places = [...new Set(pax.map((p) => p.pickupId))].filter((id) => Number.isFinite(S.get(id)?.lat)).slice(0, 3);
    S.updateMany(pax.map((p, i) => [p.id, i < 30 ? { pickupId: places[i % 3], groupId: g.id, familyId: '', vehicleId: null } : { pickupId: null, vehicleId: null }]));
    O.apply(O.propose());
    const r = S.all('route').find((x) => x.vehicleId === keep.id);
    return { v: keep.id, stops: r.stops.map((s) => s.kind[0] + s.ref), route: r.id };
  });
  const picks = setup.stops.filter((s) => s[0] === 'p');
  expect(picks.length === 3, 'three pickups on one bus: ' + setup.stops);
  const mineOrder = [picks[2], picks[0], picks[1]];
  await page.evaluate(({ id, order }) => { const S = window.__toma.store, r = S.get(id), by = new Map(r.stops.map((s) => [s.kind[0] + s.ref, s])); S.update(id, { stops: [...order.map((k) => by.get(k)), ...r.stops.filter((s) => s.kind !== 'pickup')] }); }, { id: setup.route, order: mineOrder });
  const loose = (await proposal(page)).routes.find((r) => r.v === setup.v).stops.split(',').filter((s) => s[0] === 'p');
  expect(loose.join() === picks.join(), 'without a lock Optimizuj puts the stops back in its own order: ' + loose);
  await page.evaluate((v) => window.__toma.store.update(v, { lockOrder: true }), setup.v);
  await page.locator(`.v-rute [data-slot=left] .vcard[data-veh="${setup.v}"] [data-lock-tag=order]`).waitFor();
  const kept = (await proposal(page)).routes.find((r) => r.v === setup.v);
  expect(kept.locked === 'order' && kept.stops.split(',').filter((s) => s[0] === 'p').join() === mineOrder.join(), 'with the order locked it stays as arranged: ' + kept.stops);
  // a traveler at a new place: the old stops keep their order, the new one is slotted in, everyone has a seat
  const extra = await page.evaluate(() => { const S = window.__toma.store, used = new Set(S.all('passenger').map((p) => p.pickupId)), pl = S.all('place', (x) => x.kind !== 'rest' && Number.isFinite(x.lat) && !used.has(x.id))[0], p = S.all('passenger', (x) => !x.pickupId)[0]; S.update(p.id, { pickupId: pl.id, groupId: S.all('group')[0].id }); return 'p' + pl.id; });
  const more = await proposal(page), mr = more.routes.find((r) => r.v === setup.v).stops.split(',').filter((s) => s[0] === 'p');
  const seated = (pr) => page.evaluate((pax) => window.__toma.store.all('passenger', (p) => p.pickupId).every((p) => pax[p.id]), pr.pax); // the test left the other travelers without a pickup place on purpose
  expect(mr.includes(extra) && mr.filter((s) => s !== extra).join() === mineOrder.join() && await seated(more), 'a new stop is added without disturbing the order, everyone with a pickup place has a seat: ' + JSON.stringify({ mr, mineOrder, extra }));
  // the bus loses its seats, another vehicle takes over: the order cannot follow, and the proposal says so
  await page.evaluate((v) => { const S = window.__toma.store, other = S.all('vehicle').find((x) => x.id !== v); S.update(other.id, { seats: 60 }); S.update(v, { seats: 4 }); }, setup.v);
  const lost = await proposal(page);
  expect(lost.lost.includes(setup.v) && await seated(lost), 'order lost is reported, nobody loses a seat over it: ' + JSON.stringify(lost.lost));
  await page.locator('.v-rute [data-act=optimize]').click();
  expect((await page.locator('.sheet-back:not(.out) .opt-panel [data-opt-orderlost]').innerText()).includes('redosled nije mogao'), 'and shown in the panel');
});

await t('locks (6.6): earliest start is a trip setting — no vehicle leaves before it, late arrivals are named', { ...DESK }, async (page) => {
  await ready(page, '#/pregled');
  await page.evaluate(async () => (await import('./src/views/trip.js')).tripSheet());
  const f = page.locator('.trip-sheet'); await f.waitFor();
  expect(await f.locator('[data-f=startFrom]').inputValue() === '05:00', 'starts at 05:00, as before');
  const order = await f.evaluate((s) => { const a = s.querySelector('[data-fld=startFrom]').getBoundingClientRect(), b = s.querySelector('[data-fld=arriveBy]').getBoundingClientRect(); return Math.abs(a.top - b.top) < 4 && a.left < b.left; });
  expect(order, 'next to the latest arrival');
  await f.locator('[data-f=startFrom]').fill('07:00');
  await f.getByRole('button', { name: 'Sačuvaj' }).click(); await f.waitFor({ state: 'detached' });
  const pr = await proposal(page);
  expect(pr.routes.every((r) => r.start >= '07:00') && pr.late > 0, 'nobody before 07:00; the held-back ones arrive late: ' + pr.routes.map((r) => r.start));
  await ready(page);
  await page.locator('.v-rute [data-act=optimize]').click();
  const panel = page.locator('.sheet-back:not(.out) .opt-panel'); await panel.waitFor();
  expect(/polazak od 07:00/.test(await panel.innerText()) && /stiž\S* posle 11:00/.test(await panel.locator('[data-opt-late]').innerText()), 'the panel says it: ' + await panel.locator('[data-opt-late]').innerText());
});

await t('locks (6.6) on a phone, dark: the lock button is a 44 px target beside the card, the sheet rows are full-width switches, "on" reads in dark', { ...PHONE, colorScheme: 'dark' }, async (page) => {
  await page.addInitScript(() => { localStorage.setItem('toma-theme', JSON.stringify('dark')); });
  await page.goto(srv.base + '#/rute'); await page.waitForFunction(() => window.__toma?.store.all('route').length);
  await page.locator('.psheet [data-tab=vehicles]').tap();
  await page.evaluate(() => { document.querySelector('.psheet').dataset.snap = 'full'; });
  const btn = page.locator('.psheet [data-lock=veh_1]'); await btn.waitFor(); await settle(page);
  const m = await page.evaluate(() => { const b = document.querySelector('.psheet [data-lock=veh_1]').getBoundingClientRect(), c = document.querySelector('.psheet .vcard[data-veh=veh_1]').getBoundingClientRect(); return { w: b.width, h: b.height, beside: b.left >= c.right - 1, inView: b.right <= innerWidth + 1, nested: !!document.querySelector('.psheet .vcard [data-lock]') }; });
  expect(m.w >= 43.5 && m.h >= 43.5 && m.beside && m.inView && !m.nested, 'lock button: ' + JSON.stringify(m));
  await btn.tap();
  const sh = page.locator('.sheet-back:not(.out) .lk-sheet'); await sh.waitFor();
  const rows = await sh.locator('.lk-row').evaluateAll((l) => l.map((x) => ({ h: x.getBoundingClientRect().height, label: x.tagName === 'LABEL' })));
  expect(rows.length === 2 && rows.every((r) => r.h >= 44 && r.label), 'each row is one big label: ' + JSON.stringify(rows));
  await sh.locator('.lk-row').nth(0).tap();
  await page.waitForFunction(() => window.__toma.store.get('veh_1').lockPax === true);
  await page.waitForTimeout(400); // the track's colour slides to "on"
  const sw = await sh.evaluate((s) => { const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map(Number).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }; const on = s.querySelector('[data-lk=pax] + .switch'), a = lum(getComputedStyle(on).backgroundColor), k = lum(getComputedStyle(on, '::after').backgroundColor); return (Math.max(a, k) + 0.05) / (Math.min(a, k) + 0.05); });
  expect(sw >= 3, 'the knob stands out from the track when on, in dark (designer): contrast ' + sw.toFixed(1));
  await sh.getByRole('button', { name: 'Gotovo' }).tap();
  await page.locator('.psheet .vcard[data-veh=veh_1] [data-lock-tag=pax]').waitFor();
  const fit = await page.evaluate(() => [...document.querySelectorAll('.psheet .vrow *')].filter((x) => x.getBoundingClientRect().right > innerWidth + 1).length);
  expect(fit === 0, 'nothing spills on the phone');
});

await t('QA (6.6 review): what a lock leaves wrong is said in the proposal — a traveler whose stop is not on the locked route, a locked vehicle that is too full, a family split by a lock', { ...DESK }, async (page) => {
  await ready(page);
  // both locks on V1, then one of its travelers gets a pickup place that is not on its route
  const moved = await page.evaluate(() => { const S = window.__toma.store, r = S.all('route').find((x) => x.vehicleId === 'veh_1'), on = new Set(r.stops.map((s) => s.ref)); S.update('veh_1', { lockPax: true, lockOrder: true });
    const p = S.all('passenger', (x) => x.vehicleId === 'veh_1' && !x.familyId)[0], other = S.all('place', (x) => x.kind !== 'rest' && Number.isFinite(x.lat) && !on.has(x.id))[0]; S.update(p.id, { pickupId: other.id }); return p.id; });
  let pr = await page.evaluate(async () => { const O = await import('./src/optimize.js'); const x = O.propose(); return { issues: x.res.issues, pax: Object.fromEntries([...x.res.assign]) }; });
  expect(pr.issues.some((i) => i.kind === 'noStop' && i.v === 'veh_1' && i.n === 1) && pr.pax[moved] === 'veh_1', 'one traveler of the locked vehicle has no stop on its route: ' + JSON.stringify(pr.issues));
  await page.locator('.v-rute [data-act=optimize]').click();
  expect((await page.locator('.sheet-back:not(.out) .opt-panel [data-opt-issue=noStop]').innerText()).includes('nije na ruti'), 'said in the panel');
  await page.keyboard.press('Escape');
  // travelers locked only, and more of them than seats: the route is kept (the solver would have dropped a stop), and it is said
  const over = await page.evaluate(async () => {
    const S = window.__toma.store, O = await import('./src/optimize.js');
    S.update('veh_1', { lockOrder: false }); const v = S.get('veh_1'), extra = S.all('passenger', (x) => x.vehicleId && x.vehicleId !== 'veh_1').slice(0, v.seats + 3 - S.all('passenger', (x) => x.vehicleId === 'veh_1').length);
    S.updateMany(extra.map((p) => [p.id, { vehicleId: 'veh_1' }]));
    const cur = S.all('route').find((x) => x.vehicleId === 'veh_1').stops.map((s) => s.ref).join(), x = O.propose(), mine = x.res.routes.find((r) => r.vehicleId === 'veh_1');
    return { cur, got: mine.stops.map((s) => s.ref).join(), issues: x.res.issues, load: mine.load, seats: v.seats };
  });
  expect(over.got === over.cur && over.issues.some((i) => i.kind === 'over' && i.n === over.load && i.seats === over.seats) && over.load > over.seats, 'too full: stops kept, said: ' + JSON.stringify(over.issues));
  // a family with one member inside the locked vehicle and the rest outside
  const fam = await page.evaluate(async () => {
    const S = window.__toma.store, O = await import('./src/optimize.js');
    const all = S.all('passenger', (p) => p.familyId), byFam = new Map(); for (const p of all) byFam.set(p.familyId, [...(byFam.get(p.familyId) || []), p]);
    const members = [...byFam.values()].find((m) => m.length > 1 && m.every((p) => p.vehicleId && p.vehicleId !== 'veh_1')); // a family wholly outside the locked vehicle
    S.update(members[0].id, { vehicleId: 'veh_1' });
    return { n: members.length, issues: O.propose().res.issues };
  });
  expect(fam.n > 1 && fam.issues.some((i) => i.kind === 'family' && i.n >= 1), 'a split family is said: ' + JSON.stringify(fam.issues));
});

await t('QA (6.6 review): new trip times are a change too — Optimizuj does not answer "already fine"; a locked route\'s start follows them; a bad pair of times is refused; the import shortcut opens the proposal from any day', { ...DESK }, async (page) => {
  await ready(page);
  await page.evaluate(async () => { const O = await import('./src/optimize.js'); window.__toma.store.update('veh_1', { lockPax: true, lockOrder: true }); O.apply(O.propose()); });
  await page.locator('.v-rute [data-act=optimize]').click();
  await page.locator('.toast', { hasText: /optimal|najbolj|već/i }).waitFor();
  expect(await page.locator('.sheet-back:not(.out) .opt-panel').count() === 0, 'nothing changed: the short answer');
  const before = await page.evaluate(() => Object.fromEntries(window.__toma.store.all('route').map((r) => [r.vehicleId, r.start])));
  // trip details: an impossible pair is refused, a later earliest start is saved
  await page.evaluate(async () => (await import('./src/views/trip.js')).tripSheet());
  const f = page.locator('.trip-sheet'); await f.waitFor();
  await f.locator('[data-f=startFrom]').fill('12:00'); await f.getByRole('button', { name: 'Sačuvaj' }).click();
  expect((await f.locator('[data-fld=startFrom] .fld-err').innerText()).includes('pre dolaska') && await page.evaluate(() => window.__toma.store.all('plan')[0].startFrom !== '12:00'), 'earliest start after the arrival time is refused');
  await f.locator('[data-f=startFrom]').fill('07:30'); await f.getByRole('button', { name: 'Sačuvaj' }).click(); await f.waitFor({ state: 'detached' });
  await page.locator('.v-rute [data-act=optimize]').click();
  const panel = page.locator('.sheet-back:not(.out) .opt-panel'); await panel.waitFor();
  expect(await panel.locator('[data-opt-late]').count() === 1, 'the proposal opens and names the late arrivals');
  await panel.getByRole('button', { name: 'Primeni' }).click();
  await page.waitForFunction(() => window.__toma.store.all('route').every((r) => r.start >= '07:30'));
  const after = await page.evaluate(() => Object.fromEntries(window.__toma.store.all('route').map((r) => [r.vehicleId, r.start])));
  expect(before.veh_1 < '07:30' && after.veh_1 === '07:30', `the fully locked V1 also leaves no earlier than allowed: ${before.veh_1} → ${after.veh_1}`);
  // the shortcut used after an import, with another day open last
  await page.locator('.v-rute [data-day="2"]').click();
  await page.locator('.v-rute [data-slot=left] [data-dy=back]').waitFor();
  await page.evaluate(() => { const S = window.__toma.store; S.update(S.all('plan')[0].id, { startFrom: '05:00' }); });
  await sheetsSettled(page); // the applied proposal's sheet steps back in history ~80 ms later: an address change before that is undone (flaky: stayed on Rute)
  await page.goto(srv.base + '#/pregled'); await page.locator('[data-health]').waitFor();
  await page.goto(srv.base + '#/rute?o=1');
  await page.locator('.sheet-back:not(.out) .opt-panel').waitFor();
  expect((await page.locator('.v-rute .dy-seg button.on').getAttribute('data-kind')) === 'out', 'the proposal opens on the departure day');
});
