import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeRecords, createEngine, deletions, massDelete, ownName, SYNC_V } from '../src/sync.js';
import { FakeDrive, FakeStore, FakeState, gz, gunz } from './syncfakes.mjs';

let T = Date.parse('2026-12-01T10:00:00Z');
const clock = () => T;
function device(dev, drive, o = {}) {
  const store = o.store || new FakeStore(dev, clock), state = o.state || new FakeState(), asked = [];
  const acct = { id: o.acct || 'g-ana', email: 'ana@example.com' };
  const engine = createEngine({ drive, store, state, dev, now: clock, gzip: gz, gunzip: gunz, label: dev, account: () => acct, askDelete: async (q) => { asked.push(q); return o.answer || 'keep'; }, beforeBulk: o.beforeBulk, writeBlocked: o.writeBlocked, log: () => {} });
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
  assert.equal(body.app, 'toma'); assert.equal(body.v, SYNC_V); assert.equal(body.dev, 'aaa'); assert.ok(body.at > 0);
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

test('a file from a newer app version (v3, one this build does not know) is not applied → "update the app"; a corrupt file is skipped', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  d.folders.push('fld_x'); A.state.set('sync-folder', 'fld_x');
  const rev = `${String(T).padStart(16, '0')}:0000:`;
  d.put(ownName('nnn'), { app: 'toma', v: 3, dev: 'nnn', records: [{ id: 'new1', rev: rev + 'nnn' }] }, { app: 'toma', dev: 'nnn', v: '3' });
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

test('rate limit / outage: errors for many rounds in a row keep the outbox; recovery sends everything, nothing lost', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  A.store.create('p1'); await A.sync(); await B.sync();
  d.fail = () => true; d.failStatus = 429;
  for (let i = 0; i < 12; i++) { T += 3600e3; A.store.edit('p1', { v: i }); A.store.create('n' + i); await assert.rejects(A.sync()); }
  assert.equal((await A.store.outbox()).size, 13, 'everything still waiting');
  d.fail = null; await A.sync(); await B.sync();
  assert.equal(B.store.get('p1').v, 11); assert.equal(ids(B.store).length, 13);
});

test('a stale device (weeks behind, two weeks of failed uploads) comes back: nothing lost, nothing older overwrites newer, photos and links survive', async () => {
  const d = new FakeDrive(), A = device('aaa', d), S = device('sss', d);
  A.store.create('g1', { type: 'group', name: 'Grupa', photo: 'img/places/kalemegdan.jpg' });
  A.store.create('p1', { firstName: 'Ana', wantsWith: ['p2'] }); A.store.create('p2', { firstName: 'Bojan' });
  await A.sync(); await S.sync();
  // S goes quiet: edits locally, every upload fails for two weeks
  T += 1000; S.store.edit('p1', { firstName: 'Ana (staro)' }); S.store.edit('p2', { note: 'samo na S' }); S.store.create('s1', { firstName: 'Nova sa S' });
  const realFail = d.fail; d.fail = (op) => op === 'update' || op === 'create';
  for (let day = 0; day < 14; day++) { T += 864e5; await assert.rejects(S.sync()); }
  d.fail = realFail;
  // meanwhile A changed p1 later (newer) and added more
  A.store.edit('p1', { firstName: 'Ana Marija' }); A.store.create('a2'); await A.sync();
  await S.sync(); await A.sync(); await S.sync();
  for (const X of [A, S]) {
    assert.equal(X.store.get('p1').firstName, 'Ana Marija', 'the newer edit wins on ' + X.dev);
    assert.deepEqual(X.store.get('p1').wantsWith, ['p2'], 'link survives');
    assert.equal(X.store.get('p2').note, 'samo na S', 'the stale device\'s own edit survives');
    assert.equal(X.store.get('g1').photo, 'img/places/kalemegdan.jpg', 'photo survives');
    assert.ok(X.store.get('s1') && X.store.get('a2'), 'nothing lost');
  }
});

test('damaged, half-written or vanished files are skipped; a deleted own file is written again at the next sync', async () => {
  const d = new FakeDrive(), A = device('aaa', d), B = device('bbb', d);
  A.store.create('a1'); await A.sync(); B.store.create('b1'); await B.sync(); await A.sync();
  const { gzipSync } = await import('node:zlib');
  d.put(ownName('half'), null, { app: 'toma', dev: 'half', v: '1' }, gzipSync('{"app":"toma","v":1,"dev":"half","records":[{"id":"x1","rev":"00'));
  d.put(ownName('trunc'), null, { app: 'toma', dev: 'trunc', v: '1' }, gzipSync(JSON.stringify({ app: 'toma', v: 1, records: [] })).subarray(0, 12));
  const gone = d.put(ownName('gone'), { app: 'toma', v: 1, dev: 'gone', records: [] }, { app: 'toma', dev: 'gone', v: '1' });
  const realDownload = d.download.bind(d);
  d.download = async (id) => { if (id === gone) throw Object.assign(new Error('gone'), { status: 404 }); return realDownload(id); }; // deleted between list and download
  T += 1000; A.store.edit('a1', { v: 2 });
  const r = await A.sync();
  assert.equal(r.corrupt, 2, 'two damaged files skipped');
  assert.ok(A.store.get('b1') && A.store.get('a1').v === 2, 'the rest still synced');
  d.download = realDownload;
  // someone deletes B's file in Drive; B has nothing new — it notices and writes it again
  for (const f of d.files.values()) if (f.appProperties.dev === 'bbb') f.trashed = true;
  await B.sync();
  assert.ok(d.read('bbb') && d.read('bbb').records.some((x) => x.id === 'b1'), 'own file back with its records');
  const W = device('www', d); await W.sync({ restore: true });
  assert.ok(W.store.get('a1') && W.store.get('b1'), 'a wiped device still gets everything');
});

test('after an app update, a device rewrites its own file in the current format even with nothing new', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  d.t = T; // Drive's clock = the test clock, so the file is fresh (no weekly rewrite)
  A.store.create('p1'); await A.sync();
  T += 1000; await A.sync();
  const own = [...d.files.values()].find((f) => f.appProperties.dev === 'aaa'); own.appProperties.v = '0'; // written by an older format
  const before = d.calls.filter((c) => c === 'update').length;
  await A.sync();
  assert.equal(d.calls.filter((c) => c === 'update').length, before + 1, 'rewritten');
  assert.equal(own.appProperties.v, String(SYNC_V));
});

