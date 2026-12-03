// Fast parallel browser mode (QA2, `npm run e2e:fast` = tests/e2e/parallel.mjs): every worker is fully isolated — its own process, its own static
// server on a port the OS picks, its own Chromium, and a fresh browser context (storage, IndexedDB, service workers) per test. These checks keep
// it that way: a fixed port, a shared browser profile or a file written outside a fresh temp folder would let two workers see each other.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const DIR = 'tests/e2e/specs';
const specs = readdirSync(DIR).filter((f) => f.endsWith('.mjs')).map((f) => [f, readFileSync(`${DIR}/${f}`, 'utf8')]);

test('npm run e2e:fast runs the parallel runner; the release verify stays sequential', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.scripts['e2e:fast'], 'node tests/e2e/parallel.mjs');
  assert.equal(pkg.scripts.e2e, 'node tests/e2e/run.mjs');
  assert.equal(pkg.scripts.verify, 'node scripts/verify.mjs');
});

test('each worker: own process (run.mjs), own server on an OS-chosen port, own Chromium, a new context per test', () => {
  const par = readFileSync('tests/e2e/parallel.mjs', 'utf8'), lib = readFileSync('tests/e2e/lib.mjs', 'utf8'), serve = readFileSync('tests/e2e/serve.mjs', 'utf8');
  assert.match(par, /spawn\('node', \['tests\/e2e\/run\.mjs'/, 'workers are separate processes');
  assert.match(serve, /listen\(0,/, 'the test server takes a free port from the OS');
  assert.match(lib, /export const browser = await chromium\.launch\(\)/, 'one browser per worker process');
  assert.match(lib, /browser\.newContext\(/, 'a new context (own storage, IndexedDB, service workers) per test');
});

test('no spec uses a fixed port, a persistent browser profile, or writes a file outside a fresh temp folder', () => {
  const bad = [];
  for (const [f, src] of specs) src.split('\n').forEach((l, i) => {
    if (/launchPersistentContext|userDataDir/.test(l)) bad.push(`${f}:${i + 1} persistent profile`);
    if (/\.listen\(\s*[1-9]\d{2,}|127\.0\.0\.1:\d{2,}|localhost:\d{2,}/.test(l)) bad.push(`${f}:${i + 1} fixed port`);
    if (/writeFileSync\(\s*['"`]/.test(l)) bad.push(`${f}:${i + 1} writes to a fixed path`);
  });
  assert.deepEqual(bad, []);
});
