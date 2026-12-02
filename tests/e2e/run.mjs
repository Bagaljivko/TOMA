// Browser tests — runner. One file per area in tests/e2e/specs/ (run in name order).
//   node tests/e2e/run.mjs              all tests        --built   against the minified published copy
//   --spec=sync     only spec files whose name contains 'sync'     --only=<text>   only tests whose name contains it
//   --specs=a,b     only these spec files, by exact name (the parallel runner hands each worker its share)
//   --json=<file>   also write every result as JSON (the parallel runner and the trial comparison read it)
//   --list          list every test by area, run nothing
import { readdirSync } from 'node:fs';
import { results, browser, srv, ROOT, join, writeFileSync, setSpec, SPEC, LIST } from './lib.mjs';

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const SPECS = arg('specs')?.split(',').filter(Boolean), JSON_OUT = arg('json');
const dir = join(ROOT, 'tests/e2e/specs');
for (const f of readdirSync(dir).filter((x) => x.endsWith('.mjs')).sort()) {
  const base = f.replace(/\.mjs$/, '');
  if (SPEC && !f.includes(SPEC)) continue;
  if (SPECS && !SPECS.includes(base)) continue;
  setSpec(base);
  await import(join(dir, f));
}

await browser.close(); srv.close();
if (LIST) { console.log(results.map(([, n]) => n).join('\n') + `\n${results.length} tests`); process.exit(0); }
const report = results.map(([s, n, ms, err]) => `${s.padEnd(4)} ${n} (${ms} ms)${err ? `\n     ${err}` : ''}`).join('\n');
console.log(report);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(results.map(([status, name, ms, err, spec]) => ({ status, name, ms, err: err || '', spec: spec || '' }))));
if (!SPEC && !SPECS) writeFileSync(join(ROOT, 'tests/e2e/last-report.txt'), report + '\n');
process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
