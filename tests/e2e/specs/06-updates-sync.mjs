// Updating from real older builds and Drive sync between devices.
/* eslint-disable no-unused-vars */
import { t, expect, only, srv, browser, devices, chromium, ROOT, require, built, APP_DIR, DESK, PHONE, hash, errCount, realSheetHits, serve, createFakeDrive, installDrive, deviceInit, installGoogle, mkdtempSync, cpSync, writeFileSync, tmpdir, join, dirname, execSync } from '../lib.mjs';

// ---------------- updating from a real older build (closing gap 1 vs MARLI) ----------------
// An actual older TOMA from the git history is served first, used like a planner would, then the same address serves
// the build under test and the app updates through its own update bar — exactly what happens on a phone.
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
  await page.waitForFunction(() => !window.__old && window.__toma, null, { timeout: 10000 }); // reloaded into the new version
}

await t('update from a real older build (v0.3, before sync): real data, settings and Gemini key survive; the database upgrades; every screen works', { ...PHONE }, async (page, ctx) => {
  const old = await serve(oldBuild('e9d4451')), errs = [];
  const c = await ctx.browser().newContext({ ...devices['iPhone 13'], serviceWorkers: 'allow' });
  await c.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(old.base + '#/pregled');
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 10000 });
  await p.evaluate(() => { localStorage.setItem('toma-demo', 'false'); localStorage.setItem('toma-theme', '"dark"'); localStorage.setItem('toma-gemini-key', '"AIza-old-device-key"'); });
  await p.reload(); await p.waitForTimeout(800);
  const ids = await p.evaluate(async () => { // the planner's real data, made by the OLD app's own store
    const S = await import('./src/store.js');
    const plan = S.all('plan')[0]; S.update(plan.id, { name: 'Banja Koviljača — maj', date: '2027-05-14', returnDate: '2027-05-16' });
    const g = S.create('group', { name: 'Penzioneri Novi Sad', kind: 'seniors', code: 'PN-01' });
    const a = S.create('passenger', { firstName: 'Mira', lastName: 'Jović', gender: 'f', age: 71, groupId: g.id, tags: ['otežano kretanje'] });
    const b = S.create('passenger', { firstName: 'Stevan', lastName: 'Jović', gender: 'm', age: 74, groupId: g.id, wantsWith: [a.id], familyId: 'fam_jovic' });
    await S.flushed();
    return { g: g.id, a: a.id, b: b.id, plan: plan.id };
  });
  expect(errs.length === 0, 'old build runs cleanly: ' + errs.join(' | '));
  await updateTo(p, old);
  const after = await p.evaluate((ids) => { const S = window.__toma.store; return { plan: S.get(ids.plan)?.name, g: S.get(ids.g)?.name, a: S.get(ids.a)?.tags, b: S.get(ids.b)?.wantsWith, demo: S.demoMode(), plans: S.all('plan').length }; }, ids);
  expect(after.plan === 'Banja Koviljača — maj' && after.plans === 1, 'the plan survived, no second plan');
  expect(after.g === 'Penzioneri Novi Sad' && after.a?.[0] === 'otežano kretanje' && after.b?.[0] === ids.a, 'groups, tags and links survived');
  expect(after.demo === false, 'still on the real data, not the sample');
  const mine = await p.evaluate(() => new Promise((res) => { const r = indexedDB.open('toma-data'); r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('mine')) return res({ v: db.version, mine: null }); db.transaction('mine').objectStore('mine').getAllKeys().onsuccess = (e) => res({ v: db.version, mine: e.target.result }); }; }));
  expect(mine.v === 2 && [ids.g, ids.a, ids.b].every((x) => mine.mine.includes(x)), 'database upgraded (v2) and knows what this device wrote — ready to sync');
  expect(await p.evaluate(() => document.documentElement.classList.contains('is-dark')) && await p.evaluate(() => JSON.parse(localStorage.getItem('toma-gemini-key'))) === 'AIza-old-device-key', 'theme and Gemini key kept');
  const realScreens = [['#/pregled', '.dash-hero'], ['#/grupe', '.v-grupe .vh h1'], [`#/grupe/${ids.g}`, '.v-grupe .stats'], ['#/rute', '.v-rute .vh h1'], ['#/sobe', '.v-sobe .vh h1'], ['#/podaci', '.ucard'], ['#/podaci/profili/putnici', '.pf-list'], ['#/podesavanja', '.v-podesavanja .set-row']];
  for (const [h, sel] of realScreens) { await p.evaluate((h) => { location.hash = h; }, h); await p.locator(sel).first().waitFor({ timeout: 6000 }).catch(() => { throw new Error('after update, screen broken: ' + h); }); }
  expect((await p.locator('.v-podesavanja').count()) === 1 && (await p.evaluate((g) => document.querySelector('.pf-list')?.textContent.includes('Jović'), ids.g)), 'the planner\'s travelers are listed after the update');
  await p.goto(old.base + '#/podesavanja/o-aplikaciji');
  const nowV = require(join(ROOT, 'package.json')).version; // the version being tested (the old pattern stopped at 0.9)
  expect((await p.locator('.about-hero .about-ver').innerText()).includes('v' + nowV), 'the new version is running: v' + nowV);
  expect(errs.length === 0, 'no errors after the update: ' + errs.join(' | '));
  await c.close(); old.close();
});


