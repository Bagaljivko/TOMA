// Browser tests — runner. One file per area in tests/e2e/specs/ (run in name order).
//   node tests/e2e/run.mjs              all tests        --built   against the minified published copy
//   --spec=sync     only spec files whose name contains 'sync'     --only=<text>   only tests whose name contains it
//   --list          list every test by area, run nothing
import { readdirSync } from 'node:fs';
import { results, browser, srv, ROOT, join, writeFileSync, setSpec, SPEC, LIST } from './lib.mjs';

const dir = join(ROOT, 'tests/e2e/specs');
for (const f of readdirSync(dir).filter((x) => x.endsWith('.mjs')).sort()) {
  if (SPEC && !f.includes(SPEC)) continue;
  setSpec(f.replace(/\.mjs$/, ''));
  await import(join(dir, f));
}

await browser.close(); srv.close();
if (LIST) { console.log(results.map(([, n]) => n).join('\n') + `\n${results.length} tests`); process.exit(0); }
const report = results.map(([s, n, ms, err]) => `${s.padEnd(4)} ${n} (${ms} ms)${err ? `\n     ${err}` : ''}`).join('\n');
console.log(report);
if (!SPEC) writeFileSync(join(ROOT, 'tests/e2e/last-report.txt'), report + '\n');
process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
