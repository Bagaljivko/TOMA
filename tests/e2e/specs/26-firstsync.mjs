// N9h — a fresh device's empty starter plan ("Moj plan") must never overwrite the agency's real plan on its first sync.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, createFakeDrive, installDrive, deviceInit } from '../lib.mjs';

const S = (p, fn, arg) => p.evaluate(`(${fn.toString()})(window.__toma.store, ${JSON.stringify(arg ?? null)})`);
const waitSync = async (p) => { await p.waitForTimeout(250); await p.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && i.status === 'synced' && !i.pending && !i.busy; }, null, { timeout: 25000 }); };
const syncNow = (p) => p.evaluate(() => window.__toma.syncNow());
const device = async (d, dev, opts = {}) => {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev); await ctx.addInitScript(deviceInit(dev, opts));
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(dev + ': ' + e.message));
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma, null, { timeout: 10000 });
  return { ctx, page, errs };
};

await t('N9h: a fresh device with its own empty starter plan connects to a Drive that holds the real plan — the real plan survives on both devices, the starter never reaches Drive', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'real01'); await waitSync(A.page);
  await S(A.page, (s) => { s.update(s.all('plan')[0].id, { name: 'Putnik Travel — Zlatibor', agency: 'Putnik Travel d.o.o.', date: '2027-02-12', returnDate: '2027-02-14' }); s.create('group', { name: 'Gimnazija 4-2' }); });
  await waitSync(A.page);
  // a new device, first used without Google: it makes its own empty starter plan, a moment AFTER the real plan was last edited (newer revision)
  const B = await device(d, 'fresh02', { connected: false });
  const own = await S(B.page, (s) => ({ n: s.all('plan').length, name: s.all('plan')[0]?.name, id: s.all('plan')[0]?.id }));
  expect(own.n === 1 && own.id === 'pln_main', 'the fresh device has a starter plan: ' + JSON.stringify(own));
  // now it connects Google (same account) and syncs for the first time
  await B.page.evaluate(() => { localStorage.setItem('toma-google', JSON.stringify({ connected: true, email: 'ana.test@example.com', name: 'Ana', userId: '1234' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-fresh02', exp: Date.now() + 864e5 })); });
  await B.page.evaluate(() => window.__toma.store.flushed()); await B.page.reload(); await B.page.waitForFunction(() => window.__toma);
  await waitSync(B.page);
  await syncNow(A.page); await waitSync(A.page);
  const b = await S(B.page, (s) => ({ plans: s.allTrips('plan').length, name: s.all('plan')[0]?.name, groups: s.all('group').map((g) => g.name) }));
  const a = await S(A.page, (s) => ({ plans: s.allTrips('plan').length, name: s.all('plan')[0]?.name, agency: s.all('plan')[0]?.agency, date: s.all('plan')[0]?.date }));
  expect(b.name === 'Putnik Travel — Zlatibor' && b.plans === 1, 'the fresh device shows the real plan: ' + JSON.stringify(b));
  expect(a.name === 'Putnik Travel — Zlatibor' && a.agency === 'Putnik Travel d.o.o.' && a.date === '2027-02-12' && a.plans === 1, 'the real plan was not wiped on the first device: ' + JSON.stringify(a));
  expect(b.groups.join() === 'Gimnazija 4-2', 'the groups are there: ' + b.groups);
  const files = ['real01', 'fresh02'].map((dv) => d.read(dv)).filter(Boolean);
  expect(files.every((f) => !f.records.some((r) => r.type === 'plan' && r.name === 'Moj plan')), 'no starter plan was ever uploaded');
  expect(A.errs.length === 0 && B.errs.length === 0, A.errs.concat(B.errs).join('|'));
  await A.ctx.close(); await B.ctx.close();
});

await t('N9h: a starter plan that is used becomes a real one — the first edit or the first traveler uploads it, so other devices get the plan with its groups', { ...DESK }, async () => {
  const d = createFakeDrive();
  const B = await device(d, 'solo03', { connected: false });
  await S(B.page, (s) => { s.create('group', { name: 'Prva grupa' }); });
  await B.page.evaluate(() => { localStorage.setItem('toma-google', JSON.stringify({ connected: true, email: 'ana.test@example.com', name: 'Ana', userId: '1234' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-solo03', exp: Date.now() + 864e5 })); });
  await B.page.evaluate(() => window.__toma.store.flushed()); await B.page.reload(); await B.page.waitForFunction(() => window.__toma);
  await waitSync(B.page);
  for (let i = 0; i < 160 && !d.read('solo03')?.records?.some((r) => r.type === 'group' && r.name === 'Prva grupa'); i++) { await syncNow(B.page); await B.page.waitForTimeout(250); } // the upload follows the sync badge by a moment in a loaded run
  const f = d.read('solo03');
  expect(f && f.records.some((r) => r.type === 'group' && r.name === 'Prva grupa') && f.records.some((r) => r.type === 'plan' && r.id === 'pln_main'), 'the plan travels with its first group: ' + JSON.stringify((f?.records || []).map((r) => [r.type, r.rev?.slice(0, 20)])) + ' ' + JSON.stringify(await B.page.evaluate(() => ({ info: window.__toma.syncInfo(), plans: window.__toma.store.allTrips('plan').map((p) => [p.id, p.rev, p.adopted]) }))));
  const C = await device(d, 'third04'); await waitSync(C.page); await syncNow(C.page);
  expect(await S(C.page, (s) => s.all('group').map((g) => g.name).join()) === 'Prva grupa', 'a second device sees the group in the plan');
  await B.ctx.close(); await C.ctx.close();
});

const realPlan = async (d) => {
  const A = await device(d, 'real01'); await waitSync(A.page);
  await S(A.page, (s) => { s.update(s.all('plan')[0].id, { name: 'Putnik Travel — Zlatibor', agency: 'Putnik Travel d.o.o.', date: '2027-02-12', returnDate: '2027-02-14' }); s.create('group', { name: 'Gimnazija 4-2' }); });
  await waitSync(A.page);
  return A;
};
const connect = async (B, dev) => {
  await B.page.evaluate((dev) => { localStorage.setItem('toma-google', JSON.stringify({ connected: true, email: 'ana.test@example.com', name: 'Ana', userId: '1234' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-' + dev, exp: Date.now() + 864e5 })); }, dev);
  await B.page.evaluate(() => window.__toma.store.flushed()); await B.page.reload(); await B.page.waitForFunction(() => window.__toma);
  await waitSync(B.page);
};

await t('N9h (review): deleting the unused starter plan on a fresh device does not delete the agency\'s real plan everywhere', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await realPlan(d);
  const B = await device(d, 'fresh05', { connected: false });
  await S(B.page, (s) => { s.startTrip({ name: 'Drugo' }); const st = s.trips().find((p) => p.id === 'pln_main'); s.deleteTrip(st.id); });
  expect(await S(B.page, (s) => s.trips().map((p) => p.name).join()) === 'Drugo', 'the starter is gone on this device');
  await connect(B, 'fresh05'); await syncNow(A.page); await waitSync(A.page);
  const names = (p) => S(p, (s) => s.trips().map((x) => x.name).sort().join('|'));
  expect(await names(A.page) === 'Drugo|Putnik Travel — Zlatibor' && await names(B.page) === 'Drugo|Putnik Travel — Zlatibor', 'the real plan survives on both devices: ' + await names(A.page) + ' / ' + await names(B.page));
  expect(await S(A.page, (s) => s.allTrips('group').filter((g) => s.tripOf(g.id)).map((g) => g.name).join()) === 'Gimnazija 4-2', 'its group is still in a trip');
  await A.ctx.close(); await B.ctx.close();
});

await t('N9h (review): adding a group to the starter plan before connecting does not replace the real plan\'s name, agency and dates; the group lands in the real plan', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await realPlan(d);
  const B = await device(d, 'fresh06', { connected: false });
  await S(B.page, (s) => { s.create('group', { name: 'Moja grupa' }); });
  await connect(B, 'fresh06');
  for (let k = 0; k < 6 && (await S(A.page, (s) => s.allTrips('group').length)) < 2; k++) { await syncNow(A.page); await waitSync(A.page); await A.page.waitForTimeout(700); } // a sync can run just before B's file is listed
  for (const [nm, p] of [['A', A.page], ['B', B.page]]) {
    const r = await S(p, (s) => { const pl = s.all('plan')[0]; return { name: pl?.name, agency: pl?.agency, date: pl?.date, plans: s.trips().length, groups: s.all('group').map((g) => g.name).sort().join('|') }; });
    expect(r.name === 'Putnik Travel — Zlatibor' && r.agency === 'Putnik Travel d.o.o.' && r.date === '2027-02-12' && r.plans === 1, nm + ': the real plan is intact: ' + JSON.stringify(r));
    expect(r.groups === 'Gimnazija 4-2|Moja grupa', nm + ': both groups are in it: ' + r.groups);
  }
  await A.ctx.close(); await B.ctx.close();
});
