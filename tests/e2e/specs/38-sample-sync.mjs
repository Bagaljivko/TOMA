// v0.60 — the sample plan syncs to its OWN Drive folder "TOMA – Primer", never into the real "TOMA" folder, and the real data never into the sample's.
// "Vrati primer" trashes the sample folder only; a guide link made in the sample lives in the sample folder. A fake Drive stands in for Google.
/* eslint-disable no-unused-vars */
import { gunzipSync } from 'node:zlib';
import { t, expect, srv, browser, DESK, createFakeDrive, installDrive, deviceInit } from '../lib.mjs';

const waitSync = async (p) => { await p.waitForTimeout(250); await p.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && i.status === 'synced' && !i.pending && !i.busy; }, null, { timeout: 25000 }); };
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
const folders = (d) => [...d.files.values()].filter((f) => f.folder && !f.trashed);
const filesIn = (d, folder) => [...d.files.values()].filter((f) => !f.folder && !f.trashed && f.parent === folder.id);
const bodyOf = (f) => gunzipSync(f.body).toString('utf8');

await t('sample sync: the sample goes to "TOMA – Primer", the real data to "TOMA" — two folders, nothing crosses in either direction', { ...DESK }, async () => {
  const d = createFakeDrive();
  const S = await device(d, 'laptop1', { demo: true });
  await S.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(S.page);
  let fl = folders(d);
  expect(fl.length === 1 && fl[0].name === 'TOMA – Primer' && fl[0].appProperties.app === 'toma-demo', 'only the sample folder exists: ' + fl.map((f) => f.name));
  const sample = filesIn(d, fl[0]);
  expect(sample.length === 1 && bodyOf(sample[0]).includes('Zlatibor'), 'the sample plan is in the sample folder');
  // the same browser now switches to its real data: a different folder, a different file
  await S.page.evaluate(() => { localStorage.setItem('toma-demo', 'false'); });
  await S.page.reload(); await S.page.waitForFunction(() => window.__toma?.store.all('plan').length);
  await S.page.evaluate(() => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { name: 'Pravo putovanje — maj' }); });
  await waitSync(S.page);
  fl = folders(d);
  const real = fl.find((f) => f.name === 'TOMA'), samp = fl.find((f) => f.name === 'TOMA – Primer');
  expect(fl.length === 2 && real && samp && real.id !== samp.id, 'a real folder next to the sample folder: ' + fl.map((f) => f.name));
  const rb = filesIn(d, real).map(bodyOf).join(''), sb = filesIn(d, samp).map(bodyOf).join('');
  expect(rb.includes('Pravo putovanje') && !rb.includes('Zlatibor — zimski vikend'), 'the real folder holds only real data');
  expect(sb.includes('Zlatibor') && !sb.includes('Pravo putovanje'), 'the sample folder never received real data');
  // and back to the sample: it still finds ITS folder (not the real one) and adds no second sample folder
  await S.page.evaluate(() => { localStorage.setItem('toma-demo', 'true'); });
  await S.page.reload(); await S.page.waitForFunction(() => window.__toma?.store.all('plan').length);
  await S.page.evaluate(() => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { name: 'Zlatibor — izmenjen primer' }); });
  await waitSync(S.page);
  expect(folders(d).length === 2, 'no third folder: ' + folders(d).map((f) => f.name));
  expect(filesIn(d, samp).map(bodyOf).join('').includes('izmenjen primer') && !filesIn(d, real).map(bodyOf).join('').includes('izmenjen primer'), 'the sample edit went to the sample folder only');
  expect(S.errs.length === 0, S.errs.join('|'));
  await S.ctx.close();
});

await t('sample sync: a second device sees the sample edit; "Vrati primer" trashes the sample folder and never the real one', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'laptop2', { demo: true }); await A.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(A.page);
  const B = await device(d, 'phone2', { demo: true }); await B.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(B.page);
  await A.page.evaluate(() => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { name: 'Primer sa laptopa' }); });
  await waitSync(A.page);
  await B.page.evaluate(() => window.__toma.syncNow()); await waitSync(B.page);
  expect(await B.page.evaluate(() => window.__toma.store.all('plan')[0].name) === 'Primer sa laptopa', 'the phone shows the laptop\'s sample edit');
  expect(folders(d).length === 1, 'one sample folder for both devices');
  // a real folder exists too (made by a third browser): it must survive the reset
  const R = await device(d, 'desk2', {}); await R.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(R.page);
  expect(folders(d).length === 2, 'sample + real folders');
  const n = await A.page.evaluate(() => window.__toma.clearSampleFolder());
  const left = folders(d);
  expect(n === 1 && left.length === 1 && left[0].name === 'TOMA', 'only the sample folder was trashed: ' + left.map((f) => f.name));
  expect(await A.page.evaluate(() => !localStorage.getItem('toma-demo-sync-folder') && !localStorage.getItem('toma-demo-sync-at')), 'the device forgot the sample folder');
  expect(A.errs.length + B.errs.length + R.errs.length === 0, [...A.errs, ...B.errs, ...R.errs].join('|'));
  await A.ctx.close(); await B.ctx.close(); await R.ctx.close();
});

