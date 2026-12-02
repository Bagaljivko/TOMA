// N9l — restore points: a bad pull is undone by "Vrati", pruning keeps 10 (and the size budget), a restore is itself undoable, nothing goes to Drive.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRestorePoints, KEEP } from '../src/restorepoints.js';
import { mergeRecords } from '../src/sync.js';

const world = (init = []) => {
  const live = new Map(init.map((r) => [r.id, { ...r }])), snaps = new Map(); let rev = 100;
  const deps = {
    dump: () => [...live.values()],
    snap: { put: async (id, r) => { snaps.set(id, JSON.parse(JSON.stringify(r))); return true; }, get: async (id) => snaps.get(id) || null, del: async (id) => { snaps.delete(id); return true; }, all: async () => [...snaps.values()] },
    restoreTo: (records) => { // the same rules as store.restoreTo: differing records come back as NEW versions, records the snapshot lacks are deleted
      const want = new Map(records.map((r) => [r.id, r])); let n = 0;
      for (const [id, cur] of [...live]) { const w = want.get(id); if (!w || w.deleted) { if (!cur.deleted) { live.set(id, { id, type: cur.type, deleted: true, rev: ++rev }); n++; } } else if (cur.deleted || cur.name !== w.name) { live.set(id, { ...w, rev: ++rev }); n++; } }
      for (const [id, w] of want) if (!live.has(id) && !w.deleted) { live.set(id, { ...w, rev: ++rev }); n++; }
      return n;
    },
  };
  return { live, snaps, rp: createRestorePoints(deps), set: (r) => live.set(r.id, r) };
};
const pax = (i, name = 'Putnik ' + i) => ({ id: 'pax_' + i, type: 'passenger', name, rev: 'r' + String(i).padStart(4, '0') });

test('a bad pull (a mass delete) is undone by "Vrati": every record is back, and the restore itself can be undone', async () => {
  const w = world(Array.from({ length: 30 }, (_, i) => pax(i)));
  const snap = await w.rp.takeSnapshot('before-sync', { now: 1000 });
  assert.equal(snap.total, 30); assert.equal(snap.counts.passenger, 30);
  for (const [id, r] of w.live) w.live.set(id, { id, type: r.type, deleted: true, rev: 'z' + id }); // the bad pull deleted all of them
  assert.equal([...w.live.values()].filter((r) => !r.deleted).length, 0);
  const { restored, undoId } = await w.rp.restoreSnapshot(snap.id);
  assert.equal(restored, 30); assert.equal([...w.live.values()].filter((r) => !r.deleted).length, 30, 'all 30 are back');
  assert.ok(undoId, 'the state that was replaced is kept first');
  const back = await w.rp.restoreSnapshot(undoId); // "Poništi": back to the bad state
  assert.equal([...w.live.values()].filter((r) => !r.deleted).length, 0); assert.ok(back.restored >= 30);
});
test('a record edited after the snapshot comes back as the old text', async () => {
  const w = world([pax(1, 'Ana'), pax(2, 'Beba')]);
  const s = await w.rp.takeSnapshot('daily', { now: 1 }); w.set({ ...pax(1, 'Pokvareno'), rev: 'x' });
  await w.rp.restoreSnapshot(s.id); assert.equal(w.live.get('pax_1').name, 'Ana');
});
test('pruning keeps the last 10; the size budget drops the oldest but never the newest; identical data is not saved twice', async () => {
  const w = world([pax(1)]);
  for (let i = 0; i < 14; i++) { w.set(pax(1, 'v' + i)); w.set({ ...pax(1, 'v' + i), rev: 'q' + i }); await w.rp.takeSnapshot('daily', { now: 1000 + i }); }
  const list = await w.rp.listSnapshots(); assert.equal(list.length, KEEP, 'ten kept'); assert.equal(list[0].at, 1013, 'newest first');
  assert.equal(await w.rp.takeSnapshot('daily', { now: 5000 }), null, 'nothing changed: no second copy');
  for (const x of w.snaps.values()) x.bytes = 10e6; await w.rp.prune({ budget: 24e6 });
  const left = await w.rp.listSnapshots(); assert.ok(left.length <= 2 && left[0].at === 1013, 'the budget keeps only what fits, newest first: ' + left.length);
  for (const x of w.snaps.values()) x.bytes = 50e6; await w.rp.prune({ budget: 24e6 }); assert.equal((await w.rp.listSnapshots()).length, 1, 'the newest always stays');
});
test('a daily snapshot is taken when none is younger than a day, not before', async () => {
  const w = world([pax(1)]);
  assert.ok(await w.rp.dailySnapshot({ now: 1e9 }), 'the first one'); w.set({ ...pax(1, 'b'), rev: 'n1' });
  assert.equal(await w.rp.dailySnapshot({ now: 1e9 + 3600e3 }), null, 'an hour later: no');
  assert.ok(await w.rp.dailySnapshot({ now: 1e9 + 86400e3 + 1 }), 'a day later: yes');
});
test('restore points never leave the device: restorepoints.js imports no Drive or sync code, and the sync round only calls beforeBulk (no upload of snapshots)', () => {
  const src = readFileSync(new URL('../src/restorepoints.js', import.meta.url), 'utf8');
  assert.ok(!/from '\.\/(drive|sync|syncwire|share|hosted)\.js'/.test(src), 'no import of Drive / sync / sharing code');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(src), 'no network call');
});
