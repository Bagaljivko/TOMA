// Hotfix v0.28.1 — the screen must stay on while dictating (real-device feedback: the phone's screen timeout stopped the recording)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWakeLock } from '../src/wakelock.js';

function fake({ hidden = false, deny = false } = {}) {
  const log = [], ls = {}, doc = { hidden, addEventListener: (e, f) => { ls[e] = f; }, removeEventListener: (e) => { delete ls[e]; } };
  const nav = { wakeLock: { request: async (kind) => { if (deny) throw new Error('NotAllowedError'); log.push('request:' + kind); const s = { released: false, listeners: [], addEventListener: (_, f) => s.listeners.push(f), release: async () => { s.released = true; log.push('release'); s.listeners.forEach((f) => f()); } }; return s; } } };
  return { nav, doc, log, ls };
}
test('the lock is requested when recording starts and released when it stops', async () => {
  const f = fake(), w = createWakeLock(f);
  await w.acquire(); assert.deepEqual(f.log, ['request:screen']); assert.equal(w.active, true);
  await w.release(); assert.deepEqual(f.log, ['request:screen', 'release']); assert.equal(w.active, false);
  assert.equal(f.ls.visibilitychange, undefined, 'no listener left behind');
});
test('asking twice (Dodaj još) holds one lock; release is safe to call again', async () => {
  const f = fake(), w = createWakeLock(f);
  await w.acquire(); await w.acquire(); assert.equal(f.log.filter((x) => x.startsWith('request')).length, 1);
  await w.release(); await w.release(); assert.equal(f.log.filter((x) => x === 'release').length, 1);
});
test('coming back to the app re-acquires the lock the browser dropped while the page was hidden', async () => {
  const f = fake(), w = createWakeLock(f); let held = null;
  const req = f.nav.wakeLock.request; f.nav.wakeLock.request = async (k) => (held = await req(k));
  await w.acquire();
  f.doc.hidden = true; await held.release(); // the browser drops it when the page is hidden
  assert.equal(w.active, false);
  f.log.length = 0; f.ls.visibilitychange(); assert.deepEqual(f.log, [], 'still hidden: no request');
  f.doc.hidden = false; f.ls.visibilitychange(); await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(f.log, ['request:screen'], 'back and still recording: asked again'); assert.equal(w.active, true);
});
test('a stopped recording does not re-acquire when the planner comes back', async () => {
  const f = fake(), w = createWakeLock(f);
  await w.acquire(); const handler = f.ls.visibilitychange; await w.release(); f.log.length = 0;
  handler?.(); await new Promise((r) => setTimeout(r, 0)); assert.deepEqual(f.log, []);
});
test('where there is no wake lock, or it is denied, nothing breaks and nothing is shown', async () => {
  const none = createWakeLock({ nav: {}, doc: { hidden: false, addEventListener() {}, removeEventListener() {} } });
  await none.acquire(); await none.release(); assert.equal(none.supported, false);
  const d = createWakeLock(fake({ deny: true })); await d.acquire(); assert.equal(d.active, false); await d.release();
});