test('N9g: the file version is 2 — files of devices that have not updated (v1) are still read, own file is rewritten as v2, and a v1 build can never read a v2 file', async () => {
  assert.equal(SYNC_V, 2, 'N9 puts several trips in the Drive folder: builds that know one trip must stop at the version marker');
  const d = new FakeDrive(), A = device('aaa', d);
  d.folders.push('fld_x'); A.state.set('sync-folder', 'fld_x');
  const rev = `${String(T).padStart(16, '0')}:0000:`;
  d.put(ownName('old'), { app: 'toma', v: 1, dev: 'old', at: T, records: [{ id: 'fromold', type: 'passenger', rev: rev + 'old' }] }, { app: 'toma', dev: 'old', v: '1' });
  d.put(ownName('aaa'), { app: 'toma', v: 1, dev: 'aaa', at: T, records: [] }, { app: 'toma', dev: 'aaa', v: '1' });
  const r = await A.sync();
  assert.equal(r.status, 'ok', 'a v1 file is not "newer"');
  assert.ok(A.store.get('fromold'), 'what a not-yet-updated device wrote still arrives');
  const own = d.read('aaa');
  assert.equal(own.v, 2); assert.equal([...d.files.values()].find((f) => f.appProperties.dev === 'aaa').appProperties.v, '2');
  assert.deepEqual(Object.keys(own).sort(), ['app', 'at', 'dev', 'label', 'records', 'v'], 'the body is the same as before — only the version marker moved');
  // what a v1 build does with that file (its engine: skip when the file's version is above its own 1) — the rule it has had since v0.4.0
  assert.ok(Number(own.v) > 1 && Number([...d.files.values()].find((f) => f.appProperties.dev === 'aaa').appProperties.v) > 1);
});

