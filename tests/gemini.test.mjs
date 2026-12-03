// Gemini import: lean prompt with a strict JSON schema; responses become clean rows; errors are mapped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { resetCooling: _rc } = await import('../src/gemini.js');
const _clear = mem.clear.bind(mem); mem.clear = () => { _clear(); _rc(); }; // a test starts with no model resting from the one before
const { buildRequest, parseResponse, rankModels, usableModels, thinkingVariants, classify, generate, testKey, usageToday, quotaResetAt, setGemini, lastModel, exhaustedModels, AUTO } = await import('../src/gemini.js');

test('request: Serbian Latin rule, columns in order, strict JSON schema, temperature 0', () => {
  const b = buildRequest('passengers', { text: 'Petar Petrović, 71, Slavija' });
  const prompt = b.contents[0].parts[0].text;
  assert.match(prompt, /ćirilicu uvek prepiši srpskom latinicom/);
  assert.match(prompt, /1\. ime; 2\. prezime/);
  assert.equal(b.generationConfig.responseMimeType, 'application/json');
  assert.equal(b.generationConfig.temperature, 0);
  assert.equal(b.contents[0].parts[1].text.includes('Petar'), true);
  const img = buildRequest('fleet', { mime: 'image/jpeg', base64: 'AAAA' });
  assert.deepEqual(img.contents[0].parts[1], { inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } });
  assert.ok(!/[Ѐ-ӿ]/.test(JSON.stringify(b)), 'no Cyrillic in the prompt');
});

test('response → rows padded to the column count, empty rows dropped; unusable answers rejected', () => {
  const json = (rows) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows }) }] } }] });
  const rows = parseResponse('passengers', json([['Petar', 'Petrović', '71', 'M'], ['', '', ''], [' Ana ', 'Ilić', '14', 'Ž', '', 'Slavija', 'Škola', '', 'extra']]));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].length, 8); assert.equal(rows[1][0], 'Ana'); assert.equal(rows[1].length, 8);
  assert.throws(() => parseResponse('passengers', json([])), (e) => e.code === 'empty');
  assert.throws(() => parseResponse('passengers', { promptFeedback: { blockReason: 'SAFETY' } }), (e) => e.code === 'blocked');
  assert.throws(() => parseResponse('passengers', { candidates: [{ content: { parts: [{ text: 'not json' }] } }] }), (e) => e.code === 'empty');
});

// fake Google: scripted answers per model; records what was asked
function fakeGoogle(script) {
  const calls = [];
  const fetchFn = async (url, opts = {}) => {
    const model = (/models\/([^:?]+)(:(?:stream)?[gG]enerateContent)?/.exec(url) || [])[1];
    const body = opts.body ? JSON.parse(opts.body) : null;
    calls.push({ model: /:(?:stream)?generateContent/i.test(url) ? model : 'list', body, key: opts.headers?.['x-goog-api-key'] });
    const step = (/:(?:stream)?generateContent/i.test(url) ? script[model] : script.list)?.shift?.() ?? script[model] ?? { status: 500 };
    const s = typeof step === 'function' ? step(body) : step;
    return { ok: s.status === 200, status: s.status, json: async () => s.json ?? {} };
  };
  return { calls, fetchFn };
}
const OK = { status: 200, json: { candidates: [{ content: { parts: [{ text: '{"rows":[["Ana","Ilić"]]}' }] } }] } };

test('model list: generateContent-capable Gemini models, best for reading lists first', () => {
  const list = usableModels([
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.0-flash', supportedGenerationMethods: ['generateContent'] },
  ]);
  assert.deepEqual(list, ['gemini-3.0-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro']);
  assert.deepEqual(rankModels(['gemini-2.5-flash', 'gemini-flash-latest']).slice(0, 1), ['gemini-flash-latest']);
});

test('thinking: lowest each family accepts, always ending with "no setting"', () => {
  assert.deepEqual(thinkingVariants('gemini-2.5-flash'), [{ thinkingBudget: 0 }, null]);
  assert.deepEqual(thinkingVariants('gemini-2.0-flash'), [null]);
  assert.deepEqual(thinkingVariants('gemini-3.1-flash').at(-1), null);
});