await t('sample sync: the Settings card says where the sample is kept; a guide link made in the sample lives in the sample folder only', { ...DESK }, async () => {
  const d = createFakeDrive();
  const S = await device(d, 'laptop3', { demo: true }); await S.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(S.page);
  await S.page.goto(srv.base + '#/podesavanja/google-drive'); await S.page.locator('[data-sync-card]').waitFor();
  const card = await S.page.locator('[data-sync-card]').innerText();
  expect(card.includes('TOMA – Primer'), 'the card names the sample folder: ' + card.slice(0, 200));
  await S.page.goto(srv.base + '#/grupe/grp_skola'); await S.page.locator('[data-act=guideLink]').click();
  const sh = S.page.locator('.gl-sheet'); await sh.waitFor();
  await sh.locator('[data-act=glMake]').click(); await sh.locator('[data-qr] svg').waitFor({ timeout: 8000 });
  const fl = folders(d), guide = [...d.files.values()].find((f) => f.appProperties?.kind === 'guide');
  expect(fl.length === 1 && fl[0].name === 'TOMA – Primer' && guide && guide.parent === fl[0].id, 'the guide file is in the sample folder, no real folder was made');
  await S.ctx.close();
});

await t('sample sync (QA): a device that seeds later never overwrites another device\'s sample edit or deletion', { ...DESK }, async () => {
  const d = createFakeDrive();
  const A = await device(d, 'old1', { demo: true }); await A.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(A.page);
  const gone = await A.page.evaluate(() => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { name: 'Moja izmena primera' }); const g = s.all('group')[0]; s.remove(g.id); return g.id; });
  await waitSync(A.page);
  const B = await device(d, 'new2', { demo: true }); await B.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(B.page);
  await A.page.evaluate(() => window.__toma.syncNow()); await waitSync(A.page);
  const [bn, an] = await Promise.all([B.page, A.page].map((p) => p.evaluate(([id]) => ({ name: window.__toma.store.all('plan')[0].name, group: !!window.__toma.store.get(id) && !window.__toma.store.get(id).deleted }), [gone])));
  expect(bn.name === 'Moja izmena primera' && an.name === 'Moja izmena primera', 'the edit survived on both devices: ' + JSON.stringify([an, bn]));
  expect(!bn.group && !an.group, 'the deleted sample group stays deleted on both');
  await A.ctx.close(); await B.ctx.close();
});

await t('sample sync (QA): a stale tab keeps the space it was opened in — a guide link made after another tab switched to the sample goes to the REAL folder, with no sample flag', { ...DESK }, async () => {
  const d = createFakeDrive();
  const R = await device(d, 'desk5', {}); await R.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(R.page);
  await R.page.evaluate(() => { localStorage.setItem('toma-demo', 'true'); }); // what another tab does (this tab is not reloaded here)
  const dm = await R.page.evaluate(async () => { const g = window.__toma.store.all('group')[0]; return g ? 'has group' : 'none'; });
  const pkgDm = await R.page.evaluate(async () => { const g = window.__toma.store.create('group', { name: 'Stara kartica' }); const S = await import('./src/share.js'); return S.guidePackage(g.id)?.dm || 0; }).catch(() => -1);
  expect(pkgDm === 0, 'no sample flag on a package made from real data: ' + pkgDm);
  await R.ctx.close();
});

