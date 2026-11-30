// Deep multi-device simulation (testing T5): several seeds, long runs, the hard cases — and the sync-format upgrade
// scenario, ready before the first real format change. Fake Drive + device stores from syncfakes.mjs; real engine.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, ownName } from '../src/sync.js';
import { FakeDrive, FakeStore, FakeState, gz, gunz } from './syncfakes.mjs';

let T = Date.parse('2026-12-01T10:00:00Z');
const clock = () => T;
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** A device: real engine over a per-device view of the shared fake Drive that records who wrote which file. */
function makeDevice(d, dev, w, { store, state, acct = 'g-ana', format = 2 } = {}) {
  store ||= new FakeStore(dev, clock); state ||= new FakeState();
  const x = { dev, store, state, acct, format, asked: 0 };
  // format 2 = today's engine (SYNC_V 2, N9g). format 1 = a build from before it (SYNC_V 1), simulated around today's engine by what it can see
  // and write: it writes v1 files, and every v2 file is listed to it as a version it does not know (v3) — so it skips them and says "update".
  // Its own file is shown as current, so the simulation does not rewrite it every round.
  const old = () => x.format === 1;
  const view = {
    folder: () => d.folder(),
    list: async (fid) => (await d.list(fid)).map((f) => (!old() ? f : f.appProperties?.v === '2' ? { ...f, appProperties: { ...f.appProperties, v: '3' } } : f.appProperties?.dev === dev && f.appProperties?.v === '1' ? { ...f, appProperties: { ...f.appProperties, v: '2' } } : f)),
    findOwn: (fid, dv) => d.findOwn(fid, dv),
    download: (id) => d.download(id),
    create: (fid, name, blob, props) => { w.push({ by: dev, file: props.dev }); return d.create(fid, name, blob, old() ? { ...props, v: '1' } : props); },
    update: (id, blob, props) => { w.push({ by: dev, file: d.files.get(id)?.appProperties.dev }); return d.update(id, blob, old() ? { ...props, v: '1' } : props); },
  };
  const build = () => createEngine({
    drive: view, store, state, dev, now: clock, label: dev, log: () => {},
    gzip: (o) => gz(old() ? { ...o, v: 1 } : o), gunzip: (b) => gunz(b),
    account: () => ({ id: x.acct, email: x.acct + '@example.com' }), askDelete: async () => { x.asked++; return 'apply'; },
  });
  x.engine = build();
  x.upgrade = () => { x.format = 2; x.engine = build(); };
  x.sync = (o) => x.engine.round(o).catch((e) => ({ status: 'error', e }));
  return x;
}
/** Newest version of every record any device ever wrote — what every device must end up with. */
function tracker(devs, best = new Map()) {
  for (const x of devs) {
    const orig = x.store.write.bind(x.store);
    x.store.write = (r) => { const cur = best.get(r.id); if (!cur || r.rev > cur.rev) best.set(r.id, r); return orig(r); };
  }
  return best;
}
const snap = (x) => JSON.stringify(x.store.records().map((r) => [r.id, r.rev, !!r.deleted]).sort());
const files = (d) => [...d.files.values()].filter((f) => !f.trashed && f.appProperties?.dev);

function checkAll(d, w, devs, best, label) {
  const s0 = snap(devs[0]);
  for (const x of devs) assert.equal(snap(x), s0, `${label}: ${x.dev} matches ${devs[0].dev}`);
  for (const [id, r] of best) { const have = devs[0].store.map.get(id); assert.ok(have && have.rev === r.rev, `${label}: ${id} has the newest version`); }
  const byDev = new Map(); for (const f of files(d)) byDev.set(f.appProperties.dev, (byDev.get(f.appProperties.dev) || 0) + 1);
  for (const [dv, n] of byDev) assert.equal(n, 1, `${label}: one file for ${dv}`);
  for (const x of w) assert.equal(x.file, x.by, `${label}: ${x.by} wrote only its own file`);
}

