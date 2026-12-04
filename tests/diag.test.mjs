// The Gemini log in the diagnostics report: route entries and automatic retries read as words, never as "undefined".
import { test } from 'node:test';
import assert from 'node:assert/strict';
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
const { diagLine } = await import('../src/diag.js');
test('a route entry (how a recording was read) and an automatic retry have readable lines; an HTTP entry keeps its status', () => {
  const at = Date.UTC(2026, 11, 3, 1, 1, 48);
  const route = diagLine({ at, model: 'route', route: 'text', fellBack: true, why: 'timeout', ms: 20861, bytes: 300000, mime: 'audio/webm' });
  assert.ok(!/undefined/.test(route) && /čitanje snimka: text → pao na reči \(timeout\)/.test(route) && /20861 ms/.test(route), route);
  const auto = diagLine({ at, model: 'route', auto: true, retry: 1, attempt: 2, why: 'overload' });
  assert.ok(!/undefined/.test(auto) && /automatski pokušaj 1 \(broj 2\)/.test(auto), auto);
  assert.match(diagLine({ at, model: 'gemini-3-flash-preview', status: 200, ms: 4094 }), /gemini-3-flash-preview  200  4094 ms/);
});
