import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeRecords, createEngine, deletions, massDelete, ownName, SYNC_V } from '../src/sync.js';
import { FakeDrive, FakeStore, FakeState, gz, gunz } from './syncfakes.mjs';

let T = Date.parse('2026-12-01T10:00:00Z');
const clock = () => T;
function device(dev, drive, o = {}) {
  const store = o.store || new FakeStore(dev, clock), state = o.state || new FakeState(), asked = [];
  const acct = { id: o.acct || 'g-ana', email: 'ana@example.com' };
  const engine = createEngine({ drive, store, state, dev, now: clock, gzip: gz, gunzip: gunz, label: dev, account: () => acct, askDelete: async (q) => { asked.push(q); return o.answer || 'keep'; }, log: () => {} });
  return { dev, store, state, engine, asked, acct, sync: (opts) => engine.round(opts) };
}
const ids = (s) => s.live().map((r) => r.id).sort();

test('newest rev wins per record, tombstones included', () => {
  const a = [{ id: 'x', rev: '0000001000000000:0000:aa', v: 1 }, { id: 'y', rev: '0000001000000000:0000:aa', v: 1 }];
  const b = [{ id: 'x', rev: '0000001000000000:0001:bb', v: 2 }, { id: 'y', rev: '0000000999999999:0009:bb', deleted: true }];
  const out = Object.fromEntries(mergeRecords(a, b).map((r) => [r.id, r]));
  assert.equal(out.x.v, 2);
  assert.equal(out.y.v, 1);
  const del = mergeRecords(a, [{ id: 'y', rev: '0000002000000000:0000:bb', deleted: true }]).find((r) => r.id === 'y');
  assert.equal(del.deleted, true);
});
test('order of inputs does not matter', () => {
  const a = [{ id: 'x', rev: '0000001000000000:0000:aa' }], b = [{ id: 'x', rev: '0000001000000000:0000:bb' }];
  assert.deepEqual(mergeRecords(a, b), mergeRecords(b, a));
});

test('two devices: create on one, appears on the other; edit travels back', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  A.store.create('p1', { firstName: 'Ana' });
  await A.sync();
  const r = await B.sync();
  assert.equal(r.first, true);
  assert.equal(B.store.get('p1').firstName, 'Ana');
  T += 1000; B.store.edit('p1', { firstName: 'Ana M.' });
  await B.sync(); await A.sync();
  assert.equal(A.store.get('p1').firstName, 'Ana M.');
});

test('each device writes only its own file, with the agreed shape and appProperties', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  A.store.create('p1'); B.store.create('p2');
  await A.sync(); await B.sync(); T += 1000; A.store.edit('p1', { x: 1 }); await A.sync();
  const names = [...d.files.values()].map((f) => f.name).sort();
  assert.deepEqual(names, [ownName('aaa'), ownName('bbb')]);
  const fa = [...d.files.values()].find((f) => f.name === ownName('aaa'));
  assert.deepEqual(fa.appProperties, { app: 'toma', dev: 'aaa', v: String(SYNC_V), label: 'aaa' }); // label: device name for the list
  const body = d.read('aaa');
  assert.equal(body.app, 'toma'); assert.equal(body.v, 1); assert.equal(body.dev, 'aaa'); assert.ok(body.at > 0);
  assert.deepEqual(body.records.map((r) => r.id), ['p1'], 'only what this device changed — not B\'s record it pulled');
});

test('push rewrites EVERY record this device ever changed, not just the outbox', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  A.store.create('p1'); A.store.create('p2'); await A.sync();
  T += 1000; A.store.edit('p2', { v: 2 }); await A.sync();
  assert.deepEqual(d.read('aaa').records.map((r) => r.id).sort(), ['p1', 'p2']);
});

test('nothing to send → no upload; changed during upload → stays queued', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  A.store.create('p1'); await A.sync();
  const before = d.calls.filter((c) => c === 'update' || c === 'create').length;
  await A.sync();
  assert.equal(d.calls.filter((c) => c === 'update' || c === 'create').length, before, 'no upload without changes');
  T += 1000; A.store.edit('p1', { v: 1 });
  const orig = d.update.bind(d);
  d.update = async (...a) => { T += 1; A.store.edit('p1', { v: 2 }); return orig(...a); }; // an edit lands mid-upload
  await A.sync();
  assert.equal((await A.store.outbox()).size, 1, 'the newer edit is still waiting');
  d.update = orig; await A.sync();
  assert.equal(d.read('aaa').records[0].v, 2);
  assert.equal((await A.store.outbox()).size, 0);
});

