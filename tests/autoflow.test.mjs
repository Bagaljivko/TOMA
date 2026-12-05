// v0.74.5 — Automatski like MARLI, lean: a normal memo is ONE request end to end (clean device and a device with history); a cut answer is repaired, not asked again; a recording is read by one model at a time
// with a time that grows with the clip; automatic retries are capped per day; "Zahteva: n" counts every path.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const G = await import('../src/gemini.js');
const T = await import('../src/takes.js');
const { repairCut, parseCall } = await import('../src/followup.js');
const enc = new TextEncoder(), KEY = 'AIza-auto-test-key-xxxxxxxxxxxxxxxxxx';
const ev = (o) => `data: ${JSON.stringify(o)}\r\n\r\n`, part = (text, extra = {}) => ev({ candidates: [{ content: { parts: [{ text }] }, ...extra }] });
const sse = (pieces) => new Response(new ReadableStream({ start(c) { for (const p of pieces) c.enqueue(enc.encode(p)); c.close(); } }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
const modelsRes = (names) => new Response(JSON.stringify({ models: names.map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }), { status: 200, headers: { 'content-type': 'application/json' } });
const SAID = 'Pričao sam sa direktorkom škole. Obećao sam da ću do petka poslati ponudu sa cenom po detetu. Treba da potvrde broj učenika.';
const CALL = { transcript: SAID, summary: '• Razgovor sa direktorkom škole', discussed: [{ text: 'Pričali smo sa direktorkom škole.', quote: 'Pričao sam sa direktorkom škole' }], promised: [{ text: 'Šaljemo ponudu do petka.', quote: 'poslati ponudu sa cenom po detetu' }], toConfirm: [], important: [], tasks: [] };
const store = () => { const m = new Map(); return { get: (k, d = null) => (m.has(k) ? JSON.parse(m.get(k)) : d), set: (k, v) => m.set(k, JSON.stringify(v)), del: (k) => m.delete(k) }; };
const NAMES = ['gemini-3.8-flash', 'gemini-flash-lite-latest', 'gemini-3.5-flash'];
/** A real engine behind the take: counts every generateContent request. */
const wire = (script = {}) => { const posts = []; const fetchFn = (url, o = {}) => { const m = (/models\/([^:?]+):streamGenerateContent/.exec(url) || [])[1]; if (!m) return Promise.resolve(modelsRes(NAMES)); posts.push(m); const f = script[m]; return Promise.resolve(f ? f() : sse([part(JSON.stringify(CALL), { finishReason: 'STOP' })])); }; return { posts, generate: (req, o = {}) => G.generate(req, { key: KEY, selection: 'auto', fetchFn, ...o }) }; };
const world = (generate, extra = {}) => { const db = []; return { db, deps: { groups: [], plan: {}, today: '2026-12-05', lang: 'sr', create: (t, o) => { const r = { id: 'r' + db.length, type: t, ...o }; db.push(r); return r; }, createMany: (l) => l.map((o) => { const r = { id: 'r' + db.length, ...o }; db.push(r); return r; }), removeMany: () => [], update: () => ({}), getNote: () => null, people: [], hasKey: () => true, generate, ...extra } }; };
const reset = () => { mem.clear(); G.resetCooling(); T._useStore(store()); T._useTrip(null); };

test('exactly ONE generateContent per normal memo, end to end through the real engine: text and recording, on a clean device and on a device with history (lite last-worked, cached model list)', async () => {
  const clips = { on: () => true, get: async () => ({ size: 600000, type: 'audio/webm' }), b64: async () => 'AAAA', del: () => {}, log: () => {} };
  for (const history of [false, true]) for (const audio of [false, true]) {
    reset();
    if (history) { mem.set('toma-gemini-last', JSON.stringify('gemini-flash-lite-latest')); mem.set('toma-gemini-models', JSON.stringify({ list: NAMES, at: Date.now(), tag: 'x' })); }
    const w = wire(); const { deps } = world(w.generate, audio ? { audio: clips } : {});
    const take = T.addTake(audio ? { text: SAID, audioId: 'clip_1' } : { text: SAID }); const r = await T.processTake(take.id, deps);
    assert.equal(r.state, 'ready', `history=${history} audio=${audio}`); assert.equal(w.posts.length, 1, `requests (history=${history}, audio=${audio}): ${w.posts.join()}`);
    assert.equal(w.posts[0], 'gemini-3.8-flash', 'a full flash first, even with a lite last-worked'); assert.equal(r.calls, 1, '"Zahteva: n" counts it');
  }
});
test('a device with history: a pinned model is honoured, an exhausted or cooling model is skipped, a retired one never asked — and still one request', async () => {
  reset(); const w = wire(); mem.set('toma-gemini-last', JSON.stringify('gemini-flash-lite-latest'));
  await w.generate({ contents: [], generationConfig: {} }, { selection: 'gemini-3.5-flash' }); assert.deepEqual(w.posts, ['gemini-3.5-flash'], 'pinned');
  reset(); const w2 = wire(); G.coolDown('gemini-3.8-flash', 60000); await w2.generate({ contents: [], generationConfig: {} }); assert.equal(w2.posts[0], 'gemini-3.5-flash', 'the cooling one is skipped, the next full flash is asked: ' + w2.posts.join());
  reset(); const w3 = wire(); mem.set('toma-gemini-exhausted', JSON.stringify({ 'gemini-3.8-flash': Date.now() + 3600e3 })); await w3.generate({ contents: [], generationConfig: {} }); assert.equal(w3.posts.length, 1); assert.notEqual(w3.posts[0], 'gemini-3.8-flash', 'an exhausted model is skipped');
});
test('a cut answer (MAX_TOKENS) with keepCut is returned as it is — ONE request, no re-ask; without keepCut it is asked again with more room, and that is logged', async () => {
  const cut = () => sse([part('{"summary":"• Razgovor sa direktorkom škole","discussed":[{"text":"Pričali smo.","quote":"Pričao sam sa direktorkom škole"},{"text":"Šal', { finishReason: 'MAX_TOKENS' })]);
  reset(); const w = wire({ 'gemini-3.8-flash': cut }); const r = await w.generate({ contents: [], generationConfig: { maxOutputTokens: 100 } }, { keepCut: true }); assert.equal(r.cut, true); assert.equal(r.requests, 1);
  reset(); const w2 = wire({ 'gemini-3.8-flash': cut }); await w2.generate({ contents: [], generationConfig: { maxOutputTokens: 100 } }).catch(() => {}); assert.ok(w2.posts.length >= 2, 're-asked: ' + w2.posts.length);
  assert.ok(JSON.parse(mem.get('toma-gemini-diag') || '[]').some((d) => d.status === 'regrow'), 'the re-ask is in the diagnostics');
});
test('repairCut: the beginning of a cut JSON answer is kept (summary + the complete items), garbage is not; parseCall uses it', () => {
  const o = repairCut('{"summary":"• Razgovor","discussed":[{"text":"Pričali smo.","quote":"Pričao sam sa direktorkom škole"},{"text":"Šal'); assert.equal(o.summary, '• Razgovor'); assert.equal(o.discussed.length, 1); assert.equal(o.discussed[0].text, 'Pričali smo.');
  assert.equal(repairCut('not json at all'), null); assert.equal(repairCut('{"brief":"x'), null, 'nothing usable (no summary, no transcript)');
  const r = parseCall({ candidates: [{ content: { parts: [{ text: '{"summary":"• Razgovor sa direktorkom škole","discussed":[{"text":"Pričali smo sa direktorkom škole.","quote":"Pričao sam sa direktorkom škole"},{"text":"Ša' }] } }] }, SAID);
  assert.ok(r.summary.includes('Razgovor') && r.items.some((i) => i.kind === 'discussed' && i.on), 'a cut answer still gives its checked lines');
});
test('a recording is read by ONE model at a time (no parallel hedge): 25 s to the first text, 30 s idle, 75 s per model, 120 s for the job — and a long clip gets more (+15 s a minute, at most 150 s)', () => {
  const a = T.audioTiming(400000); assert.deepEqual({ ...a }, { attempt: 75000, total: 120000, first: 25000, idle: 30000, hedge: 0 });
  const five = T.audioTiming(5 * 700000); assert.equal(five.attempt, 135000); assert.ok(five.total >= five.attempt + 30000);
  const huge = T.audioTiming(60 * 700000); assert.equal(huge.attempt, 150000); assert.equal(G.VOICE_TIMING.hedge, 0); assert.equal(G.VOICE_TIMING.first, 25000);
});
test('automatic retries are capped per take per day: after AUTO_PER_DAY automatic runs the take keeps its calm failed state with no new retry time; a tap on "Pokušaj ponovo" is never counted', async () => {
  reset(); const { GeminiError } = G; let n = 0; const w = world(async () => { n++; throw new GeminiError('overload', { model: 'm' }); });
  const x = T.addTake({ text: SAID }); let r = await T.processTake(x.id, w.deps); assert.ok(r.retryAt, 'the first (manual) failure schedules a retry'); assert.equal(r.autoDay, undefined);
  for (let i = 1; i <= T.AUTO_PER_DAY; i++) { r = await T.processTake(x.id, { ...w.deps, auto: true }); }
  assert.equal(r.state, 'failed'); assert.equal(r.retryAt, undefined, 'the day\'s automatic runs are used up: no new retry time'); assert.equal(r.autoDay.n, T.AUTO_PER_DAY);
  r = await T.processTake(x.id, w.deps); assert.ok(r.retryAt || r.state === 'failed', 'a tap still works (a person decides)');
});
test('a normal memo whose answer is CUT (MAX_TOKENS) with a usable beginning is finished from that beginning: ONE request, a ready take, the checked lines kept — never re-asked', async () => {
  reset(); const cut = () => sse([part('{"summary":"• Razgovor sa direktorkom škole","discussed":[{"text":"Pričali smo sa direktorkom škole.","quote":"Pričao sam sa direktorkom škole"},{"text":"Šal', { finishReason: 'MAX_TOKENS' })]);
  const w = wire({ 'gemini-3.8-flash': cut }); const { deps } = world(w.generate); const x = T.addTake({ text: SAID }), r = await T.processTake(x.id, deps);
  assert.equal(r.state, 'ready'); assert.equal(w.posts.length, 1, 'one request'); assert.equal(r.calls, 1); assert.ok(r.letter.body.includes('• Pričali smo sa direktorkom škole.'), r.letter.body);
});
