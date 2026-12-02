// 'Isprobaj TOMA' safety: the "real number typed into the sample" detector.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksReal } from '../src/realnum.js';
test('a JMBG or a real-looking phone number is noticed; ordinary text, dates and small numbers are not', () => {
  for (const v of ['0101990710123', '+381 64 123 4567', '064/123-4567', '0641234567', '381641234567']) assert.ok(looksReal(v), v);
  for (const v of ['Ana Ilić', '14 godina', '2026-12-11', '06:30', '4 kreveta', 'BG 123-AB', '45', 'Sobe 101-112']) assert.ok(!looksReal(v), v);
});
