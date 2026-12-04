// Proof for the fast parallel mode (QA2): the whole browser suite N times in parallel and M times sequentially on the SAME tree, one run after another
// (never overlapping), then every test compared by name across all runs. The fast mode may be used for day-to-day / pre-approval checks only when
// every run gives the same pass/fail for every test and no test changes its result between runs (zero flakes). Releases always use `npm run verify`.
//   node tests/e2e/proof.mjs [--par=5] [--seq=3] [--built] [--out=<file.json>]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const PAR = Number(arg('par', 5)), SEQ = Number(arg('seq', 3)), built = process.argv.includes('--built');
const tmp = mkdtempSync(join(tmpdir(), 'toma-proof-'));
const tree = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: ROOT, encoding: 'utf8' }).stdout.trim();
const runs = [];
const one = (kind, i) => {
  const out = join(tmp, `${kind}${i}.json`), t0 = Date.now();
  const cmd = kind === 'par' ? ['tests/e2e/parallel.mjs', `--json=${out}`] : ['tests/e2e/run.mjs', `--json=${out}`];
  spawnSync('node', [...cmd, ...(built ? ['--built'] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, E2E_PARALLEL: '1' } });
  let res = []; try { const j = JSON.parse(readFileSync(out, 'utf8')); res = Array.isArray(j) ? j : j.results; } catch { /* died */ }
  const r = { kind, i, ms: Date.now() - t0, tests: res.length, failed: res.filter((x) => x.status === 'FAIL').map((x) => x.name), status: Object.fromEntries(res.map((x) => [x.name, x.status])) };
  runs.push(r);
  console.log(`${kind} ${i}: ${r.tests} tests, ${r.failed.length} failed, ${Math.round(r.ms / 1000)} s${r.failed.length ? ' — ' + r.failed.slice(0, 4).join(' | ').slice(0, 300) : ''}`);
};
try {
  // interleaved so a slow afternoon of the machine does not land on one kind only
  for (let i = 1; i <= Math.max(PAR, SEQ); i++) { if (i <= SEQ) one('seq', i); if (i <= PAR) one('par', i); }
} finally { rmSync(tmp, { recursive: true, force: true }); }
const names = [...new Set(runs.flatMap((r) => Object.keys(r.status)))].sort();
const flaky = names.filter((n) => new Set(runs.map((r) => r.status[n] || 'missing')).size > 1).map((n) => ({ name: n, by: runs.map((r) => `${r.kind}${r.i}:${r.status[n] || 'missing'}`).join(' ') }));
const alwaysFail = names.filter((n) => runs.every((r) => r.status[n] === 'FAIL'));
const summary = { at: new Date().toISOString(), tree, dirty: !!dirty, built, par: PAR, seq: SEQ, tests: names.length, identical: !flaky.length, flaky, alwaysFail,
  seqMs: runs.filter((r) => r.kind === 'seq').map((r) => r.ms), parMs: runs.filter((r) => r.kind === 'par').map((r) => r.ms) };
console.log(`\nproof on ${tree.slice(0, 7)}${dirty ? ' (uncommitted changes!)' : ''}: ${PAR}× parallel + ${SEQ}× sequential, ${names.length} tests — ${flaky.length ? `${flaky.length} FLAKY` : 'identical, zero flakes'}; always failing: ${alwaysFail.length}`);
for (const f of flaky) console.log(`  flaky: ${f.name.slice(0, 120)} — ${f.by}`);
for (const n of alwaysFail) console.log(`  fails every run: ${n.slice(0, 140)}`);
console.log(`  sequential ${summary.seqMs.map((m) => Math.round(m / 60000) + ' min').join(', ')} · parallel ${summary.parMs.map((m) => Math.round(m / 60000) + ' min').join(', ')}`);
const out = arg('out'); if (out) writeFileSync(out, JSON.stringify(summary, null, 2));
process.exit(flaky.length ? 1 : 0);
