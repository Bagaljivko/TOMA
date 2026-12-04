// QA2 "user-report scenario" convention: every report is a named rep- spec or points at existing tests that reproduce it (tests/e2e/reports.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { REPORTS } from './e2e/reports.mjs';

const DIR = 'tests/e2e/specs';
const specs = readdirSync(DIR).filter((f) => f.endsWith('.mjs')).map((f) => f.replace(/\.mjs$/, ''));
const src = (file) => (file.startsWith('tests/') ? readFileSync(file, 'utf8') : readFileSync(`${DIR}/${file}.mjs`, 'utf8'));
// a test name as written in the source, as a pattern: \' escapes undone, a ${…} part (a name built in a loop) matches any text
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = (raw) => new RegExp('^' + raw.replace(/\\(['"`])/g, '$1').split(/\$\{[^}]*\}/).map(esc).join('.+') + '$');
const names = (file) => [...src(file).matchAll(/\b(?:t|test)\(\s*(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => pattern(m[2]));

test('every user report has an id rep-YYYYMMDD-<slug>, a description, and exactly one of spec / covered', () => {
  const ids = new Set();
  for (const r of REPORTS) {
    assert.match(r.id, /^rep-20\d{6}-[a-z0-9-]+$/, `bad id ${r.id}`);
    assert.ok(!ids.has(r.id), `duplicate ${r.id}`); ids.add(r.id);
    assert.ok(r.report && r.report.length > 20, `${r.id}: say what the user saw`);
    assert.ok(!!r.spec !== !!(r.covered && r.covered.length), `${r.id}: give a rep- spec OR the covering tests, not both / neither`);
    if (r.spec) assert.equal(r.spec, r.id, `${r.id}: the spec file is named after the report`);
  }
});

test('a report\'s spec file exists; every rep- spec file is in the list', () => {
  for (const r of REPORTS.filter((x) => x.spec)) assert.ok(specs.includes(r.spec), `${r.id}: ${DIR}/${r.spec}.mjs is missing`);
  const listed = new Set(REPORTS.map((r) => r.spec).filter(Boolean));
  for (const s of specs.filter((x) => x.startsWith('rep-'))) {
    assert.match(s, /^rep-20\d{6}-[a-z0-9-]+$/, `${s}: name it rep-YYYYMMDD-<slug>`);
    assert.ok(listed.has(s), `${s}.mjs is not in tests/e2e/reports.mjs`);
  }
});

test('every covering test named for a report really exists, by its exact name (renaming it must update the report list)', () => {
  const missing = [];
  for (const r of REPORTS) for (const c of r.covered || []) {
    if (c.file.startsWith('tests/') ? !existsSync(c.file) : !specs.includes(c.file)) { missing.push(`${r.id}: no file ${c.file}`); continue; }
    if (!names(c.file).some((re) => re.test(c.test))) missing.push(`${r.id}: "${c.test.slice(0, 70)}…" not found in ${c.file}`);
  }
  assert.deepEqual(missing, []);
});
