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
import { readSSE, asResponse } from './sse.js';

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const AUTO = 'auto';
export const FALLBACK_MODELS = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-flash-lite-latest', 'gemini-3.5-flash-lite']; // the 2.5 ones are retired for new keys: last resort only
/** Voice calls: a long monologue with a JSON answer from a 3.x model can take 40 s+ — one attempt gets 45 s, but the whole read never runs past 90 s (a stuck Google is told so, not waited on). */
export const VOICE_TIMING = { attempt: 75000, total: 120000, first: 25000, idle: 30000, hedge: 0 }; /* a recording: one model at a time (no parallel hedge); no first text within 25 s = stuck → the next model; 30 s without a new chunk = stalled; 75 s per model, 120 s for the job */
const MODELS_TTL = 12 * 3600e3, ATTEMPT_MS = 75000, TOTAL_MS = 120000, FIRST_MS = 25000, IDLE_MS = 30000, HEDGE_MS = 10000, BACKOFF_PIN = [2000, 5000], MAX_MODELS = 8;
// One deadline for the whole read (all models and retries): the import never waits longer than this.
// Tests on 127.0.0.1 may shorten the timings (local 'gemini-ms' = { attempt, total }).
const timings = () => { const o = typeof location !== 'undefined' && location.hostname === '127.0.0.1' ? local.get('gemini-ms', null) : null; return Object.fromEntries(Object.entries({ attempt: o?.attempt, total: o?.total, first: o?.first, idle: o?.idle, hedge: o?.hedge }).filter(([, v]) => v !== undefined && v !== null)); }; // tests on 127.0.0.1 may shorten every timer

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
// A model that answered 429 / 503 rests for as long as Google said (or 60 s / 30 s): the next memo does not ask it again, the others are asked meanwhile. Memory only.
const cool = new Map(), coolWhy = new Map();
export const coolDown = (model, ms, why) => { if (model) { cool.set(model, Math.max(cool.get(model) || 0, Date.now() + ms)); if (why) coolWhy.set(model, why); } };
export const coolLeft = (model) => Math.max(0, (cool.get(model) || 0) - Date.now());
export const resetCooling = () => { cool.clear(); coolWhy.clear(); };
export const clearOverloaded = resetCooling;
function markExhausted(model, until) { local.set('gemini-exhausted', { ...exhausted(), [model]: until || quotaResetAt() }); }