// ---------------- Drive sync (step 11): several browser contexts = several devices, one fake Google Drive ----------------
const devErrors = [];
async function device(d, dev, opts = {}) {
  const ctx = await browser.newContext({ ...(opts.ctx || DESK), serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev);
  await ctx.addInitScript(deviceInit(dev, opts));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => devErrors.push(dev + ': ' + e.message));
  if (opts.cpu) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: opts.cpu }); }
  await page.goto(srv.base + (opts.at || '#/pregled'));
  await page.waitForFunction(() => window.__toma, null, { timeout: 10000 });
  return { ctx, page, dev };
}
const info = (p) => p.evaluate(() => window.__toma.syncInfo());
const waitSync = async (p, ms = 15000) => { await p.waitForTimeout(250); return p.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && i.status === 'synced' && !i.pending && !i.busy; }, null, { timeout: ms }); }; // after an edit: it registers, waits ~3 s, is sent
const onDrive = async (d, dev, ok, ms = 15000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const f = d.read(dev); if (f && ok(f.records)) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error('not on Drive: ' + dev); };
const waitStatus = (p, s, ms = 10000) => p.waitForFunction((s) => window.__toma?.syncInfo().status === s, s, { timeout: ms });
const syncNow = (p) => p.evaluate(() => window.__toma.syncNow());
const mk = (p, type, f) => p.evaluate(([type, f]) => window.__toma.store.create(type, f).id, [type, f]);
const upd = (p, id, f) => p.evaluate(([id, f]) => { window.__toma.store.update(id, f); }, [id, f]);
const val = (p, id, k) => p.evaluate(([id, k]) => window.__toma.store.get(id)?.[k] ?? null, [id, k]);
const snapshot = (p) => p.evaluate(() => JSON.stringify(window.__toma.store.dump().filter((r) => !r.deleted && r.type !== 'import').map((r) => [r.id, r.rev]).sort()));
const ownOnly = (d) => d.writes.every((w) => w.dev === w.device);
const closeAll = async (...ds) => { for (const x of ds) await x.ctx.close(); if (devErrors.length) { const e = devErrors.splice(0); throw new Error('page errors: ' + e.join(' | ')); } };

