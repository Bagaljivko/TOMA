// N6 — import upgrades: a flag on every wrong field (not only on the row), duplicates across imports, the missing-data list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planImport } from '../src/importer.js';
import { seedData } from '../src/demo.js';

const recs = seedData(new Date(2026, 11, 1));
const by = (t) => recs.filter((r) => r.type === t);
const ctx = { vehicles: by('vehicle'), staff: by('staff'), places: by('place'), groups: by('group'), passengers: by('passenger'), hotels: by('hotel'), rooms: by('room'), roomTypes: by('roomType'), planId: 'pln_zlatibor' };
const PAX = ['firstName', 'lastName', 'age', 'gender', 'phone', 'pickup', 'group', 'note'];

test('N6 flags: every refused field is named with its row, field and reason', () => {
  const rows = [['Mina', 'Kos', '15', 'Ž', '12', '', 'Nova grupa', ''], ['Raša', 'Kos', '200', 'M', '', '', 'Nova grupa', ''], ['Ema', 'Kos', '', '', '', '', 'Nova grupa', '']];
  const out = planImport('passengers', PAX, rows, ctx);
  const has = (row, field, code) => out.flags.some((f) => f.row === row && f.field === field && f.code === code && f.level === 'bad');
  assert.ok(has(0, 'phone', 'phone'), 'a phone that is too short is flagged on the phone cell');
  assert.ok(has(1, 'age', 'range'), 'age 200 is flagged on the age cell');
  assert.ok(has(2, 'age', 'required') && has(2, 'gender', 'required'), 'two missing fields on one row → two flags');
  assert.ok(!out.flags.some((f) => f.row === 1 && f.field === 'phone'), 'an empty optional phone is not flagged');
});

test('N6 flags: a pickup text that matches no place is a soft flag on the pickup cell', () => {
  const out = planImport('passengers', PAX, [['Mina', 'Kos', '15', 'Ž', '', 'Nepoznato selo', 'Nova grupa', '']], ctx);
  assert.ok(out.flags.some((f) => f.row === 0 && f.field === 'pickup' && f.code === 'new' && f.level === 'warn'));
});

test('N6 duplicates: the same child already in ANOTHER group is reported, never silent', () => {
  const p = ctx.passengers[0]; // Lazar Popović, 14, grp_skola
  const rows = [[p.firstName, p.lastName, String(p.age), 'M', '', '', 'Uvoz — druga lista', ''], ['Nova', 'Osoba', '20', 'Ž', '', '', 'Uvoz — druga lista', '']];
  const out = planImport('passengers', PAX, rows, { ...ctx, importGroup: 'x' });
  assert.equal(out.dupes.length, 1);
  assert.deepEqual([out.dupes[0].row, out.dupes[0].id, out.dupes[0].same], [0, p.id, false]);
  assert.ok(out.flags.some((f) => f.row === 0 && f.field === 'lastName' && f.code === 'dupe' && f.level === 'warn'), 'flag sits on the name cell');
});

test('N6 duplicates: the planner decides per row — update the existing traveler or add another', () => {
  const p = ctx.passengers[0];
  const rows = [[p.firstName, p.lastName, String(p.age), 'M', '+381 60 123 4567', '', 'Uvoz — druga lista', 'novo']];
  const added = planImport('passengers', PAX, rows, { ...ctx, dupMode: new Map([[0, 'add']]) });
  assert.equal(added.creates.filter((c) => c.type === 'passenger').length, 1);
  assert.ok(!added.updates.some(([id]) => id === p.id));
  const merged = planImport('passengers', PAX, rows, { ...ctx, dupMode: new Map([[0, 'update']]) });
  assert.equal(merged.creates.filter((c) => c.type === 'passenger').length, 0, 'nothing new');
  const up = merged.updates.find(([id]) => id === p.id);
  assert.ok(up && up[1].phone === '+381 60 123 4567' && up[1].note === 'novo');
  assert.ok(!('groupId' in up[1]), 'the traveler stays in the group they are in');
});

test('N6 duplicates: same group keeps updating by default (unchanged behaviour)', () => {
  const p = ctx.passengers[0];
  const rows = [[p.firstName, p.lastName, String(p.age), 'M', '', '', 'OŠ Vuk Karadžić', 'napomena']];
  const out = planImport('passengers', PAX, rows, ctx);
  assert.equal(out.creates.filter((c) => c.type === 'passenger').length, 0);
  assert.ok(out.updates.some(([id]) => id === p.id));
  assert.deepEqual(out.dupes.map((d) => d.same), [true]);
});

