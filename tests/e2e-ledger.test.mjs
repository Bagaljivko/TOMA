// The trial of the parallel browser suite: comparing results by test name, the streak, the gate, and sharing the spec files out over workers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compare, addRun, streak, stressOk, gateQualified, shard, emptyLedger, STREAK_NEEDED, STRESS_RUNS } from './e2e/ledger.mjs';

const r = (name, status = 'ok') => ({ name, status });
const clean = { at: 1, differs: [], seqFailed: 0, parFailed: 0 };

test('identical results compare as the same; a different status, a missing test and an extra test are each a difference', () => {
  assert.equal(compare([r('a'), r('b', 'FAIL')], [r('b', 'FAIL'), r('a')]).same, true);
  const c = compare([r('a'), r('b'), r('c')], [r('a'), r('b', 'FAIL'), r('d')]);
  assert.equal(c.same, false);
  assert.deepEqual(c.differs.map((d) => `${d.name}:${d.seq}/${d.par}`).sort(), ['b:ok/FAIL', 'c:ok/missing', 'd:missing/ok']);
});

test('the same test name twice is compared as a list, not collapsed', () => {
  assert.equal(compare([r('a'), r('a')], [r('a')]).same, false);
  assert.equal(compare([r('a'), r('a')], [r('a'), r('a')]).same, true);
});

test('the streak counts identical runs back from the newest and any difference or failure restarts it', () => {
  let l = emptyLedger();
  for (let i = 0; i < 4; i++) l = addRun(l, clean);
  assert.equal(streak(l), 4);
  l = addRun(l, { ...clean, differs: [{ name: 'x', seq: 'ok', par: 'FAIL' }] }); assert.equal(streak(l), 0);
  l = addRun(l, clean); assert.equal(streak(l), 1);
  l = addRun(l, { ...clean, parFailed: 1 }); assert.equal(streak(l), 0);
  l = addRun(l, { ...clean, seqFailed: 2 }); assert.equal(streak(l), 0);
});

test('the ledger keeps the last 200 runs only', () => {
  let l = emptyLedger(); for (let i = 0; i < 230; i++) l = addRun(l, { ...clean, at: i });
  assert.equal(l.runs.length, 200); assert.equal(l.runs[0].at, 30);
});

test('parallel may be the gate only after 10 identical runs in a row AND a clean stress run of 10 with zero flakes', () => {
  let l = emptyLedger();
  for (let i = 0; i < STREAK_NEEDED - 1; i++) l = addRun(l, clean);
  assert.equal(gateQualified(l).ok, false); assert.match(gateQualified(l).why, /9 identical/);
  l = addRun(l, clean);
  assert.equal(gateQualified(l).ok, false); assert.match(gateQualified(l).why, /stress/);
  assert.equal(stressOk({ ...l, stress: { runs: STRESS_RUNS, flakes: 1 } }), false, 'one flake is not clean');
  assert.equal(stressOk({ ...l, stress: { runs: STRESS_RUNS - 1, flakes: 0 } }), false, 'too few runs');
  assert.equal(gateQualified({ ...l, stress: { runs: STRESS_RUNS, flakes: 0 } }).ok, true);
  assert.equal(gateQualified(addRun({ ...l, stress: { runs: STRESS_RUNS, flakes: 0 } }, { ...clean, differs: [{ name: 'x' }] })).ok, false, 'a difference after the stress run closes the gate again');
});

test('sharing the spec files: every spec lands on exactly one worker, the load is balanced, an unknown spec weighs the average, no empty worker', () => {
  const specs = ['a', 'b', 'c', 'd', 'e', 'f'], w = { a: 100, b: 90, c: 80, d: 10, e: 10, f: 10 };
  const bins = shard(specs, w, 3);
  assert.deepEqual(bins.flat().sort(), specs);
  const load = bins.map((b) => b.reduce((s, x) => s + w[x], 0));
  assert.ok(Math.max(...load) - Math.min(...load) <= 90, 'balanced: ' + load);
  assert.equal(shard(['a'], {}, 4).length, 1, 'more workers than specs: no empty worker');
  assert.deepEqual(shard([], {}, 3), [], 'nothing to run');
  const unknown = shard(['a', 'b', 'x'], { a: 10, b: 10 }, 2); assert.deepEqual(unknown.flat().sort(), ['a', 'b', 'x']);
});

import { workersOf, hasSerialTag } from './e2e/ledger.mjs';
test('QA: a bad worker count falls back to the default instead of crashing; the serial tag is found in every form lib.mjs honours', () => {
  for (const [v, want] of [['abc', 3], [undefined, 3], ['', 3], ['0', 3], ['-2', 3], ['2', 2], [4, 4], ['2.9', 2]]) assert.equal(workersOf(v, 3), want, String(v));
  assert.doesNotThrow(() => shard(['a', 'b'], {}, workersOf('x')));
  for (const src of ["await t('x', { ...PHONE, serial: true }, f)", "t('x', { serial : true })", "t('x', { 'serial': true })", 'x = { "serial":true }']) assert.equal(hasSerialTag(src), true, src);
  for (const src of ["t('x', { serial: false })", "t('x', { ...PHONE })", "// nothing serial here"]) assert.equal(hasSerialTag(src), false, src);
});
