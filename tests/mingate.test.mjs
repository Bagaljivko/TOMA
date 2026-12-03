// SG — the minimum-version gate: a build below the oldest one the data may be written by READS but never WRITES (two simulated devices on different builds), and says "update".
import { test } from 'node:test';
import assert from 'node:assert/strict';
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const { cmpVersion, writeBlocked, resetMinWriter } = await import('../src/minversion.js');

test('versions compare numerically (0.9 < 0.10), missing parts count as 0', () => {
  assert.equal(cmpVersion('0.69.2', '0.70.0'), -1); assert.equal(cmpVersion('0.70.0', '0.69.2'), 1); assert.equal(cmpVersion('0.69.2', '0.69.2'), 0);
  assert.equal(cmpVersion('0.9.0', '0.10.0'), -1); assert.equal(cmpVersion('1', '0.99.9'), 1); assert.equal(cmpVersion('0.69', '0.69.0'), 0);
});
test('writeBlocked: below the published minimum → blocked; at or above → free; the file unreachable → the last known minimum, and with no knowledge at all NOT blocked', async () => {
  resetMinWriter(); mem.clear();
  const f = (min) => async () => ({ min });
  assert.equal(await writeBlocked({ version: '0.69.2', fetchJson: f('0.70.0'), key: 'k1' }), true, 'below');
  resetMinWriter(); assert.equal(await writeBlocked({ version: '0.70.0', fetchJson: f('0.70.0'), key: 'k2' }), false, 'equal');
  resetMinWriter(); assert.equal(await writeBlocked({ version: '0.71.0', fetchJson: f('0.70.0'), key: 'k3' }), false, 'above');
  resetMinWriter(); assert.equal(await writeBlocked({ version: '0.69.2', fetchJson: async () => { throw new Error('offline'); }, key: 'k1' }), true, 'offline: the last known minimum (0.70.0, saved under k1) still applies');
  resetMinWriter(); assert.equal(await writeBlocked({ version: '0.1.0', fetchJson: async () => { throw new Error('offline'); }, key: 'never-seen' }), false, 'no knowledge at all: never strands an offline phone');
  resetMinWriter(); assert.equal(await writeBlocked({ version: '0.1.0', fetchJson: async () => ({ nonsense: 1 }), key: 'k4' }), false, 'a broken file blocks nobody');
});
test('a malformed minimum (a word, a bad number) is ignored — it can never freeze every device', async () => {
  for (const bad of ['latest', '9', '9.0', '', null, 5, '9.0.0-beta']) { resetMinWriter(); assert.equal(await writeBlocked({ version: '0.69.2', fetchJson: async () => ({ min: bad }), key: 'kbad-' + String(bad) }), false, String(bad)); }
});
test('a file that was reached but names no minimum lifts the gate even for a device that remembered an older minimum', async () => {
  resetMinWriter(); mem.clear();
  assert.equal(await writeBlocked({ version: '0.69.2', fetchJson: async () => ({ min: '0.70.0' }), key: 'klift' }), true);
  resetMinWriter(); assert.equal(await writeBlocked({ version: '0.69.2', fetchJson: async () => ({ min: '' }), key: 'klift' }), false, 'the file now says nothing: free');
  resetMinWriter(); assert.equal(await writeBlocked({ version: '0.69.2', fetchJson: async () => { throw new Error('offline'); }, key: 'klift' }), false, 'and offline afterwards nothing stale is remembered');
});
test('release guard: the published minimum in data/min-write.json is never above this build (a typo would block every device, the newest included)', async () => {
  const { readFileSync } = await import('node:fs');
  const min = JSON.parse(readFileSync(new URL('../data/min-write.json', import.meta.url), 'utf8')).min, ver = /APP_VERSION = '([^']+)'/.exec(readFileSync(new URL('../src/version.js', import.meta.url), 'utf8'))[1];
  assert.match(min, /^\d+\.\d+\.\d+$/); assert.ok(cmpVersion(min, ver) <= 0, `min-write ${min} must not be above the app version ${ver}`);
});
