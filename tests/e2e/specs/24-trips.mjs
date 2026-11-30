// Several trips + archive (N9). Migration first: a real older build's data opens as ONE trip, nothing rewritten; then the
// second trip, the archive lock, the trips page on every screen size, and two devices (plus an older one) on one Drive.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, devices, ROOT, APP_DIR, DESK, PHONE, serve, createFakeDrive, installDrive, deviceInit, mkdtempSync, tmpdir, join, execSync } from '../lib.mjs';
import { gzipSync } from 'node:zlib';

function oldBuild(commit) {
  const dir = mkdtempSync(join(tmpdir(), `toma-${commit}-`));
  execSync(`git archive ${commit} | tar -x -C ${dir}`, { cwd: ROOT, shell: '/bin/bash' });
  return dir;
}
async function updateTo(page, server) {
  server.dir = APP_DIR;
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await page.locator('#updateBar:not([hidden])').waitFor({ timeout: 10000 });
  await page.evaluate(() => { window.__old = 1; });
  await page.locator('#updateBar button').click();
  await page.waitForFunction(() => !window.__old && window.__toma, null, { timeout: 10000 });
}
const S = (p, fn, arg) => p.evaluate(`(${fn.toString()})(window.__toma.store, ${JSON.stringify(arg ?? null)})`);
const snap = (p) => S(p, (s) => Object.fromEntries(s.dump().filter((r) => !r.deleted).map((r) => [r.id, r.rev])));

