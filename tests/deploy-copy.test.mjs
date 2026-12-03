// What the published copy contains: deploy.yml and the e2e built copy must list the same folders, and the offline hotel list (data/) must be one of them —
// the first release with that list had no data/ in the copy, so the picker would have found no file in production.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const yml = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8'), build = readFileSync(new URL('../tests/e2e/build.mjs', import.meta.url), 'utf8');
const fromYml = (/cp -r ([^\n]+) _site\//.exec(yml)?.[1] || '').split(/\s+/).sort();
const fromBuild = [...((/for \(const f of \[([^\]]+)\]/.exec(build)?.[1] || '').matchAll(/'([^']+)'/g))].map((m) => m[1]).sort();
test('the published copy includes data/ (offline hotel list) and the e2e built copy lists exactly the same items as deploy.yml', () => {
  assert.ok(fromYml.includes('data'), 'deploy.yml copies data/');
  assert.deepEqual(fromBuild, fromYml);
});