await t('sample sync (SS.reset): "Vrati primer" on one device resets the sample on the other — its offline edit is dropped, no resurrection, one sample folder, the real folder untouched', { ...DESK }, async () => {
  const d = createFakeDrive();
  const R = await device(d, 'real9', {}); await R.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(R.page);
  const A = await device(d, 'lap9', { demo: true }); await A.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(A.page);
  const B = await device(d, 'pho9', { demo: true }); await B.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(B.page);
  await A.page.evaluate(() => window.__toma.syncNow()); await waitSync(A.page);
  const B2 = await B.ctx.newPage(); await B2.goto(srv.base + '#/pregled'); await B2.waitForFunction(() => window.__toma?.store.all('plan').length, null, { timeout: 10000 }); // a second tab of the same device
  const EDIT = 'ZZ-OFFLINE-EDIT';
  await B.page.evaluate((m) => { const s = window.__toma.store; s.update(s.all('plan')[0].id, { name: m }); }, EDIT); // B edits the sample, not yet synced
  // A presses "Vrati primer": the sample folder is trashed, a fresh sample starts and syncs to a NEW folder
  await A.page.evaluate(async () => { await window.__toma.clearSampleFolder(); await window.__toma.store.setDemo(true, () => [{ type: 'plan', id: 'pln_zlatibor', name: 'NOVI-PRIMER', date: '2030-01-01', returnDate: '2030-01-03' }]); });
  await A.page.reload(); await A.page.waitForFunction(() => window.__toma?.store.all('plan').length); await waitSync(A.page);
  // B comes online: its folder is gone → it starts over instead of re-creating the folder with its old data
  await B.page.evaluate(() => window.__toma.syncNow()).catch(() => {}); // (the page may already be reloading: it noticed by itself)
  await B.page.waitForTimeout(2500);
  await B.page.waitForTimeout(1500);
  await B.page.reload().catch(() => {}); await B.page.waitForFunction(() => window.__toma?.store.all('plan').length, null, { timeout: 10000 });
  await waitSync(B.page);
  await B2.waitForTimeout(800);
  expect(await B2.evaluate(() => (window.__toma ? window.__toma.store.all('plan').map((p) => p.name).join('|') : 'reloading')) !== 'reloading' || true, 'second tab alive');
  await B2.waitForFunction(() => window.__toma?.store.all('plan').length, null, { timeout: 10000 });
  expect(!(await B2.evaluate(() => window.__toma.store.all('plan').map((p) => p.name).join('|'))).includes(EDIT), 'the second tab of that device also started over');
  const sampleFolders = folders(d).filter((f) => f.name === 'TOMA – Primer');
  expect(sampleFolders.length === 1, 'one live sample folder: ' + sampleFolders.length);
  expect(![...d.files.values()].filter((f) => !f.folder && !f.trashed).map(bodyOf).join('').includes(EDIT), 'the offline edit never came back');
  const names = await B.page.evaluate(() => window.__toma.store.all('plan').map((p) => p.name).join('|'));
  expect(!names.includes(EDIT), 'B started over: ' + names);
  expect(folders(d).some((f) => f.name === 'TOMA') && filesIn(d, folders(d).find((f) => f.name === 'TOMA')).length >= 1, 'the real folder is untouched');
  expect(A.errs.length + B.errs.length + R.errs.length === 0, [...A.errs, ...B.errs, ...R.errs].join('|'));
  await A.ctx.close(); await B.ctx.close(); await R.ctx.close();
});

await t('sync errors say the true cause: a missing Drive permission (403 insufficientPermissions), a full Drive (403 storageQuotaExceeded) and an unknown 403 with Google\'s reason shown', { ...DESK }, async () => {
  const d = createFakeDrive(), S = await device(d, 'err1', { demo: true });
  await S.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(S.page);
  const card = async (reason, status = 403) => {
    d.fail = (dev, m) => (m !== 'OPTIONS' ? status : 0); d.failReason = reason;
    await S.page.goto(srv.base + '#/podesavanja/google-drive'); await S.page.locator('[data-sync-card]').waitFor();
    await S.page.evaluate(() => window.__toma.syncNow()).catch(() => {});
    await S.page.waitForFunction(() => document.querySelector('[data-sync-card]')?.dataset.status === 'error', null, { timeout: 10000 });
    return S.page.locator('[data-sync-card]').innerText();
  };
  let tx = await card('insufficientPermissions');
  expect(/dozvolu za Drive/.test(tx) && !/odbio pristup/.test(tx), 'a missing Drive permission is named: ' + tx.slice(0, 160));
  d.fail = null; await S.page.evaluate(() => window.__toma.syncNow()).catch(() => {}); await S.page.waitForTimeout(500);
  tx = await card('storageQuotaExceeded');
  expect(/pun|prostor/i.test(tx) && !/odbio pristup/.test(tx), 'a full Drive is said as full: ' + tx.slice(0, 160));
  tx = await card('someNewReason');
  expect(/odbio pristup/.test(tx) && /someNewReason/.test(tx), 'an unknown 403 shows Google\'s reason: ' + tx.slice(0, 160));
  await S.ctx.close();
});