test('v0.65 (SS.reset): a missing folder on a device that synced before asks onFolderGone; "reset" stops the round without touching Drive; a first sync or another answer re-creates the folder', async () => {
  const d = new FakeDrive(), A = device('aaa', d);
  A.store.create('p1', { firstName: 'Ana' });
  await A.sync(); // synced once: sync-at is set
  let asked = 0, answer = 'reset';
  const gone = { ...d, folder: d.folder.bind(d), list: async () => { throw Object.assign(new Error('folder trashed'), { status: 404 }); }, findOwn: d.findOwn.bind(d), download: d.download.bind(d), create: async () => { throw new Error('must not write'); }, update: async () => { throw new Error('must not write'); } };
  const engine = createEngine({ drive: gone, store: A.store, state: A.state, dev: 'aaa', now: clock, gzip: gz, gunzip: gunz, label: 'aaa', account: () => A.acct, askDelete: async () => 'keep', onFolderGone: async () => { asked++; return answer; } });
  assert.equal((await engine.round()).status, 'reset'); assert.equal(asked, 1);
  assert.equal((await engine.round({ adoptAccount: true }).catch((e) => e)).status === 'reset', false, 'another account is never treated as a reset');
  assert.equal(asked, 1, 'adopting an account does not ask');
  // a device that never synced: a missing folder is simply made
  const fresh = device('bbb', new FakeDrive());
  const e2 = createEngine({ drive: { ...fresh.engine && {}, folder: async () => 'f1', list: async function () { if (!this.n) { this.n = 1; throw Object.assign(new Error('x'), { status: 404 }); } return []; }, findOwn: async () => '', download: async () => null, create: async () => 'id', update: async () => {} }, store: fresh.store, state: fresh.state, dev: 'bbb', now: clock, gzip: gz, gunzip: gunz, label: 'bbb', account: () => fresh.acct, askDelete: async () => 'keep', onFolderGone: async () => { asked++; return 'reset'; } });
  const r = await e2.round().catch((e) => ({ status: 'threw', e }));
  assert.notEqual(r.status, 'reset'); assert.equal(asked, 1, 'a first sync never asks');
});

test('v0.67: two folders with the same name — the oldest is written to, the newer is only READ, so a record that exists only there reaches every device (nothing deleted)', async () => {
  const d = new FakeDrive();
  d.siblings = async () => [...d.folders];
  const A = device('aaa', d), B = device('bbb', d);
  d.folders.push('fld_old');
  A.store.create('p-old', { firstName: 'Ana' }); await A.sync(); // A writes to the OLDEST folder (fld_old)
  d.folders.push('fld_new'); // a device that raced made a newer folder and wrote there
  const lost = new FakeStore('ccc', clock); lost.create('p-new-only', { firstName: 'Lena' });
  d.files.set('f_ccc', { id: 'f_ccc', name: 'dev-ccc.json.gz', parent: 'fld_new', body: await gz({ app: 'toma', v: 2, dev: 'ccc', at: 1, records: lost.records() }), appProperties: { app: 'toma', dev: 'ccc', v: '2' }, modifiedTime: d.tick() });
  const r = await B.sync();
  assert.equal(B.store.get('p-old')?.firstName, 'Ana', 'the oldest folder is read');
  assert.equal(B.store.get('p-new-only')?.firstName, 'Lena', 'a record that only exists in the newer folder is merged in');
  assert.equal(r.folders, 2); assert.equal(B.state.get('sync-extra', 0), 1);
  const written = [...d.files.values()].filter((f) => f.appProperties.dev === 'bbb');
  assert.ok(written.every((f) => f.parent === 'fld_old'), 'B writes only to the oldest folder');
  assert.ok([...d.files.values()].every((f) => !f.trashed), 'nothing is deleted');
  // a device that had remembered the NEWER folder joins the oldest one
  const C = device('ddd', d); C.state.set('sync-folder', 'fld_new'); C.store.create('p-c', { firstName: 'Mira' });
  await C.sync();
  assert.equal(C.state.get('sync-folder'), 'fld_old');
  assert.ok([...d.files.values()].some((f) => f.appProperties.dev === 'ddd' && f.parent === 'fld_old'), 'C now writes to the oldest');
});

