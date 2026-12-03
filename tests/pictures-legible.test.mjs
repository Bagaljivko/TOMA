// Every explanation picture must be readable: measured on the live page when the picture was taken (scripts/connect-shots.mjs → img/explain/legibility.json),
// the smallest sentence-size text as DISPLAYED in the 472 px picture is at least MIN px, and the crop's edge cuts no text. (The user's rule, 2026-12-03:
// anything hard to read is fixed in the release where it is found.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const MIN = 11; // px as displayed (source text size × the picture scale)
const rep = JSON.parse(readFileSync('img/explain/legibility.json', 'utf8'));
const ids = [...new Set(readdirSync('img/explain').filter((f) => /-[ld]-(sr|en)\.jpg$/.test(f)).map((f) => f.replace(/-[ld]-(sr|en)\.jpg$/, '')))];

test('every explanation picture has a legibility measurement', () => {
  assert.deepEqual(ids.filter((id) => !rep[id]), [], 'run `node scripts/connect-shots.mjs` (it writes img/explain/legibility.json)');
});
test(`no picture shows sentence text smaller than ${MIN} px as displayed`, () => {
  const bad = ids.filter((id) => rep[id] && rep[id].min < MIN).map((id) => `${id}: ${rep[id].min} px`);
  assert.deepEqual(bad, [], 'too small — re-crop narrower (cw in scripts/connect-shots.mjs):\n' + bad.join('\n'));
});
test('no crop cuts a line of text at its left or right edge', () => {
  const bad = ids.filter((id) => rep[id] && rep[id].cut > 0).map((id) => `${id}: ${rep[id].cut} cut`);
  assert.deepEqual(bad, [], 'a crop edge cuts text — move the edge to a gap:\n' + bad.join('\n'));
});