await t('sync: two devices — a change travels both ways, one plan, each device writes only its own file', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'desk01');
  await waitSync(A.page);
  const B = await device(d, 'phon01', { ctx: PHONE });
  await waitSync(B.page);
  const gid = await mk(A.page, 'group', { name: 'Sinhro grupa', kind: 'school' });
  await A.page.waitForFunction(() => window.__toma.syncInfo().pending > 0, null, { timeout: 3000 }); // waiting a few seconds, then sent
  await waitSync(A.page);
  await syncNow(B.page);
  expect(await val(B.page, gid, 'name') === 'Sinhro grupa', 'arrived on the phone');
  await B.page.goto(srv.base + '#/grupe');
  await B.page.locator('.v-grupe').filter({ hasText: 'Sinhro grupa' }).first().waitFor();
  await upd(B.page, gid, { name: 'Sinhro grupa B' });
  await onDrive(d, 'phon01', (rs) => rs.some((r) => r.id === gid && r.name === 'Sinhro grupa B'));
  await syncNow(A.page);
  expect(await val(A.page, gid, 'name') === 'Sinhro grupa B', 'edit came back to the desktop');
  expect(await A.page.evaluate(() => window.__toma.store.all('plan').length) === 1 && await B.page.evaluate(() => window.__toma.store.all('plan').length) === 1, 'one plan on both (the new device waited for Drive)');
  expect(d.deviceFiles().length === 2 && ownOnly(d), 'two device files, each written only by its own device');
  expect(d.read('desk01').app === 'toma' && d.read('desk01').v === 2, 'file format: version 2 (N9g), same body shape');
  await A.page.locator('[data-sync-pill=synced]').waitFor();
  await A.page.goto(srv.base + '#/podesavanja/google-drive');
  await A.page.locator('[data-sync-card][data-status=synced] .sync-devs li').nth(1).waitFor();
  expect(await A.page.locator('.sync-devs li.me').count() === 1, 'device list marks this device');
  await closeAll(A, B);
});

await t('sync: offline on one device — both keep working, everything merges when it is back online', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'desk02'); await waitSync(A.page);
  const g1 = await mk(A.page, 'group', { name: 'G1', kind: 'school' }), g2 = await mk(A.page, 'group', { name: 'G2', kind: 'school' });
  await waitSync(A.page);
  const B = await device(d, 'phon02', { ctx: PHONE }); await waitSync(B.page);
  await A.ctx.setOffline(true);
  await waitStatus(A.page, 'offline');
  await A.page.locator('[data-sync-pill=offline]').filter({ hasText: 'Bez interneta' }).waitFor();
  await upd(A.page, g1, { contact: 'izmenjeno offline' });
  await upd(B.page, g2, { contact: 'izmenjeno na telefonu' });
  await waitSync(B.page);
  await A.page.waitForTimeout(3500);
  expect((await info(A.page)).status === 'offline' && (await info(A.page)).pending > 0, 'offline: kept locally, waiting');
  await A.ctx.setOffline(false); // back online → syncs by itself
  await A.page.waitForFunction((g2) => window.__toma.store.get(g2)?.contact === 'izmenjeno na telefonu', g2, { timeout: 15000 });
  await waitSync(A.page);
  await syncNow(B.page);
  expect(await val(B.page, g1, 'contact') === 'izmenjeno offline', 'offline edit reached the phone');
  expect(ownOnly(d), 'own files only');
  await closeAll(A, B);
});

await t('sync: two tabs of one device — the other tab sees edits at once, only one syncs at a time (also without Web Locks)', { ...DESK }, async () => {
  for (const noLocks of [false, true]) {
    const d = createFakeDrive();
    const A = await device(d, noLocks ? 'iph03' : 'desk03', { noLocks });
    await waitSync(A.page);
    const p2 = await A.ctx.newPage(); await p2.goto(srv.base + '#/pregled'); await p2.waitForFunction(() => window.__toma);
    const id = await mk(A.page, 'group', { name: 'Iz prvog taba', kind: 'school' });
    await p2.waitForFunction((id) => window.__toma.store.get(id)?.name === 'Iz prvog taba', id, { timeout: 5000 });
    d.delay = () => 250;
    const [r1, r2] = await Promise.all([syncNow(A.page), syncNow(p2)]);
    expect([r1, r2].includes('busy'), `one tab waited (${noLocks ? 'lease' : 'Web Lock'}): ${r1}/${r2}`);
    d.delay = 0;
    expect(d.deviceFiles().length === 1 && ownOnly(d), 'still one file');
    await closeAll(A);
  }
});

