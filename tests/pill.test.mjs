// The Reci Tomi record pill (R2, user pick 2026-12-01): solid orange — no glass blur, no radial fill, no glow (it read as mud on dark surfaces).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/styles.css', 'utf8');
const rules = [...css.matchAll(/(^|\n)([^{}\n]*\.rt-fab\b[^{}]*)\{([^}]*)\}/g)].filter((m) => !/@media|rt-fabwrap/.test(m[2]) && !/\.rt-fab\s+(\.ic|span)/.test(m[2])).map((m) => [m[2].trim(), m[3]]);

test('the pill has a solid gradient, no backdrop blur, no radial fill, no glow', () => {
  const main = rules.find(([s]) => s === '.rt-fab')[1];
  assert.match(main, /linear-gradient\(180deg, var\(--o-1\), var\(--o-2\)\)/);
  assert.ok(!/radial-gradient/.test(main), 'no radial fill');
  for (const m of main.matchAll(/backdrop-filter:\s*([^;]+)/g)) assert.equal(m[1].trim(), 'none', 'no backdrop blur');
  for (const [s, body] of rules) assert.ok(!/--o-glow|var\(--lg-/.test(body.replace(/transition:[^;]*;/, '')), `${s}: no glow / glass token`);
});
test('no orange-tinted shadow on the pill (light and dark)', () => {
  for (const [s, body] of rules) for (const m of body.matchAll(/box-shadow:([^;]*);/g)) for (const c of m[1].matchAll(/rgba\(\s*(\d+),\s*(\d+),\s*(\d+)/g)) { const [r, g, b] = [c[1], c[2], c[3]].map(Number); assert.ok(!(r > 120 && r > b + 40), `${s}: tinted shadow rgba(${r},${g},${b})`); }
});
