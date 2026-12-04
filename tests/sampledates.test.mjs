// v0.59 — the sample trip never ages into the past: it leaves 10 days after the day it is made, in local dates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData, sampleDates } from '../src/demo.js';

test('the sample plan departs in 10 days and returns 2 days later, whatever today is', () => {
  for (const today of [new Date(2026, 11, 1, 9), new Date(2027, 2, 20, 23, 30), new Date(2028, 1, 25, 0, 5), new Date(2030, 11, 28, 12)]) {
    const plan = seedData(today).find((r) => r.type === 'plan');
    const day = (d) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
    assert.equal((day(plan.date) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 864e5, 10, `departure for ${today.toDateString()}`);
    assert.equal((day(plan.returnDate) - day(plan.date)) / 864e5, 2);
  }
  assert.match(sampleDates(new Date(2026, 11, 30)).date, /^2027-01-09$/, 'crosses the year');
});
test('the sample has no fixed 2026 dates left (the import log is relative too)', () => {
  const a = JSON.stringify(seedData(new Date(2026, 11, 1))), b = JSON.stringify(seedData(new Date(2027, 5, 1)));
  assert.notEqual(a, b); assert.ok(!/"date":"2026-12-11"/.test(b));
});
