// N9g — the Drive file version is 2. A REAL build from before the change (version 1: it knows one trip) shares a Drive folder with the new build:
// it skips the version-2 files and says "update the app", so it never sees a second trip; its own edits (version-1 file) still reach the new build.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, ROOT, DESK, serve, createFakeDrive, installDrive, deviceInit, mkdtempSync, tmpdir, join, execSync } from '../lib.mjs';

const OLD = 'd33541e'; // v0.28.0 — SYNC_V 1, several trips already exist in it (N9), no hard stop
function oldBuild(commit) {
  const dir = mkdtempSync(join(tmpdir(), `toma-${commit}-`));
  execSync(`git archive ${commit} | tar -x -C ${dir}`, { cwd: ROOT, shell: '/bin/bash' });
  return dir;
}
const S = (p, fn, arg) => p.evaluate(`(${fn.toString()})(window.__toma.store, ${JSON.stringify(arg ?? null)})`);
const settled = async (p) => { await p.waitForTimeout(400); await p.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && ['synced', 'update'].includes(i.status) && !i.pending && !i.busy && i.at > 0; }, null, { timeout: 25000 }); };
const syncNow = (p) => p.evaluate(() => window.__toma.syncNow());
const device = async (base, d, dev) => {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev); await ctx.addInitScript(deviceInit(dev));
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(dev + ': ' + e.message));
  await page.goto(base + '#/pregled'); await page.waitForFunction(() => window.__toma, null, { timeout: 10000 });
  return { ctx, page, errs };
};

await t('N9g: a real older build (file version 1) and the new build (version 2) share one Drive folder — the old one stops cleanly at "update", never sees a second trip, and its own edits still arrive', { ...DESK }, async () => {
  const old = await serve(oldBuild(OLD));
  const d = createFakeDrive();
  const B = await device(old.base, d, 'oldB'); await settled(B.page);          // the old build creates the plan and writes its file
  await S(B.page, (s) => { s.update(s.all('plan')[0].id, { name: 'Stari plan' }); s.create('group', { name: 'Grupa B' }); }); await settled(B.page);
  expect(d.read('oldB')?.v === 1, 'the old build writes version 1: ' + d.read('oldB')?.v);
  const A = await device(srv.base, d, 'newA'); await settled(A.page); await syncNow(A.page); await settled(A.page);
  const got = await S(A.page, (s) => ({ groups: s.allTrips('group').map((g) => g.name).join(), plans: s.allTrips('plan').map((p) => [p.id, p.name]) }));
  expect(got.groups === 'Grupa B', 'the new build reads the old build\'s version-1 file: ' + JSON.stringify(got) + ' drive: ' + JSON.stringify(Object.fromEntries([...d.files.values()].filter((f) => !f.folder).map((f) => [f.appProperties?.dev, f.appProperties?.v]))));
  expect(d.read('newA')?.v === 2, 'the new build writes version 2: ' + d.read('newA')?.v);
  // the new build makes a second trip
  await S(A.page, (s) => { s.startTrip({ name: 'Drugo putovanje' }); s.create('group', { name: 'Grupa druge ture' }); });
  await settled(A.page);
  await syncNow(B.page); await settled(B.page);
  const info = await B.page.evaluate(() => window.__toma.syncInfo());
  expect(info.status === 'update', 'the old build is told to update: ' + info.status);
  const seen = await B.page.evaluate(() => window.__toma.store.dump().filter((r) => !r.deleted).map((r) => r.name || r.type).join('|'));
  expect(!/Drugo putovanje|Grupa druge ture/.test(seen), 'the old build never sees the second trip: ' + seen);
  expect(await B.page.evaluate(() => window.__toma.store.all('plan').length) === 1, 'one plan there, as it knows it');
  // its own edits still reach the new build (its file stays version 1)
  await S(B.page, (s) => { s.update(s.all('group')[0].id, { name: 'Grupa B izmenjena' }); }); await settled(B.page);
  expect(d.read('oldB')?.v === 1, 'it still writes version 1');
  await syncNow(A.page); await settled(A.page);
  const groups = await S(A.page, (s) => s.allTrips('group').map((g) => g.name).sort().join('|'));
  expect(groups === 'Grupa B izmenjena|Grupa druge ture', 'the new build has the old build\'s edit and its own second trip: ' + groups);
  expect(A.errs.length === 0 && B.errs.length === 0, A.errs.concat(B.errs).join('|'));
  await A.ctx.close(); await B.ctx.close(); old.close();
});