test('errors: bad key, daily vs per-minute quota, overload, region, gone model', () => {
  assert.equal(classify(400, { error: { message: 'API key not valid. Please pass a valid API key.' } }).code, 'key');
  const d = classify(429, { error: { message: 'Quota exceeded for metric: generate_content_free_tier_requests, limit: 250, GenerateRequestsPerDayPerProjectPerModel' } });
  assert.equal(d.code, 'daily'); assert.ok(d.resetAt > Date.now());
  const m = classify(429, { error: { message: 'Resource exhausted', details: [{ retryDelay: '3s' }] } });
  assert.equal(m.code, 'minute'); assert.equal(m.retryMs, 4000, "Google's 3 s + 1 s");
  assert.equal(classify(503, { error: { message: 'The model is overloaded.' } }).code, 'overload');
  assert.equal(classify(400, { error: { message: 'User location is not supported for the API use.' } }).code, 'region');
  assert.equal(classify(404, { error: { message: 'models/gemini-1.0-pro is not found' } }).code, 'model');
});

test('automatic model: gone/overloaded model → next one; the one that worked is tried first next time', async () => {
  mem.clear(); setGemini('AIza-test', AUTO);
  const g = fakeGoogle({ list: [{ status: 200, json: { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] } }], 'gemini-2.5-flash': [{ status: 503, json: { error: { message: 'overloaded' } } }], 'gemini-2.5-flash-lite': [OK, OK] });
  const r = await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  assert.equal(r.model, 'gemini-2.5-flash-lite');
  assert.equal(lastModel(), 'gemini-2.5-flash-lite');
  assert.ok(g.calls.every((c) => c.key === 'AIza-test'), 'key in the header');
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  assert.equal(g.calls.filter((c) => c.model !== 'list').at(-1).model, 'gemini-2.5-flash-lite', 'last good model first');
  assert.equal(g.calls.filter((c) => c.model === 'list').length, 1, 'model list cached');
  assert.equal(usageToday(), 2);
});

test('thinking and schema refusals are retried without them; bad key stops at once', async () => {
  mem.clear(); setGemini('AIza-test', 'gemini-2.5-flash');
  const g = fakeGoogle({ 'gemini-2.5-flash': [{ status: 400, json: { error: { message: 'thinking_budget is not supported' } } }, { status: 400, json: { error: { message: 'Invalid JSON payload: response_schema' } } }, OK] });
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  const b = g.calls.map((c) => c.body.generationConfig);
  assert.deepEqual(b[0].thinkingConfig, { thinkingBudget: 0 }); assert.equal(b[1].thinkingConfig, undefined); assert.ok(b[1].responseSchema); assert.equal(b[2].responseSchema, undefined);
  const bad = fakeGoogle({ 'gemini-2.5-flash': [{ status: 400, json: { error: { message: 'API key not valid' } } }] });
  await assert.rejects(generate(buildRequest('passengers', { text: 'x' }), { fetchFn: bad.fetchFn }), (e) => e.code === 'key');
});

test('short per-minute wait is honoured once; a daily limit on the only model ends with the reset time (no long wait)', async () => {
  mem.clear(); setGemini('AIza-test', 'gemini-2.5-flash');
  const g = fakeGoogle({ 'gemini-2.5-flash': [{ status: 429, json: { error: { message: 'exhausted', details: [{ retryDelay: '0.05s' }] } } }, OK] });
  assert.equal((await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn })).model, 'gemini-2.5-flash');
  const d = fakeGoogle({ 'gemini-2.5-flash': [{ status: 429, json: { error: { message: 'GenerateRequestsPerDayPerProjectPerModel', details: [{ retryDelay: '40s' }] } } }] });
  const t0 = Date.now();
  await assert.rejects(generate(buildRequest('passengers', { text: 'x' }), { fetchFn: d.fetchFn }), (e) => e.code === 'daily' && e.resetAt > Date.now());
  assert.ok(Date.now() - t0 < 1000, 'did not wait 40 s');
  assert.ok(quotaResetAt() - Date.now() <= 24 * 3600e3);
});

test('key check is a real call and reports the model that answered', async () => {
  mem.clear();
  const g = fakeGoogle({ list: [{ status: 200, json: { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] } }], 'gemini-2.5-flash': [OK] });
  assert.equal(await testKey('AIza-new', AUTO, { fetchFn: g.fetchFn }), 'gemini-2.5-flash');
});

