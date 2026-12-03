// SM, "sample as data": ONE space. The sample agency is ordinary records marked `sample: true`: device-only (never in Drive, never on another device), removable exactly,
// every feature works on them as on any record. Tests: the Drive payload, the tombstone, two devices, on/off, records made inside the sample, Gemini, the tag, the old space's migration.
/* eslint-disable no-unused-vars */
import { t, expect, srv, browser, DESK, createFakeDrive, installDrive, deviceInit } from '../lib.mjs';

const S = (p, fn, arg) => p.evaluate(`(${fn.toString()})(window.__toma.store, ${JSON.stringify(arg ?? null)}, window.__toma)`);
const waitSync = async (p) => { await p.waitForTimeout(250); await p.waitForFunction(() => { const i = window.__toma?.syncInfo(); return i && i.status === 'synced' && !i.pending && !i.busy; }, null, { timeout: 30000 }); };
const syncNow = (p) => p.evaluate(() => window.__toma.syncNow());
const device = async (d, dev, opts = {}) => {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev); await ctx.addInitScript(deviceInit(dev, { demo: true, ...opts })); // demo: true = the sample is on (the device's choice)
  const page = await ctx.newPage(); const errs = [];
  page.on('pageerror', (e) => errs.push(dev + ': ' + e.message));
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma, null, { timeout: 10000 });
  await page.waitForFunction(() => window.__toma.store.all('plan').length === 1, null, { timeout: 10000 });
  return { ctx, page, errs };
};
/** A real trip with a group in it (top level: stays real), made through the store like any record; the open trip is left on the SAMPLE trip again. */
const makeReal = (s) => { const sampleTrip = s.currentTripId(); const p = s.create('plan', { name: 'Pravi plan', trip: 1, order: 5000, date: '2027-03-01', returnDate: '2027-03-03' }); s.setTrip(p.id); const g = s.create('group', { name: 'Pravi razred' }); const x = s.create('passenger', { firstName: 'Mira', lastName: 'Pravić', groupId: g.id }); s.setTrip(sampleTrip); return { plan: p.id, group: g.id, pax: x.id, sampleTrip }; };
const realSnap = (s) => JSON.stringify(s.dump().filter((r) => !r.sample).sort((a, b) => (a.id < b.id ? -1 : 1)));

await t('SM: with the sample on, no sample record (and no tombstone of one) is ever in the Drive payload; real records are', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await device(d, 'dev01'); await waitSync(A.page);
  const ids = await S(A.page, makeReal); await waitSync(A.page);
  const pax = await S(A.page, (s) => { const x = s.all('passenger')[0]; s.remove(x.id); return x.id; }); // a SAMPLE traveler deleted
  const tomb = await S(A.page, (s, id) => { const r = s.dump().find((x) => x.id === id); return { deleted: !!r?.deleted, sample: r?.sample === true }; }, pax);
  expect(tomb.deleted && tomb.sample, 'the tombstone of a sample record carries the flag: ' + JSON.stringify(tomb));
  await syncNow(A.page); await waitSync(A.page);
  const f = d.read('dev01'), recs = f?.records || [];
  expect(recs.some((r) => r.id === ids.plan) && recs.some((r) => r.id === ids.group) && recs.some((r) => r.id === ids.pax), 'the real records are in Drive: ' + recs.map((r) => r.id).join());
  expect(!recs.some((r) => r.sample), 'no sample record in Drive');
  const folders = [...d.files.values()].filter((f) => f.folder && !f.trashed).map((f) => f.name);
  expect(folders.length === 1 && folders[0] === 'TOMA', 'one Drive folder, "TOMA", and no "TOMA – Primer": ' + folders.join());
  expect(!recs.some((r) => r.id === ids.sampleTrip || r.id === pax), 'neither the sample trip nor the tombstone of a deleted sample traveler is in Drive');
  expect(A.errs.length === 0, A.errs.join('|'));
  await A.ctx.close();
});

