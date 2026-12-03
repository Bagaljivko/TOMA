// Gemini reads photos, PDFs and pasted text into import rows — with the user's own key, straight from this device to Google.
// Lessons from MARLI, adapted to TOMA:
//  • "Automatski" model: list the models this key can use (cached a day), try the one that last worked first, and move to
//    the next on "model gone", overload or quota — the user never has to know model names.
//  • Minimal thinking (reading a list needs no reasoning): faster and lighter on the free quota; models that refuse a
//    thinking setting are retried without it. A model that rejects the strict JSON schema is retried without the schema.
//  • No long waits in the user flow: a short Google "retry in Ns" (≤ 5 s) is honoured once, longer ones go to the next
//    model or end with a clear message (daily limit + when it resets, per-minute limit, overload, bad key, region, offline).
//  • A model that hits its daily free limit is skipped (no wasted request) until the quota resets, then returns by itself.
//  • Each attempt is logged (model, status, ms) for diagnostics; requests today are counted on this device.
// Storage: the key and its preferences live in `local` (device). With "sync key" on (default), Drive sync (step 11) will
// carry the key to the planner's other devices through their own Drive — never anywhere else.
import { local } from './store.js';

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const AUTO = 'auto';
export const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite']; // the 2.5 ones are retired for new keys: last resort only
/** Voice calls: a long monologue with a JSON answer from a 3.x model can take 40 s+ — one attempt gets 45 s, but the whole read never runs past 90 s (a stuck Google is told so, not waited on). */
export const VOICE_TIMING = { attempt: 45000, total: 90000 };
const MODELS_TTL = 24 * 3600e3, ATTEMPT_MS = 30000, TOTAL_MS = 90000, BACKOFF_503 = [2000, 5000], SKIP_503_MS = 120000, MAX_MODELS = 5;
// One deadline for the whole read (all models and retries): the import never waits longer than this.
// Tests on 127.0.0.1 may shorten the timings (local 'gemini-ms' = { attempt, total }).
const timings = () => { const o = typeof location !== 'undefined' && location.hostname === '127.0.0.1' ? local.get('gemini-ms', null) : null; return { attempt: o?.attempt || ATTEMPT_MS, total: o?.total || TOTAL_MS }; };

export const geminiKey = () => local.get('gemini-key', '') || '';
export const geminiModel = () => { const m = local.get('gemini-model', '') || AUTO; return /^gemini-/.test(m) || m === AUTO ? m : AUTO; };
export const geminiSyncKey = () => local.get('gemini-sync', true) !== false;
export const lastModel = () => local.get('gemini-last', '') || '';
export function setGemini(key, model = geminiModel()) {
  const prev = geminiKey();
  if (key) local.set('gemini-key', key.trim()); else local.del('gemini-key');
  local.set('gemini-model', model || AUTO);
  if ((key || '') !== prev) { local.del('gemini-models'); local.del('gemini-last'); }
}
/** A pinned model that Google has retired: the setting goes back to Automatski and Settings says which model went away (until it is dismissed). */
export const modelNotice = () => local.get('gemini-notice', null);
export const clearModelNotice = () => local.del('gemini-notice');
const thinkMemo = () => local.get('gemini-think', {});
const famKey = (m) => (/gemini-3|-latest$/.test(m) ? 'family-3' : null); // one 3.x model refusing a level is news about its siblings too
const thinkStart = (m, n) => Math.min(Math.max(thinkMemo()[m] || 0, thinkMemo()[famKey(m)] || 0), n - 1);
export const setGeminiSync = (on) => local.set('gemini-sync', !!on);

export class GeminiError extends Error { constructor(code, extra = {}) { super(code); this.code = code; Object.assign(this, extra); } }

