// VA — recordings kept in the planner's own Drive (TOMA/Snimci): queue, upload-then-delete, erase/archive reach Drive, never shared
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { recordingFor, keepClips as keep0, uploadPending, eraseRecs, runTrash, keepOn, setKeep, queued } from '../src/recs.js';
import { createDrive } from '../src/drive.js';

const keepClips = (keys, o = {}) => keep0(keys, { done: () => false, ...o });
const mem = () => { const m = new Map(); return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), del: (k) => m.delete(k) }; };
const BLOB = (n = 'x') => new Blob([n], { type: 'audio/webm' });
function fakeDrive(over = {}) {
  const d = { ups: [], trashed: [], found: [], folders: 0, files: { 'trip:t1': ['f1', 'f2'], 'take:k1': ['f3'] }, ...over };
  d.folder = async () => 'root'; d.subfolder = async (p, n) => { d.folders++; return 'snimci'; };
  d.upload = async (parent, name, blob, props) => { if (d.failUp) throw d.failUp; d.ups.push({ parent, name, props }); return 'drv' + d.ups.length; };
  d.findRecs = async (k, v) => { d.found.push(k + ':' + v); if (d.failFind) throw d.failFind; return d.files[k + ':' + v] || []; };
  d.trash = async (id) => { d.trashed.push(id); };
  return d;
}
const world = (over) => { const store = mem(), dels = [], blobs = { a: BLOB('a'), b: BLOB('b') }; return { store, dels, drive: fakeDrive(over), get: async (k) => blobs[k] || null, del: async (k) => { dels.push(k); delete blobs[k]; }, ready: () => true, tripDone: () => false, now: () => 1e12 }; };