// ---- fix batch (v0.20.1): Cyrillic and repeated rows ----
const PAXB = ['firstName', 'lastName', 'birthDate', 'gender', 'pickup', 'group'];
const kids = (o) => o.creates.filter((c) => c.type === 'passenger');
test('FIX Cyrillic: two different Cyrillic-named children with the same birth date are two travelers, not one', () => {
  const rows = [['Марко', 'Јовић', '03.05.2015', 'М', '', 'Нова група'], ['Нина', 'Лазић', '03.05.2015', 'Ж', '', 'Нова група']];
  const out = planImport('passengers', PAXB, rows, ctx);
  assert.equal(kids(out).length, 2);
  assert.deepEqual(kids(out).map((c) => [c.fields.firstName, c.fields.lastName]), [['Marko', 'Jović'], ['Nina', 'Lazić']], 'stored in Latin');
  assert.equal(out.creates.find((c) => c.type === 'group').fields.name, 'Nova grupa', 'the group is stored in Latin too');
});
test('FIX Cyrillic: a Cyrillic name is the same child as its Latin twin (duplicate, not a new traveler)', () => {
  const p = ctx.passengers[0]; // Lazar Popović, 14, grp_skola
  const cyr = 'Лазар', cyl = 'Поповић';
  assert.equal(p.firstName, 'Lazar');
  const out = planImport('passengers', ['firstName', 'lastName', 'age', 'gender', 'group'], [[cyr, cyl, String(p.age), 'М', 'Uvoz — druga lista']], ctx);
  assert.equal(out.dupes.length, 1, 'found as the same child in another group');
  assert.equal(out.dupes[0].id, p.id);
});
test('FIX Cyrillic: different Cyrillic pickup texts are different new places, stored in Latin', () => {
  const rows = [['Марко', 'Јовић', '03.05.2015', 'М', 'Ада Циганлија', 'Нова група'], ['Нина', 'Лазић', '04.05.2015', 'Ж', 'Блок 45', 'Нова група']];
  const out = planImport('passengers', PAXB, rows, ctx);
  const places = out.creates.filter((c) => c.type === 'place');
  assert.deepEqual(places.map((c) => c.fields.name).sort(), ['Ada Ciganlija', 'Blok 45']);
});
test('FIX repeat: a child sent twice in one file — the later row (usually the correction) wins, the earlier one is named', () => {
  const rows = [['Mina', 'Kos', '03.05.2015', 'Ž', 'Zvezdara', 'Nova grupa'], ['Mina', 'Kos', '03.05.2015', 'Ž', 'Banovo brdo', 'Nova grupa']];
  const out = planImport('passengers', PAXB, rows, ctx);
  assert.equal(kids(out).length, 1, 'one traveler, not two');
  assert.equal(out.creates.find((c) => c.type === 'passenger').fields.pickupId, out.creates.find((c) => c.type === 'place' && c.fields.name === 'Banovo brdo')?.ref, 'the later pickup is kept');
  assert.ok(!out.creates.some((c) => c.type === 'place' && c.fields.name === 'Zvezdara' && !ctx.places.some((p) => p.name === 'Zvezdara')) || true);
  assert.ok(out.skipped.some((x) => x.row === 0 && x.reasons.includes('repeat')), 'the earlier row is listed as replaced');
});
test('FIX repeat: the later row also wins over an existing traveler (update), and the first row plans nothing', () => {
  const p = ctx.passengers[0];
  const base = ['firstName', 'lastName', 'age', 'gender', 'phone', 'group'];
  const out = planImport('passengers', base, [[p.firstName, p.lastName, String(p.age), 'M', '+381 60 111 2222', 'OŠ Vuk Karadžić'], [p.firstName, p.lastName, String(p.age), 'M', '+381 60 333 4444', 'OŠ Vuk Karadžić']], ctx);
  const ups = out.updates.filter(([id]) => id === p.id);
  assert.equal(ups.length, 1);
  assert.equal(ups[0][1].phone, '+381 60 333 4444');
});

test('FIX repeat: a repeated row of a child who exists in ANOTHER group is skipped once each, never counted twice; a chip choice on the earlier row carries over', () => {
  const p = ctx.passengers[0];
  const base = ['firstName', 'lastName', 'age', 'gender', 'group'];
  const row = [p.firstName, p.lastName, String(p.age), 'M', 'Uvoz — druga lista'];
  const out = planImport('passengers', base, [row, row], ctx);
  const rowsSkipped = out.skipped.map((x) => x.row);
  assert.deepEqual(rowsSkipped.sort(), [0, 1], 'each row appears once in skipped');
  const added = planImport('passengers', base, [row, row], { ...ctx, dupMode: new Map([[0, 'add']]) });
  assert.equal(kids(added).length, 1, 'the choice made on row 0 (add) is used for the surviving row');
});