await t('SM: a second device never receives the sample, and one device deleting a sample record never deletes it on the other', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await device(d, 'dev01'), B = await device(d, 'dev02'); await waitSync(A.page); await waitSync(B.page);
  const ids = await S(A.page, makeReal); await waitSync(A.page);
  const before = await S(B.page, (s) => s.all('passenger').length);
  await S(A.page, (s) => { for (const x of s.all('passenger')) s.remove(x.id); }); // every sample traveler deleted on A
  await syncNow(A.page); await waitSync(A.page); await syncNow(B.page); await waitSync(B.page);
  const b = await S(B.page, (s, id) => ({ pax: s.all('passenger').length, real: !!s.getAny(id.plan), realPax: !!s.getAny(id.pax) }), ids);
  expect(b.pax === before && before > 0, `B keeps its own sample travelers: ${before} → ${b.pax}`);
  expect(b.real && b.realPax, 'B received the real trip: ' + JSON.stringify(b));
  const samples = await S(B.page, (s) => s.dump().filter((r) => r.sample).length);
  expect(samples > 0, 'B has its own sample');
  const inA = await S(A.page, (s) => s.dump().filter((r) => r.sample && r.id.startsWith('pln_')).map((r) => r.id)); // (A and B hold the same fixed seed ids; nothing crossed over)
  expect(!(d.read('dev01')?.records || []).some((r) => r.sample) && !(d.read('dev02')?.records || []).some((r) => r.sample), 'no sample record in either file');
  await A.ctx.close(); await B.ctx.close();
});

await t('SM: sample on → off → on leaves every real record byte-identical; off removes exactly the sample records', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await device(d, 'dev01'); await waitSync(A.page);
  const ids = await S(A.page, makeReal);
  const snap = await S(A.page, realSnap);
  const n = await S(A.page, async (s) => { const c = s.sampleRecords().length; await s.setDemo(false); return c; });
  expect(n > 10, 'there were sample records: ' + n);
  const off = await S(A.page, (s) => ({ left: s.sampleRecords().length, on: s.sampleOn() }));
  expect(off.left === 0 && off.on === false, 'off removes every sample record: ' + JSON.stringify(off));
  expect((await S(A.page, realSnap)) === snap, 'real records are byte-identical after OFF');
  const back = await S(A.page, async (s, _a, T) => { await s.setDemo(true, T.seedAll); return { n: s.sampleRecords().length, on: s.sampleOn() }; });
  expect(back.n > 10 && back.on, 'on brings the sample back: ' + JSON.stringify(back));
  expect((await S(A.page, realSnap)) === snap, 'real records are byte-identical after ON again');
  await syncNow(A.page); await waitSync(A.page);
  const recs = d.read('dev01')?.records || [];
  expect(!recs.some((r) => r.sample) && !recs.some((r) => r.deleted && r.sample), 'switching on and off never writes anything about the sample to Drive');
  expect(A.errs.length === 0, A.errs.join('|')); await A.ctx.close();
});

await t('SM: a record made INSIDE a sample trip is sample (tag, never in Drive, goes with Off, counted in the warning); a new top-level trip or group stays real', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await device(d, 'dev01'); await waitSync(A.page);
  const r = await S(A.page, (s) => { const inside = s.create('group', { name: 'U primeru' }); const px = s.create('passenger', { firstName: 'Ana', lastName: 'Uprimeru', groupId: inside.id }); const top = s.create('plan', { name: 'Novo pravo', trip: 1, order: 6000 }); return { inside: inside.id, px: px.id, top: top.id, flags: [inside.sample === true, px.sample === true, top.sample === true], edits: s.sampleEdits() }; });
  expect(r.flags[0] && r.flags[1] && !r.flags[2], 'inside the sample = sample, a new trip = real: ' + JSON.stringify(r.flags));
  expect(r.edits >= 2, 'the warning counts what the person made inside the sample: ' + r.edits);
  await syncNow(A.page); await waitSync(A.page);
  const recs = d.read('dev01')?.records || [];
  expect(!recs.some((x) => x.id === r.inside || x.id === r.px) && recs.some((x) => x.id === r.top), 'only the real trip reached Drive');
  await S(A.page, (s) => s.setDemo(false));
  const gone = await S(A.page, (s, ids) => ({ inside: !!s.getAny(ids.inside), px: !!s.getAny(ids.px), top: !!s.getAny(ids.top) }), r);
  expect(!gone.inside && !gone.px && gone.top, 'off removes what was made inside the sample and keeps the real trip: ' + JSON.stringify(gone));
  await A.ctx.close();
});

