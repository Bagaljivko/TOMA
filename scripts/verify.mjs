// npm run verify -- <version>   e.g.  npm run verify -- 0.60.0   (the version bump of version.js + package.json is done HERE, before the hash; see scripts/versions.mjs)
// npm run verify — the release protocol in one command (user rules, CLAUDE.md):
//   1. npm run release (cache version), 2. npm test → e2e → e2e --built, one at a time, in order,
//   3. a hash of the source tree is taken before and after; any change during the run fails it (start over),
//   4. a lock refuses a second run while one is going. Nothing is pushed unless this prints VERIFY OK.
import { execSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { SEMVER, readVersions, problems, setVersion } from './versions.mjs';
import { syntaxErrors, specsLoad } from './preflight.mjs';
import { compare, addRun, streak, gateQualified, emptyLedger } from '../tests/e2e/ledger.mjs';

const ROOT = process.env.TOMA_VERIFY_ROOT || join(dirname(fileURLToPath(import.meta.url)), '..'); // (the env override is for the unit test only)
const gitDir = (() => { try { return execSync('git rev-parse --absolute-git-dir', { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return join(ROOT, '.git'); } })(); // (a git worktree has a .git FILE, not a folder)
const LOCK = join(gitDir, 'toma-verify.lock');
const IGNORE = /^(tests\/e2e\/last-report\.txt|tests\/e2e\/parallel-ledger\.json|PROGRESS\.md)$/; // written by the run itself / the log

function treeHash() {
  const files = execSync('git ls-files -co --exclude-standard', { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && !IGNORE.test(f) && existsSync(join(ROOT, f))).sort();
  const h = createHash('sha256');
  for (const f of files) { h.update(f + '\0'); h.update(readFileSync(join(ROOT, f))); }
  return h.digest('hex').slice(0, 16);
}
function step(label, cmd, args) {
  const t0 = Date.now();
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout || '') + (r.stderr || '');
  const lines = out.split('\n'), fails = lines.flatMap((l, i) => (/^(not ok|FAIL)\b/.test(l) ? [l, ...(/^\s{5}\S/.test(lines[i + 1] || '') ? [lines[i + 1].slice(0, 500)] : [])] : [])).filter((l, _i, all) => true); // a failure line + its message line (the first line of what went wrong)
  const pass = (out.match(/^# pass (\d+)/m) || [])[1] ?? out.split('\n').filter((l) => /^ok /.test(l)).length;
  const ok = r.status === 0 && !fails.length;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${pass} passed${fails.length ? `, ${fails.length} failed` : ''} (${Math.round((Date.now() - t0) / 1000)} s)`);
  if (!ok) { console.log(fails.slice(0, 10).join('\n') || out.slice(-2000)); }
  return ok;
}

// ---- the browser suite and the TRIAL of the parallel one (plan "parallel e2e") ----
// The gate is the old SEQUENTIAL suite, unless E2E_GATE=parallel AND the ledger says parallel has earned it (10 identical runs in a row + a clean stress run).
// Each time the sequential suite passes, the parallel one runs after it (never overlapping) and every test is compared by name; the comparison goes to
// tests/e2e/parallel-ledger.json. A difference never fails the release in trial mode — it is printed loudly, resets the streak, and must be fixed or tagged serial.
// E2E_PARALLEL=0 skips the trial (the instant way back to the sequential suite only).
const LEDGER = join(ROOT, 'tests/e2e/parallel-ledger.json');
const readLedger = () => { try { return { ...emptyLedger(), ...JSON.parse(readFileSync(LEDGER, 'utf8')) }; } catch { return emptyLedger(); } };
const jsonOf = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
function browser(label, flags) {
  const tmp = join(tmpdir(), `toma-verify-${process.pid}`); try { execSync(`mkdir -p ${tmp}`); } catch {}
  const seqJson = join(tmp, 'seq.json'), parJson = join(tmp, 'par.json');
  for (const f of [seqJson, parJson]) { try { unlinkSync(f); } catch { /* none yet */ } } // never read the file of an earlier run (the source run's, when the built run dies)
  const gateParallel = process.env.E2E_GATE === 'parallel' && process.env.E2E_PARALLEL !== '0'; // E2E_PARALLEL=0 always wins: the instant way back to the sequential suite
  if (gateParallel) {
    const q = gateQualified(readLedger());
    if (!q.ok) { console.log(`FAIL ${label}: E2E_GATE=parallel is not allowed yet — ${q.why}`); return false; }
    return step(label + ' [parallel gate]', 'node', ['tests/e2e/parallel.mjs', ...flags, `--json=${parJson}`]);
  }
  const t0 = Date.now();
  if (!step(label, 'node', ['tests/e2e/run.mjs', ...flags, `--json=${seqJson}`])) return false;
  if (process.env.E2E_PARALLEL === '0') return true;
  const seqMs = Date.now() - t0, p0 = Date.now();
  const r = spawnSync('node', ['tests/e2e/parallel.mjs', ...flags, `--json=${parJson}`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const parMs = Date.now() - p0, seq = jsonOf(seqJson), par = jsonOf(parJson);
  if (!seq || !par) { // a parallel run that died is a run that was NOT identical: it is written down and resets the streak
    console.log(`WARN TRIAL ${label}: the parallel run did not report (exit ${r.status}) — ${((r.stdout || '') + (r.stderr || '')).slice(-600)}`);
    const l = addRun(readLedger(), { at: new Date().toISOString(), label, seqMs, parMs, workers: 0, tests: seq?.length || 0, differs: [{ name: 'the parallel run did not report', seq: 'ok', par: 'died' }], seqFailed: 0, parFailed: 1 });
    try { writeFileSync(LEDGER, JSON.stringify(l, null, 1) + '\n'); } catch {}
    return true;
  }
  const c = compare(seq, par.results), seqFailed = seq.filter((x) => x.status === 'FAIL').length, parFailed = par.results.filter((x) => x.status === 'FAIL').length;
  let ledger = readLedger();
  ledger = addRun(ledger, { at: new Date().toISOString(), label, seqMs, parMs, workers: par.workers, tests: c.tests, differs: c.differs.slice(0, 20), seqFailed, parFailed });
  ledger.specMs = { ...(ledger.specMs || {}), ...par.perSpec }; // the next run shares the specs out by how long they took
  try { writeFileSync(LEDGER, JSON.stringify(ledger, null, 1) + '\n'); } catch {}
  const n = streak(ledger);
  console.log(`${c.same && !parFailed ? 'ok  ' : 'WARN'} TRIAL ${label}: parallel ${Math.round(parMs / 1000)} s vs sequential ${Math.round(seqMs / 1000)} s · ${c.tests} tests · ${c.same && !parFailed ? 'identical' : `DIFFERENT (${c.differs.length}), parallel failed ${parFailed}`} · streak ${n}/10`);
  for (const d of c.differs.slice(0, 10)) console.log(`     differs: ${d.name} — sequential ${d.seq}, parallel ${d.par}`);
  return true;
}

// ---- before anything: the target version. `npm run verify -- 0.60.0` bumps version.js and package.json NOW, before the tree is hashed (sw.js is bumped by the release step below,
// also before the hash). Without a target the versions must already agree. A mismatch refuses to start — it can never cost a second run.
const target = process.argv.slice(2).find((a) => SEMVER.test(a)) || null;
const bad = problems(readVersions(ROOT), target);
if (bad.length) { console.error(`VERIFY REFUSED: ${bad.join('; ')}`); process.exit(1); }
if (target) { const ch = setVersion(ROOT, target); if (ch.length) console.log(`version ${target}: ${ch.join(', ')}`); }
// ---- preflight: a syntax error anywhere stops the run in seconds, not after the unit suite ----
const syntax = await syntaxErrors(ROOT);
if (syntax.length) { console.error(`VERIFY REFUSED: ${syntax.length} file(s) do not parse\n${syntax.slice(0, 5).map((x) => `  ${x.file}\n    ${x.error.replace(/\n/g, '\n    ')}`).join('\n')}`); process.exit(1); }
const loadErr = specsLoad(ROOT);
if (loadErr) { console.error(`VERIFY REFUSED: the browser specs do not load (tests/e2e/run.mjs --list)\n${loadErr}`); process.exit(1); }
if (process.env.TOMA_VERIFY_CHECK_ONLY === '1') { console.log(`versions agree: ${readVersions(ROOT).app}`); process.exit(0); }

if (existsSync(LOCK)) { const pid = Number(readFileSync(LOCK, 'utf8')); let alive = false; try { process.kill(pid, 0); alive = true; } catch {} if (alive) { console.error(`VERIFY REFUSED: another run is going (pid ${pid})`); process.exit(2); } }
writeFileSync(LOCK, String(process.pid));
let code = 1;
try {
  execSync('node scripts/update-sw.mjs', { cwd: ROOT, stdio: 'inherit' });
  const before = treeHash();
  console.log(`tree ${before}`);
  const ok = step('unit', 'node', ['--test', ...execSync('ls tests/*.test.mjs', { cwd: ROOT, encoding: 'utf8' }).trim().split('\n')])
    && browser('browser', [])
    && browser('browser (built copy)', ['--built']);
  const after = treeHash();
  if (after !== before) console.log(`VERIFY FAILED: files changed during the run (${before} → ${after}) — start over`);
  else if (!ok) console.log('VERIFY FAILED');
  else { console.log(`VERIFY OK · tree ${after}`); code = 0; }
} finally { try { unlinkSync(LOCK); } catch {} }
process.exit(code);
