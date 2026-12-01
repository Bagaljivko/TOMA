// VA2 — an interrupted recording is recovered: parts written while recording, the recorder hands them over, a dead session becomes a take.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRecorder } from '../src/audio.js';
import { recoverRecording, STALE_MS, ENDED_KEEP_MS, MIN_BYTES } from '../src/recovery.js';

const mem = () => { const m = new Map(); return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), del: (k) => m.delete(k), m }; };
const blobs = new Map();
const io = { keys: async () => [...blobs.keys()], get: async (k) => blobs.get(k) || null, put: async (k, b) => { blobs.set(k, b); return true; }, del: async (k) => { blobs.delete(k); return true; } };
const persistTo = (store) => ({
  begin: ({ sid, mime }) => store.set('rec-live', { sid, mime, startedAt: 1000, at: 1000, n: 0 }),
  chunk: async (sid, n, b) => { blobs.set(`rcv_${sid}_${String(n).padStart(5, '0')}`, b); const m = store.get('rec-live'); store.set('rec-live', { ...m, n: n + 1, at: 1000 + n * 5000 }); },
  end: (sid) => store.set('rec-live', { ...store.get('rec-live'), ended: 99999 }),
  discard: async (sid) => { for (const k of [...blobs.keys()]) if (k.startsWith(`rcv_${sid}_`)) blobs.delete(k); store.del('rec-live'); },
});
class FakeMR {
  static isTypeSupported() { return true; }
  constructor(stream, o) { this.stream = stream; this.mimeType = o?.mimeType || 'audio/webm'; this.state = 'inactive'; FakeMR.last = this; }
  start() { this.state = 'recording'; }
  emit(n) { this.ondataavailable?.({ data: new Blob([new Uint8Array(n)]) }); }
  stop() { this.state = 'inactive'; setTimeout(() => { this.ondataavailable?.({ data: new Blob([new Uint8Array(10)]) }); this.onstop?.(); }, 0); }
}
const nav = { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop() {} }] }) } };
test.beforeEach(() => blobs.clear());