async function candidates(key, selection, fetchFn, prefer = '') {
  const out = Object.fromEntries([...Object.entries(exhausted()), ...deadModels(key).map((m) => [m, Infinity])]); // a retired model is skipped like an exhausted one — for good
  if (selection && selection !== AUTO && !out[selection]) return [selection]; // a pinned model that ran out falls back to automatic until the reset
  /* "The model that worked last goes first" must never put a LITE model ahead of a working full flash for a caller that did not ask for lite (a call summary, a plan import): a device that once got through on
     flash-lite (a 429 / 503 on flash) would otherwise stay on lite for good and read memos worse. The lite model stays a fallback; a lite 'last worked' from older versions is forgotten once. */
  if (/-lite/.test(lastModel()) && !local.get('gemini-last-lite-forgotten', false)) { local.set('gemini-last', ''); local.set('gemini-last-lite-forgotten', true); }
  const liteLast = (m) => /-lite/.test(m || '') && prefer !== 'lite';
  const known = liteLast(lastModel()) ? '' : lastModel();
  if (known && !/preview|exp/.test(known) && !out[known] && !local.get('gemini-models', null)?.list?.length) return [known, ...FALLBACK_MODELS.filter((n) => n !== known && !out[n])].slice(0, MAX_MODELS); // a model has worked before: go straight to it, no list request on the way
  let list = null;
  try { list = await listModels(key, { fetchFn }); } catch (e) { if (e.code === 'key') throw e; }
  const names = list?.length ? list : FALLBACK_MODELS, last = liteLast(lastModel()) ? '' : lastModel(), order = [];
  if (last && !/preview|exp/.test(last) && (!list || list.includes(last))) order.push(last); // the model that worked last goes first — unless it is a '-preview' (a stable one is tried before it)
  for (const n of names) if (!order.includes(n)) order.push(n);
  const all = order.filter((n) => !out[n]), usable = all.some((n) => !/-pro\b|-pro-/.test(n)) ? all.filter((n) => !/-pro\b|-pro-/.test(n)) : all; // a Pro model is never tried while a Flash one is usable (free keys have almost no Pro quota)
  if (!usable.length) throw new GeminiError('daily', { resetAt: Math.min(...Object.values(out).filter(Number.isFinite), Date.now() + 864e5) });
  const calm = usable.filter((n) => !coolLeft(n));
  let ordered = calm.length ? calm : usable;
  if (prefer === 'lite') { const lite = ordered.find((n) => /-lite/.test(n) && !/preview|exp/.test(n)); if (lite) ordered = [lite, ...ordered.filter((n) => n !== lite)]; } // free-tier friendly: the small model first for short memos (its own quota, far fewer tokens), the full one next
  const pick = ordered.slice(0, MAX_MODELS);
  logAttempt({ model: 'pick', status: 'order', msg: pick.join(' > ') + (lastModel() ? ` (last worked: ${lastModel()}${/preview|exp/.test(lastModel()) ? ', a preview: not first' : liteLast(lastModel()) ? ', a lite model: not first' : ''})` : '') }); // why this model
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
/** The quota the 429 names (…PerDay… / …PerMinute…), for the diagnostics and the PerDay / PerMinute decision. */
const quotaIdOf = (data) => (/"quotaId":"([^"]+)"/.exec(JSON.stringify(data?.error?.details || '')) || [])[1] || '';
export function classify(status, data, model) {
  const msg = String(data?.error?.message || data?.error?.status || ''), det = JSON.stringify(data?.error?.details || '');
  if (status === 400 && /API_KEY_INVALID|API key not valid|API key expired/i.test(msg + det)) return new GeminiError('key');
  if (status === 400 && /location is not supported|User location/i.test(msg)) return new GeminiError('region');
  if (status === 401 || status === 403) return new GeminiError(/PERMISSION_DENIED.*model|not have access to model/i.test(msg) ? 'model' : 'key', { model });
  if (status === 400 && /thinking/i.test(msg)) return new GeminiError('thinking', { model }); // a deprecated thinking field is not a gone model
  if (status === 404 || /is not found|not supported for generateContent|no longer available|deprecated/i.test(msg)) return new GeminiError('model', { model });
  if (status === 429 || status === 503 || /RESOURCE_EXHAUSTED|overloaded|UNAVAILABLE/i.test(msg)) {
    const rd = /"retryDelay":"(\d+(?:\.\d+)?)s"/.exec(det), qid = quotaIdOf(data), quotaModel = (/model: ([\w.-]+)/.exec(msg) || [])[1] || '';
    const daily = status === 429 && /PerDay|per day|daily/i.test(msg + det + qid);
    const retryMs = rd ? Math.min(90000, Math.ceil(Number(rd[1]) * 1000) + 1000) : status === 429 ? 60000 : 30000; // Google's own delay (+1 s, at most 90 s), else 60 s for a quota and 30 s for overload
    return new GeminiError(status === 429 ? (daily ? 'daily' : 'minute') : 'overload', { model, retryMs, quotaModel, quotaId: qid, resetAt: daily ? quotaResetAt() : 0 });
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

/** Where is it: the one engine. generateContent (streamed) with automatic model choice, thinking/schema fallbacks, per-model cool-downs, stuck detection and hedging. → { data, model }
 *  opts: { key, selection, signal, fetchFn, timing, allowCut, prefer, onStatus(step, arg) } — steps: 'send' | 'reading' | 'switch' | 'wait'. */
export async function generate(body, opts = {}) {
  const stats = { n: 0 }; /* how many generateContent requests this one job really sent (retries, a second model, a hedge): shown in Detalji, so a memo that costs more than one request is visible */
  try { const r = await generateJob(body, opts, stats); return { ...r, requests: stats.n }; }
  catch (e) { if (e && typeof e === 'object') e.requests = stats.n; throw e; }
}
async function generateJob(body, { key = geminiKey(), selection = geminiModel(), signal, fetchFn = fetch, timing, allowCut = false, keepCut = false, prefer = '', onStatus } = {}, stats) {
  if (!key) throw new GeminiError('nokey');
  const T = { attempt: ATTEMPT_MS, total: TOTAL_MS, first: FIRST_MS, idle: IDLE_MS, hedge: HEDGE_MS, backoff: BACKOFF_PIN, ...timing, ...timings() }, end = Date.now() + T.total;
  const say = (step, arg) => { try { onStatus?.(step, arg); } catch { /* a status line never breaks a read */ } };
  let netFails = 0, skipSend = false; // after 'switch' the next model's 'send' stays quiet, so "another model" stays on screen until it is 'reading'
  const isAuto = !selection || selection === AUTO;
  try { return await run(await candidates(key, selection, fetchFn, prefer), isAuto); }
  catch (e) {
    // a pinned model that is GONE (404 / "no longer available"): back to automatic, and the setting stops pinning it
    if (e?.code !== 'model' || isAuto || e.model !== selection) throw e; // only when the PINNED model itself is gone
    const r = await run((await candidates(key, AUTO, fetchFn, prefer)).filter((n) => n !== selection), true);
    local.set('gemini-model', AUTO); local.set('gemini-notice', { from: selection, at: Date.now() });
    return r;
  }

  /** Models in order; a busy model (cooling) is skipped in automatic mode; when every model is cooling, wait for the soonest one if it still fits the deadline. */
  async function run(models, auto) {
    let lastErr = null, prev = '';
    for (let round = 0; round < 6; round++) {
      const ready = auto ? models.filter((m) => !coolLeft(m)) : models, tried = new Set();
      for (const model of ready) {
        if (tried.has(model)) continue;
        if (signal?.aborted) throw new GeminiError('cancelled');
        if (Date.now() >= end) throw new GeminiError('timeout');
        if (prev && prev !== model) { say('switch', model); skipSend = true; }
        prev = model; tried.add(model);
        try {
          const quotaPressure = [...coolWhy.entries()].some(([m, e]) => coolLeft(m) > 0 && e?.code === 'minute'); // a 429 in the last minute: a second request would only spend a second quota bucket — no hedging then
          const alt = auto && T.hedge && !quotaPressure ? ready.find((m) => m !== model && !tried.has(m) && !coolLeft(m) && !exhausted()[m]) : null;
          return alt ? await hedged(model, alt, tried) : await askModel(model, { sig: signal, auto });
        } catch (e) {
          if (e?.fatal || ['cancelled', 'key', 'region', 'nokey', 'cut'].includes(e?.code)) throw e;
          if (!auto) throw e; // a pinned model that fails says so (and a gone one goes back to automatic, above)
          lastErr = e; // busy, quota, retired, stuck, a 400 of its own: the next model, at once
        }
      }
      if (!auto) break;
      const waits = models.map(coolLeft).filter((x) => x > 0), soonest = Math.min(...waits);
      if (!isFinite(soonest) || Date.now() + soonest > end - Math.min(8000, T.total / 10)) break; // a wait must leave room to actually ask afterwards
      say('wait', Math.ceil(soonest / 1000)); await sleep(soonest, signal);
    }
    if (!lastErr) { const m = models.filter(coolLeft).sort((x, y) => coolLeft(x) - coolLeft(y))[0]; lastErr = coolWhy.get(m) || null; } // everything is resting: say why (overload / quota) instead of a bare 'server'
    throw lastErr || new GeminiError('server');
  }

  /** Two models when the first stays silent for T.hedge: the first whole answer wins and the other is cancelled. If the first fails sooner, the second simply starts. */
  function hedged(a, b, tried) {
    return new Promise((resolve, reject) => {
      const runs = []; let done = false, fails = 0, firstErr = null, heard = false, ht = 0;
      const stopAll = (except) => { for (const r of runs) if (r.model !== except) r.ctl.abort(); };
      const onAbort = () => { if (!done) { done = true; clearTimeout(ht); stopAll(); reject(new GeminiError('cancelled')); } };
      signal?.addEventListener('abort', onAbort, { once: true });
      const finish = () => { clearTimeout(ht); signal?.removeEventListener('abort', onAbort); };
      const start = (model) => {
        const ctl = new AbortController(); runs.push({ model, ctl }); tried.add(model);
        const link = () => ctl.abort(); signal?.addEventListener('abort', link, { once: true });
        askModel(model, { sig: ctl.signal, auto: true, onFirst: () => { heard = true; } }).then((r) => {
          if (done) return; done = true; finish(); stopAll(model); resolve(r);
        }, (e) => {
          if (done) return;
          if (e?.code === 'cancelled' && !signal?.aborted) return; // cancelled by the winner
          if (e?.fatal || ['cancelled', 'key', 'region', 'nokey', 'cut'].includes(e?.code)) { done = true; finish(); stopAll(); reject(e); return; }
          fails++; firstErr = firstErr || e;
          if (runs.length === 1) { clearTimeout(ht); startB(); } else if (fails >= runs.length) { done = true; finish(); reject(firstErr); }
        });
      };
      const startB = () => { if (done || runs.length > 1 || coolLeft(b) || exhausted()[b]) { if (!done && runs.length === 1 && fails >= 1) { done = true; finish(); reject(firstErr); } return; } say('switch', b); skipSend = true; start(b); };
      ht = setTimeout(() => { if (!heard) startB(); }, T.hedge);
      start(a);
    });
  }

  /** One model, start to finish: the thinking variants, the schema fallback, a cut answer asked again with more room, busy → cool down. Resolves with { data, model } or throws this model's last error. */
  async function askModel(model, { sig, auto, onFirst }) {
    let variants = thinkingVariants(model), schema = true, retried = false, grown = 0, backoffs = 0;
    for (let vi = thinkStart(model, variants.length); vi < variants.length;) {
      if (sig?.aborted) throw new GeminiError('cancelled');
      if (Date.now() >= end) throw new GeminiError('timeout', { model });
      const gc = { ...body.generationConfig }; if (grown && gc.maxOutputTokens) gc.maxOutputTokens = Math.min(gc.maxOutputTokens * 2 ** grown, 32768); // a cut answer gets more room (thinking tokens count toward the limit)
      if (variants[vi]) gc.thinkingConfig = variants[vi]; else delete gc.thinkingConfig;
      if (!schema) delete gc.responseSchema;
      const payload = JSON.stringify({ ...body, generationConfig: gc }), t0 = Date.now();
      if (!skipSend) say('send', model); skipSend = false;
      const readT = setTimeout(() => say('reading', model), Math.min(8000, Math.max(700, payload.length / 250)));
      let r;
      try { r = await once(model, payload, sig, onFirst, auto, t0); } finally { clearTimeout(readT); }
      const { status, ok, data } = r;
      logAttempt({ model, status, ms: Date.now() - t0, ...(r.chunks ? { chunks: r.chunks } : {}), msg: ok ? '' : `${String(data?.error?.message || '').slice(0, 140)}${quotaIdOf(data) ? ' [' + quotaIdOf(data) + ']' : ''}` });
      if (ok && data?.candidates?.[0]?.finishReason === 'MAX_TOKENS') {
        if (allowCut || keepCut) { countUse(); local.set('gemini-last', model); return { data, model, cut: true }; } // a key check only needs ANY answer (allowCut); a caller that can use a partial answer (keepCut: a call summary, repaired by the parser) is never asked again
        if (grown < 2 && body.generationConfig?.maxOutputTokens && body.generationConfig.maxOutputTokens * 2 ** (grown + 1) <= 32768) { grown++; logAttempt({ model, status: 'regrow', msg: `MAX_TOKENS: asked again with more room (${grown}x)` }); continue; } // thinking can eat the whole allowance: ask again with double the room (twice at most)
        countUse(); throw new GeminiError('cut', { model });
      } // the answer stopped halfway
      if (ok) { countUse(); local.set('gemini-last', model); if (vi) local.set('gemini-think', { ...thinkMemo(), [model]: vi }); return { data, model }; } // a thinking level the model refused is not tried again
      const e = classify(status, data, model);
      if (e.code === 'key' || e.code === 'region') throw e;
      if (e.code === 'thinking') { vi++; const fk = famKey(model); if (fk) local.set('gemini-think', { ...thinkMemo(), [fk]: Math.max(thinkMemo()[fk] || 0, vi) }); continue; }
      if (e.code === 'schema' && schema) { schema = false; continue; }
      if (e.code === 'overload' || e.code === 'minute') {
        coolDown(model, e.retryMs, e); if (e.quotaModel) coolDown(e.quotaModel, e.retryMs, e); // this model rests for as long as Google said; the others are asked meanwhile
        if (e.code === 'minute') { try { local.set('gemini-quota', Date.now()); } catch { /* memory only */ } }
        const wait = e.code === 'overload' ? T.backoff[Math.min(backoffs++, T.backoff.length - 1)] : e.retryMs <= 5000 ? e.retryMs : 0;
        if (!auto && wait && !retried && Date.now() + wait < end) { retried = true; await sleep(wait, sig); continue; } // a pinned model gets one more try after a short wait
        throw e;
      }
      if (e.code === 'model' && /no longer available|not found|deprecated/i.test(String(data?.error?.message || '') + ' ' + status)) markDead(key, model); // Google retired it for this key: never asked again
      if (e.code === 'daily') markExhausted(model, e.resetAt);
      throw e; // model gone, daily limit, other 400 → this model is over
    }
    throw new GeminiError('server', { model });
  }

  /** One request, streamed when Google answers with an event stream. → { ok, status, data, chunks? }; throws 'timeout' (stuck / over the cap), 'cancelled', 'network'. */
  async function once(model, payload, sig, onFirst, auto, t0) {
    const ctl = new AbortController(); let why = '', firstT = 0, capT = 0;
    const abort = (w) => { why = why || w; ctl.abort(); };
    const fromOuter = () => abort('cancelled'); if (sig) { if (sig.aborted) abort('cancelled'); else sig.addEventListener('abort', fromOuter, { once: true }); }
    capT = setTimeout(() => abort('cap'), Math.max(1, Math.min(T.attempt, end - Date.now())));
    firstT = setTimeout(() => abort('stuck'), Math.max(1, auto ? Math.min(T.first, T.attempt) : T.attempt)); // no text at all for this long = stuck (automatic mode: another model gets its turn)
    const woke = () => { if (!document.hidden && Date.now() - t0 >= T.attempt) abort('cap'); }; // a phone that slept: timers froze, so the deadline is checked again the moment the page is back
    try { document.addEventListener('visibilitychange', woke); } catch { /* no document */ }
    const cleanup = () => { clearTimeout(capT); clearTimeout(firstT); sig?.removeEventListener('abort', fromOuter); try { document.removeEventListener('visibilitychange', woke); } catch { /* none */ } };
    const gone = () => { if (why === 'cancelled' || sig?.aborted) return new GeminiError('cancelled'); const e = new GeminiError('timeout', { model, ...(why === 'stuck' ? { stuck: true } : {}) }); return e; };
    let res;
    stats.n++;
    try { res = await fetchFn(`${API}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: payload, signal: ctl.signal }); }
    catch (err) {
      cleanup(); if (why) { logAttempt({ model, status: why === 'cancelled' ? 'cancelled' : 'timeout', ms: Date.now() - t0, ...(why === 'stuck' ? { msg: 'no text' } : {}) }); throw gone(); }
      netFails++;
      const ne = new GeminiError('network', { model, offline: typeof navigator !== 'undefined' && navigator.onLine === false, detail: `${err?.name || 'Error'}: ${String(err?.message || '').slice(0, 60)}` /* a dropped request (a locked phone, a tab put to sleep) is NOT 'no internet' */ });
      logAttempt({ model, status: 'network', ms: Date.now() - t0, msg: ne.detail, online: typeof navigator !== 'undefined' ? navigator.onLine : null });
      if (ne.offline || netFails >= 2) ne.fatal = true; // offline, or the network failed twice in a row: stop, do not burn the whole chain
      throw ne;
    }
    netFails = 0;
    try {
      const ct = String(res.headers?.get?.('content-type') || ''), sse = res.ok && res.body?.getReader && /event-stream/i.test(ct);
      if (!sse) clearTimeout(firstT); // a plain JSON answer (an error body, a non-streaming reply) has arrived: only the attempt cap still applies
      if (sse) {
        const s = await readSSE(res.body, { idleMs: T.idle, signal: ctl.signal, onFirst: () => { clearTimeout(firstT); onFirst?.(); } });
        if (s.ended === 'error') { const st = Number(s.error?.code) || 500; return { ok: false, status: st, data: { error: s.error } }; }
        if (s.ended === 'aborted') throw gone();
        if (s.ended === 'done' && !s.finishReason && s.blocked) return { ok: true, status: res.status, data: asResponse(s), chunks: s.chunks }; // the prompt was refused: the caller reads the block reason, no other model is bothered
        if (s.ended === 'idle' || s.ended === 'loop' || !s.finishReason) { logAttempt({ model, status: 'stuck', ms: Date.now() - t0, chunks: s.chunks, msg: s.ended === 'done' ? 'ended without a finish' : s.ended }); throw new GeminiError('timeout', { model, stuck: true }); } // every TOMA answer is a JSON that must arrive whole: a stream that stopped halfway counts as stuck
        return { ok: true, status: res.status, data: asResponse(s), chunks: s.chunks };
      }
      const data = await res.json().catch(() => null); // the same timers still run: a body that stalls after the headers is cut at the cap
      if (ctl.signal.aborted && !data) { logAttempt({ model, status: why === 'cancelled' ? 'cancelled' : 'timeout', ms: Date.now() - t0, msg: 'body' }); throw gone(); }
      return { ok: res.ok, status: res.status, data };
    } finally { cleanup(); }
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