// ---------------- models ----------------
const EXCLUDE = /embed|tts|image|imagen|veo|live|audio|aqa|learnlm|gemma|robotics|computer-use|native|thinking-exp|search/i;
const version = (n) => Number((/gemini-(\d+(?:\.\d+)?)/.exec(n) || [])[1] || 0);
/** Best first for reading lists: newest flash, then flash-lite, then pro; "-latest" aliases right after their family's newest. */
export function rankModels(names) {
  const score = (n) => (/-lite/.test(n) ? 1 : /flash/.test(n) ? 2 : /pro/.test(n) ? 0 : 0.5) * 100 + (/-latest$/.test(n) ? 99 : version(n) * 10) - (/preview|exp/.test(n) ? 15 : 0); // a stable model wins over a '-preview' of the same generation
  return [...new Set(names)].sort((a, b) => score(b) - score(a) || a.localeCompare(b));
}
export function usableModels(models) {
  return rankModels(models.filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => String(m.name).replace(/^models\//, '')).filter((n) => /^gemini-/.test(n) && !EXCLUDE.test(n)));
}
export async function listModels(key = geminiKey(), { force = false, fetchFn = fetch } = {}) {
  if (!key) throw new GeminiError('nokey');
  const tag = key.slice(-6), cached = local.get('gemini-models', null);
  if (!force && cached?.tag === tag && Date.now() - cached.at < MODELS_TTL && cached.list?.length) return cached.list;
  let r;
  try { r = await fetchFn(`${API}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } }); } catch { if (cached?.tag === tag && cached.list?.length) return cached.list; throw new GeminiError('network'); }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw classify(r.status, data, '');
  const list = usableModels(data?.models || []);
  local.set('gemini-models', { tag, at: Date.now(), list });
  return list;
}
// Daily limits: a model that hit its free daily limit is skipped until Google resets the quota (midnight in California),
// then it comes back by itself. Kept per device in `local`.
const DEAD_MS = 14 * 864e5, deadTag = (key) => String(key || '').slice(-6);
const deadModels = (key) => { const now = Date.now(), m = local.get('gemini-dead', {}); return Object.keys(m).filter((k) => k.startsWith(deadTag(key) + ':') && now - m[k] < DEAD_MS).map((k) => k.slice(7)); }; // models Google says are gone for THIS key
const markDead = (key, model) => { try { local.set('gemini-dead', { ...local.get('gemini-dead', {}), [deadTag(key) + ':' + model]: Date.now() }); } catch { /* memory only */ } };
const exhausted = () => { const now = Date.now(), m = local.get('gemini-exhausted', {}); return Object.fromEntries(Object.entries(m).filter(([, until]) => until > now)); };
export const exhaustedModels = () => Object.keys(exhausted());
// A model that answered 503 "high demand" a moment ago is skipped for ~2 min (unless every model did): the chain does not hammer an overloaded service.
const overloaded = () => { const now = Date.now(), m = local.get('gemini-503', {}); return Object.fromEntries(Object.entries(m).filter(([, at]) => now - at < SKIP_503_MS)); };
const markOverloaded = (model) => { try { local.set('gemini-503', { ...overloaded(), [model]: Date.now() }); } catch { /* memory only */ } };
export const clearOverloaded = () => { try { local.set('gemini-503', {}); } catch { /* ignore */ } };
function markExhausted(model, until) { local.set('gemini-exhausted', { ...exhausted(), [model]: until || quotaResetAt() }); }

async function candidates(key, selection, fetchFn, prefer = '') {
  const out = Object.fromEntries([...Object.entries(exhausted()), ...deadModels(key).map((m) => [m, Infinity])]); // a retired model is skipped like an exhausted one — for good
  if (selection && selection !== AUTO && !out[selection]) return [selection]; // a pinned model that ran out falls back to automatic until the reset
  const known = lastModel();
  if (known && !/preview|exp/.test(known) && !out[known] && !local.get('gemini-models', null)?.list?.length) return [known, ...FALLBACK_MODELS.filter((n) => n !== known && !out[n])].slice(0, MAX_MODELS); // a model has worked before: go straight to it, no list request on the way
  let list = null;
  try { list = await listModels(key, { fetchFn }); } catch (e) { if (e.code === 'key') throw e; }
  const names = list?.length ? list : FALLBACK_MODELS, last = lastModel(), order = [];
  if (last && !/preview|exp/.test(last) && (!list || list.includes(last))) order.push(last); // the model that worked last goes first — unless it is a '-preview' (a stable one is tried before it)
  for (const n of names) if (!order.includes(n)) order.push(n);
  const usable = order.filter((n) => !out[n]);
  if (!usable.length) throw new GeminiError('daily', { resetAt: Math.min(...Object.values(out).filter(Number.isFinite), Date.now() + 864e5) });
  const busy = overloaded(), calm = usable.filter((n) => !busy[n]);
  let ordered = calm.length ? calm : usable;
  if (prefer === 'lite') { const lite = ordered.find((n) => /-lite/.test(n) && !/preview|exp/.test(n)); if (lite) ordered = [lite, ...ordered.filter((n) => n !== lite)]; } // free-tier friendly: the small model first for short memos (its own quota, far fewer tokens), the full one next
  const pick = ordered.slice(0, MAX_MODELS);
  logAttempt({ model: 'pick', status: 'order', msg: pick.join(' > ') + (last ? ` (last worked: ${last}${/preview|exp/.test(last) ? ', a preview: not first' : ''})` : '') }); // why this model
  return pick;
}
/** Lowest thinking a model accepts (reading a list needs none); the last variant sends no setting at all. */
export function thinkingVariants(model) {
  const m = String(model).toLowerCase();
  if (/gemini-(1\.|2\.0)/.test(m)) return [null];
  if (/gemini-2\.5/.test(m)) return [{ thinkingBudget: /pro/.test(m) ? 128 : 0 }, null];
  return [{ thinkingLevel: 'minimal' }, { thinkingLevel: 'low' }, { thinkingBudget: 0 }, null];
}

// ---------------- errors ----------------
/** Next midnight in California = when the free daily quota resets. */
export function quotaResetAt(now = Date.now()) {
  const pt = (t) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(t).map((x) => [x.type, x.value])); return p; };
  const p = pt(now), secs = Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second);
  return now + (86400 - secs) * 1000;
}
export function classify(status, data, model) {
  const msg = String(data?.error?.message || data?.error?.status || ''), det = JSON.stringify(data?.error?.details || '');
  if (status === 400 && /API_KEY_INVALID|API key not valid|API key expired/i.test(msg + det)) return new GeminiError('key');
  if (status === 400 && /location is not supported|User location/i.test(msg)) return new GeminiError('region');
  if (status === 401 || status === 403) return new GeminiError(/PERMISSION_DENIED.*model|not have access to model/i.test(msg) ? 'model' : 'key', { model });
  if (status === 400 && /thinking/i.test(msg)) return new GeminiError('thinking', { model }); // a deprecated thinking field is not a gone model
  if (status === 404 || /is not found|not supported for generateContent|no longer available|deprecated/i.test(msg)) return new GeminiError('model', { model });
  if (status === 429 || status === 503 || /RESOURCE_EXHAUSTED|overloaded|UNAVAILABLE/i.test(msg)) {
    const rd = /"retryDelay":"(\d+(?:\.\d+)?)s"/.exec(det);
    const daily = status === 429 && /PerDay|per day|daily/i.test(msg + det);
    return new GeminiError(status === 429 ? (daily ? 'daily' : 'minute') : 'overload', { model, retryMs: rd ? Math.ceil(Number(rd[1]) * 1000) : status === 429 ? 60000 : 30000, resetAt: daily ? quotaResetAt() : 0 });
  }
  if (status === 400) return new GeminiError(/thinking/i.test(msg) ? 'thinking' : /schema|response_?mime|responseSchema|field/i.test(msg) ? 'schema' : 'bad', { model, msg: msg.slice(0, 200) });
  return new GeminiError('server', { model, status });
}

// ---------------- diagnostics + usage ----------------
function logAttempt(a) { const l = local.get('gemini-diag', []); l.push({ at: Date.now(), ...a }); local.set('gemini-diag', l.slice(-30)); }
export const geminiDiag = () => local.get('gemini-diag', []);
/** VB: which route a take used (audio / text), whether it fell back and why, how long it took — diagnostics only, never a label in the UI. */
export function logRoute(e) { const l = local.get('gemini-diag', []); l.push({ at: Date.now(), model: 'route', ...e }); local.set('gemini-diag', l.slice(-30)); }
const ptDay = (t = Date.now()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(t);
function countUse() { const u = local.get('gemini-usage', null), d = ptDay(); local.set('gemini-usage', { day: d, n: u?.day === d ? u.n + 1 : 1 }); }
export const usageToday = () => { const u = local.get('gemini-usage', null); return u?.day === ptDay() ? u.n : 0; };

// ---------------- calls ----------------
const sleep = (ms, signal) => new Promise((res, rej) => { const t = setTimeout(res, ms); signal?.addEventListener('abort', () => { clearTimeout(t); rej(new GeminiError('cancelled')); }, { once: true }); });

/** generateContent with automatic model choice, thinking/schema fallbacks and a short quota retry. → { data, model } */
export async function generate(body, { key = geminiKey(), selection = geminiModel(), signal, fetchFn = fetch, timing, allowCut = false, prefer = '' } = {}) {
  if (!key) throw new GeminiError('nokey');
  const { attempt, total, backoff = BACKOFF_503 } = { ...timings(), ...timing }, end = Date.now() + total;
  try { return await run(await candidates(key, selection, fetchFn, prefer)); }
  catch (e) {
    // a pinned model that is GONE (404 / "no longer available"): back to automatic, and the setting stops pinning it
    if (e?.code !== 'model' || !selection || selection === AUTO || e.model !== selection) throw e; // only when the PINNED model itself is gone
    const r = await run((await candidates(key, AUTO, fetchFn, prefer)).filter((n) => n !== selection));
    local.set('gemini-model', AUTO); local.set('gemini-notice', { from: selection, at: Date.now() });
    return r;
  }
  async function run(models) {
  let last = null, netFails = 0, backoffs = 0, quota429 = 0, skipFamily = null;
  for (const model of models) {
    if (skipFamily !== null && /-lite/.test(model) === skipFamily) continue; // after a 429 only ONE model of the OTHER family is tried (free quotas are per model)
    let variants = thinkingVariants(model), schema = true, retried = false, grown = 0;
    for (let vi = thinkStart(model, variants.length); vi < variants.length;) {
      if (signal?.aborted) throw new GeminiError('cancelled');
      if (Date.now() >= end) throw new GeminiError('timeout');
      const gc = { ...body.generationConfig }; if (grown && gc.maxOutputTokens) gc.maxOutputTokens = Math.min(gc.maxOutputTokens * 2 ** grown, 32768); // a cut answer gets more room (thinking tokens count toward the limit)
      if (variants[vi]) gc.thinkingConfig = variants[vi]; else delete gc.thinkingConfig;
      if (!schema) delete gc.responseSchema;
      const ctl = new AbortController(), stop = () => ctl.abort(), tm = setTimeout(stop, Math.max(1, Math.min(attempt, end - Date.now()))), t0 = Date.now();
      signal?.addEventListener('abort', stop, { once: true });
      const wake = () => { if (!document.hidden && Date.now() - t0 >= attempt) stop(); }; // a phone that slept: timers froze, so the deadline is checked again the moment the page is back
      try { document.addEventListener('visibilitychange', wake); } catch { /* no document */ }
      const done = () => { clearTimeout(tm); signal?.removeEventListener('abort', stop); try { document.removeEventListener('visibilitychange', wake); } catch { /* none */ } };
      let r;
      try { r = await fetchFn(`${API}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ ...body, generationConfig: gc }), signal: ctl.signal }); }
      catch (err) { done(); if (signal?.aborted) throw new GeminiError('cancelled'); const timeout = ctl.signal.aborted; logAttempt({ model, status: timeout ? 'timeout' : 'network', ms: Date.now() - t0, ...(timeout ? {} : { msg: `${err?.name || 'Error'}: ${String(err?.message || '').slice(0, 80)}`, online: typeof navigator !== 'undefined' ? navigator.onLine : null }) }); if (timeout && Date.now() >= end - 5) throw new GeminiError('timeout'); last = new GeminiError(timeout ? 'timeout' : 'network', timeout ? { model } : { model, offline: typeof navigator !== 'undefined' && navigator.onLine === false, detail: `${err?.name || 'Error'}: ${String(err?.message || '').slice(0, 60)}` }); /* a dropped request (a locked phone, a tab put to sleep) is NOT 'no internet' */ if (!timeout && (navigator.onLine === false || ++netFails >= 2)) throw last; break; } // offline, or the network failed twice in a row: stop, do not burn the whole chain
      netFails = 0;
      const data = await r.json().catch(() => null); // the same timer still runs: a body that stalls after the headers is cut at the same cap
      done();
      if (ctl.signal.aborted && !signal?.aborted && !data) { logAttempt({ model, status: 'timeout', ms: Date.now() - t0, msg: 'body' }); last = new GeminiError('timeout', { model }); if (Date.now() >= end - 5) throw last; break; }
      if (signal?.aborted) throw new GeminiError('cancelled');
      logAttempt({ model, status: r.status, ms: Date.now() - t0, msg: r.ok ? '' : String(data?.error?.message || '').slice(0, 140) });
      if (r.ok && data?.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
        if (allowCut) { countUse(); local.set('gemini-last', model); return { data, model, cut: true }; } // a key check only needs ANY answer: the key works
        if (grown < 2 && body.generationConfig?.maxOutputTokens && body.generationConfig.maxOutputTokens * 2 ** (grown + 1) <= 32768) { grown++; continue; } // thinking can eat the whole allowance: ask again with double the room (twice at most)
        countUse(); throw new GeminiError('cut', { model });
      } // the answer stopped halfway
      if (r.ok) { countUse(); local.set('gemini-last', model); if (vi) local.set('gemini-think', { ...thinkMemo(), [model]: vi }); return { data, model }; } // a thinking level the model refused is not tried again
      const e = classify(r.status, data, model);
      if (e.code === 'key' || e.code === 'region') throw e;
      if (e.code === 'thinking') { vi++; const fk = famKey(model); if (fk) local.set('gemini-think', { ...thinkMemo(), [fk]: Math.max(thinkMemo()[fk] || 0, vi) }); continue; }
      if (e.code === 'schema' && schema) { schema = false; continue; }
      if (e.code === 'overload') markOverloaded(model);
      const wait = e.code === 'overload' ? backoff[Math.min(backoffs++, backoff.length - 1)] : e.code === 'minute' && e.retryMs <= 5000 ? e.retryMs : 0; // 503: once more after 2 s, then (next model) after 5 s
      if (wait && !retried && Date.now() + wait < end) { retried = true; await sleep(wait, signal); continue; }
      if (e.code === 'model' && /no longer available|not found|deprecated/i.test(String(data?.error?.message || '') + ' ' + r.status)) markDead(key, model); // Google retired it for this key: never asked again
      if (e.code === 'minute') { try { local.set('gemini-quota', Date.now()); } catch { /* memory only */ } if (++quota429 >= 2 || !models.some((m) => /-lite/.test(m) !== /-lite/.test(model))) throw e; skipFamily = /-lite/.test(model); last = e; break; } // a 429 quota: ONE model of the other family (lite <-> flash) is tried, then stop — the schedule comes back after the delay Google named
      if (e.code === 'daily') markExhausted(model, e.resetAt);
      last = e; break; // model gone, quota, overload, other 400 → next model
    }
  }
  throw last || new GeminiError('server');
  }
}

