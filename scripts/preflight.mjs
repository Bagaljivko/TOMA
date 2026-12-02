// Preflight for `npm run verify`: a syntax check of every JavaScript file the suites load — in seconds, BEFORE the lock and before any suite starts (a stray `});` in a spec once
// killed a ~40-minute verify after the unit suite). `node --check` on src/**/*.js, sw.js, scripts/*, tests/*.mjs and tests/e2e/**/*.mjs, then `tests/e2e/run.mjs --list`
// (it imports every spec file, so a spec that does not load fails here too). Pure over a root folder, so it is unit-tested (tests/verify-preflight.test.mjs).
import { readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const walk = (d) => (existsSync(d) ? readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; }) : []);
/** Every JS file to check: src/**\/*.js, sw.js, scripts/*.mjs, tests/**\/*.mjs (unit tests, e2e runner, specs). */
export function filesToCheck(root) {
  const out = [...walk(join(root, 'src')).filter((f) => f.endsWith('.js')), ...walk(join(root, 'scripts')).filter((f) => /\.m?js$/.test(f)), ...walk(join(root, 'tests')).filter((f) => f.endsWith('.mjs'))];
  if (existsSync(join(root, 'sw.js'))) out.push(join(root, 'sw.js'));
  return out.sort();
}
const check = (file) => new Promise((done) => {
  const p = spawn('node', ['--check', file], { stdio: ['ignore', 'ignore', 'pipe'] }); let err = '';
  p.stderr.on('data', (d) => { err += d; }); p.on('close', (code) => done(code === 0 ? null : err.trim().split('\n').slice(0, 4).join('\n')));
});
/** → [{ file, error }] (empty = fine). Up to 8 files are checked at a time. */
export async function syntaxErrors(root) {
  const files = filesToCheck(root), bad = []; let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => { while (i < files.length) { const f = files[i++], e = await check(f); if (e) bad.push({ file: relative(root, f), error: e }); } }));
  return bad.sort((a, b) => a.file.localeCompare(b.file));
}
/** Every browser spec loads (the runner imports each one in --list mode); skipped when the folder has no runner. → '' or the failure text. */
export function specsLoad(root) {
  if (!existsSync(join(root, 'tests/e2e/run.mjs'))) return '';
  const r = spawnSync('node', ['tests/e2e/run.mjs', '--list'], { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 120000 });
  return r.status === 0 ? '' : ((r.stderr || '') + (r.stdout || '')).trim().split('\n').slice(-6).join('\n');
}