test('daily limit: the used-up model is skipped (no wasted request) until the reset, then comes back by itself', async () => {
  mem.clear(); setGemini('AIza-test', AUTO);
  const LIST = { status: 200, json: { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] } };
  const DAILY = { status: 429, json: { error: { message: 'GenerateRequestsPerDayPerProjectPerModel exceeded' } } };
  const g = fakeGoogle({ list: [LIST], 'gemini-2.5-flash': [DAILY, OK], 'gemini-2.5-flash-lite': [OK, OK] });
  assert.equal((await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn })).model, 'gemini-2.5-flash-lite', 'switched automatically');
  assert.deepEqual(exhaustedModels(), ['gemini-2.5-flash']);
  localStorage.setItem('toma-gemini-last', JSON.stringify('')); // even without "last good", the used-up model is not asked
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  assert.equal(g.calls.filter((c) => c.model === 'gemini-2.5-flash').length, 1, 'no second request to the used-up model');
  // the free quota resets → the model is back without anyone doing anything
  localStorage.setItem('toma-gemini-exhausted', JSON.stringify({ 'gemini-2.5-flash': Date.now() - 1000 }));
  localStorage.setItem('toma-gemini-last', JSON.stringify(''));
  assert.deepEqual(exhaustedModels(), []);
  assert.equal((await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn })).model, 'gemini-2.5-flash');
});

test('every model used up: the message says when it resets, without calling Google again', async () => {
  mem.clear(); setGemini('AIza-test', 'gemini-2.5-flash');
  const until = Date.now() + 3600e3;
  localStorage.setItem('toma-gemini-exhausted', JSON.stringify(Object.fromEntries([...(await import('../src/gemini.js')).FALLBACK_MODELS, 'gemini-2.5-flash'].map((m) => [m, until]))));
  const g = fakeGoogle({ list: [{ status: 500 }] });
  await assert.rejects(generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn }), (e) => e.code === 'daily' && e.resetAt === until);
  assert.equal(g.calls.filter((c) => c.model !== 'list').length, 0);
});

test('one deadline for the whole read: a silent Gemini ends with "timeout", never a long wait', async () => {
  mem.clear();
  const models = { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] };
  const fetchFn = (url, o = {}) => (o.method === 'POST' ? new Promise((_, rej) => o.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' })))) : Promise.resolve(new Response(JSON.stringify(models))));
  const t0 = Date.now();
  await assert.rejects(generate({ contents: [], generationConfig: {} }, { key: 'AIza-silent-deadline-77', selection: 'auto', fetchFn, timing: { attempt: 60, total: 150 } }), (e) => (e.code === 'timeout') || assert.fail('got ' + e.code));
  assert.ok(Date.now() - t0 < 600, 'gave up within the deadline');
});
test('an answer that stopped halfway (MAX_TOKENS) is reported as cut, not read as rows', async () => {
  mem.clear();
  const models = { models: [{ name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] }] };
  const fetchFn = async (url, o = {}) => new Response(JSON.stringify(o.method === 'POST' ? { candidates: [{ content: { parts: [{ text: '{"rows":[["Ana","Pe' }] }, finishReason: 'MAX_TOKENS' }] } : models));
  await assert.rejects(generate({ contents: [], generationConfig: {} }, { key: 'AIza-cut-maxtokens-88', selection: 'auto', fetchFn, timing: { attempt: 500, total: 1000 } }), (e) => (e.code === 'cut') || assert.fail('got ' + e.code));
});

