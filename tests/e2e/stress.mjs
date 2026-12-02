// Stress run for the parallel browser suite (plan "parallel e2e"): N parallel runs (default 10) with every CPU kept busy by other processes. A run is a FLAKE
// when any test fails or the set of passing tests differs from the first run. The result goes to tests/e2e/parallel-ledger.json (`stress`); the gate needs
// STRESS_RUNS runs and zero flakes. Never run it at the same time as another suite.   node tests/e2e/stress.mjs [--runs=10] [--workers=3] [--built]
import { spawn, spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { emptyLedger, STRESS_RUNS, workersOf } from './ledger.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const RUNS = Number(arg('runs') || STRESS_RUNS), built = process.argv.includes('--built');
const tmp = mkdtempSync(join(tmpdir(), 'toma-stress-'));
const burners = Array.from({ length: cpus().length }, () => spawn('node', ['-e', 'for(;;){}'], { stdio: 'ignore' })); // one busy loop per CPU
const key = (l) => l.filter((x) => x.status === 'ok').map((x) => x.name).sort().join('\n');
let base = null, flakes = 0; const log = [];
try {
  for (let i = 1; i <= RUNS; i++) {
    const out = join(tmp, `r${i}.json`), t0 = Date.now();
    spawnSync('node', ['tests/e2e/parallel.mjs', '--parallel-only', `--json=${out}`, ...(arg('workers') ? [`--workers=${workersOf(arg('workers'))}`] : []), ...(built ? ['--built'] : [])], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    let res = []; try { res = JSON.parse(readFileSync(out, 'utf8')).results; } catch { /* the runner died: counts as a flake */ }
    const failedFull = res.filter((x) => x.status === 'FAIL'), failed = failedFull.map((x) => x.name);
    if (base === null && !failed.length && res.length) base = key(res);
    const flake = !res.length || failed.length > 0 || (base !== null && key(res) !== base);
    if (flake) flakes++;
    log.push({ run: i, ms: Date.now() - t0, tests: res.length, failed: failed.slice(0, 5), errors: failedFull.slice(0, 5).map((x) => ({ name: x.name.slice(0, 90), spec: x.spec, err: String(x.err).slice(0, 400) })) });
    for (const x of failedFull.slice(0, 8)) console.log(`  FAIL [${x.spec}] ${x.name.slice(0, 90)}\n       ${String(x.err).slice(0, 300)}`);
    console.log(`stress ${i}/${RUNS}: ${flake ? 'FLAKE ' + failed.slice(0, 3).join(' | ') : 'clean'} (${Math.round((Date.now() - t0) / 1000)} s)`);
  }
} finally { burners.forEach((b) => b.kill('SIGKILL')); rmSync(tmp, { recursive: true, force: true }); }
const LEDGER = join(ROOT, 'tests/e2e/parallel-ledger.json');
let ledger = emptyLedger(); try { ledger = { ...ledger, ...JSON.parse(readFileSync(LEDGER, 'utf8')) }; } catch { /* none yet */ }
ledger.stress = { at: new Date().toISOString(), runs: RUNS, flakes, cpus: cpus().length, built, log };
writeFileSync(LEDGER, JSON.stringify(ledger, null, 1) + '\n');
console.log(`stress: ${RUNS} runs, ${flakes} flakes → ${flakes === 0 && RUNS >= STRESS_RUNS ? 'clean' : 'NOT clean'}`);
process.exit(flakes ? 1 : 0);