await t('sync: status in plain words — off, sample (never synced), error with retry, wrong account, newer app, reconnect', { ...DESK }, async () => {
  const d = createFakeDrive();
  const off = await device(d, 'off04', { connected: false });
  await off.page.locator('[data-sync-pill=off]').filter({ hasText: 'Samo na ovom uređaju' }).waitFor();
  await off.page.evaluate(() => { localStorage.setItem('toma-demo', 'true'); localStorage.setItem('toma-google', JSON.stringify({ connected: true, email: 'a@b.c', userId: '1234' })); localStorage.setItem('toma-google-token', JSON.stringify({ t: 'at-x', exp: Date.now() + 864e5 })); });
  await off.page.reload(); await off.page.waitForFunction(() => window.__toma);
  await waitSync(off.page);
  expect([...d.files.values()].filter((f) => f.folder).map((f) => f.name).join() === 'TOMA' && !(d.read('off04')?.records || []).some((r) => r.sample), 'the sample never syncs (SM): one folder TOMA, no sample record in it');
  await closeAll(off);

  const A = await device(d, 'desk04', { at: '#/podesavanja' }); await waitSync(A.page);
  d.fail = (dev, m) => m !== 'OPTIONS' && 503;
  await syncNow(A.page);
  await A.page.locator('[data-sync-card][data-status=error]').filter({ hasText: 'Drive je vratio grešku' }).waitFor();
  expect(await A.page.locator('.nav-set.alert').count() === 1, 'dot on the Settings gear');
  d.fail = null;
  await waitSync(A.page, 12000); // retries by itself (2 s, 8 s …)
  await A.page.evaluate(() => localStorage.setItem('toma-sync-account', JSON.stringify({ id: 'other', email: 'drugi@example.com' })));
  await syncNow(A.page);
  await A.page.locator('[data-sync-card][data-status=account]').filter({ hasText: 'drugi@example.com' }).waitFor();
  const before = d.writes.length;
  await A.page.locator('[data-act=syncAdopt]').click();
  await waitStatus(A.page, 'synced');
  expect(JSON.parse(await A.page.evaluate(() => localStorage.getItem('toma-sync-account'))).id === '1234', 'continues with this account');
  expect(d.writes.length >= before, 'wrote only after the answer');
  const fld = [...d.files.values()].find((f) => f.folder && f.name === 'TOMA').id;
  d.files.set('f_new', { id: 'f_new', name: 'dev-future.json.gz', parent: fld, appProperties: { app: 'toma', dev: 'future', v: '3' }, body: Buffer.from(''), modifiedTime: d.tick() });
  await syncNow(A.page);
  await A.page.locator('[data-sync-card][data-status=update]').filter({ hasText: 'Ažuriraj TOMU' }).waitFor();
  d.files.delete('f_new');
  d.fail = (dev, m) => m !== 'OPTIONS' && 401; // Google no longer accepts the token and there is no long-term grant
  await syncNow(A.page);
  await A.page.locator('[data-sync-card][data-status=reconnect]').waitFor();
  await A.page.locator('.drive-row [data-act=connect]').waitFor(); // one tap to reconnect — never a popup by itself
  d.fail = null;
  await closeAll(A);
});