// Hotfix v0.28.1 — the user's real phone: a pinned model (gemini-2.5-flash) was "no longer available to new users" (404) and nothing ever fell back
const { FALLBACK_MODELS, geminiModel, modelNotice } = await import('../src/gemini.js');
const GONE = { status: 404, json: { error: { message: 'This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.8-flash for the latest' } } };
const listOf = (...n) => ({ status: 200, json: { models: n.map((x) => ({ name: 'models/' + x, supportedGenerationMethods: ['generateContent'] })) } });
test('HF1: a pinned model that is GONE falls back to automatic at once; the setting goes back to Automatski and a notice names the old model', async () => {
  mem.clear(); setGemini('AIza-hf1-key-xxxxxxxxxxxxxxxxxxxx', 'gemini-2.5-flash');
  const g = fakeGoogle({ list: [listOf('gemini-3.8-flash', 'gemini-2.5-flash')], 'gemini-2.5-flash': [GONE], 'gemini-3.8-flash': [OK] });
  const r = await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  assert.equal(r.model, 'gemini-3.8-flash');
  assert.equal(geminiModel(), AUTO, 'the stored setting no longer pins a dead model');
  assert.equal(modelNotice()?.from, 'gemini-2.5-flash', 'Settings can say which model went away');
});
test('HF2: the built-in fallback list starts with models that exist now, not the retired 2.5 ones', () => {
  assert.ok(FALLBACK_MODELS.slice(0, 3).every((m) => !/2\.5/.test(m)), FALLBACK_MODELS.join());
  assert.ok(FALLBACK_MODELS.includes('gemini-3.8-flash') || FALLBACK_MODELS.includes('gemini-flash-latest'));
});
test('HF3: a thinking level a model refuses is learned — the next call goes straight to the setting that worked', async () => {
  mem.clear(); setGemini('AIza-hf3-key-xxxxxxxxxxxxxxxxxxxx', 'gemini-3.8-flash');
  const T = { status: 400, json: { error: { message: 'Thinking level MINIMAL is not supported for this model. Please retry with other thinking level.' } } };
  const g = fakeGoogle({ 'gemini-3.8-flash': [T, T, OK, OK] });
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  const first = g.calls.length;
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  assert.equal(g.calls.length - first, 1, 'one request, not three');
  assert.deepEqual(g.calls.at(-1).body.generationConfig.thinkingConfig, g.calls[2].body.generationConfig.thinkingConfig, 'the working variant was reused');
});
test('HF4: one slow model cannot eat the whole deadline — the next model answers', async () => {
  mem.clear(); setGemini('AIza-hf4-key-xxxxxxxxxxxxxxxxxxxx', AUTO);
  const calls = [];
  const fetchFn = (url, o = {}) => {
    if (o.method !== 'POST') return Promise.resolve(new Response(JSON.stringify(listOf('gemini-3.8-flash', 'gemini-flash-latest').json)));
    calls.push(/models\/([^:]+)/.exec(url)[1]);
    if (calls.length === 1) return new Promise((_, rej) => o.signal?.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
    return Promise.resolve(new Response(JSON.stringify(OK.json)));
  };
  const r = await generate({ contents: [], generationConfig: {} }, { fetchFn, timing: { attempt: 60, total: 600 } });
  assert.equal(calls.length, 2); assert.notEqual(r.model, calls[0]);
});

test('QA-H2: a pinned model that is only out of daily quota is NOT wiped as "gone" when a different automatic model 404s; a thinking-field "deprecated" 400 is not "model gone"', async () => {
  mem.clear(); setGemini('AIza-qah2-key-xxxxxxxxxxxxxxxxxxx', 'gemini-3.8-pro');
  localStorage.setItem('toma-gemini-exhausted', JSON.stringify({ 'gemini-3.8-pro': Date.now() + 3600e3 }));
  const g = fakeGoogle({ list: [listOf('gemini-3.8-pro', 'gemini-old-preview')], 'gemini-old-preview': [{ status: 404, json: { error: { message: 'models/gemini-old-preview is not found' } } }] });
  await assert.rejects(generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn }));
  assert.equal(geminiModel(), 'gemini-3.8-pro', 'the pin is kept: it only ran out of quota'); assert.equal(modelNotice(), null);
  assert.equal(classify(400, { error: { message: 'thinking_config.thinking_budget is deprecated for this model' } }, 'm').code, 'thinking');
});

test('HF-speed: once a model has worked, the next call goes to it at once — no model-list request, no refused-thinking retries; before/after request counts', async () => {
  mem.clear(); setGemini('AIza-speed-key-xxxxxxxxxxxxxxxxxxx', AUTO);
  const T = { status: 400, json: { error: { message: 'Thinking level MINIMAL is not supported for this model.' } } };
  const g = fakeGoogle({ list: [listOf('gemini-3.8-flash', 'gemini-flash-latest')], 'gemini-3.8-flash': [T, T, OK, OK, OK] });
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  const first = g.calls.length; // list + 3 attempts on a fresh install
  localStorage.removeItem('toma-gemini-models'); // even with the 24 h list cache gone
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g.fetchFn });
  const second = g.calls.length - first;
  assert.equal(first, 5, 'first call: list + one failed model + minimal(400) + budget0(400) + none(200)');
  assert.equal(second, 1, 'next call: ONE request (was 5 before the memory + last-good shortcut)');
  assert.ok(g.calls.slice(first).every((c) => c.model !== 'list'));
});