for (const seed of [3, 11, 29, 47, 101, 977]) {
  test(`simulation seed ${seed}: 1000 steps, late device, wiped iPhone, wrong account, offline gaps, simultaneous syncs — all identical, nothing lost, own files only`, async () => {
    const r = rng(seed), d = new FakeDrive(), w = [];
    const devs = ['dsk', 'phn', 'tab', 'iph'].map((n) => makeDevice(d, n, w));
    const best = tracker(devs);
    for (let i = 0; i < 25; i++) devs[0].store.create('s' + i, { v: 0 });
    await devs[0].sync();
    const offline = new Set(); let n = 0, late = null;
    for (let step = 0; step < 1000; step++) {
      T += Math.floor(r() * 4);
      if (step === 250) { late = makeDevice(d, 'late', w); devs.push(late); tracker([late], best); await late.sync(); } // joins midway
      if (step === 500) { // the iPhone is wiped: synced first (its data is on Drive), then starts over with a new identity
        const i = devs.findIndex((x) => x.dev === 'iph'); offline.delete(devs[i]); await devs[i].sync(); await devs[i].sync();
        const fresh = makeDevice(d, 'iph2', w); tracker([fresh], best); devs.splice(i, 1, fresh); await fresh.sync({ restore: true });
      }
      if (step === 750) { // someone signs in with another account on the desktop: it must stop, not write
        const x = devs[0]; x.acct = 'g-other'; const before = w.length; const res = await x.sync();
        assert.equal(res.status, 'account'); assert.equal(w.length, before, 'no writes under the wrong account');
        x.acct = 'g-ana';
      }
      const x = devs[Math.floor(r() * devs.length)], live = x.store.live(), k = r();
      if (k < 0.08) { if (offline.has(x)) offline.delete(x); else offline.add(x); continue; }
      if (k < 0.33 || !live.length) x.store.create(`n${n++}`, { v: step, by: x.dev });
      else if (k < 0.85) x.store.edit(live[Math.floor(r() * live.length)].id, { v: step, by: x.dev, photo: k < 0.4 ? 'img/places/petrovaradin.jpg' : undefined });
      else x.store.del(live[Math.floor(r() * live.length)].id);
      if (r() < 0.25) { // several devices sync at the same time
        const group = devs.filter((y) => !offline.has(y) && r() < 0.5);
        await Promise.all(group.map((y) => y.sync()));
      } else if (!offline.has(x) && r() < 0.4) await x.sync();
    }
    for (let k = 0; k < 3; k++) for (const x of devs) await x.sync();
    checkAll(d, w, devs, best, `seed ${seed}`);
    assert.ok(devs[0].store.live().length > 20, 'a real amount of data');
  });
}

test('sync format upgrade (v1 → v2), every update order across 4 devices: old devices say "update" and skip newer files, nobody loses anything, all identical at the end', async () => {
  const perms = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map((p) => [x, ...p])));
  const orders = perms([0, 1, 2, 3]);
  assert.equal(orders.length, 24);
  for (const order of orders) {
    const r = rng(7 + order.join('').charCodeAt(0)), d = new FakeDrive(), w = [];
    const devs = ['dsk', 'phn', 'tab', 'iph'].map((n) => makeDevice(d, n, w, { format: 1 }));
    const best = tracker(devs);
    for (let i = 0; i < 12; i++) devs[i % 4].store.create(`b${i}`, { v: 0 });
    for (let k = 0; k < 2; k++) for (const x of devs) await x.sync();
    for (const idx of order) {
      for (let e = 0; e < 6; e++) { T += 1; const x = devs[Math.floor(r() * 4)], live = x.store.live(); if (r() < 0.4) x.store.create(`c${order.join('')}-${idx}-${e}`, { by: x.dev }); else x.store.edit(live[Math.floor(r() * live.length)].id, { v: e, by: x.dev }); }
      const results = [];
      for (const x of devs) { const newer = files(d).some((f) => f.appProperties.v === '2' && f.appProperties.dev !== x.dev); const res = await x.sync(); results.push([x, res]); if (x.format === 1 && newer) assert.equal(res.status, 'update', `${x.dev} (old app) is told to update`); }
      for (const [x] of results) if (x.format === 1) for (const f of files(d).filter((f) => f.appProperties.v === '2')) {
        const only2 = (await gunz(d.files.get(f.id).body)).records.filter((rec) => !files(d).some((g) => g.appProperties.v === '1' && g.id !== f.id));
        assert.ok(only2.every((rec) => !x.store.map.get(rec.id) || x.store.map.get(rec.id).rev <= rec.rev), `${x.dev} never applies a newer-format file`);
      }
      devs[idx].upgrade();
    }
    for (let k = 0; k < 3; k++) for (const x of devs) await x.sync();
    checkAll(d, w, devs, best, `order ${order.join('')}`);
    assert.equal(files(d).filter((f) => f.appProperties.v === '2').length, 4, 'every updated device ends up with a v2 file');
    for (const f of files(d).filter((f) => f.appProperties.v === '2')) { const b = await gunz(f.body); assert.ok(b.v === 2 && Array.isArray(b.records), 'v2 body: the same shape, only the version marker moved'); }
  }
});
