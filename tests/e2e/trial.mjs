// The parallel trial on its own (no release): N rounds, each = the sequential suite, then the parallel suite (never overlapping), compared test by test by name and written to
// tests/e2e/parallel-ledger.json, exactly as `npm run verify` does it. node tests/e2e/trial.mjs [--runs=10] [--built]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compare, addRun, streak, emptyLedger } from './ledger.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..'), LEDGER = join(ROOT, 'tests/e2e/parallel-ledger.json');
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const RUNS = Number(arg('runs') || 10), flags = process.argv.includes('--built') ? ['--built'] : [], label = `trial${flags.length ? ' (built)' : ''}`;
const readLedger = () => { try { return { ...emptyLedger(), ...JSON.parse(readFileSync(LEDGER, 'utf8')) }; } catch { return emptyLedger(); } };
const jsonOf = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const tmp = mkdtempSync(join(tmpdir(), 'toma-trial-'));
for (let i = 1; i <= RUNS; i++) {
  const seqJson = join(tmp, `seq${i}.json`), parJson = join(tmp, `par${i}.json`), t0 = Date.now();
  spawnSync('node', ['tests/e2e/run.mjs', ...flags, `--json=${seqJson}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const seqMs = Date.now() - t0, p0 = Date.now();
  spawnSync('node', ['tests/e2e/parallel.mjs', ...flags, `--json=${parJson}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const parMs = Date.now() - p0, seq = jsonOf(seqJson), par = jsonOf(parJson);
  let ledger = readLedger();
  if (!seq || !par) ledger = addRun(ledger, { at: new Date().toISOString(), label, seqMs, parMs, workers: 0, tests: seq?.length || 0, differs: [{ name: 'a run did not report', seq: seq ? 'ok' : 'died', par: par ? 'ok' : 'died' }], seqFailed: 0, parFailed: 1 });
  else {
    const c = compare(seq, par.results), seqFailed = seq.filter((x) => x.status === 'FAIL').length, parFailed = par.results.filter((x) => x.status === 'FAIL').length;
    ledger = addRun(ledger, { at: new Date().toISOString(), label, seqMs, parMs, workers: par.workers, tests: c.tests, differs: c.differs.slice(0, 20), seqFailed, parFailed });
    ledger.specMs = { ...(ledger.specMs || {}), ...par.perSpec };
    console.log(`run ${i}/${RUNS}: sequential ${Math.round(seqMs / 1000)} s, parallel ${Math.round(parMs / 1000)} s, ${c.tests} tests, ${c.same && !parFailed && !seqFailed ? 'IDENTICAL' : `DIFFERENT: ${c.differs.map((d) => `${d.name.slice(0, 70)} [seq ${d.seq} / par ${d.par}]`).join(' | ') || 'a test failed in both'}`}`);
  }
  writeFileSync(LEDGER, JSON.stringify(ledger, null, 1) + '\n');
  console.log(`streak ${streak(ledger)}/10`);
}
