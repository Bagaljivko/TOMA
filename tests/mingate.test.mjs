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
