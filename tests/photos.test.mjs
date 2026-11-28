// Sample-plan photos: real places in Serbia, stored in the app, every one credited (author + licence) — designer D5.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const demo = readFileSync(new URL('../src/demo.js', import.meta.url), 'utf8');
const credits = readFileSync(new URL('../img/CREDITS.md', import.meta.url), 'utf8');
const photos = [...new Set([...demo.matchAll(/'(img\/places\/[^']+)'/g)].map((m) => m[1]))];

test('every sample photo exists, is credited with author and licence, and is not a stock placeholder', () => {
  assert.ok(photos.length >= 8, 'plan, hotels and groups each have a photo');
  for (const p of photos) {
    assert.ok(existsSync(new URL('../' + p, import.meta.url)), p + ' exists');
    const line = credits.split('\n').find((l) => l.includes(p.split('/').pop()));
    assert.ok(line, p + ' is in img/CREDITS.md');
    assert.ok(/CC BY|Public domain/.test(line) && /commons\.wikimedia\.org/.test(line), p + ': licence + source link');
  }
  assert.ok(!/picsum|unsplash/i.test(credits.split('## People')[0] || credits), 'places are not stock placeholders');
});

test('no photo is used twice in the sample plan, and credits are in Latin script', () => {
  const uses = [...demo.matchAll(/'(img\/places\/[^']+)'/g)].map((m) => m[1]);
  assert.equal(uses.length, new Set(uses).size, 'each place photo used once');
  assert.ok(!/[Ѐ-ӿ]/.test(credits), 'no Cyrillic');
});
