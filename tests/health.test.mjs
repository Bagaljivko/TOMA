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

test('driver hours: 4 h 30 of driving needs a 45-minute break; a 25-minute rest stop alone does not reset it', () => {
  assert.deepEqual(driverHours(route([[200, 'pickup', 6], [60, 'drop', 0]])).issues, [], '4 h 20 total: fine');
  const long = driverHours(route([[150, 'rest', 25], [150, 'drop', 0]]));
  assert.equal(long.longest, 300); assert.equal(long.issues[0].key, 'aetr.continuous', '25 min is not a 45 min break');
  assert.deepEqual(driverHours(route([[200, 'rest', 45], [200, 'drop', 0]])).issues, [], 'a 45 min break resets the stretch');
  const day = driverHours(route([[250, 'rest', 45], [250, 'rest', 45], [100, 'drop', 0]]));
  assert.equal(day.total, 600); assert.deepEqual(day.issues.map((i) => i.key), ['aetr.daily'], '10 h of driving > 9 h');
  assert.equal(driverHours(route([[260, 'drop', 0]]), { ...DRIVER_RULES, maxContinuous: 240 }).issues[0].key, 'aetr.continuous', 'limits are a setting');
});

test('AETR split break: 15 min first, then 30 min, counts as the 45-minute break; 25 + 25 or 30 then 15 does not', () => {
  assert.deepEqual(driverHours(route([[150, 'rest', 15], [5, 'rest', 30], [150, 'drop', 0]])).issues, [], '15 then 30 = a break');
  assert.equal(driverHours(route([[150, 'rest', 25], [5, 'rest', 25], [150, 'drop', 0]])).issues[0]?.key, 'aetr.continuous', '25 + 25 is not a split break');
  assert.equal(driverHours(route([[150, 'rest', 30], [5, 'rest', 15], [150, 'drop', 0]])).issues[0]?.key, 'aetr.continuous', '30 then 15: wrong order');
  assert.equal(driverHours(route([[150, 'pickup', 10], [5, 'rest', 40], [150, 'drop', 0]])).issues[0]?.key, 'aetr.continuous', 'under 15 min is not part of a break');
});

test('AETR daily driving: over 9 h is a warning (10 h allowed twice a week), over 10 h is critical; Trip Health splits them', () => {
  const d = (min) => driverHours(route([[min / 3, 'rest', 45], [min / 3, 'rest', 45], [min / 3, 'drop', 0]])).issues.filter((i) => i.key.startsWith('aetr.daily'));
  assert.deepEqual(d(510), []);
  assert.deepEqual(d(570).map((i) => [i.key, i.sev]), [['aetr.daily', 'warn']]);
  assert.deepEqual(d(630).map((i) => [i.key, i.sev]), [['aetr.daily', 'bad']]);
  const items = healthItems({ driver: [{ vehicleId: 'v1', key: 'aetr.continuous', sev: 'bad' }, { vehicleId: 'v2', key: 'aetr.daily', sev: 'warn' }] });
  assert.deepEqual(items.map((i) => [i.key, i.sev, i.ids]), [['h.driver', 'bad', ['v1']], ['h.driverLong', 'warn', ['v2']]]);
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

test('travelers without a room are a warning, right after the critical ones; missing documents / parents\' phones only once the trip uses those fields', async () => {
  const items = healthItems({ unserved: [{ id: 'p1' }], noRoom: [{ id: 'p2' }, { id: 'p3' }], noGuide: [{ id: 'g1' }] });
  assert.deepEqual(items.map((i) => [i.key, i.count, i.go]), [['h.unserved', 1, '#/rute'], ['h.noRoom', 2, '#/sobe?a=1'], ['h.noGuide', 1, '#/grupe']]);
  const { healthInput } = await import('../src/health.js');
  const M = { planSummary: () => ({ unserved: [], routes: [] }), occupancy: () => ({ unassigned: [], byRoom: new Map() }), roomChecks: () => ({ issues: [] }), unservedReason: () => '' };
  const pax = (list) => ({ all: (ty, f = () => true) => (ty === 'passenger' ? list : []).filter(f), get: () => null, M });
  const none = healthInput(pax([{ id: 'a', age: 10 }, { id: 'b', age: 40 }]));
  assert.equal(none.missingDocs.length + none.minorsNoParentPhone.length, 0, 'fields not used yet: nothing flagged');
  const some = healthInput(pax([{ id: 'a', age: 10, docNo: 'X1', birthDate: '2016-01-01', guardianPhone: '+381 64 1' }, { id: 'b', age: 9 }, { id: 'c', age: 40, docNo: 'X2' }]));
  assert.deepEqual(some.missingDocs.map((x) => x.id), ['b', 'c'], 'missing document number or date of birth');
  assert.deepEqual(some.minorsNoParentPhone.map((x) => x.id), ['b'], 'only minors');
});