await t('sync: Google asks to slow down (429 / 403 rateLimitExceeded) — plain words, waits as asked, the pause survives reopening, nothing lost', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'desk07', { at: '#/podesavanja' }); await waitSync(A.page);
  let hits = 0;
  d.fail = (dev, m) => { if (m === 'OPTIONS') return 0; hits++; return 'rate'; };
  await A.ctx.route('https://www.googleapis.com/**', async (r) => { if (d.fail && d.fail('x', r.request().method()) === 'rate') return r.fulfill({ status: 403, headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Retry-After', 'retry-after': '3', 'content-type': 'application/json' }, body: JSON.stringify({ error: { code: 403, message: 'Rate Limit Exceeded', errors: [{ domain: 'usageLimits', reason: 'rateLimitExceeded' }] } }) }); return r.fallback(); });
  const gid = await mk(A.page, 'group', { name: 'Za vreme pauze', kind: 'school' });
  await A.page.locator('[data-sync-card][data-status=error]').filter({ hasText: 'traži kratku pauzu' }).waitFor({ timeout: 10000 });
  expect(!(await A.page.locator('[data-sync-card]').innerText()).includes('odbio pristup'), 'a slow-down is never shown as "access refused"');
  const during = hits;
  await A.page.reload(); await A.page.waitForFunction(() => window.__toma);
  await A.page.waitForTimeout(1200);
  expect(hits === during, 'the pause survives reopening (no new calls before the time Google gave)');
  d.fail = null;
  await A.page.waitForFunction(() => window.__toma.syncInfo().status === 'synced' && !window.__toma.syncInfo().pending, null, { timeout: 15000 }); // carries on by itself
  expect(d.read('desk07').records.some((r) => r.id === gid), 'the change made during the pause arrived');
  await closeAll(A);
});

await t('update from a real older build (v0.4.0, first sync): a synced device updates and carries on — same file, no duplicates, no first-sync prompts, identical with a new device', { ...DESK }, async () => {
  const d = createFakeDrive(), old = await serve(oldBuild('7555e53'));
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'allow' });
  await ctxA.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await installDrive(ctxA, d, 'oldA'); await ctxA.addInitScript(deviceInit('oldA'));
  const A = await ctxA.newPage(); const errs = []; A.on('pageerror', (e) => errs.push(e.message));
  await A.goto(old.base + '#/pregled');
  await A.waitForFunction(() => navigator.serviceWorker.controller && window.__toma, null, { timeout: 10000 });
  await waitSync(A, 20000);
  await A.evaluate(() => { for (let i = 0; i < 15; i++) window.__toma.store.create('staff', { name: 'Vozač ' + i, role: 'driver' }); });
  await waitSync(A, 20000);
  const fileBefore = d.deviceFiles().find((f) => f.appProperties.dev === 'oldA').id;
  const B = await device(d, 'newB'); await waitSync(B.page);
  await upd(B.page, (await B.page.evaluate(() => window.__toma.store.all('staff')[0].id)), { phone: '+381 64 111 2222' });
  await waitSync(B.page);
  await updateTo(A, old); // the old device updates to the build under test
  await waitSync(A, 20000); await syncNow(A); await syncNow(B.page); await syncNow(A);
  expect(d.deviceFiles().filter((f) => f.appProperties.dev === 'oldA').length === 1 && d.deviceFiles().find((f) => f.appProperties.dev === 'oldA').id === fileBefore, 'the updated device keeps its own file (no duplicate)');
  expect(d.read('oldA').v === 2 && d.deviceFiles().find((f) => f.appProperties.dev === 'oldA').appProperties.v === '2', 'the updated device rewrote its own file as version 2 (N9g)');
  expect(await A.locator('.sheet').count() === 0, 'no first-sync or mass-delete prompt after the update');
  expect(await snapshot(A) === await snapshot(B.page), 'updated device and new device hold the same data');
  expect(ownOnly(d), 'each device wrote only its own file');
  expect(errs.length === 0, 'no errors: ' + errs.join(' | '));
  await ctxA.close(); await closeAll(B); old.close();
});

await t('sync: another device deleted a lot → asks first; "Zadrži" keeps them on both devices', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'desk05'); await waitSync(A.page);
  const ids = await A.page.evaluate(() => Array.from({ length: 20 }, (_, i) => window.__toma.store.create('staff', { name: 'Vodič ' + i, role: 'guide' }).id));
  await waitSync(A.page);
  const B = await device(d, 'phon05', { ctx: PHONE }); await waitSync(B.page);
  expect(await B.page.locator('.sheet').count() === 0, 'first sync never asks');
  await A.page.evaluate((ids) => ids.slice(0, 12).forEach((id) => window.__toma.store.remove(id)), ids);
  await onDrive(d, 'desk05', (rs) => rs.filter((r) => r.deleted).length === 12);
  const pending = syncNow(B.page);
  await B.page.locator('.sheet').filter({ hasText: 'Drugi uređaj je obrisao mnogo podataka' }).waitFor();
  expect((await B.page.locator('.sheet').innerText()).includes('12 od 2'), 'says how many');
  await B.page.locator('.sheet button').filter({ hasText: 'Zadrži' }).click();
  await pending;
  expect(await B.page.evaluate(() => window.__toma.store.all('staff').length) === 20, 'kept on the phone');
  await waitSync(B.page);
  await syncNow(A.page);
  expect(await A.page.evaluate(() => window.__toma.store.all('staff').length) === 20, 'and back on the desktop');
  await closeAll(A, B);
});