test('keeping: on by default; clips of a trip are queued once; off or no trip queues nothing', () => {
  const s = mem(); assert.equal(keepOn(s), true);
  assert.equal(keepClips(['a', 'b'], { tripId: 't1', takeId: 'k1', store: s }), 2); assert.equal(keepClips(['a'], { tripId: 't1', takeId: 'k1', store: s }), 0, 'no duplicate');
  assert.deepEqual(queued(s).map((x) => [x.id, x.tripId, x.takeId, x.n]), [['a', 't1', 'k1', 1], ['b', 't1', 'k1', 2]]);
  assert.equal(keepClips(['c'], { takeId: 'k', store: s }), 0, 'no trip → nothing');
  setKeep(false, s); assert.equal(keepClips(['c'], { tripId: 't1', store: s }), 0, 'switched off');
});
test('upload: Drive gets the clip with the trip and take on it; ONLY after that the phone copy is deleted and the entry leaves the queue', async () => {
  const w = world(); keepClips(['a', 'b'], { tripId: 't1', takeId: 'k1', store: w.store, now: 1e12 });
  const r = await uploadPending(w);
  assert.equal(r.sent, 2); assert.deepEqual(w.dels, ['a', 'b']); assert.equal(queued(w.store).length, 0);
  assert.deepEqual(w.drive.ups.map((u) => [u.parent, u.props.trip, u.props.take]), [['snimci', 't1', 'k1'], ['snimci', 't1', 'k1']]);
  assert.ok(/^\d{4}-\d\d-\d\d_\d{6}_\d\.audio$/.test(w.drive.ups[0].name), w.drive.ups[0].name);
  assert.equal(w.drive.folders, 1, 'the folder is looked up once and remembered');
});
test('upload: a network problem or a signed-out Drive keeps the clip and the entry and stops quietly; a real error backs off; a missing clip is dropped', async () => {
  let w = world({ failUp: Object.assign(new Error('network'), { code: 'network' }) }); keepClips(['a', 'b'], { tripId: 't1', store: w.store, now: 1e12 });
  let r = await uploadPending(w); assert.equal(r.sent, 0); assert.deepEqual(w.dels, [], 'nothing deleted before Drive confirmed'); assert.equal(queued(w.store).length, 2);
  assert.ok(!queued(w.store)[0].tries, 'a network problem is not the clip\'s fault');
  w = world({ failUp: Object.assign(new Error('drive 500'), { status: 500 }) }); keepClips(['a'], { tripId: 't1', store: w.store, now: 1e12 });
  r = await uploadPending(w); assert.equal(r.sent, 0); assert.equal(queued(w.store)[0].tries, 1); assert.ok(queued(w.store)[0].next > 1e12, 'waits before the next try');
  r = await uploadPending(w); assert.equal(w.drive.ups.length, 0, 'not retried before its time');
  w = world(); keepClips(['gone'], { tripId: 't1', store: w.store }); r = await uploadPending(w); assert.equal(queued(w.store).length, 0, 'no clip, nothing to send');
  w = world(); w.ready = () => false; keepClips(['a'], { tripId: 't1', store: w.store }); r = await uploadPending(w); assert.equal(r.left, 1); assert.equal(w.drive.ups.length, 0, 'not connected / offline / demo: nothing happens');
});
test('upload: a Drive folder deleted by the user (404) is made again once', async () => {
  const w = world(); let n = 0; const up = w.drive.upload; w.drive.upload = async (...a) => { if (n++ === 0) throw Object.assign(new Error('gone'), { status: 404 }); return up(...a); };
  w.store.set('rec-folder', { acct: '', id: 'old' }); keepClips(['a'], { tripId: 't1', store: w.store });
  const r = await uploadPending(w); assert.equal(r.sent, 1); assert.equal(w.store.get('rec-folder').id, 'snimci');
});
test('erase: a take or a whole trip → what waits on the phone is dropped and the Drive copies (found by their properties) go to the trash; offline it waits and runs later', async () => {
  const w = world(); keepClips(['a'], { tripId: 't1', takeId: 'k1', store: w.store }); keepClips(['b'], { tripId: 't2', takeId: 'k9', store: w.store });
  await eraseRecs({ take: 'k1' }, w); assert.deepEqual(queued(w.store).map((x) => x.id), ['b'], 'only that take'); assert.deepEqual(w.dels, ['a']); assert.deepEqual(w.drive.trashed, ['f3']);
  await eraseRecs({ trip: 't1' }, w); assert.deepEqual(w.drive.trashed, ['f3', 'f1', 'f2']); assert.deepEqual(w.store.get('rec-trash'), [], 'the jobs are done');
  const off = world({ failFind: Object.assign(new Error('network'), { code: 'network' }) });
  await eraseRecs({ trip: 't1' }, off); assert.equal(off.store.get('rec-trash').length, 1, 'waits'); assert.deepEqual(off.drive.trashed, []);
  off.drive.failFind = null; assert.equal(await runTrash(off), 1); assert.deepEqual(off.drive.trashed, ['f1', 'f2']); assert.equal(off.store.get('rec-trash').length, 0);
  const nr = world(); nr.ready = () => false; globalThis.dispatchEvent = () => true; await eraseRecs({ take: 'k1' }, nr); assert.equal(nr.store.get('rec-trash').length, 1, 'not connected: waits, does not fail');
});