// v0.28.2 — the user's second phone test: 30 s timeouts on 3.x models, MINIMAL refused again and again
const { VOICE_TIMING } = await import('../src/gemini.js');
test('H2-1: a thinking level refused by one 3.x model is not tried on its siblings — and "low" sits between minimal and no setting', async () => {
  assert.ok(thinkingVariants('gemini-3.7-flash').some((v) => v?.thinkingLevel === 'low'), 'a gentler level exists before "no setting"');
  mem.clear(); setGemini('AIza-h21-key-xxxxxxxxxxxxxxxxxxxxx', 'gemini-flash-latest');
  const T = { status: 400, json: { error: { message: 'Thinking level MINIMAL is not supported for this model. Please retry with other thinking level.' } } };
  const g1 = fakeGoogle({ 'gemini-flash-latest': [T, OK] });
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g1.fetchFn });
  setGemini('AIza-h21-key-xxxxxxxxxxxxxxxxxxxxx', 'gemini-3.7-flash');
  const g2 = fakeGoogle({ 'gemini-3.7-flash': [OK] });
  await generate(buildRequest('passengers', { text: 'x' }), { fetchFn: g2.fetchFn });
  assert.equal(g2.calls.length, 1); assert.notEqual(g2.calls[0].body.generationConfig.thinkingConfig?.thinkingLevel, 'minimal', 'a sibling does not start with the refused level');
});
test('H2-2: a voice call gets room to answer (75 s per attempt, 120 s for the whole read)', () => {
  assert.ok(VOICE_TIMING.attempt === 75000 && VOICE_TIMING.total === 120000, JSON.stringify(VOICE_TIMING)); // 75 s per attempt (a stuck stream is cut after 25 s without text), 120 s for everything
});

