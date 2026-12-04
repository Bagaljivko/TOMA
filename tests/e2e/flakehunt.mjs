// Flake hunt (QA2): repeat chosen browser tests under CPU load until a timing-only failure shows, and collect every error message.
//   node tests/e2e/flakehunt.mjs --runs=8 --copies=3 [--load] [--built] "<test name part>" ["<another>" …]
// --copies  how many copies of the test run at the same time (like parallel workers);  --load  one busy loop per CPU on top (like tests/e2e/stress.mjs).
// A test that fails here but passes alone fails on timing alone: fix the wait (wait for the settled state, not the first change), never add a retry.
import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const RUNS = Number(arg('runs', 8)), COPIES = Number(arg('copies', 3)), built = process.argv.includes('--built');
const names = process.argv.slice(2).filter((a) => !a.startsWith('--'));
if (!names.length) { console.error('give at least one test name part'); process.exit(2); }
const tmp = mkdtempSync(join(tmpdir(), 'toma-flake-'));
const burners = process.argv.includes('--load') ? Array.from({ length: cpus().length }, () => spawn('node', ['-e', 'for(;;){}'], { stdio: 'ignore' })) : [];
const one = (name, k) => new Promise((done) => {
  const out = join(tmp, `${k}.json`);
  const p = spawn('node', ['tests/e2e/run.mjs', `--only=${name}`, `--json=${out}`, ...(built ? ['--built'] : [])], { cwd: ROOT, stdio: 'ignore' });
  p.on('close', () => { try { done(JSON.parse(readFileSync(out, 'utf8'))); } catch { done([{ status: 'FAIL', name, err: 'the runner died' }]); } });
});
let total = 0;
try {
  for (const name of names) {
    const tally = { ok: 0, FAIL: 0 }, errs = new Map(); let k = 0, found = 0;
    for (let r = 0; r < RUNS; r++) {
      const batch = await Promise.all(Array.from({ length: COPIES }, () => one(name, `${total}-${k++}`)));
      for (const res of batch) for (const x of res) { found++; tally[x.status === 'ok' ? 'ok' : 'FAIL']++; if (x.status !== 'ok') errs.set(x.err, (errs.get(x.err) || 0) + 1); }
    }
    total++;
    console.log(`${tally.FAIL ? 'FLAKY' : 'clean'} ${tally.ok}/${tally.ok + tally.FAIL} ${name}${found ? '' : '  (no test matched)'}`);
    for (const [e, n] of errs) console.log(`   ${n}× ${e.slice(0, 400)}`);
  }
} finally { burners.forEach((b) => b.kill('SIGKILL')); rmSync(tmp, { recursive: true, force: true }); }
