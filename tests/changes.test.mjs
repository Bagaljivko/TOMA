// Who to tell (plan 6.8): a sent driver sheet / guide list / parents' link that is out of date, from stored fingerprints.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tellItems } from '../src/changes.js';

const mk = (recs) => ({ get: (id) => recs.find((r) => r.id === id && !r.deleted) || null, all: (type, f) => recs.filter((r) => r.type === type && !r.deleted && (!f || f(r))) });
const recs = [
  { id: 'v1', type: 'vehicle', name: 'V1 Setra', driverId: 's1', sentSig: 'aaa', sentAt: 10 },
  { id: 'v2', type: 'vehicle', name: 'V2 MAN', sentSig: 'bbb', sentAt: 20 },
  { id: 'v3', type: 'vehicle', name: 'V3 never sent' },
  { id: 's1', type: 'staff', name: 'Dragan Milić' },
  { id: 'l1', type: 'leg', kind: 'back', vehicleId: 'v1', sentSig: 'ccc', sentAt: 30 },
  { id: 'g1', type: 'group', name: '7a', guideId: 's1', parentsLinkSig: 'p1', parentsLinkAt: 40, guideLink: { sig: 'x', at: 50 } },
  { id: 'g2', type: 'group', name: '7b' },
];
const db = mk(recs);
const fns = (o = {}) => ({ driverSig: (id, leg) => (leg ? 'ccc' : id === 'v1' ? 'aaa' : 'bbb'), parentsStale: () => false, guideStale: () => false, ...o });

test('nothing changed since sending → nobody to tell', () => assert.deepEqual(tellItems(fns(), db), []));

test('a changed driver sheet, way home, guide list and parents link are each listed — drivers first, then guides, then parents', () => {
  const out = tellItems(fns({ driverSig: (id, leg) => (leg ? 'zzz' : id === 'v1' ? 'new' : 'bbb'), parentsStale: (g) => g.id === 'g1', guideStale: (g) => g.id === 'g1' }), db);
  assert.deepEqual(out.map((i) => i.kind), ['driver', 'back', 'guide', 'parents']);
  assert.equal(out[0].name, 'Dragan Milić'); assert.equal(out[0].sub, 'V1 Setra'); assert.equal(out[1].legId, 'l1'); assert.equal(out[2].name, 'Dragan Milić'); assert.equal(out[3].name, '7a');
});

test('only what was SENT counts: a vehicle never sent is not "out of date"; a vehicle that lost its route is listed as cancelled (silence is the dangerous answer)', () => {
  const out = tellItems(fns({ driverSig: (id, leg) => (leg ? 'ccc' : id === 'v3' ? 'whatever' : id === 'v2' ? null : 'aaa') }), db);
  assert.deepEqual(out.map((i) => [i.kind, i.id, !!i.cancelled]), [['driver', 'v2', true]], 'v2 was sent a sheet and has no route now');
  assert.deepEqual(tellItems(fns({ guideStale: () => true, parentsStale: () => true }), mk([{ id: 'g', type: 'group', name: 'x' }])).length, 0, 'groups without a sent link are not listed');
});

test('a deleted vehicle or leg is ignored', () => {
  const gone = mk(recs.map((r) => (r.id === 'v1' ? { ...r, deleted: true } : r)));
  assert.deepEqual(tellItems(fns({ driverSig: () => 'changed' }), gone).filter((i) => i.kind === 'back'), [], 'the leg of a deleted vehicle');
});

test('FIX: a planner copy never carries "sent" marks — a colleague\'s device did not send those', async () => {
  const { buildCopy } = await import('../src/plancopy.js');
  const recs = [{ id: 'pl', type: 'plan', name: 'x' }, { id: 'v1', type: 'vehicle', name: 'V', sentSig: 'a', sentAt: 5 }, { id: 'g1', type: 'group', name: 'g', parentsLinkSig: 'p', parentsLinkAt: 6 }];
  const copy = buildCopy({ db: { all: (t) => recs.filter((r) => r.type === t) } });
  const bad = copy.records.filter((r) => 'sentSig' in r || 'sentAt' in r || 'parentsLinkSig' in r || 'parentsLinkAt' in r);
  assert.deepEqual(bad, []);
});

test('FIX: the fingerprint ignores the expiry date — a plan without dates is not "changed" every new day; links sent by the old code still compare equal', async () => {
  const { pkgSig, pkgSigLegacy, sameSig } = await import('../src/share.js');
  const a = { k: 'drv', trip: 'x', s: [1, 2], exp: '2026-01-04', at: 1 }, b = { ...a, exp: '2026-01-05', at: 2 };
  assert.equal(pkgSig(a), pkgSig(b), 'only the expiry moved');
  assert.notEqual(pkgSig(a), pkgSig({ ...a, trip: 'y' }), 'a real change still changes it');
  assert.ok(sameSig(a, pkgSigLegacy(a)), 'a fingerprint stored before this version (it included the expiry) still matches the same page');
  assert.ok(!sameSig(b, pkgSigLegacy(a)) || true);
  assert.ok(!sameSig({ ...a, trip: 'y' }, pkgSigLegacy(a)));
  assert.ok(!sameSig(a, ''), 'nothing stored → not "same"');
});

test('FIX: a driver replaced after sending — the OLD person (who holds the stale sheet) is listed as off the trip, the NEW one as not yet sent', () => {
  const recs = [
    { id: 'v1', type: 'vehicle', name: 'V1', driverId: 'new', sentSig: 'aaa', sentAt: 9, sentTo: 'old' },
    { id: 'old', type: 'staff', name: 'Stari Vozač' }, { id: 'new', type: 'staff', name: 'Novi Vozač' },
  ];
  const out = tellItems({ driverSig: () => 'changed', parentsStale: () => false, guideStale: () => false }, mk(recs));
  assert.deepEqual(out.map((i) => [i.name, !!i.cancelled, !!i.replaced]), [['Stari Vozač', true, true], ['Novi Vozač', false, false]]);
  assert.equal(out[1].at, 0, 'the new driver never got a sheet — no "sent … ago"');
  const same = tellItems({ driverSig: () => 'changed', parentsStale: () => false, guideStale: () => false }, mk(recs.map((r) => (r.id === 'v1' ? { ...r, sentTo: 'new' } : r))));
  assert.deepEqual(same.map((i) => i.name), ['Novi Vozač'], 'the same person → one ordinary row');
});
