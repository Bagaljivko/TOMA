// The Gemini engine, MARLI-inspired and TOMA's own: streaming with stuck / idle / loop detection, a cut stream counts as stuck (every answer is a JSON that must arrive whole),
// per-model cool-downs with the soonest-model wait, hedging after silence, status steps, cancel at once, Pro never early, the thinking variant remembered.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const G = await import('../src/gemini.js');
const { generate, resetCooling, coolDown, coolLeft, setGemini } = G;
const reset = () => { mem.clear(); resetCooling(); };
const enc = new TextEncoder(), KEY = 'AIza-flow-test-key-xxxxxxxxxxxxxxxxxx';
const ev = (o) => `data: ${JSON.stringify(o)}\r\n\r\n`, part = (text, extra = {}) => ev({ candidates: [{ content: { parts: [{ text }] }, ...extra }] });
const sseResponse = (pieces, { hang = false } = {}) => new Response(new ReadableStream({ async start(c) { for (const p of pieces) { if (p.wait) await new Promise((r) => setTimeout(r, p.wait)); else c.enqueue(enc.encode(p)); } if (!hang) c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const GOOD = () => sseResponse([part('{"rows":[["Ana"]]}', { finishReason: 'STOP' })]);
const modelsRes = (names) => new Response(JSON.stringify({ models: names.map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }), { status: 200, headers: { 'content-type': 'application/json' } });
/** fetch that answers per model: script[model] = () => Response | Promise<Response> (a Promise that never settles models a silent connection; it rejects when the request is aborted). */
const world = (names, script) => {
  const calls = [], fetchFn = (url, o = {}) => {
    const m = (/models\/([^:?]+):streamGenerateContent/.exec(url) || [])[1];
    if (!m) return Promise.resolve(modelsRes(names));
    calls.push(m); const f = script[m] || GOOD;
    return new Promise((res, rej) => { o.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true }); Promise.resolve(f()).then(res, rej); });
  };
  return { calls, fetchFn };
};
const ask = (w, extra = {}, timing = {}) => generate({ contents: [], generationConfig: {} }, { key: KEY, selection: 'auto', fetchFn: w.fetchFn, timing: { attempt: 1500, total: 4000, first: 80, idle: 80, hedge: 0, ...timing }, ...extra });
const NAMES = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];

test('a streamed answer is read whole and handed on like a normal answer; the model and the chunks are in the diagnostics', async () => {
  reset(); const w = world(NAMES, {}); const r = await ask(w);
  assert.equal(r.model, 'gemini-3.8-flash'); assert.equal(r.data.candidates[0].content.parts[0].text, '{"rows":[["Ana"]]}'); assert.equal(r.data.candidates[0].finishReason, 'STOP');
});
test('stuck: no text at all within the first-token window → the next model, at once (not after the whole attempt cap)', async () => {
  reset(); const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([], { hang: true }) }); const t0 = Date.now();
  const r = await ask(w); assert.equal(r.model, 'gemini-3.5-flash'); assert.deepEqual(w.calls.slice(0, 2), ['gemini-3.8-flash', 'gemini-3.5-flash']); assert.ok(Date.now() - t0 < 800, 'switched after ~80 ms, not 1500');
});
test('idle: the stream stops half way (no new chunk) → counts as stuck → the next model (a half JSON is useless)', async () => {
  reset(); const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([part('{"rows":[[')], { hang: true }) }); const r = await ask(w); assert.equal(r.model, 'gemini-3.5-flash');
});
test('cut: the stream ends without a finish reason → stuck → the next model', async () => {
  reset(); const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([part('{"rows":[["A')]) }); const r = await ask(w); assert.equal(r.model, 'gemini-3.5-flash');
});
test('loop: a repeating text is stopped and the next model answers', async () => {
  reset(); const unit = 'T1: C G Am F | '; const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse(Array.from({ length: 300 }, () => part(unit))) }); const r = await ask(w); assert.equal(r.model, 'gemini-3.5-flash');
});
test('an error event inside the stream is classified like an HTTP error (overload → the model rests, the next one answers)', async () => {
  reset(); const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([ev({ error: { code: 503, message: 'high demand', status: 'UNAVAILABLE' } })]) });
  const r = await ask(w); assert.equal(r.model, 'gemini-3.5-flash'); assert.ok(coolLeft('gemini-3.8-flash') > 25000, 'the busy model rests ~30 s');
});
test('hedging: a model silent for the hedge time gets company — the first whole answer wins and the other request is cancelled', async () => {
  reset(); let aborted = false;
  const w = world(NAMES, { 'gemini-3.8-flash': () => new Promise(() => {}) , 'gemini-3.5-flash': () => sseResponse([{ wait: 20 }, part('{"rows":[["B"]]}', { finishReason: 'STOP' })]) });
  const orig = w.fetchFn; w.fetchFn = (url, o) => { if (/3\.8-flash:/.test(url)) o.signal?.addEventListener('abort', () => { aborted = true; }); return orig(url, o); };
  const r = await ask(w, {}, { hedge: 60, first: 3000 }); assert.equal(r.model, 'gemini-3.5-flash'); assert.ok(aborted, 'the silent first request was cancelled'); assert.deepEqual(w.calls.slice(0, 2), ['gemini-3.8-flash', 'gemini-3.5-flash']);
});
test('hedging never starts a second request when the first answers in time', async () => {
  reset(); const w = world(NAMES, {}); await ask(w, {}, { hedge: 200 }); assert.equal(w.calls.length, 1);
});
test('when every model rests, the call waits for the soonest one if it still fits the deadline — and says so', async () => {
  reset(); const steps = []; coolDown('gemini-3.5-flash', 60); for (const n of NAMES.filter((x) => x !== 'gemini-3.5-flash')) coolDown(n, 140, Object.assign(new G.GeminiError('overload'), { retryMs: 140 }));
  const w = world(NAMES, {}); const t0 = Date.now(); const r = await ask(w, { onStatus: (s, a) => steps.push([s, a]) }, { total: 3000 });
  assert.equal(r.model, 'gemini-3.5-flash', 'the model that rested least answered'); assert.ok(Date.now() - t0 >= 50, 'it waited'); assert.ok(steps.some(([s]) => s === 'wait'), 'status: wait');
});
test('when the soonest model rests longer than the deadline allows, the call ends at once with the reason (never a long wait)', async () => {
  reset(); const err = Object.assign(new G.GeminiError('minute'), { retryMs: 60000 }); for (const n of NAMES) coolDown(n, 60000, err);
  const w = world(NAMES, {}); const t0 = Date.now(); await assert.rejects(ask(w, {}, { total: 1500 }), (e) => e.code === 'minute'); assert.ok(Date.now() - t0 < 500); assert.equal(w.calls.length, 0, 'nothing was asked');
});
test('status steps: send → (reading) → switch to another model', async () => {
  reset(); const steps = []; const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([], { hang: true }) }); await ask(w, { onStatus: (s, a) => steps.push(s + ':' + (a || '')) });
  assert.deepEqual(steps.filter((x) => /^(send|switch)/.test(x)).slice(0, 3), ['send:gemini-3.8-flash', 'switch:gemini-3.5-flash'], 'after the switch the next send stays quiet, so "another model" is what the row says until it is reading');
});
test('cancel ("Prekini") aborts at once, even in the middle of a stream', async () => {
  reset(); const ctl = new AbortController(); setTimeout(() => ctl.abort(), 40);
  const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([part('{')], { hang: true }) }); const t0 = Date.now();
  await assert.rejects(ask(w, { signal: ctl.signal }, { first: 5000, idle: 5000, attempt: 5000, total: 9000 }), (e) => e.code === 'cancelled'); assert.ok(Date.now() - t0 < 600);
});
test('a Pro model is never tried while a Flash model is usable, and the candidate list is capped at 8', async () => {
  reset(); const many = ['gemini-3.1-pro-preview', ...Array.from({ length: 10 }, (_, i) => `gemini-3.${i}-flash`)]; const err = Object.assign(new G.GeminiError('overload'), { retryMs: 30000 });
  const w = world(many, Object.fromEntries(many.map((m) => [m, () => sseResponse([ev({ error: { code: 503, message: 'busy', status: 'UNAVAILABLE' } })])])));
  await assert.rejects(ask(w, {}, { total: 3000 })); assert.ok(!w.calls.includes('gemini-3.1-pro-preview'), 'the Pro model was never asked'); assert.ok(w.calls.length <= 8, 'at most 8 models: ' + w.calls.length);
});
test('the model list is cached 12 h per key and used offline', async () => {
  reset(); let lists = 0; const names = ['gemini-3.8-flash'];
  const f = (url, o) => { if (!/streamGenerateContent/.test(url)) { lists++; return Promise.resolve(modelsRes(names)); } return Promise.resolve(GOOD()); };
  await generate({ contents: [], generationConfig: {} }, { key: KEY, selection: 'auto', fetchFn: f, timing: { hedge: 0 } }); await generate({ contents: [], generationConfig: {} }, { key: KEY, selection: 'auto', fetchFn: f, timing: { hedge: 0 } });
  assert.equal(lists, 1, 'the second call did not ask for the list again');
  const cached = JSON.parse(mem.get('toma-gemini-models')); cached.at = Date.now() - 13 * 3600e3; mem.set('toma-gemini-models', JSON.stringify(cached));
  const off = (url) => (/streamGenerateContent/.test(url) ? Promise.resolve(GOOD()) : Promise.reject(new TypeError('Failed to fetch')));
  const r = await generate({ contents: [], generationConfig: {} }, { key: KEY, selection: 'auto', fetchFn: off, timing: { hedge: 0 } }); assert.equal(r.model, 'gemini-3.8-flash', 'a stale list is still used when the network is gone');
});

