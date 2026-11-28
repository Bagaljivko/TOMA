// Trip Health (N1) + driver hours (6.5) groundwork: what keeps a trip from being ready, in order, with a plain score;
// driving stretches checked against the (to-be-confirmed) AETR limits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driverHours, healthItems, healthScore, DRIVER_RULES } from '../src/health.js';

const route = (legs) => { // legs: [driveMin, stopKind, stopMin] …
  let clock = 300; const stops = [{ kind: 'pickup', arrive: clock, depart: clock + 5 }]; clock += 5;
  for (const [drive, kind, stay] of legs) { const arrive = clock + drive; clock = arrive + stay; stops.push({ kind, arrive, depart: clock }); }
  return { stops };
};

test('driver hours: 4 h 30 of driving needs a 45-minute break; a 25-minute rest stop alone does not reset it; two rests together do', () => {
  assert.deepEqual(driverHours(route([[200, 'pickup', 6], [60, 'drop', 0]])).issues, [], '4 h 20 total: fine');
  const long = driverHours(route([[150, 'rest', 25], [150, 'drop', 0]]));
  assert.equal(long.longest, 300); assert.equal(long.issues[0].key, 'aetr.continuous', '25 min is not a 45 min break');
  assert.deepEqual(driverHours(route([[150, 'rest', 25], [5, 'rest', 25], [150, 'drop', 0]])).issues, [], '25 + 25 min of rest add up');
  assert.deepEqual(driverHours(route([[200, 'rest', 45], [200, 'drop', 0]])).issues, [], 'a 45 min break resets the stretch');
  const day = driverHours(route([[250, 'rest', 45], [250, 'rest', 45], [100, 'drop', 0]]));
  assert.equal(day.total, 600); assert.deepEqual(day.issues.map((i) => i.key), ['aetr.daily'], '10 h of driving > 9 h');
  assert.equal(driverHours(route([[260, 'drop', 0]]), { ...DRIVER_RULES, maxContinuous: 240 }).issues[0].key, 'aetr.continuous', 'limits are a setting');
});

test('health items: critical first, each with a count and where to fix it; empty input = nothing to do', () => {
  assert.deepEqual(healthItems({}), []);
  const items = healthItems({ unserved: [{ id: 'p1' }, { id: 'p2' }], noGuide: [{ id: 'g1' }], unpinnedPlaces: [{ id: 'pl1' }], roomIssues: [{ key: 'kidsWithAdult', severity: 'error', roomIds: ['r1'] }, { key: 'x', severity: 'warn', roomIds: ['r2'] }], stale: [] });
  assert.deepEqual(items.map((i) => [i.key, i.sev, i.count]), [['h.unserved', 'bad', 2], ['h.roomError', 'bad', 1], ['h.unpinnedPlace', 'warn', 1], ['h.roomWarn', 'warn', 1], ['h.noGuide', 'warn', 1]]);
  assert.equal(items[0].go, '#/rute'); assert.deepEqual(items[0].ids, ['p1', 'p2']);
});

test('score: 100 when ready, critical problems cost more than warnings, never below 0', () => {
  assert.equal(healthScore([]), 100);
  assert.equal(healthScore([{ sev: 'bad' }, { sev: 'warn' }, { sev: 'warn' }]), 75);
  assert.equal(healthScore(Array.from({ length: 12 }, () => ({ sev: 'bad' }))), 0);
});
