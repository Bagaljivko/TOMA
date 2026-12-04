// Save as template (N7): the planner copy without travelers. A template must hold no passenger, payment, health,
// guardian, sent-mark or guide-link data — checked against a sample plan with every kind of sensitive data present.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seedData } from '../src/demo.js';
import { buildTemplate, homePlaceIds, buildCopy, packCopy, readCopy } from '../src/plancopy.js';

const S = { guardian: 'ČuvarImeXQ', gPhone: '+381 69 111 2233', health: 'ZdravljeTajnaXQ', doc: 'DOCNO-XQ-77', birth: '2012-03-04', payNote: 'UplataNapomenaXQ', callNote: 'BeleškaPozivXQ', contact: 'KontaktOsobaXQ', cPhone: '+381 60 999 8877', guide: 'GUIDEKEYXQ', price: 48500 };
function sensitive() {
  const recs = seedData(new Date(2026, 11, 1)).map((r) => ({ ...r, rev: 'r1', createdBy: 'ana', updatedAt: 1 }));
  const pax = recs.find((r) => r.type === 'passenger');
  Object.assign(pax, { guardianName: S.guardian, guardianPhone: S.gPhone, health: S.health, docNo: S.doc, birthDate: S.birth, price: S.price, cancelled: '2026-11-01', kept: 10 });
  const grp = recs.find((r) => r.type === 'group');
  Object.assign(grp, { contact: S.contact, contactPhone: S.cPhone, price: S.price, rates: [{ date: '2026-10-01', amount: 100 }], guideLink: { file: 'f1', key: S.guide, at: 1 }, parentsLinkSig: 'sigP', parentsLinkAt: 5 });
  const veh = recs.find((r) => r.type === 'vehicle');
  Object.assign(veh, { sentSig: 'sigV', sentAt: 3, sentTo: 'stf_x', sentOld: ['stf_y'], lockPax: true, lockOrder: true });
  const hot = recs.find((r) => r.type === 'hotel');
  Object.assign(hot, { allotStatus: 'confirmed', optionUntil: '2026-12-01' });
  recs.push({ id: 'pay_1', type: 'payment', paxId: pax.id, groupId: grp.id, kind: 'in', amount: 777, note: S.payNote });
  recs.push({ id: 'not_1', type: 'note', kind: 'call', text: S.callNote, groupId: grp.id }, { id: 'tsk_1', type: 'task', title: S.callNote });
  recs.push({ id: 'leg_b_1', type: 'leg', kind: 'back', vehicleId: veh.id, paxOf: veh.id, start: '15:00', stops: [], sentSig: 'x' }, { id: 'leg_t_1', type: 'leg', kind: 'trip', date: '2026-12-12', name: 'Izlet', groupIds: [grp.id] });
  recs.push({ id: 'cfg_gemini', type: 'config', key: 'AIza-secret' }, { id: 'imp_x', type: 'import', file: 'spisak-ucenika.xlsx' });
  return recs;
}
const dbOf = (recs) => ({ all: (type) => recs.filter((r) => r.type === type && !r.deleted) });

test('a template holds no passenger, payment, health, guardian, document, sent-mark or guide-link data', async () => {
  const t = buildTemplate({ from: 'Ana', db: dbOf(sensitive()) });
  const types = new Set(t.records.map((r) => r.type));
  for (const ty of ['passenger', 'payment', 'note', 'task', 'leg', 'config', 'import']) assert.ok(!types.has(ty), `no ${ty}`);
  const json = JSON.stringify(t);
  for (const [k, v] of Object.entries(S)) assert.ok(!json.includes(String(v)), `${k} must not be in the template`);
  for (const k of ['guideLink', 'sentSig', 'sentAt', 'sentTo', 'sentOld', 'parentsLinkSig', 'parentsLinkAt', 'lockPax', 'lockOrder', 'allotStatus', 'optionUntil', 'rates', 'contactPhone', 'birthDate', 'guardianName', 'health', 'docNo', 'AIza-secret', '2026-12-11', '2026-12-13']) assert.ok(!json.includes(`"${k}"`) && !json.includes(k), `${k} gone`);
  assert.equal(t.tpl, 1);
});