test('pull downloads only files whose modifiedTime changed and never the own file', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  A.store.create('p1'); await A.sync(); B.store.create('p2'); await B.sync();
  d.calls = []; await A.sync();
  assert.equal(d.calls.filter((c) => c === 'download').length, 1, 'B\'s new file only');
  d.calls = []; await A.sync();
  assert.equal(d.calls.filter((c) => c === 'download').length, 0, 'nothing changed → nothing downloaded');
});

test('edits on both sides converge: higher rev wins everywhere; deletes win the same way; unknown fields kept', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  A.store.create('p1', { n: 0 }); A.store.create('p2'); await A.sync(); await B.sync();
  T += 1000; A.store.edit('p1', { n: 'A' });
  T += 1000; B.store.edit('p1', { n: 'B', futureField: { keep: true } }); B.store.del('p2');
  await A.sync(); await B.sync(); await A.sync();
  assert.equal(A.store.get('p1').n, 'B'); assert.equal(B.store.get('p1').n, 'B');
  assert.deepEqual(A.store.get('p1').futureField, { keep: true });
  assert.equal(A.store.get('p2'), null); assert.equal(B.store.get('p2'), null);
});

test('every remote rev is observed: the local clock never falls behind another device', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  d.folders.push('fld_x'); A.state.set('sync-folder', 'fld_x');
  const future = `${String(T + 5e6).padStart(16, '0')}:0007:zzz`;
  d.put(ownName('zzz'), { app: 'toma', v: 1, dev: 'zzz', at: T, records: [{ id: 'p9', type: 'passenger', rev: future }] }, { app: 'toma', dev: 'zzz', v: '1' });
  await A.sync();
  A.store.create('p10');
  assert.ok(A.store.get('p10').rev > future, 'a new local edit is newer than anything seen');
});

test('a file from a newer app version is not applied → "update the app"; a corrupt file is skipped', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  d.folders.push('fld_x'); A.state.set('sync-folder', 'fld_x');
  const rev = `${String(T).padStart(16, '0')}:0000:`;
  d.put(ownName('nnn'), { app: 'toma', v: 2, dev: 'nnn', records: [{ id: 'new1', rev: rev + 'nnn' }] }, { app: 'toma', dev: 'nnn', v: '2' });
  d.put(ownName('ccc'), null, { app: 'toma', dev: 'ccc', v: '1' }, Buffer.from('not gzip at all'));
  d.put(ownName('ok1'), { app: 'toma', v: 1, dev: 'ok1', records: [{ id: 'good', type: 'passenger', rev: rev + 'ok1' }] }, { app: 'toma', dev: 'ok1', v: '1' });
  const r = await A.sync();
  assert.equal(r.status, 'update');
  assert.equal(r.corrupt, 1);
  assert.equal(A.store.get('new1'), null);
  assert.ok(A.store.get('good'));
});

test('mass delete asks; "keep" keeps them on every device; "apply" deletes; first sync and restore never ask', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  for (let i = 0; i < 20; i++) A.store.create('p' + i);
  await A.sync();
  await B.sync(); assert.equal(B.asked.length, 0, 'first sync does not ask');
  T += 1000; for (let i = 0; i < 12; i++) A.store.del('p' + i);
  await A.sync(); await B.sync();
  assert.equal(B.asked.length, 1); assert.equal(B.asked[0].count, 12);
  assert.equal(ids(B.store).length, 20, 'kept on B');
  await A.sync();
  assert.equal(ids(A.store).length, 20, 'kept records travel back to A');
  // apply
  const C = device('ccc', d, { answer: 'apply' }); await C.sync();
  T += 1000; for (let i = 0; i < 12; i++) A.store.del('p' + i);
  await A.sync(); await C.sync();
  assert.equal(C.asked.length, 1); assert.equal(ids(C.store).length, 8);
  // restore never asks
  const R = device('rrr', d); R.state.set('sync-at', 1); R.store.create('p0'); for (let i = 1; i < 20; i++) R.store.create('p' + i);
  await R.sync({ restore: true });
  assert.equal(R.asked.length, 0);
  assert.equal(massDelete(1, 3), false, 'one delete never asks');
  assert.equal(massDelete(11, 1000), true); assert.equal(massDelete(3, 10), true);
  assert.equal(deletions(new Map([['a', { id: 'a', rev: '1' }]]), [{ id: 'a', rev: '2', deleted: true }]), 1);
});