// ---- resilience (Google overload / slow / offline) ----
const POST = (script) => { const calls = []; const fetchFn = (url, o = {}) => { const m = (/models\/([^:?]+):(?:stream)?[gG]enerateContent/.exec(url) || [])[1]; if (!m) return Promise.resolve(new Response(JSON.stringify({ models: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-flash-latest'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }))); calls.push({ m, at: Date.now() }); return script(m, o, calls.length); }; return { calls, fetchFn }; };
const R503 = () => Promise.resolve({ ok: false, status: 503, json: async () => ({ error: { message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' } }) });
test('503 everywhere: every model is asked once and rests for 30 s (Google gave no delay), the read ends inside the budget with "overload", and the next read does not ask the resting models again', async () => {
  mem.clear(); const g = POST(() => R503()); const t0 = Date.now(); const { coolLeft } = await import('../src/gemini.js');
  await assert.rejects(generate({ contents: [], generationConfig: {} }, { key: 'AIza-503-all-xxxxxxxxxxxxxxxxxx', selection: 'auto', fetchFn: g.fetchFn, timing: { attempt: 200, total: 900, hedge: 0 } }), (e) => e.code === 'overload' || assert.fail('got ' + e.code));
  assert.ok(Date.now() - t0 < 900 + 100, 'within the total budget');
  const per = {}; for (const c of g.calls) per[c.m] = (per[c.m] || 0) + 1; assert.ok(Object.values(per).every((n) => n === 1), 'no model twice, no waiting on one: ' + JSON.stringify(per));
  assert.ok(g.calls.length >= 3, 'every model was tried: ' + g.calls.length); assert.ok(g.calls.every((c) => coolLeft(c.m) > 25000), 'each one rests ~30 s');
  const before = g.calls.length; await assert.rejects(generate({ contents: [], generationConfig: {} }, { key: 'AIza-503-all-xxxxxxxxxxxxxxxxxx', selection: 'auto', fetchFn: g.fetchFn, timing: { attempt: 200, total: 900, hedge: 0 } }), (e) => e.code === 'overload' || assert.fail('got ' + e.code));
  assert.equal(g.calls.length, before, 'while they rest, nothing is asked again — the answer is still "overload"');
  const g2 = POST((m) => (m === 'gemini-flash-latest' ? Promise.resolve({ ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: '{"rows":[["a"]]}' }] } }] }) }) : R503()));
  mem.clear(); const r = await generate({ contents: [], generationConfig: {} }, { key: 'AIza-503-all-xxxxxxxxxxxxxxxxxx', selection: 'auto', fetchFn: g2.fetchFn, timing: { attempt: 200, total: 900, hedge: 0 } });
  assert.equal(r.model, 'gemini-flash-latest', 'the first model that answers wins; the busy ones are skipped at once');
});
test('a body that stalls after the headers is cut at the per-model cap (the 232 s attempt)', async () => {
  mem.clear(); const stall = (m, o) => Promise.resolve({ ok: true, status: 200, json: () => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('aborted')))) });
  const g = POST(stall); const t0 = Date.now();
  await assert.rejects(generate({ contents: [], generationConfig: {} }, { key: 'AIza-body-stall-xxxxxxxxxxxxxxxx', selection: 'auto', fetchFn: g.fetchFn, timing: { attempt: 80, total: 400 } }), (e) => e.code === 'timeout' || assert.fail('got ' + e.code));
  assert.ok(Date.now() - t0 < 400 + 100, 'ended inside the budget: ' + (Date.now() - t0)); assert.ok(g.calls.length >= 2 && g.calls.length <= 5);
});
test('the network failing twice in a row stops the chain (no burning every model while offline)', async () => {
  mem.clear(); const g = POST(() => Promise.reject(new TypeError('Failed to fetch')));
  await assert.rejects(generate({ contents: [], generationConfig: {} }, { key: 'AIza-net-twice-xxxxxxxxxxxxxxxxxx', selection: 'auto', fetchFn: g.fetchFn, timing: { attempt: 200, total: 900 } }), (e) => e.code === 'network' || assert.fail('got ' + e.code));
  assert.equal(g.calls.length, 2, 'two calls, not the whole chain');
});

test('a network error says what happened (name + message of the fetch error, no content) and whether the device is offline', async () => {
  mem.clear(); const g = POST(() => Promise.reject(new TypeError('Failed to fetch')));
  await assert.rejects(generate({ contents: [], generationConfig: {} }, { key: 'AIza-net-detail-xxxxxxxxxxxxxxxxx', selection: 'auto', fetchFn: g.fetchFn, timing: { attempt: 200, total: 900 } }), (e) => e.code === 'network' && e.offline === false && /TypeError: Failed to fetch/.test(e.detail) || assert.fail(JSON.stringify([e.code, e.offline, e.detail])));
});

// ---- key check and a cut answer (thinking tokens count toward the limit) ----
const CUT = { status: 200, json: { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '' }] } }] } };
test('the key check passes on ANY answer, even one cut by MAX_TOKENS (a 3.x model spends the 16 tokens thinking); it asks for 256', async () => {
  mem.clear(); const g = fakeGoogle({ 'gemini-flash-latest': [CUT] }); setGemini('AIza-keycheck-xxxxxxxxxxxxxxxxxxx', 'gemini-flash-latest');
  const model = await testKey('AIza-keycheck-xxxxxxxxxxxxxxxxxxx', 'gemini-flash-latest', { fetchFn: g.fetchFn });
  assert.equal(model, 'gemini-flash-latest'); assert.equal(g.calls[0].body.generationConfig.maxOutputTokens, 256);
});
test('a cut answer is asked again with double the room (twice at most) before it is reported as cut', async () => {
  mem.clear(); setGemini('AIza-grow-xxxxxxxxxxxxxxxxxxxxxxxx', 'gemini-flash-latest');
  const g = fakeGoogle({ 'gemini-flash-latest': [CUT, OK] });
  const r = await generate({ contents: [], generationConfig: { maxOutputTokens: 1000 } }, { fetchFn: g.fetchFn, key: 'AIza-grow-xxxxxxxxxxxxxxxxxxxxxxxx', selection: 'gemini-flash-latest' });
  assert.equal(r.model, 'gemini-flash-latest'); assert.deepEqual(g.calls.map((c) => c.body.generationConfig.maxOutputTokens), [1000, 2000], 'second ask had double the room');
  const g2 = fakeGoogle({ 'gemini-flash-latest': [CUT, CUT, CUT, CUT] });
  await assert.rejects(generate({ contents: [], generationConfig: { maxOutputTokens: 1000 } }, { fetchFn: g2.fetchFn, key: 'AIza-grow-xxxxxxxxxxxxxxxxxxxxxxxx', selection: 'gemini-flash-latest' }), (e) => e.code === 'cut' || assert.fail('got ' + e.code));
  assert.deepEqual(g2.calls.map((c) => c.body.generationConfig.maxOutputTokens), [1000, 2000, 4000], 'three asks at most');
});

