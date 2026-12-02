// The minified published copy (same steps as .github/workflows/deploy.yml), built once. Shared by lib.mjs (--built) and the parallel runner,
// which builds it ONCE and hands the folder to every worker (TOMA_E2E_BUILT_DIR) instead of every worker building its own.
import { mkdtempSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export function buildCopy() {
  const out = mkdtempSync(join(tmpdir(), 'toma-built-'));
  for (const f of ['index.html', 'v.html', 'privacy.html', 'manifest.webmanifest', 'sw.js', '.nojekyll', 'src', 'icons', 'img', 'vendor', 'fonts', 'screenshots', 'data']) cpSync(join(ROOT, f), join(out, f), { recursive: true });
  execSync(`node scripts/version-urls.mjs ${out}`, { cwd: ROOT, stdio: 'inherit' });
  execSync(`npx --yes esbuild@0.24.2 $(find ${out}/src -name '*.js') --minify --target=es2022 --format=esm --outdir=${out}/src --outbase=${out}/src --allow-overwrite --log-level=warning`, { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
  execSync(`npx --yes esbuild@0.24.2 ${out}/src/styles.css --minify --outdir=${out}/src --allow-overwrite --log-level=warning`, { cwd: ROOT, stdio: 'inherit', shell: '/bin/bash' });
  return out;
}
