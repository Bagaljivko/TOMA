// The hotel catalogue is agency-wide: no trip, never in a plan copy or a template, a trip hotel's link to it is not copied, and old builds cannot give it to the home trip.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { UNSCOPED, ownerOf } from '../src/trips.js';
import { COPY_TYPES, TEMPLATE_DROP_TYPES, buildCopy } from '../src/plancopy.js';
import { SCHEMA } from '../src/schema.js';
import { seedAll } from '../src/demo.js';

test('hotelcat is unscoped (like a contact), not copied with a trip, dropped from templates', () => {
  assert.ok(UNSCOPED.includes('hotelcat')); assert.ok(!COPY_TYPES.includes('hotelcat')); assert.ok(TEMPLATE_DROP_TYPES.includes('hotelcat'));
  assert.equal(ownerOf({ type: 'hotelcat', id: 'hc_1', planId: 'agency' }, { live: new Set(['p1']), hidden: new Set(), get: () => null, home: { id: 'p1' } }), '');
});
test('a copy of a trip carries no catalogue record and no catalogId on its hotels', () => {
  const recs = [{ id: 'p1', type: 'plan', name: 'T' }, { id: 'h1', type: 'hotel', planId: 'p1', name: 'Hotel A', catalogId: 'hc_1' }, { id: 'hc_1', type: 'hotelcat', planId: 'agency', name: 'Hotel A', notes: 'secret', contact: 'Nenad' }];
  const c = buildCopy({ db: { all: (t) => recs.filter((r) => r.type === t) } }), json = JSON.stringify(c.records);
  assert.ok(!c.records.some((r) => r.type === 'hotelcat')); assert.ok(!json.includes('catalogId') && !json.includes('secret') && !json.includes('Nenad'));
});
test('the schema knows the catalogue and a trip hotel may point at it; the sample has a catalogue under planId "agency"', () => {
  assert.ok(SCHEMA.hotelcat.name.required && SCHEMA.hotel.catalogId.to === 'hotelcat' && !('catalogId' in (SCHEMA.group || {})));
  const cat = seedAll().filter((r) => r.type === 'hotelcat'); assert.ok(cat.length >= 10 && cat.every((c) => c.planId === 'agency' && !c.phone && !c.email && !c.contact && !c.notes));
});