test('N9l: a restore point is taken BEFORE a pull that changes more than 20 records (or asks about deletes), never on the first sync, a small pull or a restore — and a failing snapshot never blocks the sync', async () => {
  const d = new FakeDrive(), calls = [];
  const A = device('aaa', d), B = device('bbb', d, { beforeBulk: async (i) => { calls.push({ ...i, seen: ids(B.store).length }); } });
  for (let i = 0; i < 30; i++) A.store.create('p' + i);
  await A.sync(); await B.sync(); assert.equal(calls.length, 0, 'the first sync takes none');
  T += 1000; for (let i = 0; i < 3; i++) A.store.del('p' + i); await A.sync(); await B.sync(); assert.equal(calls.length, 0, 'three changes: no restore point');
  T += 1000; for (let i = 3; i < 26; i++) A.store.del('p' + i); await A.sync(); await B.sync();
  assert.equal(calls.length, 1, 'a big pull: one restore point'); assert.ok(calls[0].changed > 20 && calls[0].deletes >= 20, JSON.stringify(calls[0]));
  assert.equal(calls[0].seen, 27, 'taken BEFORE the records were applied (the old state was still there)');
  const F = device('fff', d, { beforeBulk: async () => { throw new Error('disk full'); } }); await F.sync();
  T += 1000; for (let i = 26; i < 30; i++) A.store.del('p' + i); for (let i = 0; i < 25; i++) A.store.create('q' + i); await A.sync();
  await F.sync(); assert.ok(ids(F.store).includes('q0'), 'the sync went on although the snapshot failed');
});

test('SG: a build below the minimum READS but never WRITES — its edits stay on the device (status "update") until it is updated, then they go out; a newer file format in the folder blocks writing the same way', async () => {
  const d = new FakeDrive(); let blocked = false;
  const N = device('nnn', d), O = device('ooo', d, { writeBlocked: async () => blocked });
  N.store.create('p0'); N.store.create('p1'); await N.sync(); await O.sync();
  assert.equal(ids(O.store).length, 2, 'the old build reads what the new one wrote');
  blocked = true; T += 1000; O.store.create('pOld'); N.store.create('p2'); await N.sync();
  const r = await O.sync(); assert.equal(r.status, 'update'); assert.equal(r.pushed, 0); assert.equal(r.blocked, true);
  assert.equal(O.state.get('sync-at'), T, 'a blocked round still records when it last looked'); assert.ok(O.state.get('sync-devices')?.some((x) => x.dev === 'ooo'), 'and keeps its place in the device list');
  assert.equal(ids(O.store).includes('p2') || O.store.live().some((x) => x.id.startsWith('p2')) , true, 'it still READS: the new record arrived');
  await N.sync(); assert.ok(!N.store.live().some((x) => x.type === 'pOld' || x.id === 'pOld'), 'but its own edit did not reach the shared folder');
  assert.ok(O.store.outbox && (await O.store.outbox()).size > 0, 'the edit is kept in the outbox, not lost');
  blocked = false; T += 1000; const r2 = await O.sync(); assert.equal(r2.status, 'ok'); assert.ok(r2.pushed > 0, 'updated: it writes again');
  await N.sync(); assert.equal(N.store.live().filter((x) => x.id.length).length >= 4, true, 'the edit made while blocked arrived after the update');
  // a file from a newer format: the old build must not write either
  const d2 = new FakeDrive(), M = device('mmm', d2); M.store.create('x0'); await M.sync();
  const f = await d2.folder(); await d2.create(f, 'dev-zzz.toma.gz', await gz({ app: 'toma', v: SYNC_V + 1, dev: 'zzz', at: T, records: [] }), { app: 'toma', dev: 'zzz', v: String(SYNC_V + 1) });
  T += 1000; M.store.create('x1'); const rm = await M.sync(); assert.equal(rm.status, 'update'); assert.equal(rm.pushed, 0, 'a newer format in the folder: no write');
});

test('a Drive 403 "insufficient authentication scopes" (the message alone, as in a user\'s log) is the "scope" reason with the reconnect instructions, not a bare "forbidden"; a full Drive is "quota"', async () => {
  const { syncReason } = await import('../src/sync.js');
  assert.equal(syncReason({ status: 403, message: 'Request had insufficient authentication scopes.' }), 'scope');
  assert.equal(syncReason({ status: 403, reasons: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }), 'scope');
  assert.equal(syncReason({ status: 403, reason: 'storageQuotaExceeded' }), 'quota');
  assert.equal(syncReason({ status: 403, message: 'something else' }), 'forbidden');
  assert.equal(syncReason({ status: 401 }), 'auth');
});
