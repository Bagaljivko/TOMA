// VA — the planner's recordings are kept in the planner's own Drive (TOMA/Snimci) until the trip is archived; never shared.
import { t, expect, srv, browser, DESK, PHONE, createFakeDrive, installDrive, deviceInit } from '../lib.mjs';

async function device(d, dev, ctxOpts = DESK) {
  const ctx = await browser.newContext({ ...ctxOpts, serviceWorkers: 'block' });
  await ctx.route('https://tiles.openfreemap.org/**', (r) => r.fulfill({ status: 204 }));
  await ctx.route('https://script.google.com/**', (r) => r.abort());
  await installDrive(ctx, d, dev); await ctx.addInitScript(deviceInit(dev));
  const page = await ctx.newPage(); await page.goto(srv.base + '#/pregled');
  await page.waitForFunction(() => window.__toma && window.__tomaRecs, null, { timeout: 15000 });
  return { ctx, page };
}

await t('keep recordings (VA): a clip goes to Drive › TOMA › Snimci with its trip and take, the phone copy goes only after Drive has it, nothing is shared; archiving the trip trashes it', { ...DESK }, async () => {
  const d = createFakeDrive(), { ctx, page } = await device(d, 'kr1');
  try {
    const trip = await page.evaluate(() => { const st = window.__toma.store; if (!st.currentTripId()) st.createStarter({ name: 'Zlatibor — jun' }); return st.currentTripId(); });
    await page.evaluate(async (trip) => {
      const { audioPut } = window.__toma.store, { keepClips } = await import('./src/recs.js');
      await audioPut('clipA', new Blob(['voice-one'], { type: 'audio/webm' }));
      keepClips(['clipA'], { tripId: trip, takeId: 'tkA' }); await window.__tomaRecs.run();
    }, trip);
    const recs = [...d.files.values()].filter((f) => f.rec);
    expect(recs.length === 1 && recs[0].appProperties.trip === trip && recs[0].appProperties.take === 'tkA' && recs[0].appProperties.app === 'toma-rec', 'one recording with trip + take: ' + JSON.stringify(recs.map((f) => f.appProperties)));
    expect(Buffer.from(recs[0].body).toString() === 'voice-one', 'the audio itself arrived');
    const snimci = d.files.get(recs[0].parent); const root = d.files.get(snimci?.parents?.[0]);
    expect(snimci?.folder && snimci.name === 'Snimci' && snimci.appProperties.app === 'toma-rec' && root?.name === 'TOMA', 'in TOMA/Snimci (a sub-folder the sync never reads): ' + JSON.stringify([snimci?.name, root?.name]));
    expect([...d.files.values()].every((f) => !f.public), 'nothing is shared by link');
    const left = await page.evaluate(async () => ({ clip: await window.__toma.store.audioGet('clipA'), q: JSON.parse(localStorage.getItem('toma-rec-queue') || '[]').length }));
    expect(left.clip === null && left.q === 0, 'the phone copy is gone after Drive confirmed: ' + JSON.stringify(left));
    await page.evaluate(async (trip) => { const { archiveTrip } = await import('./src/analytics.js'); archiveTrip(trip); }, trip);
    await page.waitForFunction(() => true); for (let i = 0; i < 40 && !recs[0].trashed; i++) await page.waitForTimeout(250);
    expect(recs[0].trashed === true, 'archiving the trip moved the recording to the Drive trash');
    expect(!d.writes.some((w) => w.op === 'delete'), 'trash, not delete');
  } finally { await ctx.close(); }
});

await t('keep recordings (VA): erasing the take trashes its recording (found by its properties in Drive); a clip queued while Drive is unreachable waits and goes later', { ...PHONE }, async () => {
  const d = createFakeDrive(), { ctx, page } = await device(d, 'kr2', PHONE);
  try {
    const trip = await page.evaluate(() => { const st = window.__toma.store; if (!st.currentTripId()) st.createStarter({ name: 'Zlatibor — jun' }); return st.currentTripId(); });
    d.fail = () => 500; // Drive errors: the clip must stay and the queue must keep it
    await page.evaluate(async (trip) => { const { audioPut } = window.__toma.store, { keepClips } = await import('./src/recs.js'); await audioPut('clipB', new Blob(['voice-two'], { type: 'audio/webm' })); keepClips(['clipB'], { tripId: trip, takeId: 'tkB' }); await window.__tomaRecs.run(); }, trip);
    const during = await page.evaluate(async () => ({ clip: !!(await window.__toma.store.audioGet('clipB')), q: JSON.parse(localStorage.getItem('toma-rec-queue') || '[]').length }));
    expect(during.clip && during.q === 1 && ![...d.files.values()].some((f) => f.rec), 'nothing lost while Drive fails: ' + JSON.stringify(during));
    d.fail = null; await page.evaluate(() => { const q = JSON.parse(localStorage.getItem('toma-rec-queue')); q.forEach((x) => { delete x.next; }); localStorage.setItem('toma-rec-queue', JSON.stringify(q)); return window.__tomaRecs.run(); });
    const recs = [...d.files.values()].filter((f) => f.rec);
    expect(recs.length === 1, 'it went when Drive was back: ' + recs.length);
    await page.evaluate(async () => { const { eraseRecs } = await import('./src/recs.js'); await eraseRecs({ take: 'tkB' }, window.__tomaRecs); });
    expect(recs[0].trashed === true, 'erasing the take trashed its recording');
  } finally { await ctx.close(); }
});
