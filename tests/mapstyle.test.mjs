// The base map must never show Cyrillic: every label uses Serbian Latin (name:sr-Latn → name:latin → name_en).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mapStyle, LATIN_NAME, TILEJSON } from '../src/mapstyle.js';

for (const dark of [false, true]) {
  test(`${dark ? 'dark' : 'light'} style: every label is Serbian Latin`, () => {
    const s = mapStyle(dark);
    const symbols = s.layers.filter((l) => l.type === 'symbol');
    assert.ok(symbols.length >= 4, 'street, water and place labels');
    for (const l of symbols) assert.deepEqual(l.layout['text-field'], LATIN_NAME, l.id);
    assert.equal(LATIN_NAME[1][1], 'name:sr-Latn', 'proper Serbian Latin first');
    assert.ok(!JSON.stringify(s).includes('["get","name"]'), 'the plain (often Cyrillic) name is never used');
    assert.ok(!/[Ѐ-ӿ]/.test(JSON.stringify(s)), 'no Cyrillic in the style');
    assert.equal(s.sources.omt.url, TILEJSON);
  });
}
test('light and dark differ (map follows the app theme)', () => {
  assert.notEqual(mapStyle(false).layers[0].paint['background-color'], mapStyle(true).layers[0].paint['background-color']);
});