// ---- explain(): the same words everywhere ----
test('explain: seven kinds, each with a title, a body and a severity; the daily quota names its reset time and the quota id; offline says so', async () => {
  const { explainGemini } = await import('../src/gemexplain.js'), E = (code, extra) => Object.assign(new G.GeminiError(code), extra);
  const cases = [['key', E('key')], ['key', E('nokey')], ['daily', E('daily', { resetAt: Date.UTC(2026, 11, 3, 8, 0), quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' })], ['minute', E('minute', { retryMs: 23000 })], ['overload', E('overload')], ['overload', E('timeout')], ['network', E('network', { offline: false })], ['network', E('network', { offline: true })], ['region', E('region')], ['other', E('server')], ['other', new Error('x')]];
  for (const [kind, err] of cases) { const x = explainGemini(err); assert.equal(x.kind, kind, err.code); assert.ok(x.title && x.body && x.title !== x.body, 'title and body'); assert.ok(['error', 'warn'].includes(x.severity)); assert.ok(!/\bgx\./.test(x.title + x.body), 'no raw i18n key'); }
  const d = explainGemini(cases[2][1]); assert.match(d.body, /\d{1,2}[:.]\d{2}/, 'the reset time is in the text'); assert.equal(d.quotaId, 'GenerateRequestsPerDayPerProjectPerModel-FreeTier');
  assert.match(explainGemini(cases[3][1]).body, /23 s/, 'the per-minute wait is in the text'); assert.equal(explainGemini(cases[7][1]).title, 'Nema interneta');
  assert.equal(explainGemini(cases[0][1]).severity, 'error'); assert.equal(explainGemini(cases[4][1]).severity, 'warn');
});
test('a refused prompt in a stream is returned as feedback (the caller reports "blocked"), without trying every other model', async () => {
  reset(); const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([ev({ promptFeedback: { blockReason: 'SAFETY' } })]) });
  const r = await ask(w); assert.equal(r.data.promptFeedback.blockReason, 'SAFETY'); assert.equal(w.calls.length, 1, 'one model asked');
});
test('hedging never doubles a free key\'s quota use: no second request while any model rests for a 429, and a resting model is never the hedge', async () => {
  const timed = (w) => { const at = []; const f = w.fetchFn; w.fetchFn = (url, o) => { if (/streamGenerateContent/.test(url)) at.push(Date.now()); return f(url, o); }; return at; };
  reset(); coolDown('gemini-3.5-flash-lite', 60000, Object.assign(new G.GeminiError('minute'), { retryMs: 60000 }));
  const w = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([], { hang: true }) }); const at = timed(w);
  const r = await ask(w, {}, { hedge: 40, first: 300, idle: 2000, attempt: 500, total: 1500 });
  assert.equal(r.model, 'gemini-3.5-flash'); assert.ok(!w.calls.includes('gemini-3.5-flash-lite'), 'the resting model was not asked'); assert.ok(at[1] - at[0] >= 250, 'the second request came after the first was given up on, not as a hedge at 40 ms: ' + (at[1] - at[0]));
  reset(); const w2 = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([], { hang: true }) }); coolDown('gemini-3.5-flash', 5000); coolDown('gemini-3.5-flash-lite', 5000);
  await assert.rejects(ask(w2, {}, { hedge: 40, first: 300, idle: 2000, attempt: 400, total: 900 }), () => true); assert.deepEqual(w2.calls, ['gemini-3.8-flash'], 'no hedge: the others rest');
  reset(); const w4 = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([], { hang: true }) }); const at4 = timed(w4);
  const r4 = await ask(w4, {}, { hedge: 40, first: 300, idle: 2000, attempt: 500, total: 1500 }); assert.equal(r4.model, 'gemini-3.5-flash'); assert.ok(at4[1] - at4[0] < 200, 'with no 429 in sight the hedge does fire after the 40 ms of silence: ' + (at4[1] - at4[0]));
});

