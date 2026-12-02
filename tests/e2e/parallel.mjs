// The browser suite, in parallel (plan "parallel e2e"). The spec FILES are shared out over N workers; every worker is its own Node process with its OWN static
// server (port chosen by the OS), its own Chromium and its own storage — nothing is shared. Tests tagged { serial: true } (frame rate, update timing)
// run alone afterwards, in one process, when nothing else is running. No automatic retries: a failure fails the run.
//   node tests/e2e/parallel.mjs [--built] [--workers=3] [--json=<file>]      (env E2E_WORKERS sets the default; E2E_PARALLEL=0 refuses to run — use run.mjs)
// The three suites of a release stay in order (unit → browser → built copy); only the inside of one browser suite is parallel.
import { readdirSync, readFileSync, existsSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { shard, emptyLedger, workersOf, hasSerialTag } from './ledger.mjs';
import { buildCopy } from './build.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const built = process.argv.includes('--built');
const WORKERS = workersOf(arg('workers') || process.env.E2E_WORKERS, 3);
if (process.env.E2E_PARALLEL === '0') { console.error('E2E_PARALLEL=0: the parallel runner is switched off — run tests/e2e/run.mjs (sequential)'); process.exit(2); }

const dir = join(ROOT, 'tests/e2e/specs');
const specs = readdirSync(dir).filter((x) => x.endsWith('.mjs')).map((f) => f.replace(/\.mjs$/, '')).sort();
const hasSerial = (s) => hasSerialTag(readFileSync(join(dir, s + '.mjs'), 'utf8'));
const serialSpecs = specs.filter(hasSerial);
let ledger = emptyLedger(); try { ledger = { ...ledger, ...JSON.parse(readFileSync(join(ROOT, 'tests/e2e/parallel-ledger.json'), 'utf8')) }; } catch { /* first run */ }
const weights = { ...Object.fromEntries(specs.map((s) => [s, readFileSync(join(dir, s + '.mjs'), 'utf8').split('\n').length * 1000])), ...(ledger.specMs || {}) }; // no history yet: the file's length is the guess

const tmp = mkdtempSync(join(tmpdir(), 'toma-par-'));
const env = { ...process.env };
if (built) env.TOMA_E2E_BUILT_DIR = buildCopy(); // built ONCE, shared by every worker (each worker serves its own copy of the address)

const runWorker = (label, list, phase) => new Promise((done) => {
  const out = join(tmp, `${label}.json`), t0 = Date.now();
  const p = spawn('node', ['tests/e2e/run.mjs', `--specs=${list.join(',')}`, `--json=${out}`, ...(built ? ['--built'] : [])], { cwd: ROOT, env: { ...env, E2E_PHASE: phase }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; p.stdout.on('data', (d) => { log += d; }); p.stderr.on('data', (d) => { log += d; });
  p.on('close', (code) => { let res = []; try { res = JSON.parse(readFileSync(out, 'utf8')); } catch { res = [{ status: 'FAIL', name: `${label}: the worker died before reporting (exit ${code})`, ms: 0, err: log.slice(-1500), spec: '' }]; } done({ label, code, res, ms: Date.now() - t0, log }); });
});

const t0 = Date.now();
const bins = shard(specs, weights, WORKERS);
const batch = await Promise.all(bins.map((l, i) => runWorker(`worker${i + 1}`, l, 'parallel')));
const PARALLEL_ONLY = process.argv.includes('--parallel-only'); // the stress run: only the parallel batch (serial tests are timing tests and need a quiet machine by design)
const alone = serialSpecs.length && !PARALLEL_ONLY ? await runWorker('serial', serialSpecs, 'serial') : null;
const all = [...batch, ...(alone ? [alone] : [])];
const results = all.flatMap((w) => w.res).sort((a, b) => (a.spec + a.name).localeCompare(b.spec + b.name));
const fails = results.filter((r) => r.status === 'FAIL');
const ms = Date.now() - t0;

console.log(results.map((r) => `${r.status.padEnd(4)} ${r.name} (${r.ms} ms)${r.err ? `\n     ${r.err}` : ''}`).join('\n'));
console.log(`\nparallel: ${results.length - fails.length} passed, ${fails.length} failed · ${WORKERS} workers [${batch.map((w) => Math.round(w.ms / 1000) + ' s').join(', ')}] + serial ${alone ? Math.round(alone.ms / 1000) + ' s' : '–'} = ${Math.round(ms / 1000)} s`);
const perSpec = {}; for (const r of results) perSpec[r.spec] = (perSpec[r.spec] || 0) + r.ms;
const json = arg('json');
if (json) writeFileSync(json, JSON.stringify({ ms, workers: WORKERS, built, perSpec, results }));
rmSync(tmp, { recursive: true, force: true });
process.exit(fails.length ? 1 : 0);
