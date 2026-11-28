// Browser tests are split per area (TESTING.md gap T2): the runner holds no tests, every spec uses the shared harness,
// and test names are unique across areas (so --only=<name> always picks exactly what you mean).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('./e2e/specs/', import.meta.url);
const specs = readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort();
const names = (src) => [...src.matchAll(/^await t\(['`]((?:[^'`\\]|\\.)+)['`]/gm)].map((m) => m[1]);

test('the runner only runs specs; tests live in tests/e2e/specs, one file per area', () => {
  const run = readFileSync(new URL('./e2e/run.mjs', import.meta.url), 'utf8');
  assert.ok(!/^await t\(/m.test(run), 'no tests inside run.mjs');
  assert.match(run, /--list/); assert.match(run, /--spec=/);
  assert.ok(specs.length >= 5, 'several area files: ' + specs.join(', '));
  for (const f of specs) assert.match(readFileSync(new URL(f, dir), 'utf8'), /from '\.\.\/lib\.mjs'/, `${f} uses the shared harness`);
});

test('every area has tests and no two tests share a name', () => {
  const all = specs.flatMap((f) => { const n = names(readFileSync(new URL(f, dir), 'utf8')); assert.ok(n.length > 0, `${f} has tests`); return n; });
  assert.ok(all.length >= 60, `all browser tests found: ${all.length}`);
  const dup = all.filter((n, i) => all.indexOf(n) !== i);
  assert.deepEqual(dup, [], 'duplicate test names');
});
