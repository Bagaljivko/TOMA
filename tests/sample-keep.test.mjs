// SM D7: keeping a sample trip as the person's own (the pure conversion).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planKeep, ownBrandOf, BRAND_CLEAR } from '../src/samplekeep.js';

let n = 0; const idFor = (type) => `${type.slice(0, 3)}_new${++n}`;
const recs = () => [
  { id: 'pln_z', type: 'plan', sample: true, name: 'Zlatibor', trip: 1, order: 900, agency: 'Super Tours d.o.o.', agencyLogo: 'data:x', agencyColor: 'blue', agencyHex: '#0E76BC', agencyLogoHd: 'img/brand/sk.png', agencyContact: 'Tel 011' },
  { id: 'grp_1', type: 'group', sample: true, planId: 'pln_z', name: 'VIII razred', guideId: 'sta_1', contactId: 'con_1' },
  { id: 'pax_1', type: 'passenger', sample: true, planId: 'pln_z', groupId: 'grp_1', firstName: 'Ana', roomId: 'rm_1' },
  { id: 'rm_1', type: 'room', sample: true, planId: 'pln_z', hotelId: 'htl_1', typeId: 'rty_1' },
  { id: 'htl_1', type: 'hotel', sample: true, planId: 'pln_z' }, { id: 'rty_1', type: 'roomType', sample: true, planId: 'pln_z', hotelId: 'htl_1' },
  { id: 'sta_1', type: 'staff', sample: true, planId: 'pln_z', name: 'Vodič' },
  { id: 'rte_1', type: 'route', sample: true, planId: 'pln_z', stops: [{ ref: 'grp_1', at: '08:00' }, { ref: 'plc_1' }] }, { id: 'plc_1', type: 'place', sample: true, planId: 'pln_z' },
  { id: 'con_1', type: 'contact', sample: true, name: 'Kontakt' }, { id: 'con_2', type: 'contact', sample: true, name: 'Drugi' },
  { id: 'pln_k', type: 'plan', sample: true, name: 'Kopaonik', trip: 1, order: 902 }, { id: 'grp_k', type: 'group', sample: true, planId: 'pln_k' },
  { id: 'pax_dead', type: 'passenger', sample: true, deleted: true },
];
const ownerOf = (all) => (r) => r.planId || (r.groupId && all.find((x) => x.id === r.groupId)?.planId) || '';

test('D7: the trip and everything inside it get new ids, lose `sample`, and every link points at the new ids', () => {
  const all = recs(), r = planKeep({ records: all, tripId: 'pln_z', ownerOf: ownerOf(all), idFor });
  const ids = r.out.map((x) => x.id);
  assert.ok(ids.every((id) => /_new\d+$/.test(id)) && new Set(ids).size === ids.length, 'all new, all different');
  assert.ok(r.out.every((x) => x.sample === undefined && !('rev' in x) && !('createdBy' in x)), 'no sample flag, no old stamps');
  const by = (type) => r.out.find((x) => x.type === type), plan = by('plan'), grp = by('group'), pax = by('passenger'), room = by('room');
  assert.equal(grp.planId, plan.id); assert.equal(pax.groupId, grp.id); assert.equal(pax.roomId, room.id); assert.equal(room.hotelId, by('hotel').id); assert.equal(room.typeId, by('roomType').id);
  assert.equal(grp.guideId, by('staff').id, 'a link to a staff record is rewritten');
  assert.equal(by('route').stops[0].ref, grp.id, 'a link inside a list of objects is rewritten'); assert.equal(by('route').stops[1].ref, by('place').id);
  assert.ok(!JSON.stringify(r.out).includes('pln_z') && !JSON.stringify(r.out).includes('grp_1'), 'no old id is left anywhere');
});

test('D7: the other sample trip is untouched; an agency-wide record the trip names comes along, one it does not name stays sample; tombstones are taken in for removal', () => {
  const all = recs(), r = planKeep({ records: all, tripId: 'pln_z', ownerOf: ownerOf(all), idFor });
  assert.ok(!r.removed.includes('pln_k') && !r.removed.includes('grp_k'), 'Kopaonik is not taken');
  assert.ok(r.removed.includes('con_1') && !r.removed.includes('con_2'), 'the named contact comes along, the other stays');
  assert.ok(r.out.some((x) => x.type === 'contact' && x.name === 'Kontakt'));
  assert.ok(r.removed.includes('pax_dead'), 'the tombstone of a deleted sample record goes too');
});

test('D7: the sample agency\'s branding is cleared and the person\'s own agency name and logo are used (empty when there is none): a kept trip never prints as the sample', () => {
  const all = recs();
  const mine = planKeep({ records: all, tripId: 'pln_z', ownerOf: ownerOf(all), idFor, ownBrand: ownBrandOf([{ id: 'p', agency: 'Moja agencija', agencyLogo: 'data:mine', agencyColor: 'green' }, { id: 'q', sample: true, agency: 'Super' }]) }).out.find((x) => x.type === 'plan');
  assert.equal(mine.agency, 'Moja agencija'); assert.equal(mine.agencyLogo, 'data:mine'); assert.equal(mine.agencyColor, 'green');
  for (const k of BRAND_CLEAR) assert.equal(mine[k], '', k);
  const none = planKeep({ records: all, tripId: 'pln_z', ownerOf: ownerOf(all), idFor, ownBrand: ownBrandOf([{ id: 'q', sample: true, agency: 'Super' }]) }).out.find((x) => x.type === 'plan');
  assert.equal(none.agency, ''); assert.equal(none.agencyLogo, ''); assert.equal(none.trip, 1);
});