await t('SM: Gemini and its synced key work with the sample on (no demo early return): the key record is a normal record and reaches Drive', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await device(d, 'dev01'); await waitSync(A.page);
  await A.page.evaluate(() => { localStorage.setItem('toma-gemini-key', JSON.stringify('AIza-test-key-123')); dispatchEvent(new Event('toma-gemini')); });
  await A.page.waitForFunction(() => window.__toma.store.getAny('cfg_gemini')?.key === 'AIza-test-key-123', null, { timeout: 8000 });
  await syncNow(A.page); await waitSync(A.page);
  const rec = (d.read('dev01')?.records || []).find((x) => x.id === 'cfg_gemini');
  expect(rec && !rec.sample, 'the key record is in Drive and is not a sample record');
  await A.ctx.close();
});

await t('SM: the "Primer" tag is on sample groups and trips, never on real ones', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await device(d, 'dev01'); await waitSync(A.page);
  const ids = await S(A.page, makeReal);
  await A.page.evaluate(() => { location.hash = '#/grupe'; }); await A.page.locator('.tix-row').first().waitFor();
  const onSample = await A.page.locator('.tix-row [data-sample-tag]').count();
  expect(onSample > 0, 'the sample trip shows the tag');
  await S(A.page, (s, id) => s.setTrip(id.plan), ids); await A.page.evaluate(() => { location.hash = '#/pregled'; }); // (the trip is switched in this tab: the Grupe screen is drawn again for it)
  await A.page.evaluate(() => { location.hash = '#/grupe'; });
  await A.page.waitForFunction((id) => window.__toma.store.currentTripId() === id, ids.plan, { timeout: 8000 });
  await A.page.locator('.tix-row').first().waitFor({ timeout: 10000 });
  expect((await A.page.locator('[data-sample-tag]').count()) === 0, 'the real trip shows none');
  await A.ctx.close();
});

await t('SM: the sample is device-only everywhere it is shown: Settings says so, and the guide link of a SAMPLE group is not made in Drive (a note and the preview only)', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await device(d, 'dev01'); await waitSync(A.page);
  await A.page.evaluate(() => { location.hash = '#/podesavanja/google-drive'; });
  await A.page.locator('.sync-what').waitFor();
  expect(/samo na ovom uređaju/i.test(await A.page.locator('.sync-what').innerText()), 'Settings: the sample stays on this device: ' + await A.page.locator('.sync-what').innerText());
  const gid = await S(A.page, (s) => s.all('group')[0].id);
  await A.page.evaluate((id) => { location.hash = '#/grupe/' + id; }, gid);
  await A.page.locator('[data-act=guideLink]').click(); await A.page.locator('.gl-sheet [data-gl-sample]').waitFor();
  expect((await A.page.locator('.gl-sheet [data-act=glMake]').count()) === 0, 'no "make the link" button for a sample group');
  const writes = d.writes.filter((w) => /create|upload|POST/i.test(JSON.stringify(w)) && /\.toma-list|guide/i.test(JSON.stringify(w))).length;
  expect(writes === 0, 'nothing was written to Drive for it: ' + JSON.stringify(d.writes.slice(-3)));
  await A.ctx.close();
});

await t('SM: switching the sample off and on while a sync round is in flight never puts a sample record in Drive and never loses a pending real edit', { ...DESK }, async () => {
  const d = createFakeDrive(), A = await device(d, 'dev01'); await waitSync(A.page);
  const ids = await S(A.page, makeReal); await waitSync(A.page);
  d.delay = () => 500; // a slow Drive keeps the round open
  await S(A.page, (s) => { const g = s.all('group', (x) => x.sample !== true)[0] || s.getAny(s.dump().find((r) => r.type === 'group' && !r.sample).id); s.update(g.id, { name: 'Preimenovan pravi razred' }); });
  const round = A.page.evaluate(() => window.__toma.syncNow()).catch(() => {});
  await A.page.waitForTimeout(150);
  await S(A.page, async (s, _a, T) => { await s.setDemo(false); await s.setDemo(true, T.seedAll); });
  await round; d.delay = 0; await syncNow(A.page); await waitSync(A.page);
  const recs = d.read('dev01')?.records || [];
  expect(!recs.some((r) => r.sample), 'no sample record in Drive');
  expect(recs.some((r) => r.type === 'group' && r.name === 'Preimenovan pravi razred'), 'the pending real edit reached Drive');
  expect(A.errs.length === 0, A.errs.join('|')); await A.ctx.close();
});