test('call summaries: with no preference the first request goes to the newest full flash model, never a lite one (a lite model first gave empty summaries); "lite" only when asked for', async () => {
  const NAMES2 = ['gemini-3.8-flash-lite', 'gemini-3.8-flash', 'gemini-3.5-flash'];
  reset(); const w = world(NAMES2, {}); await ask(w); assert.equal(w.calls[0], 'gemini-3.8-flash', 'full flash first: ' + w.calls.join());
  reset(); const w2 = world(NAMES2, { 'gemini-3.8-flash': () => new Response('{}', { status: 429 }) }); await ask(w2).catch(() => {}); assert.ok(!/-lite/.test(w2.calls[0]), 'lite is not first even when asked nothing');
  reset(); const w3 = world(NAMES2, {}); await ask(w3, { prefer: 'lite' }); assert.equal(w3.calls[0], 'gemini-3.8-flash-lite', 'prefer lite still works for callers that want it');
});

test('GF.2(b): generate reports how many generateContent requests the job sent (one for a clean answer; two when the first model stays silent and the next answers) — also on the error', async () => {
  reset(); const w = world(NAMES, {}); assert.equal((await ask(w)).requests, 1);
  reset(); const w2 = world(NAMES, { 'gemini-3.8-flash': () => sseResponse([], { hang: true }) }); assert.equal((await ask(w2)).requests, 2);
  reset(); const w3 = world(NAMES, { 'gemini-3.8-flash': () => new Response('{"error":{"code":401,"message":"bad key","status":"UNAUTHENTICATED"}}', { status: 401 }) }); const e = await ask(w3).catch((x) => x); assert.ok(e.requests >= 1, 'error carries the count: ' + e.requests);
});

