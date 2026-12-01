// N9k — update before sync: decide quickly, never block the sync for long, never loop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateBeforeSync, LOOP_MS } from '../src/updategate.js';

const mkReg = ({ waiting = null, installing = null, update = async () => {} } = {}) => ({ waiting, installing, update });
const run = (over = {}) => { const calls = { apply: 0, guard: [] }; const p = updateBeforeSync({ controller: true, online: () => true, getReg: async () => mkReg(), safe: () => true, apply: () => { calls.apply++; }, guard: { get: () => 0, set: (x) => calls.guard.push(x) }, now: () => 1e6, capMs: 30, ...over }); return { p, calls }; };

test('first install (no controlling worker) or offline: nothing to update, the sync starts', async () => {
  assert.equal(await run({ controller: false }).p, false); assert.equal(await run({ online: () => false }).p, false);
});
test('a newer version is already waiting: applied at once, the sync is told to wait for the reload', async () => {
  const { p, calls } = run({ getReg: async () => mkReg({ waiting: {} }) }); assert.equal(await p, true); assert.equal(calls.apply, 1); assert.deepEqual(calls.guard, [1e6]);
});
test('the update check finds a new worker, installs it, and it is applied once installed', async () => {
  const w = { state: 'installing', _l: null, addEventListener(e, f) { this._l = f; } };
  const reg = mkReg({ update: async () => { reg.installing = w; } }); const { p, calls } = run({ getReg: async () => reg, capMs: 500 });
  await new Promise((x) => setTimeout(x, 20)); w.state = 'installed'; w._l(); assert.equal(await p, true); assert.equal(calls.apply, 1);
  const w2 = { state: 'installing', _l: null, addEventListener(e, f) { this._l = f; } }; const reg2 = mkReg({ update: async () => { reg2.installing = w2; } }); const r2 = run({ getReg: async () => reg2, capMs: 500 });
  await new Promise((x) => setTimeout(x, 20)); w2.state = 'redundant'; w2._l(); assert.equal(await r2.p, false); assert.equal(r2.calls.apply, 0, 'a worker that failed to install is not applied');
});
test('no newer version: the sync starts; a failing check or a missing registration never blocks it', async () => {
  assert.equal(await run().p, false);
  assert.equal(await run({ getReg: async () => mkReg({ update: async () => { throw new Error('offline'); } }) }).p, false);
  assert.equal(await run({ getReg: async () => null }).p, false);
  assert.equal(await run({ getReg: async () => { throw new Error('x'); } }).p, false);
});
test('a slow check is cut off after the cap: the sync starts, nothing is applied late by this gate', async () => {
  const reg = mkReg({ update: () => new Promise((r) => setTimeout(r, 200)) }); const { p, calls } = run({ getReg: async () => reg, capMs: 20 });
  assert.equal(await p, false); await new Promise((x) => setTimeout(x, 250)); assert.equal(calls.apply, 0);
});
test('unsafe moments (a sheet is open, a sign-in is running) leave the update to the bar; and never two automatic switches within a minute', async () => {
  const w = { waiting: {} };
  const a = run({ getReg: async () => mkReg(w), safe: () => false }); assert.equal(await a.p, false); assert.equal(a.calls.apply, 0);
  const b = run({ getReg: async () => mkReg(w), guard: { get: () => 1e6 - (LOOP_MS - 1), set: () => {} } }); assert.equal(await b.p, false); assert.equal(b.calls.apply, 0, 'switched less than a minute ago: no loop');
  const c = run({ getReg: async () => mkReg(w), guard: { get: () => 1e6 - LOOP_MS - 1, set: () => {} } }); assert.equal(await c.p, true, 'more than a minute ago: fine');
});
