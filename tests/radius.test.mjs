// Pill touch-up, step 0: every corner radius in styles.css goes through a token (one scale, one place to change it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const decls = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) =>
  [...body.matchAll(/border(?:-(?:top|bottom)-(?:left|right))?-radius:\s*([^;]+)/g)].map((m) => ({ sel: sel.trim(), value: m[1].trim() })));

test('no raw px border-radius in styles.css (tokens only; 50%, inherit and 0 are allowed)', () => {
  const bad = decls.filter((d) => /\d(\.\d+)?px/.test(d.value.replace(/var\([^)]*\)/g, '')));
  assert.deepEqual(bad.map((d) => `${d.sel.split('\n').pop().trim()} { ${d.value} }`), []);
});

test('the radius scale is defined once in :root', () => {
  for (const t of ['--r-pill', '--r-field', '--r-row', '--r-card', '--r-sheet', '--r-xs']) assert.match(css, new RegExp(t + ':\\s*\\d+px'), t);
  assert.match(css, /--r-pill:\s*999px/);
});
