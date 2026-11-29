// Every source file must at least parse: the unit tests import only the pure modules, and the screens (src/views/*) need a browser —
// a stray comment that swallowed half a line once passed all unit tests and broke the app on load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const files = ['src', 'src/views'].flatMap((d) => readdirSync(root + d).filter((f) => f.endsWith('.js')).map((f) => `${root}${d}/${f}`));
test(`all ${files.length} source files parse`, () => {
  const bad = files.filter((f) => spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' }).status !== 0).map((f) => f.slice(root.length));
  assert.deepEqual(bad, []);
});