test('a different Google account stops and asks; nothing is written until confirmed', async () => {
  const d = new FakeDrive(), state = new FakeState(), store = new FakeStore('aaa', clock);
  const A = device('aaa', d, { state, store }); store.create('p1'); await A.sync();
  const other = device('aaa', d, { state, store, acct: 'g-other' });
  d.calls = [];
  const r = await other.sync();
  assert.equal(r.status, 'account');
  assert.equal(d.calls.length, 0, 'no Drive calls at all');
  const ok = await other.sync({ adoptAccount: true });
  assert.equal(ok.status, 'ok');
  assert.equal(state.get('sync-account').id, 'g-other');
});

test('own file id forgotten → found by appProperties (no duplicate); own file deleted in Drive → recreated; folder deleted → recreated', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  A.store.create('p1'); await A.sync();
  A.state.del('sync-file'); T += 1000; A.store.edit('p1', { v: 1 }); await A.sync();
  assert.equal([...d.files.values()].filter((f) => f.name === ownName('aaa')).length, 1);
  const own = [...d.files.values()].find((f) => f.name === ownName('aaa')); own.trashed = true;
  T += 1000; A.store.edit('p1', { v: 2 }); await A.sync();
  assert.equal(d.read('aaa').records[0].v, 2);
  d.folders = []; T += 1000; A.store.edit('p1', { v: 3 }); await A.sync();
  assert.equal(d.folders.length, 1); assert.equal(d.read('aaa').records[0].v, 3);
});

test('wiped device rebuilds everything from Drive', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  for (let i = 0; i < 30; i++) A.store.create('p' + i);
  await A.sync(); await B.sync();
  T += 1000; for (let i = 0; i < 25; i++) B.store.del('p' + i); // a lot gone on B, would normally ask…
  const fresh = device('new', d); // …but a wiped device (new id, empty) just rebuilds, merged state included
  await A.sync();
  await fresh.sync({ restore: true });
  assert.deepEqual(ids(fresh.store), ids(A.store));
});

test('tombstones go after 60 days, only when every device file is newer than the deletion', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  A.store.create('p1'); await A.sync(); await B.sync();
  T += 1000; A.store.del('p1'); await A.sync();
  d.t = T + 61 * 864e5; T += 61 * 864e5; // B has not been back since: its file is older than the deletion
  await A.sync();
  assert.ok(A.store.map.has('p1'), 'kept while B has not synced since');
  await B.sync(); T += 1000; await A.sync();
  assert.equal(A.store.map.has('p1'), false, 'purged once every device file is newer');
  T += 1000; await B.sync();
});

test('first sign-in merges what is already on the device with Drive', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  A.store.create('a1'); await A.sync();
  B.store.create('b1');
  await B.sync(); await A.sync();
  assert.deepEqual(ids(A.store), ['a1', 'b1']); assert.deepEqual(ids(B.store), ['a1', 'b1']);
});

test('one change event per batch, however many records come in', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  for (let i = 0; i < 50; i++) A.store.create('p' + i);
  await A.sync(); await B.sync();
  assert.equal(B.store.events, 1);
});

test('4 devices, random edits and sync order, offline gaps → all end identical', async () => {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const d = new FakeDrive(), devs = ['dsk', 'phn', 'tab', 'iph'].map((n) => device(n, d));
  let n = 0;
  for (let step = 0; step < 300; step++) {
    T += Math.floor(rnd() * 3); // clocks often equal → counters + device id break ties
    const x = devs[Math.floor(rnd() * 4)], live = x.store.live(), r = rnd();
    if (r < 0.35 || !live.length) x.store.create('p' + n++, { v: 0 });
    else if (r < 0.8) x.store.edit(live[Math.floor(rnd() * live.length)].id, { v: step, by: x.dev });
    else if (r < 0.9) x.store.del(live[Math.floor(rnd() * live.length)].id);
    else if (rnd() < 0.7) await x.sync(); // the rest of the time this device is "offline"
  }
  for (let k = 0; k < 2; k++) for (const x of devs) await x.sync();
  const snap = (x) => JSON.stringify(x.store.records().filter((r) => !r.deleted).sort((a, b) => a.id.localeCompare(b.id)));
  for (const x of devs.slice(1)) assert.equal(snap(x), snap(devs[0]), x.dev + ' matches');
  assert.ok(devs[0].store.live().length > 10);
});

test('Drive errors surface (for backoff) and leave the outbox intact', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  A.store.create('p1');
  d.fail = (op) => op === 'create'; d.failStatus = 503;
  await assert.rejects(A.sync(), (e) => e.status === 503);
  assert.equal((await A.store.outbox()).size, 1);
  d.fail = null; await A.sync();
  assert.equal((await A.store.outbox()).size, 0);
});