const Q429 = { status: 429, json: { error: { message: 'You exceeded your current quota, please check your plan and billing details.', status: 'RESOURCE_EXHAUSTED', details: [{ retryDelay: '23s' }] } } };
test('429 quota: a model that says so rests for the delay Google named (+1 s), the next model is asked at once, and when all of them rest the answer is the quota with that delay', async () => {
  mem.clear(); setGemini('AIza-quota-xxxxxxxxxxxxxxxxxxxxxxxx', 'auto'); const { coolLeft } = await import('../src/gemini.js');
  const g = fakeGoogle({ 'gemini-3.8-flash': [Q429], 'gemini-flash-latest': [Q429], 'gemini-flash-lite-latest': [Q429], list: [{ status: 200, json: { models: ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) } }] });
  await assert.rejects(generate({ contents: [], generationConfig: {} }, { fetchFn: g.fetchFn, key: 'AIza-quota-xxxxxxxxxxxxxxxxxxxxxxxx', selection: 'auto', timing: { attempt: 200, total: 900, hedge: 0 } }), (e) => e.code === 'minute' && e.retryMs === 24000 || assert.fail(JSON.stringify([e.code, e.retryMs])));
  assert.equal(g.calls.filter((c) => c.model !== 'list').length, 3, 'each model asked once (each has its own quota)'); assert.ok(coolLeft('gemini-3.8-flash') > 20000, 'and it rests for Google\'s delay');
});
test('a model Google says is "no longer available" is dropped for this key for good, and gemini-2.5-flash is not a fallback any more', async () => {
  mem.clear(); const { FALLBACK_MODELS } = await import('../src/gemini.js'); assert.ok(!FALLBACK_MODELS.some((m) => /2\.5/.test(m)), FALLBACK_MODELS.join()); assert.ok(FALLBACK_MODELS.includes('gemini-3.5-flash-lite'));
  setGemini('AIza-dead-xxxxxxxxxxxxxxxxxxxxxxxxxxx', 'auto'); const GONE = { status: 404, json: { error: { message: 'models/gemini-3.8-flash is no longer available to new users. Please update your code to use models/gemini-3.5-flash-lite' } } };
  const list = [{ status: 200, json: { models: ['gemini-3.8-flash', 'gemini-flash-latest'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) } }];
  const g = fakeGoogle({ 'gemini-3.8-flash': [GONE], 'gemini-flash-latest': [OK, OK], list });
  await generate({ contents: [], generationConfig: {} }, { fetchFn: g.fetchFn, key: 'AIza-dead-xxxxxxxxxxxxxxxxxxxxxxxxxxx', selection: 'auto' });
  const g2 = fakeGoogle({ 'gemini-3.8-flash': [OK], 'gemini-flash-latest': [OK], list });
  await generate({ contents: [], generationConfig: {} }, { fetchFn: g2.fetchFn, key: 'AIza-dead-xxxxxxxxxxxxxxxxxxxxxxxxxxx', selection: 'auto' });
  assert.ok(!g2.calls.some((c) => c.model === 'gemini-3.8-flash'), 'the retired model is never asked again');
});
test('a stable model is tried before a "-preview" even when the preview worked last', async () => {
  mem.clear(); setGemini('AIza-prev-xxxxxxxxxxxxxxxxxxxxxxxxxxx', 'auto'); localStorage.setItem('toma-gemini-last', JSON.stringify('gemini-3-flash-preview'));
  const list = [{ status: 200, json: { models: ['gemini-3-flash-preview', 'gemini-3.5-flash'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) } }];
  const g = fakeGoogle({ 'gemini-3.5-flash': [OK], 'gemini-3-flash-preview': [OK], list });
  const r = await generate({ contents: [], generationConfig: {} }, { fetchFn: g.fetchFn, key: 'AIza-prev-xxxxxxxxxxxxxxxxxxxxxxxxxxx', selection: 'auto' });
  assert.equal(r.model, 'gemini-3.5-flash', 'the stable model went first');
});