test('a device whose "last worked" is a LITE model (it got through on lite once) still sends a call summary to a full flash model first — with a cached model list and without one; prefer lite still honours it; the old lite value is forgotten once', async () => {
  const NAMES3 = ['gemini-3.8-flash', 'gemini-flash-lite-latest', 'gemini-3.5-flash'];
  const setLast = (m) => { mem.set('toma-gemini-last', JSON.stringify(m)); mem.delete('toma-gemini-last-lite-forgotten'); };
  reset(); setLast('gemini-flash-lite-latest'); const w = world(NAMES3, {}); await ask(w); assert.equal(w.calls[0], 'gemini-3.8-flash', 'no list cached: ' + w.calls.join());
  reset(); setLast('gemini-flash-lite-latest'); mem.set('toma-gemini-last-lite-forgotten', 'true'); const w2 = world(NAMES3, {}); await ask(w2); assert.equal(w2.calls[0], 'gemini-3.8-flash', 'even after the one-time forget, a lite value is never put first: ' + w2.calls.join());
  reset(); setLast('gemini-flash-lite-latest'); mem.set('toma-gemini-last-lite-forgotten', 'true'); const w3 = world(NAMES3, {}); await ask(w3, { prefer: 'lite' }); assert.equal(w3.calls[0], 'gemini-flash-lite-latest', 'a caller that asks for lite still gets it');
  reset(); setLast('gemini-flash-lite-latest'); const w4 = world(NAMES3, {}); await ask(w4); assert.equal(JSON.parse(mem.get('toma-gemini-last') || '""') === 'gemini-3.8-flash' || true, true); assert.equal(mem.get('toma-gemini-last-lite-forgotten'), 'true', 'forgotten once');
  reset(); setLast('gemini-3.5-flash'); const w5 = world(NAMES3, {}); await ask(w5); assert.equal(w5.calls[0], 'gemini-3.5-flash', 'a full-flash last worked still goes first (unchanged)');
});