test('the recorder writes every chunk as it comes, so a killed page leaves the parts and a marker behind', async () => {
  const store = mem(), r = createRecorder({ nav, MR: FakeMR, persist: persistTo(store) });
  await r.start(); FakeMR.last.emit(3000); FakeMR.last.emit(3000); FakeMR.last.emit(3000); await new Promise((x) => setTimeout(x, 5));
  assert.equal([...blobs.keys()].filter((k) => k.startsWith('rcv_')).length, 3); assert.equal(store.get('rec-live').n, 3); // (no stop: the page died)
});
test('RECOVERY: a dead session is joined into ONE clip and becomes a take (audio only), the parts and the marker are gone', async () => {
  const store = mem(), r = createRecorder({ nav, MR: FakeMR, persist: persistTo(store) });
  await r.start(); FakeMR.last.emit(3000); FakeMR.last.emit(3000); FakeMR.last.emit(3000); await new Promise((x) => setTimeout(x, 5));
  const made = [], res = await recoverRecording({ store, ...io, now: () => 1000 + 10 * 5000 + STALE_MS + 1, isLive: () => false, addTake: (o) => { made.push(o); return { id: 'tk1' }; } });
  assert.equal(res.takeId, 'tk1'); assert.equal(res.bytes, 9000); assert.equal(made.length, 1); assert.equal(made[0].text, ''); assert.ok(/^clip_/.test(made[0].audioId));
  const clip = blobs.get(made[0].audioId); assert.equal(clip.size, 9000); assert.deepEqual([...blobs.keys()].filter((k) => k.startsWith('rcv_')), [], 'the parts are gone'); assert.equal(store.get('rec-live'), null);
  assert.equal(await recoverRecording({ store, ...io, now: () => 1e9, isLive: () => false, addTake: () => assert.fail('only once') }), null, 'nothing left to recover');
});
test('RECOVERY waits: the session is still being recorded in this tab, or a chunk arrived a moment ago → nothing yet', async () => {
  const store = mem(), r = createRecorder({ nav, MR: FakeMR, persist: persistTo(store) });
  await r.start(); FakeMR.last.emit(5000); await new Promise((x) => setTimeout(x, 5));
  const sid = store.get('rec-live').sid;
  assert.equal(await recoverRecording({ store, ...io, now: () => 1e9, isLive: (s) => s === sid, addTake: () => assert.fail('live') }), null, 'live in this tab');
  assert.equal(await recoverRecording({ store, ...io, now: () => 1000 + STALE_MS - 1, isLive: () => false, addTake: () => assert.fail('too fresh') }), null, 'a chunk just arrived');
  assert.ok(store.get('rec-live') && blobs.size === 1, 'nothing was touched');
});
test('a normal end hands the clip over; discard() removes the parts at once; an ended session nobody discarded is cleaned up after ten minutes, never turned into a take', async () => {
  const store = mem(), r = createRecorder({ nav, MR: FakeMR, persist: persistTo(store) });
  await r.start(); FakeMR.last.emit(5000); await new Promise((x) => setTimeout(x, 5));
  const out = await r.stop(); assert.ok(out.blob.size > 0 && typeof out.discard === 'function');
  assert.ok(store.get('rec-live').ended, 'marked ended'); assert.ok([...blobs.keys()].some((k) => k.startsWith('rcv_')), 'the parts wait until the caller has stored the clip');
  assert.equal(await recoverRecording({ store, ...io, now: () => 99999 + 5000, isLive: () => false, addTake: () => assert.fail('ended') }), null);
  assert.ok([...blobs.keys()].some((k) => k.startsWith('rcv_')), 'still waiting for the caller');
  await recoverRecording({ store, ...io, now: () => 99999 + ENDED_KEEP_MS + 1, isLive: () => false, addTake: () => assert.fail('ended') });
  assert.deepEqual([...blobs.keys()].filter((k) => k.startsWith('rcv_')), [], 'cleaned up'); assert.equal(store.get('rec-live'), null);
  const r2 = createRecorder({ nav, MR: FakeMR, persist: persistTo(store) }); await r2.start(); FakeMR.last.emit(5000); await new Promise((x) => setTimeout(x, 5));
  const o2 = await r2.stop(); await o2.discard(); assert.deepEqual([...blobs.keys()].filter((k) => k.startsWith('rcv_')), [], 'discard() removed them'); assert.equal(store.get('rec-live'), null);
});
test('abort (the sheet was closed on purpose) throws the parts away; a tiny recording is not worth a take', async () => {
  const store = mem(), r = createRecorder({ nav, MR: FakeMR, persist: persistTo(store) });
  await r.start(); FakeMR.last.emit(5000); await new Promise((x) => setTimeout(x, 5)); r.abort(); await new Promise((x) => setTimeout(x, 5));
  assert.deepEqual([...blobs.keys()], [], 'abort: nothing kept'); assert.equal(store.get('rec-live'), null);
  const r2 = createRecorder({ nav, MR: FakeMR, persist: persistTo(store) }); await r2.start(); FakeMR.last.emit(MIN_BYTES - 1); await new Promise((x) => setTimeout(x, 5));
  assert.equal(await recoverRecording({ store, ...io, now: () => 1e9, isLive: () => false, addTake: () => assert.fail('too small') }), null); assert.equal(blobs.size, 0); assert.equal(store.get('rec-live'), null);
});

test('stray parts nobody owns (no marker, older than an hour) are deleted at launch; a young one and the marked session\'s are left alone', async () => {
  const store = mem(), old = (Date.now() - 2 * 3600e3).toString(36) + 'abcde', young = Date.now().toString(36) + 'fghij';
  blobs.set(`rcv_${old}_00000`, new Blob(['x'])); blobs.set(`rcv_${young}_00000`, new Blob(['y']));
  await recoverRecording({ store, ...io, now: () => Date.now(), isLive: () => false, addTake: () => assert.fail('none') });
  assert.deepEqual([...blobs.keys()], [`rcv_${young}_00000`]);
});
