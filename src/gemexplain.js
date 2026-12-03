// What went wrong with Gemini, in plain words: one of seven kinds, each with a title, a body and a severity, so every screen can say the same thing the same way.
// kinds: key (bad or missing key) · daily (quota for the day, with the reset time at Pacific midnight in local time) · minute (quota per minute, with the wait) · overload (Google busy / too slow)
//        · network (offline, or the connection dropped) · region · other
import { t, getLang } from './i18n.js';

const KIND = { nokey: 'key', key: 'key', daily: 'daily', minute: 'minute', overload: 'overload', timeout: 'overload', network: 'network', region: 'region' };
const SEVERITY = { key: 'error', daily: 'warn', minute: 'warn', overload: 'warn', network: 'warn', region: 'error', other: 'error' };
/** → { kind, title, body, severity } for a GeminiError (or anything that was thrown). `now` is for tests. */
export function explainGemini(err, now = Date.now()) {
  const kind = KIND[err?.code] || 'other';
  const time = err?.resetAt ? new Date(err.resetAt).toLocaleTimeString(getLang() === 'en' ? 'en-GB' : 'sr-Latn', { hour: '2-digit', minute: '2-digit' }) : '';
  const wait = Math.max(1, Math.round((err?.retryMs || 60000) / 1000)), offline = kind === 'network' && err?.offline;
  const variant = offline ? 'network.off' : kind;
  return { kind, severity: SEVERITY[kind], quotaId: err?.quotaId || '', title: t(`gx.${variant}.t`), body: t(`gx.${variant}.b`, { time, n: wait, model: err?.model || '' }) };
}
