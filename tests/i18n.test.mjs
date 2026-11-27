import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DICTS } from '../src/i18n.js';

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
test('Serbian and English have the same keys', () => {
  const sr = Object.keys(DICTS.sr).sort(), en = Object.keys(DICTS.en).sort();
  assert.deepEqual(sr.filter((k) => !DICTS.en[k]), [], 'missing in en');
  assert.deepEqual(en.filter((k) => !DICTS.sr[k]), [], 'missing in sr');
  for (const k of sr) assert.equal(Array.isArray(DICTS.sr[k]), Array.isArray(DICTS.en[k]), `plural shape ${k}`);
});
test('every literal key used in src exists', () => {
  const used = new Set();
  for (const f of walk('src').filter((x) => x.endsWith('.js'))) for (const m of readFileSync(f, 'utf8').matchAll(/\btn?\('([\w.]+)'/g)) used.add(m[1]);
  const missing = [...used].filter((k) => !k.endsWith('.') && !(k in DICTS.sr) && !(k + 'Short' in DICTS.sr));
  assert.deepEqual(missing, []);
});
test('no Cyrillic in Serbian UI text (Latin script only)', () => {
  for (const [k, v] of Object.entries(DICTS.sr)) assert.ok(!/[Ѐ-ӿ]/.test(String(v)), k);
});
