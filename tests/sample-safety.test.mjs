// 'Isprobaj TOMA' safety: the "real number typed into the sample" detector judges values that ARE numbers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { looksReal } from '../src/realnum.js';
test('Serbian phone numbers in their usual shapes and a JMBG are noticed', () => {
  for (const v of ['0101990710123', '+381 64 123 4567', '064/123-4567', '0641234567', '381641234567', '064 12 34 567', '065 1234 567', '060 123 45 67', '011 3456 789', '063-12-34-567', '011 30 40 500', '+381 (0)11 3456 789', '00381 64 1234567']) assert.ok(looksReal(v), v);
});
test('ordinary text, dates, times, plates, room numbers, ages, amounts and a bank account are not', () => {
  for (const v of ['Ana Ilić', '14 godina', '2026-12-11', '06:30', '4 kreveta', 'BG 123-AB', '45', 'Sobe 101-112', '160-0000000123456-78', '1.250,00', '11000', 'Bulevar 12', '12/2026']) assert.ok(!looksReal(v), v);
});