// ---- the Drive calls: the real createDrive over a recording fake fetch ----
function fetchLog(list = []) {
  const calls = [];
  const fn = async (url, o = {}) => {
    calls.push({ url: String(url), method: o.method || 'GET', body: o.body, headers: o.headers });
    const json = (b, h = {}) => ({ ok: true, status: 200, headers: { get: (k) => h[k.toLowerCase()] ?? null }, json: async () => b });
    if (/uploadType=resumable/.test(url)) return json({}, { location: 'https://upload.example/session1' });
    if (/upload\.example/.test(url)) return json({ id: 'FILE1' });
    if (/mimeType='application\/vnd.google-apps.folder'/.test(decodeURIComponent(url)) && o.method !== 'POST') return json({ files: [] });
    if (o.method === 'POST') return json({ id: 'NEWFOLDER' });
    return json({ files: list });
  };
  fn.calls = calls; return fn;
}
test('drive: Snimci is a TOMA-made sub-folder marked toma-rec (the sync never reads it); a clip goes up through a resumable session with trip and take on it', async () => {
  const f = fetchLog(); const d = createDrive({ token: async () => 'tk', fetchFn: f });
  const fid = await d.subfolder('ROOT', 'Snimci'); assert.equal(fid, 'NEWFOLDER');
  const mk = f.calls.find((c) => c.method === 'POST'); const meta = JSON.parse(mk.body); assert.deepEqual([meta.name, meta.parents, meta.appProperties], ['Snimci', ['ROOT'], { app: 'toma-rec' }]);
  const id = await d.upload('NEWFOLDER', '2026-11-30_101500_1.audio', BLOB('abc'), { trip: 't1', take: 'k1' }); assert.equal(id, 'FILE1');
  const start = f.calls.find((c) => /uploadType=resumable/.test(c.url)); const m2 = JSON.parse(start.body);
  assert.equal(m2.appProperties.app, 'toma-rec'); assert.equal(m2.appProperties.trip, 't1'); assert.equal(m2.appProperties.take, 'k1'); assert.deepEqual(m2.parents, ['NEWFOLDER']);
  assert.ok(f.calls.some((c) => c.method === 'PUT' && /upload\.example/.test(c.url)), 'the clip goes to the session URL');
});
test('drive: trash is a move to the Drive trash (PATCH trashed), not a delete; a file already gone is fine', async () => {
  const f = fetchLog(); const d = createDrive({ token: async () => 'tk', fetchFn: f }); await d.trash('X1');
  const c = f.calls.at(-1); assert.equal(c.method, 'PATCH'); assert.deepEqual(JSON.parse(c.body), { trashed: true });
  const gone = createDrive({ token: async () => 'tk', fetchFn: async () => ({ ok: false, status: 404, headers: { get: () => null }, json: async () => ({ error: {} }) }) }); await gone.trash('X2');
});
test('GUARD (user rule): the recordings are never shared by link — nothing in the keeper or its Drive calls touches permissions', async () => {
  const f = fetchLog([{ id: 'f1' }]); const d = createDrive({ token: async () => 'tk', fetchFn: f });
  await d.subfolder('ROOT', 'Snimci'); await d.upload('S', 'n.audio', BLOB(), { trip: 't', take: 'k' }); await d.findRecs('trip', 't'); await d.trash('f1');
  assert.ok(f.calls.every((c) => !/permissions/.test(c.url)), 'no permissions call: ' + f.calls.map((c) => c.url).join(' | '));
  const src = readFileSync(new URL('../src/recs.js', import.meta.url), 'utf8'), drv = readFileSync(new URL('../src/drive.js', import.meta.url), 'utf8');
  assert.ok(!/\.share\(|permissions/.test(src.replace(/^\/\/.*$/gm, '')), 'recs.js never shares');
  const block = drv.slice(drv.indexOf('// ---- recordings (VA)'), drv.indexOf('async update(id, blob, props)'));
  assert.ok(block.length > 500 && !/permissions|share\(/.test(block.replace(/NEVER shared[^\n]*|no call below touches permissions[^\n]*/g, '')), 'the recording calls in drive.js never touch permissions');
});

test('QA-VA-1: switching "Čuvaj snimke" off while clips wait → nothing goes to Drive, the phone copies are deleted', async () => {
  const w = world(); keepClips(['a'], { tripId: 't1', store: w.store }); setKeep(false, w.store);
  const r = await uploadPending(w); assert.equal(r.sent, 0); assert.equal(w.drive.ups.length, 0); assert.deepEqual(w.dels, ['a']); assert.equal(queued(w.store).length, 0);
});
test('QA-VA-2: two runs at once send a clip once (a second tab is kept out by a lock in startRecs)', async () => {
  const w = world(); keepClips(['a'], { tripId: 't1', store: w.store }); let release; const gate = new Promise((r) => { release = r; });
  const up = w.drive.upload; w.drive.upload = async (...a) => { await gate; return up(...a); };
  const p1 = uploadPending(w), p2 = uploadPending(w); release(); await Promise.all([p1, p2]);
  assert.equal(w.drive.ups.length, 1);
});
test('QA-VA-3: erasing starts the trash job at once (the runner is nudged), not at the next app start', async () => {
  const seen = []; globalThis.dispatchEvent = (e) => { seen.push(e.type); return true; };
  const w = world(); w.ready = undefined; await eraseRecs({ take: 'kz' }, w);
  assert.ok(seen.includes('toma-recs'), 'nudged: ' + seen.join()); assert.equal(w.store.get('rec-trash').length, 1);
});
test('PRIV-VA-3: a clip made under another account never goes to this account\'s Drive; its trash job waits for that account', async () => {
  const w = world(); w.acct = () => 'B'; keepClips(['a'], { tripId: 't1', store: w.store, acct: 'A' });
  let r = await uploadPending(w); assert.equal(r.sent, 0); assert.equal(queued(w.store).length, 1, 'still waiting for account A');
  w.store.set('rec-trash', [{ key: 'trip', value: 't1', acct: 'A' }]); assert.equal(await runTrash(w), 0); assert.equal(w.store.get('rec-trash').length, 1);
  w.acct = () => 'A'; r = await uploadPending(w); assert.equal(r.sent, 1, 'account A is back');
});
test('PRIV-VA-4: nothing is kept for a trip that is archived or deleted — a late take keeps nothing; a queued clip is dropped and its Drive copies trashed (also on a second device)', async () => {
  const s = mem(); assert.equal(keep0(['x'], { tripId: 't1', store: s, done: () => true }), 0, 'late take of an archived trip');
  const w = world(); keepClips(['a'], { tripId: 't1', store: w.store }); w.tripDone = (id) => id === 't1';
  const r = await uploadPending(w); assert.equal(r.sent, 0); assert.deepEqual(w.dels, ['a']); assert.equal(queued(w.store).length, 0);
  assert.deepEqual(w.store.get('rec-trash').map((j) => [j.key, j.value]), [['trip', 't1']]);
});

test('VA2b: the recording of a take — the clips still on the phone first (in order), else the copies in Drive (in order), else nothing', async () => {
  const w = world(); keepClips(['a', 'b'], { tripId: 't1', takeId: 'k1', store: w.store });
  let r = await recordingFor('k1', { store: w.store, get: w.get }); assert.equal(r.length, 2); assert.equal(await r[0].text(), 'a'); assert.equal(await r[1].text(), 'b');
  // uploaded: nothing local any more → Drive, by take id
  await uploadPending(w); const drive = { findRecs: async (k, v) => (k === 'take' && v === 'k1' ? ['f2', 'f1'] : []), download: async (id) => new Blob(['drive-' + id]) };
  r = await recordingFor('k1', { store: w.store, get: w.get, ready: () => true, drive }); assert.deepEqual(await Promise.all(r.map((b) => b.text())), ['drive-f2', 'drive-f1'], 'in the order Drive gave (sorted by name there)');
  assert.deepEqual(await recordingFor('k1', { store: w.store, get: w.get, ready: () => false, drive }), [], 'not connected: nothing to offer');
  assert.deepEqual(await recordingFor('kX', { store: w.store, get: w.get, ready: () => true, drive }), [], 'no copies');
  assert.deepEqual(await recordingFor('k1', { store: w.store, get: w.get, ready: () => true, drive: { findRecs: async () => { throw new Error('net'); } } }), [], 'a failing Drive never throws');
});

// VA2b review fixes — a half-uploaded call is never rebuilt from a part
test('VA2b: recordingFor joins the clips already on Drive with the ones still waiting (in order); Drive unreachable + earlier clips gone → nothing', async () => {
  const store = mem(); keepClips(['a', 'b'], { tripId: 't1', takeId: 'k1', store });
  store.set('rec-queue', store.get('rec-queue').filter((x) => x.id !== 'a')); // a was uploaded
  const drive = { findRecs: async () => ['fa'], download: async (id) => new Blob([`d-${id}`]) };
  const r = await recordingFor('k1', { store, get: async (k) => (k === 'b' ? new Blob(['b']) : null), ready: () => true, drive });
  assert.deepEqual(await Promise.all(r.map((b) => b.text())), ['d-fa', 'b']);
  assert.deepEqual(await recordingFor('k1', { store, get: async () => new Blob(['b']), ready: () => false }), [], 'part of a call is not offered');
});
test('VA2b: the Drive clips of one call sort numerically (10 after 9)', async () => {
  const names = Array.from({ length: 11 }, (_, i) => ({ id: `i${i + 1}`, name: `2026-12-01_101010_${i + 1}.audio` })).reverse();
  const d = createDrive({ token: async () => 'tk', fetchFn: async () => ({ ok: true, status: 200, headers: { get: () => null }, json: async () => ({ files: names }) }) });
  assert.deepEqual(await d.findRecs('take', 'k'), Array.from({ length: 11 }, (_, i) => `i${i + 1}`));
});
