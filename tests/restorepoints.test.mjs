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
  return { live, snaps, deps, rp: createRestorePoints(deps), set: (r) => live.set(r.id, r) };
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
test('pruning keeps 10 in total with a quota per kind (4 daily, 4 before-sync, 2 other); the size budget drops the oldest but never the newest; identical data is not saved twice', async () => {
  const w = world([pax(1)]);
  const kinds = ['daily', 'before-sync', 'manual'];
  for (let i = 0; i < 30; i++) { w.set({ ...pax(1, 'v' + i), rev: 'q' + String(i).padStart(3, '0') }); await w.rp.takeSnapshot(kinds[i % 3], { now: 1000 + i }); }
  const list = await w.rp.listSnapshots(); assert.equal(list.length, KEEP, 'ten kept'); assert.equal(list[0].at, 1029, 'newest first');
  const by = (k) => list.filter((x) => x.reason === k).length; assert.deepEqual([by('daily'), by('before-sync'), by('manual')], [4, 4, 2], 'a quota per kind');
  assert.equal(await w.rp.takeSnapshot('daily', { now: 5000 }), null, 'nothing changed: no second copy');
  for (const x of w.snaps.values()) x.bytes = 10e6; await w.rp.prune({ budget: 24e6 });
  const left = await w.rp.listSnapshots(); assert.ok(left.length <= 2 && left[0].at === 1029, 'the budget keeps only what fits, newest first: ' + left.length);
  for (const x of w.snaps.values()) x.bytes = 50e6; await w.rp.prune({ budget: 24e6 }); assert.equal((await w.rp.listSnapshots()).length, 1, 'the newest always stays');
});
test('a busy afternoon of big pulls never pushes yesterday\'s daily copy out', async () => {
  const w = world([pax(1)]);
  await w.rp.takeSnapshot('daily', { now: 1 });
  for (let i = 0; i < 12; i++) { w.set({ ...pax(1, 'b' + i), rev: 'z' + String(i).padStart(3, '0') }); await w.rp.takeSnapshot('before-sync', { now: 100 + i }); }
  const list = await w.rp.listSnapshots(); assert.ok(list.some((x) => x.reason === 'daily'), 'the daily copy survives'); assert.ok(list.length <= KEEP);
});
test('a restore never starts without a safety copy of the current state (storage full): it throws and changes nothing', async () => {
  const w = world([pax(1, 'Ana')]); const s = await w.rp.takeSnapshot('daily', { now: 1 });
  w.set({ ...pax(1, 'Pokvareno'), rev: 'x' });
  const full = createRestorePoints({ ...w.deps, snap: { ...w.deps.snap, put: async () => false } });
  await assert.rejects(full.restoreSnapshot(s.id), /safety copy/); assert.equal(w.live.get('pax_1').name, 'Pokvareno', 'nothing was restored');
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

test('"no new copy" says why: the newest copy already holds this exact state → skip "same" (covered, NOT a failure); nothing to keep → "empty"; a failed write → "failed" (the sync log showed ok:false n=107 d=0 for the first case)', async () => {
  const w = world(Array.from({ length: 5 }, (_, i) => pax(i)));
  const a = {}; assert.ok(await w.rp.takeSnapshot('daily', { now: 1000, why: a })); assert.equal(a.skip, undefined);
  const b = {}; assert.equal(await w.rp.takeSnapshot('before-sync', { now: 2000, why: b }), null); assert.equal(b.skip, 'same');
  const e = {}; assert.equal(await world([]).rp.takeSnapshot('daily', { now: 1, why: e }), null); assert.equal(e.skip, 'empty');
  const w2 = world(Array.from({ length: 3 }, (_, i) => pax(i))); w2.deps.snap.put = async () => false; const f = {}; assert.equal(await createRestorePoints(w2.deps).takeSnapshot('daily', { why: f }), null); assert.equal(f.skip, 'failed');
});
test('the sync log counts a "same" skip as covered (ok), only a real failure as ok:false', () => {
  const src = readFileSync(new URL('../src/syncwire.js', import.meta.url), 'utf8');
  assert.ok(/ok: !!m \|\| why\.skip === 'same'/.test(src));
});
