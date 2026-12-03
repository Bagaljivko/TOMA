// VM2 — silence prompt + hard cap: the logic is pure, so every rule is tested with a made-up clock and made-up levels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSilenceWatch, levelDb, SILENCE } from '../src/silence.js';

/** Drive a watch: a list of [from_s, to_s, db] stretches, one reading per 100 ms; returns the events with their second. */
const run = (stretches, opts = {}, until = null) => {
  const w = createSilenceWatch(opts, 0), ev = []; const end = until ?? Math.max(...stretches.map((s) => s[1]));
  for (let t = 0; t <= end * 1000; t += 100) {
    const st = stretches.find((s) => t >= s[0] * 1000 && t < s[1] * 1000); if (st) w.level(st[2], t);
    for (const e of w.tick(t)) ev.push([e, t / 1000]);
  }
  return { ev, w };
};
const QUIET = -70, SPEECH = -30;

test('normal pauses never prompt: speech with 5, 10 and 15 s gaps stays silent', () => {
  const { ev } = run([[0, 5, SPEECH], [5, 10, QUIET], [10, 15, SPEECH], [15, 25, QUIET], [25, 30, SPEECH], [30, 45, QUIET], [45, 50, SPEECH]]);
  assert.deepEqual(ev, []);
});
test('about 20 s of silence asks ONE question; nothing else happens until it is answered or a minute passes', () => {
  const { ev } = run([[0, 4, SPEECH], [4, 40, QUIET]]);
  assert.deepEqual(ev.map((e) => e[0]), ['prompt']); assert.ok(ev[0][1] >= 23.8 && ev[0][1] <= 24.1, 'prompt ~20 s after the last speech (3.9 s): ' + ev[0][1]);
});
test('"Nastavi" starts the count again (the question comes back only after another 20 s), speech starts it again too', () => {
  const w = createSilenceWatch({}, 0), ev = [];
  for (let t = 0; t <= 80000; t += 100) {
    w.level(t < 3000 ? SPEECH : QUIET, t);
    if (t === 30000) w.answered(t); // the planner tapped Nastavi at 30 s (the prompt came at 23 s)
    for (const e of w.tick(t)) ev.push([e, t / 1000]);
  }
  assert.deepEqual(ev.map((e) => e[0]), ['prompt', 'prompt', 'giveup'].slice(0, ev.length)); assert.ok(Math.abs(ev[0][1] - 22.9) < 0.2); assert.equal(ev[1][1], 50, 'the second question 20 s after the tap');
});
test('a minute of silence with the question unanswered ends the recording (giveup), once', () => {
  const { ev } = run([[0, 3, SPEECH], [3, 120, QUIET]]);
  assert.deepEqual(ev.map((e) => e[0]), ['prompt', 'giveup']); assert.ok(Math.abs(ev[1][1] - 62.9) < 0.2, 'a minute after the last speech: ' + ev[1][1]);
});
test('a noisy bus is not silence: the threshold is the room\'s own noise floor + 10 dB, so steady noise 20 dB above a quiet room still counts as quiet, and speech above it as speech', () => {
  const NOISE = -45, TALK = -25; // a loud room: floor −45, talking −25 (20 dB over)
  const quiet = run([[0, 3, NOISE], [3, 40, NOISE]]); assert.deepEqual(quiet.ev.map((e) => e[0]), ['prompt'], 'steady noise only = silence in that room');
  const talk = run([[0, 3, NOISE], [3, 18, TALK], [18, 30, NOISE], [30, 45, TALK]]); assert.deepEqual(talk.ev, [], 'speech over the floor keeps resetting it');
});
test('speaking does not raise the floor: ten minutes of speech and then a quiet minute still prompts', () => {
  const w = createSilenceWatch({ capMs: 1e9, warnMs: 1e9 }, 0); let prompted = false;
  for (let t = 0; t <= 780000; t += 100) { w.level(t < 600000 ? (t % 1000 < 100 ? QUIET : SPEECH) : QUIET, t); if (w.tick(t).includes('prompt')) prompted = true; }
  assert.equal(prompted, true); assert.ok(w.floor() < -60, 'the floor stayed near the quiet level: ' + w.floor());
});
test('words from the live dictation count as speech (the fallback when there is no microphone level)', () => {
  const w = createSilenceWatch({}, 0), ev = [];
  for (let t = 0; t <= 60000; t += 100) { if (t % 10000 === 0 && t < 40000) w.heard(t); ev.push(...w.tick(t).map((e) => [e, t / 1000])); }
  assert.deepEqual(ev.map((e) => e[0]), ['prompt']); assert.equal(ev[0][1], 50, '30 s of words every 10 s, then 20 s of nothing');
});
test('the hard cap: a warning at 9:00 and the end at 10:00, each once, even when someone keeps talking', () => {
  const w = createSilenceWatch({}, 0), ev = [];
  for (let t = 0; t <= 700000; t += 100) { w.heard(t); ev.push(...w.tick(t).map((e) => [e, t / 1000])); }
  assert.deepEqual(ev, [['warn', 540], ['cap', 600]]);
});
test('no prompt in the first seconds (the grace), and levels convert sensibly: silence ≈ −100 dB, full-scale ≈ 0 dB', () => {
  const w = createSilenceWatch({ promptMs: 500, grace: 2000 }, 0); assert.deepEqual(w.tick(1000), [], 'inside the grace'); assert.deepEqual(w.tick(2500), ['prompt']);
  assert.ok(levelDb(new Float32Array(100)) < -90); assert.ok(levelDb(new Float32Array(100).fill(1)) > -1);
  assert.equal(SILENCE.promptMs, 20000); assert.equal(SILENCE.giveUpMs, 60000); assert.equal(SILENCE.capMs, 600000);
});
