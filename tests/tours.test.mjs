// Every tour step must point at something that exists: a renamed class (the Povezivanja cx- → cn- rename) once left the last walkthrough step waiting 6 s for nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const SRC = join(import.meta.dirname, '..', 'src');
const files = walk(SRC).filter((f) => /\.(js|css)$/.test(f));
const tour = readFileSync(join(SRC, 'tour.js'), 'utf8');
const others = files.filter((f) => !f.endsWith('tour.js')).map((f) => readFileSync(f, 'utf8')).join('\n');

test('every selector of every tour step (first, more, primer) is made of classes and attributes that exist in the app', () => {
  const block = tour.slice(tour.indexOf('const TOURS = {'), tour.indexOf('/** A step that needs something'));
  const sels = [...block.matchAll(/sel: \[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
  assert.ok(sels.length >= 14, 'found the tour selectors: ' + sels.length);
  const missing = [];
  for (const sel of sels) {
    for (const [, cls] of sel.matchAll(/\.([A-Za-z_][\w-]*)/g)) if (!/^v-/.test(cls) && !others.includes(cls)) missing.push(`${sel} → class .${cls}`);
    for (const [, attr, val] of sel.matchAll(/\[(data-[\w-]+)(?:[*^$~|]?=\"?([\w-]+)\"?)?\]/g)) { if (!others.includes(attr)) missing.push(`${sel} → ${attr}`); if (val && !others.includes(val)) missing.push(`${sel} → value ${val}`); }
    for (const [, id] of sel.matchAll(/#([A-Za-z_][\w-]*)/g)) if (!others.includes(id) && !readFileSync(join(SRC, '..', 'index.html'), 'utf8').includes(id)) missing.push(`${sel} → id #${id}`);
  }
  assert.deepEqual(missing, [], 'tour targets that no longer exist anywhere in src/');
});
