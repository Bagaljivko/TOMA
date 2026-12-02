// Devices with an older sample plan get the new sample (photos, guides…) — never at the cost of the planner's edits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { upgradeSeed } from '../src/seedupgrade.js';
import { seedData } from '../src/demo.js';

test('old sample → new sample: unedited replaced, edits kept, deletions respected, new records added', () => {
  const fresh = seedData(new Date(2026, 11, 1));
  const plan = fresh.find((r) => r.type === 'plan'), grp = fresh.find((r) => r.type === 'group'), veh = fresh.find((r) => r.type === 'vehicle'), hotel = fresh.find((r) => r.type === 'hotel');
  const old = new Map([
    [plan.id, { id: plan.id, type: 'plan', name: plan.name, date: plan.date, createdAt: 1, createdBy: 'seed', updatedBy: 'seed' }], // no photo yet
    [grp.id, { id: grp.id, type: 'group', name: 'Moje ime grupe', kind: grp.kind, createdAt: 1, createdBy: 'seed', updatedBy: 'u-planer' }], // edited
    [veh.id, { id: veh.id, type: 'vehicle', deleted: true, createdAt: 1, createdBy: 'seed' }], // deleted here
  ]);
  const { replace, patch, insert } = upgradeSeed(old, fresh);
  assert.equal(replace.find((r) => r.id === plan.id).photo, plan.photo, 'unedited plan gets the photo');
  assert.equal(replace.find((r) => r.id === plan.id).createdAt, 1, 'keeps its creation time');
  const p = patch.find(([id]) => id === grp.id);
  assert.ok(p && p[1].photo && p[1].code && !('name' in p[1]), 'edited group: new fields only, the planner\'s name stays');
  assert.equal(p[2], 'u-planer', 'attribution kept');
  assert.ok(!replace.some((r) => r.id === veh.id) && !patch.some(([id]) => id === veh.id) && !insert.some((r) => r.id === veh.id), 'deleted stays deleted');
  assert.ok(insert.some((r) => r.id === hotel.id) && insert.some((r) => r.type === 'staff'), 'new sample records added');
});

test('an edited sample record whose photo file the app no longer ships gets the new photo; its other edits stay (the trip photo went missing after Optimizuj)', () => {
  const fresh = seedData(new Date(2026, 11, 1));
  const plan = fresh.find((r) => r.type === 'plan'), hotels = fresh.filter((r) => r.type === 'hotel'), grp = fresh.find((r) => r.type === 'group' && r.photo);
  const old = new Map([
    [plan.id, { ...plan, photo: 'img/places/zlatibor-road.jpg', optimizedAt: 123, updatedBy: 'u-planer' }], // old sample photo (file deleted), edited by Optimizuj
    [hotels[0].id, { ...hotels[0], photo: 'data:image/jpeg;base64,AAAA', name: 'Moj hotel', updatedBy: 'u-planer' }], // the planner's own photo
    [hotels[1].id, { ...hotels[1], photo: 'img/places/borova-kosa.jpg', updatedBy: 'seed' }], // never edited
    [grp.id, { ...grp, name: 'Moja grupa', updatedBy: 'u-planer' }], // edited, photo still shipped
  ]);
  const { replace, patch } = upgradeSeed(old, fresh);
  const p = patch.find(([id]) => id === plan.id);
  assert.equal(p?.[1].photo, plan.photo, 'edited trip: missing photo replaced by the new one');
  assert.ok(!('optimizedAt' in p[1]) && !('name' in p[1]), 'nothing else touched');
  assert.ok(!patch.some(([id, add]) => id === hotels[0].id && 'photo' in add), 'the planner\'s own photo is kept');
  assert.equal(replace.find((r) => r.id === hotels[1].id).photo, hotels[1].photo, 'unedited record replaced as before');
  assert.ok(!patch.some(([id, add]) => id === grp.id && 'photo' in add), 'a photo that still exists is kept');
});