await t('update from a real older build (v0.24.0, one trip, every newer record type): opens as ONE trip, no record rewritten, then a second trip beside it (N9)', { ...PHONE }, async (page, ctx) => {
  const old = await serve(oldBuild('9dec2df')), errs = [];
  const c = await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'allow' });
  await c.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.stack.split('\n').slice(0, 3).join(' < ')));
  await p.goto(old.base + '#/pregled');
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 10000 });
  await p.evaluate(() => localStorage.setItem('toma-demo', 'false'));
  await p.reload(); await p.waitForTimeout(800);
  const ids = await p.evaluate(async () => { // the planner's data as the OLD build wrote it: most records without planId, the newer types of other sessions
    const S = await import('./src/store.js');
    const plan = S.all('plan')[0]; S.update(plan.id, { name: 'Banja Koviljača — maj', date: '2027-05-14', returnDate: '2027-05-16', startFrom: '06:30', currency: 'EUR' });
    const g = S.create('group', { name: 'Penzioneri', kind: 'seniors', planId: plan.id, price: 120 });
    const a = S.create('passenger', { firstName: 'Mira', lastName: 'Jović', age: 71, groupId: g.id, price: 0 });
    const v = S.create('vehicle', { name: 'Autobus 1', seats: 50, lockPax: true, lockOrder: true });
    const r = S.create('route', { vehicleId: v.id, planId: plan.id, start: 380, stops: [] });
    const h = S.create('hotel', { name: 'Hotel Drina', address: 'Banja Koviljača bb', lat: 44.5, lng: 19.1, phone: '+381 15 111 222', contact: 'Recepcija', checkIn: '14:00', checkOut: '11:00', allotStatus: 'confirmed', optionUntil: '2027-04-01' });
    const rt = S.create('roomType', { hotelId: h.id, name: 'Dvokrevetna', beds: 2, allot: 6 });
    const rm = S.create('room', { hotelId: h.id, typeId: rt.id, beds: 2, slot: 1 });
    const pay = S.create('payment', { paxId: a.id, groupId: g.id, amount: 40, kind: 'pay' });
    const leg = S.create('leg', { planId: plan.id, vehicleId: v.id });
    const note = S.create('note', { groupId: g.id, text: 'Poziv' }), task = S.create('task', { groupId: g.id, text: 'Pozvati' });
    const com = S.create('comm', { groupId: g.id, kind: 'dayBefore' }), sta = S.create('status', { vehicleId: v.id, kind: 'left' });
    await S.flushed();
    return { plan: plan.id, g: g.id, a: a.id, v: v.id, pay: pay.id };
  });
  expect(errs.length === 0, 'old build runs cleanly: ' + errs.join(' | '));
  const before = await p.evaluate(() => Object.fromEntries(window.__toma ? [] : [])); // (the old build has no test hook)
  const oldSnap = await p.evaluate(async () => { const S = await import('./src/store.js'); return Object.fromEntries(S.dump().filter((r) => !r.deleted).map((r) => [r.id, r.rev])); });
  const types = ['group', 'passenger', 'vehicle', 'route', 'hotel', 'roomType', 'room', 'payment', 'leg', 'note', 'task', 'comm', 'status'];
  const oldCounts = await p.evaluate(async (types) => { const S = await import('./src/store.js'); return Object.fromEntries(types.map((ty) => [ty, S.all(ty).length])); }, types);
  await updateTo(p, old);
  const after = await snap(p);
  for (const [id, rev] of Object.entries(oldSnap)) expect(after[id] === rev, 'record not rewritten by the update: ' + id);
  const extra = Object.keys(after).filter((id) => !(id in oldSnap));
  expect(extra.every((id) => id.startsWith('dev_')), 'only the device record is new: ' + extra.join(','));
  const st = await S(p, (s, o) => ({ trips: s.trips().map((x) => x.id), cur: s.currentTripId(), plan: s.all('plan').map((x) => x.name), counts: Object.fromEntries(o.types.map((ty) => [ty, s.all(ty).length])), home: s.get(o.plan).order }), { types, plan: ids.plan });
  expect(st.trips.length === 1 && st.cur === ids.plan, 'one trip, the old plan: ' + JSON.stringify(st.trips));
  expect(JSON.stringify(st.counts) === JSON.stringify(oldCounts), 'every screen sees what it saw before: ' + JSON.stringify(st.counts) + ' vs ' + JSON.stringify(oldCounts));
  expect(errs.length === 0, 'no errors after the update: ' + errs.join(' | '));
  for (const [h, sel] of [['#/pregled', '.dash-hero'], ['#/grupe', '.v-grupe .vh h1'], ['#/rute', '.v-rute .vh h1'], ['#/sobe', '.v-sobe .vh h1'], ['#/putovanja', '.trip-card']]) { await p.evaluate((h) => { location.hash = h; }, h); await p.locator(sel).first().waitFor({ timeout: 6000 }).catch(() => { throw new Error('after update, screen broken: ' + h); }); }

  // a second trip, through the screen
  expect(await p.locator('.trip-card').count() === 1, 'the trips page lists the one trip');
  await p.locator('[data-act=new]').click();
  await p.locator('[data-n=name]').fill('Zlatibor — jun');
  await p.locator('[data-new=blank]').click();
  await p.waitForFunction(() => window.__toma.store.trips().length === 2 && window.__toma.store.all('plan')[0]?.name === 'Zlatibor — jun');
  const two = await S(p, (s, o) => { const n = s.all('plan')[0], h = s.get(o.plan); return { groups: s.all('group').length, pax: s.all('passenger').length, veh: s.all('vehicle').length, order: [h.order ?? 0, n.order], trip: n.trip, homeRev: h.rev === o.rev, all: s.allTrips('group').length }; }, { plan: ids.plan, rev: oldSnap[ids.plan] });
  expect(two.groups === 0 && two.pax === 0 && two.veh === 0, 'the new trip is empty: ' + JSON.stringify(two));
  expect(two.order[1] > two.order[0] && two.trip === 1 && two.all === 1, 'ordered after the home trip (an older build keeps showing the home trip), marked: ' + JSON.stringify(two));
  // work in the second trip; then what an OLDER build writes into it (no planId) still lands in it, by its parent
  const g2 = await S(p, (s) => { const g = s.create('group', { name: 'Seminar' }); s.create('passenger', { firstName: 'Ana', lastName: 'K', groupId: g.id }); s.applyRemote([{ id: 'pax_fromold', type: 'passenger', firstName: 'Old', groupId: g.id, rev: '9999999999999999:0000:oldone' }]); return g.id; });
  expect(await S(p, (s) => s.all('passenger').length) === 2, 'a traveler an older build added to a group of this trip belongs to this trip');
  expect(await S(p, (s, id) => s.get(id).planId === s.currentTripId(), g2), 'new records carry the trip');
  await S(p, (s, id) => s.setTrip(id), ids.plan);
  const home = await S(p, (s) => ({ g: s.all('group').map((x) => x.name), pax: s.all('passenger').length, pay: s.all('payment').length }));
  expect(home.g.join() === 'Penzioneri' && home.pax === 1 && home.pay === 1, 'the home trip is exactly as before: ' + JSON.stringify(home));

  // archive: read-only except money / notes / tasks / logs
  await S(p, (s, id) => s.setArchived(id, true), ids.plan);
  const lock = await S(p, (s, o) => {
    const ro = []; s.events.addEventListener('readonly', () => ro.push(1));
    const g = s.create('group', { name: 'Ne sme' }); const u = s.update(o.g, { name: 'Promena' }); s.remove(o.a);
    const batch = s.updateMany([[o.g, { name: 'x' }], [o.v, { name: 'y' }]]);
    const pay = s.create('payment', { paxId: o.a, groupId: o.g, amount: 10 }), nt = s.create('note', { groupId: o.g, text: 'posle' });
    return { grp: !!s.get(g.id), name: s.get(o.g).name, pax: !!s.get(o.a), batch: batch.length, pay: !!s.get(pay.id), note: !!s.get(nt.id), ro: ro.length, plan: s.update(o.plan, { name: 'Preimenovano' }) };
  }, { g: ids.g, a: ids.a, v: ids.v, plan: ids.plan });
  expect(!lock.grp && lock.name === 'Penzioneri' && lock.pax && lock.batch === 0 && lock.ro >= 4, 'structure refused (a whole batch too), the screen is told: ' + JSON.stringify(lock));
  expect(lock.pay && lock.note, 'payments and notes still work in an archived trip');
  expect(await S(p, (s, id) => s.get(id).name, ids.plan) === 'Banja Koviljača — maj', 'the archived trip cannot be renamed');
  await p.evaluate(() => { location.hash = '#/pregled'; });
  await p.locator('#tripBar [data-restore]').waitFor();
  await p.locator('#tripBar [data-restore]').click();
  await p.waitForFunction(() => !document.getElementById('tripBar') && !window.__toma.store.currentTrip().archived);
  expect(await S(p, (s) => !!s.create('group', { name: 'Opet može' }).id && s.all('group').length === 2), 'restored: editable again');
  expect(errs.length === 0, 'no errors: ' + errs.join(' | '));
  await c.close(); old.close();
});

