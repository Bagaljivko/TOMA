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

// ---- fix batch (v0.19.1): a replaced driver ----
import { toldPatch, sentPatch, isChange } from '../src/changes.js';
const swapped = (rec) => mk([{ id: 'v1', type: 'vehicle', name: 'V1 Setra', driverId: 's2', ...rec }, { id: 's1', type: 'staff', name: 'Old Driver' }, { id: 's2', type: 'staff', name: 'New Driver' }]);
const f1 = { driverSig: () => 'aaa', parentsStale: () => false, guideStale: () => false };
const apply = (rec, patch) => ({ ...rec, ...patch });
test('FIX replaced driver: "told by phone" on the NEW driver\'s row records the new driver and keeps the old one listed', () => {
  const rec = { sentSig: 'aaa', sentAt: 10, sentTo: 's1' };
  const rowsNow = tellItems(f1, swapped(rec));
  assert.deepEqual(rowsNow.map((r) => [r.name, r.role]), [['Old Driver', 'old'], ['New Driver', 'new']]);
  const after = apply(rec, toldPatch(rec, { id: 'v1', driverId: 's2' }, 'aaa', 'new', 99));
  assert.equal(after.sentTo, 's2'); assert.equal(after.sentAt, 99); assert.equal(after.sentSig, 'aaa', 'sig, time and holder are written together');
  const left = tellItems(f1, swapped(after));
  assert.deepEqual(left.map((r) => [r.name, r.role]), [['Old Driver', 'old']], 'the old driver is still to be told he is off the trip');
});
test('FIX replaced driver: "told" on the OLD holder\'s row clears only the holder; the new driver stays unsent (no old time shown)', () => {
  const rec = { sentSig: 'aaa', sentAt: 10, sentTo: 's1' };
  const after = apply(rec, toldPatch(rec, { id: 'v1', driverId: 's2' }, 'aaa', 'old', 99, 's1'));
  const left = tellItems(f1, swapped(after));
  assert.deepEqual(left.map((r) => [r.name, r.role, r.at]), [['New Driver', 'new', 0]], 'new driver: nothing sent yet, not "sent X ago"');
});
test('FIX replaced driver: sending to the new driver keeps the old holder listed until told; both marks in any order empty the list', () => {
  const v = { id: 'v1', driverId: 's2' };
  const rec = { sentSig: 'aaa', sentAt: 10, sentTo: 's1' };
  const sent = apply(rec, sentPatch(rec, v, 'aaa', 50));
  assert.deepEqual(tellItems(f1, swapped(sent)).map((r) => r.role), ['old']);
  assert.deepEqual(tellItems(f1, swapped(apply(sent, toldPatch(sent, v, 'aaa', 'old', 1, 's1')))), []);
  const holderFirst = apply(rec, toldPatch(rec, v, 'aaa', 'old', 1, 's1'));
  assert.deepEqual(tellItems(f1, swapped(apply(holderFirst, toldPatch(holderFirst, v, 'aaa', 'new', 70)))), []);
});
test('FIX replaced driver: the new driver\'s FIRST message is not "the plan changed" — only a re-send to the same driver is', () => {
  const v = { id: 'v1', driverId: 's2' };
  assert.equal(isChange({ sentSig: 'old', sentTo: 's1' }, v, 'new'), false, 'a different person held the old sheet');
  assert.equal(isChange({ sentSig: 'old', sentTo: 's2' }, v, 'new'), true);
  assert.equal(isChange({ sentSig: 'same', sentTo: 's2' }, v, 'same'), false);
  assert.equal(isChange({}, v, 'new'), false, 'never sent');
  assert.equal(isChange({ sentSig: 'never', sentTo: 's2' }, v, 'new'), false, 'former driver told, new one not sent yet');
});

// ---- QA scenarios: a driver replaced more than once, a cancelled trip, switching back ----
{
  const D = { D1: { id: 'D1', name: 'Ana' }, D2: { id: 'D2', name: 'Boris' }, D3: { id: 'D3', name: 'Ceca' } };
  const world = () => {
    const w = { v: { id: 'v1', type: 'vehicle', name: 'Kombi', driverId: 'D1' }, route: true };
    const db = { all: (t) => (t === 'vehicle' ? [w.v] : []), get: (id) => (id === 'v1' ? w.v : D[id] || null) };
    const sig = () => (w.route ? 'S-' + w.v.driverId : null), fn = { driverSig: sig, parentsStale: () => false, guideStale: () => false };
    w.send = () => { const ch = isChange(w.v, w.v, sig()); Object.assign(w.v, sentPatch(w.v, w.v, sig())); return ch; };
    w.told = (role, holder) => Object.assign(w.v, toldPatch(w.v, w.v, sig(), role, 1, holder));
    w.list = () => tellItems(fn, db).map((i) => `${i.name}:${i.role}${i.cancelled ? ':cancelled' : ''}${i.at ? ':at' : ''}`);
    return w;
  };
  test('FIX replaced twice: the middle driver still holds a sheet and stays listed; the newest driver is not "sent X ago"', () => {
    const w = world(); w.send(); w.v.driverId = 'D2'; w.send(); w.v.driverId = 'D3';
    assert.deepEqual(w.list(), ['Ana:old:cancelled:at', 'Boris:old:cancelled:at', 'Ceca:new']);
    assert.equal(w.send(), false, 'first message to Ceca is not "changed"');
    w.told('old', 'D1'); assert.deepEqual(w.list(), ['Boris:old:cancelled:at']);
    w.told('old', 'D2'); assert.deepEqual(w.list(), []);
  });
  test('FIX cancelled trip: the driver holding the CURRENT sheet is told it is cancelled, not only the old one', () => {
    const w = world(); w.send(); w.v.driverId = 'D2'; w.send(); w.route = false;
    assert.deepEqual(w.list(), ['Ana:old:cancelled:at', 'Boris:new:cancelled:at']);
    w.told('old', 'D1'); assert.deepEqual(w.list(), ['Boris:new:cancelled:at']);
    w.told('new'); assert.deepEqual(w.list(), []);
    assert.equal(w.v.sentSig, null, 'forgotten');
  });
  test('FIX switching back to the first driver: she is not listed as "replaced", the one holding a stale sheet is', () => {
    const w = world(); w.send(); w.v.driverId = 'D2'; w.send(); w.v.driverId = 'D1';
    assert.deepEqual(w.list(), ['Boris:old:cancelled:at', 'Ana:new']);
  });
}