// ---- free-tier friendly ----
const modelsList = (names) => [{ status: 200, json: { models: names.map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) } }];
test('the key check is a GET /models: no generation request, no quota; a bad key says so; the answer is the stable model Automatski would use', async () => {
  mem.clear(); const { checkKey } = await import('../src/gemini.js');
  const g = fakeGoogle({ list: modelsList(['gemini-3-flash-preview', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']) });
  const m = await checkKey('AIza-check-xxxxxxxxxxxxxxxxxxxxxxxxx', { fetchFn: g.fetchFn });
  assert.equal(m, 'gemini-3.5-flash'); assert.deepEqual(g.calls.map((c) => c.model), ['list'], 'only the list was asked — nothing was generated');
  mem.clear(); const bad = fakeGoogle({ list: [{ status: 400, json: { error: { message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } } }] });
  await assert.rejects(checkKey('AIza-bad-xxxxxxxxxxxxxxxxxxxxxxxxxxxxx', { fetchFn: bad.fetchFn }), (e) => e.code === 'key' || assert.fail(e.code));
  mem.clear(); const q = fakeGoogle({ list: [Q429] });
  await assert.rejects(checkKey('AIza-q-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx', { fetchFn: q.fetchFn }), (e) => e.code === 'minute' || assert.fail(e.code));
});
test('free quotas are per model: when the lite model says 429 the next model answers at once; a daily quota rests the model until the reset', async () => {
  mem.clear(); const key = 'AIza-fam-xxxxxxxxxxxxxxxxxxxxxxxxxxxxx'; setGemini(key, 'auto');
  const list = modelsList(['gemini-3.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.8-flash']);
  const g = fakeGoogle({ 'gemini-3.5-flash-lite': [Q429], 'gemini-3.5-flash': [OK], 'gemini-3.8-flash': [OK], list });
  const r = await generate({ contents: [], generationConfig: {} }, { fetchFn: g.fetchFn, key, selection: 'auto', prefer: 'lite', timing: { hedge: 0 } });
  assert.equal(r.model, 'gemini-3.8-flash', 'the lite model hit its quota, the best flash model answered'); assert.deepEqual(g.calls.filter((c) => c.model !== 'list').map((c) => c.model), ['gemini-3.5-flash-lite', 'gemini-3.8-flash']);
  mem.clear(); setGemini(key, 'auto'); const DAY = { status: 429, json: { error: { message: 'You exceeded your current quota', status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } } };
  const g2 = fakeGoogle({ 'gemini-3.8-flash': [DAY], 'gemini-3.5-flash': [OK], list: modelsList(['gemini-3.8-flash', 'gemini-3.5-flash']) });
  await generate({ contents: [], generationConfig: {} }, { fetchFn: g2.fetchFn, key, selection: 'auto', timing: { hedge: 0 } });
  assert.ok(exhaustedModels().includes('gemini-3.8-flash'), 'a PerDay quota rests the model until the reset (Pacific midnight)');
  assert.ok(JSON.parse(mem.get([...mem.keys()].find((k) => /gemini-diag/.test(k)))).some((d) => /PerDay/.test(d.msg || '')), 'and the quota id is in the diagnostics');
});
test('voice memos prefer the flash-lite family first (free-tier friendly); everything else keeps the full flash first', async () => {
  mem.clear(); const key = 'AIza-lite-xxxxxxxxxxxxxxxxxxxxxxxxxxxxx'; setGemini(key, 'auto'); const list = modelsList(['gemini-3.5-flash', 'gemini-3.5-flash-lite']);
  const g = fakeGoogle({ 'gemini-3.5-flash-lite': [OK], 'gemini-3.5-flash': [OK], list: [...list] });
  assert.equal((await generate({ contents: [], generationConfig: {} }, { fetchFn: g.fetchFn, key, selection: 'auto', prefer: 'lite', timing: { hedge: 0 } })).model, 'gemini-3.5-flash-lite');
  mem.clear(); setGemini(key, 'auto'); const g2 = fakeGoogle({ 'gemini-3.5-flash-lite': [OK], 'gemini-3.5-flash': [OK], list: modelsList(['gemini-3.5-flash', 'gemini-3.5-flash-lite']) });
  assert.equal((await generate({ contents: [], generationConfig: {} }, { fetchFn: g2.fetchFn, key, selection: 'auto', timing: { hedge: 0 } })).model, 'gemini-3.5-flash');
});