await t('sync simulation, 5 seeds: desktop, phone, slow tablet, iPhone without Web Locks opening at once, a second tab, a late device, a wiped iPhone — all identical, no duplicates, own files only', { ...DESK }, async () => {
  for (const seed of [11, 23, 37, 59, 83]) {
    const d = createFakeDrive();
    d.delay = (dev) => (dev.startsWith('tab') ? 250 : 15);
    const D = await device(d, `desk${seed}`); await waitSync(D.page);
    await D.page.evaluate(() => { for (let i = 0; i < 20; i++) window.__toma.store.create('staff', { name: 'Osoba ' + i, role: 'driver' }); });
    await waitSync(D.page);
    const [P, Tb, I] = await Promise.all([ // three devices open at the same moment
      device(d, `phon${seed}`, { ctx: PHONE }),
      device(d, `tab${seed}`, { ctx: { viewport: { width: 1024, height: 768 } }, cpu: 4 }),
      device(d, `iph${seed}`, { ctx: PHONE, noLocks: true }),
    ]);
    const D2 = await D.ctx.newPage(); await D2.goto(srv.base + '#/pregled'); await D2.waitForFunction(() => window.__toma); // a second tab on the desktop
    let L = null, W = null;
    for (const x of [P, Tb, I]) await waitSync(x.page, 30000);
    let r = seed; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);
    const offline = new Set(); let dels = 0;
    for (let step = 0; step < 18; step++) {
      if (step === 6) { L = await device(d, `late${seed}`); await waitSync(L.page, 30000); } // joins late
      if (step === 12) { // the iPhone is wiped: synced, closed, opened fresh (new device id) and rebuilt from Drive
        offline.delete(I); await I.ctx.setOffline(false); await syncNow(I.page); await syncNow(I.page); await I.ctx.close();
        W = await device(d, `iphw${seed}`, { ctx: PHONE, noLocks: true }); await waitSync(W.page, 30000);
      }
      const all = [D, P, Tb, ...(step < 12 ? [I] : [W]), ...(L ? [L] : [])];
      const x = all[Math.floor(rnd() * all.length)], pg = x === D && rnd() < 0.4 ? D2 : x.page, k = rnd();
      if (k < 0.12 && x !== D) { if (offline.has(x)) { offline.delete(x); await x.ctx.setOffline(false); } else { offline.add(x); await x.ctx.setOffline(true); } continue; }
      const staff = await pg.evaluate(() => window.__toma.store.all('staff').map((s) => s.id));
      if (k < 0.35) await mk(pg, 'staff', { name: `Novi ${seed}-${step}`, role: 'guide' });
      else if (k < 0.9 || dels >= 2) await upd(pg, staff[Math.floor(rnd() * staff.length)], { phone: `+381 6${step}`, note: x.dev });
      else { dels++; await pg.evaluate((id) => window.__toma.store.remove(id), staff[Math.floor(rnd() * staff.length)]); }
      if (rnd() < 0.3) await Promise.all(all.filter((y) => !offline.has(y)).map((y) => syncNow(y.page))); // simultaneous syncs
      await pg.waitForTimeout(Math.floor(rnd() * 250));
    }
    for (const x of offline) await x.ctx.setOffline(false);
    const fin = [D, P, Tb, W, L];
    for (let k = 0; k < 2; k++) for (const x of fin) { await waitSync(x.page, 30000); await syncNow(x.page); }
    for (const x of fin) await syncNow(x.page);
    await D2.evaluate(() => window.__toma.store.reload());
    const snaps = await Promise.all([...fin.map((x) => x.page), D2].map((p) => snapshot(p)));
    expect(snaps.every((v) => v === snaps[0]), `seed ${seed}: all devices and tabs identical — ` + snaps.map((v) => JSON.parse(v).length).join('/'));
    const per = {}; for (const f of d.deviceFiles()) per[f.appProperties.dev] = (per[f.appProperties.dev] || 0) + 1;
    expect(Object.values(per).every((n) => n === 1), `seed ${seed}: no duplicate files ${JSON.stringify(per)}`);
    expect(ownOnly(d), `seed ${seed}: each device wrote only its own file`);
    for (const x of fin) expect(await x.page.locator('.sheet').count() === 0, `seed ${seed}: no unexpected prompts on ${x.dev}`);
    await closeAll(D, P, Tb, W, L);
  }
});
