// Gemini reads photos, PDFs and pasted text into import rows — with the user's own key (Settings), straight from this
// device to Google. Lean prompt + a strict JSON schema (no prose to parse). The key stays on this device (never synced
// to other records, never sent anywhere but Google). Free tier note: Google may use free-tier content to improve its products.
import { local } from './store.js';

export const DEFAULT_MODEL = 'gemini-2.5-flash';
const API = 'https://generativelanguage.googleapis.com/v1beta';
export const geminiKey = () => local.get('gemini-key', '') || '';
export const geminiModel = () => local.get('gemini-model', '') || DEFAULT_MODEL;
export const setGemini = (key, model) => { if (key) local.set('gemini-key', key.trim()); else local.del('gemini-key'); local.set('gemini-model', (model || '').trim() || DEFAULT_MODEL); };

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
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: { type: 'OBJECT', properties: { rows: { type: 'ARRAY', items: { type: 'ARRAY', items: { type: 'STRING' } } } }, required: ['rows'] },
    },
  };
}

/** generateContent response → rows (padded / trimmed to the column count). Throws { code } on anything unusable. */
export function parseResponse(kind, json) {
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  if (!text) throw Object.assign(new Error('empty'), { code: json?.promptFeedback?.blockReason ? 'blocked' : 'empty' });
  let data;
  try { data = JSON.parse(text); } catch { throw Object.assign(new Error('json'), { code: 'empty' }); }
  const n = COLS[kind].length;
  const rows = (data.rows || []).filter(Array.isArray).map((r) => Array.from({ length: n }, (_, i) => String(r[i] ?? '').trim())).filter((r) => r.some(Boolean));
  if (!rows.length) throw Object.assign(new Error('no rows'), { code: 'empty' });
  return rows;
}

const errCode = (status) => (status === 400 || status === 401 || status === 403 ? 'key' : status === 429 ? 'quota' : status === 404 ? 'model' : 'server');

export async function extract(kind, input, { key = geminiKey(), model = geminiModel(), signal } = {}) {
  if (!key) throw Object.assign(new Error('no key'), { code: 'nokey' });
  let r;
  try { r = await fetch(`${API}/models/${encodeURIComponent(model)}:generateContent`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(buildRequest(kind, input)), signal }); }
  catch (e) { throw Object.assign(new Error('network'), { code: e.name === 'AbortError' ? 'cancelled' : 'network' }); }
  if (!r.ok) throw Object.assign(new Error(`http ${r.status}`), { code: errCode(r.status) });
  return parseResponse(kind, await r.json());
}

/** Quick check that the key works (lists models; costs nothing). → 'ok' | error code */
export async function testKey(key, model = DEFAULT_MODEL) {
  try {
    const r = await fetch(`${API}/models/${encodeURIComponent(model)}`, { headers: { 'x-goog-api-key': key } });
    return r.ok ? 'ok' : errCode(r.status);
  } catch { return 'network'; }
}

export const fileToBase64 = (file) => new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(',')[1] || ''); fr.onerror = rej; fr.readAsDataURL(file); });
