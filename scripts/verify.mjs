// npm run verify — the release protocol in one command (user rules, CLAUDE.md):
//   1. npm run release (cache version), 2. npm test → e2e → e2e --built, one at a time, in order,
//   3. a hash of the source tree is taken before and after; any change during the run fails it (start over),
//   4. a lock refuses a second run while one is going. Nothing is pushed unless this prints VERIFY OK.
import { execSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, unlinkSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const LOCK = join(ROOT, '.git', 'toma-verify.lock');
const IGNORE = /^(tests\/e2e\/last-report\.txt|PROGRESS\.md)$/; // written by the run itself / the log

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

if (existsSync(LOCK)) { const pid = Number(readFileSync(LOCK, 'utf8')); let alive = false; try { process.kill(pid, 0); alive = true; } catch {} if (alive) { console.error(`VERIFY REFUSED: another run is going (pid ${pid})`); process.exit(2); } }
writeFileSync(LOCK, String(process.pid));
let code = 1;
try {
  execSync('node scripts/update-sw.mjs', { cwd: ROOT, stdio: 'inherit' });
  const before = treeHash();
  console.log(`tree ${before}`);
  const ok = step('unit', 'node', ['--test', ...execSync('ls tests/*.test.mjs', { cwd: ROOT, encoding: 'utf8' }).trim().split('\n')])
    && step('browser', 'node', ['tests/e2e/run.mjs'])
    && step('browser (built copy)', 'node', ['tests/e2e/run.mjs', '--built']);
  const after = treeHash();
  if (after !== before) console.log(`VERIFY FAILED: files changed during the run (${before} → ${after}) — start over`);
  else if (!ok) console.log('VERIFY FAILED');
  else { console.log(`VERIFY OK · tree ${after}`); code = 0; }
} finally { try { unlinkSync(LOCK); } catch {} }
process.exit(code);
