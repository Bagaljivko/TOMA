// Browser specs must use real input, and must not work around app behaviour. A synthetic click skips the whole pointer / gesture path (it hid the
// "every node I touch opens a card" bug), and exitFullscreen() in a test silenced the exact Chrome notice a user then saw on the phone.
// An escape hatch needs a reason on the same line: `// synthetic-ok: <reason>`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'tests/e2e/specs';
test('no synthetic clicks or workarounds of app behaviour in tests/e2e/specs without "synthetic-ok: <reason>"', () => {
  const bad = [];
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.mjs'))) {
    readFileSync(join(DIR, f), 'utf8').split('\n').forEach((l, i) => {
      if (!/dispatchEvent\(\s*['"]click['"]|\.exitFullscreen\(|\.requestFullscreen\(|new MouseEvent\(\s*['"]click['"]/.test(l)) return;
      if (/synthetic-ok:\s*\S+\s+\S+\s+\S+/.test(l)) return;
      bad.push(`${DIR}/${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], 'use tests/e2e/finger.mjs, a real .tap()/.click(), or justify with // synthetic-ok: <reason>:\n' + bad.join('\n'));
});
