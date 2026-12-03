import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.(js|mjs)$/.test(n) ? [p] : []; });

test('nothing in src uses the Fullscreen API or locks the orientation (Chrome would print its "exit full screen" notice over the map)', () => {
  const bad = [];
  for (const f of walk('src')) readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (!/^\s*(\/\/|\*)/.test(l) && /requestFullscreen|exitFullscreen|orientation\??\.lock|fullscreenElement/.test(l)) bad.push(`${f}:${i + 1}`); });
  assert.deepEqual(bad, [], bad.join('\n'));
});