test('a template keeps the structure to start the next trip from', () => {
  const t = buildTemplate({ db: dbOf(sensitive()) }), by = (ty) => t.records.filter((r) => r.type === ty);
  const plan = by('plan')[0];
  assert.equal(plan.name, 'Zlatibor — zimski vikend'); assert.equal(plan.agency, 'Super Tours d.o.o. — SUPER KAMP, Beograd'); assert.ok(!plan.date && !plan.returnDate && !plan.optimizedAt, 'dates cleared');
  assert.equal(by('group').length, 5); assert.ok(by('group').every((g) => g.name && g.kind && !g.contact && !g.price));
  assert.equal(by('vehicle').length, 6); assert.equal(by('staff').length, 11); assert.equal(by('hotel').length, 2); assert.equal(by('roomType').length, 7); assert.ok(by('room').length > 50);
  assert.equal(by('place').length, 6); assert.equal(by('route').length, 3); assert.equal(by('rule').length, 9);
  const ids = new Set(t.records.map((r) => r.id));
  for (const r of by('route')) for (const s of r.stops) assert.ok(ids.has(s.ref), 'route stop resolves');
  for (const g of by('group')) assert.ok(!g.hotelId || ids.has(g.hotelId));
});

test('a file that calls itself a template but carries travelers is refused; stale fields are scrubbed silently', async () => {
  const forged = buildCopy({ from: 'x', db: dbOf(sensitive()) }); forged.tpl = 1; // a FULL copy relabelled as a template
  await assert.rejects(readCopy(await packCopy(forged)), { code: 'bad' });
  const legacy = buildTemplate({ db: dbOf(sensitive()) }); legacy.records.find((r) => r.type === 'group').contact = S.contact; legacy.records.find((r) => r.type === 'group').price = 5;
  const back = await readCopy(await packCopy(legacy));
  assert.equal(back.template, true); assert.ok(!JSON.stringify(back.records).includes(S.contact));
  const plain = await readCopy(await packCopy(buildCopy({ db: dbOf(sensitive()) })));
  assert.equal(plain.template, false); assert.equal(plain.counts.passenger, 120, 'an ordinary copy still carries everything');
});

test('homes and names: places used only by individual / family groups are left out with the stops that use them; those groups are renamed; no id of a dropped record is left', () => {
  const recs = sensitive(), homes = homePlaceIds(recs);
  assert.ok(homes.has('plc_nis') && homes.has('plc_zemun') && !homes.has('plc_ns_skola'), [...homes].join());
  const t = buildTemplate({ db: dbOf(recs) });
  assert.ok(!t.records.some((r) => homes.has(r.id)), 'home places gone');
  for (const r of t.records.filter((x) => x.type === 'route')) assert.ok(r.stops.every((s) => !homes.has(s.ref)) && r.stops.length);
  const names = t.records.filter((r) => r.type === 'group').map((g) => g.name);
  assert.ok(!names.some((n) => /Individualni|Porodični/.test(n)) && names.some((n) => /Vuk Karadžić/.test(n)), names.join('|'));
  assert.ok(t.records.every((r) => !('photo' in r) || r.type !== 'group'), 'no group photo');
  const dropped = new Set(recs.filter((r) => ['passenger', 'payment', 'note', 'task', 'leg'].includes(r.type)).map((r) => r.id));
  const json = JSON.stringify(t.records); for (const id of dropped) assert.ok(!json.includes(`"${id}"`), id + ' left behind');
});

test('options: group names can be cleared, staff phones can be kept', () => {
  const recs = sensitive();
  const a = buildTemplate({ db: dbOf(recs) }), b = buildTemplate({ db: dbOf(recs), keepGroupNames: false, clearStaffPhones: false });
  assert.ok(a.records.filter((r) => r.type === 'staff').every((s) => !s.phone && !s.email && !s.photo));
  assert.ok(b.records.filter((r) => r.type === 'staff').some((s) => s.phone));
  assert.ok(!b.records.filter((r) => r.type === 'group').some((g) => /Vuk Karadžić/.test(g.name)));
});

test('QA: a stop a school also uses stays; the road shape of a dropped stop goes; a route with no pickup left is not kept', () => {
  const recs = sensitive();
  recs.find((r) => r.type === 'passenger' && r.groupId === 'grp_ind').pickupId = 'plc_ns_skola'; // one individual traveler at the school's public stop
  assert.ok(!homePlaceIds(recs).has('plc_ns_skola'), 'shared stop is not a home');
  const t = buildTemplate({ db: dbOf(recs) }), routes = t.records.filter((r) => r.type === 'route');
  assert.ok(routes.find((r) => r.id === 'rte_1').stops.some((s) => s.ref === 'plc_ns_skola'), 'school stop kept');
  assert.ok(routes.every((r) => r.stops.some((s) => s.kind === 'pickup')), 'every kept route has a pickup stop');
  const homes = homePlaceIds(recs), orig = recs.filter((r) => r.type === 'route');
  for (const r of routes) { const o = orig.find((x) => x.id === r.id); r.stops.forEach((s) => { const i = o.stops.findIndex((x) => x.ref === s.ref); if (i > 0 && homes.has(o.stops[i - 1].ref)) assert.deepEqual(s.via, [], `${r.id}/${s.ref}: no road from a dropped stop`); }); }
});