/** An old build's sample space: the database `toma` (own database, schema of the old store) with records and meta, written from a same-origin page before the app starts. */
const oldSpace = async (ctx, { inSample, records }) => {
  const p = await ctx.newPage(); await p.goto(srv.base + 'sw.js');
  await p.evaluate(({ inSample, records }) => new Promise((res, rej) => {
    localStorage.setItem('toma-demo', String(inSample));
    const rq = indexedDB.open('toma', 2);
    rq.onupgradeneeded = () => { const db = rq.result; db.createObjectStore('records', { keyPath: 'id' }).createIndex('type', 'type'); db.createObjectStore('outbox'); db.createObjectStore('meta'); db.createObjectStore('mine'); };
    rq.onsuccess = () => { const db = rq.result, tx = db.transaction(['records', 'meta'], 'readwrite'); records.forEach((r) => tx.objectStore('records').put(r)); tx.objectStore('meta').put(1, 'seeded'); tx.objectStore('meta').put(7, 'seedVersion'); tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error); };
    rq.onerror = () => rej(rq.error);
  }), { inSample, records });
  await p.close();
};
const OLD = [{ id: 'pln_old', type: 'plan', name: 'Stari primer', trip: 1, order: 1, rev: '0000000000000001:0000:seed', updatedBy: 'seed' }, { id: 'grp_old', type: 'group', name: 'Moja grupa u primeru', planId: 'pln_old', rev: '0000000100000000:0000:abc123', updatedBy: 'u-planer' }, { id: 'pax_gone', type: 'passenger', deleted: true, rev: '0000000100000000:0001:abc123' }];

await t('SM: migration — a device that was in the OLD sample space keeps its sample (and what it did there) as sample records of the one space; running again changes nothing; the old database stays as a fallback', { ...DESK }, async () => {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); await ctx.route('https://script.google.com/**', (r) => r.abort());
  await oldSpace(ctx, { inSample: true, records: OLD });
  const page = await ctx.newPage(); const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store.getAny('grp_old'), null, { timeout: 15000 });
  const a = await S(page, (s) => ({ grp: s.getAny('grp_old'), plan: s.getAny('pln_old'), gone: s.dump().find((r) => r.id === 'pax_gone'), on: s.sampleOn(), n: s.dump().length }));
  expect(a.grp?.sample === true && a.plan?.sample === true && a.gone?.sample === true && a.grp.name === 'Moja grupa u primeru', 'the old sample records (edits and tombstones too) are sample records now: ' + JSON.stringify(a));
  expect(a.on === true, 'the sample is on, as it was');
  const flag = await page.evaluate(() => localStorage.getItem('toma-sample-migrated'));
  expect(flag === '1', 'migration flag set: ' + flag);
  await page.reload(); await page.waitForFunction(() => window.__toma?.store.getAny('grp_old'));
  const b = await S(page, (s) => s.dump().length);
  expect(b === a.n, `a second start copies nothing again (${a.n} → ${b})`);
  const names = await page.evaluate(async () => (await indexedDB.databases()).map((d) => d.name));
  expect(names.includes('toma'), 'the old database is kept for one release: ' + names);
  expect(errs.length === 0, errs.join('|')); await ctx.close();
});

await t('SM: migration — a device that was in REAL data gets no copy of the old sample and the sample is off', { ...DESK }, async () => {
  const ctx = await browser.newContext({ ...DESK, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 })); await ctx.route('https://script.google.com/**', (r) => r.abort());
  await oldSpace(ctx, { inSample: false, records: OLD });
  const page = await ctx.newPage(); await page.goto(srv.base + '#/pregled'); await page.waitForFunction(() => window.__toma?.store, null, { timeout: 15000 });
  await page.waitForFunction(() => localStorage.getItem('toma-sample-migrated') === '1');
  const a = await S(page, (s) => ({ old: !!s.getAny('grp_old'), on: s.sampleOn(), samples: s.sampleRecords().length }));
  expect(!a.old && a.on === false && a.samples === 0, 'nothing of the old sample appears, the sample stays off: ' + JSON.stringify(a));
  await ctx.close();
});