const COLS = {
  passengers: ['ime', 'prezime', 'godine (broj)', 'pol (M ili Ž)', 'telefon', 'polazište (gde ulazi)', 'grupa', 'napomena'],
  fleet: ['naziv vozila', 'tip (autobus, minibus, midibus ili kombi)', 'tablice', 'broj mesta (broj)', 'vozač', 'telefon vozača'],
  rooming: ['hotel', 'broj sobe', 'tip sobe (npr. 2-krevetna)', 'gost 1', 'gost 2', 'gost 3', 'gost 4'],
};
const WHAT = { passengers: 'putnika', fleet: 'vozila', rooming: 'sobe' };

/** Request body for generateContent. input = { text } or { mime, base64 }. */
export function buildRequest(kind, input) {
  const cols = COLS[kind];
  const prompt = `Izvuci podatke za uvoz u TOMA (turistička agencija). Jedan red po stavci (${WHAT[kind]}). Kolone tačno ovim redom: ${cols.map((c, i) => `${i + 1}. ${c}`).join('; ')}.
Pravila: ne izmišljaj podatke — ako nečega nema, prazan string; ćirilicu uvek prepiši srpskom latinicom (č ć š ž đ); tablice velikim slovima; brojevi bez jedinica; preskoči zaglavlja, zbirove i prazne redove.`;
  const parts = [{ text: prompt }];
  if (input.text) parts.push({ text: `Dokument:\n${String(input.text).slice(0, 60000)}` });
  else parts.push({ inline_data: { mime_type: input.mime, data: input.base64 } });
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0, maxOutputTokens: 8192,
      responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: { rows: { type: 'ARRAY', items: { type: 'ARRAY', items: { type: 'STRING' } } } }, required: ['rows'] },
    },
  };
}