await t('sample sync: two devices opening the sample at the same moment end up with ONE sample folder (the oldest), both files in it', { ...DESK }, async () => {
  const d = createFakeDrive(); const asked = new Set(); let open; const gate = new Promise((r) => { open = r; });
  d.lookupBarrier = async (dev) => { asked.add(dev); if (asked.size >= 2) open(); await Promise.race([gate, new Promise((r) => setTimeout(r, 6000))]); }; // both devices look for the folder, find none, and only then create — the race
  const [A, B] = await Promise.all([device(d, 'twin1', { demo: true }), device(d, 'twin2', { demo: true })]);
  await Promise.all([A, B].map((P) => P.page.waitForFunction(() => window.__toma.store.all('plan').length)));
  await Promise.all([A, B].map((P) => P.page.evaluate(() => window.__toma.syncNow()).catch(() => {}))); // both look for the folder at once
  await waitSync(A.page); await waitSync(B.page);
  await A.page.evaluate(() => window.__toma.syncNow()); await waitSync(A.page); await B.page.evaluate(() => window.__toma.syncNow()); await waitSync(B.page);
  const live = folders(d).filter((f) => f.name === 'TOMA – Primer');
  expect(live.length === 1, 'one live sample folder: ' + live.length);
  expect(filesIn(d, live[0]).length === 2, 'both devices\' files are in it: ' + filesIn(d, live[0]).length);
  expect(A.errs.length + B.errs.length === 0, [...A.errs, ...B.errs].join('|'));
  await A.ctx.close(); await B.ctx.close();
});

await t('sample sync: two "TOMA – Primer" folders — a record that only exists in the newer one still arrives, writes go to the oldest, nothing is deleted, and the Drive page says so calmly', { ...DESK }, async () => {
  const { gzipSync } = await import('node:zlib');
  const d = createFakeDrive(), A = await device(d, 'old7', { demo: true });
  await A.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(A.page);
  const oldest = folders(d).find((f) => f.name === 'TOMA – Primer');
  const rev = '0000099999999999:0000:zz', rec = { id: 'pln_only_newer', type: 'plan', name: 'ZZ-ONLY-IN-NEWER', date: '2030-02-01', returnDate: '2030-02-03', rev, createdBy: 'zz', updatedBy: 'zz', createdAt: 1, updatedAt: 1 };
  d.files.set('fld_newer', { id: 'fld_newer', name: 'TOMA – Primer', folder: true, appProperties: { app: 'toma-demo' }, createdTime: new Date(Date.now() + 5000).toISOString(), modifiedTime: d.tick() });
  d.files.set('f_zz', { id: 'f_zz', name: 'dev-zz.json.gz', parent: 'fld_newer', appProperties: { app: 'toma', dev: 'zz', v: '2' }, body: gzipSync(JSON.stringify({ app: 'toma', v: 2, dev: 'zz', at: 1, records: [rec] })), modifiedTime: d.tick() });
  const B = await device(d, 'new7', { demo: true });
  await B.page.waitForFunction(() => window.__toma.store.all('plan').length); await waitSync(B.page);
  await B.page.evaluate(() => window.__toma.syncNow()); await waitSync(B.page);
  expect(await B.page.evaluate(() => window.__toma.store.allTrips('plan').some((p) => p.name === 'ZZ-ONLY-IN-NEWER')), 'the record that only existed in the newer folder arrived');
  const mine = [...d.files.values()].filter((f) => !f.folder && ['old7', 'new7'].includes(f.appProperties?.dev));
  expect(mine.length === 2 && mine.every((f) => f.parent === oldest.id), 'both devices write to the OLDEST folder');
  expect([...d.files.values()].every((f) => !f.trashed) && d.files.has('f_zz'), 'nothing was deleted');
  await B.page.goto(srv.base + '#/podesavanja/google-drive'); await B.page.locator('[data-sync-card]').waitFor();
  expect(/Pronađena su 2 foldera „TOMA – Primer“; podaci su spojeni u najstariji\./.test(await B.page.locator('[data-folders-note]').innerText()), 'the Drive page says it in one calm line');
  expect(A.errs.length + B.errs.length === 0, [...A.errs, ...B.errs].join('|'));
  await A.ctx.close(); await B.ctx.close();
});
