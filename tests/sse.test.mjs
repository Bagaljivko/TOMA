// Streaming reads: a normal end, a silent stream (idle), a loop, the caller's abort, an error event, thought parts skipped, events split across chunks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSSE, looksLooping, asResponse } from '../src/sse.js';

const enc = new TextEncoder();
const ev = (obj) => `data: ${JSON.stringify(obj)}\r\n\r\n`;
const part = (text, extra = {}) => ev({ candidates: [{ content: { parts: [{ text }] }, ...extra }] });
/** A stream that emits the given pieces (strings, or { wait: ms }) and then either ends or stays silent forever. */
const stream = (pieces, { hang = false } = {}) => new ReadableStream({
  async start(c) { for (const p of pieces) { if (p.wait) await new Promise((r) => setTimeout(r, p.wait)); else c.enqueue(enc.encode(p)); } if (!hang) c.close(); },
});

test('a normal stream: the text grows, thought parts are not part of it, the finish reason and usage are kept', async () => {
  const seen = []; let first = 0;
  const body = stream([ev({ candidates: [{ content: { parts: [{ thought: true, text: 'hmm' }] } }] }), part('{"rows":'), part('[["a"]]}', { finishReason: 'STOP' }), ev({ usageMetadata: { totalTokenCount: 42 } })]);
  const r = await readSSE(body, { onText: (t) => seen.push(t), onFirst: () => first++ });
  assert.equal(r.ended, 'done'); assert.equal(r.text, '{"rows":[["a"]]}'); assert.equal(r.finishReason, 'STOP'); assert.equal(r.usage.totalTokenCount, 42); assert.equal(first, 1, 'onFirst fires once, at the first real text (not the thought)');
  assert.deepEqual(seen, ['{"rows":', '{"rows":[["a"]]}']);
  assert.equal(asResponse(r).candidates[0].content.parts[0].text, '{"rows":[["a"]]}');
});
test('an event split across two network chunks is read as one', async () => {
  const whole = part('hello', { finishReason: 'STOP' }), cut = Math.floor(whole.length / 2);
  const r = await readSSE(stream([whole.slice(0, cut), whole.slice(cut)])); assert.equal(r.text, 'hello'); assert.equal(r.ended, 'done');
});
test('a stream that goes silent ends as "idle" with what arrived so far', async () => {
  const r = await readSSE(stream([part('{"rows":[')], { hang: true }), { idleMs: 60 });
  assert.equal(r.ended, 'idle'); assert.equal(r.text, '{"rows":[');
});
test('a text that repeats itself is stopped as a "loop"', async () => {
  const unit = 'T1: C G Am F | ', pieces = []; for (let i = 0; i < 400; i++) pieces.push(part(unit));
  const r = await readSSE(stream(pieces)); assert.equal(r.ended, 'loop'); assert.ok(r.text.length < unit.length * 400, 'it stopped early');
  assert.equal(looksLooping('{"rows":[["Ana","Ilić"],["Beba","Petrović"]]}'), false, 'a normal answer is not a loop');
});
test('the caller\'s abort ends it at once as "aborted"', async () => {
  const ctl = new AbortController(); setTimeout(() => ctl.abort(), 40);
  const t0 = Date.now(), r = await readSSE(stream([part('x')], { hang: true }), { idleMs: 5000, signal: ctl.signal });
  assert.equal(r.ended, 'aborted'); assert.ok(Date.now() - t0 < 1000);
});
test('an error event ends it as "error" with the error', async () => {
  const r = await readSSE(stream([ev({ error: { code: 503, message: 'overloaded', status: 'UNAVAILABLE' } })])); assert.equal(r.ended, 'error'); assert.equal(r.error.code, 503);
});
test('a refused prompt (promptFeedback without any candidate) is handed on as feedback, not mistaken for a stuck stream', async () => {
  const r = await readSSE(stream([ev({ promptFeedback: { blockReason: 'SAFETY' } })])); assert.equal(r.ended, 'done'); assert.equal(r.blocked.blockReason, 'SAFETY');
  assert.deepEqual(asResponse(r), { promptFeedback: { blockReason: 'SAFETY' } });
});