/** generateContent response → rows (padded / trimmed to the column count). Throws { code } on anything unusable. */
export function parseResponse(kind, json) {
  const text = json?.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text || '').join('') || '';
  if (!text) throw new GeminiError(json?.promptFeedback?.blockReason ? 'blocked' : 'empty');
  let data;
  try { data = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')); } catch { throw new GeminiError('empty'); }
  const n = COLS[kind].length;
  const rows = (data.rows || []).filter(Array.isArray).map((r) => Array.from({ length: n }, (_, i) => String(r[i] ?? '').trim())).filter((r) => r.some(Boolean));
  if (!rows.length) throw new GeminiError('empty');
  return rows;
}

export async function extract(kind, input, opts = {}) {
  const { data } = await generate(buildRequest(kind, input), opts);
  return parseResponse(kind, data);
}

/** Real check: a tiny call through the same path (model choice included). → model that answered */
/** The free key check: GET /models spends no generation quota. 200 = the key works (→ the model Automatski would use), 400/403 = a bad key, 429 = quota. */
export async function checkKey(key, opts = {}) {
  const list = await listModels(key, { force: true, fetchFn: opts.fetchFn || fetch });
  if (!list.length) throw new GeminiError('model');
  return list.find((n) => !/preview|exp/.test(n)) || list[0];
}
export async function testKey(key, selection = AUTO, opts = {}) {
  const { model } = await generate({ contents: [{ role: 'user', parts: [{ text: 'Odgovori samo: OK' }] }], generationConfig: { temperature: 0, maxOutputTokens: 256 } }, { key, selection, allowCut: true, ...opts });
  return model;
}

export const fileToBase64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(file); });
