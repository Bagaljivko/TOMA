// Gemini import: lean prompt with a strict JSON schema; responses become clean rows; errors are mapped.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRequest, parseResponse } from '../src/gemini.js';

test('request: Serbian Latin rule, columns in order, strict JSON schema, temperature 0', () => {
  const b = buildRequest('passengers', { text: 'Petar Petrović, 71, Slavija' });
  const prompt = b.contents[0].parts[0].text;
  assert.match(prompt, /ćirilicu uvek prepiši srpskom latinicom/);
  assert.match(prompt, /1\. ime; 2\. prezime/);
  assert.equal(b.generationConfig.responseMimeType, 'application/json');
  assert.equal(b.generationConfig.temperature, 0);
  assert.equal(b.contents[0].parts[1].text.includes('Petar'), true);
  const img = buildRequest('fleet', { mime: 'image/jpeg', base64: 'AAAA' });
  assert.deepEqual(img.contents[0].parts[1], { inline_data: { mime_type: 'image/jpeg', data: 'AAAA' } });
  assert.ok(!/[Ѐ-ӿ]/.test(JSON.stringify(b)), 'no Cyrillic in the prompt');
});

test('response → rows padded to the column count, empty rows dropped; unusable answers rejected', () => {
  const json = (rows) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ rows }) }] } }] });
  const rows = parseResponse('passengers', json([['Petar', 'Petrović', '71', 'M'], ['', '', ''], [' Ana ', 'Ilić', '14', 'Ž', '', 'Slavija', 'Škola', '', 'extra']]));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].length, 8); assert.equal(rows[1][0], 'Ana'); assert.equal(rows[1].length, 8);
  assert.throws(() => parseResponse('passengers', json([])), (e) => e.code === 'empty');
  assert.throws(() => parseResponse('passengers', { promptFeedback: { blockReason: 'SAFETY' } }), (e) => e.code === 'blocked');
  assert.throws(() => parseResponse('passengers', { candidates: [{ content: { parts: [{ text: 'not json' }] } }] }), (e) => e.code === 'empty');
});
