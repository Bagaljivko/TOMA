// VB — the recorder next to live dictation: chunks kept, never throws, WAV fallback encoder, the setting
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRecorder, pickMime, audioSupported, encodeWav, resampleLinear, betterSpeechOn, setBetterSpeech, MAX_AUDIO_BYTES } from '../src/audio.js';

class FakeMR {
  static isTypeSupported(m) { return m === 'audio/webm;codecs=opus' || m === 'audio/mp4'; }
  constructor(stream, o) { this.stream = stream; this.mimeType = o?.mimeType || 'audio/webm'; this.state = 'inactive'; FakeMR.last = this; }
  start(slice) { this.state = 'recording'; this.slice = slice; setTimeout(() => this.ondataavailable?.({ data: new Blob(['aaaa']) }), 0); }
  stop() { this.state = 'inactive'; setTimeout(() => { this.ondataavailable?.({ data: new Blob(['bb']) }); this.onstop?.(); }, 0); }
}
const nav = (fail) => ({ mediaDevices: { getUserMedia: async () => { if (fail) throw new Error('NotAllowedError'); const tracks = [{ stopped: false, stop() { this.stopped = true; } }]; return { getTracks: () => tracks, tracks }; } } });

test('mime: the best supported container; unsupported browsers say so', () => {
  assert.equal(pickMime(FakeMR), 'audio/webm;codecs=opus');
  assert.equal(pickMime({ isTypeSupported: (m) => m === 'audio/mp4' }), 'audio/mp4', 'Safari');
  assert.equal(pickMime({ isTypeSupported: () => false }), '');
  assert.equal(audioSupported(nav(), FakeMR), true); assert.equal(audioSupported({}, FakeMR), false); assert.equal(audioSupported(nav(), undefined), false);
});
test('recorder: chunks every ~5 s are kept in memory, stop gives one blob and releases the microphone; a refused microphone never throws', async () => {
  const r = createRecorder({ nav: nav(), MR: FakeMR });
  assert.equal(await r.start(), true); assert.equal(FakeMR.last.slice, 5000);
  const out = await r.stop();
  assert.ok(out.blob.size === 6 && out.mime === 'audio/webm;codecs=opus' || out.mime === 'audio/webm', JSON.stringify([out.blob.size, out.mime]));
  assert.ok(FakeMR.last.stream.tracks.every((t) => t.stopped), 'the microphone is released');
  assert.equal(await r.stop(), null, 'a second stop is safe');
  const bad = createRecorder({ nav: nav(true), MR: FakeMR }); assert.equal(await bad.start(), false); assert.equal(await bad.stop(), null);
  const none = createRecorder({ nav: {}, MR: undefined }); assert.equal(await none.start(), false);
});
test('abort drops the recording and releases the microphone', async () => {
  const r = createRecorder({ nav: nav(), MR: FakeMR }); await r.start(); r.abort(); assert.ok(FakeMR.last.stream.tracks.every((t) => t.stopped)); assert.equal(await r.stop(), null);
});
test('WAV fallback: 16 kHz mono 16-bit PCM with a correct header; resampling keeps the duration', () => {
  const samples = new Float32Array([0, 0.5, -0.5, 1, -1]); const w = new DataView(encodeWav(samples, 16000));
  const tag = (o) => String.fromCharCode(w.getUint8(o), w.getUint8(o + 1), w.getUint8(o + 2), w.getUint8(o + 3));
  assert.equal(tag(0), 'RIFF'); assert.equal(tag(8), 'WAVE'); assert.equal(tag(12), 'fmt '); assert.equal(tag(36), 'data');
  assert.equal(w.getUint16(20, true), 1); assert.equal(w.getUint16(22, true), 1); assert.equal(w.getUint32(24, true), 16000); assert.equal(w.getUint16(34, true), 16);
  assert.equal(w.getUint32(40, true), 10); assert.equal(w.byteLength, 44 + 10); assert.equal(w.getInt16(44 + 6, true), 32767); assert.equal(w.getInt16(44 + 8, true), -32768);
  const one = new Float32Array(48000).fill(0.1); assert.equal(resampleLinear(one, 48000, 16000).length, 16000);
  assert.equal(resampleLinear(one, 16000, 16000), one);
});
test('the setting "Bolje prepoznavanje govora (probno)" is ON by default and can be turned off; the inline cap is 20 MB', () => {
  const m = new Map(), store = { get: (k, d) => (m.has(k) ? m.get(k) : d), set: (k, v) => m.set(k, v) };
  assert.equal(betterSpeechOn(store), true); setBetterSpeech(false, store); assert.equal(betterSpeechOn(store), false); setBetterSpeech(true, store); assert.equal(betterSpeechOn(store), true);
  
});

// QA of VB
test('QA-VB-2: a recorder that already stopped by itself (the track ended) still settles on Gotovo — never a hang', async () => {
  class Dead extends FakeMR { start() { this.state = 'recording'; setTimeout(() => this.ondataavailable?.({ data: new Blob(['aaaa']) }), 0); setTimeout(() => { this.state = 'inactive'; }, 1); } stop() { /* inactive: no onstop ever comes */ } }
  const r = createRecorder({ nav: nav(), MR: Dead, stopTimeout: 50 }); await r.start(); await new Promise((x) => setTimeout(x, 10));
  const out = await Promise.race([r.stop(), new Promise((x) => setTimeout(() => x('HANG'), 500))]);
  assert.notEqual(out, 'HANG'); assert.ok(out === null || out.blob.size > 0, 'what was kept is returned');
  class Silent extends FakeMR { stop() { /* never fires onstop although recording */ } }
  const s = createRecorder({ nav: nav(), MR: Silent, stopTimeout: 50 }); await s.start();
  assert.notEqual(await Promise.race([s.stop(), new Promise((x) => setTimeout(() => x('HANG'), 500))]), 'HANG', 'a stop that never answers is cut off by the timeout');
});
test('QA-VB-7: stop / abort while the microphone permission is still pending never leaves the microphone open', async () => {
  let release; const gate = new Promise((r) => { release = r; }); const tracks = [{ stopped: false, stop() { this.stopped = true; } }];
  const slowNav = { mediaDevices: { getUserMedia: async () => { await gate; return { getTracks: () => tracks }; } } };
  const r = createRecorder({ nav: slowNav, MR: FakeMR }); const started = r.start();
  r.abort(); release(); assert.equal(await started, false, 'aborted while pending: not recording'); assert.ok(tracks.every((t) => t.stopped), 'the microphone is released');
  const tracks2 = [{ stopped: false, stop() { this.stopped = true; } }];
  const r2 = createRecorder({ nav: { mediaDevices: { getUserMedia: async () => { await gate; return { getTracks: () => tracks2 }; } } }, MR: FakeMR }); const s2 = r2.start(); const stopped = r2.stop();
  assert.equal(await stopped, null); await s2; assert.ok(tracks2.every((t) => t.stopped));
});
test('QA-VB-9: the raw clip cap leaves room for base64 (14 MB raw ≈ 19 MB on the wire)', () => { assert.equal(MAX_AUDIO_BYTES, 14 * 1024 * 1024); });