await t('trips page: phone / tablet / desktop, light and dark — nothing overflows, the buttons are 44 px, archive and delete work', { ...DESK }, async () => {
  for (const [name, o] of [['phone', { ...PHONE }], ['tablet', { viewport: { width: 1024, height: 768 } }], ['desktop', { ...DESK }]]) for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ ...o, serviceWorkers: 'block', colorScheme: scheme });
    await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
    const page = await ctx.newPage();
    await page.goto(srv.base + '#/putovanja'); await page.waitForFunction(() => window.__toma);
    await S(page, (s) => { s.startTrip({ name: 'Veoma dugačak naziv putovanja koji mora da stane u karticu na telefonu', date: '2027-01-10', returnDate: '2027-01-12' }); s.startTrip({ name: 'Stara ekskurzija', date: '2020-03-01', returnDate: '2020-03-02' }); });
    await page.waitForFunction(() => document.querySelectorAll('.trip-card').length === 3);
    const m = await page.evaluate(() => ({ over: document.documentElement.scrollWidth > innerWidth + 1, small: [...document.querySelectorAll('.trip-card .btn, .trip-card .icon-btn, .trip-suggest .linkbtn')].filter((b) => b.getBoundingClientRect().height < 43).map((b) => b.className + ':' + Math.round(b.getBoundingClientRect().height) + 'x' + Math.round(b.getBoundingClientRect().width)), sug: document.querySelectorAll('.trip-suggest').length }));
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/trips-${name}-${scheme}.png` });
    expect(!m.over, `${name} ${scheme}: horizontal overflow`);
    expect(name !== 'phone' || m.small.length === 0, `${name} ${scheme}: touch targets under 44 px: ${m.small}`);
    expect(m.sug === 1, 'the finished trip suggests the archive: ' + m.sug + ' ' + await page.locator('.trips').innerText());
    if (name === 'desktop' && scheme === 'light') {
      await page.locator('.trip-suggest .linkbtn').click();
      await page.waitForFunction(() => window.__toma.store.trips().filter((p) => p.archived).length === 1);
      await page.locator('.sec-h', { hasText: 'Arhiva' }).waitFor({ timeout: 4000 }); // archived trip listed under Arhiva
      const row = page.locator('.trip-card', { hasText: 'Stara ekskurzija' });
      await row.locator('[data-act=more]').click();
      await page.getByRole('button', { name: /Obriši putovanje/ }).click().catch(async () => { await page.getByText('Obriši putovanje').first().click(); });
      const dlg = page.locator('.sheet').last();
      await dlg.locator('[data-del]').fill('nešto drugo'); await dlg.getByRole('button', { name: 'Obriši zauvek' }).click();
      expect(await page.evaluate(() => window.__toma.store.trips().length) === 3, 'wrong name: nothing deleted');
      await dlg.locator('[data-del]').fill('Stara ekskurzija'); await dlg.getByRole('button', { name: 'Obriši zauvek' }).click();
      await page.waitForFunction(() => window.__toma.store.trips().length === 2);
    }
    await ctx.close();
  }
});

const mkDevice = async (d, dev, opts = {}) => {
  const ctx = await browser.newContext({ ...(opts.ctx || DESK), serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev); await ctx.addInitScript(deviceInit(dev));
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(dev + ': ' + e.message));
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma, null, { timeout: 10000 });
  return { ctx, page, errs };
};
const waitSync = async (p) => { await p.waitForTimeout(250); await p.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && i.status === 'synced' && !i.pending && !i.busy; }, null, { timeout: 20000 }); };
const syncNow = (p) => p.evaluate(() => window.__toma.syncNow());

await t('sync: trips travel as ordinary records — the other device sees both, looks at its own, the archive reaches it; an older device blocks a new trip until it is updated', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await mkDevice(d, 'tripA'); await waitSync(A.page);
  await S(A.page, (s) => { const g = s.create('group', { name: 'Grupa 1' }); s.startTrip({ name: 'Druga tura' }); s.create('group', { name: 'Grupa 2' }); });
  await waitSync(A.page);
  const B = await mkDevice(d, 'tripB'); await waitSync(B.page); await syncNow(B.page);
  const b = await S(B.page, (s) => ({ trips: s.trips().map((p) => p.name), cur: s.all('plan')[0]?.name, groups: s.all('group').map((g) => g.name), every: s.allTrips('group').length }));
  expect(b.trips.length === 2 && b.every === 2 && b.groups.length === 1, 'B has both trips, looks at one: ' + JSON.stringify(b));
  const other = await S(B.page, (s) => { const o = s.trips().find((p) => p.id !== s.currentTripId()); s.setTrip(o.id); return s.all('group').map((g) => g.name); });
  expect(other.length === 1, 'the other trip holds its own group: ' + other);
  expect(await S(A.page, (s) => s.all('plan')[0].name) === 'Druga tura', 'A still looks at its own trip (device-only choice)');
  const file = d.read('tripA');
  expect(file.v === 1 && file.app === 'toma' && file.records.some((r) => r.type === 'device'), 'the file format is unchanged; the device announces its version as a record');
  // archive on A reaches B
  const tid = await S(A.page, (s) => s.currentTripId());
  await S(A.page, (s, id) => s.setArchived(id, true), tid);
  await waitSync(A.page); await syncNow(B.page);
  expect(await S(B.page, (s, id) => s.get(id).archived === true, tid), 'archive arrived on B');
  expect(await S(B.page, (s, id) => { s.setTrip(id); return s.create('group', { name: 'Ne sme' }).rev === undefined; }, tid), 'on B the archived trip is read-only too');
  // an older device in the same folder
  const fid = [...d.files.values()].find((f) => f.folder)?.id;
  d.files.set('f_old', { id: 'f_old', name: 'dev-oldphone.json.gz', parent: fid, body: gzipSync(JSON.stringify({ app: 'toma', v: 1, dev: 'oldphone', at: Date.now(), records: [] })), appProperties: { app: 'toma', dev: 'oldphone', v: '1', label: 'Stari telefon' }, modifiedTime: d.tick() });
  await syncNow(A.page); await syncNow(B.page);
  await A.page.goto(srv.base + '#/putovanja'); await A.page.locator('[data-act=new]').click();
  await A.page.locator('.sheet').filter({ hasText: 'Stari telefon' }).waitFor();
  expect(await A.page.locator('[data-n=name]').count() === 0, 'no new trip while an older build shares the folder');
  await A.page.keyboard.press('Escape');
  // it updates: its device record arrives → free to go
  const live = await S(A.page, (s) => s.create('device', { id: 'dev_oldphone', appV: '0.25.0', at: Date.now() }).id);
  await A.page.locator('[data-act=new]').click();
  await A.page.locator('[data-n=name]').waitFor();
  expect(A.errs.length === 0 && B.errs.length === 0, 'no page errors: ' + A.errs.concat(B.errs).join(' | '));
  await A.ctx.close(); await B.ctx.close();
});

await t('QA fixes (N9): Back after a switch, a second tab, Sobe after a switch, a refused edit in an archived trip — nothing leaks between trips, nothing crashes', { ...DESK }, async () => {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' }), errs = [];
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  const p1 = await ctx.newPage(); p1.on('pageerror', (e) => errs.push(e.message));
  await p1.goto(srv.base + '#/sobe'); await p1.waitForFunction(() => window.__toma);
  await p1.locator('.v-sobe').filter({ hasText: 'Planinski Vrh' }).first().waitFor();
  const A = await S(p1, (s) => ({ plan: s.currentTripId(), grp: s.all('group')[0].id, pax: s.all('passenger')[0].id }));
  // a second tab opened while the sample trip is open
  const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errs.push(e.message));
  await p2.goto(srv.base + '#/pregled'); await p2.waitForFunction(() => window.__toma);
  // tab 1 switches to a new trip
  await S(p1, (s) => s.startTrip({ name: 'Drugo' }));
  await p1.waitForFunction(() => !document.querySelector('.v-sobe')?.textContent.includes('Planinski Vrh'), null, { timeout: 4000 }).catch(() => { throw new Error('Sobe still shows the other trip\'s hotel after a switch'); });
  // Back / a stale link to a record of the other trip: not found here, and a new traveler naming that group joins ITS trip
  expect(await S(p1, (s, o) => s.get(o.grp) === null, A), 'a group of another trip is not found');
  const pid = await S(p1, (s, o) => s.create('passenger', { firstName: 'Stigao', lastName: 'Nazad', groupId: o.grp }).id, A);
  expect(await S(p1, (s, o) => s.tripOf(o.id) === o.plan, { id: pid, plan: A.plan }), 'the traveler joined the trip of its group, not the open one');
  // tab 2 did not move with tab 1: a write there still belongs to the trip it shows
  const g2 = await S(p2, (s) => s.create('group', { name: 'Iz druge kartice' }).id);
  expect(await S(p2, (s, o) => s.tripOf(o.id) === o.plan, { id: g2, plan: A.plan }), 'the second tab kept its own trip');
  // archived trip: a refused edit hands back the record, it does not throw
  await S(p2, (s, o) => s.setArchived(o.plan, true), A);
  const r = await S(p2, (s, o) => { const u = s.update(o.pax, { firstName: 'Promena' }); return { has: !!u, same: u?.id === o.pax }; }, A);
  expect(r.has && r.same, 'a refused update returns the record: ' + JSON.stringify(r));
  await p2.goto(srv.base + '#/grupe'); await p2.waitForTimeout(400);
  expect(errs.length === 0, 'no page errors: ' + errs.join(' | '));
  await ctx.close();
});
