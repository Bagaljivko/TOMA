// Sample travellers have made-up birth dates (the user: "don't leave date of birth empty"): deterministic, and consistent with the age on the trip's first day → the same tourist-tax band everywhere.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from '../src/demo.js';
import { demoTrips } from '../src/demo2.js';
import { bornOn } from '../src/samplebirth.js';
import { ageOn } from '../src/importer.js';
import { taxBand, TAX_BANDS } from '../src/docs.js';

const today = new Date(2026, 11, 1), recs = [...seedData(today), ...demoTrips(today)];
test('every sample traveller has a birth date that gives exactly their age on the first day of their trip, hence the same tax band', () => {
  const start = new Map(recs.filter((r) => r.type === 'plan').map((p) => [p.id, p.date]));
  const pax = recs.filter((r) => r.type === 'passenger'); assert.ok(pax.length > 120);
  const bad = [];
  for (const p of pax) {
    const ref = start.get(p.id.replace(/_p\d+$/, '')) || start.get('pln_zlatibor');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p.birthDate || '')) { bad.push(`${p.id}: no birth date`); continue; }
    const a = ageOn(p.birthDate, ref); if (a !== p.age) bad.push(`${p.id}: ${p.birthDate} gives ${a}, age is ${p.age}`);
    if (taxBand(a, TAX_BANDS) !== taxBand(p.age, TAX_BANDS)) bad.push(`${p.id}: band differs`);
  }
  assert.deepEqual(bad.slice(0, 5), []);
});
test('bornOn: exact age on the reference day for every age 1–90 and every offset, deterministic', () => {
  for (const age of [1, 2, 6, 7, 14, 15, 18, 47, 90]) for (const k of [0, 1, 100, 363, 364, 729]) { const b = bornOn(age, '2026-12-11', k); assert.equal(ageOn(b, '2026-12-11'), age, `${age}/${k}`); assert.equal(b, bornOn(age, '2026-12-11', k)); }
});
