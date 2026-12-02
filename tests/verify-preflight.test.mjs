// The preflight of `npm run verify`: a syntax error in any source, unit-test or browser-spec file stops verify BEFORE any suite runs, in seconds.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { syntaxErrors, filesToCheck } from '../scripts/preflight.mjs';

const VERIFY = join(dirname(fileURLToPath(import.meta.url)), '..', 'scripts', 'verify.mjs');
const fake = () => {
  const d = mkdtempSync(join(tmpdir(), 'toma-pre-')); for (const s of ['src', 'tests/e2e/specs', 'scripts']) mkdirSync(join(d, s), { recursive: true });
  writeFileSync(join(d, 'package.json'), JSON.stringify({ name: 'toma', version: '0.59.0', type: 'module' }));
  writeFileSync(join(d, 'src/version.js'), "export const APP_VERSION = '0.59.0';\n");
  writeFileSync(join(d, 'sw.js'), 'const CACHE = "toma-v161";\n');
  writeFileSync(join(d, 'src/whatsnew.js'), "export const WHATS_NEW = [\n  { v: '0.59', items: ['x'] },\n];\n");
  writeFileSync(join(d, 'src/a.js'), 'export const a = 1;\n'); writeFileSync(join(d, 'tests/a.test.mjs'), 'export const b = 2;\n'); writeFileSync(join(d, 'tests/e2e/specs/01-x.mjs'), 'export const c = 3;\n');
  return d;
};
const run = (root) => spawnSync('node', [VERIFY], { env: { ...process.env, TOMA_VERIFY_ROOT: root, TOMA_VERIFY_CHECK_ONLY: '1' }, encoding: 'utf8' });

test('clean files pass the preflight and the run goes on', () => {
  const d = fake(); const r = run(d); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /versions agree/);
  assert.ok(filesToCheck(d).length >= 6);
});

test('a stray "});" in a browser spec stops verify before any suite — named, in seconds', async () => {
  const d = fake(); writeFileSync(join(d, 'tests/e2e/specs/02-bad.mjs'), "await 1;\n});\n");
  assert.deepEqual((await syntaxErrors(d)).map((x) => x.file), ['tests/e2e/specs/02-bad.mjs']);
  const t0 = Date.now(), r = run(d);
  assert.equal(r.status, 1); assert.match(r.stderr, /VERIFY REFUSED: 1 file\(s\) do not parse/); assert.match(r.stderr, /02-bad\.mjs/); assert.ok(Date.now() - t0 < 15000, 'fast');
  assert.ok(!/versions agree/.test(r.stdout), 'nothing ran');
});

test('a syntax error in a source file, a unit test or a script is caught the same way', async () => {
  for (const f of ['src/b.js', 'tests/b.test.mjs', 'scripts/b.mjs']) {
    const d = fake(); writeFileSync(join(d, f), 'const = ;\n'); const bad = await syntaxErrors(d);
    assert.deepEqual(bad.map((x) => x.file), [f]); assert.equal(run(d).status, 1, f);
  }
});

test('the real repository passes its own preflight', async () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  assert.deepEqual(await syntaxErrors(root), []);
});
